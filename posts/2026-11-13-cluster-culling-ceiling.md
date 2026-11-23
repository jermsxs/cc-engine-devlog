---
title: Frame rate is the flicker lever; what cluster culling could save
date: 2026-11-13
order: 1
summary: Three measurements without a rendering change. Doubling the frame rate cuts flicker, 144 fps needs 2.4 to 3.7 ms off the frame, and cluster culling could save only 0.6 to 0.8 ms.
tags: renderer, performance, foliage
cover: /images/2026-11-13-cluster-culling-ceiling/path-start.jpg
---

This entry changes nothing in the renderer. It records three measurements, each answering a question I had about the woods scene, and a decision that followed from them. The work is on the branch `measure/cluster-ceiling`, and I did not merge it. The only code on it is a debug tool that dumps data from a captured frame.

The questions were these:

1. Whether running at 72 fps on a 144 Hz monitor matters.
2. If it does, where the GPU time for 144 fps could come from.
3. Whether cluster culling, which I had planned as a track of work, could find that time.

## Does 72 fps matter for flicker

[The previous entries](/posts/2026-11-10-what-flickers-measured/) concluded that far foliage flicker is undersampling, and that only more samples help. Doubling the frame rate is one way to get more samples. With vsync on my 144 Hz monitor, a frame that takes about 12 ms is shown for two refreshes, so the game runs at 72 fps. A frame at 6.9 ms or less would run at 144 fps.

I tested this by simulation, without building a faster renderer. I ran the same walk twice with `Check-MotionClarity.ps1`, once with the camera step of 72 fps (`-MetresPerSecond 1.1667 -Frames 8`) and once with the step of 144 fps (`0.5833 -Frames 16`). To compare the same amount of time, I averaged each pair of 144 fps frames, which covers the same 1/72 s as one 72 fps frame.

| Flicker over the same time (two poses) | 72 fps | 144 fps |
|---|---|---|
| Near | 4.5 / 6.0 % | 1.9 / 3.1 % |
| Far | 7.2 / 12.4 % | 4.4 / 8.6 % |

Near flicker falls by about half and far flicker by about a third. Detail kept is the same or better. This simulates the camera step of the higher frame rate. It is not a 144 fps build, so it shows what the extra samples would give and says nothing about what they cost.

It is the largest lever I have found. It is larger than anything in the table of ideas in the previous entry, and it keeps the plants as they are.

## Where would 144 fps come from

At 144 fps the whole frame has to fit in 6.9 ms. My woods walk at my settings (Meshes Max, native 1440p) takes 10.22 ms of GPU time:

- depth and visibility prepass: 4.42 ms, for 19.1 million triangles;
- lit pass: 3.04 ms;
- volumetrics: 0.86 ms;
- post-processing: 0.91 ms.

I measured the same walk with each setting lowered.

| Setting | GPU ms |
|---|---|
| My file | 10.22 |
| Meshes High | 8.88 |
| Meshes Medium | 8.30 |
| Quality upscale | 8.70 |
| Meshes High + Quality upscale | 7.37 |
| Meshes High + dynamic resolution aimed at 6.4 ms | 6.18, pinned at 60 % scale |

The last row reaches the target, but the cost is in the picture. At 60 % of the output resolution the detail kept falls to 0.55 to 0.59, and the near flicker (5.7 / 7.3 %) is worse than native at 72 fps. Lowering resolution trades the sample count I wanted for fewer pixels, so it defeats the purpose. The gain needs native resolution, which means finding 2.4 ms below Meshes High or 3.7 ms below Max.

The prepass is the largest pass and the one that varies most with the view, so geometry was the natural place to look.

## What cluster culling is

> **Background: clusters and the cost of hidden triangles.** A GPU draws every triangle it is given. It does not know in advance which ones will end up hidden behind others. A vertex shader runs for every vertex of every triangle, and a triangle that is later hidden still cost that work. In a scene with dense foliage the waste is large. At the start of the path my prepass draws 17.4 million plant triangles for a screen of 3.7 million pixels.
>
> Cluster culling, also called meshlet culling, splits each mesh into small groups of triangles, for example 64, each with a bounding box. Before drawing, a compute shader or mesh shader tests each cluster's box. A cluster is skipped if its box is outside the view frustum, or if it is hidden behind what has already been drawn.
>
> The second test uses a depth pyramid, often called a hierarchical depth buffer or Hi-Z. It is a chain of smaller copies of the depth buffer, where each texel stores the farthest depth of the region it covers. The box of a cluster is projected to the screen, which gives a rectangle and a nearest depth. The rectangle is looked up at the pyramid level where it covers about 2 by 2 texels. If the box's nearest depth is behind the farthest depth stored there, every pixel the box could cover already has something in front of it, so the cluster is hidden and can be skipped.
>
> The test is conservative. It never skips a cluster that could contribute a pixel, but it can fail to skip a cluster that is in fact hidden. The cost is the test for every cluster in the scene, the depth pyramid built from an earlier depth pass, and, in the best implementations, mesh shaders.

I had planned this as Track K. Culling had been tried before in my engine and gave little, but those attempts culled whole plants. A plant's bounding box is large and leaves are full of holes, so a box is rarely hidden. Clusters are small and might fare better. They had never been measured.

## How I measured the upper bound

I wanted to know the most that clusters could save before building any of it. That is step K0 of the plan.

**The dump.** With the environment variable `CC_CLUSTER_DUMP=<folder>` set, a `--screenshot` run writes two kinds of file:

- `frame.bin`, which holds the view-projection matrix, each plant draw's instances, the visible-triangle bits, and the depth buffer;
- one `mesh_<n>.bin` for each plant mesh.

The visible-triangle bits mark which triangles won at least one pixel in the frame. Without the variable the frame runs the same code path as before.

**The offline count.** A script reads the dump. It splits each plant's leaf triangles into clusters of 64 and tests each cluster the way the GPU would. A cluster is skippable if its box is outside the view, or if its box is behind the farthest depth that it covers in the 2 by 2 depth pyramid test. The script was scratch work and is not in the repository.

The boxes are grown by 10 cm to allow for wind movement, so a cluster that sways is not wrongly culled. I also ran the method as a check on itself: no cluster that holds a visible triangle was ever marked skippable.

![The heaviest pose, path start](/images/2026-11-13-cluster-culling-ceiling/path-start.jpg "The heaviest pose, path_start. 17.4 million plant triangles are drawn, and 1.9 % of them are visible in this image.")

## What it found

I counted seven poses at Meshes Max, 2560 by 1421.

| Pose | Plant triangles | Win a pixel | In clusters with nothing visible | Provably skippable | Of which outside the view |
|---|---|---|---|---|---|
| path_start | 17.4 M | 1.9 % | 84 % | 42 % | 15 % |
| into_the_bank | 14.6 M | 2.0 % | 86 % | 35 % | 14 % |
| long_stretch | 15.1 M | 2.5 % | 79 % | 22 % | 12 % |
| clearing | 10.2 M | 3.4 % | 72 % | 26 % | 16 % |
| last_stretch | 10.2 M | 3.6 % | 72 % | 27 % | 21 % |
| first_bend | 7.4 M | 4.6 % | 67 % | 26 % | 19 % |
| gate_far | 6.9 M | 4.1 % | 74 % | 35 % | 23 % |

The third column says how few triangles contribute to the picture, 1.9 to 4.6 %. The fourth says that 67 to 86 % of triangles sit in clusters where none of the triangles is visible. This is the share an exact test could remove. The fifth is the share that a conservative test can prove is hidden. It is 22 to 42 %.

The gap between 67 to 86 % and 22 to 42 % is the point. Most hidden leaves are hidden by other leaves, and leaves have gaps. The image cannot see through them, but a box test cannot prove that, because somewhere in the box's footprint there is a pixel with a gap in front of it, or a farthest depth far enough back to fail the test. This is the same reason whole-plant culling failed, and clusters shrink the problem without removing it.

I varied the parameters to see how sensitive the result is. With 32-triangle clusters, no wind margin and a finer 3 by 3 test, the skippable share rises to 39 to 59 %. With 124-triangle clusters it falls to 19 to 38 %. The ceiling moves, but it stays far below the 67 to 86 % that are hidden.

## What that is worth in milliseconds

My measurements put the prepass at 0.17 to 0.23 ms per million triangles. Applying that to the skippable triangles gives 0.6 to 0.8 ms on average: 0.3 ms at the lightest pose and 1.2 to 1.7 ms at the heaviest. That is before the cost of testing every cluster, building a second depth pyramid, and the risk of moving the plants onto mesh shaders. The saving I need is 2.4 to 3.7 ms.

About half of the skippable triangles are clusters outside the view, inside plants that are partly in view. The usual case is a tall tree whose crown is above the top of the screen. That part, 0.3 to 0.4 ms, needs no depth test, so it is the one piece that measured as solid.

## Decision

I am not starting Track K as written. The ceiling is 0.6 to 0.8 ms, the real saving after its own costs would be perhaps 0.4 to 0.7 ms, and the need is 2.4 to 3.7 ms. 144 fps at native resolution is out of reach through culling.

What remains is:

- Meshes High, which is 1.3 ms cheaper, measured, with no loss I can see;
- a variable refresh rate screen, which I estimate at about 110 fps at High but did not measure;
- a different way to draw far plants.

If I want cheaper geometry later, the only part that measured as solid is splitting tree crowns into a few parts and culling them against the view on the CPU. That is the 0.3 to 0.4 ms share.

Whether to build for a variable refresh rate screen is still open. Nothing from this branch is merged.
