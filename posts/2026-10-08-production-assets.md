---
title: Matte old surfaces, a mesh cache and material slots for imports
date: 2026-10-08
order: 1
summary: Higher roughness removes the wet look from walls and floors. Blender joins the toolchain, and imports get a mesh cache and per-slot materials.
topics: scenes, materials
cover: /images/2026-10-08-production-assets/hallway-floor.jpg
---

Every prop in the hallway so far came from a Python script: boxes, lathes and hand-placed vertices. That gives a clean baseline, but it cannot produce a convincing armchair or a carved console table. This post covers the start of the path for authored assets: Blender joins the toolchain, and the engine gets a cache for imported meshes, a record of where each asset came from, a fix for texture transforms, and per-slot materials. It starts with a look problem that had to be solved first. Wherever a lamp's light fell on a wall or the floor, the surface looked wet.

> **In short**
>
> - **Goal:** matte, old-looking surfaces, and a repeatable way to bring Blender and downloaded models into the engine.
> - **Approach:** raise roughness until the probe reflections stop shining, cache each cooked mesh under a key of everything it depends on, and let each material slot of an imported mesh be replaced by a library material.
> - **What worked:** switching lighting terms off one at a time to find the cause, and a cache key built from file states, import settings and bake versions.
> - **What did not:** the first texture-rotation formula, taken literally from the extension's reference code, turned stripes the wrong way.
> - **Result:** loading the house in a Debug build takes 25.6 s with a warm cache instead of 31.5 s, and baking is 5.1 s of that.

![The hallway parquet before and after](/images/2026-10-08-production-assets/hallway-floor.jpg "Brightened 2x. Left: wet glints on the parquet. Right: the glints are gone and the wood grain carries the look.")

## Why the walls and floor looked wet

Old plaster and dry parquet do not shine. I switched each part of the lighting off in turn and compared images. Screen-space reflections were not the cause, since their debug view added almost nothing. The new brighter lamp globes were not the cause either, since swapping the old reflection bake back in looked the same. The ambient specular was the cause: the glossy reflection of the room that comes from the baked reflection probes. In the ambient-only debug view the walls looked like wet plaster and the parquet like polished glass, and with that term off both went matte.

![Ambient lighting only, with specular](/images/2026-10-08-production-assets/ambient-only.jpg "Ambient-only debug view with the probes' glossy reflections: the left wall shows a wet sheen and the parquet reflects the lamps.")

### How roughness works

A physically based material describes a surface with a roughness from 0 to 1. Microfacet theory says that a surface that looks flat is covered with microscopic facets, each a tiny mirror, pointing in slightly different directions. Roughness is the spread of those directions. At roughness 0 all facets agree, a light reflects in one tight direction and the viewer sees a sharp mirror image of it. At roughness 1 the same energy leaves in a wide lobe and becomes a faint broad glow.

The renderer uses the GGX distribution. Its value for facets aligned exactly with the half vector between light and view is:

```text
alpha = roughness^2
D_peak = 1 / (pi * alpha^2)
```

The squaring is a common remapping that spreads the useful range over the slider, and the peak is the highlight's brightness. At roughness 0.48, where my parquet was, `D_peak` is about 6.0. At 0.88 it is about 0.53, a factor of 11 lower, and the highlight is spread over a much larger angle.

Probe reflections follow the same rule by another route. A probe is a cube map of the room prefiltered into mip levels, each the room blurred as a surface of a given roughness would blur it, and the shader reads the mip that matches the surface. Low roughness reads a sharp mip, so a lamp appears as a crisp image on the floor. High roughness reads a blurred one, so the lamp contributes a dim wash.

Roughness also carries age. A new varnished floor is a smooth film, and years of foot traffic, dust and grime roughen it at the microscopic scale. Wet surfaces do the opposite, because water fills the valleys. A wall that shines where a lamp lights it therefore reads as new or wet, and real plaster and old matte paint sit at about 0.9 or above. Mine were too smooth: plaster and wallpaper at 0.65 to 0.81, parquet at 0.48.

### What I changed

I raised each material's roughness factor, which multiplies the roughness map.

| Material | Resulting roughness |
|---|---|
| Dirty plaster, grimy plaster, wallpaper | about 0.95 |
| Herringbone parquet | about 0.88 |
| Dark wood floor | about 0.92 |
| Painted trim | about 0.87 |

Tiles keep their gloss, because tile is glossy. If I want a polished floor, it will be its own material. Both scenes had to be rebaked, since the bake key covers materials. Two related fixes came with it. The material panel had clamped roughness factors to 1, but the shader caps the product, so a factor above 1 is how a glossy map is made matte, and the limit is now 4. And a soft ghost of each lamp appeared on the wall opposite it, because the reflection probes stored the globe at full strength and a rough wall blurred that into a blob, counting the light twice. Reflection captures now cap any glowing surface at a luminance of 4 and keep its colour.

![Ambient lighting only, without specular](/images/2026-10-08-production-assets/ambient-no-specular.jpg "The same view with the ambient specular switched off: both surfaces are matte.")

## Blender joins the toolchain

I connected Blender 5.2 to the editor's tools. An export script writes glTF files, the open interchange format for 3D models, with the settings my importer reads:

- the separate variant, a `.gltf` file with `.bin` and PNG files beside it;
- tangents exported and modifiers applied, with no Draco compression, which the importer refuses;
- a check after export that warns about anything the engine would drop.

The first test, a bevelled cube with a colour-grid texture, came through with its bevel, texture and tangents.

## One mesh cache for every reader

A glTF file is made for exchange, not for fast loading. Before the renderer can draw it, the engine cooks it: it parses the JSON and buffers, converts vertices to the engine's layout, generates missing tangents, and runs the bakes that depend only on the mesh. Mine bake vertex occlusion, which darkens creases, and wear masks, which mark edges that would be scuffed. Cooking is deterministic, so its result can be stored, but a cache must decide on each launch whether the stored result is still valid. The usual method is a key made of everything the result depends on.

Six places read imported meshes: the renderer, the lightmap baker, the probe bakes' scene geometry, physics hulls and the asset browser. Each parsed the glTF itself, and the renderer baked occlusion and wear for every mesh on every launch.

Now a mesh is imported and baked once and the result is written to a cache file named by a hash of its source path and the cook version. While any part of the engine holds a mesh, the others share it. An entry is trusted only while three conditions hold:

- the `.gltf` and every `.bin` it read still have the size and write time recorded in the entry;
- the entry was made with the current cook version, built from the importer version and the occlusion and wear bake versions;
- the entry is intact, since a truncated entry or one with indices out of range is never handed to the GPU.

The file states are taken before the import reads them. If a file is rewritten during the import, the stored state no longer matches and the entry is stale, which closes the window in which a half-written source could produce an entry that looks valid.

| Scene, Debug build, run to frame 120 | Before | Warm cache | Baking removed |
|---|---|---|---|
| Hallway | 16.2 s | 14.3 s | 1.4 s |
| House (36 meshes) | 31.5 s | 25.6 s | 5.1 s |

All 37 demo meshes read back byte-identical to a fresh cook. A faster load reaches frame 120 at a different moment, when the animated fog is in a different state. With fog and post-processing off, cold and warm runs differ by 0.034 out of 255, below the run-to-run noise of 0.046.

Each asset also gets a small sidecar file beside it, such as `chair.asset.json`, recording its source, URL, author, licence and download date, and for a mesh its import settings: a scale for a model made in centimetres, and switches for the occlusion and wear bakes. The settings are part of the cook key, so changing one re-cooks the mesh, while a mesh without a sidecar keeps its old key. In the running editor, writing a scale of 1.5 into a crate's sidecar made the crate 1.5 times larger within a few seconds. A validation panel flags any third-party asset without a CC0 sidecar as an error.

## Importer gaps that real files hit

Files from Blender and asset libraries use glTF features that my importer had skipped. Textures packed inside a `.glb`, Blender's default, are now written unchanged into the cache under a name made from their bytes. A second UV map is supported. Texture transforms were the subtle one: Blender writes an offset, rotation and scale per texture whenever a material has a Mapping node, and the renderer draws one UV set per vertex, so the import bakes the transform into the UVs of the parts that use it and rebuilds the tangents when the UVs turn.

The rotation needed care. The extension's reference code, read literally, turned a Blender rotation the wrong way, so stripes slanted up instead of down. Blender's Mapping node rotates with V pointing up and the exporter converts to glTF's V-down space. Working that through gives `u' = cos * u + sin * v` and `v' = -sin * u + cos * v`. I checked it by rendering three test panels in Blender's Cycles renderer and in the engine. My first attempt turned the middle panel the wrong way, and after the fix all three matched.

![Three test panels with transformed textures in the engine](/images/2026-10-08-production-assets/engine-matches-blender.jpg "The three test panels in the engine: plain, a Mapping node rotated 30 degrees at scale 2, and a second UV map turned a quarter. They match Blender's render.")

Anything the importer cannot honour exactly now becomes a note in the Assets and Validation panels instead of failing silently, such as a clamped sampler or an ignored optional extension.

## Material slots

A downloaded chair arrives with its own colours, not the matte, grimy look the hallway is tuned for. The library materials could already be put on a mesh, but only as one material projected from world space, which suits trim but not a chair, whose texture should follow its own surface.

A glTF mesh is split into primitives that each refer to a material. In my engine each is a named slot, using the name Blender gave it or `#2` if it has none, and any slot can be drawn with a library material on the mesh's own UVs. The nearest of three layers wins: the material in the file, a default for every placement stored in the sidecar, and an override on one placed entity. The Inspector lists the slots with a swatch and a picker, and a slot's colour feeds the baked bounce light.

![The test armchair with library materials](/images/2026-10-08-production-assets/armchair-slots-wallpaper-dark-wood.jpg "The velvet slot uses the library wallpaper and the legs use dark wood, tiled twice.")

One limit is deliberate. Texture Rotation does not turn a slot's texture, because rotating UVs without rotating the mesh's tangents would light normal maps from the wrong side. The UVs are rotated in Blender instead.

## Results

The floors and walls are matte, Blender and the engine exchange files, a mesh records where it came from, and its materials can be replaced slot by slot. The editor smoothness check shows no hitches. Cooking is now a one-time cost, but collision built from the mesh itself, and real downloaded assets, are still to come.
