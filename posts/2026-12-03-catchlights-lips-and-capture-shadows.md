---
title: Eye catchlights, lip fitting and a capture bug that hid shadows
date: 2026-12-03
order: 4
summary: A sharp eye catchlight, lips fitted by measured colour, and the capture setting that had removed lamp shadows from every picture of Mara.
topics: faces, lighting
cover: /images/2026-12-03-catchlights-lips-and-capture-shadows/dp24-eye.jpg
---

The details that make a face read as alive are small: the eyes, the lips, the hair's colour and the fullness of the cheeks. I took them one at a time and measured each against the reference portrait. I changed a value or a shader only where a measurement pointed at a cause. Part way through I found that every picture of Mara since the character work began had been rendered without lamp shadows, which changed how I read several earlier results. That bug is the most useful part of this post.

> **In short**
>
> - **Goal:** make Mara's eyes and lips read as alive, judged by measurement against the reference portrait.
> - **Approach:** move the key light near the camera axis, shade the cornea as a near mirror lit by a sphere light, and fit lip colour in linear light after aligning crops by the pupils.
> - **What worked:** a sharp catchlight, and a lower lip colour that matched within a few percent.
> - **What did not:** the lookdev captures ran with the player's saved settings, which had shadows on low, so no lamp cast a shadow. Several shader experiments chasing that were reverted.
> - **Result:** with shadows restored the hair is dark where it should be, and the reference look is still not reached.

## Catchlights and where the key light sits

Next to the portrait, Mara's eyes looked dead: no catchlight, a dark band under the brows, and lashes standing on the lid like a comb.

> **Background: catchlights and the key light.** The cornea is a wet, curved dome, so it acts as a small convex mirror. Every bright light in the room leaves a tiny, sharp reflection on it, the catchlight, which is what makes an eye look wet. Its position tells you where the light is: just above and to the side of the pupil's centre means a light close to the camera's axis.
>
> The direction of the main light, the key, also decides how much form is visible. Light from high above puts the brow ridge's shadow over the sockets. Light almost along the view direction lights every surface that faces the camera similarly. It hides the shadows that carry depth, which is why frontal flash looks flat, but it gives clean eyes and an even tone.

My key sat 32 degrees above the eyes, and the brow ridge shaded the lids. The portrait's catchlight sits just above and left of the pupil, which puts its key near the camera axis. I moved the key from (0.3, 1.45, −1.2) to (−0.12, 0.93, −1.6), about 9 degrees above the eyes, and widened its source radius from 0.12 to 0.2. The dark band under the brows went.

![Side view of a camera, a face and two key light positions](/images/2026-12-03-catchlights-lips-and-capture-shadows/key-light-side-view.svg "The key light before, 32 degrees above the eyes, and after, about 9 degrees above and near the camera axis.")

With the key moved, the pupil showed a soft grey glow and not a sharp spot. There were two causes, both in my cornea shading. My renderer models the size of a light by widening the specular lobe. A cornea is nearly a mirror, with a roughness around 0.04, and a widened lobe has a long tail that lays a grey glow over the black pupil. Second, my specular anti-aliasing raises roughness where a normal varies within a pixel, and it had lifted the cornea's roughness from 0.04 to about 0.65. The cornea's curve is resolved geometry, not sub-pixel bumps.

I made two changes. The light's disc is now evaluated by its representative point (Karis, 2013): take the point on the sphere nearest to the mirror reflection ray, shade toward it at the film's own roughness, and scale by (alpha / alpha')² to keep the energy right. The cornea's specular anti-aliasing is also capped at 0.0002 on alpha squared, so its roughness stays what the geometry says. The catchlight is now a small, sharp white spot.

Lashes became two segments: the first 40 percent leaves the lid toward the camera, and the rest turns up on the upper lid and down on the lower, so from the front the roots read as one dark line with the tips above. I also raised the iris radius from 5.8 to 6.4 mm, since the portrait's iris is 0.196 of the pupil spacing across and Mara's was 0.177. Eye luma then measured 0.461 against 0.418 in the portrait (0.497 before), and eye detail 0.101 against 0.104 (0.080 before).

![An eye before and after the catchlight change](/images/2026-12-03-catchlights-lips-and-capture-shadows/dp24-eye.jpg "Top: before. The pupil is a flat dark disc and the lashes stand off the lid. Bottom: after. A small catchlight sits above the pupil's centre and the lashes curl.")

## Measuring in a way that survives a moving head

The idle animation moves the head a few pixels from one capture to the next, so a crop at fixed pixel positions sat 5 px off. I now find the pupils in each render from the catchlights, the brightest small spots on the eyes, and align every crop on them. The portrait is aligned the same way, so crops cover the same region.

For colour I compare in linear light and not in display values, because ratios between channels change under gamma encoding. In linear light a ratio of 1.6 means 60 percent more light in that channel at any exposure. Both images also go through the same tone curve, since two different curves cannot be compared channel by channel. The median of each channel over a region gives one RGB triple.

## Fitting the lips

Aligned by the pupils, the upper lip was 34 percent of the lips' height against the portrait's 41 percent. From the front it was also a dark, saturated band with a hard edge that read as lipstick and liner. I tested the shape first: tilting the lip up in sculpt moved its luma only from 0.44 to 0.45, so the darkness was the paint and not the shading. I softened the upper border from 0.35 to 0.7 mm, removed the darker colour toward the lips' edges, which outlined them like liner, and made the upper lip take 50 percent of the lip colour instead of 85. In the sculpt layer I rolled the upper vermilion forward by 1.1 mm and cut a 0.4 mm dip for the cupid's bow.

| Linear RGB | Upper lip | Lower lip |
|---|---|---|
| Portrait | 0.715 / 0.403 / 0.421 | 0.851 / 0.476 / 0.601 |
| Before | 0.59 / 0.178 / 0.185 | 0.792 / 0.42 / 0.451 |
| After | 0.715 / 0.406 / 0.388 | 0.792 / 0.42 / 0.451 |

![The upper lip before and after](/images/2026-12-03-catchlights-lips-and-capture-shadows/dp26-upper-lip.jpg "Top row: the lit render. Bottom row: clay. Left: before. Right: after, with the border softened and the upper lip's colour lowered.")

After the capture fix below, I measured the lips over the cheek again. My lower lip's green was 1.6 times the portrait's and its blue 1.4 times, so the lips were nearly the skin's colour. The lip colour value is not what appears on screen, because the paint mixes it 85/15 with the skin, so I worked the target back through that mix, from 0.33 / 0.118 / 0.106 to 0.30 / 0.058 / 0.058. The lower lip then matched within a few percent, with median luma 0.557 against 0.533 (0.632 before). Near the corners the seam was a black slit: rays through the sculpt layer passed clean through the mouth, through a gap up to 1.2 mm tall. Four narrow grabs closed it to 0.6 mm, and larger moves made the upper edge cross into the lower lip as a saw-tooth, so I kept the smaller ones.

## The capture bug: no lamp shadows

At three-quarter view Mara's brows and lashes rendered grey-white and her hair a flat grey. The problem had been open since before the catchlight work.

The photo capture tool runs the game with a flag that the game did not count as an automated run. Automated runs, such as benchmarks, use the authored graphics settings. Other runs read the player's saved settings, so the capture read a file dated 2026-11-10 with shadows set to low. At that level no lamp casts a shadow, and only contact shadows remain.

So every character picture since the work began lacked lamp shadows. The portrait lighting has a rim light behind and above the character, and without a shadow it lit the brows, lashes and front-facing hair straight through her head.

> **Background: why hair needs that shadow.** A surface normally receives diffuse light proportional to N·L, which is zero when it faces away from the light. Hair is thin and lets light through, so my hair shading has no such gate: a strand lit from behind is meant to glow. Without a gate, a rim light behind the head would light the hair facing the camera, and the only thing that stops it is the shadow map, because the head blocks the light between the lamp and those strands.

### How I found it

1. Zeroing the hair's ambient sheen changed nothing.
2. Turning the scene's lights off one at a time showed it: with the rim off the brows went dark, and with only the rim on they glowed white while the face stayed dark.
3. The shadow-visibility debug view showed the whole face unshadowed from the rim, even at the smallest bias.
4. The editor counted 20 shadow faces, but the capture's log said it was using the saved settings file, so the two used different settings.

Photo captures now count as automated runs, and the log says the settings were not loaded from the saved file.

![The rim light alone, before and after](/images/2026-12-03-catchlights-lips-and-capture-shadows/dp25-rim-only.jpg "Only the rim light on. Left: without lamp shadows, the hair and brows glow through the head. Right: with shadows, the hair is dark.")

![Three-quarter view before and after the capture fix](/images/2026-12-03-catchlights-lips-and-capture-shadows/dp25-shadows-tq.jpg "Left: before. Right: after. The near brow is dark, the hair has shadowed depth and it throws a shadow on the cheek.")

While I was still looking for the cause I had tried a full-occlusion shadow for the hair's fibre lobes, a card's shadow normal turned toward the light, two-sided shadow casters, and groom changes to lift the crown. I reverted them all. With shadows working, two-sided casters measured the same (far brow p95 82 against 78).

The front view barely changed, because that key sits near the camera: cheeks 0.622 against 0.607, forehead 0.722 against 0.726, nose 0.634 against 0.648. Costs were unchanged, because my benchmarks were already automated runs. Earlier tuning of hair colour, sheen and exposure was judged on pictures without lamp shadows, so I treat it as worth rechecking.

## Results

Other attempts that failed are worth recording. A smoother nose bridge and a raised nasal root did not raise the bridge highlight, because with the key near the axis its reflection lands on the forward-facing nose tip and not the bridge. Painting a paler, smoother stripe as makeup did raise the median to match (0.703 against 0.697), and the p99 only part of the way (0.784 against 0.868). Raising hair density, ragged card roots and painting the scalp green showed that the speckled grey crown is the cap cards seen from above, not bare scalp.

The character cost at 1440p is 1.82 ms close up, 0.55 ms at 3 m and 0.31 ms at 6 m, inside the budget of 2.5 and 0.6 ms. The reference look is not reached. In order of what reads most wrong:

- the hair, with cards visible as flat strips, flat on top and a pale line along the part;
- the brows, which take a grey-white sheen in three-quarter view;
- the eyes' dark corner pockets and the dark band beneath the brow;
- the lips, which are smooth and one colour with no glints;
- the skin, which is evenly lit with a strong specular sheet on the forehead.
