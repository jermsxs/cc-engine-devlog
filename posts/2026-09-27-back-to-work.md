---
title: glTF mesh import and one scene file for the editor and the game
date: 2026-09-27
order: 1
summary: How the engine reads glTF models with materials, why a mirrored coordinate system flips triangles, and how game and editor came to share one scene.
topics: editor, scenes
cover: /images/2026-09-27-back-to-work/editor-reskin-with-fixtures.jpg
---

After the pause I came back on 27 September with three jobs. The editor had to be usable. The engine had to load authored 3D models with their materials. And the game and the editor had to read the same scene file, so that a change made in the editor is a change to the game.

The order followed a rule I had set in June. I had removed the box stand-ins from the hallway and decided that props would be authored models, so the engine needed a content pipeline before the hallway could get lamps and doors back, and the editor had to work well enough to place them. Most of this post is about that pipeline, because a model file contains more than vertices and the details decide whether it looks right.

> **In short**
>
> - **Goal:** a usable editor, authored models with materials on screen, and one scene file for both programs.
> - **Approach:** finish the editor restyle, rewrite the glTF importer to handle real files, and load the hallway from a single authored scene.
> - **What worked:** computing key presses once per frame, converting handedness by checking the sign of a matrix determinant, and one shared scene loader.
> - **What did not:** keyboard shortcuts almost never fired, because one input call used up the event that the shortcuts needed.
> - **Result:** an editor I can work in, a path from a glTF file to the screen, and a game that plays what the editor saves.

![The September editor with named toolbar buttons, a full-height outliner and inspector, and a wall lamp visible in the viewport](/images/2026-09-27-back-to-work/editor-reskin-with-fixtures.jpg "The editor on 27 September: named buttons, full-height side docks, bottom tabs and a wall lamp in the viewport. The scene has 75 entities.")

## Finishing the editor

The visible changes were a top command bar with named buttons, side docks that run the full height of the window, a Materials panel, a darker theme and a borderless window that can be resized, closed with Ctrl+Q and switched to full screen. Docks on the same side now stack instead of drawing over each other. Resizing needs the swap chain to follow the window: the program waits for the GPU to finish with the old back buffers, releases them, asks DXGI to resize and creates new views. Every render target that depends on the window size, such as the depth buffer and the HDR image, is recreated as well.

The more important fix was in input. Ctrl+S, Ctrl+Z, Ctrl+Y, the command palette and the game's interact key almost never worked.

> **Background: level input and edge input**
>
> A key has a level, which is whether it is down now, and an edge, which is the moment it went from up to down. A shortcut such as Ctrl+S should fire once per press, so it needs the edge. The Win32 function `GetAsyncKeyState` reports both: the high bit is the level, and the low bit means the key was pressed since the previous call. That low bit is consumed by whichever code calls the function first.

My window code polled all 256 keys once per frame to fill the level array. That loop consumed the "pressed since the last call" bit before the shortcut code asked for it, so the shortcuts nearly always saw nothing. The fix was to compute edges once per frame by comparing the current key state with the previous frame's:

```cpp
input.keys[i]        = focused && (GetAsyncKeyState(i) & 0x8000) != 0;
input.keysPressed[i] = input.keys[i] && !m_previousKeys[i];
m_previousKeys[i]    = input.keys[i];
```

## Reading glTF files

glTF is an open format for 3D assets. It separates the description of a model from its data.

> **Background: how a glTF file is organised**
>
> The description is JSON that holds only indices and sizes. The data is a set of raw binary buffers. A mesh has one or more primitives, and a primitive names its vertex attributes (`POSITION`, `NORMAL`, `TEXCOORD_0`), an index accessor and a material. An accessor says what the numbers are: the component type, the element type (`VEC3` is three components), the count and whether integers are normalised to 0 to 1. It points to a buffer view, which gives a byte offset, a length and optionally a stride into a buffer. The buffer is the bytes themselves, in a `.bin` file, embedded as base64, or in the binary chunk of the single-file `.glb` form.
>
> The scene is a tree of nodes. Each node has a transform and may refer to a mesh, and a mesh's world transform is the product of the transforms from the root down to its node.

![Boxes from mesh primitive to accessor to buffer view to buffer, with the JSON part holding indices and sizes and the buffer holding the bytes](/images/2026-09-27-back-to-work/gltf-layout.svg "The chain of references in a glTF file, from a mesh primitive to the raw bytes. The numbers are examples.")

My importer works in five steps. It parses the JSON with the engine's own parser and reads the buffers; for a `.glb` it checks the file signature and the two chunk types. It walks the node graph from the scene's roots, multiplying each node's matrix by its parent's, with a depth limit of 64 so that a cyclic hierarchy in a damaged file produces an error instead of an endless loop. For each mesh node it reads the accessors, respecting the component type, the normalised flag and the byte stride, because exporters often interleave attributes. It then converts to engine space and bakes the node transform into the vertices, so the engine receives a flat list of vertices, indices, submeshes and materials. Finally it generates normals and tangents if the file has none. The same change replaced three hand-written JSON parsers in the code base with one shared parser.

### Handedness

> **Background: handedness**
>
> A coordinate system is right-handed or left-handed. With x pointing right and y up, the z axis points toward the viewer in a right-handed system and away from the viewer in a left-handed one. glTF is right-handed. My engine, like Direct3D, is left-handed with +Y up.
>
> Negating z converts one system to the other, but a mirror also reverses triangle winding. The rasteriser decides which side of a triangle is its front from the order of its vertices on screen. After the mirror, the order that used to be the front is the back.

The importer multiplies every node's world matrix by a scale of (1, 1, -1) and checks the sign of the determinant of the combined matrix. The mirror alone gives a negative determinant. Whenever it is negative, the importer swaps the second and third index of every triangle and flips the sign of the tangent's handedness value. The same test covers models whose nodes already contain a negative scale. Normals are transformed by the inverse transpose of the matrix, so they stay perpendicular to the surface under non-uniform scale.

### Tangents and normal maps

> **Background: tangent space**
>
> A normal map stores a surface normal in each texel, but in tangent space, a frame fixed to the surface, and not in world coordinates. The frame has the normal `N`, the tangent `T`, which points along the direction in which the texture's u coordinate grows, and the bitangent `B`, which points along v. A texel of (0, 0, 1) means "no change", and the shader rebuilds the world normal as `normalize(T * x + B * y + N * z)`.
>
> A mesh therefore needs a tangent per vertex. If the file has none, it can be computed from the texture coordinates: for each triangle, the tangent is the direction in space along which u grows, found by solving a small linear system from the edge vectors and the texture coordinate differences. The per-triangle results are summed at each vertex, made perpendicular to the normal, and the sign of the bitangent is stored in the fourth component.

The importer uses the file's tangents when present and computes them this way when not. The bitangent is rebuilt in the shader as `cross(normal, tangent.xyz) * tangent.w`.

## Materials per submesh

A glTF primitive refers to one material, so each primitive becomes a submesh: a range of the index buffer drawn with its own material. The importer reads the metallic-roughness model, which has a base colour, a combined metallic and roughness texture, a normal map, an occlusion map and an emissive colour. The shader reads the combined texture as the specification defines it, roughness from the green channel and metalness from the blue. Roughness is clamped to at least 0.03, so a highlight never becomes infinitely sharp.

Emissive values can exceed 1, and the importer reads the `KHR_materials_emissive_strength` extension for this. The scene target is HDR and the bloom pass thresholds on brightness, so a bulb with an emissive value of 1.0 would not stand out from a lit wall. With a larger value it is the brightest object in the frame and bloom picks it out.

The first model through this pipeline is a wall sconce. A Python script generates it as glTF, together with its textures: tarnished brass, a metallic-roughness map and a normal map with faint hammered dimples. Generating it from a script means it can be rebuilt when its dimensions change. The sconce is placed at every lamp position in the hallway.

![A brass wall sconce with a frosted glass shade and a bright bulb, seen at close range against a dark wall, with visible pixel blocks](/images/2026-09-27-back-to-work/wall-sconce-closeup.jpg "The sconce at close range, magnified until pixels show; the shade and bulb are emissive, so they are the brightest things in the frame.")

## One scene file for the editor and the game

Until then the game and the editor had different starting points. The game read the hallway description and built the entity scene from it at every launch. The editor opened the same description but saved to a private file, so a change saved in the editor did not change the game.

I replaced this with a single authored scene file of about 2,500 lines of JSON. Both programs call one function, `ECS::LoadScene`, with a path, and the game accepts an option to load a different file. If loading fails, the game logs the error and falls back to the old description, so a damaged scene cannot leave it without a level. The editor's saved settings from before the change pointed at the old description, so on load I migrate exactly those old defaults to the new scene.

This is the data-driven design that the entity scene in June was meant to enable. The scene file is the single source of truth, the code that builds the hallway from a description is now a fallback, and saving in the editor changes what the game plays.

## Results

The result is an editor I can use, a pipeline that takes an authored model with materials from a file to the screen, and a scene file that both programs share. I checked each step by running the engine and looking at screenshots, with unit tests for the JSON parser, the importer, materials and scene loading.

The lighting model had not changed that day. The hallway was still dark, the floor reflection was still a fake, and the close-up of the sconce shows that texture and lighting detail on small objects was coarse.
