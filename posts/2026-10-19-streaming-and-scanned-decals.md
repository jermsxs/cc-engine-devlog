---
title: Texture streaming, photo-scan decals and a falsely shiny wall
date: 2026-10-19
order: 2
summary: Keeping only the texture detail the camera can see, dirt decals cut from photo scans, and a fix for a matte wall that reflected a distant lamp.
topics: materials, performance
cover: /images/2026-10-19-streaming-and-scanned-decals/torn-plaster.jpg
---

Photo scans made the house look real, and they created two problems. A house dressed in 2K and 4K textures will soon run out of video memory. And once the base surfaces come from photographs, the stains and marks on top look wrong if they are still drawn by script. This post covers the two fixes, texture streaming and scanned decals, and a third problem that appeared a day later: a matte wall that shone like metal under a single lamp.

> **In short**
>
> - **Goal:** keep video memory low as textures grow, make dirt look photographic, and stop a matte wall from reflecting light it never receives.
> - **Approach:** stream only the texture detail each draw needs, cut decals from CC0 photo scans and place them by rule, and scale baked reflections by the light that reaches the surface.
> - **What worked:** all three. Streaming is visually identical to loading everything, and the reflection scaling removes the false sheen.
> - **What did not:** my first theory for the sheen, over-bright pixels near the bulb, changed almost nothing.
> - **Result:** 32 of 100 textures partly resident after ten camera poses, 268 scanned decals in the house for at most 0.05 ms, and a far-wall reflection term that fell from 0.253 to 0.003.

![A torn patch of wallpaper with plaster showing underneath](/images/2026-10-19-streaming-and-scanned-decals/torn-plaster.jpg "A torn patch of wallpaper with plaster beneath it: up close this is photographic detail, not a noise blob.")

## How mip selection works

A texture is stored as a chain of copies called mips: full size, then half size, a quarter and so on down to one pixel. The whole chain costs about 4/3 of the top level.

When a pixel is shaded, the GPU measures how fast the texture coordinates change between neighbouring pixels and computes `lod = log2(texels per pixel)`. A far wall covers few pixels, so many texels fall on each one, the level is high and a small mip is used. Filtering blends the two levels on either side of `lod`, so nothing finer than `floor(lod)` is ever read.

That is the opening for streaming. The finest levels of a texture that is never seen close up are wasted memory.

## Streaming only the levels in use

Some engines learn which levels were sampled by recording them on the GPU and reading the result back a frame later. I used a cheaper route that needs no readback: the CPU estimates the level from geometry.

For each visible draw I compute how many texels of each texture land on one screen pixel at the draw's nearest point. That is the world size of a pixel at that distance multiplied by the surface's texel density, which comes from the material's tiling for walls and floors, or from the mesh's UV density for props. The finest level needed is `floor(log2(texelsPerPixel))`. The floor is deliberate, because filtering reads `floor(lod)` and the level after it. A far wall asks for a 256-pixel level, and a wall I press my face against asks for the full 2K.

The system has four parts:

- **Residency.** Every texture always keeps its levels of 128 pixels and under, so something sensible shows while finer levels load. Finer levels are read from the cooked texture file on a background thread and uploaded into a new GPU texture. The rest of the chain is copied on the GPU.
- **Safe swapping.** The GPU is still drawing the previous frame while the next is recorded, so a texture cannot be replaced under it. Each material's descriptors move to a fresh block, and the old texture is freed only when the GPU has finished with it.
- **A budget.** The default is 1.5 GB. When it is full, textures nothing has asked for in two seconds give back their fine levels first, oldest first. If that is not enough, every request becomes one level coarser.
- **No blurry first frame.** The frame that first loads a scene, the benchmark and headless screenshots load what they need at once. Only levels needed while moving arrive in the background.

![The kitchen with textures loaded whole, streamed and under a 128 MB budget](/images/2026-10-19-streaming-and-scanned-decals/kitchen-whole-streamed-budget.jpg "Left: every texture loaded whole (252.8 MB). Middle: streamed (222.7 MB). Right: forced into a 128 MB budget (123.4 MB), only slightly softer.")

The test that mattered was whether anyone could see the difference. At every camera pose no pixel differed by more than 12 out of 255, the mean difference was 0.00 to 0.01, and GPU time was within -2% to +0.4%. After ten poses, 32 of 100 textures were partial, and texture memory was 223 MB instead of 253 MB. Under a 128 MB budget the images were only slightly softer, with 70 textures partial.

The saving is modest because the house's textures total only 253 MB once compressed. It grows with every larger scan I add.

## Decals from photographs

My decals used to be generated: soft noise blobs for stains and damp, dark bands for grime. From a distance they passed. Up close they looked painted on, and real houses are dirty in specific places, where hands, water and feet go.

A decal is an image projected onto existing surfaces from a box. For each pixel, the shader moves the pixel's world position into the box's local space. If it falls inside, the shader samples the decal's image there and blends it into the surface. A stain can then sit on any wall without editing the wall's texture, and it follows the wall's relief. An angle limit between the surface normal and the box's axis stops the decal smearing around a corner.

Each object receives a list of the decals that overlap it, and each decal has a blend mode: replace the colour, multiply it, add only relief, or wet. Colour and coverage, normals and roughness live in three atlases, which are large textures holding many decal images. I enlarged them from 2048 to 4096 pixels and let a decal span several cells, so a long grime band is no longer squeezed into a square.

Eleven CC0 scans were cut into sets for leaks, rising damp, mould, peeling paint, torn plaster, handprints, smudges, scratches and dust. A script crops, masks and tints each one, builds a normal map and keeps the result matte.

Placing 268 decals by hand would be slow, so a second script reads the room rectangles, doors, switches and windows, and puts 95 of them where dirt gathers:

- rising damp along the longest clear walls, with grime upstairs;
- smudges around light switches and door latches;
- mould in damp ceiling corners, and leaks beneath windows and ceilings;
- scratches on the floor in front of doors, and dust in floor corners.

Two first attempts failed. The peeling paint was nearly invisible, so I redid it as pale plaster with a darker, torn edge. The corner mould was a single decal facing the corner, which cut both walls off along straight lines. It is now one decal per wall.

![The nursery before and after the scanned decals](/images/2026-10-19-streaming-and-scanned-decals/nursery-before-after.jpg "The nursery before (left) and after (right): mould in the ceiling corner and water running down from the window sill.")

Decals cost 0 to 2.6% of GPU time per pose, at most 0.05 ms, plus 50 MB of texture memory for the larger atlases. At most 1.6% of pixels changed, in the nursery. Since the house has more decals than the old limit of 256 per frame, decals outside the view are skipped and the nearest 512 are drawn.

![Four house rooms before and after the material work](/images/2026-10-19-streaming-and-scanned-decals/rooms-before-track-m-and-after.jpg "The parlor, kitchen, nursery and master bedroom before the photo-scan work (left) and after it (right): plaster has relief, and damp, mould and stains sit where water and dirt would be.")

## A matte wall that mirrored a lamp

With the flashlight off and only the dining-room lamp lit, the far wallpaper looked glossy. The damask pattern looked embossed and metallic. Switching reflection probes off made the wall nearly black, so the sheen came from ambient reflection and not from the lamp's direct light.

A reflection probe is a cube image of the room, captured once from one point, that surfaces sample for ambient specular light. The dining room's probe sits in the middle, near the lamp, and every point in the room reads it. The far wall is 6.8 m from the lamp and receives little light, yet it mirrored the bright near end of the room, and its normal map swept that reflection across the bumps. A wall with roughness 0.95 should reflect about 2% of what the cube holds. Here the reflection was about three times stronger than the wall's own diffuse light.

The probe knows what is visible from its centre, but not how much light reaches any other point. I take the diffuse indirect light the surface really receives, from its lightmap or from the irradiance probes, and divide it by the irradiance stored in the cube along the same normal, which is the cube's blurriest mip. Both measure the light bouncing around the room, one at the surface and one at the capture point. The ratio, clamped to 1, scales the reflection. A surface dimmer than the capture point reflects less, and one as bright or brighter keeps the reflection as baked. The cost is one extra cube sample per probe.

My first theory was wrong. I thought hot pixels beside the bulb, captured far brighter than the room, caused the glow, so I capped captured luminance at 2, as the lightmap rays already do. After rebaking, the cubes peaked at about 10 and the lamp globes were already capped at 4, so the cap alone changed almost nothing. I kept it for consistency with the lightmap.

![The dining room wall before the fix](/images/2026-10-19-streaming-and-scanned-decals/dining-before.jpg "Before, lit only by the dining lamp: the far wall around the doorway glows with a metallic sheen.")

![The dining room wall after the fix](/images/2026-10-19-streaming-and-scanned-decals/dining-after.jpg "After: the far wall is as dark as the light that reaches it.")

## Results

- On a patch of the far wall the reflection term fell from 0.253 to 0.003, and GPU time moved by less than 1.6% either way. A test checks that the scaling only ever dims.
- Texture streaming and the larger decal atlases together keep the house well inside the target of 1440p at 60 frames per second on an RTX 3060-class GPU.
- The benchmark runs with the flashlight on, and the flashlight's direct light hid the sheen, so the benchmark images barely moved. Lamp-only poses need to be measured too. The study and nursery, each lit by one lamp at one end, still need checking by eye.
- Bathroom and kitchen tiles and the wallpaper's damask print are still generated, not scanned. The light bakes also still ignore decals, and doors and props receive none.
