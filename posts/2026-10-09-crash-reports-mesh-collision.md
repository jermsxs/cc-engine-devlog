---
title: Crash reports that name the line, and collision for hollow props
date: 2026-10-09
order: 1
summary: Every crash now prints its cause and call stack and writes a minidump, and props collide as the compound of convex pieces they are built from.
topics: editor, gameplay
cover: /images/2026-10-09-crash-reports-mesh-collision/after-console-frame-lamp-runner.jpg
---

A test program died with nothing but "exit code 3". To find the fault I had to add print statements one at a time and rerun, which is a slow way to learn a line number that the machine already knew. I was about to write collision code that could fail in new ways, so I first made every crash explain itself. Then I fixed a collision problem that made an open box behave like a solid block.

> **In short**
>
> - **Goal:** crashes that report their own cause and source line, and props that collide with their real shape.
> - **Approach:** a crash handler that hooks every way a Windows program can die, and collision built from several convex pieces per prop.
> - **What worked:** a report with cause, call stack and a minidump on every crash, and hand-authored convex pieces named `UCX_...` in Blender.
> - **What did not:** the first version of the handler printed only "C++ exception not caught" for an uncaught `throw`.
> - **Result:** a crash names its function and line, and a crate dropped on an open box falls inside it.

![The first imported props in the hallway](/images/2026-10-09-crash-reports-mesh-collision/after-console-frame-lamp-runner.jpg "A hall console, a framed painting, an oil lamp and a runner, the first props brought in through the asset pipeline.")

## What a crash is, and how a line number is recovered

When code does something the processor cannot continue with, such as reading an unmapped address, the CPU raises an exception. Windows offers it to a chain of handlers. If none takes it, the process is ended and only an exit code remains.

At the moment of the exception the processor still holds the address of the faulting instruction and the stack pointer. From these a program can rebuild how it got there.

> **Background: call stacks, symbols and minidumps.** The call stack is the chain of functions that were running, innermost first: crashed in `ReadSceneFile`, called by `LoadLevel`, called by `main`. On 64-bit Windows the compiler writes unwind data for every function, and a stack walker uses it to find each frame's size and return address. The result is a list of raw addresses. Symbols turn them into names: a separate PDB file maps address ranges to functions and source lines. A return address points at the instruction after the call, so the lookup uses the address minus one to report the line of the call itself. A minidump is a snapshot of the crashed process, with its threads, stacks and loaded modules. A debugger that has the PDB opens it at the crashing line.

## How the handler works

A program can die through several channels, and each needs its own hook. The handler installs all of them once, early in `main`:

- `SetUnhandledExceptionFilter` for hardware exceptions such as access violations, divide by zero and stack overflow;
- `std::set_terminate` for a C++ exception that nothing caught;
- a `SIGABRT` handler for `abort()`;
- the C runtime's invalid-parameter and pure-virtual-call handlers;
- a runtime report hook, which catches Debug assertions such as "vector subscript out of range".

Each hook prints the cause, walks the stack with `StackWalk64` and the dbghelp symbol functions, and exits without waiting on a dialog box. The handler's own frames are removed, so the first line is where the program went wrong:

```text
=== CRASH: EntitySceneTests.exe: access violation writing 0x0000000000000000 (exception 0xC0000005) ===
  #0  BuildRenderSceneViewFromEntityScene  Engine\ECS\EntityRenderSceneBridge.cpp:101
  #1  TestMaterialSlotOverrides            Tests\EntitySceneTests.cpp:1830
```

Every test program installs it, so a crashing test shows its line under `ctest`. The game, the editor, the editor's tool server and my scene inspection tool also write the text report and a minidump to `Saved\Crashes`, and old reports are pruned. The validation script prints any report written during a run and fails on one even if every step passed. I checked that by planting a fake report halfway through a run.

A dedicated test starts child copies of a test program that crash in seven different ways. Each report must name the cause, the crashing function and its line, without the handler's frames. The first run found a gap. An uncaught `throw` reaches Windows as a raw exception before C++'s own handler sees it, so the report said only "C++ exception not caught". The handler now reads the thrown object's type and message from the exception record and prints, for example, "uncaught C++ exception std::runtime_error: ...".

## Why a hollow prop needs several collision shapes

A physics engine does not collide against the mesh that is drawn. It uses collision shapes, and there are two families.

**Convex shapes.** A shape is convex when the segment between any two of its points stays inside it. Boxes, spheres, capsules and convex hulls qualify, and a convex hull is the shrink-wrap around a set of points. Rigid-body physics is built on them because they have a well-defined inside, so mass and inertia can be computed. The closest points of two convex shapes can be found with the GJK algorithm. Overlap between two polyhedra can be tested by looking for a plane that separates them. And the contact between two resting boxes is a small, stable set of four points.

**Triangle meshes.** A triangle soup can describe any shape, including a hollow one, but it has no inside. A point has no signed depth in it, a fast object can pass through between two frames, and no mass can be derived. Triangle meshes therefore serve static surfaces, and a moving body is built from convex parts. An object that is not convex becomes a compound of several convex pieces, and its accuracy is the accuracy of the pieces.

My props used one convex hull each. The hull of an open box has to fill in everything between the walls, so an open box, a shelf or a chair collided as a solid lump.

## Authoring the pieces

I took Unreal's naming convention. In Blender I add convex boxes named `UCX_...` beside the drawn mesh. The importer keeps them apart from the visible geometry, so they never appear in the drawing or the bounds, and it places and mirrors them as it does vertices. A collider shape called `meshPieces` gives one hull per piece. Rays and the player meet each piece, and a rigid prop built this way becomes a compound body. The hull builder caps each hull at 32 vertices and merges coplanar faces, so a box piece is six quads. The editor's collision overlay also draws hulls now; before, it drew hull and cylinder colliders as empty capsules.

![The editor showing the five collision slabs of the open box](/images/2026-10-09-crash-reports-mesh-collision/editor-collision-pieces.jpg "The test box in the editor with its collision overlay: five slabs, one for each wall and one for the floor.")

To test it I built an open box, 0.6 by 0.3 by 0.4 m, with one drawn mesh and five collision slabs, and dropped a crate onto it in the game. The export exposed two bugs in my export script: it took the default cube from another Blender scene, and it asked the collision pieces for tangents. Both are fixed.

![The crate fell inside the box](/images/2026-10-09-crash-reports-mesh-collision/pieces-crate-inside-box.jpg "With one hull per slab, the crate falls inside the open box and rests on its floor.")

![The crate rests on the box with a single hull](/images/2026-10-09-crash-reports-mesh-collision/single-hull-crate-on-invisible-lid.jpg "The same scene with a single convex hull: the crate rests on an invisible lid.")

A ray cast down the middle of the tray now stops on its floor, 10 cm down. With a single hull it stops at the top. A moving tray is a three-part compound and lands flat, and a scale of 2 in the asset's settings file doubles the floor along with the drawn mesh. The pieces are authored by hand; I have not added automatic convex decomposition, and boxes and slabs cover most interiors.

## Bringing in real props safely

Large art files do not belong in ordinary Git history, because every edit adds another full copy that each clone must download. Git Large File Storage replaces such a file with a small text pointer and keeps the content on a separate server, fetched by hash. The patterns I use cover Blender sources, layered and HDR images and everything downloaded under `Game/Assets/ThirdParty/`. Code, scenes, glTF text and settings files stay in ordinary Git so they still produce readable diffs. A clone made without fetching the large files would contain pointer files where images should be, so the Validation panel and the log now name any file that is still a pointer.

Downloaded assets arrive through a script that fetches one Poly Haven model or one ambientCG material, keeps only what the engine uses, and writes a record of source, author, licence and date. Downloads are untrusted, so the script contacts only those two hosts, uses a fresh folder per download, never unpacks an archive wholesale, rejects any path that leaves its folder, and checks that every texture really is a PNG or JPEG. A shared checker also flags props over 50,000 triangles or textures over 2048 pixels, since interiors have no level-of-detail meshes and a heavy prop costs directly.

The first real downloads were a hall console, a hanging picture frame and an oil lamp, with a dark dirty carpet. At first the painting in the frame was black and the lamp's glass chimney was a dark rod.

![The first ingest, with opaque glass](/images/2026-10-09-crash-reports-mesh-collision/first-ingest-opaque-glass.jpg "The first ingest: the frame's glass hides the painting completely, and the lamp's chimney is a dark rod.")

The renderer was correct. Blender's glTF exporter turns transmission glass into a blended material with an alpha of 1, and under the glTF rules an alpha of 1 is fully opaque. The checker now reports such materials, and the script gives them a see-through alpha and records that edit beside the asset.

## Results

- **Crashes explain themselves.** Every program names the cause and the line, and a minidump is written for the game, the editor and the tools.
- **Hollow props collide as hollow.** The crate lands in the box, and a ray reaches the box's floor.
- **Real assets cost little.** The four props together added about 0.07 ms of GPU time, from 1.28 to 1.35 ms at 1280 by 720, headless, in a Release build.

Three items remain. The oil lamp's flame is faint, and a lit lamp needs an emissive or additive flame. The runner's 2 mm height scale is untuned. The repository has no remote yet, and one will need to support Large File Storage.
