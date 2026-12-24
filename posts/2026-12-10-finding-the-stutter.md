---
title: Finding stutter that frame rate hides, and a cheaper first Play
date: 2026-12-10
order: 6
summary: A good average frame rate can hide a 25 ms frame. I added checks that name the step that stalls, then moved GPU allocations off the main thread.
topics: performance, editor
cover: /images/2026-12-10-finding-the-stutter/editor-after-second-sweep.jpg
---

The numbers I usually read, GPU milliseconds per frame, were fine. Yet the editor still paused now and then, and pressing Play was slower than it should have been. The problems sat in a few frames out of thousands, where an average never shows them.

This post explains why frame pacing differs from throughput, how the editor's always-on profiler attributes a slow frame to a named step, and how one stall turned out to be a GPU memory allocation on the main thread.

> **In short**
>
> - **Goal:** find and remove the pauses that averages hide, and make the engine report them itself.
> - **Approach:** an always-on profiler that splits each frame into named parts and logs the largest parts of any hitch, plus automatic checks for Play and for temporal artifacts.
> - **What worked:** staging GPU allocations on worker threads, and compiling scripts before Play instead of during it.
> - **What did not:** the first guess, that the driver compiled a pipeline on first use. Both stalls I caught had no new pipelines.
> - **Result:** the first Play fell from 78 to 3.3 ms, and 24 Play checks had no hitch and no budget miss.

## Frame pacing is not the average

A 144 Hz display shows a new image every 6.9 ms. A frame of 7 ms or less keeps motion smooth. A frame of 25 ms is a visible pause, even if the next 1,000 frames take 4 ms. The mean of those 1,001 frames is still 4 ms.

![A schematic of frame times: equal bars with one tall bar](/images/2026-12-10-finding-the-stutter/frame-times.svg "Most frames sit at the typical time and one is several times longer. The average barely moves; a player sees it.")

Throughput is how much work the machine does per second. **Frame pacing** is how evenly the frames arrive. Three things make pacing hard to see with ordinary profiling. A frame has a CPU part and a GPU part and the display waits for the later one, so a blocked main thread never appears in GPU timestamps. A stall is rare, so a capture started by hand usually misses it. And work that happens once, such as the first use of a shader or the first Play, lands in frames the player is looking at. The engine therefore has to detect bad frames itself, always, and say where the time went.

## How the hitch tools attribute time

The editor has a frame profiler that is always on. It splits each frame into named parts, such as tool requests, the UI, the asset scan, the log, update and render. Each part is a scope that starts a timer on entry and adds to the frame's total on exit.

The profiler keeps a typical frame time. A frame is a **hitch** when it exceeds the larger of 20 ms and three times the typical frame, and the editor then logs the five largest parts:

```
Editor hitch: 62.4 ms (typical 7.0 ms): models.validation 44.6, models.log 10.5, ui 4.9, render 2.3
```

The typical frame needs care. It falls quickly toward a lighter frame, rises slowly, and barely moves on a missed budget. A long load leaves a series of 45 ms frames behind, and if the typical frame followed them upward the threshold would exceed 130 ms and every later stall would pass as normal. Hitches never move it. I also count **budget misses**: frames over 6.9 ms, one 144 Hz refresh, that are not hitches. Smooth steady play has none.

This works only if the parts have useful names. A 25 ms hitch read "render 23.7" with nothing under it, which says where the time was and not why. I split the renderer's CPU time into setup, planning and submit, and the next run named the stall at once: the submit step took 46.9 ms.

## Checks that run themselves

A bug that no check can see comes back, so I built the checks before fixing anything.

**A temporal artifact check** turns the lag measurement from the [after-image fix](/posts/2026-12-10-character-after-image/) into an automatic test. It captures the hallway with and without temporal anti-aliasing in three cases and measures how many frames the anti-aliased picture trails the truth and how much it flickers. With the old resolve swapped back in, it fails with 7 frames of lag. With the fix it passes, with isolated flashes at 0.010 percent against 4.1 percent without anti-aliasing for the sway.

**A Play check** flies the corridor, presses Play, Stop and Play again, and fails if Play does not start, or if there are more than two hitches or budget misses in steady play. Its first run passed when it should not have: Play came at frame 60, inside a "typical frame" of 44 to 49 ms left over from loading, so nothing counted. That is why the typical frame is asymmetric, and Play now waits for frame 300.

## The first Play cost 78 ms

The Play check named the cost. Creating the audio engine took 39.8 ms, and starting scripts took 36 ms. Two changes fixed it:

- The audio engine is created on a worker thread at startup and kept between Plays.
- The first call of any C# method compiles it to machine code. Scene load now creates and destroys each script once, so that compilation happens at load, where nobody is playing.

The first Play went from 78 ms to 7 ms, and the second takes 2.2 ms. A later pass compiled the scripts' methods on a pool thread as well, which brought the first Play to 3.3 ms. Because constructors and field initialisers now run once more at load, engine calls belong in `OnStart`.

## Naming the stall

One stall was left: the submit step took about 47 ms in 1 run in 7, early in Play. The warning said it was inside the call that sends command lists to the GPU, but not why. I added one piece of information to the warning at a time and ran 12 to 24 Play checks per round.

1. **Pipelines used for the first time.** My first guess was a driver compiling on first use. Both stalls I caught had no new pipelines, so I ruled it out.
2. **What was new in the frame.** The warning listed uploads, streamed texture, mesh time and video memory gained. Both stalls in edit mode, 20.3 and 37.3 ms, were the same event: the Assets panel's 512 px decal atlas, 1.4 MB and uncompressed, uploading as a UI image.
3. **Each allocation timed.** I timed all 355 texture loads in the editor. Creating a texture and its staging buffer on the main thread cost 0.4 ms at the median and up to 6 ms, and now and then a single one cost 20 ms.

> **Background: why a GPU allocation can stall the main thread.** In Direct3D 12, creating a texture or buffer asks the operating system's video memory manager for a block of GPU memory. The call can take a lock shared with other threads and processes, may have to move other allocations out of video memory to make room, and may need the memory cleared first. None of that is in the application's control, and the cost varies from microseconds to tens of milliseconds. Any thread may create resources, so the call does not need to be on the main thread. If it is, the main thread cannot submit the frame while it waits.

The file read for these textures was already on a worker, but the allocation was not. The streaming system already worked the right way: a worker creates the destination texture and an upload buffer, reads and decodes the file, and fills the buffer, so the main thread only records a copy command. I moved the UI images onto the same path. The edit-mode stall had shown in 2 of 28 runs before and did not return in 40 runs after.

![The Assets panel's decal atlases, now made on worker threads](/images/2026-12-10-finding-the-stutter/ui-images-staged-on-worker.jpg "The colour, normal and surface atlases arrive intact after being created and filled on worker threads.")

A second stall, 18 to 30 ms in about 1 Play in 20, had nothing new in any counter, no change in video memory and a GPU that was not behind. It pointed to first-use work in the first frames of Play, so I moved that work earlier. The held flashlight's meshes now load with the scene, and each script's methods are compiled at load.

| 24 editor Play checks each | Before | After |
|---|---|---|
| Hitches | 1 run, 24.5 ms in the submit call | 0 |
| Misses entering and leaving Play | 2 in every run | 0 in every run |
| First Play / second Play | 7.1 / 2.4 ms | 3.3 / 2.4 ms |
| Worst frame of any run | 39.5 ms | 7.4 ms |

A stall that appears one run in 20 cannot be shown gone by 24 runs. That stall was later traced to the driver, as the [next post on the driver's background work](/posts/2026-12-10-bug-hunt-and-driver-stall/) describes.

## Smaller faults found on the way

- **Mara had no collider**, so the scripted hallway walk put the camera inside her hair. She now has a capsule 0.22 m in radius and 1.66 m high, and the walk went from 3 spikes (worst 13.1 ms) to none (worst 11.4 ms). It is a correctness fix and not a speed one.
- **Lamp shadows jumped to other lamps.** With more lamps than the light buffer holds, walking shifted the packed index of later lamps, and shadow slots keyed by that index moved to the next lamp. Slots now hold the lamp's scene index.
- **A swinging door rebuilt the whole render view every frame**, because it counted as an interactable. Lights and interaction points are now patched in place.

![The editor after the sweep](/images/2026-12-10-finding-the-stutter/editor-after-second-sweep.jpg "The editor after the sweep: the hallway with Mara, the Inspector and the Assets panel.")

## Results

Woods walks at 1440p averaged 10.13 ms by day (worst 11.65 ms) and 9.16 ms by night (worst 11.19 ms), with no spikes. The hallway walk past Mara had a worst frame of 10.24 ms and none.

One open item remains. The woods looked 0.3 ms slower than an earlier build, all of it in the prepass. Building the earlier version and alternating walks with the current one showed that most of the difference was the machine, and about 0.06 ms of prepass is the code. That is too small to trace across 386 changes, and the hair work's shared shader changes are the likely place.
