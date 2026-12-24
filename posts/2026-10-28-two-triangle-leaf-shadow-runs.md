---
title: Frame-time spikes that averages hide, and a cheaper far leaf
date: 2026-10-28
order: 1
summary: Shadow redraws caused random frame drops that no average showed. I fixed them, added a per-frame check, and tested a two-triangle leaf for far plants.
topics: performance, outdoors
cover: /images/2026-10-28-two-triangle-leaf-shadow-runs/far-tiny-full.jpg
---

Walking through the woods, I saw frames drop at random. The per-second frame-rate log looked fine and so did my static benchmarks, so the problem needed a different kind of measurement before I could fix it. Most of this post is about that hunt: why averages miss a hitch, what caused it, and the check I built so that it cannot return unnoticed.

The same session produced a cheaper version of the leaf for distant plants. It is a useful negative result, because it removed geometry and the frame time did not move.

> **In short**
>
> - **Goal:** remove random frame drops in the woods, and make far foliage cheaper to draw.
> - **Approach:** log every frame of a scripted walk, find the frames that stand out from their neighbours, and trace them to shadow redraws. Separately, add a two-triangle leaf for plants that are only a few pixels across.
> - **What worked:** splitting the shadow draw calls into distance bands, so that far plants no longer pay for the leaves of near ones.
> - **What did not:** the two-triangle leaf changed the frame time by less than the noise. A cap on leaves per shadow cascade was dropped.
> - **Result:** in the day woods, frames more than 1.3 times slower than their neighbours (and over 12 ms) fell from 21 in one walk to at most one. The mean frame time stayed at about 10 ms.

![Far leaves at 30 m at three levels of detail, and the night woods' far canopy](/images/2026-10-28-two-triangle-leaf-shadow-runs/far-tiny-full.jpg "Top: leaves at 30 m drawn with the 4-triangle far twin, the 2-triangle tiny twin and every leaf at full detail. Bottom: the night woods' far canopy with each, enlarged three times.")

## Why an average cannot show a hitch

A frame-time average describes the typical frame. A walk through the woods averaged 10 ms a frame, and across 1,880 frames it contained 21 frames of 13 to 15 ms. That is about 1% of the frames, so it barely moves the mean. It barely moves the 99th percentile either, the frame time that 99% of frames stay under, because 19 slow frames fit inside the worst 1%.

The eye does not judge smoothness by the mean. Motion looks smooth when each frame takes about as long as the one before it. A frame that takes 4 ms longer than its neighbours is a visible hitch even when the average is far below the display's 16.7 ms. Two of my measurements were wrong for this problem:

- **A per-second average** divides a hitch by about a hundred frames.
- **A static benchmark** stands still. The engine caches shadow tiles whose content has not changed, so a benchmark pose does almost no shadow work after the first frame, and a hitch caused by redrawing shadows never appears.

The game's own hitch warning fires only for a frame three times the typical one, and 14 ms against 10 ms is far below that. So I added a frame log that writes every frame of a run to a file, with its CPU time, its GPU pass times and its shadow triangle counts. I recorded a walk with five quick turns in each woods scene.

## How shadow redraws land on one frame

The sun's shadows come from four cascades. A cascade is a shadow map that covers one slice of the camera's view, nearest slice first. Each is cached: it stays put until the camera has moved a step, and then it moves and its map is redrawn in one go.

A redraw is a large piece of work. The day woods have about 5,000 shadow casters in a cascade, and a redraw sends 35 to 40 million triangles through the GPU, which took 4 ms of shadow time. On every frame where nothing moves, the shadow pass costs nothing. On the frame where one cascade moves, it costs 4 ms on top of a 10 ms frame. The work is steady in total and arrives in lumps, and a lump is a hitch.

The log showed exactly that. The day woods had a frame of 13 to 15 ms every 3 to 5 seconds, 21 of them in 31 seconds, and each was one cascade moving. The night woods redraw the same way when lightning lights the cascades. At night the sun casts no shadow between flashes, and flashes come every 8 to 25 seconds, which is why the drops looked random.

## Why a redraw was bigger than it needed to be

35 to 40 million triangles was more than the plants in the cascade needed. A shadow face draws its casters in instanced runs: one draw call per mesh, with one instance per caster that uses it. Every instance in a draw call draws the same number of triangles.

The leaves are thinned with distance. A near plant keeps all its leaves and a far plant keeps a few. A run has to draw as many leaf triangles as its least thinned caster needs. The vertex shader then collapses the extra leaves of each farther plant to nothing, which gives zero-area triangles. They still cost something, because the GPU fetches and sets up a triangle before the rasteriser can discard a degenerate one. A run therefore costs the number of casters times the triangles of the least thinned one.

One run held a sapling from 3 m to 100 m away, so every far sapling in it paid for all of its leaves.

The camera's own passes already avoided this by splitting runs into half-octave distance bands. Each band spans a distance ratio of about 1.4, the square root of 2, and within it the thinning varies little, so waste stays small. The shadow runs had not used the bands. I applied the same split to them and left the faces that are cached over the whole level alone.

The shadows came out identical: the day-woods benchmark poses differ by 0 to 5 pixels with and without the change. The worst redraw fell from 4.37 to 2.40 ms of shadow time, the 99th percentile of the shadow pass from 3.52 to 2.27 ms, and the largest redraw from 40.6 to 13.2 million triangles.

I also tried to cap the leaves in each cascade by its texel size, since a coarse cascade cannot resolve small leaves. It cut a redraw from 13.2 to 10.8 million triangles, but the redraw still took 2.4 ms and it changed up to 2,837 pixels at one pose. I dropped it. The remaining cost is probably not leaf triangles but the trees' alpha-tested cards filling the 2048 by 2048 tiles.

## A check that catches spikes

The fix needed a measurement that would have caught the problem and that I could run again. A script now walks both woods at 1440p, uncapped, from the path start, with five quick turns, over frames 200 to 2000. It writes the frame log and fails a walk for any of these reasons:

- a frame over 15 ms;
- more than 3 spikes, where a spike is a frame over 12 ms and over 1.3 times the median of the 60 frames around it;
- a window of the wrong size. Once a window came up at 1600 by 900, which would have made the numbers incomparable.

The second rule matters most. Comparing a frame with its own neighbourhood finds a hitch wherever the baseline sits, and the absolute limit of 12 ms keeps small variations out.

![Frame time over the walk before and after the shadow-run fix](/images/2026-10-28-two-triangle-leaf-shadow-runs/walk-frametimes-before-after.jpg "Frame time over the day and night walks at 1440p, uncapped, before the change in grey and after it in blue.")

Walks at 1440p, uncapped, 1,880 frames each:

| Walk | Mean | 99th percentile | Worst | Spikes |
|---|---|---|---|---|
| day, before | 10.06 ms | 13.00 ms | 14.87 ms | 21 |
| day, after (three runs) | 9.84 to 10.04 ms | 11.93 to 12.48 ms | 12.5 to 13.6 ms | 0 to 1 |
| night, before | 10.09 ms | 12.09 ms | 15.63 ms | 2 |
| night, after (three runs) | 10.04 to 10.09 ms | 11.93 to 11.98 ms | 13.4 to 13.8 ms | 0 |

The mean barely changed, which is the point of the first section. The 99th percentile fell by about a millisecond and the spikes in the day woods went from 21 to at most one.

One day walk had a single frame of 51 ms. It did not repeat in two reruns and the engine's work on that frame was unchanged, so I treat it as an outside cause.

## A two-triangle leaf for far plants

The second change was a cheaper leaf. A level of detail (LOD) is a cheaper version of an object that is drawn when it is far away, and the switch should happen where the removed detail is smaller than a pixel. Here the idea is applied to a single leaf. A leaf 12 cm long spans many pixels next to the player and only 6 pixels at 25 m at 1440p, so drawing it with the same triangles in both cases spends geometry the eye cannot see.

Small triangles are costly for reasons that come from the hardware. Pixel shaders run in 2 by 2 quads, so that the hardware can take screen-space derivatives from neighbours for texture filtering. A triangle that covers one pixel of a quad still runs all four invocations and discards three of them. My leaves are alpha-tested, so each wasted invocation is a texture fetch. The rasteriser is also built to turn a triangle into a block of pixels per clock, and a triangle that yields two or three pixels leaves most of that idle. For distant foliage, halving the triangle count can therefore matter more than halving the pixel count.

Each leaf already had two versions. The full leaf is 9 vertices and 8 triangles, with a fold along the midrib. The far twin reuses the edge vertices as 4 triangles, flattens the fold and keeps the outline. It is drawn where a leaf is 12 pixels long or less, and it is used in every shadow, because a shadow needs only the outline. I added a third version, the tiny twin, with 2 triangles, drawn where a leaf is 6 pixels long or less. That is twice the distance of the far twin: about 25 m at 1440p and 12.5 m at 720p.

![Which version of a leaf is drawn at each distance](/images/2026-10-28-two-triangle-leaf-shadow-runs/leaf-levels.svg "The full leaf, the 4-triangle far twin and the 2-triangle tiny twin, with the distances where each takes over at 1440p.")

Two triangles make a quad or a diamond, and the choice changes how much light and screen area the leaf gets. I compared three shapes against every leaf at full detail:

- **A diamond from the stem through the widest points to the tip.** It looked darker, with a fifth more dim pixels than the reference. The diamond dips along the midrib, below the far twin's flat plane, and that plane casts every leaf's shadow. At a distance the engine grows the kept leaves, up to five times, so the dip fell inside the leaf's own shadow.
- **A quad on the existing edge vertices.** It is flat, but it cuts off the widest part, and plants covered 13% to 26% less of the screen.
- **A flat quad on four vertices of its own.** I kept this one. It lies in the far twin's plane and is widened so that its area matches. Over a whole bush the area is within 1.5% of the far twin's.

The kept shape adds four vertices a leaf, about 35% more vertices in the six bush and sapling meshes.

The gain was within noise. Night woods at 1440p with temporal anti-aliasing off:

| Pose | Without (ms) | With (ms, two runs) |
|---|---|---|
| path start | 10.30 | 10.20, 10.23 |
| gate close | 6.92 | 6.97, 6.89 |
| mean of 11 poses | 8.75 | 8.78, 8.73 |

The tiny twin removed 1% to 7% of the prepass triangles, which is too little to show in the frame time. Most leaf triangles belong to leaves near the player, which are still drawn in full, and plants beyond 25 m were already thinned to a few leaves each. In the images only single far leaves against the sky move by a pixel, with 0.01% to 0.17% of pixels changing by more than 24 levels.

## Limits that remain

The far clumps, and a coverage gap at 9 to 16 m that the pop check shows, do not come from the leaf shape. They come from the thinning, which keeps fewer leaves and grows them, and the tiny twin does not change that. A cascade that moves is still redrawn in one frame, at 2.4 ms.
