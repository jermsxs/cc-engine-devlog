---
title: Asset hot reload and removing z-fighting in the furnished house
date: 2026-10-02
order: 1
summary: Furnishing the house exposed two tooling gaps: assets now reload without a restart, and a script finds surfaces that flicker by sharing a plane.
topics: scenes
cover: /images/2026-10-02-furnishing-the-house/kitchen-after.jpg
---

The house had walls, doors, lamps and a few picture frames, but no bed in the bedroom, no table in the dining room and no bath in the bathroom. Every wall was the same grimy plaster in a different tint. I ask of every milestone whether the scene is too clean, and the rooms failed: nothing in them said that someone had lived there.

I furnished them with models and materials I generated from scripts, and two tooling problems came up on the way. The editor could not reload an asset that had changed on disk, and several surfaces flickered because they shared a plane. This post is about those two fixes.

> **In short**
>
> - **Goal:** furnish the house with authored assets, and remove the tooling friction that slowed this down.
> - **Approach:** poll the asset folder and replace changed GPU resources in place after the GPU is idle. Detect flickering surfaces by a geometry test instead of by eye.
> - **What worked:** a one-second poll with a content check for hot reload, and a script that lists every pair of overlapping coplanar triangles.
> - **What did not:** early furniture materials looked wrong (cartoon wallpaper, blotchy velvet, a bath with flipped normals) and had to be regenerated.
> - **Result:** an edited asset appears in the running editor about two seconds later. The depth flicker is gone, and GPU time per pose stayed within noise.

![The kitchen with a tiled splashback, butler sink and checkerboard floor](/images/2026-10-02-furnishing-the-house/kitchen-after.jpg "The kitchen after furnishing: cupboards and a butler sink under a tiled splashback, a checkerboard floor, and the dining table moved between them.")

## What I made

Everything is authored from scratch: a Python script writes glTF files and their textures. The set includes a mahogany double bed, a painted pine cot, chairs, a dining table, a wardrobe with one door ajar, a cast-iron claw-foot bath, a kitchen range with a kettle, green cupboards with a butler sink, a pedestal basin and a high-cistern toilet. I also wrote three materials: crazed wall tile, a worn checkerboard floor and faded damask wallpaper.

Two new shapes were needed in my mesh builder: a cushion (a rounded box that sags in the middle) and a shell for the bath (a sweep through rings of rounded rectangles). The first renders showed mistakes that I fixed in the generators. The wallpaper motif read as a cartoon until I redrew it as a mirrored damask. The velvet wore in large camouflage patches and the cot's paint chips looked like leopard spots, so both became subtler. The bath's inside was dark because each ring of the sweep oriented its normals on its own and some flipped. The shell now keeps one orientation along the whole sweep.

Wallpaper needed one more tool. The house's walls are single boxes shared by two rooms, so assigning wallpaper to a wall would paper both sides. A `wall_finish` compound takes a room box instead, finds the walls that bound it and lays thin panels on the room's side only. Doorways stop the panels and windows leave a hole.

## Reloading assets without restarting

Once the editor had loaded a mesh or texture, it kept that copy until it closed. Every round of "too bright, make it darker" meant regenerating the file, restarting the editor, reloading the scene and finding the camera again. Furnishing took about half a dozen restarts.

Reloading has two halves. The first is noticing that a file changed. Windows offers change notifications, but they can arrive while a generator has written only half of a PNG. I chose polling: list the asset folder once a second (about 150 files, roughly 1 ms) and compare. Three rules keep it cheap and safe:

- A change is reported only after the file's size and timestamp stay the same for one more poll, so a half-written file is never read.
- It is reported only if the content digest changed. My furniture script rewrites sixty-odd files on every run, and reloading all of them to pick up one cot would be slow.
- The first digests are taken on a worker thread, so 190 MB of assets do not delay start-up.

The second half is replacing the resource, and it is the harder one.

> **Background: why a GPU resource cannot be freed at once.** A mesh lives in GPU buffers and a texture in GPU memory, which shaders reach through descriptors, small table entries. The GPU runs several frames behind the CPU, so earlier frames may still be reading the old resource. It cannot be freed or overwritten until those frames finish.

I chose the simplest safe rule. When a reload is applied, the renderer waits for the GPU to finish the frames in flight and then replaces resources in place. A reload is rare and user-initiated, so one short stall costs less than tracking the lifetime of every old resource. Three caches follow the rule:

- The mesh registry drops a changed mesh and imports it again on the next frame. Its material slots return to a free list, so repeated reloads do not exhaust the descriptor heap.
- The material registry shares textures by path and remembers which material sits in which descriptor block. A changed texture is dropped from the cache and every material that uses it is rewritten in its existing block.
- The decal atlases and the asset browser's thumbnails reload the same way.

My first test showed one more requirement: the shadow cache kept the old outline of a regenerated shape, so it is redrawn as part of a reload.

To test it I left the editor open on the nursery, edited the cot's script to paint it red and stretch its posts to 1.4 m, and ran it. Two seconds later the editor showed the tall red cot with its shadows following. Running the original script restored it, and the files came back byte-identical. The log showed the content check working: the script rewrote every furniture file, and the editor reloaded one material and one mesh. A tool command checks immediately and lists what changed, so a script can regenerate a piece and take a screenshot in the next call.

![The red, tall cot in the nursery after a reload](/images/2026-10-02-furnishing-the-house/cot-changed.jpg "The regenerated cot appears without a restart, with its new texture, new mesh and redrawn shadows.")

The poll shows in the frame profile at no more than 1.3 ms, once a second. One limit remains: a mesh whose shape changes does not mark the lighting bake stale, because the bake key covers a mesh's id and not its file, so I rebake after a large change.

## Why two surfaces on one plane flicker

Walking the furnished house, I saw the bottom of the walls shimmer and the inside of the toilet look broken. Both were z-fighting.

To decide which surface is nearest, the GPU stores a depth value per pixel and keeps the smaller one. With a standard perspective projection that value is not linear in distance. For near plane `n` and far plane `f`, a surface at view distance `z` stores `d = f / (f - n) * (1 - n / z)`. Nearby space gets most of the range: with `n = 0.05 m` and `f = 80 m`, half the range is used up by 0.1 m.

When two surfaces lie on one plane and face the same way, their true depths are equal. The values the rasterizer computes for each triangle differ only by rounding noise, so which triangle wins changes from pixel to pixel and from frame to frame as the camera moves. The result is a flickering sawtooth. The cure is never to put two visible surfaces on the same plane: sink one in or stand it out by several depth steps.

I computed the step size for my camera's default planes. The renderer uses a 32-bit float buffer cleared to 1.0 with a less-than comparison, not reversed depth.

| View distance | Stored depth | Smallest depth step |
|---|---|---|
| 0.5 m | 0.9006 | 0.0003 mm |
| 2 m | 0.9756 | 0.005 mm |
| 5 m | 0.9906 | 0.03 mm |
| 20 m | 0.9981 | 0.5 mm |
| 80 m | 1.0 | 7.6 mm |

These are the steps the format can represent, and the real error in interpolated depth can be larger. In a house, where sight lines are short, a separation of 1 to 5 mm is many steps, which is why the fixes below move surfaces by that amount.

**The toilet.** The top of the pedestal sat exactly at the water's height, so glaze and water fought. Under them, the box that modelled the trap rose 6 cm into the bowl and showed through the water. The pedestal and trap now stop under the bowl's floor, and the bowl has a bottom.

![The toilet bowl before the fix, with a jagged edge where surfaces fight](/images/2026-10-02-furnishing-the-house/toilet-before.jpg "Before: glaze and water on one plane make a jagged edge inside the bowl.")

![The toilet bowl after the fix](/images/2026-10-02-furnishing-the-house/toilet-after.jpg "After: the pedestal and trap stop under the bowl and the water is a clean surface.")

**Every papered wall.** This was the larger case. A wall-finish panel is a box and cannot be thinner than its two faces, so the paper's face stood 1 cm out from the wall. The baseboard's flat face is also 1 cm out. Same plane, so the wallpaper pattern printed straight through every baseboard. A finish's thickness now means how far its face stands out of the wall: the box keeps its 1 cm and the rest sinks into the wall. Paper sits 4 mm out and tile 8 mm, both behind the baseboards' 10 and 12 mm faces.

![The baseboard before the fix: the wallpaper pattern prints through it](/images/2026-10-02-furnishing-the-house/baseboard-before.jpg "Before: at a low angle the paper's motif runs across the baseboard.")

![The baseboard after the fix](/images/2026-10-02-furnishing-the-house/baseboard-after.jpg "After: the same view with the paper sunk behind the board.")

Smaller cases got the same treatment. The kitchen and bathroom tile floors were exactly flush with the doorway thresholds, so the tile is now 2 mm up and the thresholds lap over it. The upper floor slab's cut edges lay on the faces of the walls running past them, so the slab stops 2 cm inside the walls. Several furniture and joinery parts lay on each other's faces, such as the wardrobe's back over its sides and the chair's seat frame on its legs, and each is set in or out by 1 to 5 mm.

## Finding the rest without looking

Two faults had shown on screen, and I did not want to depend on spotting the others by eye. A script places every box and glTF mesh as the engine does. It then lists every pair of triangles that lie in one plane within 1.5 mm, face the same way and overlap. It skips faces buried inside a solid, such as a wall's end inside the next wall, because nobody sees them.

On the house it first found 1,300 pairs. Most were buried. The real ones led to every fix above. Afterwards it lists only faces buried inside meshes and slivers under 1 cm squared, such as the mitred corners of the chair rails.

## Results and limits

Every room now has furniture, paper or tile, and the benchmark stayed within run-to-run noise. GPU time per pose moved from -4.5 to +6.2 percent after the z-fighting fixes, with the largest move on a noisy 95th-percentile pose. The furniture added at most 0.05 ms per pose, and every pose stays at 1.2 to 1.6 ms.

Open items:

- The tile's grime is still a horizontal band. A decal made for tile, darker in the grout, would read better.
- The z-fighting script cannot see faces buried inside a glTF, so it cannot yet run as a test that fails a build.
- A rug and curtains are still missing.
