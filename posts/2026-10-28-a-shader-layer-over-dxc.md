---
title: Moving the engine's shaders from FXC to DXC: plan and baseline
date: 2026-10-28
order: 3
summary: Measuring the old FXC shader compiler first, then putting DXC behind the same compile call, which cut a cold start from 73 s to 17 s.
topics: gpu
cover: /images/2026-10-28-a-shader-layer-over-dxc/hallway-fxc-dxc-diff.jpg
---

My next speed-ups needed features that the engine's shader compiler cannot produce. Every shader was compiled by FXC, Microsoft's old compiler, for Shader Model 5. Wave operations, mesh shaders, bindless resources and inline ray tracing all need Shader Model 6, and Shader Model 6 needs a different compiler. I decided to build a shader layer of my own on top of Microsoft's newer compiler, DXC, and to move audio aside while I do so. A clean shader layer is also the base for using the NVIDIA card fully, eventually including CUDA.

This post covers the plan, the baseline I measured before changing anything, and the first change: DXC behind the existing compile call.

> **In short**
>
> - **Goal:** let the engine compile shaders for Shader Model 6 without breaking anything.
> - **Approach:** record compile times, GPU times and images with FXC, then add DXC behind the one function every shader already goes through.
> - **What worked:** all 54 test shaders compiled on DXC unchanged, and a cold start fell from 73.1 s to 17.0 s.
> - **What did not:** the images are close but not bit-identical, and the hallway's scene pass is about 0.2 ms slower.
> - **Result:** DXC compiles about nine times faster on a cold cache, with GPU times within noise in four of five scenes.

![HLSL source going through FXC or DXC to bytecode, then through the driver to GPU code](/images/2026-10-28-a-shader-layer-over-dxc/compile-path.svg "Two compile paths. The compiler produces bytecode in both cases, and the driver produces the final GPU code.")

## What a shader compiler does

A shader is written in HLSL, a C-like language. A GPU cannot run that text, so it goes through two translations. A compiler turns the text into bytecode, an intermediate form independent of any particular GPU. The graphics driver later turns the bytecode into machine instructions for the GPU in the machine, when a pipeline state that uses the shader is created.

Microsoft has shipped two HLSL compilers. **FXC** emits DXBC, the bytecode of DirectX 10 and 11, and stops at Shader Model 5. **DXC** is built on the LLVM project and emits DXIL, a bytecode based on LLVM's intermediate representation, for Shader Model 6 and later. D3D12 accepts only signed DXIL: a separate library, `dxil.dll`, validates the bytecode and signs it.

A shader model is a versioned set of capabilities: which instructions, data types and resource rules a shader may use. The compile target names it with the stage, so `ps_5_0` is a pixel shader for Shader Model 5.0 and `ps_6_5` one for 6.5. My device reports 6.7.

## What the engine had

I surveyed the shader code first.

- A single function, `CompileShaderOrThrow(source, entry, target)`, wrapped FXC. A disk cache keys on the expanded source, entry point, target, flags and compiler version.
- There were 52 shader files and 64 compile calls in 16 renderer files: 26 compute, 24 pixel and 14 vertex shaders, all at Shader Model 5.0, all run one after another at startup.
- Variants were made by putting `#define` lines before the source at each call site, written out by hand.
- There were 27 root signatures, built in C++. A root signature tells the GPU how a shader's registers map to the resources the CPU binds, and nothing checked that a shader's registers matched one.
- A header mirrored 17 HLSL structs by hand, with about 39 more comments marking constants that exist in both HLSL and C++.
- A shader edit needed a restart, and the scene pixel shader variants took 3 to 17 seconds each on a cold cache.

The device already reports Shader Model 6.7 through the Windows 11 runtime, and DXC is installed with the Windows SDK.

## A layer of my own, not a compiler of my own

Unreal, Unity and Godot all use the vendor's compiler for each platform and put their effort into the layer above it: permutations, caching, reflection and cross-compiling. A compiler of mine would still have to emit DXIL that Microsoft's validator signs, and the NVIDIA driver re-optimises that bytecode anyway. It would cost years and return no speed.

So Microsoft's DXC compiles HLSL, and everything above it is mine: one place that declares every shader and its variants, one source of truth for structures shared by C++ and HLSL, checks of each shader's bindings against the root signatures, and fast iteration through parallel compiles and live reload. Each step is measured, and images stay identical unless a step says otherwise.

## Measuring before changing anything

A compiler switch changes the machine code of every shader at once: how long compiling takes, how fast shaders run, and sometimes what they draw, since floating-point results can differ in the last digits when operations are ordered differently. If I switch first, I have nothing to compare with. So the baseline is recorded with the old compiler, with the same scenes, poses and settings as later.

I added a flag that writes one row per shader compile at exit: file, defines, entry point, target, cache digest, whether the cache answered, time and bytecode size. The compile call itself did not change, so cache keys and images stayed the same. I also wrote an inventory of all 69 programs from 24 files, with their variants and root signatures.

On Release builds on an RTX 4070:

| Run | Compiles | Compiling or loading | First frame |
|---|---|---|---|
| Game, cold cache | 67 misses | 69.7 s | 73.1 s |
| Game, warm cache | 67 hits | 33 ms | 2.9 s |
| Editor, cold cache | 69 misses | 67.3 s | 78.4 s |
| Editor, warm cache | 69 hits | 34 ms | 1.7 s |

On a cold cache the compiles are serial and run on the render thread. In the editor, seven pixel-shader variants of the scene shader took 49.8 of the 67.3 seconds, and the debug-view variant alone 16.7 seconds. With a warm cache shaders cost nothing worth noting. The slow case is the first run after a shader change, which parallel compiles and live reload address.

I also recorded GPU time at 1440p, averaged over each scene's camera poses, with default settings and with TAA off. Image comparisons use TAA off, because a frame that blends history cannot be compared pixel by pixel.

| Scene | Default (ms) | TAA off (ms) |
|---|---|---|
| Hallway | 3.995 | 3.649 |
| House | 3.721 | 3.779 |
| Kitchen | 3.339 | 3.069 |
| Woods | 8.791 | 8.523 |
| Woods at night | 9.153 | 8.855 |

The house varies by 0.1 to 0.2 ms between runs, more than TAA's cost of about 0.2 ms, so I treat differences below that as noise.

## DXC behind the existing call

The goal was small: let the engine compile any shader with DXC with nothing else changed, so I could see what DXC does to the images and timings before committing.

- **One call, two back ends.** Every shader still goes through the same function. A flag selects FXC, which stays the default for now, or DXC.
- **Loading DXC at run time.** The build copies `dxcompiler.dll` and `dxil.dll` from the Windows SDK next to the executables, and the engine loads them dynamically. If one is missing the log names it and the engine falls back to FXC.
- **Language rules.** DXC compiles as HLSL 2018, the version closest to FXC's, so the same code means the same thing.
- **Target.** The 64 call sites keep their `_5_0` strings and the DXC back end raises them, so `ps_5_0` becomes `ps_6_0`, the smallest step from what FXC compiled.
- **The cache.** The key holds the compiler's version, so the results of the two compilers sit side by side and switching costs nothing.

A test now compiles every case with both compilers and checks the results against the C++ copies of the constant buffers. Shader reflection lets a program ask a compiled shader what it uses: which constant buffers, how each is laid out, which resources it binds. The test compares 10 constant buffers and 2 structured buffers field by field with the C++ tables that mirror them, so a struct changed on one side only fails the test. FXC's DXBC is read through the D3D11 reflection interface. DXIL cannot be read that way, so the DXC side reflects through `IDxcUtils::CreateReflection`, which returns the D3D12 interface.

## Results

All 54 test cases compile on DXC without edits, and every buffer layout matches. The only message was a warning about a loop variable that hides another one in one shader, so the work I had planned to make shaders compile is unnecessary.

DXC compiles about nine times faster on a cold cache:

| | FXC | DXC |
|---|---|---|
| Game, time compiling | 69.7 s | 8.0 s |
| Game, first frame | 73.1 s | 17.0 s |
| Editor, first frame | 78.4 s | 15.7 s |

Scene pixel shaders take 0.4 to 1.0 seconds each on DXC against 3 to 17 seconds on FXC. Most of the remaining cold start is the driver translating the new DXIL once. Warm starts are unchanged.

The images are close but not bit-identical. FXC compared with its own baseline is identical in the hallway, and in the woods differs by at most 7 levels with every mean at 0.00, from moving rain and wind. DXC differs from FXC by a mean of 0.01 to 0.13 out of 255 per pose, with at most 0.2 percent of pixels changing by more than 12. The largest case is the hallway's north corridor, with a mean of 0.64, concentrated on the near ceiling and around the nearest lamp.

![Hallway north corridor: FXC, DXC and the difference multiplied by 16](/images/2026-10-28-a-shader-layer-over-dxc/hallway-fxc-dxc-diff.jpg "FXC, DXC and the difference multiplied by 16. The two frames look the same. The difference concentrates on the near ceiling and around the nearest lamp.")

![Night woods: FXC, DXC and the difference multiplied by 16](/images/2026-10-28-a-shader-layer-over-dxc/woods-night-fxc-dxc-diff.jpg "FXC, DXC and the difference multiplied by 16. In the difference panel the brightest pixels lie along the trunk edges.")

A difference concentrated on one surface points to a lighting term rounded differently, not to a wrong result. I had not found the cause yet.

GPU time, default settings, mean over each scene's poses:

| Scene | FXC (ms) | DXC (ms) |
|---|---|---|
| Hallway | 3.995 | 4.197 |
| House | 3.721 | 3.716 |
| Kitchen | 3.339 | 3.341 |
| Woods | 8.791 | 8.867 |
| Woods at night | 9.153 | 9.135 |

Every scene except the hallway is within run-to-run noise. The hallway's scene pass is about 0.2 ms, or 5 to 6 percent, slower on DXC, consistently across its poses, and I had not looked at the DXIL to see why.

FXC stays the default for now, so no player-facing build has changed. Because DXC's images cannot be assumed bit-identical to FXC's, each difference has to be explained rather than simply required to be zero.
