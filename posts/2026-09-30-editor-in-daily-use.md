---
title: Editor fixes: no hitching, in-viewport Play, live materials
date: 2026-09-30
order: 1
summary: Why the editor viewport hitched and how I fixed it, then Play mode in the viewport, live editing of the material library and a depth-aware overlay.
topics: editor
cover: /images/2026-09-30-editor-in-daily-use/play-closet-door.jpg
---

The editor had a new interface, and the engine had decals, probe bakes and a material library. But the scene now had 283 entities, 131 of them decals, and the editor was unpleasant to use. The viewport hitched when I moved the camera. The Play button only locked the scene and never ran the game. Decals, probes and materials could only be changed by editing files by hand and restarting. This post covers the four changes that needed the most explanation.

> **In short**
>
> - **Goal:** an editor I can work in all day: smooth viewport, the real game inside it, and live feedback when I change a material.
> - **Approach:** measure the hitch and remove its cause, move the game's frame into a library the editor links, edit materials in place, and test overlay lines against scene depth.
> - **What worked:** removing resolution changes while the camera moves, and drawing hidden overlay lines faintly instead of hiding them.
> - **What did not:** the Debug build still misses my 6 ms CPU target for the frame, because its UI code is unoptimised.
> - **Result:** 95th percentile frame time while flying fell from 16–17 ms to 7.1 ms in Debug, and Play runs the real game in the viewport.

![Playing in the viewport](/images/2026-09-30-editor-in-daily-use/play-closet-door.jpg "Play From Here at the closet door: the focus cue, the E prompt and the door leaf swinging open in the editor's viewport.")

## Finding the hitch

I measured first, with a script that flies the camera with pauses, on the build I actually ran (Debug, 2560 by 1392). While flying, the 95th percentile frame time was 17 ms. At rest it was 7 ms.

> **Background: mean and percentile frame times.** The mean hides rare slow frames, and a slow frame is what a person feels as stutter. The 95th percentile is the time that 95% of frames beat. When the average sits near the median but the 95th percentile is far above it, a small share of frames does extra work that the rest do not.

The extra work came from the viewport's *render scale*. The editor could draw the scene at lower resolution while the mouse moved, to save time, and the scale flipped between 1.0 and 0.67 on every frame in which the mouse moved or did not.

> **Background: why resizing render targets is expensive.** Screen-space passes such as ambient occlusion, reflections, bloom and anti-aliasing each own textures sized to the render resolution, so changing resolution means creating new ones. D3D12 does not let a resource be released while the GPU might still read it, so the renderer must wait until the GPU has finished its queued work. During that stall the GPU sits idle while the CPU rebuilds the targets. Temporal anti-aliasing also keeps a history at the old size, and a new size discards it.

Each flip recreated about twenty targets, up to 21 times a second, and restarted the anti-aliasing history each time. Three smaller costs added to the 17 ms. The editor was running a Debug build, where the UI alone costs 5–6 ms a frame against 0.3 ms in Release. The validation model, which checks the scene for problems, was rebuilt every second and walked every entity with linear lookups. And the overlay rebuilt its camera matrix for every line, searched every entity for an icon each frame, and drew about 170 icons, one per decal.

The fixes were direct. Render scale changes once when a flight, orbit, pan or drag starts and once 0.35 s after it ends, and only if the preference "Lower resolution while moving" asks for it, which is off by default. Validation rebuilds only when the scene, the asset scan or the log changed, at most four times a second and never during a drag. The overlay computes its matrix once per frame and gathers icons once per scene change, and decal icons show only when switched on or selected. The launch script now runs the Release build.

| Measure | Before | After |
|---|---|---|
| Debug, flying: CPU mean / p95 | 8.7–10.1 / 16–17 ms | 7.0–7.4 / 7.1 ms |
| Release, flying: CPU mean / p95 | 1.1–2.2 / 6.2 ms | 1.7 / 1.8–2.1 ms |
| Scene targets recreated while flying | up to 21 per second | 0 |

The Debug frame is still CPU-bound, with the UI build taking 4.6 to 5 ms of it, so my 6 ms Debug target was not quite reached. Release is the build to work in.

## Play runs the game in the viewport

The Play button locked the scene because the game's frame lived in the application class, which compiles only into the game executable. Its parts, the player controller, doors, interaction queries, the physics world and trigger tracking, were already in a library that the editor links. I moved the frame into a game session class with three jobs:

- **Start.** Find the player start by tag, name or first camera, set up doors and physics, and settle the player's capsule onto the floor.
- **Step**, once per frame. Walk and look, update triggers, doors and focus, handle the interact key, and build the render view.
- **Events out.** Sounds are events the host plays, so a session has no dependency on an audio device.

The application class shrank from about 890 lines to 600 and now hosts a session. In the editor, Play starts a session on a copy of the working scene. I click to take the mouse, walk with W A S D, hold Shift to go slowly, press E to interact and press Esc to release the mouse. The editor keeps a snapshot of the scene, and Stop restores it, so playing never leaves the scene modified. While playing, plain keys belong to the game, editing is locked, and edits through the tool interface are refused with a message that names the command that stops Play. "Play From Here" starts from the editor camera.

## Editing materials while the GPU draws

Materials were read-only in the editor. A single file defines the plaster, parquet and painted wood, and changing a wall's roughness meant editing JSON and restarting. The library is now a document owned by the editor session, shared by the editor, the command line and the tool interface. Its edits go on the same undo stack as scene edits, so undoing a roughness drag restores it without marking the scene as modified. Saving keeps what the library does not understand: unknown keys survive, and 0.9 is written as 0.9, not 0.8999999761.

> **Background: updating a material while the GPU is drawing.** A D3D12 material is a set of texture *descriptors*, small records the shader reads that point at textures, plus a constant buffer. A draw in flight reads them, so changing them freely would corrupt a frame. The safe route is to wait for the GPU once and then rewrite each descriptor and constant in place. Rewriting in place matters because a slider drag produces many edits, and creating new descriptors for each would use new memory every time.

The renderer takes the working copy before the next frame, waits for the GPU once and rewrites each loaded material's five descriptors and constants. It also keeps the copy for materials that load later, which a test showed was needed: in the headless renderer nothing was loaded when the first edit arrived, and the material then loaded from disk unedited.

The panel previews raw GPU data, and the first previews showed roughness pink and normals olive, because roughness is stored in the green channel with red forced to 1, and normals as two channels. The UI image modes gained "green as grey", "red as grey" and "normal with blue filled in". Dragging the plaster's roughness to 0 made the walls and ceiling glossy as one undo step, and Ctrl+Z restored them.

![Roughness dragged to zero](/images/2026-09-30-editor-in-daily-use/materials-roughness-zero.jpg "The plaster's roughness dragged to 0 in the Materials panel: the walls and ceiling turn glossy in the viewport at once. I undid it afterwards.")

Decals got the same treatment. A decal picker shows each library decal as its atlas cell, dragging a tile onto a wall places it, and Create > Decal casts a ray through the collider world and puts the decal on the surface it hits, with its +Z along the surface normal. The light bake still reads the saved material file, and its key does not cover material values, so a colour change does not mark the lighting stale. Covering it would invalidate every existing bake.

![The Assets panel's Decals view](/images/2026-09-30-editor-in-daily-use/assets-decals.jpg "Tiles with how many scene decals use each one (Damp patch 21, Peeling paint 12), the hovered tile's tooltip and the selected decal's preview.")

## A viewport that reads depth

Two things made the viewport hard to read. The overlay ignored the scene, so in a furnished corridor the collider boxes and lamp icons of rooms behind walls drew on top of everything. And a selected picture showed a bounding box that stood off the wall and hid what it outlined.

> **Background: perspective-correct depth for overlay lines.** To test a line against the scene, the shader needs the line's distance from the camera at each pixel. Interpolating depth linearly across the screen is wrong for a line that recedes in perspective, because depth is not linear in screen space but its reciprocal is. So each vertex carries `1 / depth`, the rasteriser interpolates that, and the pixel shader inverts it.

Instead of writing a second line renderer, I let UI quads carry a distance from the camera. The UI pass compares it with the scene depth, which is the first level of the Hi-Z pyramid, and draws whatever is behind a surface at a fifth of its strength. Lines lying on a surface, such as the grid on the floor, get a small slack that grows with distance so they still show. The gizmo and selected icons always show in full, and View > Overlay Through Walls restores the old behaviour.

![Overlay lines fade behind walls](/images/2026-09-30-editor-in-daily-use/overlay-fades-behind-walls.jpg "Collider wireframes: edges on the corridor's walls are full, the boxes of the rooms behind them are faint.")

For selection, the renderer draws the selected meshes again after the depth prepass into a small mask, with value 1 where they are the nearest surface and 0.35 where something is in front. The UI pass reads the mask at each pixel and at 12 taps around it, a cross one pixel out and a ring two pixels out, and where a neighbour has a higher value than the pixel itself it draws the outline colour. The result is an outline two pixels wide, full where the object is visible and faint where it is hidden. My first version sampled 25 texels per pixel and cost 0.16 ms, and 12 were enough. The whole UI pass with an outline costs 0.065 ms.

![The selection outline](/images/2026-09-30-editor-in-daily-use/selection-outline.jpg "Two pictures selected, outlined along their frames in place of a box.")

## Results and open issues

I checked each feature with real mouse and keyboard input sent to the running editor, reading results back through the tool interface. The Debug editor still sits at about 7 ms a frame because the UI build is the cost. The outline is drawn after post-processing, so near the frame edges lens distortion can put it a pixel or two from the object. Mesh thumbnails would need a small offscreen render per mesh, and the first view of a texture that no material uses cooks it on the main thread, a one-time pause. Editing one property across several selected entities and triangle-accurate picking are still missing.
