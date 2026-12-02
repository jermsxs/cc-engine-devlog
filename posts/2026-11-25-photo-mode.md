---
title: Photo mode and seamless 4× pictures
date: 2026-11-25
order: 1
summary: A free camera with a real lens and frozen time, and a capture that renders a 4× picture as 30 overlapping tiles and stitches them without visible seams.
tags: renderer, post-processing, tools
cover: /images/2026-11-25-photo-mode/house-4x-whole.jpg
---

This is step C3 of my camera track. [C0 and C1](/posts/2026-11-23-camera-module/) measured the camera and moved it into its own module, [C5](/posts/2026-11-23-no-walking-bob/) removed the walking bob, and [C2](/posts/2026-11-24-lens-and-bokeh/) gave the scene camera a lens with a real depth of field. C3 uses that lens.

I had two reasons for it. Every reference comparison I had made so far used whatever field of view the scene happened to have: 46° in the house and 58° in the woods. The hallway reference measures about 35° vertically, so the frame contained different things than the reference before I had judged the look at all. I also wanted clean, high-resolution pictures for this diary, larger than the screen. Photo mode gives the game a camera I can place and a lens I can set, and a capture at 1×, 2× or 4× the screen size.

## Photo mode

Photo mode opens with P in the game. It changes three things.

- **Time stops.** The scene clock, wind, rain and film grain hold still, and the game stays paused while the mode is open. A picture taken from a frozen scene is repeatable, and the 30 tiles of a large picture all show the same instant.
- **The camera is free.** It opens where the player stood. W, A, S, D fly, E and Q rise and fall, Shift is fast and Ctrl is slow. The camera is a sphere of 12 cm radius that slides along walls and never passes through them, and a leash keeps it within 12 m of where it opened. Without the sphere I would get pictures from inside a wall, which are of no use.
- **A lens panel.** The arrow keys choose a row and change its value:
  - picture size: the screen's, 2× or 4×;
  - focal length from 12 to 200 mm, on the scene camera's sensor, with the mouse wheel as a zoom;
  - aperture from f/1.4 to f/22;
  - focus: off, a distance, or the point under the crosshair (F or middle click);
  - exposure in thirds of a stop over ±4 EV, and roll over ±45°;
  - film grain and vignette from 0 to 300 % of the scene's values;
  - the colour grade: the scene's, any LUT in `Game/Assets/Luts`, or none;
  - the torch model, shown or hidden.

H hides the panel so I can frame the shot, and Enter takes the picture into `Saved/Photos/`.

![Photo mode in the house with the lens panel open](/images/2026-11-25-photo-mode/photo-mode-panel.jpg "Photo mode in the house: the focus row is selected, and the crosshair is on the end window, 8.62 m away.")

The first version drew the selected row's arrows as question marks, because the HUD font has no arrow glyphs. They are now drawn as small chevrons.

## Why a large picture is rendered in tiles

A 4× picture of a 1600×900 window is 6400×3600 pixels, which is 23 million pixels. The renderer's targets, the G-buffer, the history images and the light clusters are all sized for the window. Allocating every one of them at 4× would cost a great deal of memory for a feature that runs once. The alternative is to render the picture as a grid of tiles, each of them a normal window-sized frame, and to place the results next to each other.

> **Background: rendering a part of an image.** A perspective camera maps a point in view space to clip space with a projection matrix. After the divide by w, the whole picture spans −1 to 1 in x and y. To draw only a rectangle of that picture, I scale and shift the projection so that the rectangle fills −1 to 1. In my engine this is the *image window*: four numbers, a scale (sx, sy) and an offset (ox, oy), that say where the frame sits in the whole image. The whole image is (1, 1, 0, 0). A point at x_clip, w in the whole image lands at
>
> ```
> x' = (x_clip - ox * w) / sx
> ```
>
> and the same for y. Depth and w are unchanged, so depth testing and perspective-correct interpolation behave as they do in an ordinary frame. This is the same off-centre frustum that a tiled screenshot tool or an offline renderer uses.

`ImageWindow::ForPixels` returns the window for a rectangle of pixels in the larger image. Because the window is exact, a tile contains those pixels of the big image exactly, and a test confirms that a windowed projection equals the matching slice of the whole projection.

The difficulty is that a renderer does not only transform vertices. Many passes assume the view is centred and read their neighbours on screen.

## Where tiles show seams

If every tile were drawn as a plain rectangle and pasted next to its neighbour, the joins would show. There are two causes.

**Screen-space passes read beyond the tile.** Ambient occlusion, screen-space reflections, bloom, depth of field, lens distortion and chromatic aberration all sample pixels around the one they are shading. At the edge of a tile, those neighbours do not exist, so the pass clamps or drops the samples and returns a different value than it would in the middle of the full picture. The result is a visible step along the tile boundary. Temporal anti-aliasing adds to this, because the history for the pixels at the tile edge has had less time to settle.

**Passes that assume a centred view give the wrong answer off-centre.** The sky, rain and fog compute view rays from the pixel position, and the light clusters are laid out on a centred frustum. In an off-centre tile all of these need to know where the tile sits.

## How I made the tiles seamless

I handled this in four ways.

**Guard bands.** Each tile is rendered larger than the part it keeps. The extra border, the *guard band*, is as wide as the furthest any pixel can move through the post-process: the lens distortion's displacement, the colour fringes and the depth of field's reach. I add a 16 px feather to that, which makes 109 px on each side at 1600×900. The screen-space passes then read real pixels everywhere inside the part that is kept, and only the guard band sees the missing neighbours. With 109 px guards on each side, a 1600×900 tile keeps at most about 1382×682 pixels, which is why a 6400×3600 picture needs 30 tiles rather than 16.

**A feathered stitch.** The tiles overlap by the feather, and I blend them across it. Each tile covers its own core and reaches half the feather into the cores after it (to the right and below), where it fades in over the feather on top of what is already there. Where two tiles agree, the blend changes nothing. Where they differ slightly, for example in a screen-space term that depended on a pixel in the guard band, the difference is spread over 16 pixels instead of appearing as a step.

![Cross-section of two neighbouring tiles](/images/2026-11-25-photo-mode/tiles.svg "Two tiles as rendered, their kept cores, and the cross-fade weights over the feather.")

**Every pass follows the window.** I went through the renderer and made each of these use whole-image coordinates:

- the view rays of the sky, rain, clouds and fog froxels;
- the light clusters;
- the screen-space view positions;
- the bokeh's cat's-eye shape and its size;
- texture streaming and rain density;
- the lens distortion, the colour fringes, the vignette and the grain.

The last group matters most. If the vignette and the grain were computed from the tile's own coordinates, every tile would have its own dark corners and its own grain pattern.

**Whole-frame measurements are made once.** Auto-exposure, local exposure, bloom and the torch's bounce light are statistics of the whole picture. If each tile measured its own, a tile that held only a dark corner would raise its exposure and the tiles would disagree about brightness. The capture measures the full frame first, keeps those values and applies them to every tile.

**Settling.** Each tile renders 24 frames before it is kept, so that temporal anti-aliasing and texture streaming settle, and more frames while textures are still loading. The 4× house picture took 744 frames, about 18 s in all, and 2.4 s to save the PNG.

## Automation

The capture runs from the command line: `--photo-capture=1|2|4` opens photo mode 90 frames in and takes one picture, then exits. `--photo-out=path.png` names the file, and `--photo-lens=focal=29.6,fstop=2.8,focus=auto,...` sets the lens. A lens setting that is not valid stops with exit code 4 and the reason in the log, so I do not get a picture with the wrong lens.

The MCP tool `photo_capture` wraps this. It takes a pose, a lens, a size of 1, 2 or 4, a window size, a scene and a graphics preset, and it returns a preview and the PNG. `look_compare` now also takes an `image`, so a picture taken elsewhere can be compared against a reference instead of the editor view. Together they put a reference and a shot at its measured lens side by side. A look preset reaches the capture through the editor: `look_preset_load`, `scene_save`, then `photo_capture`.

## Results

I tested the stitch on the house's start corridor, 6400×3600 from 30 tiles.

- Across the 9 tile boundaries, the average luma step between neighbouring pixels is 0.87 to 1.06 times the step 3 to 24 px on either side.
- The 16 px bands on either side of each boundary differ by 0.58 to 1.20 times what bands 64 px away do. One reading is higher, 1.66 times, where a boundary crosses the edge of a picture frame. The crop below shows nothing at that boundary.

![The 4× house picture, scaled down](/images/2026-11-25-photo-mode/house-4x-whole.jpg "The 4× house picture (6400 × 3600), scaled down to 1600 wide.")

![A full-resolution crop across a tile boundary](/images/2026-11-25-photo-mode/house-4x-boundary-crop.jpg "A crop at full resolution across the boundary at x = 5333, which is the centre of the crop. The plaster and the rail run straight through.")

I also took the house at 29.6 mm, the lens I measured from the herringbone floor in hallway reference 2, and compared it with that reference through `look_compare`. The highlights now match: the 95th-percentile luma is 0.425 for my render and 0.446 for the reference. At the scene's own 46° it is 0.348, because the lamp and the window take up less of the frame. The middle tones are still a little dark, as earlier comparisons had said (median 0.098 against 0.118).

For the woods I used the same 29.6 mm lens, but this is an assumption. None of my woods references has a feature to measure a lens from: they have lens distortion, no 45° pattern like the hallway's herringbone, and gate posts that converge by only a few pixels. I assumed that the hallway and the woods came from the same game camera.

Normal play is unchanged. Every bench screenshot matches C2's to within 1/255 at the 99.9th percentile in all five scenes, and the GPU times are within run-to-run noise:

| Scene | GPU (ms), before Track C → C3 |
|---|---|
| Hallway | 4.010 → 4.041 |
| House | 3.773 → 3.925 |
| Kitchen | 3.317 → 3.326 |
| Woods | 9.916 → 9.912 |
| Woods at night | 9.277 → 9.266 |

The image window is the identity until a capture runs, and while photo mode is closed it adds one comparison a frame. The C2 numbers in the previous entry came from a quick run that was about 3 % faster than both the runs before and after it, in every scene, so those benches reflect the machine and not C2.

The new tests cover the windowed projection against the whole one, the tile plan covering the image exactly with its guard bands, the stitch (exact for a smooth image, and stepping by at most the feather's ramp), the capture sequence including failure, the sphere's collision against walls, the lens rows and their error messages, and `look_compare` with an image. All 129 tests pass and `Validate-Engine` passes.

## Open issues

- **Near-field blur across a tile edge.** In tiles, the depth of field's near field reaches 16 half-resolution pixels of each tile, not of the whole picture. A large near blur that crosses a tile boundary may differ slightly. The guard band covers the far field.
- **Photo mode is in the game only,** not in the editor's Play mode, and look presets reach it through the editor and the scene file, not from inside the game.
- **The woods lens is borrowed** from the hallway. A woods reference with straight lines, such as a building corner or a fence seen at an angle, would let me measure its own.
