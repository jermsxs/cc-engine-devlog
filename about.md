The **CC Horror Engine** is a survival-horror engine and editor that I am writing from scratch in C++20 and DirectX 12, for Windows. The visual target is the look of Resident Evil 7 and Village: dim, worn, realistic interiors lit the way a film would light them. The first milestone is a short playable demo in a haunted hallway.

![A dim hallway with a wall lamp, framed paintings and a window at the far end](/images/2026-10-28-five-months-in/game-start.jpg "The hallway scene that the project started from, rendered in the engine.")

## What the engine does

| Area | What is in it | Read more |
|---|---|---|
| **Lighting** | Physically based shading, soft shadow maps, clustered lights, baked lightmaps and probes, ambient occlusion, screen-space reflections and ray-traced character shadows | [Lighting and shadows](/topics/lighting/) |
| **Image** | Temporal anti-aliasing and upscaling, volumetric fog, auto-exposure, bloom, colour grading, depth of field and motion blur | [Camera and image quality](/topics/image/) |
| **World** | Layered materials and decals, texture streaming, foliage with real leaves, wind, rain, wet surfaces, volumetric clouds and lightning | [Materials](/topics/materials/), [outdoors](/topics/outdoors/) |
| **Characters** | Faces built from measurements, skin, eyes and teeth, strand hair with physics, an anatomical body and simulated clothing | [Face](/topics/faces/), [hair](/topics/hair/), [body and clothing](/topics/body/) |
| **Gameplay** | A first-person player, rigid-body physics, doors, triggers and light circuits, skeletal animation, an enemy, and scripting in C# | [Gameplay](/topics/gameplay/) |
| **Tools** | A docking editor on its own UI library, a model viewer, live asset and shader reload, and an automation interface that lets scripts edit scenes with full undo | [Editor and tools](/topics/editor/) |

## How it is built

The engine is written against the Windows SDK, without an existing engine or a third-party rendering library underneath. Shaders are compiled with Microsoft's DXC, gameplay scripts run on .NET, and some offline tools use CUDA, Python and Blender.

Three habits shape the work:

- **Measure first.** Every rendering change is compared before and after, in GPU time and in pictures. The budget is 1440p at 60 frames per second on a mid-range graphics card.
- **Test the theory.** Each feature starts from how the effect works in the real world, then from what a real-time version can afford.
- **Record what failed.** Dropped ideas and wrong guesses are written down next to the ones that worked, with the reason.

## How to read this diary

Every entry opens with a short summary of the goal, the approach and the result, then explains the concept, how I built it, what did not work, and what the measurements showed. [Browse by topic](/topics/) to follow one subject, [search all entries](/entries/), or [start from the beginning](/posts/2026-06-06-starting-from-scratch/).
