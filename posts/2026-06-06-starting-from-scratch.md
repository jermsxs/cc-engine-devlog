---
title: Why I am building a horror engine from scratch
date: 2026-06-06
order: 1
summary: Why I am writing a horror game engine in C++20 and DirectX 12 with no third-party libraries, and what the first working version could do.
topics: project
cover: /images/2026-06-06-starting-from-scratch/june-hallway.jpg
---

I want to make a first-person survival-horror game that looks like Resident Evil 7 and Village: dim residential rooms, pools of warm lamp light, deep shadow, grime on the walls, film grain and dust hanging in light beams. That look comes from a handful of well-controlled techniques, not from huge polygon counts, which makes it a realistic target for one developer.

The first milestone is one hallway. It is narrow, with a dark wooden floor, green-grey plaster walls, white trim, wall lamps and darkness at the far end. A player can walk it, open a door and see a small scripted event. I want it to run at 60 frames per second on an NVIDIA GPU, and I want to build it in small steps that can each be checked against that target. This post explains why I am writing the engine myself, and the two ideas the rest of it stands on: the frame loop and an explicit graphics API.

> **In short**
>
> - **Goal:** a hallway that looks like the reference and runs at 60 frames per second, on an engine whose every pass I understand.
> - **Approach:** C++20 and Direct3D 12 only, with no third-party libraries, and a test for every system.
> - **What worked:** a plain frame loop with a capped time step, and a renderer that overlaps CPU and GPU work.
> - **Result:** on the first day the engine drew a lit, textured corridor through a renderer I could follow line by line. It was not yet a horror scene.

![A dark corridor in the editor viewport with grey walls, a grid on the floor and a lighter ceiling](/images/2026-06-06-starting-from-scratch/june-hallway.jpg "The hallway in the editor viewport on 15 June, the last day of work before a pause: the walls are barely lit and the floor shows only the editor grid.")

## Why from scratch

Mature engines could give me a hallway like this in a week. I chose to write my own for three reasons.

1. **I want to know the cost of every pixel.** The target is a fixed frame budget: 16.7 ms per frame at 60 frames per second. If I write every pass myself, I can say what each one costs and why. In a large engine part of that cost sits behind features I did not choose.
2. **The look depends on details of the pipeline.** Light falloff, how bloom is built, how exposure is applied and how the floor reflects light decide whether a hallway reads as horror or as a render test. I want direct control of those.
3. **A narrow scope is achievable.** I am not building a general engine. I am building what one hallway needs, then what the next scene needs, so each system stays small.

The rule is to use only what ships with the Windows SDK: Direct3D 12 and DXGI for graphics, the Windows Imaging Component for decoding images and, later, XAudio2 for sound. The engine vendors no third-party library. The cost is real. I write my own JSON parser, image pipeline, physics and interface code, and each will have bugs that a mature library would not. I accept that in exchange for knowing the whole code base. The development machine has an RTX 4070, and the build uses CMake.

## What an engine is

An engine is the code that every game of one kind needs, separated from the code that belongs to a single game. For a first-person game that means opening a window, reading the keyboard and mouse, loading meshes and textures, moving the player, drawing the scene and playing sound. The game-specific part is the hallway itself: where the walls are and what happens at the door.

All of this runs inside one loop.

> **Background: the game loop**
>
> A program that draws moving images must produce a new picture many times a second. It does that in a loop, and each trip around the loop is one frame with four steps:
>
> 1. **Read input.** Collect the keys pressed and the mouse movement since the last frame.
> 2. **Update.** Advance the world: move the player, run doors and timers, resolve collisions.
> 3. **Render.** Describe the scene to the GPU as a list of commands.
> 4. **Present.** Show the finished image and start the next frame.
>
> The loop needs to know how much real time passed since the previous frame. That value is the delta time, written `dt`. Movement is computed as `position += velocity * dt`. A frame that took 10 ms moves the player a tenth of the distance that a 100 ms frame would, so walking speed in metres per second does not depend on the frame rate.

![A loop of four boxes: read input, update, render, present, with dt measured on each trip](/images/2026-06-06-starting-from-scratch/game-loop.svg "Every later feature plugs into one of these four steps, and the 16.7 ms budget covers all of them.")

`dt` has to be limited. If the process stalls for half a second, for example while the window is dragged, an unlimited `dt` would move the player half a second of distance in one step and could carry them through a wall. My loop reads a high-resolution clock (`QueryPerformanceCounter`) and caps the result:

```cpp
const float dt = std::min(m_timer.Tick(), 0.05f);
```

A frame slower than 50 ms is simulated as if it took 50 ms, so the game slows down for a moment instead of jumping.

Everything I add later fits one of the four steps. Collision is part of update. Lights, shadows and bloom are part of render. A flaw in the loop's structure would affect all of them, so I wrote this part first and kept it plain.

## Why Direct3D 12

Most of the engine's work happens in the render step, and it depends on the graphics API. Older APIs such as OpenGL and Direct3D 11 hide a great deal. The driver tracks what state each resource is in, decides when to wait for the GPU and manages memory behind the scenes. Programs are shorter, but the cost of a call is invisible and can change between drivers.

Direct3D 12 hands that work to the application. Five ideas matter here.

- **Command lists.** The CPU does not draw directly. It records commands such as "set this pipeline, bind these resources, draw this mesh" into a command list and submits the list to a queue. The GPU runs it later, in parallel with the CPU.
- **Command allocators.** The memory behind a command list belongs to an allocator. It cannot be reused until the GPU has finished the commands inside it.
- **Fences.** A fence is a counter that the GPU sets when it reaches a point in the queue. The CPU compares it with the value it expects to learn whether the GPU is done with a frame.
- **Resource barriers.** A texture is a render target when written and a shader resource when read. The application states each transition explicitly.
- **Descriptor heaps.** Shaders find textures and buffers through descriptors, small records stored in heaps that the application manages.

The price is a large amount of setup code; a single triangle takes hundreds of lines. The benefit is that nothing happens implicitly. When a frame is slow I can reason about which pass and which resource caused it, and the timings I added later map directly onto the structure of the code.

The renderer keeps two frames in flight. While the GPU draws frame N, the CPU records frame N+1 into a second command allocator, and it waits on that frame's fence before reusing an allocator. Without the overlap the CPU and GPU would take turns, and the frame time would be the sum of the two instead of the larger one. The swap chain uses the flip-discard model, which supports presenting without waiting for vertical sync. I use that later for uncapped measurements.

## What the first version contained

The first version of the code was 94 files and about 8,700 lines.

- **A window and the application loop**, with the timer and the `dt` cap above.
- **A Direct3D 12 renderer.** It draws the hallway with one forward-rendering pass into a floating-point HDR target, a depth-only pass for a shadow map, and a full-screen post-process pass.
- **Three shaders:** the scene shader (361 lines), the post-process shader (121 lines) and the shadow depth shader (13 lines).
- **A texture path.** Images are decoded through the Windows Imaging Component, smaller mip levels are generated, and the result is uploaded to the GPU. Two 2K material sets came with it, one for the plaster walls and one for the wood floor, each with colour, normal, roughness and displacement maps.
- **A procedural hallway.** A description with the dimensions, lamp positions and material choices is turned into boxes, so the hallway can be changed by editing numbers.
- **A graphics capability report.** At startup the engine logs the GPU and which optional NVIDIA SDK files are present. It only detects them; nothing uses them yet.
- **An entity scene.** Entities and their components could be exported to JSON, but this was only a description of the scene and did not yet drive the game.
- **Eleven test files** covering the file system, image loading, mip generation, shader compilation, the hallway builder and the entity scene.

The tests are not a detail. A from-scratch engine has no library behind it to trust, so every system needs a check I can run, and the set grew with the code from the first day.

## Results

At the end of the first day the engine opened a window and drew a lit, textured corridor through a Direct3D 12 renderer that I understood line by line. The lighting was simple, the floor looked like a flat dark surface, and the only way to change anything was to edit code.

The picture above is from a later moment, 15 June, the last day of work before a pause of three months. It is nearly black, with a grid and unlit walls, and it shows how far the engine still was from the target. The following posts cover the lamp falloff, the shadow map and the post pass, then the editor, and then the work after the pause.
