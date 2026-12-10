---
title: The hair bake on the GPU, hair off the ears, creasing skin and a skin fit that failed
date: 2026-12-09
order: 2
summary: I move the hair's light bake to CUDA with identical output, keep strands out of the ears, add expression-driven wrinkle maps, and record a photo-fitted skin that failed its check.
tags: materials, animation, tools
cover: /images/2026-12-09-cuda-hair-bake-ears-and-creases/cover-frown-creased.jpg
---

The [first post of the day](/posts/2026-12-09-cuda-reference-renderer/) covered the reference renderer and the compare. This post covers the rest of Track CU's main steps: the hair's light bake on the GPU (CU5), hair kept off the ears (CU6), skin that creases with an expression (CU7), and a trial that fitted Mara's skin to the reference photographs (CU4). The last one failed its own check, and I did not use it. The earlier posts on this character are [the character tool](/posts/2026-12-02-character-tool/), [the hair engine](/posts/2026-12-07-hair-engine/) and [hair that falls](/posts/2026-12-08-hair-that-falls/).

The work is on the branch `characters/photoreal`. It is not merged to master and not pushed.

## The hair's light bake on the GPU

In [the hair engine post](/posts/2026-12-07-hair-engine/) I described how each hair vertex gets a precomputed measure of how much hair lies between it and a distant light. The importer counts the hair along 48 directions per vertex, strand by strand (`DeepOpacity` in `HairGroom.cpp`), and fits the result to four numbers packed into the vertex colour.

The bake now runs in CUDA when the editor or the MCP server imports Mara, in a small library, `CCGpuBakes.dll`, that the game never loads. The aim was speed with no change in output, so the test is exactness:

- **Same bits as the CPU.** I used the CUDA intrinsics that round as IEEE 754 specifies, so the compiler cannot fuse a multiply and an add into one rounding, which would differ from the CPU in the last bit. The CPU sorts stably, so the GPU uses a stable radix sort. The cooked mesh is identical whichever one baked it. `HairBakeGpuTests` compares the two on a test groom and on Mara: 0 of 50,004,960 depths differ.
- **Time.** On Mara the depths took 5.6 s on the CPU and take 0.43 s on the GPU. The whole bake went from 10.3 s to 5.1 s.
- **No idle context.** Each bake opens its own CUDA context and resets the device afterwards, so the editor holds no video memory beside DX12.

## Hair kept off the ears

### The problem

With her head tilted (the `IdleTilt` pose), 222 strand segments passed through Mara's body as drawn, almost all at the ears. The vertex shader reads a distance field of the body, in 1 cm cells, to push each strand vertex 4 mm out. An ear's rim is thin: its radius of curvature is 2.4 mm at the 25th percentile and 0.9 mm at the 1st. The shader keeps each vertex out but does not test the segment between two kept vertices, and a segment can cut a rim that both of its ends miss.

> **Background: keeping a polyline off a thin surface.** A strand is drawn as straight segments between its vertices, and pushing the vertices out of a solid works only when the segments are short compared with the solid's features. If two vertices sit at distance R + g from the centre of a rim of radius R, the line between them is closest to the centre at its middle, and stays outside the rim only if its length L satisfies L <= 2 sqrt(g^2 + 2 R g). With g of 4 mm and R of 2.4 mm that is about 12 mm. The segments drawn at the ears were 12 to 28 mm long.

![A chord between two kept vertices cutting a thin rim](/images/2026-12-09-cuda-hair-bake-ears-and-creases/chord-over-rim.svg "Both ends of the chord are g outside the rim, and the chord still passes through it.")

### What I did, measured on the IdleTilt count

| Step | Strands kept out |
|---|---|
| before | 222 |
| finer fields at thin parts | 191 |
| the builder draws shorter segments there | 39 |
| a wider gap inside a thin part's field | 21 |
| the guide strands' segments tested at their middles | 18 |
| a fairer leave-out for the triangle budget | 21 |
| a sunk vertex leaves toward its groomed place | 16 |

- **Finer fields at thin parts.** Where a probe 1.5 mm under a body triangle near the groom does not read as inside, the place is thin and gets its own field of 2 mm cells (`BuildThinFields`), four on Mara, all at the ears.
- **Shorter segments.** The builder finds the thin parts first, so the work curves are 5 mm apart there and the drawn segments at most 10 mm. A segment can only split at a work point, which is why the order matters.
- **A wider gap.** A thin part's field uses 7 mm and everything else keeps 4 mm, only for hair posed nearer than it was groomed. 9 mm gave 17 and 7 mm gives 18 while moving less hair.
- **The guides' segments.** Where a guide segment may meet a thin part's field, its middle is sampled and both ends go out if it is inside, because strands follow their guide's chord. It cost nothing measurable.
- **The leave-out.** The hair has a triangle budget, so some strands are dropped. I changed random dropping to dropping the strands whose going leaves the fewest others alone in their 2 mm cell . That cost 258 of 29,567 strands, 0.87 %, and kept the lone-strand measure at 0.0092 against a limit of 0.012 (random: 0.0123).
- **The scalp showed through.** That rule took whole patches of the crown, so no 4 mm patch may now give up more than 1.5 times its share, rounded at random by the fraction.

### The last 21

Printing the 21 that remained showed what the sagitta rule could not reach. They were 5 mm segments drawn 11 to 24 mm long whose two vertices had been pushed 4 to 10 mm in nearly opposite directions, because each vertex had been put out of its nearest face. For two vertices on either side of the ear's middle, the nearest faces are opposite sides of the ear, and the segment between them goes through it. The field itself was right, within 0.1 mm.

In a thin part's field, a vertex whose nearest face points away from its groomed place now leaves toward that place, in steps of at most four, and never past the groomed place, which is clear by construction. The choice is blended in as the cosine between the slope and the push goes from 0 to -0.3, because an either-or switch put the packed and plain fields 10.5 mm apart where the blend gives 0.09 mm. IdleTilt went from 21 to 16, with 3 in Idle, 4 in IdleShift and 20 in IdleGuarded, against a limit of 246 per clip. The 16 left are chords over cloth and scalp that no push touches, and a few at a rim. It costs nothing measurable.

### Trials I measured and did not build

**Contact between locks during the fall.** Past 5 cm from the roots, 1.9 % of the locks' segments (1,313 of 69,092) pass within two radii of another lock at an angle over 30 degrees. Contact would move each by at most 1.4 mm, against 19 mm of hair depth, and the drawn strands' crossing measure is already 0.19 % of cells (limit 0.6 %). A contact solve would change nothing a picture or a measure shows.

**An Ultra hair setting.** With a trial setting I grew 57,947 and 95,066 strands, and the hair checks held. On the 4070 at 1440p the character cost 2.33 ms close up and 0.59 ms at 3 m with the default 29,309 strands, 3.88 and 0.71 with 57,947, and 6.19 and 0.89 with 95,066. A 60,000-strand setting would cost +1.55 ms close up, and 100,000 is not worth +3.9 ms. I did not add it to the graphics menu, since it is a runtime cost and the game would have to ship a second groom.

## Skin that creases

A face that smiles without creasing reads as rubber. A simulated skin shell cannot make 1 to 2 mm folds on this mesh, so the folds are a texture and the expression decides how much of it shows.

> **Background: wrinkle maps.** A normal map stores a surface direction per texel, so a texture can fake fine relief that the mesh does not have. A wrinkle system decides how visible each fold is. The simplest blends a region's map in by hand, one mask per region. A better rule uses the mesh's own deformation: skin that is pressed together folds and skin that is stretched flattens. Strain measures this, as how much a small patch of surface has changed in length in each direction compared with its rest shape.

### Strain, the map and the shader

For each of Mara's 34 expression morph targets and each vertex, `MorphStrains` (`Engine/Renderer/MorphBlend.cpp`) computes the Green strain in the vertex's own tangent frame (tt, bb and tb), area-weighted over its triangles, once at load. Each frame the morph blend adds these by the target weights, and the vertex shader passes the result on, only for skin that has a wrinkle map.

`Tools/AssetAuthoring/skin_wrinkles.py` runs at the end of every full build. Where the expressions press the skin together (the most negative principal strain over 3 %), it traces fold lines across the pressing, spaced as skin of that region buckles. It cuts their depths into a height field over the face's part of the UV layout and writes one tangent-space normal map, 2048 by 2048 (BC5 in the engine). Folds exist only in regions set from the face's landmarks (forehead, between the brows, crow's feet, under the eyes, nose bridge, round the lips, chin, smile line, neck). Without that limit a smile hatched the cheeks.

In the pixel shader (`SkinWrinkles` in `Character.hlsli`) there is one extra texture fetch. The fold's slope gives the direction d across it. The strain across it, `-d^T E d`, says how hard the current expression presses the fold shut, and the fold shows from 1.5 % to 10 % of that pressing (a smoothstep), times the strength. So the forehead lines come with a raised brow, the frown's lines with a frown and crow's feet with a smile, from one map and with no mask per region.

![A frown, with the wrinkle map off (left) and on (right)](/images/2026-12-09-cuda-hair-bake-ears-and-creases/cu7_frown.jpg "A frown, with the wrinkle map off (left) and on (right). Lines appear across the nose's root and over the inner brows, and down from the mouth's corners.")

### Two families, and the lips

The first map traced one family of lines along the summed pressing of all 34 expressions. Between the brows the frown presses diagonally and the raised brows press across it, so the sum pressed both ways alike and no line could start. Now the expressions that press within 45 degrees of a place's summed direction fold it along one set of lines, and those pressing across it lay a second set, a whole spacing off the first. A smile also presses the lower lip, and the first map put lines on its red, so an ellipse from the mouth's corners now fades the folds out there.

Two bugs turned up on Mara. The glTF splits a vertex wherever its normal differs, so her face, one chart in UV, counted as 630 islands and the map kept only the brows; islands are now found on vertices welded by position and UV. And the map took 224 s until I splatted every fold sample over its own window with a separable Gaussian, which takes 17 s for the same map.

![A smile, with the wrinkle map off (left) and on (right)](/images/2026-12-09-cuda-hair-bake-ears-and-creases/cu7_smile.jpg "A smile, with the wrinkle map off (left) and on (right). Folds run from beside the nose's wings round the mouth's corners.")

![Raised brows, with the wrinkle map off (left) and on (right)](/images/2026-12-09-cuda-hair-bake-ears-and-creases/cu7_browraise.jpg "Raised brows, with the wrinkle map off (left) and on (right), with horizontal forehead lines.")

### Where it creases

I checked the map against FACS, the standard catalogue of facial action units. A smile (AU12 and AU6) creases the nasolabial folds, a frown (AU4 and AU15) the nose's root, the inner brows and the lines down from the mouth's corners, raised brows (AU1 and AU2) the whole width of the forehead, a sneer (AU9) the nose's bridge, and a pucker (AU18) the lips' sides.

Two limits come from the morphs. MakeHuman's squint morph moves the lids and nothing 10 mm beside the eye's corner, so a smile has no crow's feet until I author a cheek-raiser (AU6) morph. The regions are already in the map. The brow-down unit presses the glabella diagonally, so a frown gives no vertical lines between the brows. On the lookdev scene with a smile held, the map's cost is at most 0.02 ms, inside the spread of the runs (2.33 ms close up and 0.60 ms at 3 m with `wrinkleStrength` 1, 2.33 and 0.58 with 0).

## A skin fit to the photographs, built and not used

Every skin colour so far was painted by hand or fitted by eye. A fit could take the photographs' light out of her skin and leave its colour. The plan warned that this might fail on the photographs I have, which are flash-lit JPEGs.

> **Background: inverse rendering of a face.** A photograph records the product of the surface's albedo and the light that fell on it, so recovering the albedo means estimating the light at the same time. A low-frequency light can be written as spherical harmonics: nine coefficients per colour channel describe the light arriving from every direction, smoothly, and the colour channels carry the white balance. The fit adjusts every photograph's light and every skin texel's albedo until the model's pixels match the photographs'. It is under-determined when the photographs say little about the light: a flash beside the lens shades a face almost flat, and an error in the light is absorbed by the albedo.

### What I built

The fit is Adam, a gradient-descent method with per-parameter step sizes, in CUDA (`Tools/GpuWorker/SkinFit.cu`) with a numpy twin. Per photograph it fits a nine-term light per channel, a sheen strength and a tone curve, which I held at 2.2 because left free it traded with the light's brightness and wandered from 0.65 to 2.0. Per texel it fits the log of the albedo and of the specular strength, on a 512 by 512 grid over the head's UV. The data is the six reference photographs, seen through the face solve's cameras and blurred by 1 mm. The regularisers act on the change from today's maps, not on the maps: smoothness, a pull to no change where the photographs say little, and a weak left-right symmetry. A character spec field, `skin.photoFit`, lays a fit's ratios over the painted albedo and sheen, and is off by default.

Three bugs showed up, each covered by a test now: a missing gradient where the light is held at its floor, so its derivatives were wrong on the real data (-121 against -32 by finite differences); the GPU reading the wrong copy of the texels on every second step; and regularisers that smoothed the maps and not the change, so the lips and brows faded where no photograph looked.

### The check

The plan's check is to leave one photograph out: fit on five, fit only the left-out photograph's light with the skin held, and compare its prediction with the same fit on today's maps. The mean misfit per channel, in the photograph's 0 to 1:

| Left out | Fitted | Today | Better |
|---|---|---|---|
| front | 0.0248 | 0.0308 | 19 % |
| side 50° | 0.0265 | 0.0422 | 37 % |
| three-quarter 33° | 0.0187 | 0.0339 | 45 % |
| profile 90° | 0.0333 | 0.0432 | 23 % |
| front, hair back | 0.0251 | 0.0305 | 18 % |
| three-quarter, hair back | 0.0214 | 0.0350 | 39 % |

The fit moved the albedo by x0.91 to x1.11 (1st to 99th percentile) and the specular strength by under 0.5 %. That check is inside the fit's own model. The one that matters is the engine's renderer. I did a full build with the layer at strength 1, rendered Mara from the front and at a 33 degree turn under the window lookdev's lights and under a flash (a key 5 cm over the lens), and compared each render with the matching photograph by region. MediaPipe finds the same landmarks on both, and each patch is divided by the face's mean to remove exposure and white balance. The measure is the rms of the log difference, lower being better. Under the flash the rms went from 0.229 to 0.215 from the front and from 0.191 to 0.182 with the hair tied back, but from 0.243 to 0.240 turned and from 0.273 to 0.276 turned with the hair tied back. Under the lookdev lights it went from 0.167 to 0.158 and from 0.164 to 0.164 from the front, and from 0.196 to 0.196 and from 0.188 to 0.198 turned.

![Today's skin and the photo-fitted skin, from the front](/images/2026-12-09-cuda-hair-bake-ears-and-creases/cu4_front.jpg "Today's skin (left) and the photo-fitted skin (right) under a flash-like light, from the front. The fit pales the cheeks a little.")

![Today's skin and the photo-fitted skin, turned 33 degrees](/images/2026-12-09-cuda-hair-bake-ears-and-creases/cu4_tq.jpg "The same pair turned 33 degrees. Both are my engine renders.")

### Why it failed

The front views improve by 4 to 6 %. The three-quarter views do not improve and their colour gets slightly worse (the colour alone under the flash went from 0.160 to 0.163 and from 0.174 to 0.177 turned). The plan asks for better, not better from one side, so the check fails and I do not use the layer.

The fit's own model said 18 to 45 % better, and little of that survives the real renderer, whose subsurface light, two specular lobes and shadows the model does not have. Where the photographs cannot tell skin colour from their light, the albedo takes up what the simple model misses. I cannot prove that cause from these photographs. The way forward is a capture set with light from several directions, RAW files and a grey card. The fit, its tests and the layer are kept for it, and the fitted maps stay in `Saved/`, not in git.

## Open

- **Decisions I have left open:** ray-traced close-up shadows, a learned correction for the hair, an Ultra hair setting, `shadow.closeUpBothFaces` and the capture set for the skin fit.
- **Crow's feet** need a cheek-raiser morph.
- **Checks.** `ctest` passed 137 of 137 in Release. A full build took 183 s and a hair-only build 96 s. The character costs 2.33 ms close up and 0.59 ms at 3 m, as before these steps.
