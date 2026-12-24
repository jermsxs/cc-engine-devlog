---
title: Stale-state bugs, and a launch stall from the graphics driver
date: 2026-12-10
order: 7
summary: Ten stale-cache bugs found across the renderer, and a 15 to 35 ms launch stall traced to the driver's background shader work by counting 500 launches.
topics: performance, gpu
cover: /images/2026-12-10-bug-hunt-and-driver-stall/editor-driver-work-off.jpg
---

After a round of smoothness fixes, one stall remained in the editor. It lasted 15 to 35 ms, came about once in 30 launches, and the frame that held it contained no new work I could name. Because stalls that I could not explain were still turning up, I also went through the whole renderer looking for the same family of fault, state that outlives what it describes.

This post covers both. The bug hunt shows what stale state looks like in a renderer. The stall is a case study in measuring a rare event, where a clean result means little until the sample is large.

> **In short**
>
> - **Goal:** remove the last launch stall and find bugs of the same kind elsewhere in the renderer.
> - **Approach:** examine seven areas for stale state, then count stalls over hundreds of launches under each setting of the driver's background shader work.
> - **What worked:** switching the driver's background work off in the editor, and making slow frames report whether the main thread was working or blocked.
> - **What did not:** asking the driver to finish its background work early. It looked clean in 80 launches and stalled in the next 140.
> - **Result:** ten bugs fixed, and the editor ran 200 of 200 launches with no stall; the game keeps the driver default, which costs it 1.2% of a frame less.

## The bug hunt

I went through seven areas one at a time: temporal accumulation, shadows, GPU resource lifetime, frame pacing, state across Play and Stop, post-processing noise, and lights and materials. For every finding I tried twice to refute it by reading the code path again and looking for a reason it could not happen. Of 14 findings, 10 survived and 4 were refuted. Most of the ten are one fault in different forms.

> **Background: caches and their keys.** Renderers avoid redoing work whose inputs have not changed. A shadow map of a static scene is drawn once and reused. A cache has a stored result and a key that says what it was made from. It is correct only if every input that changes the result is in the key, and the entry is forgotten when the thing it describes is gone. When either half fails, the renderer shows a stale result that looks plausible and logs nothing.

**Shadow tiles that kept their contents after being freed.** My shadow maps live in one atlas divided into tiles. Each tile remembers what was drawn into it, keyed by its place and size, so an unchanged tile is not redrawn. When a tile was freed its key stayed. If another tile then drew over that region and a later tile was allocated at the same place and size, the renderer saw a matching key and treated it as already drawn, so it showed another face's depth. Lowering a sun cascade in the options menu and raising it again while standing still reproduced it. Freeing a tile now forgets its key.

**Shadows that ignored material edits.** Foliage and fences cast shadows through their cut-out alpha. Changing a material's alpha mode, cutoff or textures in the editor left the cached shadow as it was, because the key held only the mesh and its transform. Each caster now includes a stamp per material: its handle, load state and an edit count. My first version mixed those three values separately per material and cost 0.2 ms of recording time in the woods. Folding them into one word first brought the woods back to 2.19 ms by day and 2.49 ms at night, the same as before within noise.

**Readbacks read before their copy ran.** Each GPU-to-CPU readback buffer is tagged with a fence value, and the CPU reads it only after the GPU has passed that value.

> **Background: fences and mid-frame waits.** A fence is a counter the GPU increments as it finishes batches of commands. The CPU records the number it needs and checks later. If the engine waits for the GPU in the middle of a frame, for example to recreate a preview target at a new size, the frame is split into two submissions. Anything tagged with the first submission's number must be retagged, because its copy now runs in the second.

The model preview's readbacks were not retagged after such a wait, so they were read before their copy ran. The recreated target was also freed while the open command list still recorded a copy from it. Both are fixed. The old target is kept until the frame completes, and only when a copy is pending.

Smaller fixes of the same kind include texture streaming that never applied the planner's evictions, a texture quality change that did not drop already loaded mips, a scripted physics body that pushed at 60 Hz strength even at 144 Hz, and fog history that survived a change of fog distance.

## Locating the last stall

Entering and leaving Play was clean across 60 runs, yet stalls of 19 and 21.8 ms remained. Thirty more runs without entering Play showed the same stall, 29.9 ms in one and 15.7 ms in another. Play only appeared to cause it, because Play starts about a second after launch.

What every stall had in common was timing. Each came 0.65 to 1.5 seconds after the editor's first frames had used 34 pipelines for the first time. Nothing new was in the frame, video memory had not changed, and the GPU was not behind.

### What a driver does with shaders in the background

> **Background: shaders, pipelines and the driver.** A shader is compiled by my engine to an intermediate form, DXIL. The graphics driver turns that into machine code for the specific GPU when a pipeline state object is created, which combines shaders with blend, depth and raster state. The driver's first compile has to be fast, because pipelines can be created while a game loads. I found no public description of the internals, but what I measured is consistent with a driver that compiles quickly first, watches the shaders in the first frames, and some time later swaps in optimised versions. The swap needs the driver to synchronise with the queue it feeds.

Direct3D 12 exposes a control, `SetBackgroundProcessingMode`. The driver may work whenever it likes (the default); it may be asked to finish its work now and signal when done; or background work may be disabled, so the driver keeps what it compiled first. My hypothesis was that the stall was the swap blocking the submit call. The hitch lines agreed: the main thread was blocked inside `ExecuteCommandLists`.

### Counting launches

Each run is a fresh launch of the editor's smoothness check. The stall comes once per launch or not at all, so I counted launches.

| Mode | Launches | Stalls (submit 15 to 35 ms) |
|---|---|---|
| Driver default | 90, plus 60 with Play | 3 and 2 |
| Finish early, once at frame 10 | 80 | 2 |
| Finish early, every 10 frames until the driver is done | 80, then 100, plus 40 with Play | 0, then 2 and 3 |
| Off | 80, 80, plus 40 with Play | 0 |

![Stalls per 100 launches in each mode](/images/2026-12-10-bug-hunt-and-driver-stall/launch-stalls.svg "Stalls per 100 launches: default 5 of 150, finish once 2 of 80, finish repeatedly 5 of 220, off 0 of 200.")

Asking the driver to finish early looked clean in its first 80 launches, and the next 140 brought the stall back five times. A stall that appears one launch in 30 needs a few hundred launches before a clean result means anything. Off was clean: 200 of 200 launches had no slow submit, no hitch and no budget miss, in edit and in Play. The editor's typical frame fell from 1.4 to 1.3 ms.

### Why the editor turns it off and the game does not

Switching the work off has a price, because the shaders the driver would have optimised stay as first compiled. I measured it in the woods with six alternating walks per setting. The default averaged 10.57 ms per frame and off averaged 10.70 ms, so the driver's optimised shaders are worth 0.13 ms, or 1.2% of a woods frame. Spikes of 9 to 13 ms that appear in about one walk in six occurred in both modes, so they are a different effect.

The two programs weigh that cost differently. The editor draws short frames and a stall one second after launch is exactly what a person opening it sees, so it turns the background work off before the renderer starts. The game keeps the default and its 1.2%. None of my walks saw the launch stall, since they begin after loading. Whether to switch it off in the game too is undecided.

![The editor with the driver's background work off](/images/2026-12-10-bug-hunt-and-driver-stall/editor-driver-work-off.jpg "The editor with the driver's background work off: the picture is unchanged and the launch stall is gone.")

## Slow frames that say whether the thread worked

The stall looked like my own code until the log could separate two cases. A frame can be slow because the main thread did work, or because it was blocked and did none. The fixes differ. The editor now reads the main thread's CPU cycles over each frame, learns from ordinary frames how many cycles make a millisecond, and every slow-frame line reports how much of the frame the thread actually ran. Under half reads as waiting, in a lock, a blocking call or the operating system. The driver stalls read 8 to 17%.

This exposed two more stalls that were real work. Automated screenshots encoded a 2560 by 1392 PNG on the render thread and stalled their frame by about 230 ms. A capture can now ask for the encoding on a worker, and I made that opt-in because doing it for every capture broke nine render tests that read a capture immediately. A 235 ms wait in the readback step, with the thread running 1% of the time, was seen once in 100 launches. Its five calls are now timed separately and a step over 10 ms logs its call. It has not returned in the 120 launches since.

## Results

- **Bugs:** ten stale-state faults are fixed, including shadow tiles, material stamps and readback tags. The shadow-tile and material fixes have no automated test, since they live inside the shadow pass.
- **Editor:** 200 of 200 launches with the driver's background work off had no slow submit, hitch or budget miss.
- **Game:** woods walks averaged 10.17 ms by day (worst 11.51 ms) and 9.17 ms by night (worst 11.15 ms) with no spikes.
- **Open:** the game still carries the launch stall chance in its first seconds, and the present-wait spikes of 9 to 13 ms in about one woods walk in six remain. They are variance in the GPU frame showing through an uncapped queue.

![The editor after the bug hunt](/images/2026-12-10-bug-hunt-and-driver-stall/editor-after-bug-hunt.jpg "The editor after the fixes: lamp shadows, the sconce's bloom and the character as before.")
