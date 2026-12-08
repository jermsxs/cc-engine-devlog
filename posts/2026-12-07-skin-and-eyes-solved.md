---
title: Skin and eyes solved from the reference photographs
date: 2026-12-07
order: 2
summary: I measure Mara's skin and eyes at true scale against the reference photographs and solve the skin's layer amounts from response renders, instead of adjusting them by eye.
tags: materials, tools, assets
cover: /images/2026-12-07-skin-and-eyes-solved/close-up-after.jpg
---

The hair plan closed earlier the same day (see [the hair engine post](/posts/2026-12-07-hair-engine/)), and the face was next. Mara's face shape had been fitted to the reference photographs by measurement, and I described how in [the face solve post](/posts/2026-12-06-one-smooth-face-solve/). That left the surface. In a close-up the face read as a sculpted mesh: even colour, evenly smooth skin, and eyes that looked pasted in. I could not say which parts were wrong, so I wrote the same kind of measure for the surface that I had for the shape, and then fitted the settings to it.

The work is on the branch `characters/photoreal`, which is not merged to master and not pushed. I use only the two front reference photographs I already had. They show the face at 0.28 and 0.44 mm a pixel. That limit matters: it decides which questions the photographs can answer, and I come back to it at the end.

## Measuring skin at true scale

> **Background: detail has a scale.** A face has structure at several sizes. The sculpt holds centimetres. Relief such as the roll of a cheek or a lid's fold is a few millimetres. Pores are 0.1 to 0.3 mm across. A camera sees each of these only if a pixel is smaller than the feature. A portrait taken at 0.3 mm a pixel resolves millimetre-sized relief and gives a pore a fraction of a pixel, so a pore shows as a faint speck at most. A render shows the same limit. If I put pores into a render at their true size and then look at it at the same scale, they average away. A measure of skin has to be made at the scale of the picture it is compared with.

`skin_measure.py` puts nine skin patches and both eyes on the face using its landmarks, and cuts each one at 0.5 mm a pixel. The scale is taken from the distance between the pupils, so a photograph and a render at different distances are cut to the same size. For each patch it measures:

- luma, redness and yellowness detail, in four bands of 0.5, 1, 2 and 4 mm (the amplitude of the variation that a band-pass filter at that size keeps);
- the picture's own grain, measured on the plain wall behind the face and subtracted from the luma detail;
- glints, the bright specular points.

Subtracting the grain matters. Mara's render at 0.5 mm read 0.011 on the cheek and 0.009 on the wall, so nearly all of that detail was film grain from my own post-processing and not skin.

The first run, render against photographs, was clear. The render's luma detail was 0.28 of the photographs' at 0.5 mm, 0.46 at 1 mm, 0.60 at 2 mm and 0.86 at 4 mm. Its yellowness detail at 1 mm was 1.39 times theirs, which came from the freckles. Side by side the cause was plain. The photographs showed small dark pores and fine relief. The render showed smooth skin with orange discs.

## Why the existing settings could not close the gap

My first idea was to raise the pore and micro-detail settings. I built Mara four times, doubling one setting each time (pores, micro detail, blotches, freckles), and measured each build. Doubling pores or micro detail moved the 1 to 4 mm detail by less than 2 percent of the photographs'. Those layers are smaller than a millimetre, so at 0.3 mm a pixel they average out.

I added three layers that work at the scale of a portrait, each off by default and each a spec setting:

- `skin.openPores`: the few pores a portrait shows as dark points, about 18 to a cm², at most 0.34 mm across.
- `skin.relief`: low bumps over 2 to 3 mm, which the light shades by a few percent.
- `skin.unevenness`: pigment that varies over 2 to 3 mm.

The pores took two attempts, and the measure caught both failures:

1. The first pores changed nothing. The texture showed why: the cells fill space and the skin surface cuts through them, so only a few centres land on the surface. The result was 1.5 pores to a cm², each one a single faint texel.
2. Larger discs (up to 0.6 mm) matched the photographs' numbers best, at 0.68 of their 0.5 mm detail, but they read as a rash in a close-up. Real pores are 0.1 to 0.3 mm. I shrank them and let the fit use relief for the remaining detail.

## Solving the amounts

With four layers and about a dozen measured numbers per patch, trying values by hand is slow, and the layers interact. I solve for the amounts instead. The idea rests on one property: detail is variance, and independent layers add their variance.

If a layer alone raises the variance in some band from the base value b to the value r, its share is r − b. A render with several layers has about

```text
variance = base + sum over layers of (share_k * x_k)
```

where x_k is how much of layer k is used. The shares are measured, not guessed. `skin_measure.py fit` takes a base render with every setting at 0, one response render for each setting alone at a known amount, and the photographs' measures. The amount enters the share by a law that depends on what the setting does. A depth or a strength scales the variance with the square of the amount. A count scales it linearly. I state that law per setting.

Each cell of the fit is one patch, one measure (luma, redness or yellowness detail) and one band. The target for a cell is the photographs' variance. When the two photographs differ by more than twofold in a cell, one of them has hair or a shadow edge in the patch, and I use the quieter one. Colour detail counts from 1 mm up, and luma detail from 0.5 mm, because below 1 mm a render's colour detail is mostly grain. The fit minimises the relative error, each cell against its own target, with each x between 0 and an upper bound. That is a bounded non-negative least-squares problem with four unknowns, and it is solved by coordinate descent.

The answer for Mara was freckles 0 (it had been 0.35), open pores 0.31, relief 1.13 and unevenness 0.48. I built her with those values. The measured result matched the fit's prediction, band by band.

| Skin detail, render ÷ photographs | 0.5 mm | 1 mm | 2 mm | 4 mm |
|---|---|---|---|---|
| Luma, before | 0.28 | 0.46 | 0.60 | 0.86 |
| Luma, after | 0.39 | 0.51 | 0.59 | 0.81 |
| Yellowness, before | 1.34 | 1.39 | 1.14 | 1.02 |
| Yellowness, after | 1.03 | 0.97 | 0.80 | 0.80 |
| Redness, before | 0.91 | 0.96 | 0.96 | 1.06 |
| Redness, after | 1.05 | 1.01 | 0.89 | 0.95 |

The colour detail is now on target. The fine luma detail is still about half of the photographs'. More pores or relief would raise it and push the colour detail past theirs, so the fit stops there. Two limits apply. The two photographs disagree with each other by up to 1.6 times in these bands, and a phone sharpens its pictures by an amount I do not know.

![Cheek, before and after the fitted layers](/images/2026-12-07-skin-and-eyes-solved/cheek-before-after.jpg "The cheek and the side of the nose. Left: orange freckle discs on smooth skin. Right: no freckles, with fine relief, open pores and uneven pigment.")

## The eye

The same measure places each eye by its lids' outline and reads:

- the pupil's radius, and the iris' edge, about their own centre;
- the iris' luma and colour against the white;
- the white in four bands from the upper lid down to the lower lid, which shows how the lids shade the eyeball.

Two older eye measures read a fixed band and took lid skin for the white, so I removed them. I fitted four values by measurement:

| Both eyes, mean | Photographs | Before | After |
|---|---|---|---|
| Pupil radius as seen (mm) | 2.34 | 2.88 | 2.29 |
| Iris edge (mm) | 5.81 | 6.33 | 5.86 |
| Iris luma ÷ white | 0.26 | 0.20 | 0.27 |
| Iris yellowness against the white | 0.17 | 0.24 | 0.15 |
| White ÷ forehead | 0.55 | 0.60 | 0.54 |

The pupil needed one more step. The pupil seen through the cornea is not the pupil in the texture, because the cornea refracts the view of the iris (the eye shader is described in [the first character post](/posts/2026-12-02-character-tool/)). I built twice to get the slope. A texture radius of 3.52 mm shows as 2.88 mm and one of 2.35 mm shows as 1.50 mm, and I solved the spec value from that line: 0.51 of an iris of 6.01 mm. The lids' occlusion on the eyeball went from 0.55 to 0.65. At 0.8 the white fell to 0.44 of the forehead, which was too dark.

Weighting the occlusion upward, to shade the white under the upper lid more, darkened the whole white and not just the top band, so it is not in the build.

![The eyes, before and after the fit](/images/2026-12-07-skin-and-eyes-solved/eyes-before-after.jpg "Top: the eyes before the fit. Bottom: after, with a smaller pupil, a darker iris against the white and a grey-blue shade under the eyes.")

The skin 9 mm under the lids was 0.20 to 0.31 redder than the forehead (log of red over green), where the photographs read 0.06 to 0.18. Comparing each patch against the forehead cancels the light's colour. The darkness painted under the eye now takes red out most, a grey-blue shade like thin skin over veins, and it reads 0.15 to 0.25. A stronger tint came closer by the number (0.11 to 0.20) and turned the patch grey-green, like a bruise. I rejected it by eye, and the reason is written next to the constant.

![The face before and after the fit](/images/2026-12-07-skin-and-eyes-solved/close-up-after.jpg "A close-up of the face after the fit, with relief on the cheeks, no freckle discs and lip furrows on both lips.")

## Smooth strands and short hairs

In a close-up the most obvious faults were then in the hair and not the skin: kinked strands at the part, zigzag hairs on the forehead, and wires along the outline. I fixed these before the next skin step.

### Rounded corners

The builder makes each strand's path in 2 cm steps, and every turn showed in a close-up as a kink: one turn in ten was over 20 degrees and one in a hundred over 63. `groom.round_turns` replaces each corner sharper than 12 degrees with an arc between the middles of its two segments. `groom.drop_straight` removes the points a strand runs straight through (turns under 5 degrees, segments up to 4.5 cm). Together, one turn in ten is over 13 degrees and one in a hundred over 17, at 5 percent more triangles (826,000). Rounding alone cost 59 percent more triangles (1.25 million, over the 1 million strand budget) and 0.7 ms close up, which is why dropping the straight runs pays for it.

![The part, before and after](/images/2026-12-07-skin-and-eyes-solved/hair-part-before-after.jpg "The part and hairline. Left: kinked strands and zigzag hairs on the forehead. Right: rounded strands and no zigzags.")

### Why short hairs ride the head

The zigzag hairs were a simulation fault. The strand file was smooth. When I held the hair still, with `hairMoves` off, the zigzags vanished, so I looked at how the engine picks its guides (see the hair engine post for how guides work).

The engine picks the 256 guides by farthest-first, judged by where a strand starts and ends. A 2 cm hair at the hairline ends far from every long strand's tip, so it was picked early. Ten of Mara's 256 guides were under 6 cm, the shortest 1.8 cm. A guide has twelve points, so over 2 cm they are under 2 mm apart. The head's collision field has 1 cm cells. The points jitter against the field, and every short hair bound to that guide stood on the forehead as a zigzag.

The fix follows from the scale. A simulation can only resolve what its points and its collision field can resolve, and a hair shorter than a few cells has no motion worth simulating. A hair that short does not swing. Strands under 6 cm (`HairShortLength`) now neither act as guides nor follow one, and ride the head as groomed. That costs nothing and removes the jitter.

## The lower lip, and a ratio that cancels the camera

A new check compares the lips, the skin above them and the forehead by landmark polygons. The upper lip matched the photographs. The lower lip was pale and grey against it. My first target was wrong, and a close-up caught it. I fitted the lower lip's colour to the mean of the two photographs against the forehead. The number matched, and the lip came out mauve under an orange upper lip, because the two photographs have different white balances. A ratio inside one photograph cancels the white balance and the light, so the target became lower lip over upper lip.

| Lower lip ÷ upper lip (linear) | Red | Green | Blue |
|---|---|---|---|
| Photograph 1 | 1.21 | 1.27 | 1.46 |
| Photograph 2 | 1.21 | 1.26 | 1.38 |
| Render before | 1.31 | 1.77 | 1.90 |
| Render after | 1.19 | 1.21 | 1.35 |

The tint (`LOWER_LIP_TINT`) was solved from two builds' measured response, in the same way as the skin amounts.

## The lips' furrows

Later the same night I looked at the face next to the front photographs in a close-up. The first thing that read as computer-made was the lower lip: lumps like blisters, where the photographs show a smooth, glossy lip with fine lines. A new `lower_lip` patch, placed by the lip's own landmarks, measured it. The render's glints were 1.1 mm wide (the photographs' 0.7 mm) and its colour varied twice as much at 1 to 2 mm.

The cause was in the texture. The furrows were noise in space, stretched up and down. On the curved face of the lower lip that noise cut out blobs 2 mm across, and the moisture beads sat on 1.1 mm cells, the width of the glints. I replaced it with furrows that follow the mouth (`character_textures.lip_furrows`): ridges 0.8 mm apart with a groove between each two, running across the lip, each ridge with its own height that comes and goes along its run. The beads moved to 0.7 mm cells.

| Measure | Photographs | Before | After |
|---|---|---|---|
| Luma detail at 1 / 2 / 4 mm | 0.062–0.105 / 0.065–0.084 / 0.051–0.057 | 0.071 / 0.075 / 0.038 | 0.065 / 0.075 / 0.044 |
| Luma detail at 0.5 mm | 0.138–0.266 | 0.111 | 0.082 |
| Glints: share of the lip / width | 0.10–0.11 / 0.67–0.76 mm | 0.113 / 1.12 mm | 0.119 / 1.27 mm |

![The lips before the furrows](/images/2026-12-07-skin-and-eyes-solved/lips_before.jpg "Lower lip before: lumps like blisters and a sheen cut into separate blobs.")

![The lips after the furrows](/images/2026-12-07-skin-and-eyes-solved/lips_after.jpg "Lower lip after: fine lines across both lips and a sheen broken into streaks.")

The close-up is plainly better, but the numbers do not all agree. The finest band fell further under the photographs (phone sharpening is part of theirs and I do not know how much), and the glints measure wider and not narrower. The sheen is now one patch crossed by fine lines, where the lumps had cut it into separate blobs. A first build with shallower furrows (0.12 mm) measured a glint width of 1.71 mm, so the kept depth of 0.2 mm is the nearer of the two.

## Checks

- 132 of 132 engine tests and 372 Python tool tests pass at the end of the night. New tests cover `skin_measure` (22, including the fit recovering known amounts and the eye measures on drawn eyes), the rounding and dropping of strand points, the short hairs staying unbound and unpicked, and the lip furrows (4).
- Cost, close up, with the whole character: 1.63 ms (1.67 before the strand rounding), 0.84 ms at 3 m and 0.47 ms at 6 m. The geometry and shaders do not change with the skin layers, so I expected no change and measured none. The machine read slower that night: the same files that cost 0.57 ms at 3 m in the morning cost 0.84 ms later. That is over my 0.6 ms budget, and I need to measure again on a quiet machine.

## Measured and left alone

- The photographs' lower face is darker than the render's against the forehead (cheeks 0.44 to 0.69 of the forehead against 0.65 to 0.82, chin 0.59 to 0.66 against 0.78) and yellower. I raised the key light by 0.7 m in a copy of the scene. The cheeks, chin and upper lip came closer, the nose bridge and the under-eye went further off, and the overall error fell only from 0.16 to 0.14. A light 1.3 m higher was worse, at 0.26. No light height changed the yellowness. It is partly the skin's own colour, and these photographs cannot separate that from the light.

## Open issues

- Fine luma detail is half of the photographs'. Closing it needs close-up skin photographs, because at 0.28 mm a pixel a pore is smaller than a pixel.
- The eye opens 9.4 mm, against 8.1 and 9.0 in the two photographs. The lids were fitted to another photograph of the set earlier.
- The head's skin map spends about a tenth of its area on the face, 0.15 mm a texel, so a denser face layout would be needed to hold real pore sizes.
- The tear line, the lid shell, pore direction fields, fine hair as strands, the mouth interior, skin that moves with the expression, and life at rest are not started. Most of them cannot be measured from these photographs. The rest of the lips and the middle scale, such as lid creases, the lines under the eye, the philtrum and the chin, come next.
