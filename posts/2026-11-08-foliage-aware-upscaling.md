---
title: Marking foliage for the upscaler, and finding where noise sits
date: 2026-11-08
order: 1
summary: A foliage mask in the depth prepass lets the upscaler treat leaves differently. Measuring it showed where walking noise really is.
topics: image, outdoors
cover: /images/2026-11-08-foliage-aware-upscaling/fol-perf.jpg
---

At the Max preset the woods look settled. At lower presets they do not, and the difference shows most while walking. I wanted to know why, and whether the upscaler would do better if it knew which pixels were foliage instead of guessing from depth and contrast. I added a foliage mask to find out. It gave a small gain, and it also showed that a plan I had for the far leaves would not help.

> **In short**
>
> - **Goal:** calmer walking at the lower presets, where the renderer draws fewer pixels than the screen shows.
> - **Approach:** mark foliage pixels in the depth prepass, then let the temporal upscaler treat them differently in motion.
> - **What worked:** letting foliage keep a third of the thin-feature rule while moving.
> - **What did not:** separate motion weights for foliage and solids, a softer filter on moving foliage, and a plan to thin far leaves at low presets.
> - **Result:** walking noise fell by 1.6% to 2.9%, and the noise was located on near foliage, not the far canopy.

## Why lower presets struggle in a forest

The presets render at a fraction of the output resolution, and my temporal upscaler rebuilds the rest (see [the temporal upscaler post](/posts/2026-11-05-temporal-upscaler/)). At 50% render scale, one render pixel covers four output pixels, so the missing detail comes from earlier frames.

> **Background: why thin features are hard to upscale.** A temporal upscaler places each frame's samples into a history at output resolution. On a continuous surface such as ground or a wall, a few samples per pixel over several frames are enough. A leaf edge, a blade of grass or a twig covers only part of an output pixel, so a jittered sample hits it on some frames and misses it on others. The upscaler cannot tell a jitter miss from a real change. If it trusts the new frame, the feature flickers. If it trusts the history, a feature that really moved leaves a ghost.
>
> I handle this with a thin-feature rule that keeps the history where nothing moves and the history agrees with its neighbourhood. [The thin-features post](/posts/2026-11-05-thin-features-and-dynamic-resolution/) describes it. In motion the rule produces ghosts, so it is a compromise.

A forest is thousands of edges thinner than a pixel. A hallway, dominated by walls and floors, has far fewer.

## The foliage mask

The depth prepass already writes a triangle id for each plant pixel. The top bit of that id now marks foliage on every cut-out (alpha-tested) pixel and every plant triangle that goes through the visibility compaction pass. The compaction pass masks the bit off, so nothing else sees a changed value. The upscaler reads the id target and counts how many of its 3 by 3 samples are foliage.

![The foliage mask at the path start](/images/2026-11-08-foliage-aware-upscaling/mask.jpg "The foliage mask at the path start, in red. Leaves, grass and ferns are marked. Trunks and the bare path are not.")

## What the mask showed

Foliage covers 92% of the woods' screen and carries 94% of the walking noise. A foliage pixel is only about 30% noisier than a solid one, so a per-pixel switch between the two has little to divide: almost every pixel is foliage. Giving foliage and solid surfaces different motion weights and different history boxes moved the noise by under 2% either way.

What helped was letting foliage keep part of the thin-feature rule while moving. In motion the clip box is narrow, so it drags a leaf's history toward each frame's few samples. Foliage now keeps a third of the rule there. The whole rule ghosted (noise 9.13 to 10.5).

Noise here is the measure from [the previous post](/posts/2026-11-07-far-leaves-in-motion/): the part of each frame-to-frame change in a steady walk that no blur of the true change explains, measured against converged still renders of the same poses.

| Preset | Walking noise before | After | Error before | After |
|---|---|---|---|---|
| Quality (77%) | 8.14 | 8.01 | 11.66 | 11.71 |
| Balanced (67%) | 8.70 | 8.49 | 12.59 | 12.59 |
| Performance (50%) | 9.13 | 8.87 | 14.65 | 14.58 |

The gain is small, and it shows over frames, not in one still image.

![Walking at Performance, same frame, before and after](/images/2026-11-08-foliage-aware-upscaling/fol-perf.jpg "Walking at Performance, same frame. Left: before. Right: foliage-aware. The change shows over frames, not in one still.")

Other checks held. In a live-wind steady walk at 50%, flicker went from 3.13% to 3.05%, and on a real walk from 10.50% to 10.42%. Moving detail was unchanged (1.29 and 1.28). The woods walk at Performance cost 5.74 ms before and after, with no frame spikes.

## A plan the measurements removed

Foliage covers most of the screen, so I considered changing the content: draw fewer, larger far leaves at the lower presets, which would also make the frame faster. I measured before building it. The mesh quality setting already controls how far leaves are thinned, and at Low it keeps each leaf at 24 pixels on screen instead of 12, which thins the far leaves twice as hard. Walking noise at Performance was 8.85 at Max, 8.87 at Medium and 8.74 at Low, so Low gains 1.5%. The setting barely matters.

The noise map shows why. Red marks change between two walking frames that the still renders do not explain.

![Walking noise at Performance, in red](/images/2026-11-08-foliage-aware-upscaling/noise-map.jpg "Walking noise at Performance, in red. It sits on near leaves, grass and close bushes. The far canopy is calm.")

The noise sits on near foliage: sunlit sapling leaves a metre or two from the camera, grass blades and close bushes. The bottom eighth of the screen is the noisiest, at 12.2 against 7.2 at the top, and carries 17% of the total. Near foliage crosses the screen faster than anything else when the player walks, so the upscaler has the least usable history there. A pixel on a near leaf was a different surface a frame ago. Thinning far leaves would cost detail and fix nothing, so I dropped the plan.

I also tried a softer reconstruction filter on moving foliage. It lowered the error (14.58 to between 14.15 and 14.30) but raised the noise (8.87 to between 9.00 and 9.30), so I dropped it as well.

## Results

The mask is in, and walking noise is lower at each preset by 1.6% to 2.9%. The more useful result is the measurement: 92% of the picture is foliage, 94% of the noise is on foliage, and it sits where motion is fastest. That points at a different tool. Motion blur acts on exactly those fast pixels and leaves the calm far canopy and the still picture alone. [The next post](/posts/2026-11-08-motion-blur/) describes the per-pixel motion blur I built.
