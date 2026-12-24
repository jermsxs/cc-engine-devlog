---
title: Measuring the renderer: GPU timers, screenshots and a benchmark
date: 2026-09-28
order: 1
summary: A new plan for an RE7-style look and a scriptable editor, starting with GPU timestamps, uncapped frames, screenshots and a repeatable benchmark.
topics: performance, project
cover: /images/2026-09-28-new-direction-measuring/baseline-1440p-bench-poses.jpg
---

By the end of 27 September the engine had a usable editor, real meshes, collision and doors, and fast startup. The hallway still did not look like the reference. It was very dark, the floor did not read as glossy, and the lighting was written for one corridor. I changed the plan, and the first step was to make the renderer measurable. Without per-pass timings, screenshots taken by the engine itself and a repeatable scene, I cannot say whether a graphics change helped.

> **In short**
>
> - **Goal:** judge every later graphics change by numbers and screenshots.
> - **Approach:** GPU timestamp queries around each pass, presenting without vsync, screenshots written by the renderer, and a benchmark of six fixed camera poses.
> - **What worked:** the benchmark repeats within about 0.5% on GPU time, so changes larger than that are real.
> - **Result:** the baseline shows the scene pass taking 4.3 to 5.6 ms at 1440p, which is more than the whole 4 ms lighting budget, so the lighting is where the saving has to come from.

![Six benchmark views of the hallway tiled in a contact sheet, each labelled with its pose name](/images/2026-09-28-new-direction-measuring/baseline-1440p-bench-poses.jpg "The six benchmark poses at 1440p. The image is very dark and the glossy floor barely reads, which is what the look work has to fix.")

## The new plan

I set two goals.

1. **A look close to Resident Evil 7 and Village:** grimy interiors, pools of lamp light, wet-looking floors, deep blacks, film grain and dust in light beams, from a renderer that is also efficient. The budget is 1440p at 60 frames per second on an RTX 3060-class GPU.
2. **An editor that is easy to use and can be driven from outside.** A small tool server speaking the Model Context Protocol (MCP) will connect to a running editor over a named pipe, so scripts and other programs can make edits that appear live and can be undone. When no editor is running, the server loads the scene on its own and renders screenshots offscreen.

C# scripting, audio and gameplay assembly are on hold while these two are done. Tooling comes first, because with timings, screenshots and tool access in place, every graphics change that follows can be measured, captured and compared.

Reading through the renderer showed what the plan had to deal with: Blinn-Phong lighting with many corridor-specific shortcuts, a light loop that ran about eight times per pixel, one shadow-casting lamp out of twelve, faked floor reflections, a bloom made of one small blur, and uncompressed textures that took about 210 MB of video memory.

At 60 frames per second a frame has 16.7 ms. I aim for about 11 ms to leave headroom:

| Pass | Budget at 1440p |
|---|---|
| Shadows | 1.5 ms |
| Depth prepass | 0.5 ms |
| Forward lighting | 4 ms |
| Ambient occlusion | 0.7 ms |
| Screen-space reflections | 1 ms |
| Volumetric fog | 1.5 ms |
| Bloom and post | 1 ms |
| Temporal anti-aliasing | 0.5 ms |
| UI | 0.3 ms |
| **Total** | **about 11 ms** |

I develop on an RTX 4070, which is faster than the 3060-class target, so numbers measured here are optimistic for the target hardware.

## Why frame time and not frame rate

> **Background: frame time, percentiles and vsync**
>
> Frame rate is the inverse of frame time, and the inverse hides cost. Going from 60 to 50 frames per second loses 3.3 ms per frame, while going from 144 to 120 loses 1.4 ms. The same added work looks very different in frames per second depending on where you start. A budget is a sum of milliseconds, so I measure in milliseconds.
>
> An average hides spikes. A game that renders every frame in 6 ms but hitches to 40 ms every second looks bad with a good average. The 95th percentile (p95) is the time that 95 percent of frames stay below, and it shows spikes that an average does not. I report both.
>
> Vertical sync, or vsync, makes the swap chain wait for the display's refresh before presenting, so the program runs at the refresh rate or a fraction of it and the GPU idles for the rest of each interval. A measurement taken that way says nothing about headroom.

To see the true cost the engine has to present without waiting. I added a `--no-vsync` option to the game and the editor. It uses a flip-model swap chain created with the tearing flag, after checking that the driver supports it, and presents with sync interval 0. The image can tear on screen, which is acceptable for a benchmark.

## Timing work on the GPU

A timer on the CPU cannot measure the cost of a render pass. The CPU does not draw anything. It records commands into a list and submits it, and the GPU runs the list later and in parallel. A CPU clock around the draw calls measures how long recording took, usually a small fraction of the GPU's time. A clock after the present call includes waiting for the GPU but cannot say which pass was slow.

> **Background: GPU timestamp queries**
>
> The GPU has its own clock. A timestamp query asks it to write the current value of that clock into a query heap when execution reaches that point in the command stream. In Direct3D 12 the steps are:
>
> 1. Create a query heap of type `TIMESTAMP` with room for one frame's timestamps.
> 2. At each point of interest, call `EndQuery` on the command list. Nothing is written when the call is recorded. The write happens when the GPU gets there.
> 3. At the end of the frame, call `ResolveQueryData` to copy the raw values into a readback buffer that the CPU can map.
> 4. After a fence shows the GPU has finished the frame, map the buffer and read the values.
> 5. Subtract the earlier value from the later one and divide by the queue's timestamp frequency to get seconds.
>
> Reading the current frame's results would force the CPU to wait for the GPU. To avoid that, each frame in flight has its own block of slots, and the CPU reads a block when it comes back to that slot. The numbers lag by about two frames, which does not matter for averages.

![Four passes in a row, Shadow, Scene, Post and UI, with a timestamp at each boundary](/images/2026-09-28-new-direction-measuring/timestamps.svg "A pass's time is the difference of two neighbouring timestamps divided by the tick frequency.")

The June editor already used this for its profiler panel, with eight slots per frame for the shadow, scene, post and UI passes. What I added was its use everywhere. The total GPU time of a frame is computed from the first to the last timestamp. Both programs log the average and the p95 of the CPU frame time and of the GPU time per pass every 5 seconds by default, and the game's title bar shows the same numbers live.

## Screenshots from inside the engine

My screenshots had been taken from outside the program by capturing the window region. That failed whenever another window was on top, and it included whatever else was on screen. An image taken by the renderer shows exactly what the renderer produced.

When a capture is requested, the renderer copies the finished back buffer into a readback buffer before it presents. The copy uses a layout whose rows are padded to a multiple of 256 bytes, so the code reads rows with that pitch and not with the image width. The GPU is flushed on that one frame so the data is ready, and the pixels are encoded as a PNG with the Windows Imaging Component, written to a temporary file and renamed. Options choose the file, the frame to capture, an automatic exit and the window size, so a script can run the program without attention. The capture includes the 3D view, post effects and UI as they appear on screen.

![The editor with its outliner, inspector, viewport and bottom tabs, captured by the engine itself at 2560 by 1392 pixels](/images/2026-09-28-new-direction-measuring/editor-in-engine-capture.jpg "The editor captured by the engine itself, whatever window is in front.")

## A repeatable benchmark

One frame time cannot judge a change. The scene and camera must be the same each time, and the first frames of a run, while the GPU warms up and resources load, must not count. The benchmark mode reads a file that lists six fixed camera poses: the start view, the closet door, the long north corridor, the floor at a low angle, a close view of a lamp and the locked door. At each pose it waits 60 warm-up frames, measures 300 frames and takes a screenshot. It then writes a report with the average and p95 CPU frame time and the GPU time per pass for each pose.

A comparison script prints two reports side by side with the percentage change, and also reports how much each screenshot changed. This matters because a performance change that alters the picture by accident is a regression. A second script tiles the screenshots into one image, which is the contact sheet above.

To learn how much the benchmark varies, I ran the same build twice. GPU time agreed within about 0.5 percent and CPU time within about 3 percent. The screenshots differed by at most 2 out of 255 in any channel, which is the film grain. A change smaller than those margins cannot be told from noise.

## Baseline results

The build is Debug, the GPU is an RTX 4070 and presents are uncapped. The 1440p runs use a 2560 by 1421 window. Times are in milliseconds.

| Pose | 1600 by 900 GPU | 1440p GPU (avg / p95) | 1440p scene pass |
|---|---|---|---|
| south_start | 2.53 | 5.90 / 6.05 | 5.58 |
| east_closet_door | 2.09 | 4.69 / 4.90 | 4.34 |
| north_corridor_long | 2.44 | 5.83 / 6.06 | 5.51 |
| east_floor_gloss | 2.13 | 5.17 / 5.44 | 4.85 |
| west_lamp_closeup | 2.12 | 5.49 / 5.64 | 5.13 |
| north_locked_door | 2.23 | 5.00 / 5.19 | 4.66 |

- **The scene pass takes almost all of the GPU time.** At 1440p it takes 4.3 to 5.6 ms, more than the 4 ms planned for forward lighting, with the lighting still simple. That fits the code, where each pixel runs the light loop several times, so the lighting rewrite is the largest saving available.
- **The cost follows the pixel count.** The 1440p window has about 2.5 times as many pixels as the 1600 by 900 one, and GPU time grows by a factor of 2.2 to 2.6. A pass limited by the number of pixels is limited by pixel shader work.
- **Shadows cost 0.01 ms,** but only because the walls cast no shadows and one lamp has a shadow map. That does not mean shadows are cheap.
- **Post-processing costs about 0.3 ms.**
- **The editor is limited by the CPU.** A frame takes about 7.3 ms on the CPU, mostly from rebuilding the UI.

## Results and limits

At 1440p the engine already spends more than the whole lighting budget and has none of the passes the look needs: ambient occlusion, reflections, volumetric fog and anti-aliasing. The budget has to be won back from the scene pass.

Two limits apply to these numbers. A capture reads the presented back buffer, so its size is the size of the window. And the numbers come from a Debug build on one machine; I have not repeated the baseline on a release build.
