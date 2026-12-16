---
title: One skin tone with the photographs' light removed, and the fine detail restored
date: 2026-12-13
order: 1
summary: Mara's skin had several shades because light from the reference photographs was baked into her colour. I measured it in CIELAB, removed it, and restored the fine detail by frequency band.
tags: materials, tools, assets
cover: /images/2026-12-13-one-skin-tone/painted-before-after.jpg
---

The cheek work of the previous day is described in [the post on the leaner cheeks and the sculpt preview](/posts/2026-12-12-leaner-cheeks-and-a-sculpt-preview/). After it, I looked at Mara in the engine again and had three complaints. Her skin was several shades where it should be one, and light and shadow from the reference photographs had got into her colour. Her lips looked like plastic. She also looked like a doll, where she had looked lifelike before.

I did not want to fix these by eye. For the shape of the face I had already learned that a change counts only when it moves a measure, so I did the same here: each complaint was measured first, a candidate was repainted and measured again, and I saw each candidate as a picture before I paid for a full build. The earlier posts on this character are the [character tool post](/posts/2026-12-02-character-tool/) and the post on [solving skin and eyes from the photographs](/posts/2026-12-07-skin-and-eyes-solved/). The work is on the branch `characters/measured-human`, which was merged to master on 2026-12-16 and is not pushed.

The game draws Mara with maps that were matched to the reference photographs, and those maps stay on my PC. The pictures in this post use only the painted maps, which are the build's own colour.

![The painted maps before and after, front and three-quarter views](/images/2026-12-13-one-skin-tone/painted-before-after.jpg "Painted maps only, front and 25 degree views under the turnaround's flash. Left: the state before this change. Right: the state after it, with no pale stripe down the nose, no blotchy cheeks and softer, pinker lips.")

## Albedo and baked light

> **Background: albedo is pigment, not appearance.** The colour a surface shows on screen is a product of two things. One is the material's albedo: the fraction of red, green and blue light it reflects diffusely, which is a property of the pigment (melanin, blood, oil) and does not change with the lamp. The other is the light that arrives at that point, which depends on the lamps, the shadows and the surface's angle to them. A physically based renderer keeps these apart. The colour map holds the albedo, and the renderer multiplies it by the light it computes for the current scene.
>
> A photograph records only the product. Where the nose faces a lamp, it is brighter; under the brow, where a shadow falls, it is darker. If I copy those pixel values into the colour map, the shadow becomes part of the paint. The renderer then applies its own shadow on top, and the result is darker in that place than in life. The fault also stays in place when the lighting changes, so a face painted from a photograph lit from the left still has a dark left cheek in a scene lit from the right.

![Albedo multiplied by light gives the pixel in a photograph](/images/2026-12-13-one-skin-tone/albedo-and-light.svg "A photograph stores the product of pigment and light. A colour map should hold only the first factor.")

The test for baked light is simple. Pigment does not know which way the skin faces, and light does. If the colour map's brightness changes with the surface normal, that variation is lighting. If one patch is darker than its neighbours only where it lies in a socket, that is shadow. The check I wrote uses both tests.

## Measuring a tone in CIELAB

To measure skin colour I needed a space in which a difference of a given size looks like the same difference to the eye anywhere. RGB values do not have that property. A change of 10 in the green channel looks different on a dark patch and on a bright one.

> **Background: L\*a\*b\* and delta E.** CIELAB describes a colour with three numbers. L\* is lightness, from 0 (black) to 100 (white). a\* runs from green (negative) to red (positive), and b\* runs from blue (negative) to yellow (positive). The space is built so that equal distances are close to equal perceived differences. The distance between two colours is called delta E (ΔE), and a ΔE of about 1 to 2 is around the smallest difference a viewer can see in a side-by-side comparison.
>
> This matters for skin because the three numbers answer different questions. A spread in L\* says patches differ in brightness, which is what light and shadow produce. A spread in a\* says they differ in redness, which is blood and blush. A spread in b\* says they differ in yellowness, which is melanin and sallow tones. When a tone is wrong, the numbers show which kind of wrong it is.

I measured a head and body albedo pair with a new check, `character.check.tone`, in CIELAB over the skin's baked fields (the surface-position data the bake already holds). A change to the skin can be repainted without Blender (`character.skin.repaint`, about 25 seconds) and checked at once. The check reports:

- the medians of the face regions;
- the area under the eyes against the cheeks;
- colour against facing, since pigment does not depend on it and light does;
- the step in colour at the neck, between head and body.

The table gives the values for the painted maps, and for the maps the game draws, before and after this change. The limit for each measure is in the first column.

| Measure (limit) | Before, painted | Before, in game | After, painted | After, in game |
|---|---|---|---|---|
| Face regions' L* spread (3) | 7.3 | 6.2 | 1.5 | 1.0 |
| a* / b* spread (4) | 4.5 / 5.1 | 6.0 / 4.5 | 2.4 / 0.4 | 0.7 / 0.3 |
| Under the eyes against the cheeks, L* (-4.5 to -1) | -4.4 | -6.7 | -2.1 | -2.1 |
| L* across facing (1.5) | 2.3 | 2.3 | 0.2 | 0.3 |
| Neck step, ΔE (2) | 0.3 | 6.2 | 0.8 | 0.9 |

Before the change, three of the five measures fail on the painted maps and all five fail on the maps the game draws. After it, all of them pass on both.

## Where the shades came from

The painted map, which comes from the build and not from a photograph, had its own sources of baked light. The in-game map had more, because of how the build joins the two. The causes were:

- **A sun term.** The painter's `skin.sun` term darkened skin by its normal. That is lighting inside a colour map, the exact fault in the background box above. It is now 0.
- **A pearl stripe.** The highlighter's pearl stripe down the nose lifted the bridge by 7 L*. It is now a setting, `skin.bridgePearl`, and it is 0 for her.
- **Under-eye shade fitted to lit pixels.** The shade under the eyes had been fitted to lit pixels of the photographs, so it included the shadow of the brow. It is now 0.3, down from 0.9.
- **Redness zones.** The cheek and chin zones went from 5 and 10 to 1 and 5.
- **The re-join.** In the game's map, the re-join pulled the colour toward the older photograph-matched map wherever the photograph had any trust: 0.01 to 0.12 under the eyes and on the cheeks. That map holds the photograph's light, with a socket shade of -6.6 L*, a redder inner cheek and the shade of the hairline.
- **The body.** The body's photograph-matched map was an older fit, 6 ΔE off the head at the neck.

The flat view shows the painted colour laid out in texture space, from the front and with no lighting, each texel at its place. In the left half the bright stripe down the nose, the dark sockets, the cheeks redder than the rest and the pale patch round the mouth are all visible. In the right half the skin is one tone, and the brows, lids, nostrils and lips are the only features.

![The painted colour laid flat, before and after](/images/2026-12-13-one-skin-tone/painted-colour-flat.jpg "The head's painted colour seen from the front with no lighting. Left: before, with a bright stripe down the nose, dark sockets, redder cheeks and a pale patch round the mouth. Right: after, one tone.")

## Why she looked like a doll: fine detail by frequency band

After the tone was even, the skin looked flat, and I knew why from earlier work. The photograph-matched map from before the turnaround fixes had held five to seven times the fine skin detail of the map the game drew at that point. I wanted that detail back without bringing back the light.

> **Background: frequency bands.** An image can be split by the size of the features in it. Blur it by a given amount and subtract the blurred copy from the original, and what remains is the detail finer than that amount: a band. Doing this with two blur sizes keeps the detail between them. In skin, the 1 to 3 mm band holds soft relief and shading, the 0.4 to 1 mm band holds fine mottle and large pores, and the 0.15 to 0.4 mm band holds pores and the grain of the surface.
>
> The useful property is that the bands are not equally likely to contain light. A shadow cast by the brow or the nose changes over centimetres, so it lives in the coarse bands. A pore is smaller than any shadow a lamp can throw across a face. So the finest bands of a photograph are mostly skin, and the coarse bands are mostly the photograph's lighting. A map can take its fine bands from a photograph and its coarse tone from somewhere else.

I measure each band as the spread of the log of the luma, so a band's value does not depend on how bright the skin is. The values are medians over the face regions, multiplied by 1000.

| Map | 0.15 to 0.4 mm | 0.4 to 1 mm | 1 to 3 mm |
|---|---|---|---|
| Before the turnaround fixes | 25.1 | 21.1 | 26.8 |
| Previous change, in game | 4.5 | 3.7 | 8.0 |
| This change, in game | 13.5 | 8.3 | 3.6 |

![Fine skin detail by band for the three maps](/images/2026-12-13-one-skin-tone/detail-bands.svg "The table as bars. The previous change had lost most of the fine detail; this change restores a share of it in the two finest bands and lowers the coarsest band on purpose.")

The detail had been lost by repetition. Every re-join took its fine band from the map before it, and that map carried the photograph's detail only where its colour was trusted, at most 0.5. Six joins in a row wore it down to the values in the second row.

The re-join now works in a different way. The colour is the painter's even tone, moved to her measured tone. The fine band below 1 mm comes from the older map, wherever the photograph sees the skin squarely. Pores and fine mottle are smaller than any shading, so they are not the photograph's light. The 1 to 3 mm band stays low on purpose, at 3.6, because at that size the photograph's shading mixes in. This is the reason for the last row of the table: the two finest bands are restored and the coarsest is not.

Three tries failed before it looked right, and I looked at each as a picture before the next:

1. **Detail taken everywhere the photograph sees the skin.** The older map's brows, lips, lids and hairline had moved since it was made, because the head had been scaled and the face sculpted. Their edges drew pale outlines around today's features.
2. **Detail kept to the plain-skin regions only.** The cheeks became two textured patches in smooth skin, with a visible edge round each.
3. **What holds.** Detail everywhere the photograph sees the skin, except within 4 mm of today's features, where the painted colour changes fast at 1.5 mm, and clipped softly at 2.5 of its spread. Where the photograph does not see the skin, the painter's own fine band is raised to the photograph's strength on plain skin (multiplied by 3.2), so there is no edge between the two.

This mode of the re-join no longer runs the slow colour join, so it takes 3 minutes instead of 10.

## Lips

The lower lip in the reference portrait is 13 L\* darker than the cheek beside it, 7.5 a\* redder and 6 b\* less yellow, which reads as a pale pink. Mara's was 22 L\* darker and as yellow as the cheek, under a near-mirror gloss. The gloss came from several settings: a photograph-matched roughness of 0.18 and shine of 1.5, furrow stripes of ±0.12, dew specks and furrows 0.2 mm deep.

> **Background: gloss and compensating colour.** Specular reflection adds light on top of the diffuse colour. A very glossy lip reflects the lamp as a bright patch, and in the renders I fitted the colour to, that patch lit the lower lip. An earlier fit had darkened the lip colour to bring the total back down. It worked in that one light and was wrong in every other, because the specular patch moves with the light and the darkened pigment does not. Fitting a pigment while a gloss term is wrong gives a colour that is wrong in both.

I changed the gloss and the colour together, so neither compensates for the other:

| | Before | Now |
|---|---|---|
| Lip colour, spec `lipColor` | (0.315, 0.099, 0.084) | (0.381, 0.116, 0.127) |
| Lower lip tint (new `skin.lowerLipTint`, fitted in five 26-second repaints to the reference portrait's lip-minus-cheek) | (0.77, 0.48, 0.53) | (0.95, 0.80, 0.90) |
| Lip roughness | 0.36 | 0.5 |
| Furrow roughness swing | 0.24 | 0.08 |
| Dew gloss | 0.22 | 0.05 |
| Furrow depth | 0.2 mm | 0.08 mm |
| Photograph-matched `LIP_ROUGHNESS` / `LIP_SHINE` | 0.18 / 1.5 | 0.45 / 0.9 |

Two further changes keep the lips soft in the game:

- The re-join takes the lips' roughness, shine and relief for the game's maps from the build's own (`lips_from_build`). The lower lip now sits at roughness 0.39 to 0.54, where it had been 0.18 flat, and shine 1.03.
- In the engine, the skin's tiled detail normal fades out under roughness 0.55 to 0.7, where it had faded at 0.2 to 0.34. Lips at 0.5 carry no pores. Skin is 0.9 or rougher and keeps its detail.

In the game's map the lower lip is now 15.6 L\* under the cheek, with +10 a\* and -5.6 b\*. The target was 13, 7.5 and -6, so the redness overshoots by 2.5 a\*.

## How I checked it

- **Full build.** The gate flagged the jaw's colour step on the stale photograph-matched map, because the painter's own step is smaller now. After the re-join, the standalone gate passes, and the tone check passes on both maps.
- **Mesh.** The mesh is within 4 µm of the previous change (`character.golden.compare`), which is float noise in the jewellery and the trousers' tangents. Only textures changed.
- **Hallway.** I rebaked it, and the light change was 0 %.
- **Tests.** ctest passes 139 of 139. The enemy tests timed out once with four tests running at a time and pass alone. The Python suite passes 889 tests, with four new tests for the tone check and one set for `lips_from_build`.

## Open items

- I have yet to look at her in the engine after these changes. The measures pass, and I will judge the picture myself.
- The lip colour was fitted on the maps against the reference portrait's lip-minus-cheek. I have not yet measured it in a lit render from the photograph's view.
- The re-join's detail source is the older map, kept in a local folder that is not committed, because it derives from the photographs. A fresh machine has to run the photograph match before it can rebuild this detail.
- A scatter option, `post.skinScatterDetail`, would raise the skin scatter's share of unblurred light. I proposed it and did not build it. It changes every character, so I will decide on it only if the skin still reads soft.
