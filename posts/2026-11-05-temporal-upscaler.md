---
title: A temporal upscaler of my own
date: 2026-11-05
order: 1
summary: I render the scene below the screen's resolution and rebuild the full image from earlier frames, with a jittered camera, reprojection and a per-pixel confidence.
tags: renderer, post-processing, performance
cover: /images/2026-11-05-temporal-upscaler/stills-native-75-50.jpg
---

The woods scene costs 9.5 to 10 ms on my RTX 4070 at 1440p. My target is a 1440p, 60 fps budget on an RTX 3060-class card, which is roughly half as fast, so the same scene would take about 19 ms there. That is over the 16.6 ms that 60 fps allows. Most of the frame scales with the number of pixels: lighting, the visibility prepass, volumetrics, ambient occlusion and post-processing. Rendering fewer pixels is the largest lever I have.

Rendering fewer pixels alone gives a blurry picture. The standard answer, used by most current games, is temporal upscaling: render small, and rebuild the missing detail from previous frames. I wrote my own, in line with the project's from-scratch policy, instead of integrating DLSS or FSR. This post explains how the technique works and how my version behaves. The cover image shows the same woods view at native 2560 by 1440, at 75 % and at 50 % of the width and height. These panels are crops of three renders placed side by side.

## Why resolution costs so much

I measured the woods bench at three window sizes before starting. Mean GPU time per pose:

| Resolution | Pixels | Frame | Prepass | Lit | Volumetrics | AO | Post | TAA |
|---|---|---|---|---|---|---|---|---|
| 2560 x 1440 | 3.64 M | 9.49 ms | 2.84 | 3.64 | 0.91 | 0.59 | 0.68 | 0.32 |
| 1920 x 1080 | 2.07 M | 6.43 ms | 2.04 | 2.54 | 0.63 | 0.31 | 0.39 | 0.17 |
| 1600 x 900 | 1.44 M | 5.19 ms | 1.76 | 2.04 | 0.50 | 0.21 | 0.28 | 0.11 |

Going from 1440p to 1080p removes 3 ms, a third of the frame. Not everything scales: the prepass shrinks less than the pixel count because dense foliage is limited by triangles as much as by pixels.

## How temporal upscaling works

> **Background: samples over time.** A rasteriser takes one sample per pixel per frame, at the pixel centre. A thin feature, such as a twig narrower than a pixel, is either hit or missed, which gives jagged, shimmering edges. Temporal anti-aliasing (TAA), which I described in earlier posts, fixes this by moving the camera by a small sub-pixel offset every frame (jitter), so that different frames sample different positions inside the pixel. It then blends each new frame into a history buffer. Averaged over several frames, the samples approximate a higher sampling rate.
>
> A temporal upscaler uses the same idea for a different purpose. If the scene is rendered at half the width and height, each render pixel covers four output pixels. One sample per render pixel per frame is far fewer than the output needs. But if the jitter offset changes each frame and the camera and scene are still, the samples of consecutive frames land at different places. After enough frames, every output pixel has had a sample land close to its own centre, and the accumulated image is a full-resolution image.

There are three pieces.

- **Jitter sequence.** The offset must cover the area of a render pixel evenly. I use the Halton sequence with bases 2 and 3, which fills a square without clumping or repeating a pattern. At native resolution the sequence has 8 points. At a lower render size, the number of points grows with the square of the ratio between output and render size, because each render pixel has to cover that many output pixels: 8 divided by the ratio squared, rounded and limited to between 8 and 64. That gives 14 offsets at 75 % (ratio 0.77) and 32 at 50 %.
- **Reprojection.** When the camera or an object moves, last frame's result no longer lines up. Each output pixel needs to know where its content was in the previous frame. The motion vectors that every frame already produces give that position, and the history is read there. Reading history at an arbitrary position needs interpolation, which blurs, so the interpolation filter matters for sharpness.
- **Accumulation with rejection.** The history is blended with the new samples, and history that cannot be right is rejected. The usual test is to clamp the history colour to the range of colours in the current frame's neighbourhood. Content that was revealed from behind another object (disocclusion) has no valid history at all and needs the new sample.

The jitter sequence in the diagram below shows the principle at 50 %: one render pixel covers four output pixels, and over four frames the sample lands in each of them in turn.

![Jitter offsets covering the output pixels of one render pixel](/images/2026-11-05-temporal-upscaler/jitter-coverage.svg "At 50 % scale one render pixel covers four output pixels. The jitter offset moves the sample into each of them in turn. The real sequence has 32 offsets at this scale.")

### How this differs from TAA

TAA and a temporal upscaler share their machinery, but one assumption changes. In TAA, every output pixel receives a sample every frame, at a position within one pixel of its centre. A new sample is a reliable correction for the history, and the history only has to supply the extra anti-aliasing. In an upscaler, most output pixels receive no sample close to them on a given frame. If the pass took the nearest render sample and blended it in, it would blend in a value that belongs to a different position, and the picture would smear.

So the upscaler has to know how much it can trust each new sample for each output pixel, and how much real information each output pixel has gathered so far. TAA does not need that second quantity.

## How I implemented it

The scene, its lighting, fog, reflections and ambient occlusion render at the smaller size. A new compute pass, `Upscale.hlsl`, builds the output-size image. It takes the place of TAA whenever the render is smaller than the screen. At native size TAA runs exactly as before. Bloom, the sharpen, the post-process chain and the UI run at the output size. Texture mip selection, leaf thinning and texture streaming measure in output pixels, so a lower render size does not give blurrier textures or fewer leaves.

### Reconstruction with confidence

For each output pixel, the pass reads the nine render samples around it. Each is weighted by how close it actually landed to the output pixel's centre, using its jittered position. The weight falls to 1/e at 0.38 output pixels. My first filter was wider than TAA's one-pixel footprint, and the result was soft: the woods stills reached only 0.78 of native sharpness, measured as the mean absolute Laplacian. Narrowing the filter and growing the sharpen by 1.6 times at 75 % brought them to 0.95 to 0.99.

Each output pixel also stores a **confidence**: the total sample weight it has gathered. A pixel where a sample landed squarely takes the new value in much as TAA would. A pixel where nothing landed nearby has little new weight, so it keeps its history. A pixel that has just been revealed has no confidence and takes whatever the nearby samples offer. This is what lets a still view converge to full detail.

The history rectification from my TAA stays: the colour box clip, the surface (depth) test, the speck clamp from the walk-flash fix, the wind rule that drops object motion under half a pixel, and the anti-flicker term.

### Presets

`--upscale=quality` renders at 0.77 of the width and height, `balanced` at 0.67 and `performance` at 0.5. Any other value can be set with `--render-scale=`. The editor's render scale preference now uses the upscaler as well. Bench reports, the MCP `render_stats` tool, the performance log and the Renderer panel show render size and output size.

## Tuning against native

I defined a capture set at 1440p: a walk through the woods, 60 frames of wind from a still camera, and stills of the woods, the night woods, the house, the kitchen and the hallway. Everything is compared with native TAA.

### Walking was soft

When the camera moves, the history is resampled every frame and the interpolation blurs it. The first version walked at 0.82 of native sharpness. Moving pixels now take more of each new frame the fewer samples it brings, with the motion weight divided by the ratio cubed. Walking sharpness went to 0.94.

![Woods while walking: native, the first version at 75 %, the tuned version at 75 %](/images/2026-11-05-temporal-upscaler/walk-before-after.jpg "Walking in the woods. Left: native. Middle: the first version at 75 %. Right: tuned at 75 %.")

### Wind flickered five times more than native

In the wind test, 0.075 % of pixels reversed direction in brightness over 60 frames, against 0.014 % for native. The map shows where. Thin grass blades and far leaves flickered.

A blade narrower than a render pixel is missed by some of the jitter offsets. On those frames the surface test saw only the ground behind the blade. It read the history's depth, which was the blade's, as ground that had just been uncovered, and threw the history away. When the blade reappeared on a later offset, it started from nothing. Nothing is uncovered when nothing moves, so the test now runs only where something moved. Flicker fell to 0.007 %, half of native's.

![Wind flicker maps: native, before the surface-test fix, after](/images/2026-11-05-temporal-upscaler/wind-flicker-map.jpg "Red marks pixels that reverse in brightness over 60 frames in wind. Top: native. Middle: the upscaler before the surface-test fix. Bottom: after the fix.")

## Results

At 1440p output, compared with native TAA:

| | Native TAA | 75 % | 50 % |
|---|---|---|---|
| Still sharpness (woods, night, house, kitchen, hallway) | 1.00 | 0.95, 0.99, 0.99, 0.96, 0.96 | 0.94, 0.95, 0.97, 0.93, 0.96 |
| Walking sharpness | 1.00 | 0.94 | 0.89 |
| Wind flicker (pixels reversing) | 0.014 % | 0.007 % | 0.009 % |
| Walk: flicker reversals / strong blips | 12.9 % / 3,540 | 11.6 % / 3,055 | 9.3 % / 2,213 |

GPU frame time, mean over each bench's poses (RTX 4070, 2560 x 1421 output):

| | Hallway | House | Kitchen | Woods |
|---|---|---|---|---|
| Master, two runs | 4.17 / 4.04 | 4.03 / 3.91 | 3.47 / 3.34 | 9.92 / 9.53 |
| Branch, native | 4.18 | 3.92 | 3.43 | 10.05 |
| Quality (0.77) | 3.06 | 2.88 | 2.48 | 7.28 |
| Balanced (0.67) | 2.49 | 2.35 | 2.13 | 6.33 |
| Performance (0.5) | 1.81 | 1.71 | 1.55 | 5.05 |

The upscale pass costs 0.29 to 0.33 ms, against 0.25 to 0.35 ms for TAA. The woods at Quality are 27 % faster. On a 3060-class card that should bring them to about 14.5 ms, which is inside the 60 fps budget. That figure is an estimate from the 4070 numbers, not a measurement on that card.

### Verification

- At scale 1.0, every hallway and house bench image is byte-identical to master with `--no-taa`. The woods and kitchen vary from run to run even on master. An early mismatch in one house pose came from the two builds using different texture caches.
- `UpscaleRenderTests` checks that the offsets put a sample within 0.33 output pixels of every pixel at 0.77, 0.67 and 0.5. It also checks that a still scene of thin bars against the sky converges to native: the error after 96 frames is half of that after 2 frames, and the result keeps 0.91 of the fine detail at 75 % and 0.77 at 50 %.
- The full `ctest` run passes, 122 of 122. `RendererDescriptorLayoutTests` covers the eight new descriptors.
- The woods frame-spike walk at 1440p gave a native mean of 9.96 ms, worst frame 12.36 ms and no spikes. At Quality the mean was 7.85 ms, worst 12.16 ms, with one spike, where the limit is three.

## Open issues

- Lines narrower than about half an output pixel, such as the test's hairline rails and the far twigs and wires in the game, fade out when upscaled. The colour box from render samples rarely contains them. I address this in the next post.
- At 50 % a few small dark specks show while walking.
- Rain, splashes and lightning need handling in the history, which I also cover next.
- Dynamic resolution, which picks the scale by itself, is still to do.
