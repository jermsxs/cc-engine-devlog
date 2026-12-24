---
title: Finding hollows in a face with a convex hull
date: 2026-12-05
order: 2
summary: A convex-hull test finds the dip beside the mouth that landmarks miss, and a shading comparison shows why a pointer is not yet a measurement.
topics: faces
cover: /images/2026-12-05-hollows-and-shading-comparison/cover-brow-side.jpg
---

After the landmark and profile fits in [the previous post](/posts/2026-12-05-front-and-profile-fused/), Mara's face matched the reference photographs in width, height and profile to within a millimetre or two. From the front it still did not look like the reference. Her lower cheeks looked hollow, with dark lines running down from the corners of the mouth, where the reference's cheeks are smooth and full. None of my measures saw this. Landmarks locate features and a silhouette locates an outline, and a dip a millimetre deep in the middle of a cheek changes neither.

This post is about measuring that dip. I tried two methods. One worked and became a tool. The other showed me where to look but could not say how big the problem was, so I did not keep it. The reference photographs stay outside the repository and this post; the pictures are my renders.

> **In short**
>
> - **Goal:** measure the hollows in the lower cheeks that landmarks and outlines cannot see.
> - **Approach:** compare each section of the skin's depth with its convex hull, and separately compare the reference's shading with the shading of my shape under fitted lighting.
> - **What worked:** the hull test, which needs no photograph and located the dark line to a few millimetres.
> - **What did not:** the shading comparison, which agreed on the location but could not tell shape from skin tone, and a mouth-corner move that improved the numbers and worsened the picture.
> - **Result:** the hull test is now a tool, and filling the valley it found reduced the hollow from 1.0–1.5 mm to 0.6–1.1 mm.

![Mara in side view after the brow ridge and jaw were fitted](/images/2026-12-05-hollows-and-shading-comparison/cover-brow-side.jpg "A side view of Mara after the brow ridge, jaw and mouth were fitted.")

## A hollow is where the skin falls inside its hull

A full young face is convex across the cheeks: a line drawn between two points on the skin stays outside the skin, not inside it. Where the skin dips below such a line, there is a hollow, and a hollow under side light reads as a dark line. That gives a measure that needs no photograph. Take a section through the surface, build its convex hull, which is the shortest closed shape around it, like a rubber band stretched around the section, and measure how far the skin lies behind the hull.

![A skin section with a dip, and the straight hull across it](/images/2026-12-05-hollows-and-shading-comparison/hull-hollow.svg "The gap between the skin section and its convex hull is the hollow's depth.")

I ray cast the built head from the front into a depth map on a 0.25 mm grid, then compared each horizontal and vertical section of the lower face with its hull. The results were specific:

- Horizontally the cheeks are nearly convex. The largest gap is 1.2 mm beside the corner of the mouth, where a natural groove belongs.
- Vertically there is a hollow of 1.0 to 1.5 mm about 80 mm below the pupils and 24 to 32 mm out from the midline. It sits just above the crisp jaw border I had added the day before, and it is the dark line.

One forward stroke along the valley, at 0.9 of the hull's fill, reduced the hollow to 0.6 to 1.1 mm. The profile stayed at about 1.57 mm rms and no triangles folded. The visible change was small: the lines under the corners of the mouth softened a little.

## A shading comparison that points but does not measure

The larger differences, the fullness of the lower cheeks and the softness of the jaw's turn, are not convexity. So I tried a measure that compares shading and not positions.

> **Background: why shading shows shape, and why it is hard to read.** A diffuse surface's brightness is roughly albedo times the larger of zero and the dot product of the surface normal and the light direction, where the albedo is the surface's own colour. An outline gives one curve. Shading gives a value at every pixel inside it, and a cheek that is 1 mm too flat tilts its normals by a degree or two and changes the brightness smoothly over the whole cheek. The difficulty is that brightness mixes three things: the shape, the light, and the albedo, meaning skin tone, blush and makeup. To get shape, the other two must be known or modelled.
>
> Light that comes from a whole room is smooth over a face and can be described by nine numbers, the coefficients of second-order spherical harmonics. If the shape is known, those nine numbers and one skin tone can be fitted to a photograph by least squares. Where the photograph then differs from the fit, either the shape differs, the albedo is not one tone, or the lighting model cannot represent the effect. The fit cannot say which. A residual is a pointer and not a measurement.

I rendered my head from the photographs' distance with plain materials and no hair, and warped the reference photograph onto it, triangle by triangle between the two sets of 478 detected landmarks, so that every pixel of the photograph lay over the matching pixel of my render. I then fitted the photograph's lighting to my render's normals on the green channel, which blush affects least, leaving out the eyes, brows, lips and lower nose.

![My head's geometry under one plain light](/images/2026-12-05-hollows-and-shading-comparison/geometry-neutral-light.jpg "The sculpted head with plain materials and no hair under one light. The shape reads without the skin texture.")

The same fit on my own render leaves about 10 percent unexplained. On the photograph it leaves about 29 percent, from gloss, blush, makeup, hair shadow and the nose's shadow on the philtrum, none of which the model represents. One pattern held on both sides of the face. Beside and below the corners of the mouth the reference's skin is 12 to 22 percent brighter than my shape predicts, which is where the hull test finds my hollows. The two measures agree on the location.

I then asked whether shading could say more. A stroke moved the lower cheeks forward and reduced the hollow beside the chin from 1.70 to 1.24 mm and the one beside the mouth's corner from 0.79 to 0.52 mm. If the hollow caused the brightness difference, the difference in that region should have fallen. It did not move: +16.6 percent before, +16.8 percent after. A hollow under a millimetre does not explain a difference of that size. Makeup, a highlight or a broader difference in form does. At this scale the comparison is a pointer, and I did not keep it as a tool. For shading to measure shape it would need the photograph's albedo separated from its shading, which means several photographs under different lighting or a skin model that accounts for makeup.

## A move that improved the numbers and worsened the face

The mouth's corners were another test of how far to trust a number. On the idea that the corners sit too far forward, I moved them back as a block, 1.5 mm with a 14 mm brush and no folds. The lip landmarks came closer, from 1.39 to 0.88 mm forward, and the landmark rms improved from 2.77 to 2.60 mm. A zoomed front render showed deeper shadow lines running down from the corners, which was the defect I wanted to remove. I reverted it. Better numbers do not outrank a worse picture.

Two other strokes aimed at the lip seam and at the dip under the lower lip folded 36 to 54 and 14 triangles at the corners, so I did not apply them. A possible explanation is that the bulges around the hollow, the sides of the lower lip and the chin, stand too far forward while the hollow itself is not too deep. A third view would show which.

## Turning the hull test into a tool

The hull test was the measure that saw what the others missed. It first lived in scratch scripts. I turned it into a tool with two commands. One ray casts the skin and prints, for each row and column section of the lower face, how far it lies behind its hull. The other turns the map into a single field stroke that moves the skin forward by 0.8 of the fill and leaves out the corner of the mouth.

Checking the scratch version's map cell by cell found three faults, and each one changed the tool:

1. **False hollows of 7 to 95 mm at the side of the face.** There the columns drop from the cheek to the neck far behind, and the hull bridges the drop. Skin turned more than about 63° from the camera is no longer measured.
2. **A reading of 3.8 mm at the corner of the mouth.** A ray through the gap between the lips had hit the back of the head. Holes like that are now bridged, so the column below the corner is still measured.
3. **A stroke over the roughness limit,** 0.17 to 0.19 mm against 0.1 mm, because its outer control points sat on the coarse flank of the mesh, where vertices are 4 to 5 mm apart. The stroke now stays within 21 to 38 mm of the midline with smoothing of 0.3, which gives 0.098 mm and no folds.

On the finished head the tool reads 1.20 mm beside the chin and 0.49 mm beside the mouth's corner, against 1.24 and 0.52 mm from the scratch version.

## Fitting one feature at a time

With the camera solve corrected, the measures agreed well enough to work through the remaining differences one feature at a time, each checked before and after in zoomed renders. Pushing the brow ridge and lower forehead 1.8 mm forward moved the forehead from 2.83 to 2.34 mm behind the reference's. Widening the lower face by 1.7 mm per side at the jaw cut the outline gap from 1.0–1.8 mm to 0.3–1.0 mm. Raising the mouth 1.6 mm moved the lip landmarks from 1.06 to 0.69 mm rms. Lowering the alar rims, the edges of the nostrils, by 2 mm moved the side outline at 44 mm below the pupils from +4.1 to −0.6 mm. A second 1.5 mm there overshot, to −3.1 mm, and I reverted it.

![Front and side views, before and after: brow, jaw, mouth and nose](/images/2026-12-05-hollows-and-shading-comparison/brow-jaw-mouth-nose.jpg "Before (left of each pair) and after (right), front then side. The jaw outline is wider and the mouth sits a little higher.")

The mouth step exposed a limit of the measures. My front picture and the reference's differ in head pitch by 4.7°. When I raised the mouth, the overall rms rose from 1.76 to 1.89 mm while the lips were fitting better, because a rigid alignment trades one height against another. Distances between landmarks do not depend on pitch, so I check those after any change that moves features up or down.

## Results and limits

The hull test gives a number for a feature that landmarks and outlines cannot see, and it located the dark lines beside the mouth to a few millimetres. The shading comparison confirmed the location but not the size, so it stayed a diagnostic. At the end of this work the nostrils still show from the front at the matched pitch, the chin is 1.4 mm short from lip to chin, and Mara's face still has lines running down from the corners of the mouth and lower cheeks less full than the reference's.
