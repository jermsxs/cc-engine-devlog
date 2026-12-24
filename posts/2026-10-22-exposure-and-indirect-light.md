---
title: Local exposure and screen-space bounce light for the woods
date: 2026-10-22
order: 1
summary: One exposure fails across a forest frame. I added partial eye adaptation, local tone mapping on a bilateral grid and a screen-space bounce light.
topics: image, lighting
cover: /images/2026-10-22-exposure-and-indirect-light/game-after-walk.jpg
---

The woods were close to the reference in average brightness, but their shade was wrong in a specific way: crushed to black in some places and flat grey-brown in others. Two causes stood out. The first was exposure, the choice of which scene brightness becomes which screen brightness. The second was missing indirect light, the light that bounces from one surface onto another.

> **In short**
>
> - **Goal:** shade that keeps detail and colour without lifting the sky or changing the picture's average brightness.
> - **Approach:** adapt exposure only part of the way, tone-map regions separately on a bilateral grid, and add a bounce light computed from the screen.
> - **What worked:** local exposure raised the darkest 5% of the gate view from 3 to 9, against 10 in the reference, with the mean within a point. The bounce gives bushes and banks volume.
> - **What did not:** pivoting local exposure on mid grey brightened every woods view at once, and the far view stays about half as bright as its reference.
> - **Result:** 0.06 to 0.08 ms for local exposure, and up to 0.8 ms more GPU time for the bounce on an RTX 4070 at 1440p.

![The game after walking the path](/images/2026-10-22-exposure-and-indirect-light/game-after-walk.jpg "The game after walking the path: no smearing and no stale bounce, with a mean of 36.5.")

## Why one exposure fails

A forest spans a huge range of brightness. Open sky can be a thousand times brighter than shade under the trees, and a display shows a narrow slice of that. The renderer keeps light in linear units and multiplies by an exposure factor before tone mapping, the step that compresses the range for the screen.

Auto-exposure picks that factor from the frame:

1. A compute pass builds a histogram of log2 luminance over the frame, 64 bins from -12 to 4.
2. It averages between two percentiles, so a few very bright or dark pixels do not dominate.
3. It converts the average to an exposure value with `EV100 = log2(L) + log2(100 / 12.5)`, where 12.5 is the usual calibration constant that lands the average on mid grey.
4. The multiplier is `1 / (1.2 * 2^EV)`, and the current value moves toward the target by exponential smoothing, with separate speeds for brightening and darkening, like an iris.

The weakness is that one number serves the whole frame. Choose it for the shade and the sky burns white. Choose it for the sky and the shade drops to black. A photographer dodges and burns, and the eye adapts locally.

![One exposure window against local exposure](/images/2026-10-22-exposure-and-indirect-light/exposure.svg "With one exposure the shade falls outside the range the screen can show; local exposure lifts it into range and leaves the sky where it was.")

Before changing anything I read what the meter reported. Every woods view metered between EV100 -5.5 and -6.6, below the woods' floor of -3, so all seven poses sat on the floor and the exposure behaved like a fixed film exposure.

## Partial adaptation

If adaptation were complete, every scene would be exposed so its average becomes mid grey. A dark forest would be as bright as a sunlit field and nothing would feel dark. An eye does not compensate fully, and a dark place keeps looking darker.

The target exposure now moves only part of the way from an anchor toward the metered value: `target = anchor + adaptation * (metered - anchor)`. An adaptation of 1 meters every scene to mid grey, and 0 holds the anchor as a fixed exposure. The woods use 0.2 with an anchor of -2.2.

## Local exposure on a bilateral grid

Local tone mapping adjusts regions separately. The simple method blurs the image, treats the blur as each pixel's local brightness, and compresses the difference. A plain blur averages across the edge between bright sky and dark trunks, which makes a halo around every edge.

A bilateral filter weights neighbours by distance and by how similar their brightness is, so it does not blur across strong edges. A bilateral grid makes this cheap: the image is splatted into a small 3D grid whose axes are screen position and luminance, so each cell holds only pixels of similar brightness. The grid is blurred, which is inexpensive because it is small, and read back at a pixel's own position and luminance. A pixel in the sky never contributes to a pixel in the trees.

My grid is 64 by 36 cells with 32 luminance slices, 16 stops at half a stop each. The post-process pass rewrites each pixel's log luminance:

```
offset = base - key
scale  = highlights if offset > 0, otherwise shadows
result = key + offset * scale + (logL - base) * detail
```

`base` is the region's brightness from the grid, `logL` is the pixel's own, and `key` is the pivot. A `shadows` value of 0.6 scales the distance of dark regions below the key by 0.6, lifting them toward it. `detail` scales the difference between a pixel and its region, so it sets fine contrast independently of the region's level. `highlights` stays at 1, because the references' skies are bright.

My first version pivoted on mid grey, which brightened every woods view at once because the woods sit far below it. The pivot is now the frame's own metered average, so the overall level holds and only the regions move toward each other. The woods use shadows 0.6 and detail 1.1.

| Pose (0 to 255 scale) | Mean before to after (reference) | Darkest 5% before to after (reference) |
|---|---|---|
| Gate close | 57.8 to 58.6 (58.2) | 3 to 9 (10) |
| Gate far | 33.6 to 36.9 (66.1) | 2 to 6 (16) |
| Path | 36.8 to 38.3 (36.7) | 4 to 9 (15) |

The change is meant to be small: dark pixels rise while the mean stays within a point or two.

![The gate view before and after local exposure](/images/2026-10-22-exposure-and-indirect-light/exposure-gate-before-after.jpg "Left: before. Right: after local exposure. The shade under the trees opens slightly and the sky is unchanged.")

The far view is still about half as bright as its reference. The meter shows why: it reads only 0.46 EV darker than the path view, while its reference is 1.8 times brighter. The gap is in the light and the content, with open sky and haze over the house and a sunlit bank, not in the exposure. Local exposure costs 0.06 to 0.08 ms. At its default settings every hallway, house, kitchen and woods benchmark image is identical to before, so the interiors keep them.

## Screen-space bounce light

Under the canopy everything was lit by the probes and the sky. The light bouncing off a sunlit bush onto its neighbour was missing, so shade looked flat where it should take the colour of its surroundings.

My probes supply a low-frequency version of bounce light, baked offline. Screen-space global illumination adds a high-frequency local part at run time from what the camera already has: the depth buffer and the previous frame's lit image. For each pixel it samples nearby screen positions, treats each as a small surface reflecting its colour, and adds the light from samples that face the pixel. Its limits are real. It can only use what is on screen, so a lit bush behind the camera lights nothing. A depth buffer holds only the front surface, so thickness has to be assumed. And it is noisy, so it needs denoising.

It pairs with ambient occlusion. A classic horizon search treats everything behind a depth sample as solid, so one thin branch blocks the whole hemisphere behind it, and occlusion in a leafy scene comes out too strong. Bitmask ambient occlusion (Therrien et al., 2023) fixes that. Each slice of the hemisphere is cut into 32 sectors stored as a 32-bit mask. A sample sets the bits between its front surface and a back surface a fixed thickness behind it, so a thin branch blocks only its own sectors. Visibility is the share of bits left unset. The same masks identify new light: when a sample sets sectors that nothing set before it, those sectors take that sample's colour as bounce.

My occlusion pass already marched two slices per pixel. It now splits each into 32 sectors of equal cosine-weighted share and assumes a thickness of 0.5 m behind what the depth buffer shows. New sectors take their colour from the previous frame, reprojected, after anti-aliasing, at half resolution, weighted by whether the sample's lit side faces the pixel. The result is denoised with the visibility and added to the ambient light. The old multi-bounce approximation is dropped where the real bounce is on, and lightmapped surfaces skip the bounce because their lightmaps already hold it. The woods use a radius of 2 m, down from the occlusion-only 0.55 m, and an occlusion strength of 1.0 instead of 1.4, because with the bounce the old strength darkened every pose by 3 to 4 levels.

![Indirect light only, before and after](/images/2026-10-22-exposure-and-indirect-light/indirect-only-view.jpg "The indirect-light debug view. Left: before the bounce. Right: with it. The foliage picks up the colour of its neighbours.")

The bounce is about 5% of indirect light on average and up to 20% in the hollows of bushes, so it changes the shape of the shade more than its level. The path view now matches its reference's mean, 36.8 against 36.7. The far view's gap stays open, because this light is local and does not reach that far.

## Results

On the RTX 4070 at 1440p the occlusion pass went from 0.18 ms to between 0.53 and 0.82 ms, and the GPU frame grew by 0.0 to 0.8 ms. The slowest view is 6.3 ms, about 12.6 ms on a 3060-class GPU by estimate. The bounce is off by default, so the hallway, house and kitchen are unchanged.

Open problems:

- A dark smudge on the path in the indirect-only view also appears without the bounce, so I suspect a probe buried in the ground.
- Bent normals for the probe lookup are not done.
- The bounce reads only what is on screen.
- The far view still needs sunlit, backlit woods near the gate, which is a job for lighting and aerial perspective and not for exposure.
