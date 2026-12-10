---
title: CUDA as a tool for Mara, a path-traced reference and a game tuned against it
date: 2026-12-09
order: 1
summary: I add a CUDA path tracer that shows what Mara should look like under a light, measure my real-time shading against it in stops, and change the shaders by the numbers.
tags: renderer, tools, materials
cover: /images/2026-12-09-cuda-reference-renderer/cover-portrait-after.jpg
---

By the end of 2026-12-08 Mara's hair, skin and eyes had been tuned against reference photographs and by eye, as described in [the hair engine post](/posts/2026-12-07-hair-engine/) and [the post on the realism tools](/posts/2026-12-02-realism-tools/). Every shading constant in the character shaders came from one of those two sources. Nothing told me what physics gives for her exact geometry under a given light, so I could not say how far a shortcut in the game was from a correct answer, or where.

I have an RTX 4070 and the CUDA toolkit, and I decided to use them for that question. I called the work Track CU. This post covers the first four steps: measuring the character build (CU0), a reference renderer (CU2), a comparison of the game against it with changes made by the numbers (CU3), and a faster build (CU1). The next post covers the hair bake, the ears, creasing skin and a skin fit that did not pass its check: [the second post of the day](/posts/2026-12-09-cuda-hair-bake-ears-and-creases/).

The work is on the branch `characters/photoreal`. It is not merged to master and not pushed.

## The plan, and a review of it

I wrote the plan on the evening of 2026-12-08 and then had its first draft read against the code. The review found errors, and I rewrote the plan before writing any CUDA. The builder already had native kernels (`CCHairKernels.dll` took two hair queries from 47 s and 19 s to under a second each). I had described the hair's light bake wrongly: it counts hair strand by strand from 48 directions and fits four numbers, so tracing richer physics into that format would gain little. The ear problem was not a field-size problem, which the next post covers. CUDA inside Blender could clash with Cycles' own GPU contexts. A reference renderer needs the true hair density. The compare needs the game in a matched state, without temporal anti-aliasing, bloom, grain or the editor's preview flashlight. And skin fitted from three flash photographs might be under-determined, so that step became a trial with a strict check.

## Keeping CUDA out of the game

The character has a frame budget: 2.5 ms close up and 0.6 ms at 3 m, at 1440p and 60 fps on an RTX 3060-class card. The game draws with DX12 and must run on a machine without CUDA. CUDA is a vendor toolkit, and my rule for the project is to use it as an acceleration layer for tools, not as part of the renderer. For Mara that means one rule: CUDA works out what is physically right while the character is built and imported, which takes seconds or minutes, and the game draws the result.

That rule fixed the architecture. The builder is a Blender script, and Blender's Cycles creates its own CUDA contexts. A CUDA library loaded into the same process could take one over or compete with it for video memory. So the builder talks to CUDA through a separate executable, `CCGpu.exe`, started by `Tools/AssetAuthoring/gpu.py`. The arrays travel through memory-mapped files, which costs a few milliseconds at Mara's sizes. One worker stays alive for the whole build. A crash in it cannot take Blender down, and no library stays locked, so a C++ build can always replace the file.

![The game, the editor and the builder, and the one worker process that holds CUDA](/images/2026-12-09-cuda-reference-renderer/cuda-outside-the-game.svg "The game never loads CUDA. The editor and the Blender builder reach it through a worker process or one small library, and every job has a CPU path.")

Every job has a CPU path for the case where no device is found, and a test runs both. The game never loads CUDA. The editor and the MCP server load one small library for the hair bake in the next post, and release the device after each bake.

### The build, timed

Before changing anything I timed the build stage by stage. A warm full build on 2026-12-08 took 499 s: the body, face and clothes 52 s, the hair 226 s, the head's skin 174 s, the body's skin 9 s, the cloth 12 s, and the mesh and export 19 s. Inside the hair stage, styling and letting the locks fall took 84 s and growing the strands 44 s. Inside the head skin, the paint took 166 s. Those numbers set the targets for the build speed-up below.

## A reference renderer

> **Background: path tracing as ground truth.** A real-time renderer approximates the rendering equation: the light leaving a surface point towards the camera is the light the point emits plus an integral, over all incoming directions, of incoming light times the surface's reflectance times a cosine. A path tracer evaluates that integral by Monte Carlo. It shoots a ray from the camera, finds the surface it hits, picks one random outgoing direction by the surface's reflectance, and repeats, so that each pixel is the average of many random paths. The average converges to the integral, with noise that falls with the square root of the sample count: four times the samples halves the noise.
>
> Next-event estimation connects each path vertex directly to a light, which a random path would find only by chance. Russian roulette ends long paths at random and corrects the weight so the result stays unbiased. Nothing in a path tracer depends on shadow maps, probes or screen-space passes, so it has none of the shortcuts the game has. It is slow, here about 0.7 s for one sample of every pixel, but it runs only when I ask for it.
>
> A reference is not the truth. Its skin and hair are still models, fed the same estimated inputs. It shows where my shortcuts depart from physics. Only photographs can show where the inputs are wrong.

### What it traces

The renderer is in `Engine/CUDA/Reference`. It draws the same data the engine draws. The engine gathers the meshes, source textures, lights and camera into a `.ccref` file, and the tracer reads that file. The textures are the source images, so compression is not part of the comparison. The pieces:

- **Acceleration structure.** A bounding-volume hierarchy built on the CPU by binned surface-area heuristic and cached by a hash of its content. A test checks it against a brute-force oracle that tests every triangle.
- **Hair at its true count.** The groom has 29,567 strands, and each stands for 5.06 hairs. The tracer spawns child fibres around every strand at true hair width, which gives the density of a real head. The game's wide strands are the approximation being measured. The fibre model has the three lobes of Marschner's and later Chiang et al.'s work: reflection off the scales, transmission through the fibre, and a reflection off the back inside it.
- **Skin as a random walk.** Light that enters skin scatters many times before it leaves, some distance from where it entered. The tracer follows that path. It starts a walk just below the surface, steps a random distance set by the skin's mean free path, scatters, and continues until the walk leaves the skin. Light is connected to the lamps where it leaves. The mean free paths differ per colour channel, taken from Jensen et al. (2001), with red travelling furthest. Each walk follows one channel and weights the other two by their path probabilities, so a single walk serves all three. The walk's albedo is inverted from the skin's authored colour, so the same spec values feed both renderers.
- **Eyes.** The ray refracts through the cornea onto the iris.
- **Everything else.** The engine's GGX specular and Lambert diffuse.

The first speed measurement was Mara at 1600 by 900: 0.73 s per sample on the 4070. It is reachable as the MCP tool `reference_render`, as Render > Reference Render in the editor (with a progress bar and a Stop button) and as `CCMcp --reference-render`. In the editor, a 1280 by 803 picture at 64 samples of the window lookdev took 18.3 s.

### How I know the tracer is right

`GpuTests` holds it to checks that need no photograph. A white furnace test, run for the fibres and the skin walk, lights a closed object of albedo 1 uniformly, and the result must be the colour of the light; any other value means the tracer creates or loses energy. A Lambert sphere and a rect light are compared with closed forms, the BVH with the brute-force oracle, and one seed must give the same picture every time.

## The compare

`reference_compare` renders the engine in a matched state: the scene colour before exposure and post-processing, no TAA, no fog, and 16 jittered frames averaged. It then measures the game against the reference region by region. The regions (skin, hair, eyes, cloth) come from the reference's material at each pixel.

> **Background: error in stops.** A stop is a factor of two in light. If the game pixel is twice as bright as the reference, the error is +1 stop; half as bright is -1. I use stops because brightness is judged on a ratio scale, so a pixel at 0.02 against 0.01 is as wrong as one at 0.8 against 0.4, which a plain difference would not show. A mean error of zero can hide a game that is too bright in half the region and too dark in the other, so the report also gives the mean absolute error, the median and the darkest quarter of the pixels, plus hue, saturation and highlight contrast.
>
> The reference has noise of its own. If a block of pixels is too small, the noise in the reference would show up as error in the game. The compare uses the smallest block size whose reference noise is under 0.05 stops.

The compare has a second mode, `direct`. It switches every source of indirect light off on both sides, so only the lights' own terms are compared. If the game and the reference disagree in direct mode, the shading is wrong. If they agree there and disagree in full mode, the lighting is wrong: probes, shadow maps or ambient terms. Splitting the two kept me from tuning a shader to cover for a missing bounce.

## What changed, by the numbers

Each change below cites its before and after in a comment in the code.

**Skin, light past the terminator.** A point light stops lighting a surface where the surface turns edge-on to it, and the diffuse term falls to zero there. A lamp has a size, and a real lamp lights skin a little further round. I replaced the point light's cosine by a sphere-light cosine (`SphereLightCosine`, after Snyder 1996) and checked it against numerical integration in `BrdfTests`. The fill light's skin error fell from 0.68 to 0.42 stops.

**Skin, light through thin parts.** The game had a painted thinness of 0.1 over all skin. A lamp behind the head lit the whole face red through the skull, +2.28 stops under the rim light alone. The shader now reads how far the light travelled inside the skin, from the shadow map (after Jimenez et al. 2010), and passes it through the skin's transmittance as the reference's random walk measures it. This needs a shadow face that stores the side the light enters by: the sun's, or a lamp's close-up face drawn with both sides. Without one, no light passes. The left half of the first picture below is the build before the change, with red light through the ear and the nose's wing. The right half is the build after it.

![A close view of Mara's lower face before and after the tuning](/images/2026-12-09-cuda-reference-renderer/cu3_portrait.jpg "Portrait lookdev, before (left) and after (right) the tuning. The red light through the ear has gone.")

**Hair shadow position.** The hair's shadow was looked up 0.4 m nearer the light than the hair, so hair was lit through the head from behind. I changed it to look up the shadow where the hair is. The compare's mean light for the hair under the key, rim and fill lights went from 1.47, 9.38 and 1.78 to 0.99, 3.96 and 1.45. I also refitted the hair's multiple scattering against the reference: the key light alone went from 0.995 to 0.946, and the fill from 1.450 to 1.149.

![The back of Mara's shoulder and hair before and after the tuning](/images/2026-12-09-cuda-reference-renderer/cu3_back.jpg "The hair and shoulder from behind, before (left) and after (right) the tuning.")

**Eyes.** I took the eyes' contact march off once. The lit eye under the key then matched the reference's mean (+0.08 stops, against -0.82 with the march), but the mean absolute error rose under the key (1.10 to 1.26), under three lights (0.54 to 0.84) and in the whole portrait (0.44 to 0.61). The march also darkens the far eye where the nose's shadow falls, which the shadow maps leave lit. It stays on.

**A bug the table found.** The first version of the thickness read used the lamp's close-up face drawn one-sided, which keeps only front faces. Every point on the shadowed side then read zero thickness and got more light than the lit side, and the key's skin error went from 0.98 to 1.24 stops. The light's shadow word now says when a close-up face holds both sides (`FocusShadowBothFaces`).

**Both sides as a scene setting.** `shadow.closeUpBothFaces` draws a lamp's close-up face of a character with both sides. It brings light through the ear and the nose's wing and lowers the skin error further, but it costs 0.07 ms close up and makes the eyes worse under a single key light. It is off as authored, the Medium and Low shadow settings drop it, and I left it as a decision for later.

### The table

Mean absolute error in stops for each region, with every rig at 512 samples. The three numbers are the shaders as they were at the start of the day, this build as authored, and this build with both sides:

| Rig | Skin | Hair | Eyes |
|---|---|---|---|
| portrait, key | 0.98, 0.66, 0.51 | 1.21, 0.84, 0.83 | 1.10, 1.10, 1.61 |
| portrait, fill | 0.58, 0.33, 0.31 | 1.96, 1.32, 1.32 | 0.65, 0.65, 0.66 |
| portrait, three lights | 0.43, 0.33, 0.31 | 1.59, 0.84, 0.83 | 0.54, 0.54, 0.54 |
| window | 0.19, 0.19, 0.19 | 1.45, 0.98, 0.98 | 1.26, 1.26, 1.27 |
| flash | 0.18, 0.18, 0.18 | 1.33, 0.96, 0.96 | 1.02, 1.02, 1.02 |
| hallway lamp | 0.26, 0.28, 0.28 | 1.87, 1.29, 1.29 | 0.88, 0.88, 0.97 |
| portrait, full | 0.31, 0.30, 0.28 | 1.22, 0.69, 0.69 | 0.44, 0.44, 0.46 |
| window, full | 0.27, 0.27, 0.27 | 0.75, 0.70, 0.70 | 1.17, 1.17, 1.18 |

Skin is better in every portrait rig and equal elsewhere, except under the hallway lamp (0.26 to 0.28). That is not the sphere-light diffuse, which gives 0.282 with a point light's cosine. It is the painted thinness the old build gave every texel. Hair has a third to a half less error everywhere, and its darkest quarter is lower by 1 to 2.4 stops. Eyes are unchanged as authored, and worse under the key alone with both sides (1.10 to 1.61).

The cost, measured with `Measure-CharacterCost` on the quiet frames of the window lookdev at 1440p on the 4070: 2.19 to 2.20 ms close up and 0.58 ms at 3 m before, and 2.19 to 2.21 and 0.57 to 0.58 after. The tuning changed the numbers on screen and not the cost. With both sides it is 2.27 and 0.60, which is about 0.13 ms close up on a 3060.

## A faster build

The CU0 table showed what to fix. I timed the new builder against the old one on the same day, with yesterday's 499 s excluded because the machine was busier then.

| | Before | After |
|---|---|---|
| Full build | 305 s | 178 s |
| Hair-only rebuild | 256 s | 103 s |
| The hair's fall | 50 s | 16 s |
| Bare skin covered | 28.5 s | 10.6 s |
| The head's skin paint | 101 s | 28 s |
| `hair_check` after a hair-only rebuild | 114 s | 13 s |

Three changes did this. Native kernels (`Tools/HairKernels`) took the hair's settle steps and the body's distance field out of numpy. The skin paint runs in bands of 128 rows, one per core, each with one extra row on either side because a texel's size is a difference of its neighbours, so the maps are bit for bit the single-thread paint. And `cover_bare`, which adds hairs in rounds and asks which skin still shows, now finds the body's own hiding once per view and tests each round only against the hairs grown since, which gives exactly the old answer because a hair's drawn curve does not depend on the others.

The painted maps are identical pixel for pixel, the strands file is identical byte for byte, and `hair_check` is unchanged (29,567 strands, flow 0.988, crossing 0.0015, lone 0.023). Both targets were met, 200 s and 120 s, so I stopped. Growing the strands one at a time in Python, 29 s of the 178, is the next candidate.

## What the table says next

The plan gates two further steps on these numbers. CU8, ray-traced close-up shadows, is indicated: the eyes' darkest quarter is too bright by +1.7 stops under the key, +3.0 under the window and +2.5 under the hallway lamp, because a shadow map cannot hold the shadow of a lid or the nose on the eyeball at sub-millimetre scale. CU9, a learned correction, is a candidate: the hair's darkest quarter is +1.3 to +2.9 stops over the reference and changes with the light's direction, which the hair bake's four-number fit cannot carry. A richer hair format is not earned, because the hair's hue is within a few degrees of the reference and its saturation within 0.2.

Both are runtime costs, so I have not started them. The tracer, the compare and the tests are in place for when I do.
