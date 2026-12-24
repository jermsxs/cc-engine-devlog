---
title: The engine after five months: what exists and what is missing
date: 2026-10-28
order: 4
summary: A look back at how the image changed, the working methods that held up, and what is still missing before the hallway demo can ship.
topics: project
cover: /images/2026-10-28-five-months-in/night-path-start.jpg
---

I started this engine on June 6 with a single reference picture: a narrow residential hallway with wall lamps, dark framed paintings and a worn wooden floor. The goal was a short first-person horror demo with the restrained, realistic lighting of Resident Evil 7 and Village, built on an engine I write myself. This entry steps back from the daily posts to record where the project stands, what I learned and what is left.

> **In short**
>
> - **Goal:** a 3 to 5 minute first-person horror demo on an engine written from scratch, at 1440p and 60 fps on an RTX 3060-class GPU.
> - **Approach:** build every system against the Windows SDK, and judge every rendering change by benchmark numbers and a comparison with the reference.
> - **What worked:** measuring before and after, comparing against the reference, building tools as part of the product, and regular cleanup sweeps.
> - **Result:** a physically based renderer, indoor and outdoor scenes, physics, animation, an enemy and C# scripting exist. Audio and the assembled demo do not.

![The night forest lit only by a flashlight](/images/2026-10-28-five-months-in/night-path-start.jpg "The forest at night: individual leaves, a ground surface with relief, and the flashlight as the main light source.")

## Scope and size

The work happened in two periods: June 6 to June 15, then a pause over the summer, then daily work from September 27 to today. The engine has about 127,000 lines of C++, 7,000 lines of HLSL and 2,000 lines of C# gameplay code. It uses no third-party libraries. The DirectX 12 renderer, the UI toolkit, the physics, the glTF importer, the texture compressor and the C# host are all written against the Windows SDK, and the only external runtime is .NET, which the engine hosts for gameplay scripts. The budget is fixed at 1440p and 60 fps on an RTX 3060-class GPU, and every rendering change is benchmarked against it.

## How the image changed

![The hallway on September 27, a dark corridor lit by one wall sconce, with a strong vignette](/images/2026-10-28-five-months-in/hallway-runtime.jpg "September 27. Real meshes and lamps, but no bounce light, no lamp shadows and no reflections; most of the mood came from darkness and the vignette.")

When I resumed in September the hallway rendered correctly, but the lighting model was minimal. Each lamp lit only what it faced directly, the floor had no reflections, and the walls were a flat colour. The image read as dark rather than lit.

![The same hallway on September 30, with mouldings, a window, a lit sconce and framed paintings](/images/2026-10-28-five-months-in/game-start.jpg "September 30. Physically based shading, shadow maps, baked irradiance and reflection probes, authored materials with decals, and a camera pipeline with exposure, bloom and grading.")

Three days of rendering work changed most of that. I replaced the hallway-specific shading with one physically based lighting model and added shadow maps for the lights that affect the view, ground-truth ambient occlusion, screen-space reflections, temporal anti-aliasing and volumetric fog. A camera model with auto-exposure, bloom, colour grading and film grain followed, and baked probes supplied the bounce light that direct lighting cannot.

![A ruined kitchen with sunlight through venetian blinds and visible light shafts](/images/2026-10-28-five-months-in/s8-game-start.jpg "October 20. A directional sun through blinds, volumetric light shafts, scanned materials and a flashlight held in the player's hand.")

The following weeks broadened the engine rather than refining one scene. I built a two-storey house through the editor's own scripting interface. After that came lightmaps, clustered lighting, rigid-body physics, carrying and throwing objects, skeletal animation and an enemy, scanned materials with layered wear, and finally outdoor scenes with cascaded shadows, foliage, volumetric clouds and rain.

## Working methods that held up

**Measure before changing anything.** The most useful tools I built are the benchmark mode, GPU pass timings and in-engine screenshots from fixed camera poses. Each change is judged by numbers and a before and after image, not by impression. Several changes that looked like improvements cost more than they were worth, and the measurements showed it.

**Compare against the reference, not against yesterday.** An image can improve every day and still be far from the target. Placing my frame next to the reference and comparing brightness, contrast and where the dark values sit did more for the look than any single feature.

**Treat tools as part of the product.** The editor can be operated entirely through an automation interface, with every edit undoable and headless rendering available. That allowed large scene edits to be scripted and checked with screenshots. It also exposed weaknesses in the editor, since a scripted client cannot work around a bad tool the way a person can.

**Writing from scratch costs time but gives understanding.** When leaves flickered or lamps looked hazy, I could trace the problem through every pass from the light to the pixel, because I had written each one.

**Schedule cleanup.** After every few feature tracks I stopped adding features and swept for bugs and slow spots. Each sweep found real defects: caches that never invalidated, shadow maps redrawn every frame, and a stutter caused by re-reading a log file. Fast feature work leaves problems behind, and regular sweeps keep the engine reliable.

## What is missing

Audio is the largest gap. It has been planned and postponed while rendering caught up, and for a horror engine much of the tension comes from sound.

The demo itself is also unassembled. Its pieces exist: walking, interaction, a scripted scare in C# and an enemy. They have not been paced into one 3 to 5 minute sequence.

Outdoor performance is the third gap. The night forest is the heaviest scene and still exceeds the frame budget in its worst views, so the current work is about drawing only the geometry that is actually visible.
