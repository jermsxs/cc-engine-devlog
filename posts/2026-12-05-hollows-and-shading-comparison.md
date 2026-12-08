---
title: Measuring hollows, and a shading comparison that pointed but could not measure
date: 2026-12-05
order: 2
summary: A convex-hull test finds the dip beside the mouth, a lighting-fit shading comparison shows what it can and cannot see, and the brow, jaw, mouth and nostrils are fitted one at a time.
tags: tools, assets, materials
cover: /images/2026-12-05-hollows-and-shading-comparison/cover-brow-side.jpg
---

After the landmark and profile fits described in [the previous post](/posts/2026-12-05-front-and-profile-fused/), Mara's face matched the reference photographs in width, height and profile to within a millimetre or two. From the front it still did not look like the reference. Her lower cheeks looked hollow, with dark lines running down from the corners of the mouth, where the reference's cheeks are smooth and full. None of the measures I had saw this. Landmarks locate features, and a silhouette locates an outline. A dip a millimetre deep in the middle of a cheek changes neither.

This post covers the three measures I built or tried to see it, in the order they were made: a convex-hull test for hollows, a shading comparison under fitted lighting, and the hollow test turned into a proper tool. It ends with the sequence of single-feature fits that followed once the measures had been reconciled. The work is on the branch `characters/photoreal`, which is not merged and not pushed. The reference photographs stay outside the repository, and the pictures here are renders of my own mesh.

## Finding a hollow with a convex hull

A full young face is convex across the cheeks: a line drawn between two points on the skin's surface stays outside the skin, not inside it. Where the skin dips below such a line, the face has a hollow, and a hollow under side light reads as a dark line. That gives a measure that needs no photograph. Take a section through the surface, build its convex hull (the shortest closed shape around it, like a rubber band stretched around the section), and measure how far the skin lies behind the hull.

![A skin section with a dip, and the straight hull across it](/images/2026-12-05-hollows-and-shading-comparison/hull-hollow.svg "The gap between the skin section and its convex hull is the hollow's depth.")

I ray cast the built head from the front into a depth map on a 0.25 mm grid. Each horizontal and vertical section of the lower face was then compared with its hull. The results were specific:

- Horizontally the cheeks are nearly convex. The largest gap is 1.2 mm beside the corner of the mouth, where a natural groove belongs.
- Vertically there is a hollow of 1.0 to 1.5 mm about 80 mm below the pupils and 24 to 32 mm out from the midline. It sits just above the crisp jaw border I had added the day before. That hollow is the dark line.

The fix was one forward line stroke along the valley at 0.9 of the hull's fill. Afterwards the hollow measured 0.6 to 1.1 mm, the profile 1.57 mm rms (1.52 before), and no triangles folded. The visible change was small: the lines under the corners of the mouth were a little softer. The groove at the mouth's corner (1.9 mm) and the outer end of the valley (1.7 mm at 34 mm out) were still there.

## Shading comparison under a fitted light

The larger differences, the fullness of the lower cheeks and the softness of the jaw's turn, are not convexity. I tried a different kind of measure, one that compares shading rather than positions.

> **Background: why shading shows shape that outlines do not.** A diffuse surface's brightness depends on its normal: roughly `albedo * max(0, n · l)`, where `n` is the unit surface normal, `l` the direction to the light, and the albedo is the surface's own colour. An outline tells you where the surface turns away from the camera, which is one curve. Shading is available at every pixel inside it. A cheek that is 1 mm too flat tilts its normals by a degree or two across a few centimetres, and that changes the brightness smoothly over the whole cheek. This is how people read faces from photographs, and it is why a dip reads as a shadow before it reads as a shape.
>
> The difficulty is that brightness mixes three things: the shape (normals), the light, and the albedo (skin tone, blush, makeup, freckles). To get shape from brightness, the other two have to be known or modelled.

> **Background: separating light from shape with a lighting fit.** Lighting on a face that is lit by the room, not by one lamp, is smooth across the surface. It can be described by a few numbers. Second-order spherical harmonics describe the light arriving from every direction with nine coefficients, and the irradiance at a surface point is a function of its normal and those nine numbers. If the shape is known, the nine coefficients can be fitted to a photograph by least squares, with one more number for the skin tone. Where the photograph is then brighter or darker than the fit predicts, one of three things is true: the shape differs from the one assumed, the albedo differs from a single tone, or the lighting model cannot represent the effect (for example a cast shadow from the nose, which is a high-frequency lighting effect).
>
> The limit is that nothing in the fit separates those three. A residual is a pointer, not a measurement.

I implemented it this way:

1. Render my head in Blender from the photographs' distance (0.7 m), once as a normal map and once with plain materials and the hair hidden. Rendered with plain materials under one light, the shape shows without any skin texture, which is a useful view in itself.
2. Warp the reference photograph onto that render, triangle by triangle between the two sets of 478 detected landmarks, so that every pixel of the photograph lies over the matching pixel of my render.
3. Fit the photograph's lighting to my render's normals: second-order spherical harmonics times one skin tone, on the green channel, which is the least affected by blush. The fit is robustly weighted, so outliers count less, and the eyes, brows, lips and lower nose are left out.

![My head's geometry under one plain light](/images/2026-12-05-hollows-and-shading-comparison/geometry-neutral-light.jpg "The sculpted head with plain materials and no hair under one light. The shape reads without the skin texture. The eyes are black holes because the eyeballs are hidden.")

The same fit on my own render shows the model's own error: it leaves about 10 percent unexplained. On the photograph it leaves about 29 percent. The difference comes from gloss, blush, makeup, hair shadow and the nose's shadow on the philtrum, none of which the lighting model represents.

One pattern held on both sides of the face. Beside and below the corners of the mouth, the reference's skin is 12 to 22 percent brighter than my shape predicts. That is where the depth map's hull test finds my hollows, so the two measures agreed on the location.

I then ran a check on whether the shading comparison could say more than the hull test. A field stroke on a 3 mm grid moved the lower cheeks forward by 0.8 of the depth map's hull fill. The hollow beside the chin went from 1.70 to 1.24 mm and the one beside the corner of the mouth from 0.79 to 0.52 mm, with a profile of 1.56 mm rms and no folds. If the hollow were the reason for the brightness difference, the shading difference in that box would have fallen. It did not move: +16.6 percent before, +16.8 percent after. A hollow under a millimetre does not explain a brightness difference of that size. Makeup, a highlight or a broader difference in form does.

So at this scale the lighting fit is a pointer, not a measure. I did not commit the comparison scripts as a tool. My rule for this project is that I do not keep a tool that pretends to measure what it cannot. For the shading route to measure shape, it would need the photograph's albedo separated from its shading, which means several photographs under different lighting or a skin-tone model that accounts for makeup.

### Tests that put the profile and the hollow in conflict

Two attempts to use the shading result ran into the profile measure:

- A contour round aimed at the lips' seam folded the mouth's corners (36 to 54 triangles at 15 to 21 mm out and 65 to 67 mm down), so I did not apply it.
- A round aimed at the dip under the lower lip, 72 to 86 mm down, would push back the very skin the hollow fill had moved forward, and it folded 14 triangles below the corners. I did not apply it either.

Both measures can be right if the bulges around the hollow, the sides of the lower lip and the chin, stand too far forward, and the hollow itself is not too deep. A third view would show which.

One more test is worth recording because it failed in an instructive way. I moved the corners of the mouth back as a block, 1.5 mm with a 14 mm brush and no folds, on the idea that the corners sit too far forward and form the outline of the seam. The lips' landmarks came closer (1.39 to 0.88 mm forward) and the landmark rms improved from 2.77 to 2.60 mm. The seam's reading did not move (-3.4 to -3.6 mm). A zoomed front render showed deeper shadow lines running down from the corners, which is the defect I was trying to remove. I reverted it. Better numbers do not outrank a worse look.

## The hollow measure as a tool

Of the measures from that night, the hull test was the one that saw what the others missed, and it also confirmed both fills. It lived in scratch scripts. I turned it into `face_hollows.py`, with tests, in two commands:

- **`measure`** ray casts the built head's skin from the front on a 0.25 mm grid and prints, for each row and column section of the lower face, how far the skin lies behind the section's hull.
- **`fill`** turns the map into one field stroke on a 3 mm grid. It moves the skin forward by 0.8 of the fill and leaves out the corner of the mouth.

Checking the scratch version's map cell by cell found three faults, and each one changed the tool:

1. **False hollows of 7 to 95 mm at the side of the face.** There the columns drop from the cheek to the neck far behind, and the hull bridges the drop. Skin turned more than about 63° from the camera is no longer measured.
2. **A reading of 3.8 mm at the corner of the mouth.** It was a ray through the gap between the lips that hit the back of the head. Holes like that are now left out and bridged, so the column below the corner is still measured.
3. **A stroke over the roughness limit** (0.17 to 0.19 mm against 0.1 mm). Its outer control points sat on the coarse flank of the mesh, with 4 to 5 mm between vertices. The stroke now stays within x of 21 to 38 mm with smoothing of 0.3, which gives 0.098 mm and no folds.

On the committed head the tool reads 1.20 mm beside the chin and 0.49 mm beside the mouth's corner, against 1.24 and 0.52 mm from the scratch version. Three new `FaceHollowsTests` cover a bulge reading zero, a dip peaking at its centre, holes being bridged, the corner being skipped and the floor holding. The tool tests reached 214. The fill stroke was a dry run only and I did not apply it.

## Fitting the brow, chin groove, jaw, mouth and nostrils

With the camera solve corrected, the measures agreed well enough to work through the remaining differences one at a time. Each change was measured before and after and checked in zoomed renders.

1. **Brow ridge and lower forehead 1.8 mm forward, lids held.** One smooth offset: full 14 to 22 mm above the pupils, fading out by 60 mm up and past 24 to 66 mm to the side. The forehead went from 2.83 to 2.34 mm behind the reference's, and the reliable points from 1.85 to 1.77 mm rms. The landmarks moved only a third as far as the surface did, because the detector's depth on smooth skin is weak.
2. **The groove beside the chin.** The hollow map read 2.16 mm at 18 to 23 mm out and 78 to 84 mm below the pupils: a line from the corner of the mouth toward the jaw that the reference does not have. The fill stroke undershot, filling 0.44 mm of a 1 to 2 mm gap. A blurred direct fill made the surface sharper by the shape measure and not smoother. A smooth stroke on each side worked: the largest hollow went from 2.16 to 1.69 mm and the column at x of 23 mm from 1.2 to 0.5 mm.
3. **The lower face 1.7 mm wider per side at the jaw.** The reference's front outline is 1.5 to 2 mm wider than mine 56 to 80 mm below the pupils. Only its left side is measurable, because hair covers the right jaw. The offset is masked by a ray cast from the side to the skin seen from outside, so the inside of the mouth stays put. The outline gap went from 1.0 to 1.8 mm to 0.3 to 1.0 mm.
4. **The mouth 1.6 mm higher.** Distances between fused landmarks do not depend on the head's pitch, and they showed the reference's upper lip (subnasale to lip seam) 1.7 mm shorter than mine and its lower lip to chin 2.7 mm longer. One upward offset over the lips and the inside of the mouth moved the upper lip from +1.7 to +0.9 mm and the lip-to-chin figure from -2.7 to -1.4 mm. The lip landmarks went from 1.06 to 0.69 mm.
5. **The alar rims 2 mm lower.** Slices of the base mesh showed my columella hanging 4 mm below the rims, which is why the nostrils showed from the front. The side outline at 44 mm below the pupils went from +4.1 to -0.6 mm and the profile from 2.33 to 2.10 mm rms.

![Front and side views, before and after: brow, jaw, mouth and nose](/images/2026-12-05-hollows-and-shading-comparison/brow-jaw-mouth-nose.jpg "Before (left of each pair) and after (right), front then side. The jaw outline is wider and the mouth sits a little higher.")

A second 1.5 mm on the alar rims, with a wider and lower tip lobule, overshot: the outline went to -3.1 mm at 44 mm and the reliable points from 1.89 to 2.16 mm. I reverted it.

### A pitch difference that hid improvements

Step 4 exposed a limit of the measures. The two front pictures, mine and the reference's, differ in head pitch by 4.7°. A rigid alignment absorbs the rotation, but when I raised the mouth the overall rms rose from 1.76 to 1.89 mm while the lips were fitting better. A rotation about the horizontal axis moves features at different heights by different amounts, and the alignment trades one against another.

Two rules came out of it:

- Distances between landmarks do not depend on pitch, so I check them after any change that moves features up or down.
- A front render pitched by -4.7° matches the reference photograph's pitch (the rotation between the faces became -0.2°), so I use it for visual front comparisons.

The side outline is also very sensitive to the side camera's roll. With the front pitched, the side camera's roll changed by 3.5° and the profile rms went to 4.1 mm. Measurement rounds therefore keep the front at pitch 0 and take the pitched view only for looking.

## Results and open issues

| Measure | Before | After |
|---|---|---|
| Forehead behind the reference (mm) | 2.83 | 2.34 |
| Largest hollow beside the chin (mm) | 2.16 | 1.69 |
| Outline gap at the jaw (mm) | 1.0 to 1.8 | 0.3 to 1.0 |
| Upper lip length error (mm) | +1.7 | +0.9 |
| Lip landmarks (mm rms) | 1.06 | 0.69 |
| Side outline at 44 mm below the pupils (mm) | +4.1 | -0.6 |

The open items at the end of the session:

- The nostrils still show from the front at the matched pitch, and the reference's tip lobule is rounder and fuller.
- The eyes look more exposed in the side view. My brows still read 1.7 mm behind and my eyes 1.4 mm in front.
- The chin from lip to chin is still 1.4 mm short, and the side outline below the chin disagrees, because at that angle it sees the chin's corners.
- My face still has lines running down from the mouth's corners, and its lower cheeks are not as full as the reference's.

The next post covers the measure I built to find the lumps and lines that all of these strokes had left, the three-quarter photograph that added a third view, and the side outline fitted in 3D.
