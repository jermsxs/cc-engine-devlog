---
title: Drawing only visible triangles, and a test that catches popping
date: 2026-10-27
order: 3
summary: Counting foliage waste, cutting the lit pass to the triangles that won a pixel with an indirect draw, steadying a shadow cache, and testing for pops.
topics: performance, gpu
cover: /images/2026-10-27-only-what-can-be-seen/into-the-bank.jpg
---

After the leaf work the night woods ran at 11.4 ms at the path start on my RTX 4070 at 1440p. The target is about 8 ms on a GPU of RTX 3060 class. Foliage is the largest part of the frame, and thinning leaves further would eventually change the picture. Before removing anything visible, I wanted to know how much of the work was wasted.

> **In short**
>
> - **Goal:** cut foliage cost without changing a pixel, and guard the no-popping rule with a test.
> - **Approach:** count triangles and overdraw, then have the lit pass draw only the triangles that won a pixel in the depth prepass, using GPU-generated indirect draws.
> - **What worked:** compaction cut lit-pass triangles by 60% to 80% and every night-woods pose got faster; hashing shadow casters without regard to order removed frame-time spikes.
> - **What did not:** the first compaction was correct but no faster until empty commands and small draws were removed.
> - **Result:** 0.13 to 1.34 ms saved per pose, frames over 16.7 ms in a walk fell from 16 to 0, and a pop test now fails when leaf detail regresses.

![Into the bank with compaction](/images/2026-10-27-only-what-can-be-seen/into-the-bank.jpg "Saplings and bushes in the night woods, drawn with compaction on.")

## Measuring the waste

The renderer now counts, for the depth prepass, lit pass and shadow pass, the triangles submitted, the triangles that survive clipping and the pixels shaded, using D3D12 pipeline-statistics queries. The results go into the benchmark's output.

At the path start the prepass and lit pass each submitted 11.0 million triangles. The prepass shaded every screen pixel 10.5 times on average. Only 4% to 9% of the foliage triangles ended up winning a pixel.

> **Background: overdraw and the depth prepass.** A typical opaque pipeline draws geometry twice. A depth prepass writes only depth, which is cheap. The lit pass then draws the same geometry with the depth test set to EQUAL, so the expensive pixel shader runs only for the nearest surface at each pixel. That avoids shading hidden pixels, but not triangle work: every submitted triangle is still fetched, transformed and set up, and then fails the depth test. Dense foliage is the worst case, with thousands of overlapping leaves.

Since the lit pass tests EQUAL against the prepass, drawing only the triangles that won a pixel changes nothing: every other triangle would fail the test anyway. That is lossless, and the measurement said it could remove most of the lit pass's triangles.

## Drawing only the triangles that won

A visibility buffer, described by Burns and Hunt, stores the identity of the triangle covering each pixel instead of shading attributes. I do not defer shading. I use the identity only to decide what the lit pass draws.

![The four passes of visible-triangle compaction](/images/2026-10-27-only-what-can-be-seen/compaction.svg "The depth prepass writes the winning triangle's id, two compute passes build a list of visible triangles, and the lit pass draws that list with indirect draws.")

1. **Prepass.** Each foliage pixel writes an ID: the triangle's bit index plus 1, where 0 means none.
2. **Mark.** A compute pass reads the ID target and sets one bit per ID found, with an atomic OR.
3. **Compact.** A second compute pass takes each instance of a foliage draw, counts the set bits in its range with `countbits`, copies those triangles' indices into one shared index buffer and writes an indirect draw command for the instance.
4. **Draw.** The lit pass draws the shared buffer with `ExecuteIndirect`.

> **Background: ExecuteIndirect.** In D3D12, `ExecuteIndirect` runs draw commands whose arguments sit in a GPU buffer. The CPU does not need to know them, so a compute shader can generate them without any readback.

One restriction shaped the design. In a draw, `SV_InstanceID` counts from 0 and ignores the start instance. My vertex shader used it to pick an object's data, so it could not tell instances apart in a command with a non-zero start instance. The shader now reads the instance number from a small per-instance vertex stream, which the start instance offsets.

### What the GPU taught me

The first version was correct but no faster. Benchmarks showed that on the RTX 4070 an indirect call costs about 10 µs, and each command inside it about 0.13 µs whether or not it draws anything. Thousands of mostly empty commands spent the saving. Two changes fixed that:

- Only instances with a visible triangle get a command. The compute pass packs non-empty instances first and writes a count per draw.
- Only draws of at least 16,384 triangles over all their instances are compacted. Below that the call costs more than it saves. I benchmarked thresholds from 4,096 to 262,144.

Each command is a plain indexed draw with no root constant, because per-command root constants run far slower on NVIDIA hardware. A full visibility buffer, which I had planned, was not needed: compaction gets the benefit at a fraction of the work.

### Results

GPU time at 1440p, TAA off, night woods:

| Pose | Off (ms) | On (ms) | Lit-pass triangles |
|---|---|---|---|
| path start | 11.65 | 10.31 | 11.0 to 2.6 M |
| into the bank | 10.69 | 9.53 | 8.9 to 1.8 M |
| gate far | 8.76 | 8.39 | 5.3 to 1.9 M |
| up at the canopy | 7.05 | 6.83 | 3.6 to 1.2 M |

The compaction passes cost 0.12 to 0.21 ms. All 11 poses are faster, by 0.13 to 1.34 ms. Walking the path with a quick turn, the GPU mean falls from 11.7 to 10.45 ms. There is no hitch on a quick turn, since the compaction follows the prepass of the same frame and no triangle can be missing.

![The path start with compaction off and on, and the pixels that differ](/images/2026-10-27-only-what-can-be-seen/compaction-diff.jpg "Left: compaction off. Middle: on. Right: the pixels that differ, in red and enlarged ninefold. The differences are scattered single pixels.")

The hallway, house and kitchen are pixel-identical. In the night woods 11 to 84 pixels out of 3.7 million differ by more than 2 levels, which I attribute to ties in depth. GPU-based validation over eight poses reported no errors. The lit pass still takes 3 to 4 ms for 2.6 million triangles, from the smaller draws that are not compacted and per-call overhead.

## A shadow cache that redrew everything

The frame rate swung more than before, with dips into the 70s. A per-frame trace of a night walk showed two causes, neither of them compaction.

> **Background: shadow map caching.** If neither a light nor its casters have changed, its shadow map is the same, so engines redraw a tile only when its signature changes. The signature is a hash of the light and its list of casters, and the cache works only if that hash is stable when nothing really changed.

**Order.** A tile's key hashed its casters in list order, and the list is sorted by mesh batch. When any plant anywhere switched level of detail, the order shifted, every tile looked changed, and the far face covering the whole level redrew its 4,555 unchanged casters. I now hash each caster on its own and sum the results, so order does not matter.

**Cascades in a flash.** Between flashes the moon casts nothing. During a flash all four sun cascades redrew every frame, costing 5 to 8 ms of shadows for about 15 frames, because some plant among thousands changed level or thinning step on every walking frame. A cascade now keeps the levels and thinning it was drawn with until it moves, at most one cascade moves per frame, and in a flash each moves at most once. The cascades are soft and coarse, so this does not show. The torch and lamps still redraw on every change.

Over 1,100 frames of a night walk with a quick turn, TAA on:

| | Before | After |
|---|---|---|
| mean frame time | 10.76 ms | 10.37 ms |
| 99th percentile | 19.03 ms | 12.16 ms |
| frames over 16.7 ms | 16 | 0 |

## A test that catches popping

The rule since the leaf work is that nothing may pop, appear or thin visibly as the player walks. I had checked by eye, but the next changes all alter which leaves are drawn, and they need a measure that fails when they make it worse.

A pop is a visible change that is not motion. I measure it against a reference: render each frame as the engine draws it and again with every leaf at full detail, then compare. If the difference changes smoothly with distance, nothing pops. If it jumps between neighbouring distances, something switches. The eye notices a bush that is lighter, darker or thinner, but not which leaf landed on which pixel, so the test uses three measures per distance: the difference of 8 by 8 block averages, the share of plant pixels that change by more than 24 levels, and the gap in screen coverage.

The test renders two bushes and a sapling offscreen at nine distances on a walk-in from 40 m to 4 m. Each distance has limits at today's numbers plus a margin, and the whole test takes about 2 s. The first run counted 90% of the screen as plant, because film grain and vignette varied the background pixel by pixel. With grain and lens effects off the background is flat and runs repeat exactly.

| Distance | Block difference (levels) | Pixels changed > 24 | Coverage gap |
|---|---|---|---|
| 40 m | 1.67 | 21% | 4.8% |
| 16 m | 2.30 | 19% | 9.0% |
| 12 m | 2.26 | 18% | 12.7% |
| 7 m | 0.29 | 1.4% | 2.4% |
| 4 m | 0 | 0 | 0 |

![The test's frames at 22, 12, 9 and 7 m](/images/2026-10-27-only-what-can-be-seen/pop-check.jpg "The engine's thinned plants (left of each pair) against every leaf at full detail (right) at four distances.")

Nothing pops: the difference spreads smoothly, with no step between neighbouring distances. It also shows two flaws. Plants at 9 to 16 m cover 9% to 13% less screen than full detail, because the enlarged leaves do not make back all the area. And from about 20 m the fewer, larger leaves read as clumps.

To confirm the test can fail, I made a deliberate regression, thinning at 16-pixel leaves instead of 12. It failed at five distances, and I restored the constant.

## Results and limits

Compaction removes most of the lit pass's triangle work with no change to the picture, the shadow cache no longer redraws what has not changed, and the walk has no frame over 16.7 ms. The prepass, at 2 to 4.4 ms with overdraw near 10, is now the largest pass. Occlusion culling there is the next idea. The sparse and clumpy results are the baseline for a two-triangle far leaf, and the test limits can be tightened when it lands. The pop check covers one sunlit view, so a night view with the torch, where leaves and their shadows change together, is still to add.
