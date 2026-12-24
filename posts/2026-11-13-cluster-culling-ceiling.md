---
title: Would 144 fps cut flicker, and could cluster culling get there?
date: 2026-11-13
order: 1
summary: Doubling the frame rate cuts foliage flicker, but 144 fps needs 2.4 to 3.7 ms. Measured offline, cluster culling could save only 0.6 to 0.8 ms.
topics: performance, outdoors
cover: /images/2026-11-13-cluster-culling-ceiling/path-start.jpg
---

This post changes nothing in the renderer. It records three measurements about the woods scene and the decision they led to. The only code involved was a debug tool that dumps data from one captured frame.

The questions were whether running at 72 fps on a 144 Hz monitor matters for flicker, where the GPU time for 144 fps could come from, and whether cluster culling, which I had planned as a larger piece of work, could supply it. Measuring the upper bound first saved me from building it.

> **In short**
>
> - **Goal:** find a way to reach 144 fps in the woods at native 1440p.
> - **Approach:** simulate the higher frame rate to see what it buys, then count offline how many triangles cluster culling could skip.
> - **What worked:** the simulation. Doubling the frame rate halves near flicker and cuts far flicker by about a third.
> - **What did not:** culling. Its ceiling is 0.6 to 0.8 ms, against 2.4 to 3.7 ms needed.
> - **Result:** I did not build cluster culling. Meshes High, which is 1.3 ms cheaper, is the measured option.

## Does 72 fps matter for flicker

[The previous post](/posts/2026-11-10-what-flickers-measured/) concluded that far foliage flicker is undersampling and that only more samples help. A higher frame rate gives more samples over time. With vsync on a 144 Hz monitor, a frame of about 12 ms is shown for two refreshes, so the game runs at 72 fps. A frame of 6.9 ms or less would run at 144 fps.

I tested this by simulation, without building a faster renderer. I ran the same walk twice with the motion-clarity script, once with the camera step of 72 fps and once with the step of 144 fps. To compare equal time, I averaged each pair of 144 fps frames, which covers the same 1/72 s as one 72 fps frame.

| Flicker over the same time (two poses) | 72 fps | 144 fps |
|---|---|---|
| Near | 4.5 / 6.0% | 1.9 / 3.1% |
| Far | 7.2 / 12.4% | 4.4 / 8.6% |

Near flicker falls by about half and far flicker by about a third, with detail kept the same or better. The simulation shows what the extra samples would give and says nothing about what they cost. It is the largest lever I found, larger than anything in the previous post's table, and it leaves the plants as they are.

## Where 144 fps could come from

At 144 fps the whole frame has to fit in 6.9 ms. My woods walk at my settings (Meshes Max, native 1440p) takes 10.22 ms of GPU time: 4.42 ms for the depth and visibility prepass (19.1 million triangles), 3.04 ms for the lit pass, 0.86 ms for volumetrics and 0.91 ms for post-processing. I measured the walk with settings lowered.

| Setting | GPU ms |
|---|---|
| My settings | 10.22 |
| Meshes High | 8.88 |
| Meshes Medium | 8.30 |
| Quality upscale | 8.70 |
| Meshes High + Quality upscale | 7.37 |
| Meshes High + dynamic resolution aimed at 6.4 ms | 6.18, pinned at 60% scale |

The last row reaches the target, but at 60% of output resolution the detail kept falls to 0.55 to 0.59, and near flicker (5.7 / 7.3%) is worse than native at 72 fps. Lowering resolution gives up the samples I wanted. The gain needs native resolution, so I had to find 2.4 ms below Meshes High or 3.7 ms below Max. The prepass is the largest pass and the one that varies most with the view, so geometry was the natural place to look.

## What cluster culling is

> **Background: clusters and hidden triangles.** A GPU draws every triangle it is given and cannot know which will end up hidden. The vertex shader runs for every vertex of every triangle, so a triangle that is later hidden still costs work. In dense foliage the waste is large: at the path start my prepass draws 17.4 million plant triangles for a screen of 3.7 million pixels.
>
> Cluster culling splits each mesh into small groups of triangles, for example 64, each with a bounding box. Before drawing, a compute or mesh shader tests each box and skips the cluster if the box is outside the view frustum or hidden behind what has already been drawn.
>
> The hidden test uses a depth pyramid, also called Hi-Z: a chain of smaller copies of the depth buffer where each texel stores the farthest depth of the region it covers. The cluster's box is projected to a screen rectangle with a nearest depth, and the rectangle is looked up at the pyramid level where it covers about 2 by 2 texels. If the box's nearest depth is behind the farthest stored depth, every pixel it could cover already has something in front, so the cluster is skipped. The test is conservative: it never skips a cluster that could contribute a pixel, but it can fail to skip one that is hidden.

Culling had been tried in my engine before and gave little, but those attempts culled whole plants. A plant's box is large and leaves are full of holes, so a box is rarely hidden. Clusters are small and might do better. They had never been measured.

## Measuring the ceiling before building

A debug option dumps one captured frame: the view-projection matrix, each plant draw's instances, the bits marking which triangles won at least one pixel, the depth buffer, and each plant mesh. A scratch script reads the dump, splits each plant's leaf triangles into clusters of 64 and tests each cluster as the GPU would. A cluster counts as skippable if its box is outside the view or behind the farthest depth it covers in the 2 by 2 pyramid test. Boxes are grown by 10 cm so a swaying cluster is not wrongly culled. As a check on the method, no cluster holding a visible triangle was ever marked skippable.

![The heaviest pose, path start](/images/2026-11-13-cluster-culling-ceiling/path-start.jpg "The heaviest pose, at the path start. 17.4 million plant triangles are drawn, and 1.9% of them are visible in this image.")

I counted seven poses at Meshes Max, 2560 by 1421.

| Pose | Plant triangles | Win a pixel | In clusters with nothing visible | Provably skippable | Of which outside the view |
|---|---|---|---|---|---|
| path_start | 17.4 M | 1.9% | 84% | 42% | 15% |
| into_the_bank | 14.6 M | 2.0% | 86% | 35% | 14% |
| long_stretch | 15.1 M | 2.5% | 79% | 22% | 12% |
| clearing | 10.2 M | 3.4% | 72% | 26% | 16% |
| last_stretch | 10.2 M | 3.6% | 72% | 27% | 21% |
| first_bend | 7.4 M | 4.6% | 67% | 26% | 19% |
| gate_far | 6.9 M | 4.1% | 74% | 35% | 23% |

Only 1.9 to 4.6% of triangles contribute to the picture, and 67 to 86% sit in clusters where none is visible. That is the share an exact test could remove. A conservative test can prove only 22 to 42%.

The gap between the two is the finding. Most hidden leaves are hidden by other leaves, and leaves have gaps. The image cannot see through them, but a box test cannot prove that, because somewhere in the box's footprint a pixel has a gap in front of it or a farthest depth far enough back to fail the test. This is why whole-plant culling failed, and clusters shrink the problem without removing it. Varying the parameters moves the ceiling but not the picture: 32-triangle clusters, no wind margin and a finer 3 by 3 test raise the skippable share to 39 to 59%, and 124-triangle clusters lower it to 19 to 38%.

## What that is worth

The prepass costs 0.17 to 0.23 ms per million triangles. Applied to the skippable triangles, the ceiling is 0.6 to 0.8 ms on average: 0.3 ms at the lightest pose and 1.2 to 1.7 ms at the heaviest. That is before paying for a test on every cluster, a second depth pyramid, and moving plants onto mesh shaders. The saving needed is 2.4 to 3.7 ms.

About half of the skippable triangles are clusters outside the view inside plants that are partly visible, usually the crown of a tall tree above the top of the screen. That part, 0.3 to 0.4 ms, needs no depth test, and it is the one piece that measured as solid.

## Results

I am not building cluster culling. The ceiling is 0.6 to 0.8 ms, the real saving after its own costs would be perhaps 0.4 to 0.7 ms, and the need is 2.4 to 3.7 ms, so 144 fps at native resolution is out of reach through culling. What remains is Meshes High, which is 1.3 ms cheaper with no loss I can see, a variable refresh rate screen, which I estimate at about 110 fps at High but did not measure, and a different way to draw far plants. If geometry gets cheaper later, the only solid piece is splitting tree crowns into a few parts and culling them against the view on the CPU, worth 0.3 to 0.4 ms.
