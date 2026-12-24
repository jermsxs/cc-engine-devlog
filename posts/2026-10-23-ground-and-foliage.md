---
title: Muddy ground relief, pooling puddles and steadier leaves
date: 2026-10-23
order: 1
summary: The path gained parallax relief and puddles that fill hollows. A new history test in temporal anti-aliasing cut leaf flicker from 3.3% to 0.5%.
topics: outdoors, materials
cover: /images/2026-10-23-ground-and-foliage/game-after-walk.jpg
---

In the reference, the path is trampled wet mud with clods, footprints and a puddle of dark muddy water, and the canopy is a mass of small leaves. Mine was a flat, dry, cracked dirt texture with no water, under big uniform leaf cut-outs that flickered at a distance. This post covers the two fixes with the largest effect: giving the ground real depth, and making distant leaves hold still.

> **In short**
>
> - **Goal:** a wet, lumpy path with standing water, and a canopy that does not flicker.
> - **Approach:** ray-march the path's own height map, pour water into its hollows, and change what temporal anti-aliasing counts as a valid history.
> - **What worked:** relief and puddles for about 0.2 ms, and a history test that cut flicker from 3.3% to 0.5% of canopy pixels.
> - **What did not:** the first puddles were pale grey like frost, and softening grain, sharpening and lens blur moved the canopy's fine contrast only from 3.15 to 2.51.
> - **Result:** the path view's mean luminance is 37.3 against the reference's 36.7, and the slowest view is 6.67 ms on an RTX 4070.

![The game after a walk down the path](/images/2026-10-23-ground-and-foliage/game-after-walk.jpg "The game after a walk down the path: the mud relief is steady and the puddle sits dark in its hollow.")

## Ground with depth

A normal map changes how light shades a flat surface, but the silhouette stays flat and nothing moves relative to anything else as the viewpoint changes. Parallax occlusion mapping adds that effect by ray-marching through a height map:

1. For a pixel on the surface, take the view ray into the surface in tangent space.
2. Step along it in small increments, comparing the ray's height with the height map at each step.
3. At the first step where the ray falls below the stored height, read the colour, normal and roughness at that texture coordinate.

Raised clods then cover what is behind them. A second march from the surface toward the light can test whether another part of the height field blocks the sun, which gives clods small shadows. The cost is steps times texture reads per pixel, and the effect breaks down at grazing angles, so it fades with distance.

My parallax used to march only the base material's height map. Under the path that map was the leaf litter, not the mud. A material layer can now declare that it has relief, and its height map joins the march, blended by where the layer lies. The path gets 4 cm clods and the surrounding leaves keep shallow relief. Depths are measured against the deepest map, so a material without layer relief marches as before, and the hallway, house and kitchen stayed image-identical.

In a sun patch each pixel also marches 8 steps toward the sun through the relief. Parallax now reaches 14 m in the woods instead of 6, because clods of a few centimetres still read at that distance.

The mud is a CC0 scan from Poly Haven at 2k resolution. It replaces the dry dirt on the path's painted mask, warmed toward the reference's earth, with its roughness multiplied by 1.5 so it stays matte. Only the puddles are allowed to be smooth.

### Puddles that pool

Water follows the height field. It collects in low ground and its surface is flat. It is also darker than the dry surface around it, because it fills the pores that scatter light, and it mirrors what is above it.

I model this with the engine's existing wet decal. On a surface with relief, a wet decal now sets a water level through the height field, and a pixel holds water where the ground lies below that level. A faint decal leaves water only in the lowest ground, and a strong one floods every hollow beneath its level. The water inside is darker and perfectly flat.

![Ground height with water poured to two levels](/images/2026-10-23-ground-and-foliage/pooling.svg "A water level poured into a height profile: a low level fills only the deepest hollow, and a higher level fills every hollow beneath it.")

There are three puddles in the terrain's hollows and nine faint damp patches along the path.

The first puddles came out pale grey, like patches of frost.

![The first puddles: pale grey patches on the path](/images/2026-10-23-ground-and-foliage/puddle-pale-first-try.jpg "My first puddles reflected the probes' light, which over the path is the open sky.")

The woods had no reflection captures, so the water reflected the probes' light, and over the path that is open sky. A reflection capture, a cube map of the surroundings baked for a region, now sits low over each puddle, so the water shows the dark canopy with an occasional glint of sky. Screen-space reflections added almost nothing on top, at about 0.4 ms per frame, so I left them off. My first version used seven 8 m capture boxes along the path and cost about 0.3 ms, because every pixel inside a box pays, leaves included. Each capture now hugs its puddle.

![A puddle before and after](/images/2026-10-23-ground-and-foliage/puddle-before-after.jpg "Left: the old flat path. Right: damp mud with relief and a dark puddle in the hollow.")

The mean luminance at the reference view went from 36.8 to 34.6 against the reference's 36.7, because over-bright dry dirt became damp mud. Relief, sun shadow and decals together cost about 0.2 ms: where the path fills the view, the opaque pass takes 3.0 to 3.3 ms against 2.67 ms with everything off. Walking the path shows the relief steady, with no swimming.

## Leaves that hold still

Distant leaves flickered. To measure it, the game can save 16 consecutive frames. With the wind off, 3.3% of the canopy's pixels changed by more than 24 out of 255 from one frame to the next.

### How temporal anti-aliasing keeps a pixel stable

Temporal anti-aliasing (TAA) takes extra samples from time. Each frame the camera shifts by a sub-pixel jitter, so each pixel samples a slightly different point. The resolve pass takes last frame's result, finds where each pixel was using motion vectors, and blends a small share of the new frame into that history. Over several frames the history converges on an anti-aliased image.

History is valid only if it came from the same surface. If a door has opened or something has stepped out, the history is wrong and must be thrown away, or it shows as ghosting. The resolve checks by comparing last frame's depth with the current depth.

A distant leaf is thinner than a pixel. On some jitter positions it covers the pixel and on others the sky does, so the pixel's depth jumps between about 20 m and infinity from frame to frame.

### The fix

I turned things off one at a time. Without TAA the flicker vanished, and the leaf-edge dither and the shadow filter's rotation hardly mattered. The cause was the history test: history was thrown away whenever last frame's depth at a pixel differed from this frame's, which for thin leaves was nearly every frame. Each frame then showed the raw aliased result.

History is now kept when last frame's depth lies anywhere within the range of depths in the pixel's 3 by 3 neighbourhood. A leaf against the sky keeps its history because the leaf's depth is within that range, and a really new surface falls outside it and is rejected.

![Flicker before and after: the frame and the change between frames](/images/2026-10-23-ground-and-foliage/flicker-before-after.jpg "Each pair shows a frame and the per-pixel change between consecutive frames. Left: before, with leaves flickering white. Right: after, nearly black.")

With the wind off, 0.5% of pixels flicker against 3.3% before, and TAA off gives 0%. With the wind on the figure fell from 3.7% to 1.5%, and moving leaves still change a little, as they should. Panning in the woods and the house shows no ghosting. The benchmarks run with TAA off, so I checked this by panning the house with TAA on.

## Finer, more varied leaves

Against the reference my canopy was too much deep shade: 63% of the top of the image had luminance under 30, against 39% in the reference. Its fine-scale contrast was 3.15 against 1.28, because the leaves read as large uniform cut-outs.

Under a canopy most light comes from every side, from the sky and other leaves, so a shaded leaf transmits that too. The foliage shader now adds the probes' diffuse light multiplied by `(1 + transmission)`, and the shade share fell from 63% to 50%. I also re-rendered the shared twig card with leaves at 0.6 times their size and 1 / 0.6 times as many, which covers the same area but reads as foliage from a distance. Each plant gets its own tint: a brightness between 82% and 100%, 16% of plants yellowing, 6% dead and rust-brown. The tint goes through the material's albedo, so instanced drawing still batches the plants.

![The twig card before and after](/images/2026-10-23-ground-and-foliage/twig-card-before-after.jpg "The twig card: the two earlier cards on the left and the two finer ones on the right.")

![Canopy close-up before and after](/images/2026-10-23-ground-and-foliage/canopy-zoom.jpg "The canopy up close. Left: before. Right: finer leaves with more variation.")

Softer grain, TAA sharpening and lens softness together moved the fine contrast only from 3.15 to 2.51, so they stay as they were. Most of the gap is the reference's denser, smaller leaves at a distance and its haze.

## Results

| Pose | Mean, before to after (reference) | Canopy shade / mid, before to after (reference) |
|---|---|---|
| Path | 34.6 to 37.3 (36.7) | 63% / 33% to 53% / 43% (39% / 60%) |
| Gate close | 56.9 to 59.1 (58.2) | shade 35% (36%) |
| Gate far | 34.9 to 36.7 (66.1) | still limited by light |

GPU time moved by -0.1 to +0.3 ms per view, inside the benchmark's noise of up to 0.7 ms, and the slowest view is 6.67 ms, about 13.3 ms on a 3060-class card by estimate.

Open problems:

- Ground decals beyond water, such as leaf drifts, footprints and ruts, have no CC0 scans yet.
- A wet surface outside a reflection capture still reflects the sky's light and reads pale if it holds much water.
- The reference's undergrowth has thin sapling stems and vines between the bushes, and mine is bushes and ferns.
- The canopy's fine contrast is still about 2.7 times the reference's, and the far gate view is still limited by light.
