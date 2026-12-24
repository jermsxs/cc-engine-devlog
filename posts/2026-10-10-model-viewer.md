---
title: A Model Viewer for checking one asset on its own
date: 2026-10-10
order: 1
summary: A separate preview renderer draws one mesh with the game's materials; a Model Viewer panel shows its look, size, collision and licence.
topics: editor
cover: /images/2026-10-10-model-viewer/oil-lamp-view-modes.jpg
---

Imported props had started to arrive, and the only way to check one was to place it in the hallway and walk up to it. Is it the right size? Is its texture stretched? Does its back look as good as its front? Each question meant editing a scene and judging the answer through the game's full lighting. I wanted a small window where one asset sits alone, can be turned over, and shows the data behind its picture.

> **In short**
>
> - **Goal:** inspect a single asset in the editor without placing it in a scene.
> - **Approach:** a second, small renderer that draws one mesh with the game's own materials into a texture, shown in a dockable panel.
> - **What worked:** sharing the game's material and tone-mapping code while sharing none of the scene's per-frame data, so the preview cannot change the game's picture.
> - **What did not:** the first resize handling reallocated the render target on every splitter drag and caused hitches.
> - **Result:** any mesh opens in two lighting setups and seven view modes, with size, collision shape and licence beside it. The preview costs about 0.02 to 0.04 ms of GPU time.

![The oil lamp in eight views](/images/2026-10-10-model-viewer/oil-lamp-view-modes.jpg "The oil lamp in studio light, dim hallway light, albedo, roughness, normals, UV checker, wireframe and occlusion.")

## How render-to-texture works

A GPU does not have to draw to the screen. It can draw into a texture bound as a render target, and that texture can then be read like any other: as a picture in a UI panel, as a thumbnail, or as input to another pass. The preview is a second, small frame rendered into its own texture.

In DirectX 12 a render target moves through states. It is in the render-target state while the GPU draws into it, and the renderer inserts a resource barrier to move it to a readable state before the interface samples it. Without the barrier the GPU may read a half-written image.

A render target can also be multisampled. With 4x MSAA each pixel stores four samples, and a triangle edge covers some of them and not others. A multisampled texture cannot be shown directly, so the frame ends with a resolve, which averages the four samples of each pixel into one. Edges come out smooth even at the small size of a preview.

## How the preview renderer is built

It draws one imported mesh into a 4x multisampled target and resolves it to a single-sample image in `R8G8B8A8_UNORM_SRGB`. The shader tone-maps the colour and the hardware encodes it to sRGB on write. The editor shows the result like any other picture, and tests can copy its pixels back to the CPU.

Two decisions matter most.

**It uses the game's look.** The preview shares the game's material model, lighting model, wear and grime layers and tone curve. The tone-mapping code is the same code the scene shader uses. A prop should look in the viewer as it will in the hallway.

**It uses none of the scene's machinery.** There is no temporal anti-aliasing, light lists, baked probes or shadow maps. The preview has its own shader, constants and descriptors, and a shader test checks that it never reads the scene's per-frame data. Showing a preview therefore cannot alter or slow the game. I checked it with a 1440p hallway benchmark before and after: GPU frame times were within 0.6% at all six poses, and the screenshots were identical, with 0.0% of pixels changed.

The preview has two lighting setups. *Studio* is a warm key light, a cool fill and a rim light from behind, all turning with the camera so the side I look at is lit. *Dim hallway* is one warm lamp above and to the side with almost no ambient light, which shows a prop in the light it will live in, mostly in shadow. A test checks that this rig is far darker than the studio rig.

## Framing the camera

The camera orbits a target, defined by a yaw, a pitch and a distance. Given a mesh's bounds, the preview computes the distance at which the whole model fits. It takes the bounding sphere's radius and the narrower of the vertical and horizontal half-angles of the view, because a wide panel is limited by height and a tall one by width:

```text
distance = radius / sin(halfAngle * (1 - margin))
```

A sphere of radius r fits inside a cone of half-angle a when the camera is r / sin(a) from its centre. The near and far planes come from the same distance, so a small prop and a door both keep their depth precision. Tests check that every corner of the bounding box stays in view at three image shapes and several angles.

## Seven ways to look at a model

The viewer is also a debugging tool, so it can show the data under the picture: the finished lit look, albedo (colour without lighting), roughness, normals, baked occlusion, a UV checker, and wireframe drawn over the lit model in a second pass with a small depth bias so the lines do not fight the surface. On a dense mesh the wireframe is too busy, since the lamp's 20,000 triangles are mostly edges at 384 pixels, so a slider fades it.

> **Background: UVs.** A mesh is a surface of triangles. To paint it with an image, each vertex stores a coordinate pair, called UV, which says which point of the image it samples. A UV layout is the surface unfolded flat, like a cube opened into a cross. The UV checker draws an 8 by 8 checkerboard on every UV unit. Squares of equal size and shape mean an even layout. Stretched squares mean the texture will smear, a visible seam means two parts of the layout meet, and a mirrored pattern means flipped UVs.

## The panel

The panel docks beside the Inspector. A double-click on a mesh in the Assets panel opens it. Dragging spins the model like a turntable, a middle or right drag pans so the model follows the mouse exactly, the wheel zooms, and a double-click fits the model again.

![The Model Viewer in the editor, showing the door](/images/2026-10-10-model-viewer/editor-door-viewer.jpg "The whole editor with the door leaf open in the viewer on the right. Provenance reads authored, made in this project.")

Beside the picture the panel shows:

- **Size.** Width, height and depth. A button stands a 1.8 m figure next to the model, so an 80 cm lamp reads at once as knee to hip height. For a prop in a corridor this scale check is the most useful part.
- **Collision.** The shape the physics would use, in green: the authored collision pieces when the file has them, otherwise one hull around the whole mesh.
- **Numbers.** Triangles, flagged over the 50,000 budget, vertices, submeshes, materials, textures and the preview's GPU cost.
- **Material slots.** Each slot can take a library material. The choice is saved with the asset, so every placed copy changes, and a single copy can still be overridden in the Inspector.
- **Provenance.** Where the asset came from, who made it, when it was downloaded and its licence. CC0 shows green, and any other licence on a third-party asset shows red.

![Four views of two assets in the Model Viewer](/images/2026-10-10-model-viewer/viewer-four-views.jpg "From left: the lamp with a person for scale, the lamp under the dim hallway rig, the lamp as wireframe with its collision hull in green, and the door leaf in the UV checker.")

I drove the real mouse through the panel to check drag, wheel and right drag. A test suite also checks the arithmetic: where points land in the image, that dragging spins and tilts the right way, that panning keeps the model under the mouse to the pixel, the zoom limits, and that the figure is 1.8 m tall, on the floor and facing the camera from any angle.

## What did not work first time: resizing

Each new panel size made the preview wait for the GPU and reallocate its target. A render target cannot be freed while the GPU may still be drawing into it, so reallocation means waiting for the GPU to go idle. Dragging a splitter would have done that on every frame. The viewer now keeps its last image, stretched, until the size has held for a quarter second with no mouse button down, which gives one reallocation per drag. With the viewer open and redrawing every frame, a 1,500-frame smoothness check showed 0 hitches in both builds: 1.0 ms typical in Release and 7.9 ms in Debug.

## Results

I can open any mesh, see it in either lighting rig, compare it with a person, see its collision shape and licence, and remap its materials. The preview costs about 0.02 ms of GPU time for the 20,000-triangle lamp at 384 by 384, 0.03 ms for the lamp at 344 by 292, and 0.04 ms for the door.

Limits remain. The overlays draw over the model and not behind it, because depth-testing them would mean drawing them inside the preview pass. Edits to an asset's settings file cannot be undone. Dragging a dock splitter still gives frames of 17 to 30 ms because the 3D viewport rebuilds its render targets at every new size.
