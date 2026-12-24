---
title: Building the editor's own immediate-mode UI library
date: 2026-09-29
order: 2
summary: How the editor draws text from a glyph atlas, icons from vector paths and rounded shapes from distance functions, with no UI dependency.
topics: editor
cover: /images/2026-09-29-a-new-editor/after-default.jpg
---

The engine could already render a believable dark hallway, but the tool I used to build it was still a prototype. It had a row of 17 text buttons, panels with small `L R B F X` buttons, and one "Profiler" panel that held everything with no other home. Some features could only be reached by remembering a hotkey. Text widths were estimated, so labels never lined up with what was drawn.

I rebuilt the editor so that every implemented feature had a menu entry, a panel or a command. That started with the layer underneath, the UI library, because a tool built on estimated text widths and text buttons cannot look like a tool.

> **In short**
>
> - **Goal:** a real desktop-style editor, without adding a UI dependency to the engine.
> - **Approach:** an immediate-mode UI library that draws through the game's own D3D12 device, with text and icons in one atlas texture and every shape computed in the pixel shader.
> - **What worked:** one shared atlas and one shader, so a whole editor window is a handful of draw calls; the Release build spends 0.31 ms of CPU on the UI.
> - **What did not:** the Debug build misses my 1.5 ms UI target, at 4.6 ms.
> - **Result:** menus, toolbar, tabbed docks and a status bar, with every command in exactly one menu.

![The old editor](/images/2026-09-29-a-new-editor/before-baseline.jpg "Before: text buttons, estimated text widths and panels with their own mini toolbars.")

## How an immediate-mode UI builds a frame

The engine has no ImGui or other UI dependency. The editor draws itself with the same device as the game, using a library that needs only the Windows SDK.

> **Background: immediate-mode and retained-mode UI.** A retained-mode UI creates widget objects once, keeps them in a tree and updates them through events. An immediate-mode UI keeps no widget objects. Each frame the program calls functions such as `if (Button("Save")) { Save(); }`. The call computes the widget's rectangle, checks the mouse against it, records what to draw, and returns true on the frame the button was clicked. The UI is rebuilt every frame from the program's own data, so it cannot disagree with that data. The cost is that layout and hit-testing run every frame, so the code must stay cheap.

Four pieces decide how my library behaves.

1. **Identity.** A widget that keeps state between frames, such as a pressed button or a scroll position, needs a stable identity without an object to hold it. The library hashes the stack of enclosing names and the widget's label into a 64-bit id. Text after `##` in a label is hashed but not shown, so two buttons can both read "Delete".
2. **Interaction.** The context remembers a hovered id and an active id. A click is a press and a release on the same active widget over the same rectangle, which lets a drag leave a button without clicking it.
3. **Layout.** Layout is a cursor. A column hands out the next full-width row, and a scroll area clips its rows and remembers its offset by id. Long lists submit only the rows in view.
4. **A draw list.** Widgets do not draw. They append rectangles, glyph quads and image quads to a list in three layers (base, floating, tooltip), so popups draw over everything whatever the call order. At the end of the frame the list becomes one vertex buffer and one index buffer, and the renderer issues one draw call per run of quads that share a clip rectangle and a texture.

The last point keeps the GPU cost low: the UI pass takes 0.02 to 0.04 ms.

## Text from a glyph atlas

A GPU draws triangles and has no concept of a letter, so text has to become textured triangles.

> **Background: glyph atlases.** Rasterising a glyph from a font outline is expensive, and the result never changes for a given font, size and weight. The usual approach is to rasterise every character that might be needed once, pack the bitmaps into one texture (the *atlas*), and record for each character its rectangle, its *advance* (how far to move the pen afterwards) and its offsets from the pen. To draw a string, walk the characters, add one textured quad per glyph and move the pen. The atlas stores only coverage, one value from 0 to 1 per texel, which the pixel shader multiplies by the text colour. Because the same table draws and measures the text, widths are exact.

![How "Save" becomes four textured quads](/images/2026-09-29-a-new-editor/ui-text-atlas.svg "Each glyph is a quad whose UV rectangle crops one cell out of the atlas.")

At startup DirectWrite supplies Segoe UI in five faces: 12 px, 13 px, 13 px semibold, 15 px semibold for dialog titles and 15 px semilight for the game's HUD. Direct2D draws each glyph into a bitmap with grayscale anti-aliasing, and I keep the alpha channel as the coverage byte. Grayscale is the right choice because the atlas holds one value per texel, while sub-pixel (ClearType) rendering needs three values and assumes a particular pixel layout. A shelf packer fills rows of a 1,024-texel-wide atlas, with each cell padded by 30% of the font size so soft edges are not clipped.

Advances are rounded to whole pixels, so every glyph lands on a pixel boundary and stays sharp. The cost is spacing slightly coarser than a font's design metrics, and text outside Latin-1 cannot be shown. Measuring and wrapping read the same advances, which replaced the fixed-average estimate. The atlas is built for the monitor's DPI scale, and layout is in logical pixels that the draw list multiplies by the scale and snaps to the physical pixel grid.

## Icons and shapes without images

The editor has 76 icons and none is an image file. Each is a short string in SVG path syntax on a 16 by 16 grid, drawn as an outline, a fill or both. At startup Direct2D rasterises every path with a 1.35-unit round stroke, at 16 and 20 logical pixels, into the same atlas as the text. Icons are therefore crisp at any scale, they are single-colour masks that the shader can tint with the theme or state, and they batch with text into one draw call. They cannot be multi-coloured.

Rounded corners, borders and shadows are not geometry either. Every shape is one quad, and the pixel shader computes the shape from a signed distance.

> **Background: signed distance shapes.** A signed distance function returns, for any point, the distance to a shape's edge: negative inside, positive outside. For a rounded box it has a closed form: fold the point's offset from the centre into one quadrant with `abs`, subtract the half-size minus the corner radius, and measure the length of what remains. Coverage for anti-aliasing is `saturate(0.5 - distance)`, a one-pixel ramp that is correct at any size. A border compares the same distance with the stroke width, and a shadow is a wider ramp with a smooth falloff.

```hlsl
float2 q = abs(position) - halfSize + radius;
float distance = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - radius;
float inside = saturate(0.5 - distance);
```

Each vertex carries its position from the shape's centre, half-size, radius and stroke or blur, so the shader needs no per-shape constants. One shader handles text, icons, images, gradients and the colour-picker square, selected by a `kind` field in each vertex. A vertex is 56 bytes and indices are 32-bit, which removed an earlier cap of 65,536 vertices.

![The UI gallery](/images/2026-09-29-a-new-editor/gallery.jpg "The gallery screen shows every widget at once: fields, tree lists, colour swatches, 76 icons and the text faces.")

## The workspace

With real widgets the editor became a normal desktop application: a title bar that holds the menus, a toolbar, three docks with tabbed panels and a status bar. Tabs drag between docks and the layout is saved.

![The redesigned editor](/images/2026-09-29-a-new-editor/after-default.jpg "After: menus, toolbar, Outliner on the left, Inspector and Look on the right, and Assets, Console, Validation, Materials and Renderer along the bottom.")

Every command lives in exactly one menu, which a test checks, and is also in the command palette (Ctrl+P) where it can be given a shortcut. A new Renderer panel replaced the Profiler. It lists the 16 debug views by name, the pass toggles, a frame-time plot, and GPU and CPU time per pass. The camera behaviour changed too:

| Before | After |
|---|---|
| Camera locked to the corridor | Hold the right button to fly, Alt-drag to orbit, middle button to pan |
| Sticky mouse capture toggled by a key | The mouse is captured only while a button is held |
| Only meshes could be picked | Lights, cameras, triggers and colliders are picked by their icons |
| A click on an object started moving it | A click selects; moving needs a drag on a handle |

Every edit goes through one session object, so undo is reliable and the editor's tool interface sees the same history I do. To test the result I sent real mouse and keyboard input to the running editor and read the state back through that interface.

The timings below are at 2560 by 1392 on an RTX 4070:

| | Before (Debug) | After (Debug) | After (Release) |
|---|---|---|---|
| Whole frame, CPU | 8.4–9.2 ms | 6.2 ms | 1.3 ms |
| UI build | 5.3 ms | 4.6 ms | 0.31 ms |
| UI to vertices and draw calls | 1.6 ms | 0.17 ms | 0.03 ms |

My target was 1.5 ms of UI time in a Debug build and I did not reach it. The 4.6 ms is spread evenly over the panels (left dock 1.0, right 1.3, bottom 0.7, the rest 1.6), so no single widget is responsible. It is the cost of unoptimised code, and the Release build runs the same work about fifteen times faster.

## Rendering faults found while testing

Play-testing the demo turned up three faults in the picture.

**Smeared screen edges.** A barrel-distortion pass simulates a wide lens by pushing each output pixel's lookup point outward from the centre, by an amount that grows with the square of its distance. Lookups near the corners can land outside the source image, and a clamping sampler then repeats the last row of pixels, which shows as streaks on a bright wall. At my setting the corner lookups landed 2.8% beyond the image, about 54 pixels at 1920 wide. I scale the warped image about its centre so that the corners land a small margin inside the border, which leaves room for the colour-fringe and blur taps too. The price is a 2.8% crop at the demo's setting. A test checks, for every setting the schema allows, that every border pixel's lookups stay inside the image.

![A screen corner before and after](/images/2026-09-29-a-new-editor/edge-corner.jpg "The top-left corner, enlarged and brightened. Left: repeated pixels smear into streaks. Right: clean.")

**A floor that looked wet.** The floor's roughness setting multiplies the wood texture's own roughness. I had set 0.135 on a texture of about 0.55, so the real roughness was about 0.07, nearly a mirror. I raised the multiplier to 0.55, an effective roughness of about 0.30, like a satin varnish. Two engine changes protect other glossy surfaces. Screen-space reflections now fade toward the flat surface normal below roughness 0.3, because the wood grain tilted reflected rays by about 16 degrees and bent lamp reflections into ripples. Specular anti-aliasing, after Tokuyoshi and Kaplanyan, widens a pixel's roughness by the screen-space variance of its normal, so grain that changes faster than a pixel can resolve gives a broad highlight instead of a different glint each frame. I measured the flicker over six frames walking at 2.75 cm per frame, as the share of floor pixels that jumped by more than 12 of 255:

| | Pixels flickering | 99th percentile change |
|---|---|---|
| Before | 0.78% | 9.0 |
| After | 0.02% | 5.9 |
| Old mirror floor with the new engine changes | 0.63% | 8.1 |

Most of the gain comes from the roughness. The engine changes are safety nets for glossy materials.

![The floor before and after](/images/2026-09-29-a-new-editor/floor.jpg "Left: lamps broken into a rippling streak. Right: a soft satin sheen.")

A third fault was geometric: the hallway builder cut the north-south floors and ceilings 4 cm short at each end, leaving an 8 cm crack at all four corners. They now meet exactly.

## Results and open issues

The editor now looks like a tool, and every control in it does something. The UI library costs 0.31 ms of CPU per frame in Release.

Still missing: a New Scene command, a silhouette outline for the selection (a bounding box is drawn for now), editing one property across several selected entities, and triangle-accurate picking. Icons and the gizmo draw through walls.
