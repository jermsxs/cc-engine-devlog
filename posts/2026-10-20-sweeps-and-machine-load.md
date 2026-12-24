---
title: Finding bugs in bulk, and benchmarks you can trust
date: 2026-10-20
order: 1
summary: A systematic bug and performance pass over the renderer, and machine-load readings that show when a benchmark result is noise.
topics: performance
cover: /images/2026-10-20-sweeps-and-machine-load/bathroom-after.jpg
---

The material work had added a lot of code in a short time: texture streaming, decals, layered surfaces and a new way to track baked lighting. New code always contains faults that nobody has noticed yet, and they are cheapest to fix before more is built on top. I set features aside and made a pass with one aim, to find what was wrong and what was slow.

The pass also exposed a weakness in how I measured. Two runs of the same code could differ by several percent, so I could not say whether a small change had helped. The second half of this post is about fixing that.

> **In short**
>
> - **Goal:** remove hidden bugs and slow spots without changing the picture, and make benchmark results comparable.
> - **Approach:** check each subsystem against the ways it could fail, prove every finding before fixing it, and record the state of the machine beside every measurement.
> - **What worked:** testing cache keys against everything the baker reads, and moving image loading off the main thread.
> - **What did not:** two plausible fixes were wrong, and only a test showed it.
> - **Result:** a 6.9 second editor freeze is gone, repeated bakes are identical, and the engine now warns when two benchmark runs cannot be compared.

![The house bathroom after the pass](/images/2026-10-20-sweeps-and-machine-load/bathroom-after.jpg "The house bathroom after the pass. It matches the picture from before, which is the goal: fewer faults, same image.")

## Treating a bug hunt as an experiment

I worked through one subsystem at a time: streaming, shaders, baking, the runtime and the editor. For each suspected fault I wrote down a concrete failure, meaning the input that triggers it and the wrong result it gives. A suspicion that could not be turned into a failing case was dropped.

Fixes got the same treatment, because a fix is also a guess until something tests it. Two of them failed.

- **Skipping depth data in the baked light layers.** Each light switch has its own layer of baked light, and storing depth for each one looked redundant. It is not. The bounce light in a layer reads that depth to avoid leaking through walls. The layers now share one copy, which gives the saving without the leak.
- **Decoding editor thumbnails straight from PNG files.** This was quick in an optimised build and far too slow in a debug build, where the editor's start-up check went from passing to taking 99 seconds. Thumbnails now come from the texture cache when it has them.

## Stale caches: the most serious faults

Baked lighting is calculated once, saved, and reused until something changes. The hard part is knowing when something has changed.

> **Background: cache keys.** A cache stores the result of slow work next to a key, which is a fingerprint of everything that went into it. Next time, the program computes the key again. If it matches, the stored result is still good. A key that leaves out one input is worse than no cache at all: the input changes, the key does not, and the program reports an outdated result as correct.

My lighting key left out several inputs. It ignored the binary file that holds a mesh's vertices, the import settings that scale it, and the IDs that link a baked lightmap to its wall. If I duplicated a wall and deleted the original, the copy lost its lighting without a warning.

The key was also computed at the wrong moment, after a bake that takes minutes. A mesh saved halfway through was recorded as baked, although the baker had never read the new version.

The key now covers what the baker reads and nothing else, and it is taken before the bake starts. Leaving things out matters as much as putting them in. The old key included every material property, so changing a surface's roughness marked the lighting as stale even though a bake never uses roughness. Only colour and emission count now, so there are fewer pointless rebakes.

I also made bakes repeatable. When two threads needed the same corner of a lightmap triangle, one sometimes used an approximation instead of waiting, so two bakes of one scene differed slightly. It now waits, and two bakes in a row come out identical, byte for byte. That makes any difference between bakes meaningful.

## Keeping work off the main thread

An editor draws its interface on the main thread. Anything slow on that thread freezes the whole window.

Opening a panel that showed one 4096-pixel texture sheet froze the editor for 6.9 seconds, because the full sheet was compressed for the GPU at that moment. Images for the interface now load on worker threads, and only versions of 512 pixels or less are kept, since the interface never draws them larger.

![The editor's asset grid](/images/2026-10-20-sweeps-and-machine-load/editor-assets-grid.jpg "The Assets panel. Thumbnails now fill in from worker threads while the editor stays responsive.")

Most of the remaining thumbnail time went on shrinking images, which has to be done in linear light.

> **Background: averaging colours correctly.** Colour images are stored in sRGB, an encoding that gives more precision to dark tones. The stored numbers are not proportional to light, so averaging them gives a result that is too dark. The correct way is to convert to linear light, average, and convert back. Each conversion uses a power function, which is slow when it runs three times for every pixel of a 16-megapixel image.

I replaced the power function with lookup tables. The risk with a table is a small error that nobody sees, so I compared it with the original for every possible 32-bit number between 0 and 1, about 1.07 billion of them. There were no differences. Building the smaller versions of a 4096-pixel image went from 1.15 to 0.19 seconds.

## Why the same code gives different timings

A graphics card changes its own speed all the time. It runs faster while it is cool and slows down as it reaches its heat or power limit. Other programs take a share of it as well. A frame time therefore measures the code and the state of the machine together.

I saw this directly. Two benchmarks run back to back on a hot card read up to 7.9% slower than the version before my changes. After the card had cooled, the same code measured between 2.7% faster and unchanged. Without the temperature beside it, the first result looks like a real slowdown.

The engine now samples the machine about once a second:

| Reading | Why it matters |
|---|---|
| GPU clock, temperature and power | Shows whether the card was slowed by heat or by its power limit |
| GPU use, total and by the engine | Shows whether another program was competing |
| CPU use, total and by the engine | The same check for the processor |

These readings are stored with every benchmark result, and the comparison script warns when two runs were made under different conditions.

![The machine load panel in the editor](/images/2026-10-20-sweeps-and-machine-load/machine-panel.jpg "Machine load shown live in the editor: processor use, GPU use, clock speed, temperature and power.")

The readings also showed how much ordinary noise my machine has. Background programs use 3 to 9% of the processor and about 1% of the GPU, so a difference of a few percent between two runs is not evidence of anything.

## Results

- **The picture is unchanged.** No pixel in the two test scenes moved by more than 15 out of 255, and GPU time stayed within the noise.
- **The editor stays responsive.** The 6.9 second freeze is gone, and the first scan of the asset folder fell from 6.95 to 0.13 seconds because it now reads image sizes from file headers instead of decoding every file.
- **Bakes are reliable.** They repeat exactly, and the key marks them stale only when an input they use has changed.
- **Measurements carry their context.** A benchmark records the machine's state, so a slow result can be traced to the code or ruled out.

One limit remains. Part of the probe calculation depends on how many processor threads run it, so bakes made on two different machines can still differ slightly.
