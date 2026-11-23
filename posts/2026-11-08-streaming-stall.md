---
title: Moving texture streaming work off the render thread
date: 2026-11-08
order: 5
summary: Streamed textures made some frames record 2 ms longer than their neighbours. I moved resource creation and staging copies to the read worker, so the render thread only records the copy.
tags: renderer, performance
cover: /images/2026-11-08-streaming-stall/record-per-frame.jpg
---

The last follow-up from the renderer inspection was a stall. In two native-resolution walks through the woods, a single frame took 23 to 34 ms where the usual frame takes about 10. In both walks, the frame before the slow one had spent 22 to 34 ms recording commands, and a streamed texture had arrived in that frame: texture memory had grown by 3 MB. The GPU was no slower in either case. Texture streaming was doing slow work on the render thread. This entry explains how streaming works in my engine, what the slow part was, and how I moved it.

## How texture streaming works

> **Background: mip chains and streaming.** A texture used on a surface far from the camera needs far fewer texels than one close up. A texture therefore carries a chain of mip levels, each half the width and height of the one before. When the GPU samples a texture it picks the level whose texels are about one pixel in size, which avoids shimmer and keeps memory reads small.
>
> A scene such as the woods has far more texture data than is needed at any moment, so only some mip levels are kept in video memory. A texture streaming system decides which levels each texture needs, loads the missing ones from disk while the game runs, and releases levels that are no longer needed. The coarse tail of every texture stays resident, so a texture is never missing entirely, only blurry until its finer levels arrive.

In my engine, `RequestedMip` works out the level a texture needs from how many of its texels fall on one screen pixel:

```cpp
mip = floor(log2(texelsPerPixel)) + bias;   // clamped to the texture's mip count
```

Trilinear filtering blends the level with the one after it, so the floor of the level has to be resident. When the renderer finds that a texture needs finer levels than it has, a read job goes to a worker thread, which loads those levels from the texture cache on disk. A texture that has gone 120 frames without a request for finer levels, or that must give way under memory pressure, is dropped to a coarser level.

### Getting the loaded levels onto the GPU

Loading the bytes from disk is only half of the work. In Direct3D 12 the bytes must reach video memory through a chain of steps:

1. A new texture resource is created, big enough for the finer levels together with the ones already there.
2. A staging buffer, which is memory the CPU can write and the GPU can read, is created and filled with the texel data.
3. A copy command is recorded into the frame's command list. It copies the staging memory into the texture resource.
4. The descriptor that the shaders use to find the texture is updated, and the old resource is released once no frame in flight uses it.

Only step 3 has to happen on the render thread, because the command list belongs to that thread. The Direct3D 12 device is free-threaded: creating resources and writing to upload memory can be done from any thread.

## What was wrong

When a texture's finer levels returned from disk, the render thread did steps 1 to 4 itself. It made the new texture and the staging buffer, which are two driver calls, copied the levels into the staging memory, and then recorded the copy.

In the woods walk at native resolution, each frame that took a texture recorded 1.88 ms longer than the frames before it, and the worst was 4.01 ms. At the Performance preset the average was 1.51 ms longer. Memory copies of several megabytes account for part of that. A driver call that has to find new memory to satisfy a resource can take far longer than the typical case, and that fits the 22 to 34 ms frames. They did not come back in the eight baseline walks I made this session, so I treated the typical numbers as the evidence and the large stalls as the likely tail.

A second problem hid the cause. The timing logs were one frame apart. A frame's time was taken from a timer at the top of the loop, which measures the previous frame. The row with the 34 ms recording showed an ordinary frame time, and the next row showed a 34 ms frame beside its own 6 ms of recording. The hitch report was therefore pointing away from the cause.

## What I changed

**The read worker stages the textures.** Besides reading the levels, the worker now creates the resource they go into and fills its staging buffer. The render thread only records the copies and moves the descriptors. The worker also frees staging buffers and old resources once no frame uses them. If a texture changed while its read was in flight, the read's resource goes back to the worker unused. Two cases still create their resource on the render thread: a drop to coarser levels, and the frames that load synchronously (first loads, the benchmark and screenshots).

**The timings describe one frame.** Each frame is now timed from the end of the last render to the end of its own. This holds for the frame log, the performance log, the hitch line and the benchmark. The frame log has a new `stream_ms` column, the share of recording that streaming takes.

**Recording is reported in parts.** The hitch line reads: CPU record time (with the shadow, scene, post and UI passes, the rest, and texture streaming's share of it), present, update, and the rest of the loop. The frame log has the same parts as `record_shadow_ms`, `record_scene_ms`, `record_post_ms` and `record_ui_ms`.

**The spike check names where a spike's time went.** `Check-FrameSpikes.ps1` prints each spike's recording, present, update and remaining time. It also fails a walk taken while other programs used more than 15 % of the CPU or 5 % of the GPU in any second, with a message to run it again. Several sessions share this machine, and one status command typed during a walk failed it.

## Results

I walked the woods four times each at native 1440p and at the Performance preset, before and after. The machine was quiet for every walk. Other programs stayed under 10 % of the CPU and at 1 % of the GPU in every second.

![Recording time per frame over one native woods walk, before and after](/images/2026-11-08-streaming-stall/record-per-frame.jpg "Recording time per frame over one native woods walk. Blue dots mark frames that took a streamed texture. Before, those frames stand 1 to 3 ms above their neighbours. After, they sit among them.")

Before, every frame that took a texture stands above its neighbours. After, those frames sit among the others. The tall line near frame 1880 in the lower panel is a recording spike with no texture near it, discussed below.

| | Mean frame | Extra recording on a frame that took a texture, mean / worst | Worst frame | Spikes |
|---|---|---|---|---|
| Native, before | 10.06 ms | +1.88 / +4.01 ms | 15.68 ms | 3 |
| Native, after | 10.05 ms | **+0.23 / +1.18 ms** | 19.89 ms | 5 |
| Performance, before | 6.05 ms | +1.51 / +2.18 ms | 11.32 ms | 0 |
| Performance, after | 6.00 ms | **+0.29 / +1.08 ms** | 11.10 ms | 0 |

"Extra recording" is a frame's recording time minus the median of the 10 frames before it. Frames that took no texture score +0.03 ms at native and +0.05 ms at Performance on the same measure. Over the four walks, 80 frames took a texture at native and 36 at Performance. Streaming's whole share of a frame is now at most 0.15 to 0.20 ms. The mean frame time does not change, because the stall was a rare cost and the work is the same total amount. What changed is that no frame has to pay for it alone.

Both builds finish every walk with the same texture memory, 191.5 MB at native and 93.8 MB at Performance, so the same levels streamed in. Texture memory never fell, so no walk dropped a texture to coarser levels.

### The slow frames that are left

None of the remaining spikes is streaming. In no walk, before or after, did a texture arrive within 5 frames of a spike. They are of two kinds, and both were already there before the change.

- **Waits in present.** The frame waits 2 to 10 ms longer than usual for the frame two back, while the GPU's own frame stays at 9 to 10.7 ms. Something outside the frame held up the GPU queue or the window's presentation. There were 2 in the four walks before, 2 in the four after, and 8 in the nine walks with recording reported in parts. Other programs' GPU use does not line up with them: 1 of 69 seconds with other programs on the GPU held one, against 3 of 236 seconds without. The worst native frame after the change, 19.89 ms, is one of these.
- **Recording spikes.** Recording grows by 6.6 to 9.4 ms while present falls from about 4 ms to 0.2 ms, because the GPU catches up in the meantime, so the frame grows by 3 to 7 ms. There was 1 in the four walks before, 3 in the four after and 1 in the nine with recording in parts. That one names its part: the shadow pass took 7.9 ms to record instead of 2.1 ms. It was the first frame of a sun cascade move spread over 6 slices, described in [the entry on cascade spreading](/posts/2026-10-28-cascade-spread-and-track-v-close/). Two of the earlier ones also fell during such a move.

### Does the picture change

Streaming must not change the image. I captured the same walk pose (frame 1300) twice with streaming and once with `--no-texture-streaming`, where every texture is whole. The two streamed captures differ by 0.004/255 on average, with no pixel over 4/255. Streamed against whole differ by 0.013/255, with 0.01 % of pixels over 4/255. The worker-staged textures draw the same picture.

## Verification

- The full Release `ctest` passes, 125 of 125.
- `TextureStreamingTests` has two new tests. A worker without a device only reads. A worker with one stages levels that, copied into place on a real device, read back as the cooked texel values.

## Open issues

- **Drops still create their resource on the render thread.** None happened in the woods walks. The house, with its 4K texture sets, may show it.
- **The shadow pass at the start of a cascade spread.** Recording the shadow pass took 7.9 ms instead of 2.1 ms on the frame a move began. It is worth a look in the spread.
- **Waits in present at native.** Waits of 2 to 10 ms, up to two a walk, came while the GPU's own frame was normal. The next step is to find whether the swap chain or the GPU queue holds them.
