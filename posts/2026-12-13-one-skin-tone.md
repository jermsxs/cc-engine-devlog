---
title: Removing baked-in photograph light from skin, then detail
date: 2026-12-13
order: 1
summary: Light from the reference photographs was baked into Mara's skin colour. I measured it, removed it and restored the fine detail.
topics: faces, materials
cover: /images/2026-12-13-one-skin-tone/painted-before-after.jpg
---

After the cheek work described in [the post on the leaner cheeks and the sculpt preview](/posts/2026-12-12-leaner-cheeks-and-a-sculpt-preview/), I looked at Mara in the engine again and had three complaints. Her skin was several shades where it should be one, because light and shadow from the reference photographs had got into her colour. Her lips looked like plastic. And she looked like a doll, where she had looked lifelike before.

I did not want to fix these by eye. For the face's shape I had already learned that a change counts only when it moves a measure, so I did the same here: measure each complaint, repaint a candidate, measure again, and look at the picture before paying for a full build. The earlier posts on this character are the [character tool post](/posts/2026-12-02-character-tool/) and the post on [solving skin and eyes from the photographs](/posts/2026-12-07-skin-and-eyes-solved/).

The pictures here use the painted version of her skin, which went through the same measures and the same fixes.

> **In short**
>
> - **Goal:** one even skin tone with no photograph light in it, soft pink lips, and the fine skin detail back.
> - **Approach:** measure colour in a perceptual space, remove each source of baked light, and take fine detail from the photographs by frequency band, because only the finest bands are free of lighting.
> - **What worked:** measuring in CIELAB, splitting detail by band, and changing lip gloss and lip colour together.
> - **What did not:** two ways of restoring detail drew pale outlines or patchy cheeks.
> - **Result:** every tone measure passes on both the painted and the in-game maps, and the two finest detail bands are back.

![The painted maps before and after, front and three-quarter views](/images/2026-12-13-one-skin-tone/painted-before-after.jpg "Painted maps before (left) and after (right): the pale stripe down the nose and the blotchy cheeks are gone, and the lips are softer.")

![Albedo multiplied by light gives the pixel in a photograph](/images/2026-12-13-one-skin-tone/albedo-and-light.svg "A photograph stores the product of pigment and light. A colour map should hold only the first factor.")

## Albedo and baked light

> **Background: albedo is pigment, not appearance.** The colour a surface shows on screen is a product of two things. One is the albedo: the fraction of red, green and blue light the material reflects diffusely, a property of the pigment (melanin, blood, oil) that does not change with the lamp. The other is the light that arrives at that point, which depends on the lamps, shadows and the surface's angle to them. A physically based renderer keeps them apart: the colour map holds the albedo, and the renderer multiplies it by the light it computes.
>
> A photograph records only the product. If I copy its pixel values into the colour map, a shadow under the brow becomes part of the paint. The renderer then adds its own shadow on top, so the place is darker than in life, and the fault stays when the lighting changes.

A test for baked light follows. Pigment does not know which way the skin faces, and light does. If the map's brightness changes with the surface normal, that variation is lighting. If one patch is darker than its neighbours only where it lies in a socket, that is shadow.

## Measuring a tone in CIELAB

To measure skin colour I needed a space in which a difference of a given size looks the same anywhere. RGB values do not have that property: a change of 10 in green looks different on a dark patch than on a bright one.

> **Background: L\*a\*b\* and delta E.** CIELAB describes a colour with three numbers. L\* is lightness, from 0 (black) to 100 (white). a\* runs from green (negative) to red (positive), and b\* from blue (negative) to yellow (positive). Equal distances are close to equal perceived differences. The distance between two colours is delta E (ΔE), and a ΔE of about 1 to 2 is around the smallest difference visible side by side.
>
> The three numbers answer different questions. A spread in L\* means patches differ in brightness, which is what light and shadow produce. A spread in a\* means they differ in redness, which is blood and blush. A spread in b\* means they differ in yellowness, which is melanin and sallow tones.

A new check measures a head and body albedo pair in CIELAB over the skin's baked surface positions. A skin change can be repainted without Blender in about 25 seconds and checked at once. The check reports the medians of the face regions, the area under the eyes against the cheeks, colour against facing, and the colour step at the neck between head and body. The limit for each measure is in the first column.

| Measure (limit) | Before, painted | Before, in game | After, painted | After, in game |
|---|---|---|---|---|
| Face regions' L* spread (3) | 7.3 | 6.2 | 1.5 | 1.0 |
| a* / b* spread (4) | 4.5 / 5.1 | 6.0 / 4.5 | 2.4 / 0.4 | 0.7 / 0.3 |
| Under the eyes against the cheeks, L* (-4.5 to -1) | -4.4 | -6.7 | -2.1 | -2.1 |
| L* across facing (1.5) | 2.3 | 2.3 | 0.2 | 0.3 |
| Neck step, ΔE (2) | 0.3 | 6.2 | 0.8 | 0.9 |

Before the change three of the five measures fail on the painted maps and all five on the maps the game draws. After it, all pass on both.

## Where the shades came from

![The painted colour laid flat, before and after](/images/2026-12-13-one-skin-tone/painted-colour-flat.jpg "The colour map alone, with no lighting. Before (left): a bright stripe on the nose, dark sockets and redder cheeks. After (right): one tone.")

The painted map, which comes from the build and not from a photograph, had its own sources of baked light:

- **A sun term** darkened skin by its normal. That is lighting inside a colour map, the fault described above. It is now 0.
- **A pearl stripe** down the nose lifted the bridge by 7 L*. It is now a setting, and it is 0 for her.
- **Under-eye shade** had been fitted to lit pixels of the photographs, so it included the brow's shadow. It is now 0.3, down from 0.9.
- **Redness zones** on the cheek and chin went from 5 and 10 to 1 and 5.

The in-game map had more. Its re-join pulled the colour toward the older photograph-matched map wherever the photograph had any trust, 0.01 to 0.12 under the eyes and on the cheeks. That map holds the photograph's light: a socket shade of -6.6 L*, a redder inner cheek and the shade of the hairline.

## Why she looked like a doll: detail by frequency band

With the tone even, the skin looked flat. The photograph-matched map from before the turnaround fixes had held five to seven times the fine detail of the map the game drew at that point. I wanted that detail back without the light.

> **Background: frequency bands.** An image can be split by feature size. Blur it by a given amount and subtract the blurred copy, and what remains is the detail finer than that amount: a band. Two blur sizes keep the detail between them. In skin, the 1 to 3 mm band holds soft relief and shading, 0.4 to 1 mm holds fine mottle and large pores, and 0.15 to 0.4 mm holds pores and surface grain.
>
> The bands are not equally likely to contain light. A shadow from the brow or nose changes over centimetres, so it lives in the coarse bands. A pore is smaller than any shadow a lamp can throw across a face. The finest bands of a photograph are therefore mostly skin, and the coarse bands mostly the photograph's lighting. A map can take its fine bands from a photograph and its coarse tone from elsewhere.

I measure each band as the spread of the log of the luma, so the value does not depend on how bright the skin is. The values are medians over the face regions, multiplied by 1000.

| Map | 0.15 to 0.4 mm | 0.4 to 1 mm | 1 to 3 mm |
|---|---|---|---|
| Before the turnaround fixes | 25.1 | 21.1 | 26.8 |
| Previous change, in game | 4.5 | 3.7 | 8.0 |
| This change, in game | 13.5 | 8.3 | 3.6 |

![Fine skin detail by band for the three maps](/images/2026-12-13-one-skin-tone/detail-bands.svg "The previous change had lost most of the fine detail; this change restores a share of it in the two finest bands and lowers the coarsest band on purpose.")

The detail had been lost by repetition. Every re-join took its fine band from the map before it, which carried the photograph's detail only where its colour was trusted, at most 0.5. Six joins in a row wore it down to the second row.

The re-join now uses the painter's even tone, moved to her measured tone, and takes the fine band below 1 mm from the older map wherever the photograph sees the skin squarely. The 1 to 3 mm band stays low on purpose, at 3.6, because at that size the photograph's shading mixes in.

Three tries were needed, each looked at as a picture before the next:

1. **Detail taken everywhere the photograph sees the skin.** The older map's brows, lips, lids and hairline had moved since it was made, so their edges drew pale outlines around today's features.
2. **Detail kept to plain-skin regions only.** The cheeks became two textured patches in smooth skin, with a visible edge round each.
3. **What holds.** Detail everywhere the photograph sees the skin, except within 4 mm of today's features, clipped softly at 2.5 of its spread. Where the photograph does not see the skin, the painter's own fine band is raised to the photograph's strength on plain skin (multiplied by 3.2), so no edge shows between the two.

## Lips

The lower lip in the reference portrait is 13 L\* darker than the cheek beside it, 7.5 a\* redder and 6 b\* less yellow, which reads as a pale pink. Mara's was 22 L\* darker and as yellow as the cheek, under a near-mirror gloss.

> **Background: gloss and compensating colour.** Specular reflection adds light on top of the diffuse colour. A very glossy lip reflects the lamp as a bright patch, and in the renders I fitted the colour to, that patch lit the lower lip. An earlier fit had darkened the lip colour to bring the total back down. That worked in one light and was wrong in every other, because the specular patch moves with the light and the darkened pigment does not.

I changed the gloss and the colour together so that neither compensates for the other. Lip roughness went from 0.36 to 0.5, the furrow roughness swing from 0.24 to 0.08, dew gloss from 0.22 to 0.05 and furrow depth from 0.2 mm to 0.08 mm. The lip colour moved from (0.315, 0.099, 0.084) to (0.381, 0.116, 0.127), and a new lower-lip tint, fitted in five 26-second repaints, from (0.77, 0.48, 0.53) to (0.95, 0.80, 0.90). The photograph-matched lip roughness and shine went from 0.18 and 1.5 to 0.45 and 0.9.

Two further changes keep the lips soft in the game. The re-join takes the lips' roughness, shine and relief from the build's own maps, so the lower lip sits at roughness 0.39 to 0.54 where it had been 0.18. And the skin's tiled detail normal now fades out under roughness 0.55 to 0.7, where it had faded at 0.2 to 0.34, so lips carry no pores while skin at 0.9 or rougher keeps its detail.

In the game's map the lower lip is now 15.6 L\* under the cheek, with +10 a\* and -5.6 b\*. The target was 13, 7.5 and -6, so the redness overshoots by 2.5 a\*.

## Results

- **One tone.** Every tone measure passes on both the painted and the in-game maps, and the standalone gate passes after the re-join.
- **Detail partly back.** The two finest bands rose from 4.5 and 3.7 to 13.5 and 8.3, against 25.1 and 21.1 before the turnaround fixes.
- **Shape unchanged.** The mesh is within 4 µm of the previous change, which is float noise, so only textures changed. The hallway was rebaked and its light changed by 0 %.

Three things are open. I have not yet looked at her in the engine after these changes; the measures pass, but the picture is my judgment to make. The lip colour was fitted on the maps and not measured in a lit render from the photograph's view. And the detail source is the older map, which derives from the photographs and stays in a local folder, so a fresh machine has to run the photograph match before it can rebuild this detail.
