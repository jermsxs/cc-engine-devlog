---
title: Editing shaders live: a program registry and hot reload
date: 2026-10-29
order: 2
summary: Every shader program is declared once, and the editor recompiles and swaps in only the programs an edit touches, in 95 ms and without a restart.
topics: gpu, editor
cover: /images/2026-10-29-shader-registry-live-reload/live-tinted.jpg
---

Shader work is slow when each experiment needs a restart. Two things made it slower in my engine. Which shaders existed, and in which variants, was written down in 25 loader functions and in `#define` strings scattered across the renderer, so nobody could list them. And every edit to an HLSL file meant closing and reopening the editor.

I fixed the first problem with a registry that declares every shader program once, and the second with live reload, which recompiles only the programs that an edit affects and swaps them into the running editor.

> **In short**
>
> - **Goal:** declare shaders in one place, and see a shader edit on screen without restarting the editor.
> - **Approach:** a table with one row per program, an include expander that records each program's file dependencies, and a background reload that builds new pipelines and swaps them in between frames.
> - **What worked:** a reload is all or nothing, so a mistake in a shader leaves the old image on screen and shows the error with file, line and column.
> - **What did not:** nothing failed in this work. Reload does not yet rebuild root signatures, so an edit that changes a shader's bindings is refused with a message.
> - **Result:** a one-line edit to the post-processing shader appears in 95 ms. An edit to a header that 21 programs include takes 1.4 s in the background. A cold start with no program list is 3.1 to 3.5 s.

![The hallway tinted red after a live edit of the post shader](/images/2026-10-29-shader-registry-live-reload/live-tinted.jpg "The editor after saving a one-line change to the post shader. The frame is tinted and the status bar reports 2 programs and 1 pipeline reloaded in 95 ms.")

## Shader permutations and how I declared them

One HLSL file often has to produce several shaders. Foliage needs a pixel shader that discards pixels below an alpha threshold, and opaque walls do not. A debug view needs extra output. The usual tool is the preprocessor: the file contains `#if ALPHA_TEST` blocks, and the build compiles the file once for each combination of switches it needs. Each combination is a permutation with its own bytecode.

The alternative is one large shader that tests a flag at run time. That costs registers and branches on every pixel even when the feature is off. Permutations remove the unused code, so each one is smaller and faster, but every new switch can double the number of combinations, and compile time and cache size grow with it. Compiling every possible combination is wasteful, so the engine has to know which ones are used.

Before the registry, my engine made permutations at each call site by putting `#define` lines in front of the source string. The scene pixel shader existed in seven variants, each written out by hand where it was compiled. Now there is one row for each program, 70 in all. A program is one entry point of one file, compiled for one stage with a set of defines and bound with one root signature:

```cpp
{ SP::ScenePSFoliage, "ScenePSFoliage", "Scene.hlsl", "PSMain", SS::Pixel,
  "ALPHA_TEST FOLIAGE MASK_IN_PREPASS", RS::Scene },
```

The renderer asks for a program by name. The registry turns the defines into `#define NAME 1` lines in front of the source, compiles through the same cached path as before, and records what the compile cost. The 25 loader functions are gone, and adding a variant is one enum value and one row. A compile-time check keeps the enum and the table in the same order, so a missing or misplaced row is a build error. The shader compile test walks the table, so it no longer keeps its own list.

## Includes, dependencies and error locations

HLSL files pull in shared code with `#include`. Before the compiler sees the source, the includes are expanded into one long string, and an error against that string reports a line in the expanded text. "Line 2,000" does not say which file is wrong.

The `#line` directive fixes this. `#line 120 "Shadows.hlsli"` tells the compiler to report the next line as line 120 of that file. My expander follows each `#include` itself, writes `#line 1 "name"` at the start of every file and a matching `#line` after each include returns. An include inside a `//` comment stays text, includes can nest eight deep, and a missing include stops the compile with the includer's name and line. An error now reads like `Shadows.hlsli(120)`.

The expander also records every file it reads, so each program carries its own dependency list: its file plus each include at any depth. Live reload depends on that list.

The same registry removed the need for the program list that startup used to read (described in [the DXC post](/posts/2026-10-29-dxc-by-default/)). As soon as the GPU device exists, the registry starts every uncached program on worker threads, with no list file and no previous run required. A cold first frame with the shader cache emptied takes 3.3 and 3.5 s in the game and 3.1 and 3.2 s in the editor, against 10.6 and 10.3 s one program at a time. A warm start takes 1.9 and 1.8 s.

## Making compile cost visible

The registry keeps what each program's last compile cost, and that is shown in three places: a line in the log at startup, a Shaders section in the Renderer panel, and a tool that lists every program with its file, defines, root signature, target, source (cache, startup worker or compiled), time and size. The log line looks like this:

```
Shader programs: 67 used of 70 declared, 0 from the cache, 67 compiled
(65 on startup workers, 11227 ms of compiling; slowest ScenePSDebugViews 1404 ms),
1246 KB of bytecode.
```

The 11.2 seconds is the sum of compile times across workers. The wall-clock time to the first frame is much shorter because the compiles overlap.

![The Renderer panel's Shaders section: DXC with Shader Model 6.5, 69 of 70 programs, all from the cache](/images/2026-10-29-shader-registry-live-reload/renderer-shaders.jpg "A crop of the Renderer panel with a warm cache. The compiler is DXC at Shader Model 6.5, 69 of 70 programs are in use, 1271 KB, and all 69 came from the cache.")

The registry changes only where shaders are declared and how errors are reported, so the images are identical to the previous build in all five test scenes, with a mean difference of 0.000, and frame times are within noise.

## How live reload works

Live reload has three problems: noticing that a file changed, building new shaders from it, and putting them into a running renderer without breaking the frame being drawn.

**Noticing a change.** A save is rarely one instant: a tool may truncate a file and then write it, and a compile that starts between the two steps would read half a file. The editor therefore polls the shader folder, headers included, twice a second, and hands a file over only after it has held still for one poll and its content has changed.

**Deciding what to rebuild.** The registry looks up which programs read the changed file, directly or through an include, and recompiles only those. A save to the post-processing shader reloads two programs. A save to the shadow header, which every scene shader includes, reloads 21.

Every pipeline in the renderer is now created through one of two helpers, one for graphics and one for compute. Each remembers the pipeline's description and the registry programs its shaders came from. A pipeline can then be made again from new bytecode with everything else unchanged.

**Swapping safely.** In D3D12 a draw call does not use a shader directly. It uses a pipeline state object, which bundles the shaders with the root signature, the vertex layout and the blend, depth and raster state. It is immutable, and creating one is where the driver translates bytecode into GPU code, so it is expensive. To change a shader I must create a new pipeline.

The CPU and the GPU also work at different times. The GPU may still be executing commands from one or two frames that the CPU has finished recording, and those commands may refer to the old pipeline. Releasing it too early makes the GPU read freed memory. One answer is to retire the old object and free it after a fence shows the GPU has moved past it. The other is to wait for the GPU to finish its queued work before swapping. I used the wait: it is a small stall, it is simple, and it is correct. It happens once per finished reload and only in the editor.

The reload runs in the background:

1. A worker thread recompiles the affected programs in parallel, through the cache, and creates the new pipelines. D3D12 devices are free-threaded, so this is allowed, and the editor keeps drawing meanwhile.
2. Before the next frame's commands are recorded, the frame thread checks whether the reload has finished. If so, it waits for the GPU once and swaps the pipelines in.
3. Skinned-mesh variants, which are derived from a pipeline's description, are rebuilt the next time a skinned mesh is drawn, and the cached shadow tiles are redrawn.

Files saved while a reload runs start the next reload when the first finishes.

![A worker thread finds the affected programs, recompiles them and creates pipelines; the frame thread waits for the GPU once and swaps them in](/images/2026-10-29-shader-registry-live-reload/reload-flow.svg "The reload path: the slow work happens on a worker thread, and the frame thread only waits once and swaps pointers.")

## When a shader fails

A reload either swaps everything or nothing. If a compile fails, or the GPU refuses a pipeline, every old pipeline stays in use. The status bar shows the first error with its file, line and column, which the `#line` work makes possible, and the full messages go to the console. When I fix the file and save again, the reload goes through.

I tested this live by tinting the last line of the post shader red. The frame turned red without a restart. I then broke the same line on purpose: the tinted shaders stayed in use and the status bar named the file, line and column of the error. Restoring the file brought the original image back in 9 ms, because that shader was still in the cache.

![The same view after a broken edit, with the old shaders still drawing](/images/2026-10-29-shader-registry-live-reload/live-error.jpg "A broken edit. The tinted frame stays, and the status bar says the old shaders stay, with the file, line and column of the error.")

The editor's tools can also trigger a reload, which recompiles, waits and returns the programs, pipelines, times or errors, in the live editor or headless. An automated client can therefore edit a shader file and check the result. The game does not watch shader files and loads from the cache as before.

## Results

Reload times in the live editor on the RTX 4070:

| Edit | Programs | Pipelines | Time |
|---|---|---|---|
| post-processing shader, new code | 2 | 1 | 95 ms |
| shadow header read by every scene shader, a comment added | 21 | 28 | 1.4 s, in the background |
| a file restored to content already in the cache | 2 to 21 | 1 to 28 | 9 to 40 ms |
| every compiled program, all cached (test) | 67 | 72 | 39 ms |

A GPU test works on a copy of the shader folder. It checks that an include reloads exactly the programs that read it, that an edited post shader turns the next frame magenta, that a broken include keeps the magenta frame and names the file and line, and that restoring the files restores the original frame.

The images match the previous build in all five scenes and the frame times are within noise, because the only per-frame addition is one check of whether a reload has finished.

Limits remain. Reload does not rebuild root signatures, so an edit that changes a shader's bindings is refused with a message. The file names in the watcher's messages are lower case, which is only cosmetic.
