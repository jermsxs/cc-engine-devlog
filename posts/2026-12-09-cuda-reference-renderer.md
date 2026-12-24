---
title: A CUDA path tracer as ground truth for Mara's real-time shading
date: 2026-12-09
order: 1
summary: A path tracer on the GPU shows what Mara should look like under a light, measures the game's shading against it in stops, and drives shader fixes.
topics: gpu, lighting
cover: /images/2026-12-09-cuda-reference-renderer/cover-portrait-after.jpg
---

Every shading constant in Mara's character shaders came from one of two sources: reference photographs or my eye, as described in [the hair engine post](/posts/2026-12-07-hair-engine/) and [the post on the realism tools](/posts/2026-12-02-realism-tools/). Nothing told me what physics gives for her exact geometry under a given light. So I could not say how far a shortcut in the game was from a correct answer, or where in the picture the error sat.

I have an RTX 4070 and the CUDA toolkit, and I used them for that question: a path tracer that renders the same character data slowly and correctly, and a comparison that measures the game against it. The next post covers the smaller CUDA steps and the skin and hair fixes that came after: [hair off the ears, creasing skin and a failed skin fit](/posts/2026-12-09-cuda-hair-bake-ears-and-creases/).

> **In short**
>
> - **Goal:** a ground truth for the character's lighting, and a number for how far the game is from it.
> - **Approach:** a CUDA path tracer with true hair density and random-walk skin, plus a compare that reports error per region in stops.
> - **What worked:** the compare pointed at three shader faults, such as the hair shadow looked up 0.4 m from the hair, and fixing them cut hair error by a third to a half.
> - **What did not:** switching off the eyes' contact march matched the mean but raised the mean absolute error in three rigs, so it stayed on.
> - **Result:** skin error is lower in every portrait rig, character cost is unchanged at 2.19 to 2.21 ms close up, and the table shows where ray-traced eye shadows would pay.

![Mara's lower face after the tuning](/images/2026-12-09-cuda-reference-renderer/cover-portrait-after.jpg "Portrait lighting after the tuning, as the game draws it.")

## Keeping CUDA out of the game

The character has a frame budget of 2.5 ms close up and 0.6 ms at 3 m, at 1440p and 60 fps on an RTX 3060-class card. The game draws with DirectX 12 and must run on a machine without CUDA. My rule for the project is that CUDA accelerates tools and is not part of the renderer. For Mara that means CUDA works out what is physically right while the character is built and imported, which takes seconds or minutes, and the game draws the result.

That fixed the architecture. The builder is a Blender script, and Blender's Cycles creates its own CUDA contexts, so a CUDA library loaded into the same process could take one over or compete for video memory. The builder therefore talks to CUDA through a separate worker executable. Arrays travel through memory-mapped files, which costs a few milliseconds at Mara's sizes. One worker stays alive for the whole build, a crash in it cannot take Blender down, and no library stays locked, so a C++ build can always replace the file. Every job also has a CPU path for a machine with no device, and a test runs both.

![The game, the editor and the builder, and the one worker process that holds CUDA](/images/2026-12-09-cuda-reference-renderer/cuda-outside-the-game.svg "The game never loads CUDA. The editor and the Blender builder reach it through a worker process or one small library, and every job has a CPU path.")

## Path tracing as ground truth

> **Background: path tracing.** A real-time renderer approximates the rendering equation: the light leaving a surface point toward the camera is the light the point emits plus an integral, over all incoming directions, of incoming light times the surface's reflectance times a cosine. A path tracer evaluates that integral by Monte Carlo. It shoots a ray from the camera, finds the surface it hits, picks one random outgoing direction by the surface's reflectance, and repeats, so each pixel is the average of many random paths. The average converges to the integral, with noise that falls with the square root of the sample count: four times the samples halves the noise.
>
> Next-event estimation connects each path vertex directly to a light, which a random path would find only by chance. Russian roulette ends long paths at random and corrects the weight so the result stays unbiased. Nothing in a path tracer depends on shadow maps, probes or screen-space passes. It is slow, here about 0.7 s for one sample of every pixel, but it runs only when I ask.

A reference is not the truth. Its skin and hair are still models, fed the same estimated inputs. It shows where my shortcuts depart from physics, and only photographs can show where the inputs are wrong.

The tracer draws the same data the engine draws: the engine gathers meshes, source textures, lights and camera into one file, and the tracer reads it. Textures are the source images, so compression is not part of the comparison. The pieces are:

- **Acceleration structure.** A bounding-volume hierarchy built on the CPU by the binned surface-area heuristic and cached by a hash of its content, checked against a brute-force oracle that tests every triangle.
- **Hair at its true count.** The groom has 29,567 strands and each stands for 5.06 hairs. The tracer spawns child fibres around every strand at true hair width, which gives the density of a real head. The game's wide strands are the approximation being measured. The fibre has three lobes, after Marschner and later Chiang and colleagues: reflection off the scales, transmission through the fibre, and a reflection off the back inside it.
- **Skin as a random walk.** Light that enters skin scatters many times before it leaves some distance away. The tracer starts a walk just below the surface, steps a random distance set by the skin's mean free path, scatters, and continues until the walk leaves the skin, connecting to the lamps there. Mean free paths differ per colour channel, taken from Jensen and colleagues (2001), with red travelling furthest. Each walk follows one channel and weights the other two by their path probabilities, so one walk serves all three. The walk's albedo is inverted from the skin's authored colour, so the same spec values feed both renderers.
- **Eyes.** The ray refracts through the cornea onto the iris.
- **Everything else.** The engine's GGX specular and Lambert diffuse.

One sample of Mara at 1600 by 900 takes 0.73 s on the 4070. In the editor, a 1280 by 803 picture at 64 samples took 18.3 s.

I check the tracer with tests that need no photograph. A white furnace test lights a closed object of albedo 1 uniformly, and the result must be the colour of the light, since any other value means the tracer creates or loses energy; it runs for the fibres and the skin walk. A Lambert sphere and a rect light are compared with closed forms, and one seed must give the same picture every time.

## Measuring the game in stops

The compare renders the engine in a matched state: scene colour before exposure and post-processing, no temporal anti-aliasing, no fog, and 16 jittered frames averaged. It then measures the game against the reference region by region, with regions (skin, hair, eyes, cloth) taken from the reference's material at each pixel.

> **Background: error in stops.** A stop is a factor of two in light. If the game pixel is twice as bright as the reference, the error is +1 stop; half as bright is −1. Brightness is judged on a ratio scale, so a pixel at 0.02 against 0.01 is as wrong as one at 0.8 against 0.4, which a plain difference would hide. A mean error of zero can hide a game that is too bright in half the region and too dark in the other, so the report also gives the mean absolute error, the median and the darkest quarter of the pixels.

The reference has noise of its own, so the compare uses the smallest block size whose reference noise is under 0.05 stops. It also has a direct mode that switches every source of indirect light off on both sides. If game and reference disagree in direct mode, the shading is wrong. If they agree there and disagree in full mode, the lighting is wrong: probes, shadow maps or ambient terms. That split kept me from tuning a shader to cover for a missing bounce.

## What the numbers changed

- **Skin, light past the terminator.** A point light stops lighting a surface where it turns edge-on, but a real lamp has a size and lights skin a little further round. I replaced the point light's cosine by a sphere-light cosine (after Snyder, 1996) and checked it against numerical integration. The fill light's skin error fell from 0.68 to 0.42 stops.
- **Skin, light through thin parts.** The game had a painted thinness of 0.1 over all skin, so a lamp behind the head lit the whole face red through the skull, +2.28 stops under the rim light alone. The shader now reads how far the light travelled inside the skin from the shadow map (after Jimenez and colleagues, 2010) and passes it through the skin's transmittance as the reference's random walk measures it. This needs a shadow face that stores the side the light enters by, such as the sun's, or a lamp's close-up face drawn with both sides. Without one, no light passes.
- **Hair shadow position.** The hair's shadow was looked up 0.4 m nearer the light than the hair, so hair was lit through the head from behind. Under the key, rim and fill lights, the mean light for hair went from 1.47, 9.38 and 1.78 to 0.99, 3.96 and 1.45. I also refitted the hair's multiple scattering: the key light alone went from 0.995 to 0.946 and the fill from 1.450 to 1.149.
- **Eyes.** Turning the eyes' contact march off made the lit eye match the reference mean (+0.08 stops against −0.82 with the march), but the mean absolute error rose under the key (1.10 to 1.26), under three lights (0.54 to 0.84) and in the whole portrait (0.44 to 0.61), because the march also darkens the far eye where the nose's shadow falls. It stays on.

![A close view of Mara's lower face before and after the tuning](/images/2026-12-09-cuda-reference-renderer/cu3_portrait.jpg "Portrait lighting before (left) and after (right) the tuning. The red light through the ear has gone.")

One bug showed up in the table. The first thickness read used the lamp's close-up shadow face drawn one-sided, which keeps only front faces. Every point on the shadowed side then read zero thickness and got more light than the lit side, and the key's skin error rose from 0.98 to 1.24 stops. The shadow now records when a close-up face holds both sides.

A scene setting, off as authored, draws a lamp's close-up face of a character with both sides. It brings light through the ear and the wing of the nose and lowers skin error further, but costs 0.07 ms close up and makes the eyes worse under a single key light.

![The back of Mara's shoulder and hair before and after the tuning](/images/2026-12-09-cuda-reference-renderer/cu3_back.jpg "The hair and shoulder from behind, before (left) and after (right) the tuning.")

## Results

Mean absolute error in stops, with every rig at 512 samples. Each cell gives the shaders at the start of the day, then the build as authored:

| Rig | Skin | Hair | Eyes |
|---|---|---|---|
| Portrait, key | 0.98, 0.66 | 1.21, 0.84 | 1.10, 1.10 |
| Portrait, fill | 0.58, 0.33 | 1.96, 1.32 | 0.65, 0.65 |
| Portrait, three lights | 0.43, 0.33 | 1.59, 0.84 | 0.54, 0.54 |
| Window | 0.19, 0.19 | 1.45, 0.98 | 1.26, 1.26 |
| Hallway lamp | 0.26, 0.28 | 1.87, 1.29 | 0.88, 0.88 |

Skin is better in every portrait rig and equal elsewhere except under the hallway lamp, where it moved from 0.26 to 0.28. That is the painted thinness the old build gave every texel, not the sphere-light diffuse, which alone gives 0.282. Hair has a third to a half less error everywhere, and its darkest quarter is lower by 1 to 2.4 stops. The tuning changed the numbers on screen and not the cost: 2.19 to 2.20 ms close up and 0.58 ms at 3 m before, 2.19 to 2.21 and 0.57 to 0.58 after.

The table also says what to do next, and that is more work at runtime that I have not started. The eyes' darkest quarter is too bright by +1.7 stops under the key, +3.0 under the window and +2.5 under the hallway lamp, because a shadow map cannot hold the shadow of a lid or the nose on the eyeball at sub-millimetre scale, so ray-traced close-up shadows are indicated. The hair's darkest quarter is +1.3 to +2.9 stops over the reference and changes with the light's direction, which the hair bake's four-number fit cannot carry, so a learned correction is a candidate. A richer hair format is not earned, because the hair's hue is within a few degrees of the reference and its saturation within 0.2.

