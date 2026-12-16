---
title: Eyeballs, skin sheen and skin colour for Mara
date: 2026-12-16
order: 1
summary: A softer limbal ring, a catchlight sized by the lamp, a tear line along the lids, a skin sheen laid by zone, and the colour, lip, brow and hairline steps that closed the finishing plan.
tags: materials, renderer, tools
cover: /images/2026-12-16-eyeballs-sheen-and-skin-colour/limbal-ring-profile.svg
---

By 16 December Mara, my character, had a face that earlier work had fitted to the reference photographs by measurement ([the face solve](/posts/2026-12-06-one-smooth-face-solve/) and [the skin and eye solve](/posts/2026-12-07-skin-and-eyes-solved/)). What she lacked was finish. Beside the photographs her irises looked like contact lenses, her skin was nearly matte and one pink all over, her lips were dry, her brows were loose and her hairline ended like a wig's. The finishing plan for the character lists these as steps Z9 to Z15, and this post covers the eyeballs, the sheen and the last four steps. The work is on the branch `characters/z7-sockets`, merged to master later the same day (the [next post](/posts/2026-12-16-eye-corners-and-the-finished-face/) covers that). Nothing is pushed.

Each step had a measurable target. I laid the same patches on a photograph and on a render made under a rig that reproduces the photograph's light, and compared lightness (L) and the two colour axes, a (red against green) and b (yellow against blue). The likeness report counts how many of its rows fall inside their bands, a tolerance set around the photographs' value for each row.

## The catchlight says how big the lamp was

Under my soft test light a round grey patch lay over the black pupil and made the eye look like a shaded ball. The reference photographs show something else: one small, round, sharp highlight.

> **Background: the catchlight as a measure of the lamp.** The cornea is a wet, transparent dome. Seen from outside it behaves like a small convex mirror, with a radius of curvature under a centimetre. A convex mirror forms a small, upright virtual image of whatever is in front of it. For a distant object the image is a point-like copy at half the radius behind the surface, and its size is the object's size multiplied by that distance and divided by the object's distance. So the catchlight's size relative to the eye depends on the angular size of the lamp, which is its width divided by its distance. A small lamp far away gives a pinprick and a large soft box close by gives a broad patch. The highlight sits where the mirror's normal bisects the directions to the camera and the lamp, so a highlight just above the pupil's centre means a lamp just above the lens.

![A schematic of two eyes with a small round highlight and a broad grey disc](/images/2026-12-16-eyeballs-sheen-and-skin-colour/catchlight-and-lamp-size.svg "Schematic: the highlight on the cornea is the lamp as a convex mirror shows it. A small lamp gives a small round highlight; a large one gives a broad disc over the pupil.")

My soft test light, the rig that reproduces the soft-light reference photographs, was a 60 cm lamp. The photographs show one small round highlight, which fits a lamp about 12 cm across, just above the lens. So the grey disc was not a fault of the eye shader. It was the lamp's reflection, and the lamp was the wrong size. I changed the soft light to a 12 cm lamp and refitted its strength on the same skin patches. The average error on those patches went from 4.7 to 4.5 L, which means the smaller lamp lit the skin as well as the larger one did. The lights in the game itself were not touched.

What is left: the soft light's highlight is 0.22 of the iris's width and the photograph's is 0.16. The lamp's size was fitted on skin patches as well, and I did not trade one against the other.

## The limbal ring

The second problem was the edge of the iris. In the render it had a hard, nearly black outline, which is what makes an eye look painted.

> **Background: the limbus.** The limbus is where the transparent cornea meets the white sclera and the iris's edge sits behind it. In a photograph the iris darkens a little toward its rim and then melts into the white over a fifth of its radius. The soft darkening is the limbal ring. It is a gradient and not a line, for two reasons. The cornea is a thick dome, and looking through its edge at an angle the iris appears slightly shifted and blurred. And the sclera's translucent tissue lies over the rim's edge, so the transition is cut by a soft film and not by a sharp border.

In my eyes the iris texture had been cut out of a close-up photograph and laid into a painted eye. Where the cut melted into the painting, the painted eye's own ring showed through. Measured in linear luminance, the ring lay at 0.97 of the iris's radius and read 0.11, against 0.25 just inside it and 0.67 just outside. With both pictures scaled to 130 pixels across the eye, the ring read 25 L in the render and 34 L in the photographs. Under flash at 0.92, the right and left eye read 26 and 24 L before and 32 and 33 L after. The photographs read 35 and 33.5.

![A chart of luminance across the iris rim: the painted ring dips to 0.11 and the target eases from 0.175 to 0.66](/images/2026-12-16-eyeballs-sheen-and-skin-colour/limbal-ring-profile.svg "The target luminance across the rim, in iris radii. The painted ring at 0.97 was darker than anything in the photographs.")

I wrote `photo.iris_rim` to bring the map to the photographs' fall. It reshapes the luminance by radius and direction to a target table (0.185 at 0.85, 0.175 at 0.92, 0.22 at 0.96, 0.42 at 1.0, 0.54 at 1.03, 0.61 at 1.07, 0.66 at 1.15), with one gain per radius and per 5 degrees round the pupil because the painted ring is not quite round; the iris fibres and vessels are kept. It cools the outer iris: the close-up photograph was lit by a warmer lamp, and its outer half read 3 to 4 b* yellower and 2 to 3 a* redder than the other photographs, hazel where they show grey-green. And it closes a faint horizontal seam at 3 o'clock, where the unrolled iris texture folds back the arc that the lid hides, by melting the measured step into both sides over 24 degrees. Like the other photo steps it marks the map it writes, refuses a marked map, and keeps the original in a `Saved` folder.

## The white of the eye under the lids

The whites went grey toward the nose. They are shaded by a lid band, a soft dark ring where the lids stand over the eyeball.

> **Background: why an eye needs occlusion.** Where a lid meets the eyeball the eye lies in a crease of skin that keeps light off it, and the film of tears blurs the contact. Without a dark band the white runs bright right up to the lid and the eye looks like a ball set into a hole. Real-time characters draw this as an eye occlusion shell, or compute it from depth.

My shader computes it from the prepass depth. For each pixel it takes 16 points on two rings at 2 and 5 mm, turned each frame, and counts the share where something stands in front of the eyeball by more than its own curvature and less than a lid is thick. That share darkens the base colour.

The earlier version counted a point under the pixel for as much as one above it. Light comes from above and in front, so the lower lid and the cheek keep little light off, and counted equally the white beside the nose stood 13 L under the photograph's. The lower lid now counts for half, and the band's power per channel (0.85, 1.05, 1.1) is warm, because light bounced in the crease is red and not grey. At 0.15 to 0.2 of the eye's width from the nose the white read 42 / 45 and 49 / 61 in two measurements before and 45 / 52 and 58 / 63 after, against the photographs' 55 to 66 and 57 to 62. Against my ray-traced reference the eyes' mean error fell in all six light setups, for example 0.81 to 0.67 stops under flash.

## The tear line

Both photographs show a thin bright line along the lids: small bright dots on the lower lid's edge under the catchlight, and one at the upper lashes.

> **Background: the tear meniscus.** Tears gather where a lid meets the eyeball. Surface tension pulls them up the eyeball in a concave curve, about a quarter of a millimetre high. Along it the surface turns by about a radian, from facing as the eyeball does to facing as the lid's rim does. Somewhere on the curve the surface faces halfway between the lamp and the camera, and there it mirrors the lamp toward the lens as a tiny glint.

A quarter of a millimetre is smaller than a pixel except in a close-up, so the shader draws it only there. `EyeFilm` reads the depth at four points along the eyeball's vertical, 0.075 mm apart, on each side of the pixel. A flat face of the eyeball lies as far in front on one side as behind on the other, and a lid is on one side only. The difference is the unevenness, and where it exceeds a small threshold the pixel is at a lid's edge. How fast it grows between the taps places the edge, so the curve is smooth.

The upper lid is told from the lower by how far it stands off the eyeball, more than 0.4 mm against flush with the cornea. I first used the half of the eye's texture, and a review showed that the texture turns with the gaze, so looking down put the lower lid in the upper half. Where the film is found the shader tilts the normal toward the lid's way and sets the roughness to the lobe one pixel of film needs, since a pixel holds many facings. It fades out as the pixel grows past the film's height.

The close-up cost of the eye step was 2.155 ms against 2.18 ms with the old shader, the same within noise (limit 2.4). The result is partial. Mine gives a short line at the top and almost nothing below, and from 33 degrees the lamp shows as two extra soft patches on the white.

## Skin sheen where the photographs have it

Her skin was nearly matte all over. The photographs show a soft, broad glow on the lower forehead, the nose, the cheeks beside it and the cheekbones, and a little on the shoulders.

> **Background: how a skin shader makes sheen.** Skin reflects a few percent of the light at its surface. Its strength at normal incidence is F0, 0.028 for skin (an index of refraction of about 1.4), and its width is set by roughness. A thin film of oil and sweat lies on top, so most skin shaders use two lobes, a broad one for the skin and a tighter one for the film. The film lobe is what makes a forehead or a nose bridge shine while the cheek's side stays matte. Lower roughness narrows a highlight to a hard spot; higher F0 at the same roughness makes the same highlight brighter.

My skin shader already had two lobes. The broad lobe uses the skin's roughness. The film lobe uses 0.4 of it and takes 0.4 of the specular energy. It also reads a normal tilted by two octaves of noise at 0.14 and 0.35 mm, so the film sparkles and does not form a smooth satin band. That part existed from the earlier work on skin glints.

So the sheen is not a third lobe. I tried making skin smoother in the zones first, and on test maps a smoother skin only made the sparkle sharper: lowering roughness from 0.7 to 0.4 moved a place's mean by under 1 L from the front. The shine strength did the work. In the packed material map one channel holds a shine multiplier, and the shader scales F0 by it (`0.028 * shine`), for both lobes. Raising that multiplier up to 3.9 gives F0 near 0.11 with roughness held at about 0.6, and the highlight becomes broader and brighter at once.

![A schematic of the broad and the film lobe, scaled by the shine value](/images/2026-12-16-eyeballs-sheen-and-skin-colour/sheen-lobes.svg "Schematic of the skin specular. Scaling both lobes by the shine value, here 3.9, lifts the whole highlight and keeps the shape that the roughness gives.")

The new tool `photo.sheen` lays this over the packed maps by zone: the lower forehead, the bridge and tip of the nose, the cheek beside the nose, the cheekbone, the mouth's corner, the philtrum and the chin. Each zone is a Gaussian blob placed from a face landmark with a strength between 1.5 and 3.9. The shine is raised only where the skin faces forward, and two noises vary it by up to 0.3 either way, so the glow is not an even satin. The cheeks' sides, jaw, temples and hairline keep their matte, and so do the lips, lower lid rims and nostrils.

The shoulders first looked like glitter, because the skin's glints were sized by the texture's coordinates and the body's texture is stretched further than the face's. The shader now sizes them by the skin itself, and her face looks the same as before. The glow on the shoulders, collarbones and upper chest is weaker than on the face.

Measured against the front photograph under flash:

| Measure | Before | After | Photograph |
|---|---|---|---|
| Brightest 1 % of skin over the middle value (L) | 13.1 | 15.8 | 17.0 (allowed 15.5 to 18.5) |
| Skin more than 20 L brighter than the middle value | 0.06 % | 0.31 % | 0.28 % (allowed 0.2 to 0.35) |
| The middle value | 62.5 | 62.5 | 62.1 |

Both sheen rows pass and the close-up cost stayed at 2.153 ms. A review found glow on the wet lid rims and in the nostrils, a half-finished result if the body step failed, and a glint size stored in the pupil's slot; I fixed all four. In soft light she is still less dewy than the photograph (12.9 L against 16 for the brightest 1 %), and its forehead glow reaches lower, toward the brows. The tool is separate from the painter's matte step, so a rebuild needs it run again.

## Lips, skin colour, brows and hairline

The last four steps of the plan, Z11, Z12, Z14 and Z15, took the rest of the day. The skin colour method is the one that generalises.

**Skin colour (`photo.skin_tone`).** Her skin was one pink all over, where the photographs' is golden with pink cheeks. Her neck and chest were 5 b* short of yellow, the neck's sides 3 to 6 a* too red, and the cheeks' apples, forehead and chin 2 to 3 a* short. The tool renders the front, head to chest, under both photograph rigs and takes the same patches in render and photograph, placed from the detector's landmarks. The difference averaged over both rigs and both sides is an anchor at the render's patch. A smooth field runs through the anchors: a normalised Gaussian mean, the sum of each anchor's difference times its weight divided by the sum of the weights, so it equals an anchor nearby and blends between them. Far from every anchor it takes the value the neck and chest need. The same field shifts the head's and the body's colour maps by position on the body, so the neck shows no join. After two passes every measured patch is within 3 in red and yellow of the photographs. A second pass, `--set eyes`, treats the sockets alone: the red patches beside the nose become the photographs' olive shadow and the under-eye takes their cooler tone.

**Lips (`photo.lips`).** Fine furrows fan across the lip, a thin wet film breaks into separate drops, and the colour edge is soft. The shader fades the skin's glints where the roughness shows a wet surface, because a film lies over the fine relief. Without that the highlight was one milky haze.

**Brows (`photo.brows`).** Regrown to the band, thickness and combing I measured on six brows in three photographs, with a soft shade under the hairs. The band's middle lies within about 1 mm of the first photograph, the thickness is 2.5 to 3.8 mm against 2.4 to 3.5, and there are 148 fewer triangles.

**Hairline (`photo.hairline`).** The scalp's painted shade ended in a hard, greenish edge and the single fine hairs stood in a comb. The shade now fades in over centimetres, the edge strands are finer, and 1,810 single hairs bend and cross. The fade from 20 to 80 per cent spans 6.6 mm (photographs 8 to 9 mm; the old edge 6.0 mm of hard line and darts), with no hair segment through the skin.

Two engine faults turned up on the way. Skin tucked under her top was shaded as if buried and showed as dark red teeth beside the hem; it now takes the shade of the bare skin beside it (`VertexOcclusion` version 4). And the clothes' soft fabric sheen had been in the file all along, but the importer never read it (importer version 20).

## Results

Under flash the likeness report went from 17 to 21 of 28 rows over Z11 to Z15, with soft light at 10 of 20. The close-up cost was 2.19 ms (limit 2.4) and all 118 engine test programs passed. The walking temporal check kept a known small miss (0.33 against 0.3). A review held up six findings and I fixed four, among them a hard-edged scalp patch at the back of the head and a hard end to the lips' finish inside the mouth.

## What did not go to plan

- **The triangle budget was never broken.** The plan counted 162,000 and wanted 12,000 hair cards gone. Those 35,572 card triangles are dropped at import whenever the strands exist, so she draws 127,712 of 150,000.
- **The brow row still fails** (-11.6 against -18.1). It reads one small disc on the brow's lower edge, and scanned top to bottom the brows are within 2 to 5 L, so I left them.
- **I ran the 118 programs directly,** so the Python test set under `ctest` did not run. It was failing, and the [next post](/posts/2026-12-16-eye-corners-and-the-finished-face/) covers what that showed.

Still open: her eyes were 6 to 7 per cent narrow at the corners, the upper lids 4 L too light under flash and 8 under soft light, the painted edge at the nape remained, and soft-light sheen was 2.4 L short.
