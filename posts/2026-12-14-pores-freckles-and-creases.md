---
title: Making pores, freckles and regional colour read as skin
date: 2026-12-14
order: 2
summary: Pores were orange dots and freckles looked like a blush. Measuring in L*a*b* showed why: melanin and blood need different treatment.
topics: faces, materials
cover: /images/2026-12-14-pores-freckles-and-creases/pores-chart.svg
---

At head distance Mara's skin read well. It had a scatter pass, pigment-based colour, a painted map built from the reference photographs, and the glints and wet patches I had added earlier that day. In close-ups, faults showed up only when I laid a crop of her cheek beside a close-up reference photograph and measured both. The pores were orange dots. The freckles looked like a blush. The creases at the nose and the lid were about as bright as open skin, and the whole face was a little pale in red.

This post covers three of those faults: pores, freckles and colour by region. The base skin model is described in [the character tool](/posts/2026-12-02-character-tool/) and [the realism tools](/posts/2026-12-02-realism-tools/). The eyes and brows from the same day are in [the lash line, eyes and brows](/posts/2026-12-14-lash-line-eyes-and-brows/).

> **In short**
>
> - **Goal:** make pores, freckles and colour by region match the reference photographs in colour as well as in count.
> - **Approach:** measure every detail in L\*a\*b\* as redness lost per unit of darkening, which separates blood from melanin, then correct the shader or the map that causes the difference.
> - **What worked:** a pore's own shadow, an equal detail gain in every channel, and a freckle that darkens toward brown.
> - **What did not:** the 2 to 6 mm mottle in my render stayed too strong, and the baked crease occlusion changed little.
> - **Result:** a pore's colour ratio went from 0.78 to 0.51 against the photograph's 0.42, freckles from 0.68 to 0.55 against 0.54, and every region's redness is within about 1.5 units.

## Measuring in L\*a\*b\*

> **Background: why L\*a\*b\*.** RGB mixes brightness and colour in every channel, so "the red channel is 0.05 lower" does not say whether something is darker or redder. CIE L\*a\*b\* separates them. L\* is lightness, a\* runs from green (negative) to red (positive), and b\* from blue (negative) to yellow (positive). A patch that is darker and redder shows as a lower L\* and a higher a\*, and the two changes can be compared directly. I convert the render and the photograph the same way.

I call a\* redness and b\* yellowness. The most useful number was a ratio: how much redness a dark detail has per unit of lightness it loses. A detail that is red inside, like a blush or a capillary, has a high ratio. A brown detail, like a freckle, has a lower one. The ratio told me which details had the wrong kind of colour, which a brightness comparison could not.

## Pores

On a patch of cheek in soft light, a pore in the photograph is 5.9 L\* units darker than the skin around it. Mine were 2.7 darker, with 0.78 units of redness per unit of darkening where the photograph has 0.42. The result was a regular grid of pale orange dots, not dark pits.

| | Reference photograph | Before | After |
|---|---|---|---|
| Pore darkening (L\*) | -5.9 | -2.7 | -3.8 |
| Redness per unit of darkening | 0.42 | 0.78 | 0.51 |
| Yellowness per unit of darkening | 0.26 | 0.52 | 0.32 |
| Visible dots per cm² | 22 | 19, and 42 with the shadow alone | 30 |

![Redness and yellowness per unit of darkening in a pore](/images/2026-12-14-pores-freckles-and-creases/pores-chart.svg "The colour of a pore's darkening on the cheek in soft light. Before, the pores were about twice as red and yellow per unit of darkening as the photograph; after, they are close.")

> **Background: how pores occlude and scatter light.** A pore is a pit a fraction of a millimetre across. Its walls block part of the light that would reach its floor, and a pit is shadowed from every direction except the ones near its axis. That self-shadowing is why a pore is a dark spot under a hard light. Skin is also translucent: light enters, scatters under the surface and leaves some distance away, with red travelling farthest and blue least. A pit therefore gets light back from the skin around it, and that returned light is richer in red than the direct light that was blocked.
>
> A renderer needs both effects. The shadowing needs the pit's depth, stored as a small occlusion value in a texture. The scattering is done in screen space after lighting, by blurring the lit image with a different width per colour channel, red widest. A blur alone would erase the pores, so a second step adds the lost detail back as the ratio of unblurred to blurred light, scaled by a gain.

Two faults in my version combined into the orange dots.

- **The pit never shaded its own light.** Direct diffuse light reached the pore's floor at full strength, so a pore lost the white sheen of its surroundings and was no darker than them.
- **The detail restore was weakest in red.** The gain was (0.5, 0.7, 0.8) for red, green and blue. A dark pore is a drop in the ratio of unblurred to blurred light, and with a smaller red gain the red channel got back less of that drop, so every dark detail in the face stayed redder than the skin around it.

The detail gain is now 0.75 in all three channels. The scatter still blurs red furthest, so red still bleeds into shadows, but the restored detail is no longer tinted. The diffuse term is also multiplied by a factor that falls to 0.5 at the deepest cavity, before the scatter passes, so the scatter returns some of that light from the surroundings as a real pit does.

With the shadow on, every painted pore showed, on a near-regular grid of 42 per cm². Real skin has fewer visible pores in uneven groups. A tool now gives each pore in the cavity channel its own depth: a random share multiplied by a cluster field with a 4 mm scale. About half the pores become shallow enough to drop out of view and a third become deeper than painted. The result is 30 visible dots per cm² against 22, a darkening of -3.8 and a colour ratio of 0.51. The pores are not fully matched, but they are the right colour, which was the larger fault, and no longer a grid.

The 2 to 6 mm luma variation of my render read 1.29 against the photograph's 0.84, and I did not fix it. A flat normal map, a colour map without that band, smoothed roughness and calmed vertex normals did not move it. What remained was a pale pattern of cells about 1.5 mm across with red edges, in the colour map's 0.5 to 2.5 mm band, which also holds the freckles.

## Freckles and the two pigments

The count of spots was right: 12.4 per cm² for spots 0.4 to 1.5 mm across, against 10.5 in the photograph. Their colour was wrong. They looked like a blush, red and soft, where a freckle is brown with a crisp edge.

> **Background: the two skin pigments in L\*a\*b\*.** Nearly all of skin's colour comes from two absorbers. Melanin is in the epidermis. It absorbs across the visible range and most strongly in blue, so more melanin makes skin darker and more yellow-brown. Haemoglobin is in the blood of the dermis below. It absorbs green and blue and leaves red, so more blood makes skin redder and a little darker.
>
> A spot of extra melanin lowers L\* and raises b\* with a modest rise in a\*. A patch of extra blood raises a\* strongly with a smaller drop in L\*. That is why redness lost per unit of lightness is a diagnostic: a spot with the ratio of a blush is not a freckle, whatever its size.

The pigment model already used both, so it was correct in principle. The finished colour map was wrong in two ways. Its 0.5 to 2.5 mm band, where freckles live, was too red and too flat. Then the screen-space scatter spread red into every dark spot, because red has the widest reach, and made it redder again.

A tool now edits that band of the finished map in L\*a\*b\*. It raises the band's luma by a factor of 1.8, so spots get darker and the gaps lighter. It cuts the band's redness to 0.4 of its value and takes 1.6 units of redness from each spot per unit of darkness, so a darker spot is browner and not redder. And it adds 0.2 units of yellowness per unit of darkness, the melanin direction. Lips, lids, brows and the sides of the head are left alone.

| | Reference photograph | Before | After |
|---|---|---|---|
| Spots (0.4 to 1.5 mm) per cm² | 10.5 | 12.4 | 12.4 |
| Redness per unit of darkening | 0.54 | 0.68 | 0.55 |
| 0.5 to 2.5 mm band, luma | 0.82 | 0.53 | 0.75 |
| 0.5 to 2.5 mm band, yellowness | 0.57 | 0.27 | 0.36 |

The band's redness (0.40 against 0.56) and yellowness stay under the photograph's. Pushing the yellowness further gave spots yellower than the photograph's, so I stopped.

## Colour by region

I measured skin colour in patches placed from the face's landmarks, under the flash that both pictures share. Her whole face was 2 to 4 units too low in redness and 1 to 2 too low in yellowness. The nose and the upper lip, where a real face runs redder than its forehead, were too even. The cheek apples' blush against the forehead already matched (+4.2 against +4.7), so the blush needed nothing.

A face is not one colour with noise on it. The epidermis is thin and the capillary bed dense at the nose tip, the nose wings and the upper lip, so those places run redder. The forehead is thicker, the cheek apples carry blush, and the chin is usually less red than the lip above it. A correction that is too broad leaves a visible join with the ears or neck, so it has to be local, smooth and placed from the geometry.

A tool shifts the head's colour map with soft fields placed from the landmarks: +2 redness and +1 yellowness over the forward face, fading toward the sides, +4 redness at the nose tip and wings, +5 at the philtrum and upper lip, and -2.5 redness and +1.5 yellowness at the chin to take back what the face field over-reddened. I also tried drawing fine vessels on the wings of the nose and removed them: they did not read as vessels, and neither reference shows any at its resolution.

![Skin redness by region, before and after](/images/2026-12-14-pores-freckles-and-creases/hue-chart.svg "Redness (a*) of Mara's skin against the reference photograph, by region, under flash. The nose and upper lip, the two regions furthest off, moved the most.")

| Region | Before (redness / yellowness) | After |
|---|---|---|
| Forehead | -2.2 / -1.1 | -0.9 / -0.4 |
| Cheek apple | -2.8 / -1.5 | -1.3 / -0.7 |
| Under the eye | -2.3 / -1.6 | -0.8 / -0.8 |
| Nose | -4.1 / -1.5 | -1.4 / -1.0 |
| Upper lip | -5.5 / -1.4 | -0.3 / -1.6 |
| Chin | +0.6 / -2.3 | +0.3 / -0.1 |

The patch on the jaw is in shadow in both pictures, so its numbers measure the light and not the skin; I left it alone. Front and 40 and 80 degree views in flash and soft light show no blotches or seams toward the neck or ears.

## A small step: creases

The face had no baked occlusion, so crease-scale detail was lit as open skin. I baked the head's short-range occlusion in Blender with rays out to 2 cm, 64 samples, in about 7 seconds. The engine takes the lower of the baked map and the screen-space occlusion, so nothing is darkened twice. Only about 0.9 % of pixels near the nose darken by more than 3 %, and the deepest by about 5 %. It is physically right and fixes no single visible fault.

## Results

- **Pores** are dark pits of the right colour in uneven groups. The cost is +0.01 ms against a budget of 2.5 ms.
- **Freckles** are brown, with a redness ratio of 0.55 against the photograph's 0.54.
- **Regions** are within about 1.5 units of the photograph in redness, the upper lip within 0.3.

Still short: pore darkening is -3.8 against -5.9, and the freckle band's redness and yellowness are under the photograph's. The lash line, the white of the eye and the brows had faults of their own, covered in the next post.
