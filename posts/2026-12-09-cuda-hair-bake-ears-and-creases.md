---
title: Hair off the ears, creasing skin, and a skin fit that failed
date: 2026-12-09
order: 2
summary: Strands kept out of thin ears, wrinkle maps driven by skin strain, a CUDA hair bake with identical output, and a photo-fitted skin that failed.
topics: hair, gpu
cover: /images/2026-12-09-cuda-hair-bake-ears-and-creases/cover-frown-creased.jpg
---

Four smaller problems on Mara's head were left after [the reference renderer work](/posts/2026-12-09-cuda-reference-renderer/). Strands still passed through her ears when her head tilted. Her face moved with expressions but never creased, which reads as rubber. The hair's light bake took ten seconds on the CPU. And I wanted to know whether her skin colour could be fitted to the reference photographs by an optimiser instead of painted by eye.

The first three worked and the fourth failed its own check. The earlier posts on this character are [the character tool](/posts/2026-12-02-character-tool/), [the hair engine](/posts/2026-12-07-hair-engine/) and [hair that falls](/posts/2026-12-08-hair-that-falls/).

> **In short**
>
> - **Goal:** no hair through the ears, skin that folds with expressions, a faster hair bake, and a skin colour solved from photographs.
> - **Approach:** shorter strand segments and finer collision fields at thin parts, wrinkle maps whose strength follows the strain of the morph targets, and a CUDA version of the bake that gives the same bits.
> - **What worked:** strand segments through the body in the tilted pose fell from 222 to 16, and the bake's depths went from 5.6 s to 0.43 s.
> - **What did not:** the photo-fitted skin looked 18 to 45 % better in its own model, and only about 5 % better from the front and no better turned.
> - **Result:** expression wrinkles cost at most 0.02 ms, and the fitted skin is unused.

![A frown with the wrinkle map on](/images/2026-12-09-cuda-hair-bake-ears-and-creases/cover-frown-creased.jpg "A frown with the wrinkle map on: lines across the root of the nose and over the inner brows, and down from the corners of the mouth.")

## Why strands cut through a thin rim

With her head tilted, 222 strand segments passed through Mara's body as drawn, almost all at the ears. The vertex shader reads a distance field of the body, in 1 cm cells, and pushes each strand vertex 4 mm out. An ear's rim is thin: its radius of curvature is 2.4 mm at the 25th percentile and 0.9 mm at the 1st. The shader keeps each vertex out but does not test the segment between two kept vertices, and a segment can cut a rim that both of its ends miss.

> **Background: keeping a polyline off a thin surface.** A strand is drawn as straight segments between vertices, and pushing the vertices out of a solid works only when the segments are short compared with the solid's features. If two vertices sit at distance R + g from the centre of a rim of radius R, the line between them is closest to the centre at its middle, and stays outside the rim only if its length L is at most 2·√(g² + 2Rg). With g of 4 mm and R of 2.4 mm that is about 12 mm. The segments drawn at the ears were 12 to 28 mm long.

![A chord between two kept vertices cutting a thin rim](/images/2026-12-09-cuda-hair-bake-ears-and-creases/chord-over-rim.svg "Both ends of the chord are g outside the rim, and the chord still passes through it.")

I measured each step by the count of segments through the body in the tilted pose:

| Step | Segments through the body |
|---|---|
| Before | 222 |
| Finer fields at thin parts | 191 |
| The builder draws shorter segments there | 39 |
| A wider gap inside a thin part's field | 21 |
| Guide strands' segments tested at their middles | 18 |
| A fairer leave-out for the triangle budget | 21 |
| A sunk vertex leaves toward its groomed place | 16 |

- **Finer fields at thin parts.** Where a probe 1.5 mm under a body triangle does not read as inside, the place is thin and gets its own field of 2 mm cells. Mara has four, at the ears.
- **Shorter segments.** The builder finds the thin parts first, so the work curves are 5 mm apart there and the drawn segments at most 10 mm. A segment can only split at a work point, which is why the order matters.
- **A fairer leave-out.** The hair has a triangle budget, so some strands are dropped. Instead of random dropping I drop the strands whose going leaves the fewest others alone in their 2 mm cell. That cost 258 of 29,567 strands, 0.87 %, and kept the lone-strand measure at 0.0092 against a limit of 0.012 (random dropping: 0.0123).

The last 21 were 5 mm segments drawn 11 to 24 mm long whose two vertices had been pushed 4 to 10 mm in nearly opposite directions, because each had been put out of its nearest face. For vertices on either side of the ear's middle, those faces are opposite sides of the ear, and the segment between them goes through it. The field itself was right within 0.1 mm. In a thin part's field, a vertex whose nearest face points away from its groomed place now leaves toward that place, never past it, blended in as the cosine between slope and push goes from 0 to -0.3. An either-or switch put the packed and plain fields 10.5 mm apart where the blend gives 0.09 mm.

The tilted pose now has 16, against a limit of 246 per clip. The 16 left are chords over cloth and scalp that no push touches, and a few at a rim.

## Skin that creases

A simulated skin shell cannot make 1 to 2 mm folds on this mesh, so the folds are a texture and the expression decides how much of it shows.

> **Background: wrinkle maps.** A normal map stores a surface direction per texel, so a texture can fake relief that the mesh does not have. A wrinkle system decides how visible each fold is. The simplest blends a region's map in by hand, one mask per region. A better rule uses the mesh's own deformation: skin that is pressed together folds and skin that is stretched flattens. Strain measures this, as how much a small patch of surface has changed in length in each direction compared with its rest shape.

For each of Mara's 34 expression morph targets and each vertex, I compute the Green strain in the vertex's own tangent frame, area-weighted over its triangles, once at load. Each frame the morph blend adds these by the target weights, and the vertex shader passes the result on, only for skin that has a wrinkle map.

A tool run at the end of every full build builds the map. Where the expressions press the skin together (the most negative principal strain over 3 %), it traces fold lines across the pressing, spaced as skin of that region buckles, cuts their depths into a height field over the face's part of the UV layout and writes one tangent-space normal map of 2048 by 2048. Folds exist only in regions set from the face's landmarks, such as forehead, between the brows, crow's feet, nose bridge, round the lips, chin, smile line and neck. Without it a smile hatched the cheeks.

In the pixel shader there is one extra texture fetch. The fold's slope gives the direction d across it, and the strain across it, −dᵀEd, says how hard the current expression presses the fold shut. The fold shows from 1.5 % to 10 % of that pressing, times a strength. So the forehead lines come with a raised brow, the frown's lines with a frown and crow's feet with a smile, from one map and with no mask per region.

![A frown with the wrinkle map off and on](/images/2026-12-09-cuda-hair-bake-ears-and-creases/cu7_frown.jpg "A frown, with the wrinkle map off (left) and on (right). Lines appear across the nose's root and over the inner brows, and down from the mouth's corners.")

A single map traced from the summed pressing of all 34 expressions could not start a frown line, because between the brows a frown presses diagonally and raised brows press across it. Expressions that press along a place's summed direction now fold it along one set of lines and those pressing across it lay a second set. An ellipse from the mouth's corners fades folds out on the lips, which a smile also presses.

Two bugs turned up. The glTF splits a vertex wherever its normal differs, so her face counted as 630 islands and the map kept only the brows; islands are now found on vertices welded by position and UV. And the map took 224 s until I splatted each fold sample over its own window with a separable Gaussian, which takes 17 s.

![A smile with the wrinkle map off and on](/images/2026-12-09-cuda-hair-bake-ears-and-creases/cu7_smile.jpg "A smile, with the wrinkle map off (left) and on (right). Folds run from beside the nose's wings round the mouth's corners.")

I checked where it creases against FACS, the standard catalogue of facial action units: a smile creases the nasolabial folds, a frown the root of the nose and inner brows, raised brows the whole forehead. The squint morph moves nothing 10 mm beside the eye's corner, so a smile has no crow's feet until I author a cheek-raiser morph. On the test scene with a smile held, the map's cost is at most 0.02 ms, inside the spread of the runs: 2.33 ms close up and 0.60 ms at 3 m with full strength, 2.33 and 0.58 with none.

## The hair bake on the GPU

Each hair vertex stores how much hair lies between it and a distant light, counted along 48 directions strand by strand and fitted to four numbers (see [the hair engine post](/posts/2026-12-07-hair-engine/)). When the editor imports Mara, that bake now runs in CUDA, in a small library that the game never loads. The aim was speed with no change in output, so the test is exactness. I used the CUDA intrinsics that round as IEEE 754 specifies, so the compiler cannot fuse a multiply and an add into one rounding that would differ from the CPU in the last bit. A test compares the two on a test groom and on Mara: 0 of 50,004,960 depths differ. The depths took 5.6 s on the CPU and take 0.43 s on the GPU, and the whole bake went from 10.3 s to 5.1 s.

## A skin fit that failed

Every skin colour so far was painted by hand or fitted by eye. A fit could take the photographs' light out of her skin and leave its colour, though it might fail on flash-lit JPEGs.

> **Background: inverse rendering of a face.** A photograph records the product of the surface's albedo and the light that fell on it, so recovering the albedo means estimating the light at the same time. A smooth light can be written as nine spherical-harmonic coefficients per colour channel. The problem is under-determined when the photographs say little about the light: a flash beside the lens shades a face almost flat, and an error in the light is absorbed by the albedo.

The fit used Adam, a gradient-descent method with per-parameter step sizes, in CUDA with a numpy twin. For each photograph it fitted a nine-term light per channel, a sheen strength and a tone curve, which I held at 2.2 because free it traded with the light's brightness. For each texel of a 512 by 512 grid over the head it fitted the log of the albedo and of the specular strength, from the six reference photographs blurred by 1 mm. The regularisers acted on the change from today's maps: smoothness, a pull to no change where the photographs say little, and a weak left-right symmetry.

The first check left one photograph out, fitted on the other five and compared with today's maps. The fit looked 18 to 45 % better, with the albedo moving only between ×0.91 and ×1.11. That check is inside the fit's own model. The one that matters is the engine's renderer, so I rendered Mara from the front and turned 33° under window lighting and under a flash-like light, and compared each render with the matching photograph by facial region. Under the flash, the error in log brightness (lower is better) went from 0.229 to 0.215 from the front and from 0.191 to 0.182 with the hair tied back. Turned, it went only from 0.243 to 0.240, and with the hair tied back it got worse, from 0.273 to 0.276. In words, the fitted skin paled the cheeks a little from the front and did no better from the side.

The check asks for better, not better from one side, so it failed and I do not use the layer. The fit's own model said 18 to 45 %, and little of that survives the real renderer, whose subsurface light, two specular lobes and shadows the model does not have. Where the photographs cannot separate skin colour from light, the albedo takes up what the simple model misses, though I cannot prove that cause. A capture with light from several directions, RAW files and a grey card would be the way forward, and the fit, its tests and the optional layer are kept for it.
