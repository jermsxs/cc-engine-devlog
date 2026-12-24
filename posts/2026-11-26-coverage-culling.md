---
title: "Why far foliage flickers: four measurements before building"
date: 2026-11-26
order: 1
summary: Before changing how dense foliage is drawn, I measured culling by coverage, which leaf wins a pixel, and the ceiling of extra samples.
topics: outdoors, performance
cover: /images/2026-11-26-coverage-culling/sample-mask.svg
---

[Earlier measurements](/posts/2026-11-10-what-flickers-measured/) concluded that far foliage in my woods scene flickers because it is undersampled, and that nothing applied after the frame is drawn can restore the missing information. I wanted a different way to draw dense foliage, not another filter. I decided to find it by asking one question at a time and answering each with a number before building anything.

This post covers four such measurements. It changes nothing in the look or speed of the game; the only code is in the measuring tool.

> **In short**
>
> - **Goal:** find a way to draw dense foliage that does not flicker at a distance, without paying for full supersampling.
> - **Approach:** measure first. How much could be culled, how stable is the surface each pixel sees, how much would more samples help, and could extra depth samples with one shading result get most of the gain?
> - **What worked:** a rebuild from four depth samples and one shaded sample closes 76 to 96% of the steadiness gap to true four-sample shading, in an offline test.
> - **What did not:** culling by coverage saves about 1.2 to 1.6 ms gross, too little to reach 144 fps alone, and a later measurement found a smaller ceiling still.
> - **Result:** the flicker comes from the camera's sub-pixel movement, not wind, and the next step is worth building.

![One pixel with four sample points and a leaf crossing it](/images/2026-11-26-coverage-culling/sample-mask.svg "A thin leaf crosses a pixel. Two of the four sample points lie inside it, so the coverage mask has two bits set and the leaf covers half of the pixel.")

## What decides which leaf wins a pixel

Most of the questions depend on how a rasteriser picks the surface in a pixel.

> **Background: depth test, alpha test and sample position.** A rasteriser turns each triangle into the pixels it covers. For each pixel it tests one point, the sample position, normally the pixel's centre. If the point lies inside the triangle, the triangle makes a fragment for that pixel, and two tests decide whether it is kept. The depth test compares the fragment's depth with the stored depth, so among all triangles that contain the sample point, the nearest wins. Leaves are drawn as textured quads whose outline comes from the texture's alpha channel, and the alpha test discards fragments below a threshold, so a leaf's transparent corners do not hide what is behind.

The result is that a pixel shows whichever triangle is nearest at one exact point, after the cut-out has removed the transparent parts. A leaf narrower than the distance between two sample points can fall between them and not appear at all. My renderer also offsets the sample position a little each frame, the jitter that temporal anti-aliasing relies on. That moves the sample point around inside the pixel, which is why a standing camera still sees leaves appear and disappear.

Multisample anti-aliasing (MSAA) changes this picture. Each pixel gets several sample points, for example four, and the rasteriser stores a coverage mask: one bit per point, set when the triangle contains it. Depth is stored per sample. Shading runs about once per pixel, and the pixel is resolved by averaging its samples. The mask makes thin geometry steady. With one point a thin leaf covers a pixel completely or not at all. With four it can cover a quarter, a half or three quarters, so the pixel's value changes in steps instead of jumping between zero and one. "Coverage" in this post means that quantity: how much of a pixel a surface occupies, as opposed to which surface owns the single sample.

## 1. Culling behind leafy canopies

The first idea was about cost. A dense canopy hides most of what is behind it, but a conventional pipeline still submits every leaf triangle behind it and discards them in the depth test. Culling a group of triangles whose pixels are already covered by nearer leaves would save vertex and rasterisation work. I had not seen this measured, so I measured it.

I used seven woods poses, clusters of 64 triangles and a 10 cm margin around each cluster for wind movement, and counted the share of plant triangles that could be skipped when 1% of the visible leaf triangles may be lost.

| Method | Plant triangles skipped |
|---|---|
| Exact per-pixel coverage | 48 to 73% |
| Provable culls only (no visible triangle lost) | 34 to 57% |
| A perfect oracle | 68 to 87% |
| A cheap depth-moments pyramid | 33 to 59% |

A real renderer would decide from last frame's depth. Doing so skips 51 to 72% of plant triangles and loses 0.3% of visible ones. Between 45 and 120 leaf triangles pop in per frame, against about 200,000 that change by themselves. The saving is worth about 1.2 to 1.6 ms gross, which is not enough alone to reach 144 fps. A [later measurement of cluster culling](/posts/2026-11-13-cluster-culling-ceiling/) found a smaller ceiling.

## 2. How stable is the winner of a pixel

The second question was how stable the winning triangle is from one frame to the next. I compared each frame's winners with the previous frame's along a walking camera path at 72 fps steps. The measuring tool now also writes the winning triangle for each pixel.

- **Wind only:** 99% of visible leaf triangles were also visible in the previous frame.
- **Jitter only (standing still):** 61%.
- **A 1.9 cm camera step only:** 63%, and 40% beyond 20 m.
- **Beyond 10 m,** 66 to 71% of visible leaf triangles cover exactly one pixel.
- **Per frame,** a far plant pixel keeps its triangle 25 to 41% of the time, and jumps to a surface at another depth, or to the sky, 33 to 46% of the time.

Wind is not the cause of the flicker. The camera's sub-pixel movement is, and it is enough to change the winner of most far pixels. The far canopy behaves like a random pick among the depth layers behind each pixel, repeated every frame. That is a more direct description of undersampling than I had before.

## 3. The ceiling of more samples

The third measurement showed what more samples could give in the best case. I compared native 1280 by 720 against a 2560 by 1440 render shrunk 2 by 2 on two poses. The shrunk picture has four samples per pixel everywhere, each shaded separately.

| Band | Flicker at 1280 by 720 | Flicker, 2 by 2 shrunk |
|---|---|---|
| Near | 5.6 / 7.5% | 2.7 / 3.8% |
| Middle | 4.2 / 3.9% | 2.0 / 1.9% |
| Far | 8.3 / 13.2% | 3.6 / 8.4% |

Flicker falls by about half and detail rises in every band. This is the ceiling for any method that adds samples, and a cheaper method should be judged against this table.

## 4. Four visibility samples, shaded once

If coverage is what is missing and shading is the expensive part, four depth samples per pixel with one shaded sample might recover most of the gain. I tested this offline before building it. A 2560-wide dump stands in for a 1280-wide frame with 2 by 2 samples. One sample per pixel is shaded, and each of the other samples takes the colour of the shaded sample, in its own pixel or the eight around it, that is nearest to it in depth. I compared this with true four-sample shading, before the temporal resolve.

| Band | Error, one sample | Error, rebuilt | Frame-to-frame step: one / rebuilt / true four |
|---|---|---|---|
| Near | 2.5 to 2.6 | 1.3 to 1.5 | 7.1 to 7.3 / 6.2 to 6.3 / 5.9 |
| Middle | 2.6 to 3.1 | 1.3 to 1.5 | 3.5 to 5.1 / 2.7 to 3.8 / 2.6 to 3.6 |
| Far | 3.8 to 8.2 | 1.6 to 1.7 | 3.1 to 14.0 / 2.5 to 9.0 / 2.3 to 8.9 |

The rebuild closes 76 to 96% of the steadiness gap to true four-sample shading and keeps the detail: 1.08 to 1.11 of the true image, where a 3 by 3 blur keeps 0.32. Matching by triangle and plant id first gave the same numbers as matching by depth alone. About a quarter of all samples borrow a neighbour's colour.

## Results and limits

The idea works offline, and it is cheap in shading and in concept: the depth prepass already exists and would only need more samples. [The next post](/posts/2026-11-26-visibility-samples/) builds it in the engine and measures what it costs.

The measurements have limits. Nothing is built in the renderer yet, and the cost of a four-sample depth and id prepass is not measured. The rebuild was tested before the temporal resolve, in tone-mapped brightness, on frames whose leaves are sized for 1440p, on two poses of the day woods. Basic checks held: with nothing moving and no jitter, 100% of triangles are kept, and provable culls lose 0.00%.
