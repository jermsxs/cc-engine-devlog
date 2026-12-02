---
title: A repeatable leaf table, a research program, and coverage masks in the engine
date: 2026-11-29
order: 1
summary: I made the GPU leaf table repeatable and proved it, ran a simulator study of better foliage estimators, and built its winner in the engine, where the join still came out ahead.
tags: renderer, foliage, performance
cover: /images/2026-11-29-research-program/engine-off-coverage-cover.jpg
---

[The previous entry](/posts/2026-11-28-join-cost/) ended with an unexplained difference: two runs of the same build, with the same camera and frame, differed in about 110 pixels. That day I fixed it and proved the fix. In the evening I stepped back from tuning the join and wrote a research program on whether far-foliage flicker can be removed at its cause. At night I built the program's survivor in the engine and measured it against the join.

All of this is on a research branch (`render/leaf-history`) and was not merged that day. Earlier posts cover the setting: [flicker as undersampling](/posts/2026-11-10-what-flickers-measured/), [coverage culling](/posts/2026-11-26-coverage-culling/), [visibility samples](/posts/2026-11-26-visibility-samples/), [leaf history](/posts/2026-11-27-leaf-history/) and [the join](/posts/2026-11-27-the-join/).

## Why a GPU table has to be repeatable

A GPU runs thousands of threads with no fixed order between them. If a result depends on which thread reaches a memory location first, two runs of the same program can give two different results. For most images that is harmless, since a difference in the last bit of a pixel is invisible. It matters in two cases.

- **Comparisons.** I compare builds by differencing their images. If the same build differs from itself, a change of a few pixels cannot be told from noise, and I cannot claim that a cost change left the picture unchanged.
- **State that persists.** The leaf table carries values from frame to frame. A difference in the table is not a one-frame difference in a pixel, it feeds the next frames, and a feedback loop can amplify it.

I wanted a floor to compare against. Rendering with the feature off already differs from itself in 9 to 15 pixels by more than 2 of 255, so that is the floor of the engine as a whole, and the target for the table was to reach it.

## Part 1: summing the whole leaf's colour

The cause was in how the table was filled. The GPU works through a leaf's pixels in waves, and in the table without an update step, the first wave to reach a leaf on a frame gave that frame's colour on its own. The other waves only added to the pixel count. Which wave comes first changes from run to run, so the leaf's colour changed too.

Now every wave adds its colour to a sum for the frame, as the older table did. The leaf's steady colour takes the sum in later. The first wave of the next frame that sees the leaf folds the sum in, and any reader in between folds it in for itself without writing. The record keeps two sums and alternates between them each time the leaf is seen, so the first wave can read and clear the last sum while the other waves of the current frame add to the other. The record grew from 32 to 48 bytes, and the table from 144 to 208 MB. The frame count and the frames-seen count now share one word, and neither affects anything beyond 1/rate, about 7 frames.

![Two runs of the same build, with the pixels that differ by more than 2 of 255 marked in red](/images/2026-11-29-research-program/two-runs-before-after.jpg "Top: before, 108 pixels differ between two runs. Bottom: after summing the whole leaf's colour, 9 pixels differ. The marks are enlarged.")

Two runs now differ in 9 pixels by more than 2 of 255, with the largest difference 6. Before the change it was 108 pixels with the largest at 13. Nine is the engine's own floor.

## Part 2: a dump that proves it

Reaching the floor shows that the symptom is gone, and it does not show that the table is identical. For that I added `CC_LEAF_HISTORY_DUMP=<frame>`, with `CC_LEAF_HISTORY_DUMP_FILE`. When the GPU has finished that frame, it writes three things to files: the whole table, every pixel's slot as the colouring step read it, and the colouring step's own output for up to 64 frames from there (`CC_LEAF_HISTORY_DUMP_FRAMES`).

Comparing the dumps of two runs gave this:

- On frames 240 and 250, all of the roughly one million leaves had bit-identical pixel counts, frame stamps, shares and frame counts, and every pixel held the same leaf. Only the colours differed in their last digits, as the shaded picture does with the feature off.
- The colouring step's output in the black-and-white small-leaf view was bit-identical in every frame from 1 to 250, checked in four pairs of runs (frames 1 to 64, 65 to 128, 129 to 192 and 193 to 250).

So the small-leaf decision never varied. The reading of the day before, that the decision varied, had come from screenshots of that view, which pass through the temporal resolve and post-processing. That view still differs by 50 to 75 pixels between runs after the resolve, although its input is bit-identical in every frame. With TAA off it matched in three runs of four, and with the old table it matched every time. So something after the leaf steps reacts to the run's timing. The normal picture with the feature off shows the same kind of difference, and a black-and-white image magnifies it. I did not chase it further, since it is not the table.

## Cost of repeatability

The first version cost +0.21 ms (gather 0.29 to 0.42 ms, colouring 0.38 to 0.43 ms). I timed a variant without the three colour additions and found that they cost nothing. The time was in the first wave's reads, which waited for its compare-and-swap, and in the 48-byte record spanning two memory sectors. Three changes, none altering the picture, brought the cost to about +0.1 ms:

- The gather reads the whole record before the swap. Until the first wave has swapped the word, nothing else writes those fields.
- Readers load the whole record at once, instead of the word first and then the sum it points to.
- The colouring step's neighbour search looked up a leaf's steady colour at every better candidate. It now looks one up only for the best, once, after the loop, with the same result.

Woods benchmark at my settings, 2560 by 1421 on an RTX 4070, same build with only the shader swapped, back to back:

| | Frame, ms | Post (leaf steps in it) | Gather | Colouring |
|---|---|---|---|---|
| Off | 9.51 / 9.54 | 0.87 | | |
| Old shader, two samples | 11.45 / 11.49 | 1.65 | 0.285 | 0.38 |
| First version | 11.71 / 11.65 | 1.87 | 0.42 | 0.43 |
| **Now** | **11.61 / 11.70** | **1.75** | **0.35** | **0.39** |

Frame totals move by about 0.05 ms from run to run, and the post column and step timers are steadier. The join now costs about +2.1 ms at two samples, where it was +2.0.

The picture is the same by every measure I use. Walking, small-leaf pixels with the camera's motion taken out, flips, detail and the comparison against an equally soft blur match the earlier build in every band to the last digit, except one value (far band, two samples, -44 to -45 %). `Check-MotionClarity.ps1` at two samples gives near 4.18 / 5.67, middle 3.99 / 3.70 and far 6.44 / 11.73 %, against 4.18 / 5.67, 4.00 / 3.70 and 6.44 / 11.74 %. A settled still at frame 250 has 159 pixels over 2 of 255 against the earlier build, with the largest difference 8, and that build alone differed by 108 between its own runs. All 129 tests pass with the prototypes off, and the Debug build with GPU-based validation ran the join at two and four samples for 150 frames with no message.

## A research program

By this point I had tried several fixes for far-foliage flicker, and each gave a few per cent. I wanted to know whether any method could do much better, and I wanted to find out with falsifiable predictions written before the experiments. The program is in `Docs/FoliageResearch-Program.md`, with the theory, each prediction, its result and the failures kept.

### Why every fix so far shaved the variance

A pixel shows the average radiance over its footprint. Far foliage puts many leaves into one pixel, so the true pixel value is a sum over the pieces of the pixel that each leaf covers, plus the piece covered by the background (large surfaces and sky):

```
I = sum_i A_i * c_i + A_b * c_b
```

Here `A_i` is the fraction of the pixel where leaf `i` is the visible surface and `c_i` is its colour. With one visibility sample per pixel the renderer shows the colour of whatever that sample hits. Averaged over jitter positions that equals `I`, so it is unbiased. Its variance is not small. For a pixel of dark leaves and bright sky gaps, the variance is about as large as the signal.

The temporal resolve averages the samples over frames with weight `alpha` for the newest. When the history is valid, the variance that remains is about `alpha / (2 - alpha)` of the sample's. That is 0.026 at `alpha` = 0.05 (standing still) and 0.21 at `alpha` = 0.35 (walking). The ratio of eight between them is the eightfold flicker in motion that every walking measure since [the upscaler work](/posts/2026-11-05-temporal-upscaler/) had shown. The resolve cannot use a lower `alpha` in motion, because the history of a pixel belongs to different leaves once the camera has moved by one leaf's width.

More samples reduce the variance by their count at best. Per-leaf colour removes the shading part of the variance, which is a small share: in the experiment of 2026-11-27, seven eighths of the flicker came from which leaf wins a pixel. These methods shave the variance. The question was whether the random draw could be removed, by estimating the expected pixel directly instead of sampling it.

### The simulator

I ran the experiments in a scratch simulator, not in the engine, so that I could control the scene and know the right answer. It is a canopy of sub-pixel leaf triangles in front of trunks and a bright sky, a camera that stands still, walks or runs sideways, and a ground truth that is supersampled exactly each frame. Each method is scored on canopy pixels for four things: error against the truth, the frame-to-frame noise of that error (what reads as flicker), the lasting bias, and sharpness against the truth.

> **Background: the ground truth and its grid.** A supersampled truth estimates the exact pixel by taking many point samples inside it and averaging. The result is only exact up to the density of those points. A method that works on a grid of its own can match the truth well simply because the two grids coincide, and then its accuracy is partly circular. The truth grid has to be finer than any grid the estimator uses.

### Four rounds

1. **Per-leaf visibility.** Each leaf's exact footprint, multiplied by a visibility learned per leaf. It keeps detail, but the learning fails: a leaf of a tenth of a pixel is hit about once in twenty frames, so its estimate is noise. A learned per-leaf estimate is a resolve in leaf space, and its noise scales as the square root of its rate, as a sweep of the rate confirmed. A fix I had proposed, a control variate, made things worse. A control variate needs the model it corrects to average to itself, and mine did not, since it normalised by a clamped sum. I kept the lesson: the identity must hold exactly.
2. **Transmittance without learning.** Each leaf's piece of a pixel is hidden by the pieces in front of it, assuming the pieces are independent. It is deterministic and very steady, with 8 % of pixels changing sign per frame against 31 to 37 % for the sample-based methods. It is too dark, because a leaf crossing a pixel edge leaves a sliver along that edge, and slivers along one edge overlap each other more than independence assumes.
3. **Sub-pixel cells.** Running the transmittance per cell within the pixel looked like a clear win over four samples.
4. **A finer truth.** The truth of rounds 1 to 3 was an 8 by 8 grid, as coarse as the cells, which flattered them. With a 16 by 16 truth, the cells were biased again and round 3's result did not hold. What survived is the simplest form, described next.

The finer truth removed a result that I had believed for a day, and I kept both tables in the document.

## Coverage masks and their union

> **Background: coverage masks.** Instead of taking a random sample to ask whether a leaf covers the pixel, fix a set of points inside the pixel and record which of them the leaf covers. The record is a mask with one bit per point. The masks of all leaves in a pixel can be combined with a bitwise OR, and the number of set bits divided by the number of points is the fraction of the pixel that leaves cover. The idea goes back to the A-buffer (1984), and the decoupling of coverage from colour is the basis of CSAA (2006).

The survivor is this. For each small leaf, a 64-bit mask records which of 64 fixed points in the pixel it covers. The masks are ORed per pixel, and the pixel becomes

```
cover * leaf_colour + (1 - cover) * background
```

with `cover` the popcount of the union divided by 64 and `leaf_colour` one colour averaged over the leaves, without sorting. There is no random draw, no jitter, no sort and no per-leaf history. Because the points are fixed, the mask for a leaf in a given position never changes from frame to frame, so the image only changes as the leaves really move.

In the simulator, walking, with leaves of 0.7 px:

| | Error | Flicker against one sample | Sharpness |
|---|---|---|---|
| One sample and resolve | 0.106 | 1.00 | 0.59 |
| Four samples and resolve | 0.053 | 0.53 | 0.83 |
| **64-point mask** | **0.040** | **0.28** | **0.94** |

The mask beats four samples on all three measures standing, walking and running at 4 m/s, with clumped twigs, and for leaves from 0.4 to 1 px. At 2 px it is still steadier and sharper but less accurate, so its size limit belongs near 1 px. Of fifteen predictions written in advance, seven were confirmed (three of them only against the coarse truth), four were falsified and four held in part. All of them are in the document with their numbers.

![Simulator, walking: the truth, one sample, four samples and the 64-point mask, with each one's change from the previous frame below](/images/2026-11-29-research-program/sim-walk-truth-1s-4s-mask64.jpg "Top row: the truth, one sample with resolve, four samples with resolve, the 64-point mask. Bottom row: the change from the frame before. The mask's leaves are almost as still as the truth's. The vertical lines in its panel are trunk edges, which use a one-sample background in the simulator.")

I searched for prior work and found the pieces but not the combination. CSAA decouples coverage from colour, AGAA (2015) keeps per-pixel aggregates with sample masks, and the A-buffer is older than both. I found no one using the union of fixed, unjittered coverage masks with one unordered colour to replace stochastic visibility plus a temporal resolve for opaque sub-pixel foliage. The notes are in `Saved/FoliageResearch/prior-art-lvf.md` and `prior-art-h6.md`, and they are the result of two searches, not a complete survey.

The simulator has limits that I wrote down. It has no wind and no depth-dependent shading, the camera moves in a flat sideways line, and the image is 160 by 120. Its jitter phases cap the accuracy of the sample-based methods standing still. And the truth itself changes sign in 9 % of canopy pixels per frame when walking, so matching the truth and being steady pull against each other.

## The mask pass in the engine

The only way to test the simulator's result was the engine. I built the pass behind `CC_COVERAGE`, in `DX12Renderer.Coverage.cpp`. It is off by default, and with it off there are no targets and no pass.

**The mask pass.** After the prepass, the masked plant draws from `CC_COVERAGE_FROM` metres on are drawn again with conservative rasterization, which makes the rasterizer cover every pixel a triangle touches. Each leaf triangle under `CC_COVERAGE_LIMIT` square pixels sets the bits of its 64 points. The 64 points are in a rook pattern, so that no two share a row or a column. The bits are ORed into a 128-bit target by the blend's logic operation. Leaves at or in front of the pixel's own surface go in one half. The other half takes leaves up to 1.5 times the pixel's depth behind it, and is used only when the pixel's own centre is a small leaf.

**The composite.** Cover is the bits divided by 64. The leaf colour is the mean of nearby small-leaf pixels, and it shifts to the pixel's own colour as cover approaches 1. The background is the pixel itself, or its unflagged neighbours when its centre is a leaf. `CC_COVERAGE_VIEW=1` shows the cover and `2` the centre flags.

**Cost work.** The first run cost 24.4 ms, because every far leaf ran the pixel shader with no depth test. I added two steps. A full-screen step writes each pixel's depth pushed back by 1.5 times, and the mask pass tests against it early, so hidden leaves never run the shader. The vertex shader also drops leaves that are too big for the pass before rasterization, by giving them a NaN position when a vertex lies more than twice the square root of the limit from the leaf's stem point.

| Mask pass and composite, woods still, 1440p, ms | from 0 m | from 20 m | from 30 m | from 40 m | from 60 m |
|---|---|---|---|---|---|
| No depth test | 24.7 | 15.6 | | 8.1 | |
| With pushed-depth early-Z | 11.0 | 4.0 | | 1.2 | |
| With vertex cull of big leaves (limit 1 px²) | 5.8 | 3.0 | 1.8 | 1.1 | 0.5 |

What remains is vertex work. With every leaf culled in the vertex shader the pass still costs 2.65 ms from 20 m, about the price of drawing the far leaves once more.

### First result: at the designed limit it does almost nothing

At a limit of 1 px², the far-band flicker of `Check-MotionClarity.ps1` moves from 7.86 to 7.72 % on one pose and not at all on the other. My other flicker measure agrees, with -1 to -3 %. The reason is the leaf size. The engine has very few leaves under one pixel. The engine's thinning of the far canopy grows the leaves it keeps by 1/sqrt(keep), so the far leaves stay 6 to 12 px long. The regime in which the simulator's mask won hardly exists in these woods.

### Second result: as an exact edge coverage it steadies, mostly by softening

The mask is exact at any size, so raising the limit turns it into an analytic coverage of leaf edges. I measured it with the same pixel classes and the same equally-soft-blur comparison as the join, in the pixels held by small leaves, for two walking stretches:

| | Flips against off, middle | Flips against off, far | Detail against off, middle | Detail against off, far | Flips against an equally soft blur, middle | Flips against an equally soft blur, far | Cost |
|---|---|---|---|---|---|---|---|
| Coverage, 1 px², from 20 m | -1 / -0 % | -3 / -0 % | -1 / +0 % | -2 / -0 % | -0 / -0 % | -0 / -0 % | 3.0 ms |
| Coverage, 36 px², from 20 m | -8 / -4 % | -26 / -12 % | -2 / -1 % | -13 / -6 % | -5 / -3 % | -12 / -6 % | 4.2 ms |
| Coverage, 64 px² (the cap), from 10 m | -28 / -38 % | -30 / -29 % | -12 / -14 % | -16 / -15 % | -14 / -25 % | -13 / -15 % | 9.0 ms |
| **Join, two samples** | -37 / -24 % | -44 / -37 % | -8 / -2 % | -9 / -7 % | **-30 / -22 %** | **-37 / -32 %** | +2.1 ms |
| Join, four samples | -51 / -41 % | -56 / -51 % | -11 / -6 % | -13 / -10 % | -43 / -37 % | -48 / -45 % | +3.1 ms |

The last pair of columns takes out the part of the gain that any blur would give, by comparing with a blur that has the same loss of detail. Coverage at 64 px² steadies the picture, but it loses 12 to 16 % of the fine detail, and against an equally soft blur it gains 13 to 25 %. The join at two samples gains 22 to 37 % against the same blur, loses 2 to 9 % of detail and costs a quarter as much.

`Check-MotionClarity.ps1` alone made the 64 px² run look sharper than off (far detail 0.930 to 0.933). That is a known blind spot of the script. It retakes its settled stills with the same switch, and the stills got softer too, so the comparison hid the loss. Large surfaces and the near band are unchanged by coverage (within 1 %).

![A woods still of the far canopy: off, coverage masks at 64 px² from 10 m, and the cover as a debug view](/images/2026-11-29-research-program/engine-off-coverage-cover.jpg "Left: off. Middle: coverage masks, limit 64 px² from 10 m. Right: the cover the pass used, shown through tone mapping. Standing still, off and on are almost the same picture. The cover lands on leaf edges against the sky and on the far canopy. Ground and trunks get none.")

## Why the simulator's winner lost in the engine

1. **The leaves are not sub-pixel.** The simulator used leaves of 0.7 px. In the engine, thinning keeps the far leaves at 6 to 12 px. The 1 px² limit therefore selects almost nothing, and a larger limit selects leaves for which the mask only improves the edges.
2. **The colour is borrowed.** In the simulator each leaf brought its own true colour. In the engine the cover is filled with a 5 by 5 mean of neighbouring leaf pixels. Exact coverage multiplied by a blurred colour is mostly a blur. The join colours each of its samples from that leaf's own steady table entry, and that is why it beats an equally soft blur and the mask does not.

The mask pass is also more expensive. Even with the vertex cull it cannot go below 2.65 ms from 20 m, and it takes 9.0 ms at the settings that did the most.

## Verification

- All 129 tests pass with the feature off.
- The shader compile and binding tests pass. `Scene.hlsl` stays under its 400-line limit, since the coverage shaders live in `SceneCoverage.hlsli`.
- Off and on have the same mean brightness.
- The Debug build with `CC_GPU_VALIDATION=1` showed 0 errors and 0 warnings over 150 woods frames, with coverage off and with it on at 64 px² from 10 m.
- Validation also found that the frame resolved timestamp slots which nothing had written, 8 per frame before this and 12 with the coverage slots. `ResolveEditorTimestamps` now marks the slots no pass wrote before it resolves them.
- The limit is capped at 64 px². The runs asked for 144 and ran at 64, and the table above is labelled with the value that ran.

## What I take from it

Coverage masks as built are closed. They cost more, soften more and steady less than the join. What survives is the half that the join lacks. My hypothesis for a later round is the join's leaf-table colour combined with the mask's exact cover in place of its two or four point samples. I would write the prediction first: flips at or below the four-sample join's, and detail at or above the two-sample join's. It is only worth building if the mask pass gets cheaper than its 2.65 ms vertex floor, which would need the mask pass to share the prepass's leaf draws instead of repeating them.

The simulator also needs fixing before I trust it again. It needs leaves as big as the engine's, 6 to 12 px and thinned, and a colour source as poor as the engine's, before it predicts engine results.
