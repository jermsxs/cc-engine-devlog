---
title: Water running down trunks and walls, and halving the wet cost
date: 2026-10-26
order: 2
summary: Procedural rivulets on steep wet surfaces, then a pass-by-pass measurement that removed duplicated wet work from the prepass and shelter lookups.
topics: outdoors, materials
cover: /images/2026-10-26-running-water/pier-torch.jpg
---

My wetness model treated every surface alike. A trunk or a wall got the same even water film as the ground, and the film only changed the roughness, so vertical surfaces did not look wet. I added water running down them. Then I measured what the whole wet system cost and found that much of it was work done twice.

> **In short**
>
> - **Goal:** convincing running water on trunks and walls, within the wet system's frame-time budget.
> - **Approach:** rivulets computed from world position in the pixel shader, then a pass-by-pass cost measurement of soaked against dry.
> - **What worked:** a procedural column pattern, a prepass that runs only the puddles, and a baked shelter map that needs one lookup per pixel.
> - **Result:** the wet system's extra cost fell from about +0.45 to about +0.24 ms per frame at 1440p, with no visible change in the image.

![The gate's pier in torchlight, before and after](/images/2026-10-26-running-water/pier-torch.jpg "Left: the pier with an even film. Right: water trails down the right-hand face.")

## How water behaves on a vertical surface

Water on a horizontal surface can lie as an even film or in puddles. On a steep surface it cannot. Gravity pulls it down faster than surface tension can hold a film together, so the film breaks into narrow channels, called rivulets. They run at different speeds and meander around texture in the surface. The faces between channels stay damp but carry no film. A wet trunk or brick pier is a darker surface crossed by vertical streaks, each smooth and shiny along its core with a darker trail on either side.

There are two ways to render this. An artist-driven method scrolls a flow texture down the UVs, but it needs unwrapped geometry with a consistent UV direction, and on a trunk where the UVs wrap around the cylinder the pattern would seam. A procedural method computes the rivulets from world position in the pixel shader. It works on every mesh for a few hashes per pixel. The woods have hundreds of trunks, so I chose the procedural method.

## How my rivulets work

- **Columns in world space.** The surface is divided into vertical columns about 6 cm wide. A face looking along z runs its columns along x, and a face looking along x runs them along z. The two sets blend by which way the surface faces, so a round trunk turns smoothly from one to the other.
- **Which columns run.** About half carry water, and each meanders a little through two sine waves.
- **Flow.** Along its length, each column is broken into stretches by a smoothed hashed value. The hashed coordinate advances with time at the column's own speed, 0.5 to 1.2 m/s, so the stretches slide downward.
- **Core and trail.** Inside a column a parabolic profile gives a smooth-water core (`1 - d²`) and a much wider damp trail (`1 - 0.06·d²`). The core uses the same roughness cap as the film, and its cross-section is rounded, so a light draws a thin line down the middle. The trail only darkens the albedo to 45% and lowers roughness a little.
- **Where it applies.** Only on steep, open, soaked surfaces, using the film's wetness and shelter lookups. Leaves, ground and covered walls get none.
- **Less film on steep faces.** The even film drops to a quarter on walls and trunks. In testing, wet bark read almost entirely through the film's shine, so the trunk looked the same whatever its colour and the rivulets could not show.

The effect shows on trunks a few metres away as dark streaks with sheen in their cores. A debug view showed streaks on every trunk in view and none on the ground or leaves.

![A trunk in torchlight, before and after](/images/2026-10-26-running-water/trunk-torch.jpg "Left: an even wet film. Right: dark streaks with shiny cores run down the trunk.")

A trunk directly in front of the torch is lit nearly white. The tone curve compresses bright values, so cutting a colour to a quarter moves a pixel only from 215 to 180 out of 255, and the effect is faint there. That is a property of the display transform, not a shader fault. The change cost between 0.1 ms less and 0.16 ms more across two rounds at 1440p, within run-to-run noise, and the day woods are identical because the code runs only while the world is wet.

## Measuring the cost

The whole wet system cost about 0.33 ms per frame on average, against 0.1 ms in the plan. I had measured only the total, so I extended the benchmark to report the cost pass by pass, soaked against dry, using GPU timestamp queries around each pass. Comparing the two runs of one build, with TAA off and two rounds averaged, shows which pass moves.

### The depth prepass did the wet work twice

A depth prepass renders the scene's depth, and in my engine it also writes normals and roughness for the screen-space passes that need them: screen-space reflections and ambient occlusion. Because it shares the material code with the lit pass, it ran the entire wet function: shelter lookups, film, rivulets and puddles. That alone cost +0.15 to +0.31 ms, more than the lit pass's share.

Most of that work was pointless. Reflections trace rays only for surfaces smoother than roughness 0.2, and the film never gets that smooth. Only the puddles do. Ambient occlusion barely notices a film's normal changes. The prepass now runs only the puddles, and only on level ground.

That also fixed a mismatch. The prepass had no relief height, so its puddles sat where noise alone put them, not where the lit pass drew water. It now reads the height map's unshifted tap, so reflections are traced where the water is. The puddle maths is shared between the two passes so they cannot drift apart.

### Five lookups for each covered pixel

The shelter test is eroded: a point the map calls covered asks again at four points 0.6 m round it, and counts as open if any is open. Under the canopy most ground is covered, so most pixels made five lookups, which cost about 0.15 ms.

The erosion depends only on the map, not on the pixel. A small compute pass now bakes it: each texel stores the deepest of itself and the texels 0.6 m away, which is exactly "open if any of the five is open". It runs only when a shelter map is redrawn, the near map every 6.4 m walked and the level's map every 64 m. Both maps share one 2048 × 1024 float texture. A covered pixel now makes one lookup per map, and the image does not change: mean difference 0.00, and no pixel off by more than 12 of 255.

## Results

Soaked against dry at 1440p, TAA off, two rounds averaged:

| | Before | After |
|---|---|---|
| Whole frame | +0.20 to +0.58 ms, about +0.45 typical | +0.08 to +0.46 ms, about +0.24 typical |
| Depth prepass | +0.15 to +0.31 ms | +0.03 to +0.12 ms |
| Lit pass | +0.07 to +0.32 ms | +0.03 to +0.30 ms |

Walking the path with a quick turn, the soaked GPU mean is now +0.14 to +0.18 ms over dry; it was +0.28 ms. Each benchmark pose is 0.2 to 0.45 ms faster than at the start of the day with the scene's rain on, and the image hardly changed.

![The clearing in a flash, dry and soaked](/images/2026-10-26-running-water/clearing-flash-dry-wet.jpg "Left: dry ground in a flash. Right: soaked ground with bright puddles mirroring the sky.")

Soaked ground is darker in torchlight at every pose. At the path start mean brightness falls from 25.2 dry to 19.0 soaked, and at the clearing from 16.6 to 13.1. In a flash at the clearing the 99th percentile rises from 146 to 176, because the puddles mirror the flash.

![The path start, dry and soaked](/images/2026-10-26-running-water/path-dry-wet.jpg "Left: dry. Right: soaked and raining. The ground is darker and there are rain streaks.")

The hallway, house and kitchen benchmarks show no changed pixel and timings within noise, and the day woods are unchanged, since the bake and the wet code run only while the world is wet.

Limits remain. The lit pass's wet share, +0.03 to +0.30 ms, is now most of what is left; the ripples and rivulets are the next things to measure. I have not checked whether temporal anti-aliasing smears the flowing cores while walking, because the test walk ends at a trunk the torch lights nearly white. Drips from roof edges, where the shelter map's height jumps, are not done.
