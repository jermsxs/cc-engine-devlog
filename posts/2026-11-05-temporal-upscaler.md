---
title: A temporal upscaler of my own: render small, rebuild from history
date: 2026-11-05
order: 1
summary: I render below screen resolution and rebuild the full image from earlier frames, using camera jitter, reprojection and per-pixel confidence.
topics: image, performance
cover: /images/2026-11-05-temporal-upscaler/stills-native-75-50.jpg
---

The woods scene costs 9.5 to 10 ms on my RTX 4070 at 1440p. My target is 60 fps at 1440p on an RTX 3060-class card, which is roughly half as fast, so the same scene would take about 19 ms there. That is over the 16.6 ms that 60 fps allows. Most of the frame scales with the number of pixels: lighting, the visibility prepass, volumetrics, ambient occlusion and post-processing. Rendering fewer pixels is the largest lever I have.

Rendering fewer pixels alone gives a blurry picture. The answer used by most current games is temporal upscaling: render small, and rebuild the missing detail from previous frames. I wrote my own instead of integrating DLSS or FSR, in line with the engine's from-scratch policy.

> **In short**
>
> - **Goal:** hold the frame budget on slower cards by rendering fewer pixels without losing the picture.
> - **Approach:** jitter the camera by a sub-pixel amount each frame, reproject last frame's result, and blend samples by how close they landed to each output pixel, keeping a per-pixel confidence.
> - **What worked:** a narrow reconstruction filter, a higher weight for new samples while moving, and a surface test that runs only where something moved.
> - **What did not:** my first, wider filter was soft, walking was soft, and thin grass flickered five times more than native.
> - **Result:** 95 to 99 % of native sharpness in stills at 75 % scale, and the woods are 27 % faster at Quality.

![The same woods view at native, 75 % and 50 %](/images/2026-11-05-temporal-upscaler/stills-native-75-50.jpg "The same woods view at native 2560 by 1440, at 75 % and at 50 % of the width and height, as crops of three renders placed side by side.")

## What resolution costs

I measured the woods benchmark at three window sizes. Mean GPU time per pose:

| Resolution | Pixels | Frame | Prepass | Lit | Volumetrics | AO | Post | TAA |
|---|---|---|---|---|---|---|---|---|
| 2560 x 1440 | 3.64 M | 9.49 ms | 2.84 | 3.64 | 0.91 | 0.59 | 0.68 | 0.32 |
| 1920 x 1080 | 2.07 M | 6.43 ms | 2.04 | 2.54 | 0.63 | 0.31 | 0.39 | 0.17 |
| 1600 x 900 | 1.44 M | 5.19 ms | 1.76 | 2.04 | 0.50 | 0.21 | 0.28 | 0.11 |

Going from 1440p to 1080p removes 3 ms, a third of the frame. Not everything scales. The prepass shrinks less than the pixel count, because dense foliage is limited by triangles as much as by pixels.

## How temporal upscaling works

> **Background: samples over time.** A rasteriser takes one sample per pixel per frame, at the pixel centre. A twig narrower than a pixel is either hit or missed, which gives jagged, shimmering edges. Temporal anti-aliasing (TAA) fixes this by moving the camera a small sub-pixel offset every frame, called jitter, so that different frames sample different positions inside the pixel, and then blending each new frame into a history buffer. Averaged over several frames, the samples approximate a higher sampling rate.
>
> A temporal upscaler uses the same idea for a different purpose. If the scene is rendered at half the width and height, each render pixel covers four output pixels, and one sample per render pixel per frame is far fewer than the output needs. But if the jitter changes each frame and the scene is still, the samples of consecutive frames land at different places. After enough frames every output pixel has had a sample close to its own centre, and the accumulated image is a full-resolution image.

Three pieces make it work.

- **A jitter sequence.** The offsets must cover a render pixel evenly. I use the Halton sequence with bases 2 and 3, which fills a square without clumping or repeating. At native resolution it has 8 points. At a lower render size the count is 8 divided by the square of the render ratio, rounded and limited to between 8 and 64, because each render pixel has to cover that many output pixels. That gives 14 offsets at 75 % (ratio 0.77) and 32 at 50 %.
- **Reprojection.** When the camera or an object moves, last frame's result no longer lines up. The motion vectors that every frame already produces say where each output pixel's content was, and the history is read there. Reading at an arbitrary position needs interpolation, which blurs, so the interpolation filter matters for sharpness.
- **Accumulation with rejection.** The history is blended with the new samples, and history that cannot be right is rejected. The usual test clamps the history colour to the range of colours in the current frame's neighbourhood. Content revealed from behind another object has no valid history at all and needs the new sample.

![Jitter offsets covering the output pixels of one render pixel](/images/2026-11-05-temporal-upscaler/jitter-coverage.svg "At 50 % scale one render pixel covers four output pixels. The jitter moves the sample into each of them in turn. The real sequence has 32 offsets at this scale.")

### Where it differs from TAA

The two share their machinery, but one assumption changes. In TAA every output pixel receives a sample every frame, within one pixel of its centre. A new sample is a reliable correction, and the history only supplies extra anti-aliasing. In an upscaler most output pixels receive no sample close to them on a given frame. Blending in the nearest render sample would blend in a value that belongs to another position, and the picture would smear. So the upscaler must know how far it can trust each new sample for each output pixel, and how much real information each pixel has gathered so far. TAA does not need the second quantity.

## How I built it

The scene, its lighting, fog, reflections and occlusion render at the smaller size. A new compute pass builds the output-size image and takes the place of TAA whenever the render is smaller than the screen. At native size TAA runs as before. Bloom, sharpening, the post-process chain and the interface run at the output size. Texture mip selection, leaf thinning and texture streaming measure in output pixels, so a lower render size does not give blurrier textures or fewer leaves.

For each output pixel the pass reads the nine render samples around it and weights each by how close it landed to the pixel centre, using its jittered position. The weight falls to 1/e at 0.38 output pixels. Each pixel also stores a **confidence**, the total sample weight it has gathered. A pixel where a sample landed squarely takes the new value much as TAA would. A pixel where nothing landed nearby has little new weight, so it keeps its history. A pixel just revealed has no confidence and takes whatever nearby samples offer. That is what lets a still view converge to full detail. The history rectification from my TAA stays: the colour box clip, the depth-based surface test, a clamp for isolated bright pixels, and an anti-flicker term.

There are three presets: Quality at 0.77 of the width and height, Balanced at 0.67 and Performance at 0.5.

## Tuning against native

I defined a capture set at 1440p: a walk through the woods, 60 frames of wind from a still camera, and stills of the woods, the night woods, the house, the kitchen and the hallway. Everything is compared with native TAA. Sharpness is the mean absolute Laplacian, a measure of fine contrast.

**The first filter was soft.** It was wider than TAA's one-pixel footprint, and the woods stills reached only 0.78 of native sharpness. Narrowing the filter and raising the sharpening by 1.6 times at 75 % brought them to 0.95 to 0.99.

**Walking was soft.** While the camera moves, the history is resampled every frame and the interpolation blurs it. The first version walked at 0.82 of native. Moving pixels now take more of each new frame the fewer samples it brings, with the motion weight divided by the ratio cubed, and walking sharpness went to 0.94.

![Woods while walking: native, first version at 75 %, tuned version at 75 %](/images/2026-11-05-temporal-upscaler/walk-before-after.jpg "Walking in the woods. Left: native. Middle: the first version at 75 %. Right: tuned at 75 %.")

**Wind flickered five times more than native.** In the wind test, 0.075 % of pixels reversed direction in brightness over 60 frames, against 0.014 % for native, mostly on thin grass blades and far leaves. A blade narrower than a render pixel is missed by some jitter offsets. On those frames the surface test saw only the ground behind the blade, read the history's depth, which was the blade's, as ground just uncovered, and threw the history away. When the blade reappeared it started from nothing. Nothing is uncovered when nothing moves, so the test now runs only where something moved. Flicker fell to 0.007 %, half of native's.

![Wind flicker maps: native, before the surface-test fix, after](/images/2026-11-05-temporal-upscaler/wind-flicker-map.jpg "Red marks pixels that reverse in brightness over 60 frames in wind. Top: native. Middle: the upscaler before the surface-test fix. Bottom: after the fix.")

## Results

At 1440p output, compared with native TAA:

| | Native TAA | 75 % | 50 % |
|---|---|---|---|
| Still sharpness (woods, night, house, kitchen, hallway) | 1.00 | 0.95, 0.99, 0.99, 0.96, 0.96 | 0.94, 0.95, 0.97, 0.93, 0.96 |
| Walking sharpness | 1.00 | 0.94 | 0.89 |
| Wind flicker (pixels reversing) | 0.014 % | 0.007 % | 0.009 % |
| Walk: flicker reversals / strong blips | 12.9 % / 3,540 | 11.6 % / 3,055 | 9.3 % / 2,213 |

GPU frame time, mean over each benchmark's poses (RTX 4070, 2560 x 1421 output):

| | Hallway | House | Kitchen | Woods |
|---|---|---|---|---|
| Before the upscaler, two runs | 4.17 / 4.04 | 4.03 / 3.91 | 3.47 / 3.34 | 9.92 / 9.53 |
| Native | 4.18 | 3.92 | 3.43 | 10.05 |
| Quality (0.77) | 3.06 | 2.88 | 2.48 | 7.28 |
| Balanced (0.67) | 2.49 | 2.35 | 2.13 | 6.33 |
| Performance (0.5) | 1.81 | 1.71 | 1.55 | 5.05 |

The upscale pass costs 0.29 to 0.33 ms, against 0.25 to 0.35 ms for TAA. The woods at Quality are 27 % faster. On a 3060-class card that should bring them to about 14.5 ms, inside the 60 fps budget. That figure is an estimate from the 4070 numbers, not a measurement on that card.

Two checks support the method. At scale 1.0, every hallway and house benchmark image is byte-identical to the build before the upscaler with TAA off. And a still scene of thin bars against the sky converges to native: the error after 96 frames is half of that after 2 frames, and the result keeps 0.91 of the fine detail at 75 % and 0.77 at 50 %.

Limits remain. Lines narrower than about half an output pixel, such as hairline rails and far twigs and wires, fade out when upscaled, because the colour box built from render samples rarely contains them. [The next post](/posts/2026-11-05-thin-features-and-dynamic-resolution/) covers that, and a controller that picks the scale automatically. At 50 %, a few small dark specks show while walking.
