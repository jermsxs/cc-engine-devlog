---
title: Pores, freckles and creases that read as skin, and colour by region
date: 2026-12-14
order: 2
summary: How pores, freckles and creases take and hold light on Mara's skin, why melanin and haemoglobin need different treatment, and how colour varies across the face.
tags: materials, renderer, tools
cover: /images/2026-12-14-pores-freckles-and-creases/pores-chart.svg
---

By 2026-12-14 Mara's skin had a scatter pass, pigment-based colour, a painted map built from the reference photographs, and the glints and wet patches I added earlier that day. At head distance she read well. In close-ups, a list of faults remained that only showed when I laid a crop of her cheek next to a close-up reference photograph and measured both. The pores were orange dots. The freckles looked like a blush. The creases at the nose and the lid were about as bright as open skin. The face was a little too pale in red.

This post covers four steps from that day's audit, F4 to F6 and F9: pores, freckles, creases and skin colour by region. All of them are in the character branch `characters/measured-human`, which was merged to master on 2026-12-16 and is not pushed. The earlier posts explain the base skin model: [the character tool](/posts/2026-12-02-character-tool/) and [the realism tools](/posts/2026-12-02-realism-tools/) describe the screen-space scatter and the pigment albedo, and [the lash line, eyes and brows](/posts/2026-12-14-lash-line-eyes-and-brows/) covers the second half of the same day.

## Measuring in L\*a\*b\*

All of these steps rest on one measurement habit, so I describe it first.

> **Background: why L\*a\*b\*.** RGB mixes brightness and colour in every channel, so a number such as "the red channel is 0.05 lower" does not say whether something is darker or redder. CIE L\*a\*b\* separates them. L\* is lightness. a\* runs from green (negative) to red (positive). b\* runs from blue (negative) to yellow (positive). A patch of skin that is darker and redder shows up as a lower L\* and a higher a\*, and I can compare the two changes directly. I convert the render and the reference photograph in the same way, so differences are comparable between them.

I will call a\* "redness" and b\* "yellowness" in the rest of the post. The most useful number was a ratio: how much redness a dark detail has per unit of lightness it loses (a\* divided by the L\* lost). A dark detail that is red inside, like a blush or a capillary, has a high ratio. A dark detail that is brown, like a freckle, has a lower one. That ratio told me which of my details had the wrong kind of colour, which a brightness comparison could not.

## Pores

### The problem

I measured a patch of cheek in soft light against the close-up reference photograph. A pore in the photograph is 5.9 L\* units darker than the skin around it. Mine were 2.7 darker, and their colour was off: 0.78 units of redness per unit of darkening, where the photograph has 0.42. The result was a regular grid of pale orange dots, not dark pits.

| | Reference photograph | Before | After |
|---|---|---|---|
| Pore darkening (L\*) | −5.9 | −2.7 | −3.8 |
| Redness per unit of darkening | 0.42 | 0.78 | 0.51 |
| Yellowness per unit of darkening | 0.26 | 0.52 | 0.32 |
| Visible dots per cm² | 22 | 19, and 42 with the shadow alone | 30 |

![Redness and yellowness per unit of darkening in a pore](/images/2026-12-14-pores-freckles-and-creases/pores-chart.svg "The colour of a pore's darkening on the cheek in soft light. Before, the pores were about twice as red and yellow per unit of darkening as the reference photograph. After, they are close.")

### How a pore takes and holds light

> **Background: how pores occlude and scatter light.** A pore is a small pit in the skin, a fraction of a millimetre across. Two things happen to light there. First, the pit's walls block part of the light that would reach its floor and part of the light that would leave it. Direct light arrives from a few directions only, and a pit is shadowed from every direction except the ones near its axis. This is self-shadowing, and it is why a pore is a dark spot under a hard light. Second, skin is translucent. Light that enters the surface scatters under it and leaves again some distance away. Red light travels farthest, green less and blue least, which is why the soft edge of a shadow on skin is red. A pit therefore gets some light back from the skin around it, and that returned light is richer in red than the direct light that was blocked.
>
> A renderer has to produce both effects. The shadowing needs the pit's depth to be known when the direct light is shaded, usually as a small occlusion value in a texture (a cavity map). The scattering is done in screen space after lighting: the lit image is blurred with a different width per colour channel, red widest, and the blurred light replaces the diffuse light. A blur alone would erase the pores, so a second step adds the lost detail back as the ratio of the unblurred light to the blurred light, scaled by a gain.

### What was wrong in my implementation

Two faults combined into the orange dots.

- **The pit never shaded its own light.** The direct diffuse light reached the pore's floor at full strength. A pore lost the white sheen of the skin around it and was no darker than its surroundings. What was left was a pale dot.
- **The detail restore was weakest in red.** The scatter pass's fine-detail gain was (0.5, 0.7, 0.8) for red, green and blue. A dark pore is a drop in the ratio of unblurred to blurred light. With a smaller gain in red, the red channel got back less of that drop, so every pore stayed redder than the skin round it. The error was in every dark detail in the face, not only pores.

### What I changed

- **The detail gain is the same in every channel.** In `SkinScatter.hlsl`, `SKIN_DETAIL_GAIN` is now 0.75 in red, green and blue. The scatter itself still blurs red furthest, so red still bleeds into shadows, but the restored detail is no longer tinted.
- **The pit shades its own direct light.** In `Character/Skin.hlsli` the diffuse term is multiplied by `lerp(SKIN_PORE_SHADOW, 1.0, cavity)`. `SKIN_PORE_SHADOW` is 0.5, so at the deepest cavity the diffuse keeps half its light. This happens before the scatter passes, so the scatter then returns some of that light from the surroundings, as a real pit does.
- **The pore pattern is made irregular.** With the shadow on, every painted pore showed, on a near-regular grid at 42 per cm². The real skin has fewer visible pores and they gather in groups. A new tool, `character.photo.pores`, gives each pore in the cavity channel of the head's map its own depth: a random share multiplied by a cluster field with a 4 mm scale. About half the pores become shallow enough to drop out of view and a third become deeper than painted, in uneven groups. Creases, which are larger pits, are left alone. The tool marks its output and refuses a marked map, so it cannot be applied twice, and it keeps the original. After a re-join of the head it runs together with the wet-patch step.

The result is 30 visible dots per cm² against the reference's 22, with a darkening of −3.8 and a colour ratio of 0.51. The pores are not fully matched. They are the right colour, which was the larger fault, and no longer a grid.

### The mottle I did not fix

The 2–6 mm luma variation of my render read 1.29 against the photograph's 0.84. A flat normal map, a colour map without that band, smoothed roughness and shine, no crepe micro tile and calmed vertex normals did not move the number. The measuring box sat beside the nose fold, so it included the cheek's own shading; on a flat patch the render read 1.0. What remained was a pale pattern of cells about 1.5 mm across with red edges, in the colour map's 0.5–2.5 mm band, which also holds the freckles, so the next step took it over.

The temporal-artefact check passed all three cases unchanged, and the close-up frame cost went from 2.056 and 2.053 ms to 2.065 and 2.062 ms, +0.01 ms against a budget of 2.5 ms.

## Freckles and the two pigments

### The problem

The count of spots was right: 12.4 per cm² for spots 0.4–1.5 mm across, against 10.5 in the photograph. Their colour was wrong. They looked like a blush, red and soft, where a freckle is brown and has a crisp edge.

| | Reference photograph | Before | After |
|---|---|---|---|
| Spots (0.4–1.5 mm) per cm² | 10.5 | 12.4 | 12.4 |
| Redness per unit of darkening | 0.54 | 0.68 | 0.55 |
| 0.5–2.5 mm band, luma | 0.82 | 0.53 | 0.75 |
| 0.5–2.5 mm band, redness | 0.56 | 0.40 | 0.40 |
| 0.5–2.5 mm band, yellowness | 0.57 | 0.27 | 0.36 |

### Melanin and haemoglobin

> **Background: the two skin pigments in L\*a\*b\*.** Nearly all of skin's colour comes from two absorbers, which the earlier realism post describes with the Beer–Lambert law. Melanin is in the epidermis. It absorbs across the visible range and most strongly in blue, so more melanin makes skin darker and more yellow-brown. Haemoglobin is in the blood of the dermis below. It absorbs green and blue and leaves red, so more blood makes skin redder and, because it removes green, a little darker.
>
> In L\*a\*b\* terms, a spot of extra melanin lowers L\* and raises b\* with a modest rise in a\*. A patch of extra blood raises a\* strongly with a smaller drop in L\*. That is why the redness lost per unit of lightness is a diagnostic. A freckle is melanin. A capillary or a blush is blood. A spot with the ratio of a blush is not a freckle, whatever its size.

The pigment albedo already used both pigments (the character tool builds the map from two concentration maps), so the model was correct in principle. What I had got wrong was the finished colour map. Two effects pushed spots red. The map's 0.5–2.5 mm band, where freckles live, was too red and too flat. The screen-space scatter then spread red into every dark spot, because red has the widest reach, and pushed it redder again.

### What I changed

A new tool, `character.photo.freckles`, edits the finished local colour map in L\*a\*b\* and touches only the 0.5–2.5 mm band:

- the band's luma is raised by a factor of 1.8, so spots get darker and the gaps between them lighter;
- the band's redness is cut to 0.4 of its value, and each spot also loses 1.6 units of redness per unit of darkness, so a darker spot is browner and not redder;
- each spot gains 0.2 units of yellowness per unit of darkness, which is the melanin direction.

The lips, lids and brows (from the zones of the detail mask) and the sides of the head are left alone. The tool marks its output, refuses a marked map and keeps the original. It runs after a re-join, with the wet, pores and detail-mask steps.

The ratio of redness to darkening is now 0.55 against the photograph's 0.54, and the band's luma is 0.75 against 0.82. I checked cheeks in soft light and flash, and the whole head from five yaw angles for seams, and the lips, lids and brows did not change. One value stays short: the band's redness (0.40 against 0.56) and yellowness (0.36 against 0.57) are under the photograph's. Pushing the yellowness further gave spots yellower than the photograph's, so I stopped. The step changes only a map, so the cost is unchanged.

## Creases hold back light and reflection

### The problem

The face had no baked occlusion. The visibility of a point on the skin came only from the screen-space ambient occlusion, which sees the eye sockets and the larger folds but not crease-scale detail. In soft light the nose wing's crease, the nostrils, the lip seam and the lid crease were about as bright and as reflective as open skin.

### Ambient occlusion and specular occlusion

> **Background: two kinds of occlusion.** Ambient occlusion is the fraction of the hemisphere above a point that is open to the sky. In a crease it is small, because the walls of the crease hide most of the surroundings, and the ambient light that reaches the point is reduced by that fraction. It is applied to the diffuse ambient term. A raw multiplication makes creases too dark, since light bounces between the walls, so a multi-bounce correction (a cubic fit from Jimenez) brightens the result in proportion to the surface's albedo.
>
> Specular occlusion is a separate problem. The reflected light at a point comes from a cone around the mirror direction, not from the whole hemisphere. A crease that hides the hemisphere may still show the mirror direction, and the reverse is also true. The approximation from Lagarde and de Rousiers derives it from the ambient visibility, the view angle and the roughness:
>
> ```text
> specOcc = saturate( pow(NoV + vis, exp2(-16 * roughness - 1)) - 1 + vis )
> ```
>
> Rougher lobes and grazing views are occluded more. Without it, a dark crease still shows bright environment reflection, and a glossy surface in a corner looks lit from nowhere.

My engine has both functions already (`GtaoMultiBounce` and `SpecularOcclusion` in `ScreenSpace.hlsli`). The face's missing input was a visibility map with crease-scale detail.

### The bake

A new tool, `character.photo.occlusion`, bakes the head's short-range occlusion in a background Blender with Cycles: rays out to 2 cm, 64 samples, about 7 seconds. The eyes, teeth, mouth, body and clothes are occluders. The lashes, brows and hair are cards, and I left them out of the occluders. The result is written as `mara_head_ao.png` and named in the head material's `occlusionTexture`.

The engine takes the lower of the baked map and the screen-space occlusion, so nothing is darkened twice. The lower value darkens the ambient light with the multi-bounce term and holds back the ambient reflection with the specular occlusion. Direct light is left to the shadow maps, which handle it correctly already. The pore half of this step, the pore's own shadow, had landed in the pore change above.

### Result

I checked nose and lid close-ups in soft light and in flash, and the whole front of the face. The change sits only in the creases. Near the nose, 0.9 % of pixels darken by more than 3 %, and the deepest by about 5 %. Open skin does not change. It is a small step. It is physically right, and it does not fix any single visible fault. The close-up cost is 2.051 and 2.059 ms, the same as before, because the shader already sampled the slot with a white fallback.

## Skin colour by region

### The problem

I measured skin colour in patches placed from the face's landmarks, under the flash that both pictures share, in L\*a\*b\*. Her whole face was 2–4 units too low in redness and 1–2 too low in yellowness. The places where a real face runs redder than its forehead, the nose and the upper lip, were too even. The cheek apples' blush against the forehead already matched (+4.2 against +4.7 in the photograph), so the blush needed nothing.

### How colour varies over a face

A face is not one colour with noise on it. The epidermis is thin and the capillary bed is dense at the nose tip, the wings of the nose and the upper lip, so those places run redder. The forehead is thicker and the cheek apples carry blush. The chin is usually less red than the lip above it. An adjustment that is too broad would leave a visible join between the face and the ears or neck, so the correction has to be local, smooth and placed from the geometry.

### What I changed

A new tool, `character.photo.hue`, shifts the head's local colour map in L\*a\*b\* with soft fields placed from the landmarks in the face report:

- over the forward face: +2 redness and +1 yellowness, fading toward the sides so the join to the body map does not show;
- at the nose tip and wings: +4 redness;
- at the philtrum and upper lip: +5 redness;
- at the chin: −2.5 redness and +1.5 yellowness, which takes back what the face field over-reddened there.

The tool keeps the original. I tried fine vessels, thin red lines drawn on the wings of the nose, and removed them. They did not read as vessels, and neither reference shows any at its resolution.

![Skin redness by region, before and after](/images/2026-12-14-pores-freckles-and-creases/hue-chart.svg "Redness (a*) of Mara's skin against the reference photograph, by region, under flash. The nose and upper lip, the two regions furthest off, moved the most.")

The values, as the difference from the photograph in redness and yellowness:

| Region | Before | After |
|---|---|---|
| Forehead | −2.2 / −1.1 | −0.9 / −0.4 |
| Cheek apple | −2.8 / −1.5 | −1.3 / −0.7 |
| Under the eye | −2.3 / −1.6 | −0.8 / −0.8 |
| Nose | −4.1 / −1.5 | −1.4 / −1.0 |
| Upper lip | −5.5 / −1.4 | −0.3 / −1.6 |
| Chin | +0.6 / −2.3 | +0.3 / −0.1 |

The patch on the jaw is in shadow in both pictures, so its numbers measure the light and not the skin. I left it alone. I checked front and ±40 and ±80 degree views in flash and soft light for even shifts, blotches, and seams toward the neck or the ears, and found none. In the game, in the lookdev scene after syncing the build folder, the map loads with no warnings. Only a map changed, so the cost did not.

## Results and open issues

Pores are dark pits of the right colour in uneven groups, at +0.01 ms. Freckles are brown, with a redness ratio of 0.55 against the photograph's 0.54. The crease bake darkens the ambient light and holds back the reflection at no cost. Every region's redness is within about 1.5 units of the photograph, the upper lip within 0.3.

Open issues:

- The freckle band's redness and yellowness are still under the photograph's.
- Pore darkening is −3.8 against −5.9.
- The crease bake is a small change. I kept it because it is physically right.
- The lash line, the white of the eye and the brows had faults of their own, covered in the next post.
