---
title: Wave operations in foliage culling, and removing the old compiler
date: 2026-10-30
order: 1
summary: Wave operations cut the woods' foliage visibility pass from 0.36 to 0.10 ms. Then I removed the old FXC compiler, leaving a 3.7 s cold start.
topics: gpu, performance
cover: /images/2026-10-30-wave-ops-and-fxc-removed/into-the-bank-g8.jpg
---

The shaders had moved to Shader Model 6, the version of the shader instruction set that adds wave operations, but no shader used anything it adds. Switching a version is only worth it if some shader gains from the new instructions, so I looked for one use that I could measure.

The best candidate was the foliage compaction, the compute pass that decides which leaf triangles the lit pass draws. This post follows that change, including a bug that made leaves vanish, and then the removal of the old FXC compiler, which left one compile path to maintain.

> **In short**
>
> - **Goal:** find one measured use of Shader Model 6 wave operations, and remove the second shader compiler.
> - **Approach:** profile the compaction pass step by step, then let the lanes of a GPU wave combine their writes before touching memory.
> - **What worked:** a wave-level combine in the marking step cut one atomic per pixel to one per distinct word in a wave. The woods' pass went from 0.363 to 0.098 ms.
> - **What did not:** my first version of the loop produced missing leaves, and the compaction step that I had expected to be the bottleneck was not.
> - **Result:** images unchanged apart from depth ties, about a quarter of a millisecond off the woods' frame, FXC gone, and a cold start of about 3.7 s against 73 s at the start of the shader work.

![The woods at the into-the-bank pose after the change](/images/2026-10-30-wave-ops-and-fxc-removed/into-the-bank-g8.jpg "The woods at the pose that cost most before the change. The visibility pass for this pose went from 1.030 to 0.124 ms, and the image is the same.")

## How a GPU runs threads in waves

A GPU does not run its threads independently. It groups them into fixed-size bundles, called waves in HLSL (warps on NVIDIA), and executes each bundle in lockstep: one instruction stream, with each thread, called a lane, applying that instruction to its own data. A wave has 32 lanes on NVIDIA hardware, and other vendors use 32 or 64.

Two consequences matter here. The first is divergence. If an `if` is true for some lanes and not others, the wave runs both sides one after the other, with the non-matching lanes switched off. The lanes that are on at a given point are the active lanes. The second is that the lanes of a wave can exchange values without going through memory. Shader Model 6 exposes this as wave intrinsics that operate across the active lanes: `WaveActiveSum` and `WaveActiveBitOr` combine a value from every lane, `WavePrefixSum` gives each lane the sum of the lanes before it, `WaveReadLaneFirst` gives every lane the first lane's value, and `WaveActiveCountBits` and `WavePrefixCountBits` count the lanes where a condition is true.

Stream compaction is the standard use. It means copying only the elements that pass a test into a dense output array. In parallel, each thread has one element and needs its output position, which is the number of passing elements before it, a prefix count. The direct method is one atomic add per passing thread on a shared counter, but atomics on one address are serialised by the hardware, so thousands of threads adding to a few addresses queue. With wave intrinsics, `WavePrefixCountBits` gives each lane its position within the wave and `WaveActiveCountBits` gives the wave's total. One lane then does a single atomic add of that total and shares the returned base slot with the others. The number of atomics falls from one per passing thread to one per wave, and the result is the same.

![Eight lanes, four of them visible, and the slots they write to](/images/2026-10-30-wave-ops-and-fxc-removed/wave-compaction.svg "A wave of eight lanes for illustration. One atomic add reserves four slots and each visible lane writes at the base plus its own prefix count.")

## Where the foliage compaction spent its time

The compaction picks the leaf triangles that won a pixel in the depth prepass, so that the lit pass draws only those. It has two compute steps. The marking step runs one thread per pixel and sets, in a bitset, the bit of the triangle that won that pixel. The compaction step counts, for each plant instance, the set bits and copies those triangles' indices into one shared index buffer.

I had expected the compaction step to be the slow one, because it counts bits and allocates output, which is the textbook use of prefix sums. I measured first, turning each step off in turn on the day woods. The marking step took 0.29 ms of the pass's 0.37 ms and the compaction step only 0.06 ms. A wave version of the compaction alone saved nothing measurable.

The marking step was slow because of its memory access. Every foliage pixel did an atomic OR into the bit buffer. Neighbouring pixels mostly hold the same few triangles, so thousands of threads queued on the same few 32-bit words.

## The wave version

In the marking step, the lanes of a wave now group themselves by word. Each round takes the first remaining lane's word, ORs together the bits of every lane that has that word, and one lane writes the result:

```hlsl
bool done = false;
while (!done)
{
    const uint first = WaveReadLaneFirst(word);
    if (word == first)
    {
        const uint bits = WaveActiveBitOr(mask);
        if (WaveIsFirstLane()) gVisibleBits.InterlockedOr(first * 4, bits);
        done = true;
    }
}
```

In each round, the lanes that share the first lane's word are the only active ones inside the `if`. They combine their masks, one atomic is issued, and they leave. The loop runs as many rounds as the wave has distinct words. Since neighbouring pixels mostly hold the same triangles, a wave usually has only a few, and the pass issues one atomic per distinct word instead of one per pixel. In the worst case every lane has its own word, and the cost is as it was.

The compaction step uses the prefix-sum pattern from the previous section, with one atomic per wave instead of one per thread.

### A bug in the first version

My first version of the marking loop left with `break` instead of a flag. The images showed leaves missing from the canopy, with the background showing through the lower half of the picture below. Which lanes are active at a wave intrinsic is decided by the compiler's control flow, and DXC had moved the wave operations on the `break` path to after the loop. Lanes that left in different rounds then ran them together and ORed bits into the wrong words. Ending the loop with a flag fixed it.

![The compaction with the flag loop above and the broken break loop below](/images/2026-10-30-wave-ops-and-fxc-removed/broken-break-vs-fixed.jpg "The far gate pose. Top: the fixed version. Bottom: the version that left the loop with break, where leaves are missing and the background shows through the canopy.")

I had caught this only by looking at benchmark images, so I added a test. It renders the plants at 4 m and 6 m with and without the compaction and fails if the results differ beyond depth ties. Today they differ in 2 to 3 pixels out of 100,000. The broken version was missing 17 to 20 percent of the plant pixels, so the test fails it at once, which I confirmed by putting the broken loop back for one run.

The compaction step had a related risk. Its index loop ran wave operations with whichever lanes were still in the loop, and Shader Model 6 does not guarantee that lanes which left on different passes line up again. It worked on my GPU but might not on another, so every lane now makes the same number of passes and a lane with no work carries empty bits.

### Results

The images match the previous build in all five scenes. In the woods a few hundred pixels out of 3.7 million differ, nearly all by a few levels (at the into-the-bank pose, 133 changed and 5 by more than 12). These are coplanar leaves at exactly the same depth. Which one wins depends on the order in which the compaction writes them, and that order was never fixed.

The visibility pass in the woods went from 0.363 to 0.098 ms, and at night from 0.148 to 0.106 ms. In the woods the frame fell from 8.584 to 8.350 ms, and at night from 8.941 to 8.891 ms. I measured by alternating the old and the new shader in the same build, to separate the change from noise. Shader Model 6 pays for this use. The larger steps it allows, mesh shaders and bindless resources, each need a project of their own.

## Removing FXC

FXC is Microsoft's older shader compiler, for Shader Model 5. I had kept it for comparisons and as a fallback, which meant two of everything: two code paths in the compiler, an FXC half in every shader test, and `#if` branches in the shaders, such as the loop style of the shadow taps and the wave operations in the compaction, which FXC cannot compile.

I removed it with its compile path, its reflection code and its test cases. The shaders now have one form: the shadow taps are always unrolled and the compaction always uses wave operations. There is also no silent fallback. If the compiler library or its signing library is missing, or the GPU cannot run Shader Model 6, the renderer stops and says why. Before, it switched to FXC without saying so.

Removing FXC did not change frame times, because the game had not used it since the switch to DXC. What it changed was maintenance. The shader compile test had compiled all 70 programs twice, and its FXC half took most of its 78 s. It now takes about 9 s, and the whole test suite about 20 s instead of 85 s.

### Why a cold start fell from 73 s to 3.7 s

A cold start is the first run with an empty shader cache, so it measures compile cost directly. The fall came from three earlier steps, each measured when I made it:

- **A faster compiler.** Compiling 67 programs with FXC one after another took 69.7 s. DXC compiled the same programs about nine times faster, with its scene pixel shaders taking 0.4 to 1.0 s each against 3 to 17 s on FXC.
- **Parallel compiles.** The programs are independent, so at startup every program that is not cached compiles on a worker thread, one per core minus one for the renderer, up to 16. This took the first frame from 10.6 s to 3.2 s.
- **A registry that declares all 70 programs up front.** Even a first run gets the parallel time.

| | Original FXC build | Now |
|---|---|---|
| Game, empty cache | 73.1 s | 3.6 s and 3.8 s |
| Editor, empty cache | 78.4 s | 3.5 s and 3.2 s |

Over the whole shader project every scene's mean GPU time is 2 to 5 percent lower than at the start (the woods from 8.791 to 8.333 ms). The images differ from the original by a mean of 0.02 to 0.10 out of 255, from one deliberate change, the stain hash fix in [the DXC post](/posts/2026-10-29-dxc-by-default/).

## Faults found in the shader layer

While checking the whole shader layer, I found three problems and fixed them. None was a crash or a wrong image in normal use.

- **The shader cache could reuse old shaders after a DXC update.** The cache key packed the compiler's and the signer's versions into one number, and the two overlapped, so two different DXC builds could produce the same key. The versions are now hashed together.
- **Exceptions on worker threads.** A failure on a startup compile thread would have ended the program, and one on the reload worker would have surfaced in the middle of an editor frame. Both are now reported as a failed compile or reload, and nothing is swapped.
- **A reloaded effect could take a while to show.** The rain's shelter map and the temporal histories for anti-aliasing, fog, sun shafts and clouds survived a reload, so a new shader's result blended in over about a second. They are cleared on reload now.

## Limits that remain

The compaction's output order is not deterministic, so tied leaf pixels can differ from run to run. A sort or a stable placement would fix it at some cost, and it was like this before the wave change. Mesh shaders with meshlet culling, bindless resources and async compute are the larger Shader Model 6 steps, and each needs its own measured project.
