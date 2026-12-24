---
title: A reflection-probe sampler bug, cloth drape and character cost
date: 2026-12-03
order: 2
summary: A sampler that forced every rough reflection to the sharpest mip, gaze and cloth drape for characters, and what a character costs in the frame.
topics: faces, performance
cover: /images/2026-12-03-photoreal-plan-closed/front-drape-brows.jpg
---

The last steps of my photoreal work on Mara were a mixed set: gaze, cloth that hangs instead of clinging, a second test character and a measurement of what a character costs in the frame. The second character, Ruth, is older and heavier, with darker skin and short grey curls. I built her from the same spec format and tools to test whether they only worked for Mara. They mostly did. Her dark skin also exposed a renderer bug that had been present on every rough surface since I added reflection probes.

> **In short**
>
> - **Goal:** finish the character features and know what a character costs.
> - **Approach:** fix what Ruth's skin showed, add a head-and-eyes gaze model and a geometric cloth drape, and measure cost with and without the character.
> - **What worked:** giving the probe sampler access to all mips fixed rough reflections, and not submitting distant hair strands cut the character's 3 m cost from 1.28 to 0.54 ms.
> - **What did not:** thinning the strands in the shadow pass changed nothing, because the vertices were still processed.
> - **Result:** the character fits the cost budget, and the reference look is still not reached.

## A bug in every rough reflection

Ruth's skin in the studio rig showed the soft boxes as hard-edged pale patches, as if her face were a mirror. Skin is not that glossy, and a rough surface reflects a blurred version of its surroundings.

![Before: probes read at the mirror mip](/images/2026-12-03-photoreal-plan-closed/ruth-probe-mirror-mip.jpg "Ruth's face before the fix: hard-edged pale patches from the studio's soft boxes lie on her forehead, cheeks and neck.")

### How a prefiltered reflection probe works

A reflection probe is a cube map captured at a point in the scene that stores what the surroundings look like from there. A shiny surface looks up the mirror-reflection direction in the cube. A rough surface reflects a cone of directions that widens with roughness, and averaging the cube over that cone at runtime is too expensive, so it is done ahead of time.

The standard method is a prefiltered mip chain. Mip 0 is the sharp capture, and each further mip is the environment convolved with a wider specular lobe, so the last mip is a very blurred version of everything. At shading time the shader picks a level from roughness:

```text
lod = roughness x last mip
```

A mirror reads mip 0, a fully rough surface reads the last mip, and anything between blends two levels. In my renderer the mips feed a second step too: the probe's colour is scaled down to the light the surface actually receives, so a bright cube does not light a dark room. That compares the local diffuse light with the cube's irradiance, which it reads from the last mip.

![A mip chain, and the sampler that stopped at mip 0](/images/2026-12-03-photoreal-plan-closed/probe-mips.svg "Roughness picks a mip. The old sampler's MaxLOD of 0 forced every read to the sharpest mip.")

### What went wrong

The probe cubes were prefiltered correctly, but the scene pass read them through a sampler whose MaxLOD, the highest mip it may read, was 0. The level the shader computed was clamped to 0 on every read, at any roughness. Every surface in every scene had seen the mirror mip, and the irradiance step had read the same sharp mip instead of the blurred one.

I ruled out other causes first. A bigger probe box did not change it, and neither did normalization at scale 1. Forcing the maximum level in the shader hit the same clamp and changed nothing, which pointed at the sampler.

I added a second static sampler with MaxLOD at the maximum and bound it where the scene pass reads probes. The hallway, house, kitchen and woods each changed by less than 0.2 in 255 on average, with no pixel off by more than 12 in 255, and GPU time did not move (6.12 ms at the hallway's start pose against 6.10 ms). Those scenes are matte, so the blurred and sharp mips were close. Skin was where it showed.

![After: every mip](/images/2026-12-03-photoreal-plan-closed/ruth-probe-all-mips.jpg "The same view with the probes read at the mip that roughness selects. The soft boxes now give broad, soft highlights.")

## What a character costs in the frame

My budget for a hero character was at most 2.5 ms of GPU time close to the camera, at most 1.0 ms of that for hair, and at most 0.6 ms when she stands 3 m or more away. A script renders fixed views uncapped at 2560 by 1440 with and without the character, and each value is the difference between median GPU frame times after frame 150. The "3 m" view puts the camera about 4 m from her.

| View | Before | After | Shadow, after | Budget |
|---|---|---|---|---|
| Close | 1.94 | 1.95 | 0.94 | 2.5 |
| 2.5 m | n/a | 1.25 | 0.91 | 2.5 |
| 3 m | 1.28 | 0.54 | 0.23 | 0.6 |
| 6 m | 1.22 | 0.32 | 0.23 | 0.6 |

Times are in ms, "before" and "after" refer to the change below. Before it, her shadow cost about 0.95 ms at every distance. Each new pose redraws every shadow face that sees her, 8 faces and 4.85 million triangles, and her 450,000 hair-strand triangles went through the vertex shader in every one of them, even where the strands were too far away to show on screen.

My first attempt thinned the strands in the shadow pass by camera distance. It changed nothing: the shadow pass still cost 0.90 ms, and the character 1.39 ms at 3 m and 1.18 ms at 6 m. The triangles were thinned, but the vertices were still processed, and the vertex work was the cost.

The fix was to stop submitting them. A strands material is neither drawn nor cast beyond 3 m, and past that distance the hair cards alone carry the hair. At about 4 m this cut the shadow pass to 1.17 million triangles. I picked 3 m instead of the 2 m I had planned because that is what I checked by eye: cards alone look the same as strands plus cards there. I did not build mesh levels of detail for characters, since the renderer takes no LODs for skinned meshes, so the strands are the level of detail.

## Gaze

A character that stares through the player looks dead, and one that looks at the player with perfectly still eyes looks only a little better. The Animator now has a look-at mode (off, a point, or the camera) and a share for the head. People do not turn eyes only, or head only. For a far target to one side the head and neck turn part of the way and the eyes make up the rest. So the head and neck turn by the head share of the angle to the target, at most 45 degrees in total (neck 40 percent, head 60), and each eye turns the remaining angle, at most 30 degrees from where the head now looks. A skeleton without both eye bones cannot look, and the pose is left untouched.

Real eyes are never still, so with eye darts on they make microsaccades of up to 0.5 degrees every half second to two seconds, and occasionally a fixation shift of up to 2 degrees, such as moving from one of a speaker's eyes to the other. Each dart is a move of about 40 ms followed by a hold. The functions are pure with a seeded state, so tests can check the split and limits, and the editor preview and the game agree.

## Cloth that hangs

Mara's top and trousers were cut from the body's own faces and offset a few millimetres. They share the body's skin weights, so they follow animation for free, but cloth cut this way clings like paint. Real cloth falls from the fullest point of a form, such as the bust, and is pulled back toward the body only as fast as its tension allows.

I did not build a cloth simulation. The drape works in cylindrical coordinates around a vertical axis, split into columns of 1 degree. Going down each column, the radius may fall by at most 0.5 per metre of height, so a point keeps the larger of its own radius and what the points above carry down. A column restarts after an empty stretch longer than 1.2 cm, which is what an armhole is, so the strap above does not hold the side panel out. The top ends 2 cm above the trousers' rim, and a tuck pulls the part of the top below the waistband back under the trousers. Mara's top hangs up to 11.9 mm off her body, and Ruth's up to 33.4 mm.

On Ruth the top showed through the waistband in green tongues. Probing in Blender found three causes. A 6 cm slit up her belly's midline came from selecting the trousers' faces by leg and pelvis weights. Fixing that first sleeved her hands in trouser cloth, because her hands hang at waist height and finger vertices weigh to the finger bones, so the band now requires torso weight and excludes finger bones. And the drape hung the top's ragged lower edge in front of the rim, so the drape now ends higher and the trousers sit 6 mm off the skin instead of 4.5.

![Before: green tongues below the hem](/images/2026-12-03-photoreal-plan-closed/ruth-waist-tongues.jpg "Ruth's waist from the front: pointed green tongues of the top show below its hem over the trousers.")

![After: tucked](/images/2026-12-03-photoreal-plan-closed/ruth-waist-tucked.jpg "The same area after the three fixes: the top ends at the waistband and the trousers show nothing green.")

## Where the look stands

![Mara in the soft-window rig, with the necklace and the draped top](/images/2026-12-03-photoreal-plan-closed/front-drape-brows.jpg "Mara at the end of the plan: the necklace, part, freckles, eyes and a draped top are in place.")

The planned features are done and the reference look was not reached. Region measures, my render first and the reference second: cheek luma 0.574 / 0.607, forehead 0.738 / 0.726, nose 0.673 / 0.648, lips 0.550 / 0.504, hair 0.166 / 0.169. Hue and luma match within a few hundredths, and the picture still does not read as a photograph. Three things read as computer graphics, most visible first:

1. **The hair cards.** They are streaks with stepped ends at the sides, and the hair's fine detail at 1 pixel is 0.114 against 0.189 in the reference. The card atlas is still the shared strand atlas, not one baked from Mara's own strands.
2. **The face.** It is smooth and doll-like, without the reference's soft asymmetry and the lines on the lips.
3. **Saturation.** The forehead is at 0.20 against 0.29, and the lips are less red.

Region measures are averages. A face of the right colour and the wrong shape satisfies them, and so does hair with the right mean brightness and none of the structure of real hair. They catch an obvious error but do not show whether a face is convincing, and the sculpting and grooming tools I built in a day are not a substitute for the work of a character artist.

Ruth showed three more limits. The face norms come from young adult averages, so the tool's proposals do not fit her. Her skin is too glossy for her age, and her brows read a little blue-grey. The largest visible gap remains a card atlas baked from each character's own strands.
