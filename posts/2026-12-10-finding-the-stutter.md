---
title: Finding stutter that the frame rate hides, and a cheaper first Play
date: 2026-12-10
order: 6
summary: A good average frame rate can hide a 25 ms frame. I added checks that time Play and name the step that stalls, then moved GPU allocations off the main thread.
tags: performance, editor, tools
cover: /images/2026-12-10-finding-the-stutter/editor-after-second-sweep.jpg
---

After the [after-image fix](/posts/2026-12-10-character-after-image/), I wanted the same treatment for the rest of the engine's lag, noise and stutter: find what is not intended, fix it, make the code faster, and make my tools catch these bugs without me watching. The numbers I usually look at, GPU milliseconds per frame, were fine. The problems were in a few frames out of thousands, and in the editor's response when I pressed Play.

This post covers two sessions on the same day. The first built the tools and fixed what they named. The second found the cause of the one stall that was left. Both are on the branch `render/track-rt`, which was merged to master on 2026-12-10 and is not pushed.

## Frame pacing is not the average

A 144 Hz display shows a new image every 6.9 ms. A frame that takes 7 ms or less keeps the motion smooth. A frame that takes 25 ms is a visible pause, even when the next 1,000 frames take 4 ms. The mean of those 1,001 frames is 4 ms, and the mean hides the pause.

![A schematic of frame times: equal bars with one tall bar](/images/2026-12-10-finding-the-stutter/frame-times.svg "Most frames sit at the typical time. One frame is several times longer. An average barely moves; a player sees it.")

This is the difference between throughput and **frame pacing**. Throughput is how much work the machine does per second. Pacing is how evenly the frames arrive. Three things make pacing different from the GPU time I normally profile:

- A frame has a CPU part and a GPU part, and the display waits for the later of the two. A CPU stall, where the main thread is blocked and submits nothing, does not appear in GPU timestamps at all.
- A stall is rare and unrepeatable. It needs the right frame, so a profiler capture that is started by hand usually misses it.
- Work that happens once, such as the first use of a shader, the first load of a model or the first Play, lands in the frames the player is looking at.

So the engine needs to detect bad frames itself, always, and say where the time went.

## How the hitch tools attribute time

The editor has a frame profiler that is always on (`EditorFrameProfiler`). It splits each frame into named parts: the MCP tool requests, the UI, the asset scan, the log, validation, the update, the render. Each part is a scope that starts a timer when it begins and adds to the frame's total when it ends.

The profiler keeps a *typical frame time*. A frame is a **hitch** when it takes more than the larger of 20 ms and three times the typical frame. When that happens, the editor logs a warning with the five largest parts:

```
Editor hitch: 62.4 ms (typical 7.0 ms): models.validation 44.6, models.log 10.5, ui 4.9, render 2.3
```

The typical frame needs care. It falls quickly toward a lighter frame (rate 0.25), rises slowly (0.05) and barely moves on a missed budget (0.01). The reason is that a long load leaves a series of 45 ms frames behind. If the typical frame followed them upward, the threshold would be about three times that (more than 130 ms) and every stall afterwards would pass as normal. Hitches themselves never move the typical frame.

I also count **budget misses**: frames over 6.9 ms, one 144 Hz refresh, and over three times the typical frame, which are not hitches. A smooth game has none in steady play.

This only works if the parts have useful names. In the first run of the day, a 25 ms hitch read "render 23.7" with nothing under it. That is a fact about where the time was and no help in finding why. So I split the renderer's CPU time into setup (targets, readback, libraries, meshes, baked data, decals, UI images), planning (lights, the traced character, shadow faces) and submit (`render.submit.execute`, the wait for the GPU, and the rest). The game's own hitch line names the same steps. The next run named the stall at once: `render.submit` took 46.9 ms.

## Tools first

A bug that the checks cannot see comes back, so I built three checks before I fixed anything.

**The temporal artifact check** (`Check-TemporalArtifacts.ps1`) turns the measurement of the [after-image post](/posts/2026-12-10-character-after-image/) into an automatic test. It captures the hallway with TAA and without in three cases: Mara swaying at native resolution, swaying at 67 percent render scale, and a dolly walk. It measures how many frames TAA trails the truth and how much it flickers next to the no-TAA frames. With the old resolve swapped back in, it fails with 7 frames of lag. With the fix, it passes all three. In the last run, in the moving pixels, the lag was at most 1 frame, and the flashes were 0.010 percent against 4.1 percent without TAA for the sway, 0.009 percent against 3.2 percent at 67 percent, and 0.24 percent against 1.7 percent for the walk.

**The Play check** (`--smoothness-check-play`). My earlier smoothness check only edited things. Nothing timed pressing Play. The new one flies the corridor, presses Play at frame 300, Stop at frame 900 and Play again at 960. It fails when a Play does not start, when there are more than two hitches, or when there are more than two budget misses in steady play. Misses in the three frames after each Play or Stop are reported separately.

Its first run passed when it should not have. Play at frame 60 fell inside a "typical frame" of 44 to 49 ms left over from loading, so nothing counted as a miss. That is the reason for the typical frame's asymmetric rates described above, and Play now waits for frame 300. A review then found that the typical frame froze under lasting misses, and that a failed first Play was forgiven. Both are fixed and tested.

**Frame-spike walks in any scene.** `Check-FrameSpikes.ps1` takes `name|scene|x,y,z,yaw,pitch` entries, so the hallway past Mara is walked like the woods. The startup log also names the GPU driver version, so that runs on different drivers are not compared.

## What the tools found

### The first Play cost 78 ms

The Play check named it: the game session took 38 ms, of which scripts were 36 ms, and creating the audio engine took 39.8 ms. Two changes:

- The audio engine is now created on a worker thread at startup and kept between Plays.
- Each scene load and script build creates and destroys every scene script once (`DotNetScriptHost::Prepare`, 30 ms at load, logged as `Scripts prepared for Play`), so that the .NET JIT compiler has run before Play. The first call of any C# method compiles it to machine code. Doing that at load moves the cost to a moment where nobody is playing.

The first Play went from 78 ms to 7 ms, and the second is 2.2 ms. Because script constructors and field initializers now run once more at load, engine calls belong in `OnStart`.

### Work on the main thread that did not need to be there

The editor's main thread was doing three jobs that can run elsewhere: the asset folder scan, polled every second, the Console re-reading a growing log file (`models.log`, 7.9 ms), and listing the look presets and LUTs. All three moved to workers. A trigger volume also rebuilt the whole render scene to mark one interaction as activated. It now patches that one interaction in place. Exposure eased in from a stale value when a scene switched from manual to automatic exposure, and now snaps. The flashlight's bounce light kept a reading from before a camera jump for a few frames, and a jump now resets it.

### The player walked through Mara

She had no collider, so the scripted hallway walk put the camera inside her hair. That gave 3 spikes with a worst frame of 13.1 ms. She now has a capsule, radius 0.22 m and height 1.66 m, and the walk shows 0 spikes with a worst frame of 11.4 ms.

![Hallway walk past Mara: GPU time per frame before and after the collider](/images/2026-12-10-finding-the-stutter/hallway-walk-collider.jpg "GPU ms per frame, 19-frame mean, before and after her collider. The peak near frame 500 is the approach in both. Afterwards the player is stopped by her, so the later frames differ in what is in view, not in speed.")

The cost near her is the approach itself: her strands' shadows thicken as the camera nears, by design. Being inside her was not the cost, so the collider is a correctness fix and not a speed one.

### Measured

The Play check passed with 0 hitches and 0 steady-play misses in 7 runs in a row. The first Play took 6.7 to 7.2 ms, the second 2.4 to 2.8 ms, and preparing 16 scripts at load took 29.5 ms. Two misses at the Play and Stop frames are reported apart: the session starting (update 7.4 ms) and the first Play frame's UI and mesh uploads (9.4 ms). One stall was still open: `render.submit` took about 47 ms in 1 run in 7, early in Play. The tools now said whether it was `ExecuteCommandLists` or a GPU wait, but not the cause.

## Naming the stall

The first sweep's split said `render.submit.execute`: the time was spent inside the call that sends the command lists to the GPU. I added one more piece of information to the warning at a time, over three rounds of 12 to 24 editor Play checks each, until it named the cause.

1. **Pipelines used for the first time.** A driver compiling a pipeline on first use was my first guess. Both stalls I caught had 0 new pipelines, so I ruled it out.
2. **What was new in the frame.** The warning now lists the UI images uploaded, the MB of texture streamed in, the mesh upload time, the render targets made, and the video memory gained since the last submit as DXGI reports it. It then logs the three frames after the stall with their Present wait and GPU times. Both stalls in edit mode, 20.3 and 37.3 ms, were the same event: the Assets panel's 512 px decal atlas, 1.4 MB and uncompressed, uploading as a UI image.
3. **The allocations timed one by one.** I timed every texture load in the editor, 355 in all. Making a texture and its staging buffer on the main thread cost 0.4 ms at the median and up to 6 ms. Now and then a single one cost 20 ms.

> **Background: why a GPU allocation on the main thread can stall.** In Direct3D 12, creating a texture or buffer asks the operating system's video memory manager for a block of GPU memory. The call can take a lock shared with other threads and processes, may have to make room by moving other allocations out of video memory, and may need the memory to be cleared before it can be handed out. None of that is in the application's control, and its cost varies from microseconds to tens of milliseconds. The API allows any thread to create resources, so the call does not have to be on the main thread. If it is, the main thread cannot submit the frame while it waits. Games that stream assets avoid this by doing the slow parts of loading on worker threads and leaving the main thread with only cheap operations: recording a copy command and submitting.

The file read for these textures was already on a worker. The allocation was not.

## Staging on workers

The streaming system already worked this way since 2026-11-08 (`StageMipTexture`): a worker thread creates the destination texture and an upload buffer, reads the file, decodes it, and writes the texels into the upload buffer. The main thread then only records a copy command from the upload buffer into the texture. I moved the UI images to the same path. `UiImageLoader`'s worker threads now create and fill them. The edit-mode stall did not return in 40 runs after the change, and it had shown in 2 of 28 runs before.

![The Assets panel's decal atlases, now made on worker threads](/images/2026-12-10-finding-the-stutter/ui-images-staged-on-worker.jpg "The BC7 colour atlas and the uncompressed normal and surface atlases come through intact after being created and filled on the loader's worker threads.")

## The Play-time stall

The second stall, 18 to 30 ms in about 1 Play in 20, looked different. The frame had nothing new in any counter, no change in video memory, and the GPU was not behind (a Present wait of 0.2 ms). That points to work the driver does on its own. It happened only in the first frames of Play, which are the frames that first draw the held flashlight and first run the scripts. Two changes took the first-use work out of those frames:

- The held flashlight's meshes now load with the scene (`PrepareSceneMeshes`), not on Play's first frame, where they took 3.4 ms.
- The first time a script class is created, at scene load, its methods are compiled on a pool thread with `RuntimeHelpers.PrepareMethod`: `OnStart`, `OnUpdate`, the event handlers, their lambdas and async state machines, and once the engine API.

| 24 editor Play checks each | before | after |
|---|---|---|
| hitches (runs with one) | 1 run, 24.5 ms in `ExecuteCommandLists` | 0 |
| misses entering and leaving Play | 2 in every run (`update` 7.2 ms; `ui` 4.6 + meshes 3.5) | 0 in every run |
| first Play / second Play | 7.1 / 2.4 ms | 3.3 / 2.4 ms |
| scripts at the first Play | 4.9 ms | 1.2 ms |
| worst frame of any run | 39.5 ms | 7.4 ms |

A stall that appears 1 run in 20 cannot be shown to be gone by 24 runs. If it returns, the warning now also lists the pipelines first used in the two seconds before it, and that list will decide whether I warm those pipelines at load.

## Bugs found by reading, each with a test

While I was in the renderer's frame code I read it for related faults. Each fix has a test that fails without it.

- **Lamp shadows jumped to other lamps.** When there are more lamps than the light buffer holds, the buffer is filled with the lamps nearest to the camera, in scene order. Walking shifts the packed index of every later lamp, and the shadow slots were keyed by that index, so a shadow moved to the next lamp and its cube redrew. Slots now hold the lamp's scene index and look up its packed index each frame.
- **A swinging door rebuilt the whole render view every frame.** A door is an interactable, and anything carrying a light or an interactable was in the rebuild set. Lights and interaction points are now patched in place, like meshes. Only decals and probes still rebuild. The test swings a door carrying a lamp for 90 frames and requires no rebuild.
- **One newly loaded texture made the whole frame's streaming synchronous and uncapped.** A new prop mid-game made every other texture's pending mips read on the main thread. Now only the textures that loaded for the first time fill in at once, and the rest stay on the worker under the per-frame cap.
- **Faults in the first sweep's own code.** An asset scan that finished after an `Acknowledge` reported the acknowledged file again, so it now carries a generation stamp. File digests moved to the worker. Two check scripts could pass on nothing: a walk with no frames, and a temporal case where nothing moved. Both now fail.
- **Faults in the second sweep's own code.** First uses were counted by pipeline address, which a shader reload can reuse, so the set is cleared on a reload. An exception on the pool thread that compiles scripts would have ended the process, so every step there is now guarded.

A second review of the first sweep also upheld two faults in `Prepare`, both fixed. With no scene, every Entity field set by name logged a false "no entity is named" warning at each scene load. And a real script error was logged at load and again at Play. The scripts' messages are now dropped while it runs, and Play reports the real ones once.

## Results

All 138 tests pass. The new ones cover budget misses and the typical frame, the background asset poll, a trigger marking its interaction in place, `Prepare`, lamp slots following the lamp, a door carrying a lamp patched in place, worker-staged UI images reading back as the image's texels, and the stale asset scan.

Woods walks at 1440p with `Check-FrameSpikes`: day mean 10.13 ms and worst 11.65 ms, night mean 9.16 ms and worst 11.19 ms, 0 spikes in both. The morning's worst day frame had been 13.5 ms. The hallway walk past Mara had a worst frame of 10.24 ms and 0 spikes.

![The editor after the sweep, in the default layout](/images/2026-12-10-finding-the-stutter/editor-after-second-sweep.jpg "The editor after the second sweep (Release): the hallway with Mara, the Inspector and the Assets panel.")

One open item remains from the first sweep. The woods looked 0.3 ms slower than on 2026-12-02, 9.83 to 10.23 ms by day and 8.94 to 9.27 by night, all of it in the prepass. I built the 2026-12-02 build in a separate checkout and walked it alternating with the current build, twice each, with the same caches and settings. The 12-02 build measured 10.13 and 10.16 ms by day and the current build 10.22 and 10.22, so most of the difference was the machine and about 0.06 ms of prepass is the code. That is too small to bisect over 386 commits. The hair work's shared shader changes are the likely place.

Next, as planned, is the right-side reference photograph for the face solve, and the CUDA step CU4 again.
