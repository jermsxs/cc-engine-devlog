---
title: Switching shaders to the DXC compiler without changing the image
date: 2026-10-29
order: 1
summary: I found why DXC drew different images and ran slower than FXC, fixed both, made DXC the default and cut cold starts from 10.6 s to 3.2 s.
topics: gpu
cover: /images/2026-10-29-dxc-by-default/ceiling-normals-fxc-dxc.jpg
---

A shader compiler turns the HLSL source that I write into the instructions the GPU runs. The engine had used Microsoft's older compiler, FXC. Its replacement, DXC, is the one that supports every newer shader feature, so the engine had to move. DXC already compiled every shader in the engine, but two things stopped me from making it the default. The hallway's scene pass was about 0.2 ms slower on DXC, and its images differed slightly from FXC's. I did not want to switch while I could not explain either.

This post explains how I compared the two compilers, the two causes I found, and the two decisions that followed: which Shader Model to target, and how to stop startup from compiling one shader at a time.

> **In short**
>
> - **Goal:** make DXC the default compiler with the same image as FXC and no loss of speed.
> - **Approach:** compare the two compilers' images per pose, bisect differences by shader file and debug view, and measure each Shader Model separately.
> - **What worked:** unrolling the shadow filter's loops, forcing the multiplication order in a hash, and compiling uncached programs on worker threads at startup.
> - **What did not:** Shader Model 6.6 gave identical images but made the scene pass 6% slower, so I did not adopt it.
> - **Result:** DXC matches FXC to a mean of 0.002 to 0.019 out of 255 and is faster in every scene. A cold start went from 10.6 s to 3.2 s.

![The hallway ceiling's normals, FXC and DXC, before and after the precise hash](/images/2026-10-29-dxc-by-default/ceiling-normals-fxc-dxc.jpg "Ceiling normals in the north corridor. Top: FXC, DXC and the difference times 8 before the fix. Bottom: the same after the fix, with a difference that is black.")

## What "the same image" means after a compiler switch

Two compilers can produce different machine code for the same HLSL and both be correct. Floating-point arithmetic is the reason. A 32-bit float keeps 24 significant bits, so every addition or multiplication rounds its result. That makes the operations non-associative: `(a * b) * c` and `a * (b * c)` can differ in the last digits. A compiler may reorder operations when it judges the result close enough, and different compilers choose differently. Most shaders never show it. A shader that amplifies the last digits, such as a hash, does.

So I do not demand identical pixels. For each camera pose, with temporal anti-aliasing off, I measure the mean difference out of 255, the maximum difference, and the share of pixels that differ by more than 12. A very small mean with scattered pixels is rounding. A difference concentrated on one surface needs a cause, because it may be rounding that a shader amplifies or it may be a bug. To see the pattern I multiply the difference image by 8 or 16.

For the search I added a switch that keeps named shader files on FXC while the rest compile with DXC, so I can bisect by file. The engine's debug views, which draw one quantity at a time (normals, roughness, lighting only, shadow visibility, reflections), narrow it down further.

## The slowdown: a constant array read by an index

The soft-shadow filter walks 12 sample offsets in a loop. The offsets are an array of constants, and each step reads one offset and samples the shadow map.

A constant written into an instruction, an immediate, costs nothing to fetch. A constant array read with an index that the compiler cannot resolve has to live in memory, and every read is a load. When a loop is unrolled, each iteration's index is known at compile time, so every element can become an immediate again. The price is longer code, which can raise register use.

FXC turned the array into immediates. DXC kept a real array and read it with a computed index on every tap, for every light, on every pixel. That was the 0.2 ms. I unrolled the two 12-tap loops on DXC with a macro, so every offset is a constant again. FXC keeps the loop, which it already handled well. The hallway's scene pass went from 2.61–2.64 ms to 2.46 ms on DXC, against 2.52 ms on FXC.

## The image difference: a hash that depended on multiply order

The largest image difference was the hallway's north corridor, with a mean of 0.64 out of 255. I bisected it in three steps.

1. With only the main scene shader on FXC and everything else on DXC, the images matched exactly. The difference was in that shader.
2. The debug views showed it in the ceiling's normals only, not in roughness, lighting, shadows or reflections.
3. Turning off parallax relief did not remove it. Pinning one hash did.

Stains, wear patches and water marks are placed by a small hash that multiplies four numbers. The product reaches about 250,000, and at that size a float can only step by about 0.02. FXC and DXC multiplied the four numbers in a different order, which moved the hash's last digits and with them the pattern. The ceiling's water-stain layer covered slightly different spots, so its normals, and the light catching them, differed.

The fix is the `precise` qualifier on the line that forms the product. It tells both compilers to keep the order I wrote. The sky's moon hash is the same function and got the same fix.

Before the fix the stain layer's bumps landed in different places. After it the mean difference on that pose is 0.0008 out of 255. The fix costs FXC about 0.1 to 0.2 ms in the scene pass, because it can no longer reorder the hash, and about 0.03 ms on DXC. The stain and wear patterns also moved by a few millimetres on FXC, which now follows DXC's order, with a mean difference of 0.04 to 0.10 out of 255 indoors. It is the same pattern in a slightly different place, not a change of look.

A cheaper exact option exists, an integer hash, but it would re-roll every stain, wear and rain pattern in every scene, so I treated it as a separate decision.

## Results of the comparison

Mean GPU time over each scene's poses at 2560×1440, in milliseconds:

| Scene | FXC before | DXC before | FXC after | DXC after |
|---|---|---|---|---|
| Hallway | 3.995 | 4.197 | 4.003 | 3.947 |
| House | 3.721 | 3.716 | 3.799 | 3.656 |
| Woods | 8.791 | 8.867 | 9.020 | 8.589 |
| Woods at night | 9.153 | 9.135 | 9.331 | 8.924 |

DXC is now as fast as the original FXC build or faster in every scene, and the night woods gain 0.23 ms. The mean image difference between FXC and DXC, out of 255, is 0.002 in the hallway, 0.005 in the house, 0.019 in the woods and 0.011 at night. In the woods what remains is a few scattered leaf-edge pixels.

![The woods near the gate: FXC, DXC and the difference multiplied by 8](/images/2026-10-29-dxc-by-default/woods-gate-fxc-dxc.jpg "Woods, gate close, without temporal anti-aliasing: FXC, DXC and the difference times 8, which is almost black apart from a few leaf-edge pixels.")

## Choosing a Shader Model

A shader model is the version of the shader instruction set. Shader Model 6.0 is the first compiled to DXIL, and it adds wave operations, which let the lanes of one hardware wave (the threads that run in lockstep) exchange values without going through memory. Version 6.5 adds mesh shaders and inline ray queries. Version 6.6 adds indexing into the descriptor heap from the shader, the basis of bindless resources, and 64-bit atomics. A higher model is not free to adopt, because the compiler may encode things differently even for shaders that do not use the new features. The only reliable test is to compile at each model and measure.

I had planned to move to 6.6, so I added a flag to select the model and measured the night woods' scene pass, two runs each:

| Shader model | Scene pass (ms) |
|---|---|
| 6.0 | 3.529 and 3.531 |
| 6.2 | 3.519 and 3.524 |
| 6.5 | 3.528 and 3.518 |
| 6.6 | 3.743 and 3.740 |

Models 6.0 to 6.5 are equal. Model 6.6 draws identical images but is 0.21 ms, or 6 percent, slower on every pose, in two separate runs. The compiled code shows why. The only change 6.6 makes is how a shader names its textures and buffers: it requires a newer form, a create-handle-from-binding operation plus an annotation. The arithmetic is the same, if anything slightly leaner. The cost therefore comes from how NVIDIA's driver treats that form, and not from my shaders.

No shader uses a 6.6 feature yet, and 6.5 already includes mesh shaders and DXR 1.1, so 6.5 is the default. A device below 6.5 gets the highest model it supports, and below 6.0 the engine uses FXC. Model 6.6 stays one flag away for programs that will need bindless resources or 64-bit atomics.

## Compiling at startup in parallel

With an empty shader cache, startup was still a queue of compiles on one thread. DXC compiles faster than FXC, but a cold start took 10.6 seconds because every program waited for the one before it. This matters after any shader edit, since changing a shared include invalidates almost every program at once.

Each compile reads its own source and produces its own bytecode, so compiles are independent jobs. A thread pool runs them in parallel: worker threads take jobs from a shared queue, a mutex protects the queue, and a condition variable lets a thread sleep until a job it needs is finished. The speed-up cannot exceed the number of cores, and it cannot beat the slowest single job. It also shortens only the compile stage, not the driver's later translation of DXIL into GPU code.

![A queue of uncached programs feeding worker threads, with the renderer thread taking each finished job by its key](/images/2026-10-29-dxc-by-default/parallel-compile.svg "Startup compiles: the renderer takes a finished job, waits for a running one, or compiles a job that no worker has started.")

The design has four parts:

- **A list of programs.** Every program the renderer compiles is recorded in a list with its file, entry point, target and variant defines.
- **Workers at startup.** At the next start, as soon as the GPU device exists, every listed program that is not in the cache is compiled on worker threads: one per core minus one for the renderer, up to 16. Each worker has its own compiler instance.
- **The renderer keeps working.** While workers compile, the renderer creates its buffers and pipelines in its usual order. When it reaches a program, it looks the job up by the digest of its cache key. A finished job gives its bytecode, a running one is waited for and not compiled twice, and a job that no worker has started is compiled by the renderer itself.
- **Unused jobs are dropped.** Programs on the list that this run never asks for are discarded once the renderer is up.

Measurement exposed one gap. The list was written once, when the renderer finished starting, and the two skinned-mesh vertex shaders compile later, on the first skinned draw, so they never reached it. A program first requested after startup now updates the list itself, and all 69 programs compile on workers. The list depends on the previous run, so [a shader registry replaces it](/posts/2026-10-29-shader-registry-live-reload/).

First frame with an empty shader cache, two runs each, with the driver's own cache warm:

| | One at a time | In parallel | Warm cache |
|---|---|---|---|
| Game | 10.6 s and 10.8 s | 3.2 s and 3.2 s | 1.8 s |
| Editor | 10.3 s and 10.4 s | 3.2 s and 3.2 s | 1.75 s |

Counting from the start of the compiler work, with FXC one at a time, a cold start went from 73 seconds to 3.2. The renderer waited about 1.5 seconds in total for workers, and the rest of startup ran beside them. When the driver's cache is cold too, for example after a driver update, its one-time translation of the new shaders comes on top: the editor's first run in that state took 16.9 seconds compiling one at a time.

Moving from 6.0 to 6.5 and to parallel startup changed frame times only within noise, and the images are identical to the previous DXC build in all five scenes.

## Results

DXC is the default compiler at Shader Model 6.5. It draws the same image as FXC to within a few thousandths of a level, it is faster in every scene, and a cold start takes 3.2 seconds. FXC stays available behind a flag for comparisons. A parallel start still depends on the previous run's list, so a fresh checkout or a new variant compiles one program at a time, and Model 6.6 needs another look with a newer driver.
