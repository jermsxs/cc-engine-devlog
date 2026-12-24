---
title: Fitting skin and eyes to photographs by measurement
date: 2026-12-07
order: 2
summary: A measure of skin detail at true scale, and a small solver that sets the skin layers and eye values from it, replacing adjustment by eye.
topics: faces, materials
cover: /images/2026-12-07-skin-and-eyes-solved/close-up-after.jpg
---

Mara's face shape had already been fitted to the reference photographs by measurement, as described in [the face solve post](/posts/2026-12-06-one-smooth-face-solve/). The surface was still wrong. In a close-up the face read as a sculpted mesh: an even colour, evenly smooth skin, and eyes that looked pasted in. I could see that something was off but not which part, and adjusting sliders by eye gave no way to tell progress from change.

So I wrote a measure for the surface, in the same spirit as the one for the shape, and then solved the skin and eye settings against it. I had two front reference photographs, taken at 0.28 and 0.44 mm per pixel. That resolution limits which questions they can answer, and I return to it at the end.

> **In short**
>
> - **Goal:** make skin and eyes match the reference photographs in measured detail, not in my impression of them.
> - **Approach:** cut matching patches from photograph and render at the same physical scale, measure detail in size bands, and solve for the amount of each skin layer.
> - **What worked:** subtracting image grain before measuring, and a solver that treats independent layers as adding their variance.
> - **What did not:** raising the existing pore and micro-detail settings, and a first lower-lip colour fitted to an average of two photographs.
> - **Result:** colour detail now sits at 0.8 to 1.05 of the photographs'; fine brightness detail is still about half of theirs.

![The face after the fit](/images/2026-12-07-skin-and-eyes-solved/close-up-after.jpg "A close-up of the face after the fit, with fine relief on the cheeks, no freckle discs and a smaller pupil.")

## Measuring skin at true scale

> **Background: detail has a scale.** A face has structure at several sizes. The sculpt holds centimetres. Relief such as the roll of a cheek or a lid's fold is a few millimetres. Pores are 0.1 to 0.3 mm across. A camera shows a feature only if a pixel is smaller than it. A portrait at 0.3 mm per pixel resolves millimetre relief but gives a pore a fraction of a pixel, so a pore is at most a faint speck. A render has the same limit, so a measure of skin has to be made at the scale of the picture it is compared with.

The measure places nine skin patches and both eyes on the face from its landmarks and cuts each at 0.5 mm per pixel. The scale comes from the distance between the pupils, so a photograph and a render taken from different distances are cut to the same physical size. For each patch it reports:

- brightness, redness and yellowness detail in four bands of 0.5, 1, 2 and 4 mm, meaning the amplitude of the variation that a band-pass filter at that size keeps;
- the image's own grain, measured on the plain wall behind the face and subtracted from the brightness detail;
- glints, the small bright specular points.

Subtracting grain matters. At 0.5 mm the render read 0.011 on the cheek and 0.009 on the wall, so nearly all of that "detail" was film grain from my own post-processing, not skin.

Run against the photographs, the first result was clear. The render's brightness detail was 0.28 of the photographs' at 0.5 mm, 0.46 at 1 mm, 0.60 at 2 mm and 0.86 at 4 mm. Its yellowness detail at 1 mm was 1.39 times theirs, which came from the freckles. Side by side the cause was visible: the photographs showed small dark pores and fine relief, and the render showed smooth skin with orange discs.

## Why the existing settings could not close the gap

My first idea was to turn up the pore and micro-detail settings. I built Mara four times, doubling one setting each time (pores, micro detail, blotches, freckles), and measured each build. Doubling pores or micro detail moved the 1 to 4 mm detail by less than 2 percent of the photographs'. Those layers are finer than a millimetre, so at 0.3 mm per pixel they average out.

I added three layers that work at portrait scale, each off by default:

- **Open pores:** the few pores a portrait shows as dark points, about 18 per cm², at most 0.34 mm across.
- **Relief:** low bumps over 2 to 3 mm, which the light shades by a few percent.
- **Unevenness:** pigment that varies over 2 to 3 mm.

The pores took two attempts, and the measure caught both failures. The first pores changed nothing. The texture showed why: the pore cells fill space and the skin surface cuts through them, so only a few centres land on the surface. The result was 1.5 pores per cm², each a single faint texel. The second version used larger discs of up to 0.6 mm. They matched the photographs' numbers best, at 0.68 of their 0.5 mm detail, but in a close-up they read as a rash, because real pores are 0.1 to 0.3 mm. I shrank them and let relief supply the remaining detail.

## Solving the amounts

Four layers and about a dozen measured numbers per patch make hand tuning slow, and the layers interact. The solver rests on one property: detail is variance, and independent layers add their variance.

If a layer alone raises the variance in a band from the base value b to r, its share is r − b. A render with several layers has about

```text
variance = base + sum over layers of (share_k * x_k)
```

where x_k is how much of layer k is used. The shares are measured. The solver takes a base render with every layer at zero, one response render per layer alone at a known amount, and the photographs' measures. How an amount enters its share depends on what the setting does: a depth or strength scales variance with the square of the amount, a count scales it linearly, and I state which per setting.

Each cell of the fit is one patch, one measure and one band, and its target is the photographs' variance. When the two photographs differ by more than twofold in a cell, one of them has hair or a shadow edge in the patch, so I use the quieter one. Colour detail counts from 1 mm up and brightness detail from 0.5 mm, because below 1 mm a render's colour detail is mostly grain. The fit minimises each cell's relative error with every amount between zero and an upper bound. That is a bounded non-negative least-squares problem with four unknowns, solved by coordinate descent.

For Mara the answer was freckles 0 (they had been 0.35), open pores 0.31, relief 1.13 and unevenness 0.48. The build with those values matched the solver's prediction band by band.

| Skin detail, render ÷ photographs | 0.5 mm | 1 mm | 2 mm | 4 mm |
|---|---|---|---|---|
| Brightness, before | 0.28 | 0.46 | 0.60 | 0.86 |
| Brightness, after | 0.39 | 0.51 | 0.59 | 0.81 |
| Yellowness, before | 1.34 | 1.39 | 1.14 | 1.02 |
| Yellowness, after | 1.03 | 0.97 | 0.80 | 0.80 |
| Redness, before | 0.91 | 0.96 | 0.96 | 1.06 |
| Redness, after | 1.05 | 1.01 | 0.89 | 0.95 |

![Cheek, before and after the fitted layers](/images/2026-12-07-skin-and-eyes-solved/cheek-before-after.jpg "The cheek and the side of the nose. Left: orange freckle discs on smooth skin. Right: no freckles, with fine relief, open pores and uneven pigment.")

The colour detail is now on target. The fine brightness detail is still about half of the photographs'. More pores or relief would raise it but push the colour detail past theirs, so the solver stops there.

## Fitting the eye

The same measure places each eye by its lids' outline and reads the pupil's radius and the iris edge about their own centre, the iris brightness and colour against the white, and the white in four bands from upper to lower lid, which shows how the lids shade the eyeball. Two older eye measures read a fixed band and took lid skin for the white, so I removed them. Four values were then fitted:

| Both eyes, mean | Photographs | Before | After |
|---|---|---|---|
| Pupil radius as seen (mm) | 2.34 | 2.88 | 2.29 |
| Iris edge (mm) | 5.81 | 6.33 | 5.86 |
| Iris brightness ÷ white | 0.26 | 0.20 | 0.27 |
| White ÷ forehead | 0.55 | 0.60 | 0.54 |

The pupil needed one extra step. The pupil seen through the cornea is not the pupil in the texture, because the cornea refracts the view of the iris (the eye shader is described in [the first character post](/posts/2026-12-02-character-tool/)). I built twice to get the slope: a texture radius of 3.52 mm shows as 2.88 mm and one of 2.35 mm shows as 1.50 mm. Solving along that line gave 0.51 of an iris of 6.01 mm.

The lids' occlusion on the eyeball went from 0.55 to 0.65. At 0.8 the white fell to 0.44 of the forehead, which was too dark. Weighting the occlusion toward the upper lid darkened the whole white and not just the top band, so I left it out.

The skin 9 mm under the lids was 0.20 to 0.31 redder than the forehead (log of red over green), where the photographs read 0.06 to 0.18. Comparing each patch against the forehead cancels the colour of the light. The shade painted under the eye now takes red out most, a grey-blue like thin skin over veins, and reads 0.15 to 0.25. A stronger tint came closer by the number (0.11 to 0.20) but turned the patch grey-green like a bruise, so I rejected it by eye and recorded the reason beside the constant.

![The eyes, before and after the fit](/images/2026-12-07-skin-and-eyes-solved/eyes-before-after.jpg "Top: the eyes before the fit. Bottom: after, with a smaller pupil, a darker iris against the white and a grey-blue shade under the eyes.")

## A ratio that cancels the camera

A check on the lips compares them with the skin above and the forehead by landmark polygons. The upper lip matched. The lower lip was pale and grey. My first target was wrong: I fitted the lower lip's colour to the mean of the two photographs against the forehead. The number matched, and the lip came out mauve under an orange upper lip, because the two photographs have different white balances. A ratio inside one photograph cancels both white balance and light, so the target became lower lip over upper lip.

| Lower lip ÷ upper lip (linear) | Red | Green | Blue |
|---|---|---|---|
| Photograph 1 | 1.21 | 1.27 | 1.46 |
| Photograph 2 | 1.21 | 1.26 | 1.38 |
| Render before | 1.31 | 1.77 | 1.90 |
| Render after | 1.19 | 1.21 | 1.35 |

The lip tint was solved from the measured response of two builds, the same way as the skin amounts.

## Results and limits

Skin colour detail and the eye values now match the photographs within the table's margins, and each number can be reproduced. Cost was unchanged: the geometry and shaders do not change with the skin layers, and the whole character measured 1.63 ms close up, 0.84 ms at 3 m and 0.47 ms at 6 m. The 3 m figure is over my 0.6 ms budget, but the same files cost 0.57 ms at 3 m earlier that day, so the machine was reading slow and I need to measure again.

Some things remain open:

- Fine brightness detail is half of the photographs'. Closing it needs close-up skin photographs, because at 0.28 mm per pixel a pore is smaller than a pixel. The two photographs also disagree with each other by up to 1.6 times in these bands, and a phone sharpens its images by an amount I do not know.
- The photographs' lower face is darker and yellower against the forehead than the render's. Raising the key light by 0.7 m in a copy of the scene brought the cheeks and chin closer but moved the nose bridge and under-eye away, and the overall error fell only from 0.16 to 0.14. No light height changed the yellowness, so part of it is the skin's own colour, which these photographs cannot separate from the light.
- The eye opens 9.4 mm, against 8.1 and 9.0 mm in the two photographs.
- The head's skin map gives the face about a tenth of its area, 0.15 mm per texel, so holding real pore sizes would need a denser face layout.
