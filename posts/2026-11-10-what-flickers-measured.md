---
title: Why foliage flickers when you walk: ideas tried and measured
date: 2026-11-10
order: 1
summary: One change to the temporal resolve sharpened walking, and other ideas for steadier foliage failed. Flicker is undersampling; only more samples fix it.
topics: image, outdoors
cover: /images/2026-11-10-what-flickers-measured/moving-before-after.jpg
---

After [the clarity work on walking](/posts/2026-11-09-far-foliage-in-motion/) the picture was sharper, but the ground plants now flickered more than the far leaves. I also wanted to know what other engines do about this that mine does not. I wanted measured answers, so I tried each idea as a scratch shader or a copy of an asset and measured it before building anything. One idea passed, and the failures taught more than the pass.

> **In short**
>
> - **Goal:** steadier foliage while walking without losing detail.
> - **Approach:** test each idea in scratch form with a script that scores detail kept and flicker per distance band against converged stills.
> - **What worked:** letting the resolve keep a history that has not changed while the camera moves.
> - **What did not:** wider blades, edge-smoothed fallbacks, ambient occlusion changes, a history at twice the resolution and a lower moving weight.
> - **Result:** detail kept in motion rose by 0.03 to 0.05 in every band at no measured cost, and flicker is a sampling limit that only more samples remove.

## Two numbers, used together

The script moves the camera forward at walking pace, captures eight frames, and renders a settled still at each pose. It compares each moving frame with its still in three distance bands. I rely on two of its numbers. Detail kept is the moving frame's sharpness relative to the still: 1 means no loss, below 1 means blur or haze. Flicker is how much a pixel changes between frames beyond what the stills themselves change.

They have to be read together. An idea that lowers flicker by blurring is not a gain, because the picture is steady only because it has lost the detail that flickered. Most ideas below failed that test.

## The change that passed: trust an unchanged history

> **Background: the history and the clip box.** Temporal anti-aliasing keeps a history image, the result of earlier frames reprojected to the current camera, and blends a small share of new samples into it. A pixel's history can be stale, so it is clipped to the range of colours around the pixel in the current frame. The clip removes stale colours, but it also removes correct ones: a thin leaf that is correctly in the history but not in this frame's neighbourhood is clipped away, and detail is lost.
>
> A cheaper test avoids this. If the mean colour of the history's local neighbourhood agrees with the mean of the current frame's, the history describes the same surface and can be kept without clipping.

My native-resolution resolve already kept its history unclipped where the two means agreed, but only when the camera was still. I made it run the same test while the camera moves. Object motion and reactive light still switch it off, because there agreement of the means says nothing about the history being correct. The current frame's weight is unchanged.

Walking at my settings, two poses, written pose 1 / pose 2:

| | Before | After |
|---|---|---|
| Detail kept, near | 0.81 / 0.79 | 0.84 / 0.83 |
| Detail kept, middle | 0.86 / 0.82 | 0.90 / 0.86 |
| Detail kept, far | 0.87 / 0.82 | 0.92 / 0.87 |
| Far brightness against the still | 0.982 / 0.971 | 0.993 / 0.988 |
| Flicker, near | 4.4 / 5.8% | 4.7 / 6.2% |
| Flicker, far | 7.9 / 12.9% | 7.4 / 12.9% |

With live wind the gain holds: near detail went from 0.81 to 0.85 and far detail from 0.87 to 0.93. It is a clarity gain and not a flicker fix. Near flicker rose by 0.3 to 0.4 points, which I accepted because the detail gain is larger.

![A moving frame on the far side of the path, before and after](/images/2026-11-10-what-flickers-measured/moving-before-after.jpg "A moving frame on the far side of the path. Left: before. Right: after the history is trusted where it has not changed. Leaves in the middle distance keep more of their edges.")

Trusting more history is the change that can leave trails behind moving objects or bring back the single-frame flashes I had removed ([the walk flashes post](/posts/2026-11-03-walk-flashes/)). I replayed a 400-frame walk with two turns before and after. Counts of pixels brighter than their neighbourhood in the frames either side fell at all three thresholds (from 1.12 million to 1.05 million, from 205 thousand to 182 thousand, and from 3,972 to 3,402). The largest local differences between the runs showed no trails, and stills differ from before by 0.0004 of 255. The woods walk averages 9.27 ms.

## Why only more samples help

Far flicker was still 7.4 and 12.9% after the change. It is undersampling, as defined in the previous post. A leaf narrower than a pixel is either hit by the pixel's single sample or missed by it, depending on where the leaf sits relative to the sample position. When the camera moves by a fraction of a pixel, the same leaf can be hit in one frame and missed in the next.

![A leaf thinner than a pixel, sampled at pixel centres in two consecutive frames](/images/2026-11-10-what-flickers-measured/undersampling.svg "A leaf 0.4 pixel wide. In frame N no sample lands on it. In frame N+1 it has moved 0.3 pixel and one sample hits it.")

The information about which pixels the leaf covers is not in a single frame at all. Anything that works on the frame after it is drawn, such as the resolve, a blur or an edge filter, can only rearrange the samples that exist. It can average them, which removes flicker and detail together, or trust them more, which keeps both. It cannot recover the missing coverage.

Only more samples per second of motion add information, in two ways. Supersampling renders at a higher resolution and reduces it, so with 2 by 2 each pixel takes four samples a frame and a 0.4 pixel leaf is hit about four times as reliably. A higher frame rate moves the camera half as far between frames, so a leaf flips between hit and missed less often. Both need more rendering work per second of motion. I measured the frame-rate side in [the cluster culling post](/posts/2026-11-13-cluster-culling-ceiling/).

## Ideas that failed

Every row was a scratch implementation measured with the script.

| Idea | Result |
|---|---|
| Chunkier far canopy (Meshes Low as a stand-in), dimmer sky | Far noise 4% lower, flicker 8% lower. The sky change did nothing. |
| Grass with blades 3 times wider and 0.4 times as many | Near flicker 20 to 28% lower, but it is a different plant. |
| Minimum on-screen blade width in the vertex shader | 1.5 px: no change. 3 px: 2% lower. 5 px: 6 to 9% lower. |
| Edge-smoothed fallback for the current frame (as in Unreal's TSR) | Near: no change. Far: 3 to 4% lower, detail down from 0.87 to 0.82. |
| Ambient occlusion off | No steadier by five measures. |
| History at 2 times resolution | Far flicker 13 to 26% lower, far detail in motion 12 to 14% lower, 4 times the pixels to resolve. |
| Unchanged history in motion plus a lower moving weight | Detail 0.70 to 0.75, near flicker 45% higher. |

**Wider blades.** A blade thinner than a pixel is the cause, so widening it should help, and a vertex shader that enforces a minimum on-screen width does, but only at 5 pixels, where the blade is no longer a blade. At 1.5 pixels the sample still misses it between frames. Real wider grass lowers near flicker by 20 to 28%, but the plant is different, and the look is what I am trying to keep.

**Ambient occlusion.** I had seen less near flicker with it off. With AO off the flicker is no lower by five measures, and holding its noise still and trying two upsample variants changed nothing. AO darkens the space between blades, which makes the same flicker easier to see, but it is not the cause.

**History at twice the resolution.** In this temporal super-resolution design many jittered samples accumulate into finer cells. It was the only idea to cut far flicker by more than a quarter, but it also cut far detail in motion by 12 to 14%, and it needs four times the pixels resolved every frame. The cost is that of supersampling with less of the gain.

**A lower moving weight.** Weighting the current frame less keeps more history and steadies the picture. Combined with an unchanged history it dropped detail to 0.70 to 0.75 and raised near flicker by 45%, which is the history lagging behind the real image.

## Results

- The resolve keeps an unchanged history while moving. Detail kept in motion rose by 0.03 to 0.05 in every band, with no cost in time that I measured.
- Far flicker is unchanged and near flicker is slightly higher.
- The far flicker comes from leaves thinner than a pixel, sampled once a frame. The near flicker comes from many thin blades crossing pixels. Nothing I built removed either without blur.

The options left for the far band are supersampling above native resolution and changes to the foliage art. I also want to judge this build by walking it myself, in addition to the script.
