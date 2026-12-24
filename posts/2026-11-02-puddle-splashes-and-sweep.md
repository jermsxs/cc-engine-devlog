---
title: Footstep splashes in puddles, and halving the woods' CPU time
date: 2026-11-02
order: 1
summary: Water that ripples and splashes under the player, a calmer reflection, and caching that cut the woods' CPU frame work from 9.2 to 5.5 ms.
topics: outdoors, performance
cover: /images/2026-11-02-puddle-splashes-and-sweep/after-shine-game.jpg
---

The woods path has puddles, and in play they had two faults. They were too shiny, and they ignored the player. A puddle that stays perfectly still while I walk through it reads as a picture painted on the ground. I fixed the shine, added splashes, and then looked at what the whole woods frame costs on the CPU, because the splash work had added more per-frame code to a frame that was already busy.

> **In short**
>
> - **Goal:** water that looks calm and dark, and reacts when the player steps in it, without a visible cost.
> - **Approach:** a scene setting that scales the water's reflection; ripples made by tilting the water's surface normal; a coverage mask so that splashes happen only where the shader draws water; caching of per-object data that does not change from frame to frame.
> - **What worked:** the ripple as a normal tilt, which needs no geometry and no texture, and the per-object cache, which removed most of the CPU time.
> - **What did not:** lowering the water's base reflectance barely changed the image, and a cheaper normal for leaves in the depth prepass saved time but changed the ambient occlusion.
> - **Result:** shiny pixels in a near puddle fell from 0.99 % to 0.59 %, and CPU work before the frame is presented fell from about 9.2 to about 5.5 ms.

![The puddle in game with the reflection at 0.4](/images/2026-11-02-puddle-splashes-and-sweep/after-shine-game.jpg "The puddle with the reflection set to 0.4. The water is still dark and mirror-smooth, and the bright patches are weaker.")

## Why the puddles were too shiny

The obvious cause is the water's base reflectance, the fraction of light a surface reflects when seen head-on. My water used the default of 0.04. Real water is about 0.02, from its refractive index of 1.33. I changed it and roughened the water slightly, and the image barely moved.

Most of the shine came from two other places.

- **Grazing angles.** On the path I see the puddles from low down and from far away, so the view is nearly parallel to the surface. At that angle every surface reflects almost everything, whatever its head-on value is. A lower base reflectance moves the head-on end of the curve and leaves the grazing end where it was.
- **Bright sky in the reflection probes.** A probe captured under the canopy contains a few very bright patches where the sky shows through. Seen at the steeper angles of a close view, these become white patches on the water.

I added a scene setting, Water Reflection, from 0 to 1. It scales three things together: the water's direct specular highlight, its ambient specular from the probes, and the weight of the screen-space reflection. At 1 nothing changes, and the woods use 0.4. Dry ground ignores the setting.

| Close view, editor flashlight off | Before | After |
|---|---|---|
| Near puddle: share of pixels with luma above 0.5 | 0.0099 | 0.0059 |
| Far puddle: share of pixels with luma above 0.5 | 0.0242 | 0.0097 |
| Ground beside the puddles, mean luma | 0.208 | 0.210 |

The ground beside the puddles did not change, so only the water got calmer.

![The same puddle with the reflection at 1.0](/images/2026-11-02-puddle-splashes-and-sweep/before-shine-game.jpg "The same view with the reflection at 1.0. The water shows bright patches where the probe sees sky.")

## Splashes that land only on water

A splash needs three things: a ring that spreads over the water, a few droplets thrown up, and nothing at all on dry ground.

The shader knows where the water is, because it works it out per pixel from the wet decal. The footsteps are tracked on the CPU, so the CPU has to decide where a splash happens. I did not want a second description of the puddle that could disagree with the first. When the first wet decal appears, a worker thread decodes the decal atlas, which takes about 0.2 s, and builds a 64 by 64 coverage mask for each wet decal from its alpha. A point's standing water is the mask value multiplied by the decal's opacity, raised the way the shader raises it. Because the formula is the same, a splash appears only where the water is visible.

The player's walk produces a footfall every 0.75 m. The feet alternate, 0.11 m to each side and 0.1 m ahead of the camera. Nothing happens while standing or in the air. A foot splashes when the water under it is at least 0.2, and the strength follows the walking speed. At most four splashes are alive at once.

### Ripples as a tilt of the normal

> **Background: ripples without geometry.** A ripple on still water is a few millimetres high. Modelling it as geometry would need a mesh far finer than anything in the scene. The usual approach leaves the surface flat and changes only its normal, the direction the shader treats as "up" for that pixel. The reflection and the highlight both depend on the normal, so a tilted normal gives a visible ripple at no vertex cost. For a circular wave the height depends on the distance from the centre minus the distance the front has travelled. The tilt is the slope of that height. It points along the line away from the centre, and it is added to the surface normal before shading.

Each ripple is a position and an age in a small constant buffer. For every water pixel the shader measures the distance from the footfall and the distance the front has reached. The slope is a cosine of the difference, with a wavelength of 4.5 cm, multiplied by a Gaussian window, so that three or four crests follow the front and the first is the highest. It fades with the square of the remaining life and with distance, because the energy of a ring spreads along a longer circle. A ripple runs for 1.6 s at 0.35 m/s. The cost is four loop iterations for pixels on water, and nothing is stored in a texture.

![A footstep's rings, enlarged](/images/2026-11-02-puddle-splashes-and-sweep/splash-rings.jpg "A footstep in the puddle, enlarged. Faint concentric rings run out over the dark water.")

### Droplets

Each splash throws 32 droplets, drawn as 1 cm round blobs and lit and fogged like rain. A droplet follows `p(t) = p0 + v0*t + 0.5*g*t^2` for 0.5 s, so its position follows directly from its start and its age, and no simulation step is needed. The cost is the draw of 32 small blobs.

![The droplets a frame earlier, enlarged](/images/2026-11-02-puddle-splashes-and-sweep/splash-droplets.jpg "The droplets a frame earlier, enlarged. Small pale blobs lift above the rings.")

Tests check that splashes appear only on wet decals, inside the water and not outside it, once per stride, never while standing or airborne, and never more than four at a time. In game, the exit log counts the splashes, and the frames show the rings and a faint crown of droplets.

## Where the woods frame went

With the splashes in, I measured the woods frame at 1440p on an RTX 4070, first on the GPU and then on the CPU.

| GPU pass | ms |
|---|---|
| Depth prepass | 4.54 |
| Lit (opaque) | 3.87 |
| Volumetrics | 0.81 |
| Post | 0.65 |
| Ambient occlusion | 0.56 |

The prepass is the largest pass. It draws about 13 million triangles, nearly all of them leaves, and runs its pixel shader 44 million times, which is 12 times per screen pixel. I tried four changes.

- **Wind off:** saved 0.05 ms, so the vertex shader is not the cost.
- **Stopping the leaf pixel shader after the alpha cut-out:** saved 1.45 ms, but then no normals are written, and ambient occlusion needs them.
- **A geometric normal instead of the normal map:** saved 0.6 ms but changed the occlusion on leaves, on 0.5 % of pixels everywhere. I rejected it.
- **Sampling only the two textures leaves need:** saved 0.2 ms with an identical image. I kept it.

![The rejected change](/images/2026-11-02-puddle-splashes-and-sweep/rejected-geometric-normal-diff.jpg "Rejected: geometric normals for leaves in the prepass. Top: the frame. Bottom: the difference from before, multiplied by 8. The change is spread over the leaves' ambient occlusion.")

The leaf prepass stays the largest cost. The next lever is fewer leaf pixels, not cheaper ones, and that is a larger piece of work than this pass.

### The CPU was nearly as slow as the GPU

The benchmark reported 10.4 ms for the record phase against 11.0 ms on the GPU. Part of that figure is the benchmark's serial submission waiting for the GPU, so it did not say where the CPU time went. I timed each section with temporary timers.

> **Background: why caching saves CPU time.** A renderer works out the same facts about every object on every frame: its world matrix, the inverse-transpose matrix used for normals, its bounding box in world space. For an object that does not move these are identical every frame, so recomputing them is wasted work, and the cost grows with the object count. The woods have 18,831 objects. The standard remedy is to store the result beside the object and rebuild it only when the object's transform or box changes. The risk is a stale value. The cache must be invalidated everywhere its input can change, and a missed place produces a bug that is hard to see.

| CPU section (ms) | Before | After |
|---|---|---|
| Cascade fit (every caster's bounds) | 0.65 | 0.17 |
| Shadow casters built (18,831 objects, 7.7k casters) | 1.23 | 0.90 |
| Shadow casters sorted | 0.68 | 0.49 |
| Casters of the 5 shadow faces collected and hashed | 1.47 | 0.64 |
| Camera's object loop | 2.80 | 1.05 |
| Camera's draws sorted | 1.20 | 0.20 |
| Placements updated (new) | not present | 0.35 |
| Everything before Present (sum) | about 9.2 | about 5.5 |

Three changes account for most of it.

- **Placements.** Each object's world matrix, normal matrix and bounds were built three times a frame for all 18,831 objects. They are now kept and rebuilt only when the object changes. Last frame's matrix, which motion vectors need, comes from the same store.
- **Sort keys.** The camera's sort recomputed two keys, with a logarithm each, inside every comparison. It now sorts precomputed integer keys. The shadow casters are structs of about 120 bytes, so they are sorted as keys and laid out once.
- **Per-face work.** Each caster's part of the shadow signature, and the upload state of its meshes, were worked out once for each of the five shadow faces. They are now worked out once per frame.

## Results

A mean frame time hides hitches, because a 16 ms frame once in a few hundred barely moves the average. A fixed walk through the woods, replayed with the time of every frame recorded, shows them. Before the work it failed every time on a hitch of about 16 ms around frame 235. After it, the walk passed for the first time.

| Fixed walk through the woods | Before | After |
|---|---|---|
| Mean | 10.81 ms | 10.27 ms |
| 99th percentile | not recorded | 11.51 ms |
| Worst frame | 15.9 ms | 12.79 ms |
| Spikes | 1 | 0 |

I did not trace the hitch to one specific change. The benchmark over 12 woods poses was 2.1 % to 4.1 % faster at 11 poses and 0.3 % slower at one. The images were identical to within 0.03 of 255, which is the temporal anti-aliasing noise between two identical runs. The house, the hallway and the kitchen, rendered against a build from before the work, were also identical and within 1.6 % in GPU time.

Along the way I fixed a few smaller faults. Water-only reflection probes could be hidden behind a full-weight room probe, so they now come first. The rain pass ran for 1.6 s per footstep when its droplets fly for 0.5 s. The decal library was re-read every frame in scenes without wet decals.

Limits remain. Splashes are visible mainly when I look down, since the foot is below the eye. The droplets are faint. Rain puddles show ripples but do not splash, and the enemy and thrown props make no splashes. There is no sound yet.
