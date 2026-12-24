---
title: Testing foliage flicker fixes in a simulator and in the engine
date: 2026-11-29
order: 1
summary: A simulator study of foliage estimators found a coverage-mask method that beat extra samples, but built in the engine it lost to the join.
topics: outdoors, gpu
cover: /images/2026-11-29-research-program/engine-off-coverage-cover.jpg
---

Every fix I had tried for far-foliage flicker removed a few per cent of it. Before spending more time on tuning, I wanted to know whether any method could do much better, and I wanted to find out with predictions written down before each experiment. So I made the test bench trustworthy first, then ran a study in a simulator, and then built the method that survived in the engine and measured it against my best fix so far, the join.

The setting is in earlier posts: [flicker as undersampling](/posts/2026-11-10-what-flickers-measured/) and [the join](/posts/2026-11-27-the-join/), which colours extra visibility samples from a steady per-leaf table.

> **In short**
>
> - **Goal:** find out whether far-foliage flicker can be removed at its cause, not just reduced.
> - **Approach:** make the leaf table repeatable so that comparisons mean something, study estimators in a simulator with a known right answer, then build the winner in the engine.
> - **What worked:** the simulator's winner, a union of fixed coverage masks, beat four samples there on error, flicker and sharpness.
> - **What did not:** in the engine the same method steadied the picture mostly by softening it, at up to 9.0 ms.
> - **Result:** the join stayed ahead: 22 to 37 % fewer flips than an equally soft blur at +2.1 ms.

![The woods with the coverage method off, on, and the cover it computed](/images/2026-11-29-research-program/engine-off-coverage-cover.jpg "Left: off. Middle: coverage masks. Right: the cover the pass used. Standing still, off and on are almost the same picture.")

## A repeatable baseline

A GPU runs thousands of threads in no fixed order. If a result depends on which thread reaches a memory location first, two runs of the same program can differ. For a single image that is harmless, but I compare builds by differencing their images, and the leaf table carries values from frame to frame, so a small difference can feed back and grow. If a build differs from itself, I cannot claim that a change left the picture unchanged.

The engine as a whole already differs from itself in 9 to 15 pixels by more than 2 of 255, so that was the floor the table had to reach. It started at 108 pixels.

The cause was how the table was filled. The GPU works through a leaf's pixels in waves, and the first wave to reach a leaf in a frame set that frame's colour by itself. Which wave arrives first changes from run to run. Now every wave adds its colour to a per-frame sum, and the sum is folded into the leaf's steady colour later. The record grew from 32 to 48 bytes.

![Two runs of the same build with the pixels that differ marked in red](/images/2026-11-29-research-program/two-runs-before-after.jpg "Top: before, 108 pixels differ between two runs. Bottom: after, 9. The marks are enlarged.")

Two runs now differ in 9 pixels, the largest difference is 6, and that is the engine's own floor. To prove the table itself was identical, and not just the symptom gone, I dumped it from two runs. All of the roughly one million leaves had identical pixel counts, frame stamps and shares, and the output of the colouring step was bit-identical in every one of 250 frames. The first version of the fix cost +0.21 ms. Reading the whole record at once, and searching neighbours only for the best candidate, brought it to about +0.1 ms with the picture unchanged.

## Why every earlier fix only shaved the variance

A pixel shows the average radiance over its footprint. Far foliage puts many leaves into one pixel, so the true value is a sum over the share of the pixel each leaf covers, plus the share covered by the background:

```
I = sum_i A_i * c_i + A_b * c_b
```

`A_i` is the fraction of the pixel where leaf `i` is the visible surface and `c_i` is its colour. A renderer with one visibility sample per pixel shows the colour of whatever the sample hits. Averaged over jitter positions that equals the true value, so it is unbiased, but its variance is large: for dark leaves and bright sky gaps it is about as large as the signal.

The temporal resolve averages samples over frames, giving the newest frame weight `alpha`. With valid history, the variance that remains is about `alpha / (2 - alpha)` of one sample's. That is 0.026 when standing still (`alpha` = 0.05) and 0.21 when walking (`alpha` = 0.35), a factor of eight. The resolve cannot use a lower `alpha` in motion, because after the camera moves by one leaf's width, a pixel's history belongs to different leaves.

More samples cut variance by their count at best, and a steady per-leaf colour removes only the shading part, which is a small share. The open question was whether the random draw itself could be removed by estimating the expected pixel directly.

## A simulator with a known answer

I tested ideas in a scratch simulator: a canopy of sub-pixel leaf triangles in front of trunks and bright sky, a camera that stands still or moves sideways, and a ground truth supersampled exactly each frame. Each method is scored on error against the truth, frame-to-frame noise of that error (what reads as flicker), lasting bias and sharpness.

> **Background: a truth must be finer than the method it judges.** A supersampled truth takes many point samples inside a pixel and averages them. It is exact only up to the density of those points. A method that works on a grid of its own can match the truth well simply because the grids coincide, which makes the score partly circular.

The study ran four rounds:

1. **Per-leaf visibility, learned over time.** A leaf of a tenth of a pixel is hit about once in twenty frames, so a learned estimate is noise.
2. **Transmittance, no learning.** Each leaf's share of the pixel is hidden by the shares in front of it. It is very steady, with 8 % of pixels changing sign per frame against 31 to 37 % for sample-based methods, but too dark, because slivers along one pixel edge overlap more than independence assumes.
3. **Sub-pixel cells.** Transmittance per cell looked like a clear win over four samples.
4. **A finer truth.** The truth in rounds 1 to 3 was an 8 by 8 grid, as coarse as the cells, and it flattered them. With a 16 by 16 truth the cells were biased and round 3 did not hold. I had believed that result for a day.

What survived is the simplest form. For each small leaf, a 64-bit mask records which of 64 fixed points in the pixel the leaf covers. The masks are combined with a bitwise OR, and the pixel becomes `cover * leaf_colour + (1 - cover) * background`, where `cover` is the number of set bits divided by 64. There is no random draw, no jitter and no per-leaf history. Because the points are fixed, a leaf in a given position always produces the same mask, so the image changes only as the leaves really move.

The idea has old roots: the A-buffer (1984) and the coverage sampling of CSAA (2006). I found no prior use of fixed, unjittered masks with one unordered colour to replace stochastic visibility for opaque sub-pixel foliage, though that rests on two searches, not a full survey.

In the simulator, walking, with leaves of 0.7 px:

| | Error | Flicker against one sample | Sharpness |
|---|---|---|---|
| One sample and resolve | 0.106 | 1.00 | 0.59 |
| Four samples and resolve | 0.053 | 0.53 | 0.83 |
| 64-point mask | 0.040 | 0.28 | 0.94 |

The mask won on all three measures for leaves from 0.4 to 1 px, standing, walking and running. At 2 px it was steadier and sharper but less accurate. Of fifteen predictions made in advance, seven held, four failed and four held in part.

![Simulator, walking: the truth, one sample, four samples and the 64-point mask, with each one's change from the previous frame below](/images/2026-11-29-research-program/sim-walk-truth-1s-4s-mask64.jpg "Top: the truth, one sample, four samples, the mask. Bottom: change from the previous frame. The mask's leaves are almost as still as the truth's.")

## Building the mask pass in the engine

The pass is off by default, with no render targets and no work when off. After the depth prepass, the far plants are drawn again with conservative rasterization, which covers every pixel a triangle touches. Each leaf under a size limit sets its 64 bits in a 128-bit target, using the blend unit's logic operation to OR them. The 64 points form a rook pattern, so no two share a row or column. A composite step turns the bits into cover and blends leaf colour over the background.

Cost was the first problem: 24.4 ms, because every far leaf ran the pixel shader with no depth test. A full-screen step now writes each pixel's depth pushed back by 1.5 times, so hidden leaves fail an early depth test. The vertex shader also drops leaves that are too big for the pass. That brought the pass from 15.6 ms to 4.0 ms to 3.0 ms (limit 1 px², starting at 20 m). What remains is vertex work: with every leaf culled there, the pass still costs 2.65 ms, about the price of drawing the far leaves once more.

## What the engine said

**At the designed limit it does almost nothing.** At 1 px², far-band flicker moved from 7.86 to 7.72 % on one pose and not at all on the other. The engine has very few leaves under a pixel, because thinning the far canopy grows the kept leaves, so they stay 6 to 12 px long. The regime where the simulator's mask won hardly exists in these woods.

**At larger limits it steadies, mostly by softening.** The mask is exact at any size, so raising the limit makes it an exact edge coverage. I measured it with the join's method: sign flips and detail in small-leaf pixels, over two walking stretches, compared with the same image blurred until it is equally soft. That comparison matters because a plain flicker count rewards any blur. Far band, two walks:

| | Flips against an equally soft blur | Detail against off | Cost |
|---|---|---|---|
| Coverage, 1 px², from 20 m | -0 / -0 % | -2 / -0 % | 3.0 ms |
| Coverage, 36 px², from 20 m | -12 / -6 % | -13 / -6 % | 4.2 ms |
| Coverage, 64 px² (the cap), from 10 m | -13 / -15 % | -16 / -15 % | 9.0 ms |
| Join, two samples | -37 / -32 % | -9 / -7 % | +2.1 ms |
| Join, four samples | -48 / -45 % | -13 / -10 % | +3.1 ms |

Against an equally soft blur, the 64 px² mask gained 13 to 25 % and lost 12 to 16 % of fine detail. The join at two samples gained 22 to 37 %, lost 2 to 9 % and cost a quarter as much. My motion-clarity script alone made the 64 px² run look sharper than off, which is a blind spot: it retakes its settled stills with the same switch, those stills were softer too, and the comparison hid the loss.

## Why the simulator's winner lost

1. **The leaves are not sub-pixel.** The simulator used 0.7 px leaves. The engine's far leaves are 6 to 12 px, so the mask only improves their edges.
2. **The colour is borrowed.** In the simulator each leaf brought its own true colour. In the engine the cover is filled with a 5 by 5 mean of neighbouring leaf pixels, and exact coverage times a blurred colour is mostly a blur. The join colours each sample from that leaf's own table entry, which is why it beats an equally soft blur and the mask does not.

The mask pass is also dearer. It cannot go below 2.65 ms from 20 m.

## Results

Coverage masks as built are closed: they cost more, soften more and steady less than the join. One idea is left that I would test next, the join's leaf-table colour combined with the mask's exact cover in place of two or four point samples. It is worth building only if the mask pass gets cheaper than its 2.65 ms vertex floor, which would mean sharing the prepass's leaf draws. The simulator also needs fixing before I trust it again: leaves as big as the engine's, and a colour source as poor as the engine's.

One method lesson stands out. A supersampled truth must be finer than any grid the estimator uses, and an engine result has to be judged against an equally soft blur.
