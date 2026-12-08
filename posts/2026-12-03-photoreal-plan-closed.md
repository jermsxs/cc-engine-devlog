---
title: Closing the photoreal plan, a probe sampling bug and the cost of a character
date: 2026-12-03
order: 2
summary: The last steps of the photoreal plan for Mara cover a reflection-probe sampling bug, gaze, cloth drape, a second character and the measured cost, and the reference look was not reached.
tags: renderer, tools, performance
cover: /images/2026-12-03-photoreal-plan-closed/front-drape-brows.jpg
---

By the evening of 3 December, the plan for the photoreal phase of Track D had a handful of steps left. The earlier posts cover [the character tool](/posts/2026-12-02-character-tool/), [the Character panel](/posts/2026-12-02-character-panel-and-face/) and [the review kit, tone curve, sculpt layer and groom](/posts/2026-12-03-review-kit-and-tone-curve/). What remained was skin capture from photographs, a faint fuzz on skin, gaze, a necklace, cloth that hangs instead of clinging, a second character, and a measurement of what a character costs in the frame. All of it is on the branch `characters/photoreal`, which is not merged to master and not pushed.

The second character, Ruth, is older and heavier, with darker skin and short grey curls. I built her from the same spec format and tools to test whether they only worked for Mara. They did, with some exceptions, and her dark skin exposed a renderer bug that had been present on every rough surface since I added reflection probes.

## A bug in every rough reflection

Ruth's skin in the studio rig showed the soft boxes as hard-edged pale patches, as if her face were a mirror. Skin is not that glossy, and a rough surface reflects a blurred version of the environment.

![Before: probes read at the mirror mip](/images/2026-12-03-photoreal-plan-closed/ruth-probe-mirror-mip.jpg "Ruth's face before the fix: hard-edged pale patches from the studio's soft boxes lie on her forehead, cheeks and neck.")

### How a prefiltered reflection probe works

A reflection probe is a cube map captured at a point in the scene. It stores what the surroundings look like from there. A shiny surface looks up the direction of the mirror reflection in the cube and reads the colour. A rough surface does not reflect one direction: it reflects a cone of directions, and the cone widens with roughness. Averaging the cube over that cone at runtime is too expensive, so it is done once, ahead of time.

The standard method is a prefiltered mip chain. Mip 0 is the sharp capture. Each further mip is the environment convolved with a wider specular lobe, so the last mip is a very blurred version of the whole environment. At shading time the shader picks a level of detail from the surface's roughness and samples there:

```text
lod = roughness x last mip
```

A mirror reads mip 0. A fully rough surface reads the last mip. Anything between blends two levels through trilinear filtering. The mips are also an input to a second step in my renderer: the probe's colour is scaled down to the light the surface actually receives, so a bright cube does not light a dark room. That normalization compares the local diffuse light with the cube's irradiance, which it reads from the last mip, in the direction of the surface normal.

![A mip chain, and the sampler that stopped at mip 0](/images/2026-12-03-photoreal-plan-closed/probe-mips.svg "Roughness picks a mip. The old sampler's MaxLOD of 0 forced every read to the sharpest mip.")

### What went wrong

The probe cubes are prefiltered the standard way, but the scene pass read them through the sampler `LinearClamp`. A sampler has a MaxLOD, the highest mip it is allowed to read. For that sampler it is 0. So the explicit LOD the shader computed was clamped to 0 on every read, at any roughness. Every surface in every scene had been seeing the mirror mip, and the irradiance normalization read the same sharp mip instead of the blurred one.

I ruled out other causes before finding this. A bigger probe box did not change it. Normalization at scale 1 did not change it. Forcing the maximum LOD in the shader hit the same clamp and changed nothing, which was the clue that pointed at the sampler.

### The fix and what it changed

I added a second static sampler, `LinearClampAllMips`, with MaxLOD set to the maximum, and bound it where the scene pass reads probes. I then ran the benches for the hallway, house, kitchen and woods to check that nothing else had changed. Each changed by less than 0.2 in 255 across the image on average, with no pixel off by more than 12 in 255, and GPU time did not move: 6.12 ms at the start pose of the hallway against 6.10 ms. Those scenes are matte, so the blurred and sharp mips were close to each other and there was little to see. Skin was where it showed.

![After: every mip](/images/2026-12-03-photoreal-plan-closed/ruth-probe-all-mips.jpg "The same view with the probes read at the mip that roughness selects. The soft boxes now give broad, soft highlights.")

## Gaze

A character that stares through the player looks dead, and one that looks at the player with perfectly still eyes looks only a little better. Step DP17 gives the Animator a `lookAt` mode (off, a point, or the camera) and a share for the head, `lookHead`.

### How a look-at is split

People do not turn eyes only, or head only. For a target that is far to one side, the head and neck turn part of the way and the eyes make up the rest. The functions in `Animation/Gaze.h` work on a pose in the skeleton's model space:

- find the face's forward direction, which is where the eyes look in the bind pose, level, from the head joint;
- turn the head and neck by `lookHead` of the angle to the target, at most 45 degrees in total, with the neck taking 40 % and the head 60 %;
- turn each eye the remaining angle to the target, at most 30 degrees from where the head now looks.

A skeleton without both eye bones cannot look, and the function leaves the pose untouched.

### Eye darts

Real eyes are never still. They make tiny jumps called microsaccades, and now and then a larger shift of fixation, such as moving from one of a speaker's eyes to the other. With `eyeDarts` on, the eyes make microsaccades of up to 0.5 degrees every half second to two seconds, and occasionally a fixation shift of up to 2 degrees. Each dart is a move of about 40 ms followed by a hold. The functions are pure, with a seeded state, so the tests can check the split of the turn and the limits, and the editor preview and the game agree.

I also added four standing poses as four-second loops: Idle, IdleShift, IdleTilt and IdleGuarded.

## Cloth that hangs

Mara's top and trousers were cut from the body's own faces and offset a few millimetres. They share the body's skin weights, which makes them follow animation with no extra work. The cost is that cloth cut this way clings like paint. Real cloth does not follow the body into a hollow. It falls from the fullest point of the form, such as the bust or the shoulder blades, and is pulled back toward the body only as fast as its own tension allows.

I did not build a cloth simulation. Step DP15 uses a geometric approximation instead:

- **Drape.** `garment_fit.drape_radii` works in cylindrical coordinates around a vertical axis. The surface is split into columns of 1 degree. Going down each column, the radius may fall by at most `slope` per metre of height, with a slope of 0.5. A point keeps the larger of its own radius and what the points above it carry down. A column restarts after an empty stretch longer than 1.2 cm, which is what an armhole is, so the strap above it does not hold the side panel out.
- **Hem.** The top ends 2 cm above the trousers' rim.
- **Tuck.** `tuck_in` pulls the part of the top below the waistband's level back to at most a given gap from the skin, under the trousers' inner surface.

Mara's top hangs up to 11.9 mm off her body. Ruth's hangs up to 33.4 mm.

### Green tongues at Ruth's waist

On Ruth, the top showed through the waistband in green tongues.

![Before: green tongues below the hem](/images/2026-12-03-photoreal-plan-closed/ruth-waist-tongues.jpg "Ruth's waist, from the front: pointed green tongues of the top show below its hem over the trousers.")

I probed it in Blender and found three causes, which I fixed in turn:

1. **A slit.** The trousers took faces by their leg and pelvis weights. That left a 6 cm slit up her belly's midline, where the trousers' top was at 0.953 m against 1.013 m around it. They now take every torso face in the waistband band.
2. **The hands.** That fix at first sleeved her hands in trouser cloth. Her hands hang at waist height, and finger vertices are weighted to the finger bones, not the hand bone. The band now requires torso weight and leaves out the finger bones.
3. **The hem.** The drape hung the top's ragged lower edge in front of the rim, and a ray from the front still met the top 0.1 to 0.6 mm ahead of the trousers. The drape now ends higher and the trousers sit 6 mm off the skin, where they sat 4.5 mm.

A grid of rays from the front now hits trousers everywhere below the rim.

![After: tucked](/images/2026-12-03-photoreal-plan-closed/ruth-waist-tucked.jpg "The same area after the three fixes: the top ends at the waistband and the trousers show nothing green.")

## What a character costs in the frame

The budget I set for the phase was at most 2.5 ms of GPU time for one hero character close to the camera, hair included at most 1.0 ms, and at most 0.6 ms in a scene where she stands 3 m or more away. The script `Scripts/Measure-CharacterCost.ps1` renders fixed views uncapped at 2560 by 1440, with and without the character. Each value is the difference between the median GPU frame times after frame 150, on an RTX-class GPU with my Blender open at the time. The views are named by distance, and the camera of the "3 m" view is about 4 m from her.

| View | Before | After | Shadow, after | Budget |
|---|---|---|---|---|
| Close | 1.94 | 1.95 | 0.94 | 2.5 |
| 2.5 m | n/a | 1.25 | 0.91 | 2.5 |
| 3 m | 1.28 | 0.54 | 0.23 | 0.6 |
| 6 m | 1.22 | 0.32 | 0.23 | 0.6 |

Times are in milliseconds. "Before" is before the change described below, "After" is after it.

Before the change, her shadow cost about 0.95 ms at every distance. The reason is that each new pose redraws every shadow face that sees her: 8 faces and 4.85 million triangles. Her hair strands, 450,000 triangles, went through the vertex shader in every one of those faces, even where the strands were so far from the camera that they collapsed to nothing on screen.

My first attempt thinned the strands in the shadow pass by the camera's distance. It changed nothing: the shadow pass still cost 0.90 ms, and the character cost 1.39 ms at 3 m and 1.18 ms at 6 m, within run-to-run noise of the "Before" column. The triangles were thinned, but the vertices were still processed, and the vertex work was the cost.

The fix was to stop submitting them. A strands material, marked by a glTF extra, is neither drawn nor cast beyond `HairStrandsDistance`, which is 3 m. Past that distance the hair cards alone carry the hair. At about 4 m this reduces the shadow pass to 1.17 million triangles. The plan said 2 m. I picked 3 m because that is what I checked by eye, and at that distance cards alone look the same as strands and cards together.

I did not build character mesh levels of detail, because the renderer takes no LODs for skinned meshes. The strands are the level of detail.

## Other steps, briefly

- **Skin capture (DP11b).** The MCP tool `skin_capture` measures skin from photographs of a consenting person. A session needs a `consent.json`, and nothing from it is committed. It sets the scale from the iris, which is 11.7 mm, divides the light out, measures colour, blotches and freckles, and quilts a seamless tile. The reference portrait is at about 0.5 mm per pixel, which resolves freckles but not pores, so the tool writes no height or normal maps and says why.
- **Peach fuzz (DP12).** A faint sheen at the skin's silhouette, tinted by the skin and held back in creases, at a strength of 0.06.
- **The necklace (DP16).** A chain along a path round the neck, with a star pendant. Two faults showed up. The chain sank into the top because each point was snapped to the nearest surface, so it now only pushes a point out along that surface's normal. The star vanished once the top draped, because it took its facing from the nearest surface, so it now casts a ray onto the chest, takes that hit's normal and holds its back 0.6 mm off the hit.
- **Ruth's brows.** Grey hair turned her brows white, because they shared the hair's material. They now have their own material coloured from `skin.browColor`, and the hero material budget went from 12 to 13.

![Ruth](/images/2026-12-03-photoreal-plan-closed/ruth-front.jpg "Ruth, built from the same spec format as Mara, in the studio rig.")

Ruth showed three more limits of the tools. Their face norms, used to judge proportions, come from young adult averages, so the tool's proposals do not fit her. Her skin is too glossy for her age. Her brows read a little blue-grey.

## Where the look stands

The plan's steps are done. The reference look was not reached.

![Mara in the soft-window rig, with the necklace and the draped top](/images/2026-12-03-photoreal-plan-closed/front-drape-brows.jpg "Mara at the end of the plan: the necklace, part, freckles, eyes and a draped top are in place.")

Region measures, my render against the reference portrait:

| Region | Luma | Saturation | Hue (°) |
|---|---|---|---|
| Cheek | 0.574 / 0.607 | 0.345 / 0.355 | 16.4 / 16.5 |
| Forehead | 0.738 / 0.726 | 0.196 / 0.289 | 23.2 / 20.1 |
| Nose | 0.673 / 0.648 | 0.291 / 0.340 | 19.2 / 18.0 |
| Lips | 0.550 / 0.504 | 0.388 / 0.444 | 11.8 / 9.7 |
| Eyes | 0.494 / 0.418 | 0.262 / 0.301 | 20.0 / 14.8 |
| Hair | 0.166 / 0.169 | 0.387 / 0.369 | 20.5 / 13.9 |

Each cell is the render's value followed by the reference's. Hue and luma match within a few hundredths. The numbers are in tolerance and the picture still does not read as a photograph. Looking at it, three things read as computer graphics, most visible first:

1. **The hair cards.** They are streaks with stepped ends at the sides, and the hair's fine detail at 1 pixel is 0.114 against 0.189 in the reference. The card atlas is still the shared strand atlas and not one baked from Mara's own strands.
2. **The face.** It is smooth and somewhat doll-like. Its form lacks the reference's soft asymmetry and the lines on the lips.
3. **Saturation.** The forehead is at 0.20 against 0.29, and the lips are less red.

My reading of why is that region measures are averages. A face of the right colour and the wrong shape satisfies them, and so does hair with the right mean brightness and none of the structure of real hair. They catch an obvious error. They do not show whether a face is convincing, and the sculpting and grooming tools I built in one day are not a substitute for the work of a character artist.

The checks that did pass: ctest 130 of 130, and the asset tools 94 of 94 in Blender's Python. Under ctest's own Python, which has no numpy, the skin capture tests now skip as the other numpy tests do, where they had errored. Mara, Ruth and the hallway were rebuilt and rebaked, and the hallway's light change was 0 %.

## Follow-ups

1. A card atlas baked from each character's own strands, which is the largest visible gap.
2. Ruth's skin gloss and brow colour, and face norms for other ages.
3. Pore-scale skin from close photographs, at no more than 0.05 mm per pixel, or from photometric stereo.
4. Cloth simulation, seams and knit fuzz, if the drape shows its limits in motion.
