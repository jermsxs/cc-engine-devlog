---
title: What flickers, measured; a sharper picture while walking
date: 2026-11-10
order: 1
summary: I tested each idea for steadier foliage as a scratch change, kept only the one that measured as a gain, and recorded why the rest failed.
tags: renderer, post-processing, foliage
cover: /images/2026-11-10-what-flickers-measured/moving-before-after.jpg
---

After [the previous entry](/posts/2026-11-09-far-foliage-in-motion/) the picture while walking was sharper, but I noticed that the ground plants now flickered more than the far leaves. I also wanted to know what other engines do about this that mine does not, and I wanted measured answers, not guesses.

So I tried each idea as a scratch shader or a copy of an asset, measured it with the motion-clarity script before building anything, and kept the result either way. One change passed. This entry describes it, then the ideas that failed and why, and the method that let me tell the difference.

## What the measurement is

The script is `Scripts/Check-MotionClarity.ps1`, which I introduced in the previous entry. It moves the camera forward at walking pace, captures eight frames, and renders a settled still at the pose of each frame. It then compares each moving frame to its still in three distance bands, and it prints these numbers:

- **Detail kept.** The sharpness of the moving frame relative to the still. A value of 1 means no loss, and a value below 1 means blur or haze.
- **Brightness.** The mean of the far band against the still. A drop means something dark is being averaged in or something bright is being rejected.
- **Flicker.** How much a pixel changes from one frame to the next, beyond what the stills themselves change.

I use the two numbers together. Detail kept tells me whether an idea blurred the picture. Flicker tells me whether it steadied the picture. An idea that lowers flicker by blurring is not a gain, because the picture is steady only because it has lost the detail that flickered. Most of the ideas below failed that test.

## The change that passed: trust an unchanged history

> **Background: the history and the clip box.** Temporal anti-aliasing keeps a history image, the result of previous frames, reprojected to the current camera. Each frame blends a small share of the new samples into it. A pixel's history can be stale, for example when something has moved or lit up since, so the history colour is clipped to the range of colours around the pixel in the current frame. The clip removes stale colours, but it also removes correct ones: a thin leaf that is correctly in the history but is not in this frame's neighbourhood is clipped away. That loses detail.
>
> A cheaper test avoids this. If the mean colour of the history's local neighbourhood agrees with the mean colour of the current frame's neighbourhood, the history is describing the same surface, and it can be kept as it is without clipping.

My native-resolution resolve already kept its history unclipped where the two local means agreed, but only when the camera was still. I changed it to run the same test while the camera moves. Object motion and reactive light still switch it off, because in those cases agreement of the means says nothing about the history being correct. The weight of the current frame is unchanged. Only what the history holds is different.

Walking at my settings, two poses, the numbers read pose 1 / pose 2:

| | Before | After |
|---|---|---|
| Detail kept, near | 0.81 / 0.79 | 0.84 / 0.83 |
| Detail kept, middle | 0.86 / 0.82 | 0.90 / 0.86 |
| Detail kept, far | 0.87 / 0.82 | 0.92 / 0.87 |
| Far brightness against the still | 0.982 / 0.971 | 0.993 / 0.988 |
| Flicker, near | 4.4 / 5.8 % | 4.7 / 6.2 % |
| Flicker, far | 7.9 / 12.9 % | 7.4 / 12.9 % |

With live wind the gain holds: at `long_stretch` near detail went from 0.81 to 0.85 and far detail from 0.87 to 0.93. This is a clarity gain and not a flicker fix. Near flicker rose slightly, by 0.3 to 0.4 points, and I accepted that because the detail gain is larger.

![A moving frame on the far side of the path, before and after](/images/2026-11-10-what-flickers-measured/moving-before-after.jpg "A moving frame on the far side of the path. Left: before. Right: after the history is trusted where it has not changed. The leaves in the middle distance keep more of their edges on the right.")

### Checks for ghosting and flashes

Trusting more history is exactly the change that can leave trails behind moving objects, or bring back the single-frame flashes from [the walk flashes entry](/posts/2026-11-03-walk-flashes/). I checked both with a 400-frame walk replay that includes two turns, run before and after.

- **Flash pixels.** I counted pixels brighter than the 5 by 5 neighbourhood of the frames either side by 0.25, 0.4 and 0.6. The counts went from 1.12 million to 1.05 million, from 205 thousand to 182 thousand, and from 3,972 to 3,402. All three fell.
- **Trails.** I looked at the largest local differences between the two runs. There are no trails.
- **Stills.** The mean difference against the stills from before is 0.0004 of 255.
- **Tests and spikes.** All 125 tests pass. The `Check-FrameSpikes.ps1` woods walk gives a mean of 9.27 ms, a worst frame of 12.06 ms, and one spike, with a limit of three.

## Why only more samples help

The far band showed the worst flicker, 7.4 and 12.9 % even after the change. The table of failed ideas below has one cause, which I will state first.

Flicker here is undersampling, which I defined in the previous entry. A leaf narrower than a pixel is either hit by the pixel's single sample or missed by it, and the result depends on where the leaf is relative to the sample position. When the camera moves by a fraction of a pixel, the same leaf can be hit in one frame and missed in the next.

![A leaf thinner than a pixel, sampled at pixel centres in two consecutive frames](/images/2026-11-10-what-flickers-measured/undersampling.svg "A leaf 0.4 pixel wide. In frame N no sample lands on it. In frame N+1 it has moved 0.3 pixel and one sample hits it.")

The information about which pixels the leaf covers is not in a single frame at all. Anything that works on the frame after it was drawn, such as the resolve, a blur or an edge filter, can only rearrange the samples that exist. It can average them, which removes flicker and detail together, or it can trust them more, which keeps both. It cannot recover the missing coverage.

Only more samples per second of motion add that information. There are two ways to get them:

- **More samples per frame (supersampling).** Render at a higher resolution and reduce it. With 2 by 2 supersampling each pixel gets four samples per frame, so a leaf of 0.4 pixel is hit about four times as reliably.
- **More frames per second.** At twice the frame rate the camera moves half as far between frames, so a leaf changes from hit to missed less often between consecutive frames, and two consecutive frames together are again close to one frame with twice the samples.

Both need more rendering work per second of motion. I measured the second one in [a later entry](/posts/2026-11-13-cluster-culling-ceiling/).

## Ideas I measured and did not build

Every row below was a scratch implementation measured with the script.

| Idea | Result |
|---|---|
| Chunkier far canopy (Meshes Low as a stand-in), dimmer sky | Far noise 4 % lower, flicker 8 % lower. The sky change did nothing. |
| Grass with blades 3 times wider and 0.4 times as many | Near flicker 20 to 28 % lower, but it is a different plant. |
| Minimum on-screen blade width in the vertex shader | 1.5 px: no change. 3 px: 2 % lower. 5 px: 6 to 9 % lower. |
| Edge-smoothed fallback for the current frame (as in Unreal's TSR) | Near: no change. Far: 3 to 4 % lower, with detail down from 0.87 to 0.82. |
| Ambient occlusion off | No steadier by five measures. |
| History at 2 times resolution (TSR) | Far flicker 13 to 26 % lower, far detail in motion 12 to 14 % lower, and 4 times the pixels to resolve. |
| Unchanged history in motion plus a lower moving weight | Detail 0.70 to 0.75, near flicker 45 % higher. |

Some of these need a sentence of explanation.

**Wider blades and a minimum blade width.** A blade thinner than a pixel is the cause, so making it wider should help, and it does. A vertex shader that widens a blade to a minimum on-screen width reduces flicker only at 5 pixels, where the blade is no longer a blade. At 1.5 pixels the sample still misses the blade between frames. Real wider grass lowers near flicker by 20 to 28 %, but the plant is different, and the look is the thing I am trying to keep.

**Edge-smoothed fallback.** When the history is rejected, a resolve can fall back to the current frame filtered across its edges instead of the raw sample. This gave nothing near and a little far, and it lost far detail. It trades sharpness for steadiness, as every filter does.

**Ambient occlusion.** I had noticed less near flicker with it off, so I tested it. With AO off the flicker is no lower by five different measures. I also held the AO noise still and tried two upsample variants, with no change. AO darkens the space between blades, which makes the same flicker easier to see, but it is not the cause of it.

**History at 2 times resolution.** This is a temporal super-resolution design: the history is kept at twice the output size, so many jittered samples accumulate into finer cells. It is the only idea here that reduced far flicker by more than a quarter, and it cut far detail in motion by 12 to 14 %. It also needs four times the pixels in the history to be resolved every frame. The cost is the same as supersampling, with less of the gain.

**Lower moving weight.** If the current frame is weighted less, more history is kept, so the picture is steadier. Combined with an unchanged history it reduced detail to 0.70 to 0.75 and increased near flicker by 45 %. That is the history lagging behind the real image.

## Where this leaves the foliage

The far flicker is leaves thinner than a pixel, sampled once a frame. The near flicker is the edges of many thin blades crossing pixels. Nothing I built in-house removed either without blur. I do not want to depend on NVIDIA tools such as DLSS yet, so I left that comparison for later.

## Results and open issues

- The resolve keeps an unchanged history while moving. Detail kept in motion rose by 0.03 to 0.05 in every band, at no cost in time that I measured: the walk average is 9.27 ms.
- Far flicker is the same and near flicker is slightly higher. I see this as a clarity change and not a flicker fix.
- The far band is still my decision. The remaining options are supersampling above native, or changes to the foliage art.
- I want to check this build by walking it myself, in addition to the script.
