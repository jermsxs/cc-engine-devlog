---
title: Foliage-aware upscaling, and where the walking noise really is
date: 2026-11-08
order: 1
summary: I mark foliage pixels in the prepass so the upscaler can treat them separately, then measure where walking noise sits and drop a plan to thin far leaves.
tags: renderer, foliage, performance
cover: /images/2026-11-08-foliage-aware-upscaling/fol-perf.jpg
---

At Max the woods look settled. At the lower presets they do not, and the difference shows most while walking. I wanted to know why, and whether the upscaler could do better if it knew which pixels were foliage, instead of guessing from depth and contrast. This post covers the foliage mask I added for that, what it showed, and a plan that the measurements then removed.

## Why the lower presets struggle in a forest

The presets render at a fraction of the output resolution and my temporal upscaler reconstructs the rest (described in [the temporal upscaler post](/posts/2026-11-05-temporal-upscaler/)). At 50% render scale, one render pixel covers four output pixels. A frame therefore draws a quarter to a half of the pixels that appear on screen, and the missing detail comes from history.

> **Background: why thin features are hard to upscale.** A temporal upscaler places each frame's samples into an output-resolution history. Where the surface is continuous, such as ground or a wall, a handful of samples per pixel over several frames is enough, and the history is correct. A feature thinner than a pixel is different. A leaf edge, a blade of grass or a twig covers part of an output pixel, so a jittered sample hits it on some frames and misses it on others. The upscaler cannot tell a miss caused by jitter from a real change, so it either trusts the new frame, and the feature flickers, or trusts the history, and a feature that has really moved leaves a ghost.
>
> I handle this with a thin-feature rule that keeps the history where nothing moves and the history agrees with the neighbourhood. [The thin-features post](/posts/2026-11-05-thin-features-and-dynamic-resolution/) describes it. The rule is a compromise, because it is exactly what produces ghosts when applied in motion.

A forest is thousands of edges thinner than a pixel. That is why the lower presets are affected more than a hallway, where walls and floors dominate.

## The foliage mask

The engine's depth prepass already writes a triangle id for each plant pixel. The id comes from the plant triangle compaction I built for visibility culling. Its top bit now marks foliage on every cut-out (alpha-tested) pixel and every compacted plant triangle. The compaction pass masks the bit off, so nothing else reads a changed value. The upscaler reads the target and counts foliage among its 3 by 3 samples.

In the image below, red marks the mask. Leaves, grass and ferns are marked. Trunks and the path's dirt are not.

![The foliage mask at the path start](/images/2026-11-08-foliage-aware-upscaling/mask.jpg "The foliage mask at the path start, in red. Leaves, grass and ferns are marked. Trunks and the bare path are not.")

## What the mask showed

Foliage covers 92% of the woods' screen and carries 94% of the walking noise. A foliage pixel is only about 30% noisier than a solid one. A per-pixel switch between foliage and solid has little to divide, because almost every pixel is foliage.

I measured this by giving foliage and solid surfaces different motion weights and different history boxes. The noise moved by under 2% either way.

What did help was letting foliage keep part of the thin-feature rule while moving. In motion, the box is narrow, so it drags a leaf's history toward each frame's few samples. Foliage now keeps a third of the thin-feature rule there. At that share, the picture is calmer with no added error. Applying the whole rule ghosted (noise 9.13 to 10.5).

| Preset | Walking noise before | After | Error before | After |
|---|---|---|---|---|
| Quality (77%) | 8.14 | 8.01 | 11.66 | 11.71 |
| Balanced (67%) | 8.70 | 8.49 | 12.59 | 12.59 |
| Performance (50%) | 9.13 | 8.87 | 14.65 | 14.58 |

The noise is the same measure as in [the previous day's post](/posts/2026-11-07-far-leaves-in-motion/): the part of each frame-to-frame change in a dolly walk that no blur of the true change explains, against fully converged stills of the same poses. The gain is small, 1.6% to 2.9%. It does not show in a single still image, only over frames.

![Walking at Performance, same frame, before and after](/images/2026-11-08-foliage-aware-upscaling/fol-perf.jpg "Walking at Performance (50%), same frame. Left: before. Right: foliage-aware. The change shows over frames, not in one still.")

To check that nothing else moved, I ran a live-wind dolly at 50%: flicker went from 3.13% to 3.05%. A real walk went from 10.50% to 10.42%. Moving detail was unchanged (1.29 and 1.28). The woods walk at Performance took 5.74 ms both before and after, run back to back, with no frame spikes, and native took 10.02 ms and passed. 125 of 125 tests pass.

## Where the walking noise really is

The mask suggested the next step. If foliage dominates the screen, then the content could be changed. Unreal's lower settings do this: they draw fewer, larger far leaves, so there is less sub-pixel foliage to reconstruct. My plan was to thin the far foliage at the lower presets the same way, which would also have made the frame faster.

I measured before building it. My mesh quality setting already controls how far leaves are thinned, and Low keeps each leaf at 24 pixels on screen, not 12, which thins the far leaves twice as aggressively. Walking noise at Performance was 8.85 with mesh quality Max, 8.87 at Medium and 8.74 at Low. Low gains 1.5%. The setting barely matters.

The noise map explains why. In the image, red marks the change between two walking frames that the still renders do not explain.

![Walking noise at Performance, in red](/images/2026-11-08-foliage-aware-upscaling/noise-map.jpg "Walking noise at Performance, in red. It sits on near leaves, grass and close bushes. The far canopy is calm.")

It sits on near foliage: sunlit sapling leaves a metre or two from the camera, grass blades and close bushes. The far canopy is calm. By screen band, the bottom eighth is the noisiest, at 12.2 against 7.2 at the top, and carries 17% of the total.

Near foliage crosses the screen faster than anything else when the player walks, so the upscaler has the least usable history there. A pixel on a near leaf was a different surface a frame ago. Thinning far leaves would cost detail and would fix nothing, so I dropped the plan. I also tried a softer reconstruction filter on moving foliage. It lowered the error (14.58 to between 14.15 and 14.30) but raised the noise (8.87 to between 9.00 and 9.30), so I dropped that too.

## Results and next step

The mask is in and the walking noise is slightly lower at each preset, within the range above. The main result is a measurement: 92% of the picture is foliage, 94% of the noise is on foliage, and it sits where motion is fastest. The next step follows from that. Motion blur acts on exactly those fast pixels and leaves the calm far canopy and the still picture alone. [The next post](/posts/2026-11-08-motion-blur/) describes the per-pixel motion blur I built.

DLSS remains an option if I decide to take on that one SDK.
