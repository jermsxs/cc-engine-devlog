---
title: Brows and lashes drawn hair by hair, and lashes grown in clumps
date: 2026-12-15
order: 2
summary: Brow hairs thinner than a pixel speckled and shimmered, so I draw each as a camera-facing ribbon that covers a pixel by its real share, and I regrew the lashes as clumps of fine hairs.
tags: renderer, assets, materials
cover: /images/2026-12-15-brows-and-lashes-hair-by-hair/cover.svg
---

The brows and lashes are the finest geometry on Mara. A brow hair is 0.05 to 0.2 mm across. At the distance of a portrait that is about a third of a pixel, and at game distance it is less. The same day that I rebuilt [the eyelids](/posts/2026-12-15-eyelids-that-hold-together/), I changed how these hairs are drawn and then how the lashes are made. The two changes belong together: the first fixes how a hair thinner than a pixel is rendered, and the second uses that fix to make lashes that look like hair.

The work is on the branch `characters/z7-sockets`. The character branches were merged to master on 2026-12-16, and nothing is pushed. The earlier posts on the hair explain the strand system that this builds on: [the hair engine](/posts/2026-12-07-hair-engine/), [strands as curves](/posts/2026-12-08-strands-as-curves/) and [rays through lashes and hair](/posts/2026-12-09-rays-through-lashes-and-hair/).

## The problem: a hair thinner than a pixel

![A hair a fifth of a pixel wide drawn as a plain triangle and as a ribbon with coverage](/images/2026-12-15-brows-and-lashes-hair-by-hair/cover.svg "A hair a fifth of a pixel wide, at two positions. A plain triangle is either a full pixel or nothing. A ribbon with coverage darkens the same total amount in both cases.")

My brows looked dotted, and the dots shimmered when the camera moved. I knew the cause before I measured it. At game distance a brow hair is thinner than a pixel, and drawn as plain triangles it was either a full dark pixel or missing.

### How a rasterizer decides which pixels a triangle covers

A GPU turns a triangle into pixels by testing sample points. In the usual setup each pixel has one sample at its centre, and the pixel is shaded if the centre lies inside the triangle. The test is binary. A triangle's area does not matter, only whether it contains a centre.

Take a hair that is 0.2 pixel wide and runs vertically. If it passes through the centres of a column of pixels, every pixel in that column is shaded as a full pixel of hair, five times wider than the hair really is. If it passes between two columns of centres, no pixel is shaded and the hair disappears. As the camera moves by a fraction of a pixel, the hair switches from one state to the other. This is aliasing, and for thin features it shows as dots, gaps and crawling.

### Two ways to reduce it

There are two standard ways to handle geometry that is thinner than the sample grid.

**More samples.** Multisampling takes several samples per pixel, so a thin hair gets a proportional share. The share is quantized by the sample count, and a hair thinner than one sample spacing is still missed in some positions. Eight samples cost memory and bandwidth over the whole frame, for a feature that covers a few thousand pixels.

**Coverage.** I instead make the hair wide enough to be hit and then reduce its strength to what the real hair would cover. The hair is drawn as a ribbon that is never narrower than a pixel, and each pixel it touches is darkened by the share of that pixel the true hair would occupy. A hair a fifth of a pixel wide is drawn one pixel wide at 20 % strength (the diagram's second row). If it falls between two pixel columns, it is drawn across both at 10 % each. The total darkness is the same wherever the hair lies, and nothing is missed.

### Alpha test, dither and blending

Coverage can be applied in two ways. With alpha blending, the pixel is mixed with what is behind it by the coverage fraction, in the usual way. This needs the draw order to be right, because blending is not commutative. With an alpha test, the pixel is either kept or discarded, and to represent 20 % the shader discards a random 80 % of the pixels, using a noise pattern that changes from frame to frame, a dither. Temporal anti-aliasing, TAA, then averages the frames and recovers the 20 %.

The dither has no order problem, which is why my head hair uses it. Its weakness is that the result depends on the TAA doing its averaging, and TAA clamps and rejects history in places.

## What I built

A hair is built as a tube for a lash and as a flat ribbon for a brow, at its real width. A new tool, `parts/facehair/as_strands`, converts them in the finished mesh into the engine's strand ribbons, the same kind of ribbon the head hair uses. Each hair is a row of point pairs on either side of its middle line, with its side and its radius in millimetres stored in the vertex colour. The vertex shader turns the ribbon to face the camera and widens it to a pixel if it is narrower, and a coverage value is passed on in an interpolant. The middle lines, widths, bones and expressions are read from the built glTF, so the tool runs after the step that widened the lashes' roots. The result is 738 hairs and 8,756 triangles, against 8,814 triangles before.

The tool's constants show how it keeps the real width: a hair's radius cannot be 0, since a strand has to have some width to be recognized as one, so a tip is held at 0.002 mm, and the widest is 0.499 mm.

### The first version used dither, and it did not work

The first version used the head hair's dither on these ribbons. It steadied the raw picture, but after TAA the brows shimmered as much as before. I replaced it with true blending, and the ribbons are now drawn after the skin's light scatter, over the finished skin. A new flag marks these hairs, so that the shader knows them as single hairs, where before they were known by a missing flag.

I draw them in the shadow pass as well, turned to the light. Without that, the lashes' soft shadow on the nose had almost gone, since a ribbon seen edge-on from the light has no area.

### A test that does not depend on the picture

I wanted a test that does not rely on how a picture looks. The engine test `SingleHairRenderTests` draws hairs a fifth of a pixel wide at different positions between the pixels and measures how much of the image each hides. With ribbons, the amount is the same wherever the hair falls, to a spread of 0.1 %. The same hairs as plain triangles swing from nothing to everything.

### Results

I measured the brows' shimmer in the hallway after TAA (a lower number is steadier):

| Case | Before | After |
|---|---|---|
| Standing | 0.62 | 0.41 |
| 67 % render scale | 0.45 | 0.32 |
| Walking | 1.59 | 1.10 |

At the scale of the reference photographs, the brow's contrast with the skin went from 53 to 54 L to 46 L, where the photographs have 45 to 49. The brow's top edge, measured from 20 % to 80 % of the transition, went from 2.3 to 2.8 mm (photographs 3.3 to 3.6), so the top is softer. The bottom edge got a little sharper, 2.5 to 2.1 mm (photographs 2.6 to 3.0).

The cost close up was 2.11 ms before and is 2.13 ms now, against a limit of 2.4. There are no frame spikes. I looked at both eyes open, shut and squinting, and the hairs ride the lids as before. 13 engine tests and the 6 new Python tests pass. A review found no real bug.

### One check now reads FAIL

`Check-TemporalArtifacts`, the walking case, compares the flashes left after TAA with those before it. The limit is 0.3 and it now reads 0.32, where it was 0.28. The flashes left are the same, 0.219 %. The raw picture has fewer flashes (0.79 % down to 0.69 %), so the ratio rose, since the denominator fell. I left the limit alone. The check should judge the flashes left, not only the ratio, and I wrote that down as a follow-up.

## New lashes

![Lashes before and after as clumps](/images/2026-12-15-brows-and-lashes-hair-by-hair/lashes.svg "A schematic of the change: separate thick spikes before, clumps of fine hairs with loose hairs between them after.")

With the ribbon drawing in place, I turned to the lashes themselves. My lashes were long black spikes, standing one by one, and some of them crossed. In the reference photographs they are fine hairs that gather into 15 to 20 soft points along each lid, dark at the root, with a shorter lower row.

### Why hair clumps

Lashes grow from a row of follicles along the lid's edge. Neighbouring hairs are close at the root and lean on one another, and moisture, oil and mascara bind several of them together. A group becomes one soft point, a clump, with its hairs spreading slightly at the root and meeting near the tip. Between the clumps there are a few loose hairs. The result is an edge that has a rhythm of 15 to 20 points, where evenly spaced single spikes look like a comb.

### How I grew them

The lashes are grown anew by `parts/facehair/lash_set`, which `as_strands` now runs. Only the line of the lid's edge is kept from the old set. Each upper lid has about 160 hairs in 18 clumps, and each lower lid about 90 in 20, with loose hairs between. That is 505 in all, against 172 before.

The hairs are finer. They are 0.10 mm across on the upper lid and 0.07 mm on the lower, down to a fine tip. The plan said 0.06 to 0.07 mm for the upper lid, but at that width the row was paler than the photographs, which show mascara, so I kept 0.10. The lower row is 60 % as long as the upper (the plan said 55 to 65 %).

A single hair now lightens toward its tip. The engine already had the setting, but no shader used it.

### Keeping them on the skin

A lash has to stay on the lid whatever the lid does. The roots sit in the lid's edge, and each expression is checked against the skin in that expression's full pose. I measure the hairs more than 0.1 mm inside the skin on the left eye. With the eyes opened wide the first version had 62, and the final has 0. With the eyes shut there were 21 and now there are 3, 0.25 mm at most. The first of these figures came from a review of my first version, and that is why each expression is now checked on its own and not only the open eye. A shut lid's lashes now hang down.

One bug lasted a while. The lashes that flew up her left temple when the eye shut came from the outer corner of that lid, which slips behind the seam in a blink, and the lashes followed it. They now follow the other eye's movement there.

### Results

I compared the darkness against the skin under flash, at 1, 2 and 3 mm above the lid:

| | 1 mm | 2 mm | 3 mm |
|---|---|---|---|
| Mine, upper | 15 | 12 | 10 |
| Front photograph | 18 | 14 | 9 |
| Close-up photograph | 11 | 13 | 10 |
| Mine, lower | 10 | 11 | 12 |
| Front photograph, lower | 10 | 11 | 10 |

The values are in L, the lightness of the Lab colour space, so a lower number is darker. The strokes per centimetre, 1 to 3 mm below the lower lid, are 5.1, 5.3 and 4.7 against 5.2, 4.8 and 4.6 in the front photograph.

The cost close up is 2.10 ms, against 2.13 ms before and the limit of 2.4 ms, although the lashes went from 3,096 to 7,070 triangles. There are no frame spikes in the woods walks. Ten engine tests and 15 Python tests pass. `Check-TemporalArtifacts` reads the same as before, including the walking case's known 0.32 against the limit of 0.3.

I looked at both eyes open, half shut, shut and wide, from the front, at 40 degrees and from the side, under both lights. I also looked at the first version in a squint.

## What did not go as planned

- The upper hairs are 0.10 mm wide, not 0.06 to 0.07 mm, because thinner hairs made the row paler than the photographs.
- The plan said no more triangles. The lashes have more than twice as many (7,070 against 3,096), and the brows are slightly fewer. The cost stayed within the limit.
- I did not measure the outer lid's brightness band, the older DQ15 figure, again.

## Open issues

- Halfway through a blink, a few roots at the left outer corner still sit up to 0.4 mm deep in the skin.
- The walking check should judge the flashes left after TAA, not only the ratio to the raw picture.
- The next step on the eyes is the eyeball's polish, followed by my own check of the whole face.
