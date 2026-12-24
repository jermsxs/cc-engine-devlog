---
title: Sun patches along the path and shadows that no longer pop in
date: 2026-10-24
order: 2
summary: Why the path had round coins of sun, how aiming the sun down the path opened broad patches, and how a fixed far shadow face stops late pop-in.
topics: outdoors, lighting
cover: /images/2026-10-24-sun-patches/patches-after.jpg
---

In the reference the path is crossed by broad, irregular patches of sunlight, cut by the shadows of limbs. In mine the ground was spotted with small round coins. A small gap in a canopy projects a round image of the sun, so I had already made the gaps larger, and it was not enough. This time I measured what the sun was doing, and found a cause that no amount of gap tuning could reach.

A second problem showed up while I walked toward the house: its shadow appeared from nowhere as I came within 50 m. Both problems are about where light and shadow begin and end, and both are fixed here.

> **In short**
>
> - **Goal:** broad, irregular sun patches on the path, and shadows that never switch on as the player approaches.
> - **Approach:** read the sun's own visibility, then aim the sun down the opening the path makes in the canopy; add a fixed shadow face behind the cascades.
> - **What worked:** sunlit ground at the reference view rose from 0.3% to about 21%, and the far shadows now fade in without a pop.
> - **What did not:** removing trees, leaving limbs bare and thinning crowns reached only 1 to 19% of sunlit ground.
> - **Result:** the reference view's mean is 37.5 against 36.6, at a cost of 0.1 to 0.2 ms.

![The path after the change](/images/2026-10-24-sun-patches/patches-after.jpg "The reference view after: the sun comes down the corridor, and the patches are broader and cut by the shadows of limbs.")

## Looking from the sun's side

The engine has a debug view that colours each pixel by how much of the sun it can see. At the reference view before the change, only 0.3% of the ground saw the sun at all.

![Sun visibility at the reference pose before the change](/images/2026-10-24-sun-patches/sun_visibility_before.jpg "Sun visibility before the change: almost everything is dark, and only leaves in the crowns and a few coins on the ground see the sun.")

The sun crossed the woods at an azimuth of 115 degrees and 35 degrees up, and its light passed so many crowns that it reached the ground only through pinholes. The rest of the ground's brightness was sky light. I had tinted the ground brighter to compensate, which hid the problem without solving it.

### Why the angle matters

Foliage attenuates light like any absorbing medium. If the canopy has leaf density `k` per metre and a ray crosses a vertical thickness `T`, the fraction that passes is about `exp(-k * T / sin(e))`, where `e` is the sun's elevation. The path length is `T / sin(e)`, which is 1.41 times longer at 45 degrees and 1.74 times at 35 degrees. Because the transmitted fraction falls exponentially with path length, a lower sun loses light fast. What survives arrives through small scattered gaps, and each small gap throws a round image of the sun. Broad patches need gaps that line up along the ray, which happens where few plants lie along it, such as a corridor.

I measured the share of ground in the sun at the reference view for different sun directions and plant changes:

- Across the woods it stayed under 1% at elevations from 35 to 50 degrees.
- Removing all the big trees reached only 19%.
- Leaving 25 to 60% of the trees' limbs bare reached only 1 to 8%. I did not keep that trial option.
- Along the path's corridor it opened up. An azimuth of 155 degrees at 45 degrees up gave 21% at the reference view and 12% at the path start, with the trees unchanged.

![A sun across the woods against a sun along the path](/images/2026-10-24-sun-patches/sun-direction.svg "A schematic from above, not to scale: across the woods, rays meet trunks and crowns; along the path, they run down the opening in the canopy.")

The woods keep all their plants. The sun now comes from behind the player, a little to the right, through the opening that the path makes in the canopy.

### Retuning around it

With real patches the old tuning was wrong in three ways. At an intensity of 3 the patches were four times as bright as the shade, so the sun came down to 0.4. The ground tints I had added to compensate for the missing sun are about halved. Exposure went up to +1.4 EV.

I measured at the reference view, where the ground is the lower 45% of the frame and a patch is a region brighter than 1.8 times the ground's 35th percentile.

| | Ground | Shade | Patch / shade | Patches (count, mean size) | Frame mean |
|---|---|---|---|---|---|
| Reference | 39.5 | 24.2 | 2.74 | 124, 442 px | 36.6 |
| Before | 41.3 | 24.5 | 2.64 | 139, 435 px | 36.0 |
| After | 42.9 | 24.3 | 2.85 | 149, 397 px | 37.7 |

The share of ground counted as "in sun" looked the same before and after, 36.2% and 35.3%, because before the change the metric counted ground lit only by the sky. The sun's actual visibility went from 0.3% to about 21%.

![The path before the change](/images/2026-10-24-sun-patches/patches-before.jpg "The reference view before: small round coins and sky-lit ground.")

At the gate, the close view went from 63.5 to 57.6 against the reference's 58.2, and the house front now stands in shade under a bright sky as it does there. The far gate view fell from 38.1 to 31.1 against 66.1, a gap that was already large. GPU time rose by 0.1 to 0.2 ms at most views, because more sunlit pixels run the shadow filter.

## Shadows that appeared on approach

The sun's four cascades reach 50 m from the camera, and past them every point counted as fully lit. The house's shadow and the far trees' shadows switched on as each came within 50 m.

Any shadow system covers a finite region, and at its boundary a surface is either shadowed or not. A surface that crosses the boundary changes between the two, and the eye sees a pop. The same happens at the edge of the last cascade, at a seam between cascades, and when a caster changes level of detail or reaches its cull distance. Common remedies are to extend the range at coarser resolution, to fade shadow strength out (which hides the pop but loses far shadows), to dissolve casters instead of cutting them, or to cover everything that never moves with a separate coarse map drawn once and cached. I used the last.

One more face now sits behind the cascades. It is a 1024-pixel tile over the whole woods, fitted to every caster that never moves and has no cull distance. It does not follow the camera, so it is drawn once and reused from the cache. The last cascade fades into it exactly as cascades fade into each other, over the outer tenth of its tile, so nothing switches on. Doors, bodies, the enemy and small plants that come and go with distance stay out of it, or it would need redrawing.

It also helps the turning fix from the previous post: with something standing behind it, the last cascade can wait its turn during a quick turn like the others. In the quick-turn test the shadow time fell from 0.40 to 0.22 ms and the average frame from 7.28 to 7.12 ms. Renders walking toward the house from 20 to 44 m differ only by noise. Seen from 45 m up, the crowns past 50 m are shadowed now, where the old build lit everything past the last cascade.

## Olive leaves and haze

Sunlit leaves measured a luma of 153 against the reference's 95, and were yellower, with blue to red at 0.42 against 0.55. Measuring the bright region showed that the source was my own bushes: the leaf atlas is a saturated yellow-green, and a leaf that faces the sun takes the light in full. Every tree and bush is now shifted toward olive, and the bushes are darkened further because they stand in the sun at eye height. Sunlit leaves are at 125, still a little bright.

The top rows of the frame were too dark, 26 to 30 against 36, because in the reference they are distant trees seen through bright haze. Air between the camera and an object absorbs some of its light, with transmittance `T = exp(-s * d)`, and scatters sun and sky light toward the camera. The colour the eye receives is `C = C0 * T + Lair * (1 - T)`, a blend from the object's own colour toward the air's, so distant things lose contrast and take on the air's tone, which is how a viewer reads depth. I raised the fog's ambient glow from 0.15 to 0.6 so far banks separate in depth, and lowered exposure by 0.15 EV to hold the mean, giving +1.25 EV.

![Before and after the olive leaves and haze](/images/2026-10-24-sun-patches/olive-before-after.jpg "Left: yellow sunlit bushes and a dark far end. Right: olive bushes, and haze that separates the far banks.")

| Reference view | Frame mean | Top rows | Sunlit leaves (luma, blue/red) |
|---|---|---|---|
| Reference | 36.6 | 36, 35, 39 | 95, 0.55 |
| Before | 36.2 | 26, 30, 27 | 153, 0.42 |
| After | 37.5 | 30, 35, 33 | 125, 0.49 |

## Results and what failed

The path now has broad patches cut by limb shadows, and distant shadows fade in smoothly. The hallway and house benchmarks are identical, and the kitchen differs by at most 1 out of 255. The walk test is unchanged at 7.68 ms against 7.63 ms, with no hitches.

Two attempts were dropped. Thinning the crowns out to 62 m raised sunlit ground only from 14.5% to 15.6%, because with the sun ahead that stretch is shaded by big trees and bushes at 57 to 70 m that close the view in dark trunks. And lowering local exposure's shadow lift from 0.6 to 0.4 gave only +0.9 at the far gate view, which looks straight into the sun with its foreground in the shade of the bushes ahead. In the reference the sun falls on the foreground from the side. That needs a layout or sun change at the gate, not a tint.

The far gate view is still far from its reference, at 35 against 66, and patches farther than 45 m down the path would need openings there too.
