---
title: A renderer-wide bug hunt and the driver's background shader work
date: 2026-12-10
order: 7
summary: Ten stale-state bugs found by reviewing the whole renderer, then a stall the engine could not explain, traced to the graphics driver's background shader work and measured over 500 launches.
tags: renderer, performance
cover: /images/2026-12-10-bug-hunt-and-driver-stall/editor-driver-work-off.jpg
---

By the afternoon of 2026-12-10 the engine had a long list of smoothness fixes behind it: [ray-traced character shadows](/posts/2026-12-09-ray-traced-shadows/), a [shadow denoiser](/posts/2026-12-10-shadow-denoiser/) and two sweeps that removed stalls caused by my own code. One stall remained. It lasted 15 to 35 ms, it came about once in 30 launches of the editor, and the frame that contained it held no new work that I could name. I also wanted to know whether the same kind of bug was hiding in other parts of the renderer, so the day had two parts: a hunt through the whole engine for state that goes stale, and a measurement campaign on the last stall.

The work was on the branch `render/track-rt`. That branch, with all of Track D, the hair engine, Track CU, Track RT and the stutter sweeps, was merged into master later the same day (445 commits). Nothing is pushed.

## The bug hunt

I went through seven areas, one at a time: temporal accumulation, shadows, GPU resource lifetime, frame pacing, state across Play and Stop, post-processing noise, and lights and materials. For every finding I then tried twice to refute it, by reading the code path again and looking for a reason the bug could not happen. Of 14 findings, 10 survived both attempts and 4 were refuted. I fixed all ten.

Most of them are one bug in different clothes: a cache or a copy of some state that outlived the thing it described. I describe the three that taught me the most and list the rest.

> **Background: caches and their keys.** Real-time renderers avoid redoing work whose inputs have not changed. A shadow map of a static scene is drawn once and reused. A texture is loaded once and kept while it is visible. A cache has two parts, the stored result and a key that says what it was made from. The cache is correct only if every input that changes the result is in the key, and the entry is forgotten when the thing it describes is gone. Both halves fail in the same way: the renderer shows a stale result that looks plausible, and nothing logs an error.

### Shadow tiles that kept their contents after being freed

My shadow maps live in one large atlas, divided into tiles. Each tile remembers what was drawn into it, keyed by its place in the atlas and its size, so a tile whose lights and casters did not move is not drawn again.

The fault was in what happened when a tile was freed. The key stayed. If another tile then drew over that region, and a later tile was allocated at the same place with the same size, the renderer saw a matching key and took the tile as already drawn. It was showing another face's depth. Lowering a sun cascade in the options menu and raising it again while standing still showed it. Freeing a tile now forgets its key (`FreeShadowTile`).

### Shadows that ignored material edits

Foliage and fences cast shadows through their cut-out alpha. If I changed a material's alpha mode, its cutoff or its textures in the editor, the cached shadow stayed as it was, because the key held only the mesh and its transform.

Each caster now includes a stamp per material: the material's handle, its load state, and an edit count that `ReplaceLibrary` increments. My first version mixed the three values separately for every material and cost 0.2 ms of recording time in the woods. Folding them into one word before mixing it with the primitive brought the woods recording from 2.25 ms to 2.19 ms by day and from 2.51 ms to 2.49 ms at night, which is the same as before within noise.

`ReplaceLibrary` also rewrote a material's constants and textures but not its flags, so an edit from Opaque to Mask kept the opaque pipeline until a reload. One shared function now sets the flags.

### Readbacks that were read before their copy ran

The renderer copies GPU data to the CPU through readback buffers. Each one is tagged with a fence value, and the CPU reads it only after the GPU has passed that value.

> **Background: fences and mid-frame waits.** A fence is a counter that the GPU increments when it finishes a batch of commands. The CPU records the number it needs and later checks that the fence has reached it. If the engine waits for the GPU in the middle of a frame, for example when a preview target is recreated for a new size, the frame is split into two submissions. Anything tagged with the number of the first submission has to be retagged, because its copy command will now run in the second one.

The model preview's readbacks were not retagged after such a wait. They kept the old value and were read before their copy ran. The recreated target was also freed while the open command list still recorded a copy from it. I fixed both. The target is now kept until the frame completes, and only when a copy is pending, because my first version kept every old target and would have piled them up in preview-only sessions.

### The remaining fixes

- **Streaming.** My own streaming change had deleted the loop that applies the planner's evictions. Textures were never dropped, while the planner counted their bytes as freed. I restored the loop. A new registry test fails without it.
- **Texture quality.** Lowering it did not drop the mips already loaded, because the wanted mip waits 120 frames before following a coarser request and the drop window was 4 frames.
- **Physics.** A scripted kinematic body pushed at the speed of a 60 Hz frame. At 144 Hz that is 2.4 times too weak. Its velocity was also cleared on every frame that ran no physics step, which is most frames above 60 fps. It now uses the frame's real step and keeps the push until a step uses it.
- **Foliage visibility.** The visibility pass keyed its copies of foliage indices by the index buffer's address, which a new buffer can reuse after a mesh hot reload. The pool is now emptied on a reload.
- **Fog history.** The froxel fog history survived a change of `volumetrics.maxDistance`. It now restarts.

### A bug from my last commit, caught by a flaky test

One parallel `ctest` run failed `ScriptingTests` once. The cause was the background script compile I had added in the previous commit. The work item held the script's class while it went on to compile the whole engine API, so an unload in that time found the old assembly still alive.

The engine API now compiles in its own work item. Script compiles belong to a generation that an unload ends, and the unload waits until they let go. The new test creates two scripts and unloads at once, ten times in a row. The previous commit's code failed it in 6 of 6 runs. The fix passed 5 of 5, and 138 of 138 tests in parallel.

## What the last stall was

At this point the editor's own Play checks were clean. Across 60 runs there were no budget misses entering or leaving Play. Two stalls of 19 and 21.8 ms remained, plus two of 9 to 12 ms. I then ran 30 more runs without entering Play and saw the same stall (29.9 ms in one run, 15.7 ms in another). Play was not the cause.

What the stalls had in common was timing. Each came 0.65 to 1.5 seconds after the editor's first frames had used 34 pipelines for the first time. There was nothing new in the frame, no change in video memory and no sign that the GPU was behind. It never came later in a session. Play only appeared to cause it, because Play starts about a second after launch.

To keep that reasoning visible, the frame warning now names its own reading: either `the frame's new work`, or `the driver's deferred work on the pipelines first used just before`, or `the driver or the machine, not the frame`.

### What a driver does with shaders in the background

> **Background: shaders, pipelines and the driver.** A shader is written in HLSL and compiled by my engine to an intermediate form (DXIL). The graphics driver has to turn that into machine code for the specific GPU, and it does so when a pipeline state object is created, which combines the shaders with the blend, depth and raster state. The driver's compile has to be fast, because creating a pipeline can happen while a game loads. The driver is free to do more: I have found no public description of the internals, but what I measured is consistent with a driver that first compiles quickly, watches how the shaders behave in the first frames, and some time later replaces them with versions it has optimized. The swap needs the driver to synchronise with the queue it feeds.

Direct3D 12 exposes a control for this, `ID3D12Device6::SetBackgroundProcessingMode`, with three useful settings.

- **Allowed**, the default: the driver may do its background work whenever it chooses.
- **Allow intrusive measurements** with an action that commits results: the driver may take measurements that disturb the frame, and I can ask it to finish its work now and signal an event when it has no more.
- **Disable background work**: the driver keeps what it compiled first.

My hypothesis was that the stall was the swap at the end of that background work. If a swap blocks the submit call, the frame that contains it should show the main thread blocked inside `ExecuteCommandLists`, which matched what I saw in the hitch lines.

### Three modes, measured

Each run is a fresh launch of the editor's smoothness check, edit only, with Play added where noted. The stall comes once per launch or not at all, so I counted launches.

| Mode | Launches | Stalls (submit 15 to 35 ms) | Smaller misses |
|---|---|---|---|
| Driver's default | 90, plus 60 with Play | 3 and 2 | 2 |
| Commit once at frame 10 | 80 | 2 | 0 |
| Commit every 10 frames until the driver wants no more (frames 30 to 40) | 80, 100, plus 40 with Play | 0, then 2 and 3 | 6 |
| Off | 80, 80, plus 40 with Play | 0 | 0 |

![Stalls per 100 launches in each mode](/images/2026-12-10-bug-hunt-and-driver-stall/launch-stalls.svg "Stalls per 100 launches: default 5 of 150, commit once 2 of 80, commit repeatedly 5 of 220, off 0 of 200.")

Asking the driver to finish its work during loading looked clean in its first 80 launches. The next 140 brought the stall back, five times, so the first 80 were luck. I kept that mode only as something to compare with (`CC_DRIVER_BACKGROUND=commit`). A stall that appears 1 launch in 30 needs a few hundred launches before a clean result means anything. Off was clean: 200 of 200 launches had no slow submit, no hitch and no budget miss, in edit and in Play. The editor's typical frame fell from 1.4 ms to 1.3 ms.

### Why the editor turns it off and the game keeps it

Turning the background work off is not free, because the shaders the driver would have optimized stay as they were first compiled. I measured the cost in the game, in the woods, with six alternating walks of each setting. The driver's mode averaged 10.57 ms per frame and off averaged 10.70 ms. The driver's re-optimized shaders are therefore worth 0.13 ms, or 1.2 % of a woods frame. The present-wait spikes of 9 to 13 ms that appear in about one walk in six came in both modes, so they are not this effect.

The two programs weigh that cost differently.

- **The editor** draws short frames, and a stall one second after launch is exactly what its smoothness check and a person opening it would see. It turns the background work off before the renderer initializes (`SetDriverBackgroundDefault(Off)`).
- **The game** keeps the driver's default and its 1.2 %. None of my walks saw the launch stall, and they start after loading. Turning it off for the game as well is a decision I have not taken.

`CC_DRIVER_BACKGROUND=driver|off|commit` overrides either choice, which is how I ran the comparisons above.

![The editor with the driver's background work off](/images/2026-12-10-bug-hunt-and-driver-stall/editor-driver-work-off.jpg "The editor with the driver's background work off (Release): unchanged picture, no launch stall.")

## Hitch lines that say whether the thread worked

The stall looked like my own code until the hitch line could tell the two apart. A frame can be slow because the main thread did work, or because it was blocked and did none. The two have different fixes, so the log needs to say which.

`EditorFrameProfiler` now reads the main thread's CPU cycles over each frame with `QueryThreadCycleTime`. It learns how many cycles make a millisecond from ordinary frames, and every hitch or budget-miss line then says `the main thread ran ~X ms (N %)`. A figure under half reads as `it waited or was off its core (a lock, a blocking call, the OS or another process), not working`. The driver stalls read 8 to 17 %. The thread sat blocked inside `ExecuteCommandLists`.

The line also reports `outside the named parts X ms` when more than 2 ms, and a quarter of the frame, has no name. Nested parts count once; my first version counted them twice.

The new readings exposed two more stalls that were real work.

- **Automated file captures stalled their frame by about 230 ms.** The 2560 by 1392 PNG was encoded on the render thread inside the submit step: `render.submit 232.5`, with the main thread running about 213 ms of it (89 %). A capture request can now ask for its PNG on a worker (`writeInBackground`) and is reported once the file exists. I made it opt-in. The first version did it for every capture and broke nine render tests that read a synchronous capture immediately. MCP screenshots already encode on the pipe's thread.
- **A 235 ms wait in `render.setup.readback`**, where the thread ran 1 % of the time, seen once in 100 launches. The step's five calls are now timed separately (GPU timestamps, the video-memory query, texture stats, exposure and the flashlight bounce), and a step over 10 ms logs `Slow readback step: ...` with its call. It has not come back in the 120 launches since.

One tooling fault cost me time. `Scripts/Capture-Demo.ps1` always ran a Debug build from 2026-12-02, and its 167 ms capture frame looked like a regression of the day's code. Both capture scripts now take `-Configuration` and warn when the binary is older than the newest engine source.

## Checking the day

- All 138 tests pass. New tests cover route loads, a real registry on the GPU with an 89 MB texture (eviction over budget, lowered quality dropping held mips), the script unload, and `TestHitchThreadReading`.
- The shadow-tile and material fixes have no test. They live inside the shadow pass, and a headless harness that frees and reallocates a tile would cover them.
- Woods walks: day mean 10.17 ms and worst 11.51 ms, night mean 9.17 ms and worst 11.15 ms, no spikes. The hallway walk's worst frame was 10.70 ms.
- Editor Play checks on the final build: 20 of 20 passed. One had the launch stall (19.5 ms at 4.21 s), before the driver setting was turned off. After it, 120 launches (80 edit, 40 Play) had no hitches, budget misses or slow submits.

![The editor after the bug hunt](/images/2026-12-10-bug-hunt-and-driver-stall/editor-after-bug-hunt.jpg "The editor after the bug hunt (Release): lamp shadows, the sconce's bloom and the character as before.")

## Merged, and a plan for a face that looks real

Later that day I merged `render/track-rt` into master (085c15dc, 445 commits, local only), discarding the unfinished experiment that tried to finish the driver's work late.

I then stopped to plan, without changing code. The hair looks real to me and the face does not, although every measure I had passes. I wanted a method of my own that does not depend on scanned faces, with the eyes, teeth, tongue and body done properly as well, and the code split into files that later characters can reuse.

The research gave three findings.

- The likeliest cause is the skin. Its colour and pores are generated from noise, and none of it comes from her reference photographs. This is an inference, and the first step of the plan tests it.
- Training a model on faces is out. I found no face photo set that allows commercial use.
- Eyes, teeth, mouth and body are well measured in published work, so I can build those parts from real sizes. I rechecked the sources, and numbers I could not confirm never gate a build.

The plan is in `Docs/TrackD-Measured-Plan.md`, steps DM0 to DM13. I wrote four designs against the code, attacked each one, and checked the contested claims in the code. Two changes came out of it. The code is reorganised in slices, each just before the step that needs it. Every visible step ends with my verdict on pictures, because numbers alone had passed a doll before.

While planning I measured that a full build of Mara takes 302 s (hair 139 s, head skin 101 s) and that she has 150,130 triangles, 130 over her cap, at 184 cm tall.

My decisions: the photographs and the maps made from them stay on my PC, I take two new photographs (a colour-true front and a skin close-up), the pupils are live, Mara stays 184 cm, and her teeth are slightly uneven. The two new photographs agree with the older ones on the shape of the face (within 0.9 mm) and its broad colour (within 4 %), and the close-up is 2.6 times finer. The skin's marks do not agree between any of the pictures, although a control showed that the test would find them. The plan therefore takes freckles from one master photograph instead of fusing several.

## Open issues

- The game keeps the driver's background work, and with it the chance of the launch stall in its first seconds. Turning it off costs 1.2 % of a woods frame. I have not decided.
- The present-wait spikes of 9 to 13 ms in about one woods walk in six come in both modes. They are variance in the GPU frame showing through an uncapped queue.
- Next is the first step of the face plan, DM0, and the question of whether larger original photo files exist.
