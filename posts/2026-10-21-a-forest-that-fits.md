---
title: A slice of woods measured against a reference, then made fast
date: 2026-10-21
order: 2
summary: I measured the woods against a reference, built a path slice from real plants, and cut GPU time 11 to 16% with instancing and levels of detail.
topics: outdoors, performance
cover: /images/2026-10-21-a-forest-that-fits/path-start.jpg
---

After the sky, the cascaded shadows and the foliage shading, the engine could draw a forest in principle. Before building on it, I put frames of my scene next to the reference frames I am aiming for, from matching camera positions, and measured both. I had never done that for the outdoor work, and the result was poor.

Every outdoor image so far was a renderer test: box trunks, seven giant leaf cards per crown, a flat floor. The references show foliage filling nearly the whole frame in three layers (foreground bushes, mid-distance trees, a dense back wall), a rough path with roots and puddles, and a canopy that blocks most of the sun.

> **In short**
>
> - **Goal:** one slice of woods that matches the reference, and cheap enough to repeat across a whole forest.
> - **Approach:** measure first, build a 28 by 76 metre slice from real plants, then spend triangles and draw calls only where the player can see them.
> - **What worked:** instancing, simpler meshes at distance, and fading small plants out at a set range. A new shadow filter removed rings from small sun patches.
> - **What did not:** instancing without distance bands made the depth prepass slower, and raising exposure only lifted the path.
> - **Result:** GPU time fell 11 to 16% and CPU time 12 to 20% across five poses, with the slice at 2,570 draws and 7.7 million triangles.

![The woods path at its start](/images/2026-10-21-a-forest-that-fits/path-start.jpg "The start of the slice: undergrowth on both banks, round sun patches on the ground, and a glow where the path ends.")

## The measurement

I measured the first reference pose and a second, a view toward a gate and house.

| Measure | Reference, path | My scene | Reference, gate | My scene |
|---|---|---|---|---|
| Mean luma (0 to 255) | 37 | 65 | 66 | 66 |
| Saturation | 110 | 63 | 89 | 57 |
| Top / middle / bottom thirds | 37 / 37 / 36 | 49 / 72 / 74 | 85 / 62 / 52 | 51 / 68 / 79 |

Almost none of the gap was a missing shader feature. It was content, light and grade. My leaf cards were 70 cm leaves that read as a potted plant. The floor was fully sunlit and the brightest part of the frame, where in the reference the bottom is as dark as the top. The grade was neutral grey where the reference is a saturated olive-brown.

From then on I judged every visual step against the reference from matching poses, using these numbers. I also changed the order of work: build one small slice to reference quality first, then make it fast enough to scale.

## Building the slice

A script builds the slice, so any change is one command and a rebuild:

- **Ground.** A terrain mesh with a rough path, banks and hollows, with vertex colours that blend CC0 scans of dirt, mud and leaf litter.
- **Trees.** Three broadleaf trees, saplings and three bushes authored in Blender.
- **Undergrowth.** Ferns, shrubs, nettles, weeds, stumps and mossy rocks from Poly Haven, split into one model per plant.
- **Layering.** The trees leave the path open and close into a dense border band, so no gap in the middle layer shows bare sky.
- **Grade.** A new colour lookup table pulls the image to olive-brown.

A real tree has tens of thousands of leaves, far more than a scene can afford as geometry. The real-time answer is the leaf card: a flat quad carrying a texture of many leaves, with the empty texels cut away. What the viewer sees depends on how many leaves one card holds. One large leaf reads as a paper cut-out, while a branched spray of small leaves reads as foliage. My cards are now twig sprays cut from a CC0 leaf atlas.

![Two twig cards, each a branched spray of small leaves](/images/2026-10-21-a-forest-that-fits/twig-card.jpg "Two twig cards: each is a spray of small leaves, so a crown reads as many leaves and not a few large ones.")

### A shadow filter that drew rings

Building the slice exposed a fault in soft shadows. A soft edge comes from percentage-closer filtering: the shader takes several shadow-map samples around the lookup point, each a lit-or-shadowed comparison, and averages them. The spread of the samples sets the penumbra width.

My sample pattern placed every tap between half and full radius, so it behaved like a ring. A small spot of sun that came through a canopy gap, smaller than the filter radius, was sampled only by taps outside the spot. The centre read as shadow and the surroundings as lit, so every small patch of sun became a doughnut.

The replacement spreads 12 taps evenly by area over a filled disc, using golden-angle spacing: tap `i` sits at angle `i * 2.39996` radians and radius `sqrt((i + 0.5) / 12)`. The kernel is rotated each frame and averaged by temporal anti-aliasing. Interiors changed only at penumbra edges, by at most 0.2% of their pixels.

The slice ran at 6.2 ms on an RTX 4070 at 1440p. Doubling that gives about 12.4 ms on a 3060-class card, an estimate and not a measurement, inside the 16.6 ms budget before any optimisation.

## Spending triangles where they are seen

Most of the 2,570 objects are copies of a few plants. Three techniques cut the cost.

**Instancing.** Each draw call costs the CPU driver and command-processing time however few triangles it carries. If a hundred objects share a mesh, material and pipeline state, they can go out as one call: the mesh once, plus a count. The vertex shader uses an instance index to read each object's own transform and tint from a buffer. The engine used to bind one constant buffer of per-object data per draw. That data now sits in one structured buffer indexed by instance, and objects that share everything draw as one run.

I also group runs into distance bands. The depth prepass works best when near objects draw first, because a near surface writes depth and the hardware rejects the hidden pixels of farther surfaces before shading. My first instancing, with no bands, drew in arbitrary order and made the prepass slower under the canopy, from 1.45 ms to 2.33 ms. With bands it came back to 1.57 ms.

**Levels of detail.** A plant 30 metres away covers a few pixels. Drawing it with thousands of triangles wastes vertex work and, worse, GPU efficiency: the GPU shades pixels in 2 by 2 quads, so triangles smaller than a pixel leave most lanes idle. A level of detail is a simpler copy of a mesh that takes over past a set distance. A Blender script makes the copies and keeps the original's materials. Nettles and weeds keep 30% of their triangles from 7 m and 10% from 16 m. Rocks keep 20% from 4 m and 5% from 12 m, scaled by size. Switching levels on a test frame changed 0.1% of pixels, none that could be picked out in a crop. Trees have no levels yet, because their leaf cards fall apart under plain decimation.

![The reference pose with full meshes and with levels of detail](/images/2026-10-21-a-forest-that-fits/full-meshes-vs-lods.jpg "The reference pose with full meshes on the left and levels of detail on the right: the two cannot be told apart at this size.")

**Cull distance.** Beyond some distance a small plant adds almost nothing and is hidden by nearer foliage, so it can stop drawing. Doing so abruptly makes it pop, so a mesh dithers away over the last 15% of its range: each pixel is kept only if the fade value exceeds a per-pixel noise threshold. Weeds stop at 20 m, stones at 25 m, nettles and ferns at 30 m, and small shrubs at 35 m.

| Pose (1440p, RTX 4070, TAA off) | GPU before | GPU after |
|---|---|---|
| reference | 5.74 ms | 4.92 ms |
| path start | 6.06 ms | 5.15 ms |
| toward the end | 5.27 ms | 4.41 ms |
| into the bank | 4.52 ms | 4.00 ms |
| up at the canopy | 5.95 ms | 5.27 ms |

That is 11 to 16% less GPU time, which puts the slowest pose near 10 ms on a 3060-class card. The hallway, house and kitchen at 1080p were image-identical, with no pixel changing by more than 12 out of 255.

## Fixing the light

With the slice fast, I returned to the reference. Mine was too dark in the canopy and too hot in the sun patches. I measured a brightness profile in ten rows from top to bottom. The reference is nearly flat, between 30 and 42 in every row, while mine climbed from 21 at the top to about 75 just below the middle. Raising exposure only lifted the path, so four changes altered the shape instead:

- **Vignette.** The woods had inherited the kitchen's value of 0.8, which removed about half the light from the top row. The reference is barely darker at its edges, so it is now 0.45.
- **Ground.** The path used a pale, dry, cracked dirt scan at full brightness, and in sunlight it outshone everything. The reference is dark, damp earth under leaves, so the path layers are tinted darker, in the woods only.
- **Sun against sky.** The sun was thirteen times the sky, 6 over 0.45, so patches burned out while the canopy, lit mostly by sky, went black. It is now three times the sky, 3 over 1.0.
- **Sky clamp.** Sky radiance is clamped at 2 instead of 6, so gaps in the crowns no longer show as white specks.

The hue of the bright pixels already matched, so the problem was how many there were, not their colour.

![The ground, before and after](/images/2026-10-21-a-forest-that-fits/ground-before-after.jpg "Top: the pale dry path and hot patches. Bottom: darker damp earth and softer patches.")

| Reference pose, TAA on | Reference | Before | After |
|---|---|---|---|
| Mean luma | 36.7 | 34.3 | 37.1 |
| Saturation | 110 | 131 | 119 |
| Top / middle / bottom thirds | 37 / 37 / 36 | 21 / 38 / 44 | 33 / 43 / 35 |
| Pixels over 150 | 0.3% | 2.0% | 1.4% |

I also tried a higher tone-map white point, which changed nothing because the ACES curve is already flat past about 7, and a brighter unclamped sky, which flooded the path to a mean of 53. Both were dropped.

## Results

The slice matches the reference's mean brightness and top-to-bottom balance closely, and costs 4.0 to 5.3 ms at 1440p on an RTX 4070. Differences remain:

- The open path and lit banks are still brighter than the reference, 42 to 48 against 32 to 42, because the reference canopy closes over the path and mine is open above it.
- Pixels over 150 are 1.4% of the frame against 0.3%, mostly sky and sunlit leaves seen through the crowns.
- There is no tall grass and there are no puddles yet.
