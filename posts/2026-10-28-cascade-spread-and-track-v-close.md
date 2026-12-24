---
title: Spreading shadow cascade redraws over several frames
date: 2026-10-28
order: 2
summary: A moved sun-shadow cascade is redrawn in slices over up to six frames, removing 2 to 3 ms spikes, and a costly culling idea is dropped.
topics: performance, lighting
cover: /images/2026-10-28-cascade-spread-and-track-v-close/day-path_start-before-after.jpg
---

After my last shadow fix, walking the day woods still showed a frame with 2 to 2.5 ms of shadow work every second or so, and each lightning flash at night had one or two. Each of those frames was one sun-shadow cascade moving and being redrawn in full. The average frame time was fine, but a lump in one frame is what a player feels as a stutter.

> **In short**
>
> - **Goal:** stop one cascade's redraw from landing on a single frame.
> - **Approach:** draw the cascade's new shadow map in slices of about 3 million triangles into a staging map, one slice per frame, then copy it in.
> - **What worked:** slicing, drawing casters nearest the light first, and staggering the rain maps.
> - **What did not:** occlusion culling for the depth prepass. Its set-up cost more than the most it could save, so I dropped it.
> - **Result:** the worst shadow pass fell from 3.34 to 0.49 ms in the day woods and from 2.33 to 0.90 ms at night, with the same mean frame time.

![The day woods at the path start before and after the visibility work](/images/2026-10-28-cascade-spread-and-track-v-close/day-path_start-before-after.jpg "Left: before the visibility work. Right: now. The light differs because of a re-bake and the new leaf meshes.")

## Why a sun cascade moves

A sun lights the whole level, but a shadow map has a fixed number of texels. If it spans 60 m, each texel is several centimetres wide, too coarse for the shadow of a twig a few metres away.

Cascaded shadow maps divide the camera's view into slices by distance and give each slice its own orthographic map along the light's direction. The near slice is small, so its texels are fine. The far slice is large and coarse, which is acceptable because the eye cannot see detail far away. A pixel looks up the first cascade that contains it. Three rules decide quality:

- **The split.** A linear split wastes resolution far away, and a logarithmic one gives each slice about the same texels per metre. Mine is a mix, 0.75 logarithmic.
- **The fit.** Each map is fitted to a bounding sphere around its slice, so turning the camera does not change texel size, which would make edges shimmer.
- **The snap.** A map's origin moves only in whole-texel steps, so edges do not crawl as the camera walks.

The engine allows four cascades, each on a 2048 by 2048 tile. A cascade's origin moves in steps of a sixteenth of its tile, and between moves its cached map costs nothing. That is what makes the cost arrive in lumps. When a cascade moves, its whole map is drawn again, every caster in a slice that can hold thousands of plants. In the day woods one move was about 13 million triangles, 2.4 ms after the previous fix.

## Amortising the cost

Engines often reduce shadow work by updating maps less often than the frame rate, which spreads a large cost over many frames. The common tools are per-cascade update rates, since a far cascade's soft shadows hide a slightly old map, and staggering, so two cascades due on the same frame redraw on different frames. Mine already moved at most one cascade per frame, and a far cascade moves less often because its tile covers more metres.

Neither tool helps the worst frame when a single cascade's redraw is itself large. One move cost 2.4 ms and no schedule between cascades could shrink it. I needed to cut one map's redraw into pieces.

### Drawing nearest the light first

First I made every redraw cheaper without changing its result. Leaf cards are alpha-tested: the pixel shader must read the texture to decide whether a pixel is a hole, so they cannot write depth early. They are still tested against depth already in the map. If a canopy is drawn first, its depth hides every layer below it, and those layers fail the depth test without being shaded. Drawn the other way round, they are shaded and then covered. Runs are now sorted by their nearest point to the light. The image is identical, with fewer shaded pixels: one near cascade went from 1.46 to 0.95 ms and the next from 2.32 to 1.59 ms.

### Slices

When a cascade has to move, its old map stays valid. The new one is drawn in slices into a separate 2048 by 2048 staging texture, one slice per frame. On the last slice a full-screen depth copy moves the staging map into the atlas tile, and the cascade takes its new view.

![One cascade move before and after, as shadow time per frame](/images/2026-10-28-cascade-spread-and-track-v-close/cascade-spread.svg "A move redrawn in one frame, about 2.4 ms, against the same move drawn in slices of about 0.4 ms over up to six frames.")

- **Balanced by cost.** A run's cost is its triangles, plus for alpha-tested runs a share of the texels it covers, because a masked draw is also paid per texel. One slice holds about 3 million triangles, about 0.4 ms on my RTX 4070.
- **At most six slices**, so a move takes at most 0.06 s at 100 frames a second. While one is in progress, no other cascade moves.
- **A camera cut moves cascades at once.** If the camera jumps more than 1.5 m in a frame, as with a teleport or a capture, cascades move whole for 8 frames. The same applies to a cascade with no old map to keep.

The staging map is its own 16 MB texture because the atlas is full at night. The old map is used up to six frames longer than before, and since the shadows are soft and the move is a sixteenth of a tile, a map a few frames old shows no difference.

### Lightning drawn ahead

At night the sun has no cascades between flashes, because the moon casts nothing. When lightning starts, four cascades appear at once and would have to be drawn whole. The engine knows about a second ahead when the next flash comes, so in that second the dark sun is treated as the sun, its cascades follow the camera and are spread in like the day's, and the flash finds them in place.

A final check found a bug here. The test for a camera cut only ran while the sun had cascades, so at night each prewarm saw the whole walk since the last flash as one large jump and drew all four cascades whole, at 1.3 to 2.3 ms each. The check now runs every frame.

## Results

Walks at 1440p, uncapped, 1,880 frames each:

| Walk | Mean | 99th percentile | Shadow GPU p99 / max |
|---|---|---|---|
| day, before | 9.78 ms | 11.91 ms | 2.38 / 3.34 ms |
| day, after | 9.78 ms | 10.76 ms | 0.41 / 0.49 ms |
| night, before | 10.09 ms | 12.02 ms | 0.44 / 2.33 ms |
| night, after | 10.10 ms | 12.11 ms | 0.74 / 0.90 ms |

The worst frames in two rows were present stalls with the GPU's own time normal at 9.4 ms, with an outside cause: the GPU sits at its power cap. The total work is the same and the lumps are gone, which is the intended result.

![Frame time and shadow GPU time over the day and night walks, before and after](/images/2026-10-28-cascade-spread-and-track-v-close/walk-before-after.jpg "Left: frame time over frames 200 to 2000. Right: the shadow pass's GPU time. Orange is before, blue after. The shadow spikes of 2 to 3 ms in the day walk and at the two flashes at night are gone.")

Images are unchanged to within noise: night poses differ in 0 to 3 pixels and day poses with spreading on and off in 0 to 1. The steady night shadow pass costs about 0.03 ms more.

## Rain maps that moved together

One frame every 200 to 400 frames at night still redrew three shadow faces together: the flashlight's, which redraws every frame because it moves with my hand, and the rain's shelter map and canopy map. The two rain maps follow the player and snap to the same 6.4 m grid, so they always moved on the same frame and together took 0.80 to 0.90 ms. The canopy map now keeps its old view for one frame when the shelter map moves, and a one-frame lag over a 51.2 m map changes nothing visible. The canopy tile also dropped from 1024 to 512 pixels, 10 cm texels, since its leaves are thinned to 1% and grown about 10 times to about 1.2 m. The frame where the canopy moves now costs 0.61 to 0.67 ms, and the shelter frame 0.49 to 0.51 ms.

## A baking bug, and the cost of a better light bake

Rebaking the probes after a leaf-mesh change exposed a bug in the light baker. It traced every submesh of a plant, so each leaf went in up to three times: the full leaf, its far twin and its tiny twin. The game draws only one at a time. The baker now skips the twins, and the woods bake traces 100 million triangles instead of 146 million. A test covers it.

The look changed, and I measured it. At the path start the day mean brightness fell from 77 to 70, with less glow in the distant haze and deeper shade under the trees. The twins explain little: 69.6 with them baked and 70.0 without. The rest comes from the leaf meshes having changed since the last bake. A walk after the rebake is no slower: day mean 9.78 ms and worst 11.03 ms, night mean 10.12 ms.

## A dropped optimisation

> **Background: why measure before building.** An optimisation has a ceiling, the time of the thing it removes today, and a price, the time its own machinery takes. It is worth building only if the ceiling is clearly above the price, and both can be estimated by building the first piece and measuring.

I had planned occlusion culling for the depth prepass: draw large occluders first, reduce their depth to a pyramid of conservative depths, test each object's bounding box against it, and write survivors into an indirect draw buffer. The method needs the occluders' depth before it can decide, so the prepass must split into all opaque geometry first and alpha-tested leaves after. That split alone cost 0.10 to 0.24 ms per pose, taking the night woods from 9.07 and 9.14 ms to 9.25 ms in both runs. Each culled leaf draw would also become an indirect command at about 4 µs, for some 180 draws. The ceiling I had measured earlier was 0.1 to 0.9 ms of the night prepass, about 0.3 ms typically.

The price was above the ceiling before any culling existed, so I reverted the split and dropped it. A later idea, ranked clusters of leaves, needs one indirect draw per cluster and has the same per-command overhead, so I dropped that too.

### A regression the benches found

To measure the whole visibility work I built the engine from before it and benched both builds on every scene. The house was 9% to 16% slower at seven poses with identical images. The triangle compaction from earlier picked every draw above 16,384 triangles, so a few heavy house props went through indirect draws, costing the lit pass 0.18 ms. It now picks only plants, defined as meshes with a cut-out submesh. Their trunks and twigs still count, since compacting the leaves alone lost 0.14 ms in the woods.

| Scene (GPU mean, ms) | Before | Now |
|---|---|---|
| Day woods | 9.43 (slowest 10.78) | 8.90 (slowest 9.79) |
| Night woods | 9.61 (slowest 11.71) | 9.31 (slowest 10.89) |
| Hallway, TAA off | 3.73 | 3.67, image-identical |
| Kitchen, TAA off | 3.06 | 3.06, image-identical |

![The night woods, into the bank, before and after](/images/2026-10-28-cascade-spread-and-track-v-close/night-into_the_bank-before-after.jpg "Left: before. Right: now.")

The house is image-identical and within noise: 3.64, 3.43 and 3.44 ms before and 3.46, 3.45 and 3.45 ms now. Walks have no spikes: the day walk's 99th percentile is 10.86 ms and worst 11.78 ms, and the night walk's 12.17 and 13.04 ms.

## What remains

The flashlight's shadow face redraws every frame at about 0.4 ms at night, the largest steady shadow cost left. Drawing only what is near the beam, or caching the far part, could halve it. The day woods' haze and exposure were tuned against the old bake, so I need to compare them with the reference again, and could lift the fog's ambient light or the exposure if I want the old brightness back.
