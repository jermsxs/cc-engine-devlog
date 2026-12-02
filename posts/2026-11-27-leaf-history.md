---
title: Leaf history, a temporal memory kept on the leaf and not on the pixel
date: 2026-11-27
order: 1
summary: I kept the temporal history of small leaves in a table keyed by leaf. It steadied the pixels it owned and softened the far canopy, and a trial showed that seven eighths of the flicker is which leaf wins.
tags: renderer, foliage, post-processing
cover: /images/2026-11-27-leaf-history/still-off-first-own-size.jpg
---

[The visibility-sample work](/posts/2026-11-26-visibility-samples/) cut far flicker by 13 to 18 % for 1.35 ms. It improved the picture by taking more samples per pixel. Another idea in my research list went in the opposite direction. It does not add samples. It keeps what is known about a leaf from frame to frame, in a place that does not move when the camera does.

This post covers three entries from one day on the branch `render/leaf-history`, which I did not merge: a prototype in the renderer, a test of whether leaf shapes bring back the lost sharpness, and a trial that keeps the frame's own layout and takes only the colour from the history. The first two end in a loss of sharpness. The third explains why.

## Why history is kept per pixel, and what goes wrong

> **Background: temporal history.** [Temporal anti-aliasing](/posts/2026-11-05-temporal-upscaler/) keeps an image of previous results, the history, and blends a little of each new frame into it. The history is stored per screen pixel. When the camera moves, each pixel looks up where its surface was in the previous frame and reads the history there.
>
> That works for surfaces much larger than a pixel, because the same surface is still under the lookup position. It works poorly for a leaf narrower than a pixel. In one frame a sample hits the leaf. In the next it misses, because the leaf has moved a fraction of a pixel. The pixel's history then belongs to a different surface, usually something behind the leaf. The history is rejected or blended away, and the pixel flickers.

The idea of leaf history is to change the key. The leaf is a stable object: it has an identity, a colour, a place in the world, and an average number of pixels it covers per frame. If those are stored in a table indexed by the leaf, a small leaf has a steady description however its pixels jump around. The picture can then be built from that description.

![A leaf moving between pixels and a table slot that stays with the leaf](/images/2026-11-27-leaf-history/leaf-table.svg "The same leaf is won by pixel 3 in one frame and by pixel 4 in the next. The table slot belongs to the leaf, so its running numbers do not jump.")

## The prototype

With `CC_LEAF_HISTORY=1`, every plant triangle that wins a pixel gets a slot in a table on the GPU, with 4 million slots and 336 MB. The key is the plant's place, mesh and triangle number. A slot holds three running numbers: how many pixels the leaf wins per frame, its colour, and where it is in the world. Three compute steps run before the temporal resolve (`LeafHistory.hlsl`, `DX12Renderer.LeafHistory.cpp`):

1. **Gather.** Each pixel finds its triangle's slot and adds its colour and place to it.
2. **Update.** Each slot takes the frame into its running numbers. A small leaf, one that wins under 1.5 pixels a frame, is drawn at its place as a square of its own size, weighted by its steady share of a pixel. It is skipped where a large surface hides it.
3. **Resolve.** A pixel becomes its small leaves by their weights, and what is left over is filled from this frame's large surface there or next to it.

The result replaces the scene colour. With the variable unset nothing is created and the game is unchanged. The offline test on dumped frames, which used a half-size stand-in, had said that per-leaf history cuts far flicker by half or more. This checks it in the real renderer at 1440p, after the temporal resolve, with a cost.

In the woods about 900,000 slots are in use, which is 22 %. Between one and three pixels a frame find no slot, and 2.5 million pixel writes a frame draw the leaves. Small leaves hold 22 % of the screen: half of the middle and far bands and under a tenth of the near band. Most of them are about one pixel in size, not far below it.

### Flicker, by the usual measure

`Check-MotionClarity.ps1`, my settings, `long_stretch` and `last_stretch`:

| Band | Off | Leaf history | Two visibility samples | Both |
|---|---|---|---|---|
| Near flicker | 4.69 / 6.18 % | 4.54 / 6.08 | 3.98 / 5.40 | 3.84 / 5.28 |
| Middle flicker | 4.66 / 4.19 % | 3.81 / 3.68 | 3.86 / 3.44 | 3.04 / 2.81 |
| Far flicker | 7.86 / 13.21 % | 6.62 / 12.02 | 6.68 / 11.43 | 5.42 / 10.19 |
| Far detail (moving over its own still) | 0.930 / 0.868 | 0.919 / 0.871 | 0.960 / 0.910 | 0.944 / 0.909 |

Middle flicker falls by 12 to 18 % and far flicker by 9 to 16 %. The near band is unchanged. That is far less than the offline test suggested, and about what two visibility samples give. The two add up: middle flicker falls by about a third with both.

### What that measure hides

The script compares each moving frame with a settled still of the same pose, taken with the same switch. That has two blind spots.

First, a picture that is steady but sits a fraction of a pixel away from its still counts as flickering. I took the picture's own motion out, found from the stills by block matching in a scratch analysis, and counted how often pixels held fully by small leaves change direction ("flips"):

| Pixels held by small leaves | Off | Off, blurred to the same softness | Leaf history |
|---|---|---|---|
| Middle band, flips | 1.60 / 1.78 % | 1.11 / 1.40 | 0.63 / 1.00 |
| Far band, flips | 4.31 / 4.72 % | 3.06 / 3.83 | 1.90 / 2.57 |

That is a drop of 44 to 61 %, and 29 to 43 % better than a plain blur of equal softness. In the middle band those pixels become as steady as solid surfaces, at 0.87 / 1.20 %. The comparison with an equally soft blur is important, because a blur also lowers flicker and I did not want to count softness as a gain.

Second, the still is itself softer with the switch on, so "detail over its own still" shows no loss where there is one. Against the normal picture, fine detail in the far canopy falls by 19 % standing still, and by 14 to 21 % in small-leaf pixels while walking.

![The far canopy at 3x: feature off, every leaf one pixel wide, leaves at their own size](/images/2026-11-27-leaf-history/still-off-first-own-size.jpg "A still of the far canopy at 3x. Left: feature off. Middle: the first form, every leaf one pixel wide. Right: leaves at their own size.")

### What did not matter, and the cost

These settings changed nothing: the small-leaf limit (3 gave the same, 6 was worse), the history's rate (0.08 and 0.02 gave the same), a slower rate for a leaf's place, counting wins over exactly one or two cycles of the sub-pixel offsets in place of a running average, and the size leaves are drawn at (down to a third of their own, the stills were still 17 % softer). So the leftover flicker and the softness are not noise in the per-leaf numbers.

Woods bench, 12 poses, 2560 by 1421, RTX 4070, two runs each: 9.49 to 9.52 ms off and 11.53 to 11.54 ms on, which is +2.0 ms, all in the post time (0.87 to 3.08 ms). The heaviest pose went from 11.1 to 13.5 ms. By pass, each left out in turn: gather +0.4 ms, update and drawing the leaves +1.3 ms, resolve +0.4 ms.

The 129 tests pass with the feature off. The graphics debug layer with GPU validation was clean on the first form, after it had found a read outside the table: both sides of `||` run in HLSL, so a bounds check written as a short-circuit did not protect the read. The shader tests also failed once because the command records must sit at register t1 in every shader that reads them. The `Check-FrameSpikes.ps1` woods walk, at my settings, gave a mean of 12.27 ms with the feature on (10.62 off), a 99th percentile of 13.81 and a worst frame of 15.03, which misses the 15 ms limit by a hair.

My verdict on the first form was that the idea does what it claims for the pixels it owns, but is not worth 2 ms as built. It softens the far canopy, it owns only half of the middle and far bands, and the flicker that remains is in pixels shared between small leaves and large surfaces, and in the near band.

## Do shapes bring the sharpness back

I guessed that the softness came from drawing every leaf as a square, because many far leaves are long and thin. So I gave each leaf a shape. Each slot also kept how the points the leaf was seen at scatter around its middle: six numbers, a covariance in the world. A slot grew from 48 to 64 bytes and the table from 336 to 400 MB. With `CC_LEAF_HISTORY_SHAPE=1` a small leaf is drawn as a bell with that scatter as seen from the camera, widened by one pixel's own area, over the 5 by 5 pixels around its middle.

Standing still, in a far-canopy crop (mean size of the picture's second difference; off is 12.43):

| | Squares | Shapes | Shapes, widened by half a pixel | Shapes, by a fifth | Squares, own-colour fill |
|---|---|---|---|---|---|
| Fine detail | 10.02 | 9.77 | 10.14 | 10.19 | 10.80 |
| Against off | -19 % | -21 % | -18 % | -18 % | -13 % |

Shapes did not bring it back. They were a little steadier and a little softer, which is a trade along the same line and not a fix. While walking, in the pixels small leaves hold, flips in the middle and far band fell from 1.60 / 4.31 % (off) to 0.63 / 1.90 % for squares and 0.55 / 1.74 % for shapes, with fine detail 14 to 21 % lower for squares and 19 to 24 % for shapes.

### Where the softness comes from

I measured the loss in a still, by who holds the pixel: large surfaces 0 %, pixels shared with large surfaces -4 %, small leaves partly covering -12 %, small leaves fully covering -20 % for squares. Two causes, neither of them the shape.

- **The fill.** About two fifths of the loss. What small leaves left of a pixel was filled with the mean of the large surfaces in the 3 by 3 pixels around it, and that mean is a blur. With the pixel's own colour, fully covered pixels lose 12 % and not 20 %. The cost is a little steadiness: far-band flips 2.21 / 2.93 % against 1.90 / 2.57 %, still about half of off. This is now the default (`CC_LEAF_HISTORY_FILL`).
- **Blobs do not tile.** The visible parts of real leaves cover the screen exactly once. Blobs drawn at each leaf's middle overlap in some pixels and leave gaps in others, and both are averaged away. No size or shape of blob changed this: a third of the leaf's size was still 17 % softer.

![The far canopy at 3x: off, squares, shapes, and squares with the own-colour fill](/images/2026-11-27-leaf-history/still-off-squares-shapes-fill.jpg "A still of the far canopy at 3x. From the left: off, squares, shapes, squares with the own-colour fill.")

I also checked whether the softness is real or just noise removed. I compared against a still four times the size, shrunk, at full leaf detail with no sharpening, grain or lens effects. Error against it falls with leaf history (7.32 off, 6.28 squares, 6.19 shapes), but fine detail moves away from it (12.21 in the shrunk still, 10.61 off, 8.10 squares, 7.93 shapes). So leaf history removes noise and real detail together. The large still also draws finer meshes and textures, so the absolute numbers are rough.

Cost: squares with the own-colour fill 11.42 ms against 9.51 to 9.54 off, shapes 11.60 ms. Squares are +1.9 ms and shapes +2.1 ms, because a shape writes to more pixels.

The steady numbers per leaf, meaning share, colour and place, were sound, and none of their settings mattered. The loss was in turning them back into pixels. That pointed at a different resolve: keep this frame's exact winners for the layout, and take only the colour and the share from the leaf's history.

## This frame's layout with the table's colour

I wrote down a prediction first and then built the trial. With `CC_LEAF_HISTORY_EXACT=1` no leaf is drawn as a blob. A pixel that a small leaf holds this frame takes that leaf's steady colour from the table, and every other pixel is untouched. With `=2` the leaf fills only its steady share of the pixel, and the rest is the mean of what holds the eight pixels around it.

| | Predicted | Measured |
|---|---|---|
| Fine detail against off | 0 to -5 % | -1 % standing still, -3 % walking |
| Flicker in small-leaf pixels, camera motion taken out | 5 to 20 % lower | 10 to 13 % lower |
| Flicker by the usual measure | 0 to 5 % lower | 2 to 4 % lower |
| Cost | about +1 ms | +1.35 ms |
| With the share: the blur comes back | yes | yes, -16 % standing still |

Standing still, fine detail in the far-canopy crop (off is 12.57 here, squares 10.12): the steady-colour trial gives 12.41, which is -1 %, and colour by share gives 10.61, which is -16 %. While walking, flips in small-leaf pixels fall by 10 to 13 % for the steady colour and by 20 to 33 % with the share. Squares with the own-colour fill had given 38 to 58 %.

![The far canopy at 3x: off, squares, and the exact-layout trial with and without the share](/images/2026-11-27-leaf-history/still-off-squares-exact-layout.jpg "A still of the far canopy at 3x. Top: off, and leaf history as built (squares). Bottom: exact layout with the steady colour, and with the steady colour by share.")

### Why seven eighths of the flicker is which leaf wins

This is the main result of the day. With the layout left alone and every small leaf's colour made steady, 10 to 13 % of the flips go. So about an eighth of the flicker came from the same leaf being shaded differently from frame to frame. The other seven eighths is which leaf wins the pixel, and no steady colour can change that. This matches [the winner measurement](/posts/2026-11-26-coverage-culling/), where per-frame winners were measured directly: a far plant pixel keeps its triangle 25 to 41 % of the time.

The share does not help much either. Filling by share is softer than the blobs with the own-colour fill (-12 to -18 % against -11 to -15 %) and removes about half as much flicker (-20 to -33 % against -38 to -58 %). The rest of the pixel has to come from somewhere steady, and its neighbours are only a blur.

The table holds each leaf's steady numbers, but the layout comes from one winner per pixel. Nothing in it says how the leaves share this pixel this frame. Being sharp and steady at once needs more than one answer per pixel. That is what visibility samples provide, and they were the only change so far that improved detail and flicker together.

The cost was +1.35 ms (9.50 / 9.51 ms off, 10.83 / 10.88 ms for the plain trial), against +1.9 ms with blobs. Drawing the leaves was a third of the cost, because the step still visits all four million slots. The 129 tests pass with the feature off, and stills keep their brightness in both settings.

## Results and open issues

- Leaf history as a way to turn a table into pixels is closed. Both ways are measured: blobs are steady and soft, and this frame's layout is sharp and flickers. The trial stays behind its switch, off by default.
- Per-leaf numbers are reliable. The table is useful as a source of colour for a sample, not as a replacement for the layout.
- The next step was to combine the two prototypes: several visibility samples per pixel, each coloured from its own leaf's table entry. [The next post](/posts/2026-11-27-the-join/) describes it.
- Limits of the prototype: the switch is an environment variable and no automated test turns it on, a leaf's key uses its plant's place so a plant that moves as a whole loses its history, and the table is a fixed size. It was run only at native resolution.
