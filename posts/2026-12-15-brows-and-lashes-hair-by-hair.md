---
title: Drawing hairs thinner than a pixel, for brows and lashes
date: 2026-12-15
order: 2
summary: Brow hairs thinner than a pixel speckled and shimmered. Drawing each as a ribbon with real coverage fixed it, and lashes regrown in clumps use it.
topics: faces, hair
cover: /images/2026-12-15-brows-and-lashes-hair-by-hair/cover.svg
---

The brows and lashes are the finest geometry on Mara. A brow hair is 0.05 to 0.2 mm across. At the distance of a portrait that is about a third of a pixel, and at game distance it is less. My brows looked dotted, and the dots shimmered when the camera moved. At game distance a hair thinner than a pixel, drawn as plain triangles, was either a full dark pixel or missing.

This post covers how I changed the drawing of such hairs, and then how the lashes were regrown so that they look like hair. The first change fixes thin geometry, and the second uses it. It builds on the strand system in [the hair engine](/posts/2026-12-07-hair-engine/) and on [the eyelids rebuilt the same day](/posts/2026-12-15-eyelids-that-hold-together/).

> **In short**
>
> - **Goal:** brows and lashes that are steady in motion and look like hair, not dots and spikes.
> - **Approach:** draw each hair as a camera-facing ribbon at least a pixel wide, and darken each pixel by the share the true hair would cover. Regrow the lashes as clumps of fine hairs.
> - **What worked:** true blending for the ribbons, which holds the covered share the same wherever a hair falls.
> - **What did not:** the head hair's dither steadied the raw picture, but after temporal anti-aliasing the brows shimmered as before.
> - **Result:** brow shimmer in the walking case fell from 1.59 to 1.10, and the lashes went from 172 spikes to 505 fine hairs at no measurable cost.

![A hair a fifth of a pixel wide drawn as a plain triangle and as a ribbon with coverage](/images/2026-12-15-brows-and-lashes-hair-by-hair/cover.svg "A hair a fifth of a pixel wide at two positions. A plain triangle is either a full pixel or nothing; a ribbon with coverage darkens the same total amount in both cases.")

## Why a thin hair flickers

A GPU turns a triangle into pixels by testing sample points. In the usual setup each pixel has one sample at its centre, and the pixel is shaded if the centre lies inside the triangle. The test is binary: a triangle's area does not matter, only whether it contains a centre.

Take a hair 0.2 pixel wide that runs vertically. If it passes through the centres of a column of pixels, every pixel in that column is shaded as a full pixel of hair, five times wider than the hair really is. If it passes between two columns of centres, no pixel is shaded and the hair disappears. As the camera moves by a fraction of a pixel the hair switches between the two states. This is aliasing, and for thin features it shows as dots, gaps and crawling.

There are two standard ways to handle geometry thinner than the sample grid. Multisampling takes several samples per pixel, so a hair gets a proportional share, but the share is quantised by the sample count, a hair thinner than one sample spacing is still missed in some positions, and eight samples cost memory and bandwidth over the whole frame for a feature that covers a few thousand pixels.

The other is coverage, which I chose. Make the hair wide enough to be hit, then reduce its strength to what the real hair would cover. The hair is drawn as a ribbon never narrower than a pixel, and each pixel it touches is darkened by the share of that pixel the true hair would occupy. A hair a fifth of a pixel wide is drawn one pixel wide at 20 % strength. If it falls between two pixel columns, it is drawn across both at 10 % each. The total darkness is the same wherever the hair lies and nothing is missed.

> **Background: dither or blending.** Coverage can be applied in two ways. With alpha blending the pixel is mixed with what is behind it by the coverage fraction, which needs correct draw order because blending is order-dependent. With an alpha test the pixel is kept or discarded, and to show 20 % the shader discards a random 80 % of pixels with a noise pattern that changes each frame, a dither. Temporal anti-aliasing then averages the frames and recovers the 20 %. Dither has no order problem, which is why my head hair uses it, but its result depends on the temporal averaging, which clamps and rejects history in places.

## How I built it

A lash is built as a tube and a brow hair as a flat ribbon, at real width. A new tool converts them in the finished mesh into the engine's strand ribbons, the kind the head hair uses. Each hair is a row of point pairs on either side of its middle line, with its side and radius in millimetres stored in the vertex colour. The vertex shader turns the ribbon to face the camera and widens it to a pixel if it is narrower, and passes a coverage value on. The middle lines, widths, bones and expressions are read from the built glTF. The result is 738 hairs and 8,756 triangles, against 8,814 before. A hair's radius cannot be 0, since a strand needs some width to be recognised as one, so tips are held at 0.002 mm and the widest hair is 0.499 mm.

My first version used the head hair's dither on these ribbons. It steadied the raw picture, but after temporal anti-aliasing the brows shimmered as much as before. I replaced it with true blending, and the ribbons are now drawn after the skin's light scatter, over the finished skin. They are also drawn in the shadow pass, turned to the light. Without that, the lashes' soft shadow on the nose almost vanished, because a ribbon seen edge-on from the light has no area.

I wanted a test that does not depend on how a picture looks. An engine test draws hairs a fifth of a pixel wide at different positions between the pixels and measures how much of the image each hides. With ribbons the amount is the same wherever the hair falls, to a spread of 0.1 %. The same hairs as plain triangles swing from nothing to everything.

I measured the brows' shimmer in the hallway after temporal anti-aliasing, where a lower number is steadier:

| Case | Before | After |
|---|---|---|
| Standing | 0.62 | 0.41 |
| 67 % render scale | 0.45 | 0.32 |
| Walking | 1.59 | 1.10 |

At the scale of the reference photographs, the brow's contrast with the skin went from 53 to 54 L to 46 L, where the photographs have 45 to 49. The brow's top edge, measured from 20 % to 80 % of the transition, went from 2.3 to 2.8 mm (photographs 3.3 to 3.6), and the bottom edge from 2.5 to 2.1 mm (photographs 2.6 to 3.0). Close-up cost went from 2.11 to 2.13 ms against a limit of 2.4.

One check now reads fail. In the walking case my temporal check compares the flashes left after temporal anti-aliasing with those before it, with a limit of 0.3, and it now reads 0.32 where it read 0.28. The flashes left are the same, 0.219 %. The raw picture has fewer flashes (0.79 % down to 0.69 %), so the ratio rose because the denominator fell. I left the limit alone. The check should judge the flashes left and not only the ratio.

## Lashes grown in clumps

My lashes were long black spikes standing one by one, and some of them crossed. In the reference photographs they are fine hairs that gather into 15 to 20 soft points along each lid, dark at the root, with a shorter lower row.

![Lashes before and after as clumps](/images/2026-12-15-brows-and-lashes-hair-by-hair/lashes.svg "A schematic of the change: separate thick spikes before, clumps of fine hairs with loose hairs between them after.")

Lashes grow from a row of follicles along the lid's edge. Neighbouring hairs are close at the root and lean on one another, and moisture, oil and mascara bind several together. A group becomes one soft point, a clump, whose hairs spread slightly at the root and meet near the tip, with a few loose hairs between clumps. The result has a rhythm of 15 to 20 points, where evenly spaced single spikes look like a comb.

I regrew the lashes from only the line of the lid's edge. Each upper lid has about 160 hairs in 18 clumps and each lower lid about 90 in 20, with loose hairs between, 505 in all against 172. The hairs are 0.10 mm across on the upper lid and 0.07 mm on the lower, down to a fine tip. I had planned 0.06 to 0.07 mm for the upper lid, but at that width the row was paler than the photographs, which show mascara, so I kept 0.10. The lower row is 60 % as long as the upper. A hair now lightens toward its tip, using a setting the engine already had.

A lash must stay on the lid whatever the lid does. The roots sit in the lid's edge, and every expression is checked against the skin in its full pose. I count the hairs more than 0.1 mm inside the skin on the left eye. With the eyes wide open the first version had 62 and the final has 0. With the eyes shut there were 21 and now there are 3, at most 0.25 mm deep. A shut lid's lashes now hang down. The first version had lashes flying up her left temple when the eye shut: they followed the outer corner of that lid, which slips behind the seam in a blink. They now follow the other eye's movement there.

Compared with the photographs under flash, in L at 1, 2 and 3 mm above the lid (lower is darker):

| | 1 mm | 2 mm | 3 mm |
|---|---|---|---|
| Mine, upper | 15 | 12 | 10 |
| Front photograph | 18 | 14 | 9 |
| Close-up photograph | 11 | 13 | 10 |
| Mine, lower | 10 | 11 | 12 |
| Front photograph, lower | 10 | 11 | 10 |

Strokes per centimetre, 1 to 3 mm below the lower lid, are 5.1, 5.3 and 4.7 against 5.2, 4.8 and 4.6 in the front photograph.

## Results

- **Steady brows.** Shimmer fell by about a third in every case, and the covered share no longer depends on where a hair falls.
- **Lashes that read as hair.** 505 fine hairs in clumps replace 172 spikes, and they stay on the lids from open to shut.
- **Cost.** Close up the cost is 2.10 ms, against 2.13 ms before and a limit of 2.4 ms, although the lashes went from 3,096 to 7,070 triangles. There are no frame spikes in the woods walks.

Not as planned: the upper hairs are 0.10 mm wide and not thinner, and the lashes have more than twice the triangles where I had planned none more. Halfway through a blink a few roots at the left outer corner still sit up to 0.4 mm deep in the skin, and the walking check still needs to judge the flashes left.
