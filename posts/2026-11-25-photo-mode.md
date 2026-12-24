---
title: Photo mode and seamless 4× pictures rendered in tiles
date: 2026-11-25
order: 1
summary: A free camera with a real lens and frozen time, and a capture that renders a 4× picture as 30 overlapping tiles stitched without visible seams.
topics: image, editor
cover: /images/2026-11-25-photo-mode/house-4x-whole.jpg
---

Every reference comparison I had made so far used whatever field of view the scene happened to have: 46° in the house and 58° in the woods. The hallway reference measures about 35° vertically, so my frame held different things than the reference before I had judged the look at all. I also wanted clean pictures larger than the screen for this log.

Photo mode answers both. It gives the game a camera I can place and a lens I can set, built on the [physical lens model](/posts/2026-11-24-lens-and-bokeh/), and it captures at 1×, 2× or 4× the screen size. The interesting engineering is in the 4× capture, because a large picture cannot be rendered in one go without seams.

> **In short**
>
> - **Goal:** pictures at a chosen lens and at up to 4× screen size, repeatable and free of visible joins.
> - **Approach:** freeze time, fly a free camera, and render the picture as overlapping window-sized tiles with a guard band, then blend them across a feather.
> - **What worked:** every screen-space pass uses whole-picture coordinates, and whole-frame measurements such as exposure are taken once.
> - **What did not:** drawing tiles as plain rectangles shows seams, because many passes read pixels beyond the tile.
> - **Result:** a 6400×3600 house picture from 30 tiles with no visible boundary, and no change to normal play.

![A 4× picture of the house corridor, scaled down](/images/2026-11-25-photo-mode/house-4x-whole.jpg "The 4× house picture (6400 × 3600), scaled down to 1600 pixels wide.")

## What photo mode does

Photo mode opens with P in the game and changes three things.

- **Time stops.** The scene clock, wind, rain and film grain hold still, and the game is paused. A picture of a frozen scene is repeatable, and all 30 tiles of a large picture show the same instant.
- **The camera is free.** It opens where the player stood and flies with the movement keys. It is a sphere of 12 cm radius that slides along walls and never passes through them, with a leash of 12 m from where it opened. Without the sphere the pictures would come from inside walls.
- **A lens panel** sets the picture size, the focal length (12 to 200 mm on the scene camera's sensor), the aperture (f/1.4 to f/22), the focus (off, a distance, or the point under the crosshair), the exposure over ±4 EV, roll, film grain, vignette, the colour grade and whether the torch model is shown.

![Photo mode in the house with the lens panel open](/images/2026-11-25-photo-mode/photo-mode-panel.jpg "Photo mode in the house: the focus row is selected, and the crosshair is on the end window, 8.62 m away.")

## Why a large picture is rendered in tiles

A 4× picture of a 1600×900 window is 6400×3600 pixels, 23 million. The renderer's targets, the G-buffer, the history images and the light clusters are all sized for the window. Allocating every one at 4× would cost a great deal of memory for a feature that runs once. The alternative is to render a grid of normal window-sized frames and place the results side by side.

> **Background: rendering a part of an image.** A perspective camera maps a point to clip space with a projection matrix. After the divide by w the whole picture spans −1 to 1 in x and y. To draw only a rectangle of it, I scale and shift the projection so that the rectangle fills −1 to 1. In the engine this is an *image window*: a scale (sx, sy) and an offset (ox, oy) that say where the frame sits in the whole image, with (1, 1, 0, 0) for the whole. A point lands at
>
> ```
> x' = (x_clip - ox * w) / sx
> ```
>
> and likewise for y. Depth and w are unchanged, so depth testing and perspective-correct interpolation behave as in an ordinary frame. It is the same off-centre frustum that a tiled screenshot tool or an offline renderer uses.

A test confirms that a windowed projection equals the matching slice of the whole projection, so a tile contains exactly those pixels of the large image.

## Where tiles show seams

Pasting plain tiles next to each other shows the joins, for two reasons.

**Screen-space passes read beyond the tile.** Ambient occlusion, screen-space reflections, bloom, depth of field, lens distortion and chromatic aberration all sample pixels around the one they shade. At a tile's edge those neighbours do not exist, so the pass clamps or drops samples and returns a different value than it would in the middle of the full picture. Temporal anti-aliasing adds to this, because history at the edge has had less time to settle.

**Passes that assume a centred view are wrong off-centre.** The sky, rain and fog compute view rays from the pixel position, and the light clusters are laid out on a centred frustum.

## How I made the tiles seamless

**Guard bands.** Each tile is rendered larger than the part it keeps. The border, the guard band, is as wide as the furthest any pixel can move through the post-process: the lens distortion's displacement, the colour fringes and the depth of field's reach, plus a 16 px feather. That is 109 px on each side at 1600×900. The screen-space passes read real pixels everywhere inside the kept part, and only the guard band sees missing neighbours. A 1600×900 tile keeps at most about 1382×682 pixels, which is why a 6400×3600 picture needs 30 tiles, not 16.

**A feathered stitch.** Tiles overlap by the feather and are blended across it. Where two tiles agree, the blend changes nothing. Where they differ slightly, the difference is spread over 16 pixels instead of appearing as a step.

![Cross-section of two neighbouring tiles](/images/2026-11-25-photo-mode/tiles.svg "Two tiles as rendered, their kept cores, and the cross-fade weights over the feather.")

**Every pass follows the window.** I made these use whole-image coordinates: the view rays of the sky, rain, clouds and fog; the light clusters; screen-space view positions; the bokeh's cat's-eye shape and size; texture streaming and rain density; and the lens distortion, colour fringes, vignette and grain. The last group matters most. If the vignette and grain came from the tile's own coordinates, every tile would have its own dark corners and its own grain pattern.

**Whole-frame measurements are made once.** Auto-exposure, local exposure, bloom and the torch's bounce light are statistics of the whole picture. If each tile measured its own, a tile showing only a dark corner would raise its exposure and the tiles would disagree about brightness. The capture measures the full frame first and applies those values to every tile.

Each tile also renders 24 frames before it is kept, so that anti-aliasing and texture streaming settle. The 4× house picture took 744 frames, about 18 s, and 2.4 s to save the PNG.

## Automation

The capture also runs from the command line, with options for the size, the output file and the lens. A lens setting that is not valid stops with a distinct exit code and the reason in the log, so a picture never comes out with the wrong lens. The editor's tools wrap this: they take a pose, a lens, a size, a window size, a scene and a graphics preset, and return a preview and the PNG. The look-comparison tool can now compare an external picture against a reference, so a shot at its measured lens can sit beside the reference.

## Results

I tested the stitch on the house's start corridor, 6400×3600 from 30 tiles. Across the 9 tile boundaries, the average luma step between neighbouring pixels is 0.87 to 1.06 times the step 3 to 24 px on either side. The 16 px bands beside each boundary differ by 0.58 to 1.20 times what bands 64 px away do. One reading is higher, 1.66 times, where a boundary crosses the edge of a picture frame; the crop below shows nothing at that boundary.

![A full-resolution crop across a tile boundary](/images/2026-11-25-photo-mode/house-4x-boundary-crop.jpg "A crop at full resolution across the boundary at x = 5333, the centre of the crop: the plaster and the rail run straight through.")

I also took the house at 29.6 mm, the lens I measured from the herringbone floor in a hallway reference photograph, and compared it with that reference. The highlights now match: the 95th-percentile luma is 0.425 for my render and 0.446 for the reference. At the scene's own 46° it is 0.348, because the lamp and the window take up less of the frame. The middle tones are still a little dark (median 0.098 against 0.118).

Normal play is unchanged. Every benchmark screenshot matches the previous build within 1/255 at the 99.9th percentile in all five scenes, and GPU times are within noise (woods 9.916 → 9.912 ms, hallway 4.010 → 4.041 ms). While photo mode is closed the image window adds one comparison per frame.

Three limits remain:

- **Near-field blur across a tile edge.** The depth of field's near field reaches 16 half-resolution pixels of each tile, not of the whole picture, so a large near blur crossing a boundary may differ slightly. The guard band covers the far field.
- **Photo mode is in the game only,** not in the editor's Play mode.
- **The woods lens is borrowed** from the hallway, on the assumption that both came from one game camera, because none of my woods references has a feature to measure a lens from.
