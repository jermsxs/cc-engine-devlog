---
title: A comparison kit, a hue-preserving tone curve and a sculpt layer
date: 2026-12-03
order: 1
summary: A fixed comparison kit, a hue-preserving tone curve, a sculpt layer that survives rebuilds and a hair groom, for judging Mara by numbers.
topics: faces, image
cover: /images/2026-12-03-review-kit-and-tone-curve/front-5-strokes-fitted-cards.jpg
---

Mara, the character I built the day before ([the character tool](/posts/2026-12-02-character-tool/)), stood in the hallway and read as a game character. The next phase aims at something harder, a portrait that could pass for a photograph. The target is a soft-lit, front-on portrait photograph that I have permission to use. It stays in a folder that is never published, and I call it the reference portrait. I set myself the rule of judging every change against it with numbers, and not by eye alone.

> **In short**
>
> - **Goal:** make progress toward a photographic portrait measurable and repeatable.
> - **Approach:** a fixed comparison kit that renders the same shots every time, region measures against the reference, a hue-preserving tone curve, a sculpt layer stored apart from the mesh, and a hair groom built from guide curves.
> - **What worked:** the tone curve moved skin hue 2.5 to 5.6 degrees nearer the reference, and the sculpt layer and groom survive rebuilds.
> - **What did not:** 47 small sculpt strokes matched the outline within 5 mm and made a lumpy face.
> - **Result:** I can say with numbers whether a change moves Mara toward or away from the reference. She does not yet look like a photograph.

## The comparison kit

When I look at a face in an editor viewport, I change the angle, light and zoom between two looks, and after an hour I cannot say whether a change helped. A comparison kit removes those variables: a fixed set of cameras, lights and captures, rendered the same way every time. Mine renders one shot list from the Release build with the clock frozen, so skin, hair and grain are identical from run to run. It has the front at 85 mm in a soft-window rig, the same shot in clay, a three-quarter view, a profile, an eye at 100 mm, the crown and the full figure. Blinks are off during captures, because a half-closed eye in a comparison is noise.

A comparison of whole images mixes wall colour, shirt, hair and background, so I compare regions: cheek, forehead, nose, lips, eye and hair, marked once on the reference and once on my render. For each region the comparison reports luma and saturation, hue in degrees, a detail spectrum (image energy in bands of 1, 2, 4 and 8 pixels) and the number and width of highlight glints. The detail spectrum is the most useful for realism, since a computer-generated face typically has too little energy at 1 to 2 pixels on skin, where real skin has pores and fine colour change.

The clay view draws every surface as one matte grey and hides the hair. With no colour, texture or specular, what remains is shading from form alone, so a heavy chin or a missing cheekbone is plain to see.

## A tone curve that keeps hue

The first change the kit pointed to was colour: skin measured a few degrees more orange than the reference.

A tone curve compresses scene light, which has no upper limit, into the 0 to 1 range of a display. The ACES curve is an S-shape that lifts contrast in the middle and flattens toward white, and the usual implementation applies it to red, green and blue separately. Because the curve is not linear, it does not scale the three channels by the same factor. For an orange skin tone, with red above green above blue, red sits higher on the curve and is compressed more. The ratio of red to green falls and the colour moves toward yellow, while in the darks the steep part of the curve raises saturation. Over a large area of skin this reads as a warmer, more orange face.

The idea of a hue-preserving curve is to let the curve decide brightness only. Compute its result per channel as before and take only its luma, then scale the original colour to that luma and keep the ratios between its channels:

```hlsl
float y     = dot(ToneMap(color, whitePoint), lumaWeights);   // brightness from the curve
float3 ratio  = color / max(color.r, max(color.g, color.b));  // the colour's own proportions
float3 shaped = ratio * (y / dot(ratio, lumaWeights));        // those proportions at that brightness
```

If the brightest channel of the result would exceed 1, clipping it would shift the hue again. The function instead scales the colour down until its brightest channel is 1, then blends toward white by the luma it is still missing, so the colour reaches white by a path that keeps its brightness.

![The per-channel curve and the luma-only curve](/images/2026-12-03-review-kit-and-tone-curve/tone-curve.svg "The per-channel curve changes the ratios between channels. The luma-only curve keeps them and rolls to white only where the brightest channel would clip.")

Equal channel ratios mean equal hue on a colour wheel, not in perception, so very saturated colours can still differ from a film emulation. For skin and other muted colours it behaves well. I made it a per-scene option and turned it on only in the window-rig scene, so the hallway keeps the curve it was graded with. In that rig, skin hue moved 2.5 to 5.6 degrees nearer the reference.

## A sculpt layer that survives rebuilds

Mara is rebuilt from a spec by a Blender script, and a rebuild regenerates the mesh, so any hand edit is lost. A sculpt layer stores per-vertex offsets apart from the built mesh and reapplies them every time. It is the difference between a sculpted copy and the basis, in the head's local axes, kept as a shape key on its own file. The builder applies it after the spec's shape targets and before the expressions, and adds it to the basis and to every expression shape, so that Mara's 34 face morphs keep their shapes. Without that, a smile would add its offsets to the old face and a sculpted jaw would snap back when the mouth moved. Two checks guard it: the vertex count must match, since old offsets on changed topology belong to the wrong vertices, and no offset may exceed 3 cm.

I sculpted through Blender's tool interface, with brushes as functions: grab moves a region by a vector, inflate pushes along the normal, and smooth relaxes toward neighbours. Each returns the offset it made, so a pass can be logged, mirrored across the midline, measured and undone.

### Forty-seven strokes that looked wrong

After 47 strokes the numbers were close, with the outline from mouth to chin within 5 mm of the reference. The face looked wrong: the chin was a lump with a crease under it, the lower face was swollen, and the lips sat on a pad.

![The outline measured right and the face looked wrong](/images/2026-12-03-review-kit-and-tone-curve/front-47-strokes.jpg "Mara after 47 strokes. The silhouette was within 5 mm of the reference in the lower face, but the chin is a lump and the lips sit on a pad.")

Many small strokes in one place, eleven on the chin alone with radii of 1 to 2 cm, had stacked into a shape that no single stroke made. A silhouette comparison does not see that, because it measures where the edge is and not how the surface between the edges turns. I reset the layer, found the clean basis already close, and redid it in five broad strokes of radius 2.8 cm or more: three narrowings of the cheeks and jaw that the measurements had shown (the cheekbone width was 5 mm per side over the reference, and the mouth level 10 mm per side), an oval chin, and the chin 2 mm forward. I now judge a sculpt by its shading in clay as well as its outline, and prefer a few broad strokes to many small ones.

![The same view after the redone sculpt and fitted hair cards](/images/2026-12-03-review-kit-and-tone-curve/front-5-strokes-fitted-cards.jpg "Mara after the five-stroke sculpt, in the soft-window rig at 85 mm, with the hair cards fitted to strands.")

One measure had also misled me. The upper lip read 14.6 mm against about 9 mm in the reference, and no lip target moved it. Two of the 47 strokes had pushed the upper lip back, and with them gone it measures 9.3 mm.

## A groom for the hair

Hair was the largest gap. It was a set of cards grown by rules from the spec, and it looked like a wig: the part was soft and the locks did not agree with each other. Hair tools in film and games work with a small set of guide curves that an artist combs and a much larger set of interpolated children. A clump is the tendency of neighbouring hairs to converge on a shared lock, and without it hair looks like a field of independent threads.

The builder grows 97 guide curves from the spec, and edited guides are read back by every build. Every card and strand is a child of its three nearest guides on its side of the part, weighted by inverse squared distance. Its points are the weighted mean of those guides' shapes, carried to the child's root and drawn toward its lock's guide by a clump factor that grows as `t^0.8` along the strand: zero at the root, so roots stay spread over the scalp, and larger toward the tip. The first version made children only within a lock's radius of a guide and left the scalp bare between locks, with about 250 of 400 cm² covered, so using the three nearest guides regardless of distance fixed it.

The cards were still grown separately from the strands, so in profile they crossed the strands at other angles and showed as blotches. I reversed the order: strands first, then each mid and outer card is fitted to the 10 strands rooted nearest a seed strand. The card runs down their mean, lies across their main spread (found by power iteration, kept turning the same way from row to row so it does not flip), and is four standard deviations wide, which covers about 95 percent of the strands. Card faces went from 18,098 to 15,732.

![Cards fitted to the strands, in profile](/images/2026-12-03-review-kit-and-tone-curve/profile-fitted-cards.jpg "The profile with each card fitted to the 10 strands nearest its seed. Blotches are reduced, and broad pale streaks remain because the atlas is shared.")

The profile is not good yet. It still shows grey streaks, because the card atlas is the shared strand atlas and not one baked from Mara's own strands.

## A red line on the lower lid

Every 100 mm close-up showed a saturated red line along the lower eyelid.

![Before: the red line along the lower lid](/images/2026-12-03-review-kit-and-tone-curve/eye-red-lid-margin.jpg "A 100 mm close-up of the eye with a saturated red line along the lower lid margin.")

Skin shading includes a transmission term, light that enters on one side and leaves on the other tinted red by blood, and I had set the lids to pass 0.25 of the skin's transmission. At the lid margin the surface normals turn in toward the eyeball. For a light in front of the face those normals face away from it, so the shader treated the front key as a light behind the surface and applied transmission to it. Lowering the lids' transmission to 0.08 removed the line.

![After: transmission 0.08](/images/2026-12-03-review-kit-and-tone-curve/eye-lid-transmission-cut.jpg "The same close-up with the lids passing 0.08 of the skin's transmission. The red line is gone.")

## Results

Region measures from the front in the window rig, render against reference, from the start of the work to the fitted cards:

| Region | Start | After fitting | Reference |
|---|---|---|---|
| Cheek luma | 0.522 | 0.549 | 0.607 |
| Cheek hue (°) | 22.0 | 16.7 | 16.5 |
| Forehead hue (°) | 31.0 | 24.6 | 20.1 |
| Lips saturation | 0.363 | 0.388 | 0.444 |
| Hair luma | 0.128 | 0.136 | 0.169 |

The cheek's detail at 1 pixel was still 2.7 times the reference's (0.038 against 0.014). The kit works, and the tone curve, sculpt layer and groom rebuild cleanly. Still open are the hair colour, which reads grey-brown under the hard key and is less glossy than the reference in front (luma 0.123 against 0.169), hair that crumples where it passes over the ear, lips with no fine lines or small glints, and an iris that needs finer fibres.
