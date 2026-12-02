---
title: Coverage culling, which leaf wins a pixel, and a four-sample rebuild
date: 2026-11-26
order: 1
summary: Four measurements toward a new way to draw dense foliage, made before building anything in the renderer. They cover culling by coverage, which leaf wins a pixel, and extra visibility samples.
tags: renderer, foliage, performance
cover: /images/2026-11-26-coverage-culling/sample-mask.svg
---

[The earlier entries](/posts/2026-11-10-what-flickers-measured/) concluded that far foliage in my woods scene flickers because it is undersampled, and that nothing applied after the frame is drawn can restore the missing information. I did not want to stop at a fix for that. I wanted a different way to draw dense foliage, and I decided to find it the same way as before: one question at a time, each answered with a number before I built anything.

This entry changes nothing in the look or speed of the game. The only code is in the measuring tool, and the analysis is scratch Python that I keep beside the dumps. The work is on a scratch branch that I did not merge. It records four measurements and what each one decided.

## What decides which leaf wins a pixel

Most of the questions below depend on how a rasteriser picks the surface in a pixel, so I will describe that first.

> **Background: depth test, alpha test and sample position.** A rasteriser turns each triangle into the pixels it covers. For each pixel it does not test the whole pixel. It tests one point, the sample position, which is normally the pixel's centre. If the point lies inside the triangle, the triangle produces a fragment for that pixel, and two tests decide whether the fragment is kept.
>
> The depth test compares the fragment's depth with the depth already stored for the pixel. If the fragment is nearer, it replaces the stored one. So among all triangles whose area contains the sample point, the nearest one wins.
>
> Leaves are usually drawn as a quad with a texture, and the leaf outline comes from the texture's alpha channel. The alpha test discards fragments where alpha is below a threshold. A discarded fragment never reaches the depth test, so the leaf's transparent corners do not hide what is behind them. This is called a cut-out material.
>
> The result is that a pixel shows whichever triangle is nearest at one exact point, after the cut-out has removed the transparent parts. If a leaf is narrower than the distance between two sample points, it can fall between them and not appear at all.

My renderer also offsets the sample position by a small amount each frame, the temporal jitter that [temporal anti-aliasing](/posts/2026-11-05-temporal-upscaler/) relies on. That moves the sample point around inside the pixel from frame to frame, which is why a standing camera still sees leaves appear and disappear.

### Coverage and sample masks

Multisample anti-aliasing (MSAA) changes one thing in this picture. Each pixel gets several sample points, for example four, at fixed positions inside it. The rasteriser tests every point and stores a coverage mask: one bit per sample point, set when the triangle contains that point. Depth is stored per sample, so the depth test runs per sample too. The shading is normally run once per pixel and its result is written to the samples the triangle covers. The pixel is later resolved by averaging its samples.

![One pixel with four sample points and a leaf crossing it](/images/2026-11-26-coverage-culling/sample-mask.svg "A thin leaf crosses a pixel. Two of the four sample points lie inside it, so the coverage mask has two bits set and the leaf covers half of the pixel.")

The mask is what makes thin geometry steady. With one sample point a thin leaf either covers the pixel completely or not at all. With four it can cover one, two or three quarters, and as the leaf moves the pixel's value changes in steps of a quarter and not between zero and one. Shading cost stays near one shaded sample per pixel. The cost that grows is memory and bandwidth for the per-sample depth and the resolve.

"Coverage" in the title of this entry is that quantity: how much of a pixel a surface occupies, as opposed to which surface owns the pixel's single sample.

## 1. Culling behind leafy canopies by coverage

The first idea was about cost and not flicker. A dense canopy hides most of what is behind it, but a conventional pipeline still submits every leaf triangle behind it and only discards them in the depth test. Culling those triangles earlier would save vertex and rasterisation work. An idea from 1998 proposes culling by coverage: if the pixels a group of triangles could reach are already covered by nearer leaves, skip the group. I had not seen it measured, so I measured it.

Test setup: seven woods poses, clusters of 64 triangles, and a 10 cm margin around each cluster for wind movement. I counted the share of plant triangles that could be skipped when 1 % of the visible leaf triangles are allowed to be lost.

| Method | Plant triangles skipped |
|---|---|
| Exact per-pixel coverage | 48 to 73 % |
| Provable culls only (no visible triangle lost) | 34 to 57 % |
| A perfect oracle | 68 to 87 % |
| A cheap depth-moments pyramid | 33 to 59 % |

Walking changes the picture, because the real renderer would have to decide using last frame's depth. With last frame's depth, 51 to 72 % of plant triangles are skipped and 0.3 % of visible ones are lost. Between 45 and 120 leaf triangles pop in per frame, against about 200,000 that change by themselves. That is worth about 1.2 to 1.6 ms gross, which is not enough on its own to reach 144 fps. I later measured the saving of cluster culling in a different way and found a smaller ceiling, which [that entry](/posts/2026-11-13-cluster-culling-ceiling/) describes.

## 2. Which leaf wins a pixel

The second question was how stable the winner of a pixel is from one frame to the next. I took frames from the `long_stretch` camera path at 72 fps steps and compared each frame's winning triangles with the previous frame's. The measuring tool now also writes the winning triangle id per pixel, which is how I could do this.

- **Wind only.** 99 % of the visible leaf triangles were also visible in the previous frame.
- **Jitter only (standing still).** 61 %.
- **A 1.9 cm camera step only.** 63 %, and 40 % beyond 20 m.
- **Beyond 10 m**, 66 to 71 % of visible leaf triangles cover exactly one pixel.
- **Per frame**, a far plant pixel keeps its triangle 25 to 41 % of the time. It jumps to a surface at another depth, or to the sky, 33 to 46 % of the time.

Wind is not the cause of the flicker. The camera's sub-pixel movement is, and it is enough to change the winner of most far pixels. The far canopy behaves like a random pick among the depth layers behind each pixel, repeated every frame. That fits the undersampling explanation, and it is a more direct description of it than I had before.

## 3. The ceiling of more samples

The third measurement showed how much a larger number of samples could give, in the best case. I used `Check-MotionClarity.ps1` at 1280 by 720 native against a 2560 by 1440 render shrunk by 2 by 2, on two poses. The shrunk picture has four samples per pixel everywhere, shaded separately.

| Band | Flicker at 1280 by 720 | Flicker, 2 by 2 shrunk |
|---|---|---|
| Near | 5.6 / 7.5 % | 2.7 / 3.8 % |
| Middle | 4.2 / 3.9 % | 2.0 / 1.9 % |
| Far | 8.3 / 13.2 % | 3.6 / 8.4 % |

Flicker falls by about half, and detail rises in every band. This is the ceiling for any method that adds samples. Anything cheaper than shading all of them should be judged against this table.

## 4. Four visibility samples, shaded once (offline)

If coverage is what is missing, and shading is the expensive part, then four depth samples per pixel with a single shaded sample might recover most of the gain. This is what MSAA does for geometry edges, applied to the whole foliage canopy. I tested it offline before building it.

A 2560-wide dump stands in for a 1280-wide frame with 2 by 2 samples. In the test, one sample per pixel is shaded. Each of the other samples takes the colour of a shaded sample, in its own pixel or the eight around it, that is nearest to it in depth. I compared the result with the true four-sample shading, before the temporal resolve.

| Band | Error, one sample | Error, rebuilt | Frame-to-frame step: one / rebuilt / true four |
|---|---|---|---|
| Near | 2.5 to 2.6 | 1.3 to 1.5 | 7.1 to 7.3 / 6.2 to 6.3 / 5.9 |
| Middle | 2.6 to 3.1 | 1.3 to 1.5 | 3.5 to 5.1 / 2.7 to 3.8 / 2.6 to 3.6 |
| Far | 3.8 to 8.2 | 1.6 to 1.7 | 3.1 to 14.0 / 2.5 to 9.0 / 2.3 to 8.9 |

The rebuild closes 76 to 96 % of the steadiness gap to true four-sample shading. It also keeps the detail: 1.08 to 1.11 of the true image, where a 3 by 3 blur keeps 0.32. Matching by triangle and plant id first gave the same numbers as matching by depth alone. About a quarter of all samples borrow a neighbour's colour.

The idea works in the offline test. It is cheap in shading and cheap in concept: the prepass already exists, and it would only need more samples. The entries that follow build it and find out what that costs. [The next post](/posts/2026-11-26-visibility-samples/) describes the in-engine version.

## Checks and limits

Checks inside the measurements:

- With nothing moving and no jitter, 100 % of triangles are kept.
- Provable culls lose 0.00 %.
- The dump's totals match the 2026-11-13 run.
- The game runs and exits cleanly with the dump on, and is unchanged with it off.

Limits:

- Nothing is built in the renderer yet, and the cost of a four-sample depth and id prepass is not measured.
- The rebuild was tested before the temporal resolve, in tone-mapped brightness, on frames whose leaves are sized for 1440p.
- Two poses, day woods.

Next I planned to build an in-engine prototype: a four-sample depth and id prepass, the marking pass reading every sample, shading unchanged, and a rebuild step before the temporal resolve. Before writing up the culling result I also wanted to read two papers on the subject (Andújar et al. 2000 and Ibrahim et al. 2021), which I had not read when I made these measurements.
