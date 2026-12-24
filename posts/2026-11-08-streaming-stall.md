---
title: Texture streaming without render-thread stalls
date: 2026-11-08
order: 5
summary: Streamed textures made some frames record up to 4 ms longer. A worker now creates the GPU resources, so the render thread only records a copy.
topics: performance
cover: /images/2026-11-08-streaming-stall/record-per-frame.jpg
---

In two native-resolution walks through the woods, a single frame took 23 to 34 ms where the usual frame takes about 10. In both walks, the frame before the slow one had spent 22 to 34 ms recording commands, and a streamed texture had arrived in that frame: texture memory had grown by 3 MB. The GPU was no slower. Texture streaming was doing slow work on the thread that draws the frame.

A stall like this is visible as a hitch while walking, and the woods are the scene where it matters, because they stream the most texture data. This post explains how streaming works in my engine, what the slow part was, and how I moved it.

> **In short**
>
> - **Goal:** no frame should pay alone for a texture that arrives from disk.
> - **Approach:** the read worker creates the GPU resource and fills its staging memory, and the render thread only records the copy.
> - **What worked:** staging on the worker, and timing each frame on its own, which first made the cause visible.
> - **What did not:** nothing failed. The remaining spikes were never streaming.
> - **Result:** at native 1440p a frame that took a texture recorded 0.23 ms longer on average, down from 1.88 ms, and the worst case fell from 4.01 to 1.18 ms.

## How texture streaming works

> **Background: mip chains and streaming.** A texture on a surface far from the camera needs far fewer texels than one close up. A texture therefore carries a chain of mip levels, each half the width and height of the one before. The GPU samples the level whose texels are about one pixel in size, which avoids shimmer and keeps memory reads small.
>
> The woods hold far more texture data than is needed at any moment, so only some levels stay in video memory. A streaming system decides which levels each texture needs, loads missing ones from disk while the game runs, and releases levels that are no longer needed. The coarse tail of every texture stays resident, so a texture is never missing, only blurry until its finer levels arrive.

My engine works out the level a texture needs from how many of its texels fall on one screen pixel: the floor of log2 of that number, plus a bias, clamped to the texture's level count. When a texture needs finer levels than it has, a read job goes to a worker thread, which loads them from the texture cache on disk. A texture that has gone 120 frames without a request for finer levels, or that must give way under memory pressure, drops to a coarser level.

Loading bytes is only half of it. In Direct3D 12 they reach video memory through four steps:

1. A new texture resource is created, big enough for the finer levels together with those already there.
2. A staging buffer, memory the CPU can write and the GPU can read, is created and filled with the texel data.
3. A copy command is recorded into the frame's command list, copying the staging memory into the texture.
4. The descriptor the shaders use to find the texture is updated, and the old resource is released once no frame in flight uses it.

Only step 3 has to happen on the render thread, because the command list belongs to it. The device itself is free-threaded, so creating resources and writing upload memory can be done anywhere.

## What was wrong

When finer levels came back from disk, the render thread did all four steps. It created the texture and the staging buffer, which are two driver calls, copied the levels into staging memory, and recorded the copy.

In the native woods walk, each frame that took a texture recorded 1.88 ms longer than the frames before it, and the worst was 4.01 ms. At the Performance preset the average was 1.51 ms longer. Copying several megabytes accounts for part of that. A driver call that has to find new memory can take far longer than its typical case, which fits the 22 to 34 ms frames, although those did not return in later baseline walks. I treated the typical numbers as the evidence and the large stalls as the likely tail.

A second problem hid the cause. The timing logs were one frame out of step: a frame's time came from a timer at the top of the loop, which measures the previous frame. The row with the 34 ms recording showed an ordinary frame time, and the next row showed a 34 ms frame beside its own 6 ms of recording. The hitch report pointed away from the cause.

## What I changed

**The read worker stages the textures.** Besides reading the levels, the worker creates the resource they go into and fills its staging buffer. The render thread records the copies and moves the descriptors. The worker also frees staging buffers and old resources once no frame uses them. If a texture changed while its read was in flight, the resource goes back to the worker unused. Two cases still create their resource on the render thread: a drop to coarser levels, and frames that load synchronously, such as first loads, the benchmark and screenshots.

**Each frame is timed on its own.** A frame is timed from the end of the last render to the end of its own, in the frame log, the hitch line and the benchmark.

**Recording is reported in parts.** The hitch line splits CPU recording into the shadow, scene, post and UI passes, the rest, and the share used by texture streaming, then shows present, update and the rest of the loop. The spike checker prints the same split for each spike, and refuses a walk made while other programs used more than 15% of the CPU or 5% of the GPU in any second.

## Results

I walked the woods four times each at native 1440p and at Performance, before and after, on a quiet machine. Other programs stayed under 10% of the CPU and at 1% of the GPU in every second.

![Recording time per frame over one native woods walk, before and after](/images/2026-11-08-streaming-stall/record-per-frame.jpg "Recording time per frame over one native woods walk. Blue dots mark frames that took a streamed texture. Before, those frames stand above their neighbours. After, they sit among them.")

| | Mean frame | Extra recording on a frame that took a texture, mean / worst | Worst frame |
|---|---|---|---|
| Native, before | 10.06 ms | +1.88 / +4.01 ms | 15.68 ms |
| Native, after | 10.05 ms | +0.23 / +1.18 ms | 19.89 ms |
| Performance, before | 6.05 ms | +1.51 / +2.18 ms | 11.32 ms |
| Performance, after | 6.00 ms | +0.29 / +1.08 ms | 11.10 ms |

"Extra recording" is a frame's recording time minus the median of the 10 frames before it. Frames that took no texture score +0.03 ms at native and +0.05 ms at Performance on the same measure. Streaming's whole share of a frame is now at most 0.15 to 0.20 ms. The mean frame time does not change, because the total work is the same. What changed is that no single frame has to pay for it.

Both builds end every walk with the same texture memory, 191.5 MB at native and 93.8 MB at Performance, so the same levels streamed in. The picture is also unchanged: two streamed captures of one walk pose differ by 0.004/255 on average, and streamed against whole textures by 0.013/255.

### The slow frames that remain

None of the remaining spikes is streaming. In no walk did a texture arrive within 5 frames of one. There are two kinds, and both existed before the change.

- **Waits in present.** The frame waits 2 to 10 ms longer than usual for the frame two back, while the GPU's own frame stays at 9 to 10.7 ms. Something outside the frame held up the GPU queue or the window's presentation. The worst native frame after the change, 19.89 ms, is one of these. Other programs' GPU use does not line up with them.
- **Recording spikes.** Recording grows by 6.6 to 9.4 ms while present falls, because the GPU catches up meanwhile, so the frame grows by 3 to 7 ms. One of them names its part: the shadow pass took 7.9 ms to record instead of 2.1 ms, on the first frame of a sun cascade move spread over 6 slices (see [the cascade spreading post](/posts/2026-10-28-cascade-spread-and-track-v-close/)).

The texture drop path still creates its resource on the render thread. No drop happened in the woods walks, so I have not measured it. The house, with its 4K texture sets, may show it.
