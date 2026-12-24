---
title: Mara's eyes and skin: catchlight, iris rim, sheen and colour
date: 2026-12-16
order: 1
summary: Fixing the catchlight, iris edge, eye-white shading, skin sheen and skin colour so Mara's face matches the reference photographs by measurement.
topics: faces, materials
cover: /images/2026-12-16-eyeballs-sheen-and-skin-colour/limbal-ring-profile.svg
---

Mara's face had been fitted to the reference photographs by measurement ([the face solve](/posts/2026-12-06-one-smooth-face-solve/) and [the skin and eye solve](/posts/2026-12-07-skin-and-eyes-solved/)). What she lacked was finish. Beside the photographs her irises looked like contact lenses, her skin was nearly matte and one pink all over, her lips were dry, her brows were loose and her hairline ended like a wig's.

Each fix had a measurable target. I laid the same patches on a photograph and on a render made under a rig that reproduces the photograph's light, and compared lightness (L) and two colour axes: a, red against green, and b, yellow against blue. A likeness report counts how many of its rows fall inside their bands, a tolerance set around the photographs' value for each row. This post covers the eye, the skin's sheen, and the colour steps that followed.

> **In short**
>
> - **Goal:** make the eyes and skin match the photographs on measured numbers, not by eye.
> - **Approach:** work out from optics what each photographic feature is (a lamp's reflection, a gradient, a film of tears), then reproduce that cause in the shader and the maps.
> - **What worked:** a smaller lamp for the catchlight, a soft iris rim, eye shading from depth, and a skin sheen driven by a per-zone strength.
> - **What did not:** a smoother skin, which only sharpened the sparkle; the tear line is only partly done.
> - **Result:** the likeness report went from 17 to 21 of 28 rows under flash, and the close-up cost stayed at 2.19 ms against a limit of 2.4.

![Luminance across the iris rim](/images/2026-12-16-eyeballs-sheen-and-skin-colour/limbal-ring-profile.svg "The target luminance across the rim, in iris radii. The painted ring at 0.97 was darker than anything in the photographs.")

## The catchlight shows how big the lamp was

Under my soft test light, a round grey patch lay over the black pupil and made the eye look like a shaded ball. The photographs show one small, round, sharp highlight.

The cornea is a wet, transparent dome. Seen from outside, it behaves like a small convex mirror with a radius under a centimetre, and it forms a small upright image of whatever is in front of it. The size of that image relative to the eye depends on the angular size of the lamp, its width divided by its distance. A small lamp far away gives a pinprick, and a large soft box close by gives a broad patch. The highlight sits where the mirror's normal bisects the directions to the camera and the lamp, so a highlight just above the pupil's centre means a lamp just above the lens.

![Two schematic eyes: a small round highlight and a broad grey disc](/images/2026-12-16-eyeballs-sheen-and-skin-colour/catchlight-and-lamp-size.svg "The highlight on the cornea is the lamp as a convex mirror shows it. A small lamp gives a small round highlight; a large one gives a broad disc over the pupil.")

My soft test light was a 60 cm lamp. The photographs fit a lamp about 12 cm across, just above the lens. The grey disc was therefore not a fault of the eye shader but the reflection of a lamp of the wrong size. I changed the test light to 12 cm and refitted its strength on the same skin patches. The average error on those patches went from 4.7 to 4.5 L, so the small lamp lit the skin as well as the large one. The highlight is still 0.22 of the iris's width where the photograph's is 0.16, because the lamp's size was fitted on skin patches too and I did not trade one against the other.

## The iris rim

The edge of the iris had a hard, nearly black outline in the render, which is what makes an eye look painted. In a photograph the iris darkens a little toward its rim and melts into the white over a fifth of its radius. This limbal ring is a gradient and not a line, because the cornea is a thick dome that shifts and blurs the iris edge when seen at an angle, and the translucent white lies over the rim.

The iris texture had been cut from a close-up photograph and laid into a painted eye, and the painted eye's own ring showed through where the two met. In linear luminance the ring lay at 0.97 of the iris radius and read 0.11, against 0.25 just inside and 0.67 just outside. With both pictures scaled to 130 pixels across the eye, the ring read 25 L in the render and 34 L in the photographs. Under flash the right and left eye read 26 and 24 L before and 32 and 33 L after, against the photographs' 35 and 33.5.

A new step reshapes the map's luminance by radius to a target table that eases from 0.175 at 0.92 of the radius up to 0.66 at 1.15, with one gain per radius and per 5 degrees round the pupil, because the painted ring is not quite round. The iris fibres and vessels are kept. The step also cools the outer iris, which the warmer lamp of the close-up photograph had made 3 to 4 b* too yellow, and removes a faint seam at 3 o'clock where the unrolled iris texture folds back.

## Shading the white under the lids

The whites went grey toward the nose. Where a lid meets the eyeball, a crease of skin keeps light off the eye, and a film of tears blurs the contact. Without a dark band the white runs bright right up to the lid and the eye looks like a ball set into a hole.

My shader computes that band from the depth prepass. For each pixel it takes 16 points on two rings, at 2 and 5 mm, turned each frame, and counts the share where something stands in front of the eyeball by more than its own curvature and less than a lid is thick. That share darkens the base colour.

The first version counted a point below the pixel as much as one above. Light comes from above and in front, so the lower lid and cheek keep little light off, and counted equally the white beside the nose stood 13 L under the photograph's. The lower lid now counts for half, and the band is warm, because light bounced in the crease is red, not grey. Against my ray-traced reference the eyes' mean error fell in all six light setups, for example from 0.81 to 0.67 stops under flash.

## The tear line

Both photographs show a thin bright line along the lids. Tears gather where a lid meets the eyeball, and surface tension pulls them into a concave curve about a quarter of a millimetre high. Somewhere on that curve the surface faces halfway between the lamp and the camera, and there it mirrors the lamp toward the lens as a tiny glint.

A quarter of a millimetre is smaller than a pixel except in a close-up, so the shader draws it only there. It reads the depth at four points along the eyeball's vertical, 0.075 mm apart, on each side of the pixel. A lid stands on one side only, so an uneven reading marks the pixel as a lid's edge. The upper lid is told from the lower by how far it stands off the eyeball: more than 0.4 mm, against flush with the cornea.

The close-up cost was 2.155 ms against 2.18 ms with the old shader, the same within noise. The result is partial: a short line at the top and almost nothing below.

## Sheen where the photographs have it

Her skin was nearly matte, while the photographs show a soft, broad glow on the lower forehead, the nose, the cheeks beside it and the cheekbones.

Skin reflects a few percent of the light at its surface. The reflectance when looking straight at the surface is 0.028 for skin, and the width of the highlight is set by roughness. A thin film of oil and sweat lies on top, so a skin shader uses two lobes: a broad one for the skin and a tighter one for the film. The film lobe makes a forehead or nose bridge shine while the side of the cheek stays matte. Mine already had two lobes, and the film lobe sparkles because it reads a normal tilted by noise at 0.14 and 0.35 mm.

So the sheen did not need a third lobe, and making the skin smoother in the zones did not work: lowering roughness from 0.7 to 0.4 moved a place's mean by under 1 L from the front and only made the sparkle sharper. What did the work was the strength. One channel of the packed material map holds a shine multiplier, and the shader scales that reflectance by it for both lobes. A multiplier of 3.9 gives a reflectance near 0.11 with roughness held near 0.6, so the highlight becomes broader and brighter together.

![The broad and the film lobe, scaled by the shine value](/images/2026-12-16-eyeballs-sheen-and-skin-colour/sheen-lobes.svg "Schematic of the skin specular. Scaling both lobes by the shine value, here 3.9, lifts the whole highlight and keeps the shape that the roughness gives.")

A tool lays this over the packed maps by zone, as Gaussian blobs placed from face landmarks with strengths between 1.5 and 3.9. The shine rises only where the skin faces forward, and two noises vary it by up to 0.3 either way so the glow is not an even satin. The sides of the cheeks, jaw, temples and hairline stay matte, as do the lips, lid rims and nostrils.

Glints are now sized by the skin itself and not by texture coordinates, which had made the shoulders glitter. Measured against the front photograph under flash:

| Measure | Before | After | Photograph |
|---|---|---|---|
| Brightest 1 % of skin over the middle value (L) | 13.1 | 15.8 | 17.0 (band 15.5 to 18.5) |
| Skin more than 20 L above the middle value | 0.06 % | 0.31 % | 0.28 % (band 0.2 to 0.35) |

Both rows pass, and the close-up cost stayed at 2.153 ms. In soft light she is still less dewy than the photograph: 12.9 L for the brightest 1 % against 16.

## Lips, skin colour, brows and hairline

The skin colour step is the one that generalises. Her skin was one pink all over, where the photographs show golden skin with pink cheeks. Her neck and chest were 5 b* short of yellow, the sides of the neck 3 to 6 a* too red, and the apples of the cheeks, forehead and chin 2 to 3 a* short.

The tool renders her front, head to chest, under both photograph rigs and takes the same patches in render and photograph, placed from the detector's landmarks. The averaged difference is an anchor at each patch. A smooth field runs through the anchors as a normalised Gaussian mean: near an anchor it equals the anchor, between anchors it blends, and far from all of them it takes the value the neck and chest need. The same field shifts the head's and body's colour maps by position, so the neck shows no join. After two passes every measured patch is within 3 in red and yellow of the photographs.

The other three steps were smaller. For the lips, the shader fades the skin's glints where the roughness shows a wet surface, since a film lies over the fine relief; without that the highlight was one milky haze. I regrew the brows to the band, thickness and combing measured on six brows in three photographs (thickness 2.5 to 3.8 mm against 2.4 to 3.5). The scalp's hard, greenish painted edge became a fade over centimetres, 6.6 mm from 20 to 80 per cent against 8 to 9 mm in the photographs, with 1,810 single hairs that bend and cross.

Two engine faults turned up on the way: skin tucked under her top was shaded as if buried and showed as dark red teeth beside the hem, and the importer never read the clothes' soft fabric sheen.

## Results and what did not go to plan

Under flash the likeness report went from 17 to 21 of 28 rows, and soft light stands at 10 of 20. The close-up cost was 2.19 ms against a limit of 2.4. The walking shimmer check kept a small miss, 0.33 against 0.3, which the [next post](/posts/2026-12-16-eye-corners-and-the-finished-face/) traces to the check itself.

- **The brow row still fails**, at −11.6 against −18.1. It reads one small disc on the brow's lower edge, and scanned top to bottom the brows are within 2 to 5 L, so I left it.
- **Open at the end of the work:** her eyes were 6 to 7 per cent narrow at the corners, the upper lids 4 L too light under flash and 8 under soft light, the painted edge at the nape remained, and soft-light sheen was 2.4 L short.
