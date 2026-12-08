---
title: A smoothness measure, proportions by ratios, and the side outline fitted in 3D
date: 2026-12-05
order: 3
summary: A bump measure keeps ninety local strokes from leaving lumps, ratios replace pupil-scaled distances, and the side outline is fitted in 3D to remove the brow bump and fix the nose curve.
tags: tools, assets
cover: /images/2026-12-05-smooth-surface-and-outline/outline-p90.jpg
---

By the afternoon of 5 December, Mara's face had been through about ninety local strokes: a brow here, a jaw width there, the mouth, the nose, the chin (the previous posts describe [the fusion of the photographs](/posts/2026-12-05-front-and-profile-fused/) and [the hollow fits](/posts/2026-12-05-hollows-and-shading-comparison/)). Each stroke was smooth by itself, and each measure I had said the face was close to the reference photographs. When I looked at the renders, the face had bumps and lines across it. It did not look like a smooth sculpted model. No landmark measure could see this, because landmarks are single points.

This post covers three changes that came out of that. The first is a measure of surface smoothness that I run after every stroke. The second is a change in how I measure proportions, from distances scaled by the pupils to ratios. The third is a way of fitting the side outline in 3D that removed a bump between the eyebrows, gave the nose a proper curve and removed a ledge at the nostrils. The work is on the branch `characters/photoreal`, which is not merged and not pushed. The reference photographs stay outside the repository, and every picture here is a render of my own mesh.

## Measuring bumps

The problem is local overlap. Strokes on a sculpt layer are smooth fields, but where two of them overlap, or where one lands on the coarse lower face (2 to 3 mm between vertices), they leave dents and ridges a few millimetres across. Under a light these read as lumps, and the jaw's outline turns in facets.

> **Background: measuring smoothness with curvature.** Light reveals the second derivative of a surface. A flat plane shades uniformly, a constant slope shades uniformly, and brightness changes only where the slope changes, which is curvature. A lump is a place where the curvature changes sign over a short distance, so it is the short-wavelength part of the surface that the eye reads as lumpiness, while the long-wavelength part is the face's form.
>
> To separate the two, compare the surface with a smoothed copy of itself. The smoothed copy keeps the long waves and removes the short ones, and the difference between them, along the surface normal, is the short-wave content. The scale of "short" is chosen by how much smoothing is applied. The common smoothing operator is Laplacian smoothing, which moves each vertex toward the average of its neighbours. Used repeatedly it also shrinks the whole shape, a problem for a face. Taubin smoothing alternates a shrinking step with a slightly larger inflating step (factors of about +0.5 and -0.53) and removes short waves without changing the overall size.

`face_smoothness.py` implements this. Each vertex is compared with a Taubin-smoothed copy of the surface at about a 10 mm scale (20 iterations on this mesh), and the height of the vertex over its smoothed copy, along its normal, is the bump. A heat map shows the bumps from the front, red above the smoothed surface and blue below.

![A surface and its smoothed copy, with the gap between them marked as the bump](/images/2026-12-05-smooth-surface-and-outline/bump-definition.svg "The bump at a vertex is its distance along the normal to the Taubin-smoothed surface.")

The eyes, the wings and nostrils of the nose, and the lips are left out of the measure. They are features made of sharp turns, and a smoothness measure would call each of them a defect. They fade out over 3 to 4 mm into the measured skin, and the heat map shows where they are.

![The bump map before smoothing: red lumps and blue dents on a point grid over the face](/images/2026-12-05-smooth-surface-and-outline/bump-map.jpg "The bumps on the face before smoothing, as dots on a grid: red lumps, blue dents. The grey areas are the left-out eyes, nose and mouth.")

The `smooth` command adds one stroke to the sculpt layer that equals minus the bump, repeated in a couple of passes. On the built head the roughness went from 0.175 to 0.093 mm rms. The dents at the corners of the mouth, the lines and the faceted jaw border are gone, and the landmark measures held.

![The face before and after the smoothing stroke](/images/2026-12-05-smooth-surface-and-outline/smoothed.jpg "Before (left) and after (right) the smoothing stroke. The dents beside the mouth and the facets along the jaw are gone.")

Two additions came later the same day. A `--edits` mode measures and smooths only the strokes' own bumps, the current layer minus its starting shape, so the nose can be smoothed without flattening the base mesh's own creases, such as the alar crease and the nostrils. I also made a smoothing pass the last step after every stroke. A smoothness check after each round is cheaper than finding in a render two days later that ten rounds had each added a small ridge.

## A third photograph and the nasal root

I also received a three-quarter photograph that afternoon, and it joined the fusion as a third view. The refined cameras came out at 50.3° (side) and 32.7° (three-quarter), and my renders match within 1.5°.

The extra view mattered most for the bridge of the nose. In the side photograph the bridge forms the outline at eye level and hides the far eye. Mine dipped at the nasion (the top of the bridge between the eyes), and the whole far eye showed past it. Distances from the pupils to points on the midline do not depend on pitch, and they put my nasion and glabella about 7 mm too shallow. The detector's depth on the upper midline barely registered a 3 mm move, so the outline around the far eye was the check.

I moved the glabella and nasion 3 mm forward and the supraorbital ridge 1.5 mm, then another 7.5 mm at the root at eye level in two strokes that taper down the bridge and up into the glabella. The far eye is now hidden as in the photograph, and the nose landmarks went from 1.31 to 1.10 mm. The chin also moved 1.5 mm longer downward: lip seam to pogonion went from -1.7 to -0.7 mm, the chin landmarks from 1.41 to 0.69 mm and the jaw from 3.44 to 2.46 mm.

![Side views before and after the nasal root and chin](/images/2026-12-05-smooth-surface-and-outline/nasal-root.jpg "Before (left) and after (right) the nasal root and chin changes. The bridge hides more of the far eye.")

I tried a deeper lid crease with `lidFold` of 1.3, and a smaller fold overhang with `lidFold` of 2. The first put the dip too high, 5 to 6 mm above the pupil where the reference's is at 7 mm. The second removed it. I reverted both.

## Proportions by ratios

Every measure so far had been scaled by the distance between the pupils. When the three-view numbers said that everything outside the eyes was 5 percent narrow, I could not tell whether the reference face was wider or my eyes were too far apart. A pupil-scaled measure assumes the pupil distance is right, and that was one of the things in question.

> **Background: why ratios are more robust than distances.** A distance measured between two photographs depends on the scale of each photograph, which depends on the camera distance, the lens and the solved camera. Two photographs of the same face at different distances give different pixel distances, and the fit has to divide by something to compare them. If it divides by a measurement that is itself uncertain, the uncertainty goes into every other number. A ratio between two distances on the same face removes the scale: the face's width divided by its height is the same in any photograph that sees both squarely. If the two distances are measured in 3D between fused points, as they are here, the ratio also does not depend on the head's pitch.
>
> A ratio is only as good as its denominator. It should be something that is measured well, that does not change with expression, and that is not one of the quantities being fitted.

I used the face's height, nasion to menton (the point under the chin), measured in 3D in the fusion. Against this denominator the reference's inner eye corners were 2.5 percent closer together than mine, and every feature below the eyes was 2.5 to 5 percent wider. `face_fusion.py ratios` computes them. The changes that followed, each one a smooth stroke followed by the smoothing pass:

1. **Nose tip and lips forward.** The reference's side outline put the tip 3 to 4 mm and the lips 2 to 2.6 mm further forward. The tip lobule moved 2.5 mm forward and 0.5 mm lower, and the lips 1.2 to 1.6 mm forward, fading out at the chin crease.
2. **Eyes 0.5 mm closer on each side.** The `eye-trans-out` value went from 1.0 to 0.9. A value of 0.8 overshot to -2 percent.
3. **The face below the eyes 3 percent wider, then the jaw and chin another 3.5 percent.** The reference's lower face is a rounder U where mine tapered to a V. Two smooth lateral scales held at the ears, and a 1.6 mm move of the zygion in `face.bones`.
4. **Nose 1.2 mm longer and upper lip shorter.** The reference's nasion to subnasale was 2.8 percent longer and subnasale to menton 2.2 percent shorter.
5. **Chin 2 mm up.** The fusion, the front photograph's ratios and the side outline agreed.
6. **Brows 1 mm lower**, and the **columella 2 mm back**, because at 44 mm under the pupils the reference's outline has already turned under the tip.

| Measure | Before | After |
|---|---|---|
| Reliable points, three views (mm rms) | 1.90 | 1.18 to 1.22 |
| Side outline, 36 to 102 mm (mm rms) | 2.41 | 1.87 |
| Cheeks, jaw, chin (mm) | 1.90, 2.46, 0.69 | 0.9, 1.3, 0.55 |
| Nose, lips (mm) | 1.10, 1.37 | 0.69, 0.75 |

![Front and three-quarter views before and after the proportion changes](/images/2026-12-05-smooth-surface-and-outline/proportions.jpg "Before and after pairs, front then three-quarter: the lower face is wider and rounder, and the eyes sit slightly closer.")

The ratios also showed a weakness of the rms measure. Moving the eyes 1 mm closer dropped the rms from 1.69 to 1.45 mm while it made every height 3 percent too long, because the rigid alignment absorbed the scale error. A fit that scores well on rms can still have the wrong proportions. I now check the ratios after any change to spacing or scale. Where the front photograph's ratios and the fusion disagreed on the lower face by 2 to 3 percent, because the fusion's chin leans on side-view landmarks that sit off the real outline, the side outline decided.

Two attempts failed. A wider, lower tip lobule moved the outline 4.7 mm forward at 44 mm and the profile to 2.34 mm, and I reverted it. Moving the eyes back was rejected before it was applied: the landmarks put my eyes 2 mm forward of the reference's, but the side outline put my pupil 2.8 mm further behind the bridge. With the two measures contradicting each other, I moved nothing.

## Fitting the side outline in 3D

That evening I looked at the side profile in zoomed renders and noticed three faults: the nose did not curve as it should, a bump stood out between the eyebrows, and a bump sat where the nostrils are. Every number I had said the profile was close. The numbers were the cause. The side photograph is a view from about 50°, not a true profile. Its outline is drawn by the far side of the brow and of the bridge, not by the midline. My nasal-root and glabella strokes had guessed which surface draws the outline, and guessed wrong.

> **Background: silhouette fitting.** The outline of a smooth object in a picture is the occluding contour, the set of surface points where the normal is perpendicular to the viewing ray. It is a property of the view, so it is not a fixed curve on the object. Turn the head and the contour moves across the surface to different points. A 2D outline therefore constrains the 3D shape in one direction only, across the picture at each height. To fit a 3D surface to an outline, find for each height which surface point draws the outline in that view, compare its position with the photograph's outline, and move that point, and the points near it, by the difference.
>
> The risk is attributing the outline to the wrong part of the surface. At 50°, an outline drawn by the far brow is not the glabella, and a fit that moves the glabella to match it creates a bump exactly where the outline came from somewhere else.

`silhouette_fit.py` finds, in my mesh itself, the vertex that draws the outline at each height under the photograph's fused camera, with perspective from 0.7 m. I validated it on my own render: with the head's turn against the front camera calibrated, the outline of the mesh matches the outline read from the render to 0.63 mm rms. Four details made the fit stable:

- **Pitch alignment.** My front picture holds the head 4.6° more pitched than the reference's, so the mesh is turned by the rigid rotation between the two fused point sets (`--align`) before the outlines are compared.
- **Cross-sections as mirrored blocks.** Each height's cross-section moves as one mirrored block in depth. That keeps the face symmetric and the widths unchanged.
- **Where the outline can come from.** Only surface within 22 mm of the midline that faces the outline's side may draw the outline. Without that limit the eye socket and the far temple took over, and the fit ran away.
- **Moves along depth.** I first moved the outline along its normal. That narrowed the bridge and creased its crest, so moves go along depth.

The fit found what the guesses had missed, in millimetres from the near pupil: the forehead was 4 to 5 mm too far back, the glabella 4 to 6 mm too far forward (the bump), the nasion 7 to 8 mm too far forward, and the tip 2 mm back. The earlier radix strokes had made the bridge nearly vertical. After fitting, the outline error went from 4.7 to 0.5 mm, and to 0.6 mm after smoothing.

![The 50 degree side view after the outline fit](/images/2026-12-05-smooth-surface-and-outline/outline-s.jpg "The 50 degree side view before (left) and after (right) the outline fit: the bump between the brows is gone and the bridge slopes.")

### The midline as one curve

A second tool, `midline_curve.py`, reads the midline as the exact cut by the plane x = 0, with its curvature. It was needed because the forehead's move ended 40 mm above the pupils, which left a ledge below the hairline in a 90° view. The forehead now continues as one 70 mm arc into the hairline, and I count the bends over 0.08 per mm of curvature along the whole curve. This is the change in how I judge the profile. I do not read the profile from offsets at selected heights any more. I read the whole curve, and I look at zoomed side views.

![A true side view after the fit, with one arc from the hairline to the tip of the nose](/images/2026-12-05-smooth-surface-and-outline/outline-p90.jpg "A 90 degree side view after the fit. The profile runs as one arc from the hairline to the tip of the nose.")

### The ledge at the nostrils

The ledge had two causes, and each needed its own fix.

- **Shape.** The tip hung with a nearly flat underside and turned sharply into the lip. `nose_tip.py lift` raises the lobule's underside by 2.5 mm and fades out before the subnasale. The aligned outline under the tip went from 2.7 and 5.5 mm forward to 2.0 and 2.1 mm.
- **Paint.** The 5 mm darkening round the nostril openings met on the columella and darkened its midline to 0.65 of the forehead's brightness. That made a dark band that read as a bump, though the geometry was smooth. The setting is now `skin.nostrilDarken` with values [0.8, 3.5 mm], so that only the openings are dark.

I also removed the columella stroke from the previous session, which had made a notch under the tip. `Layer.undo()` reverts only strokes made in the same session, so I restored the backup from before the stroke instead.

| Measure | Before | After |
|---|---|---|
| Side outline, forehead to tip, aligned (mm rms) | 4.7 | 0.6 |
| Nasion depth behind the tip (mm) | 8 | 16 (the reference's is about 17) |
| Midline bends over 0.08/mm, forehead to tip | 16, one notch at 0.94/mm | natural ones only (glabella, nasion, tip) |
| Reliable points, three views (mm rms) | 1.27 | 1.26 |
| Nose tip red-to-green ratio, relative to the forehead (reference 1.37) | 2.33 | 1.36 |

The forehead after the fit measured 0.06 mm rms in the edits-only smoothness measure, down from 0.27 mm.

Other attempts did not help. A tip rotation about a pivot in the bridge swung the base of the columella forward. A second 1.5 mm lift gained 0.6 mm in the outline but put a bend of 0.96 per mm high under the tip.

## What the outline measure cannot do

I found three limits and recorded them so I do not rely on the numbers beyond them:

- Comparing outlines picture to picture is meaningless without accounting for the pitch difference between the front frames. Without the alignment, the nasion even looked forward after the fix, because the far eye then drew my outline.
- The head-turn calibration varies by about 2° between renders. At 40 mm from the pupils, 2° is 1.4 mm.
- Under the alignment the lips and chin read 2 to 4 mm behind the reference's, while the fusion says they fit. This region is the most pitch-sensitive, so I left it alone.

## Results and open issues

The profile is now one smooth arc, and the three faults I saw in the zoomed renders are gone. The checks for each round were full builds, the refined landmarks and silhouette, and zoomed renders before and after.

What remains:

- The reference's tip is rounder and fuller, and mine still reads a little long in the 50° view.
- The dark underside of the nose also comes from my look-development key light, which is above the face (front luma at the tip 0.21 against the reference's 0.53). That is a lighting choice, not a shape.
- The lips and chin disagree by 2 to 4 mm between the aligned outline and the fusion, and I need to settle that before moving them.
- From the front my nose base tilts up more than the reference's, which needs a rotation of the tip and not a move. The reference's lips are fuller in volume and its lower lip pouts.
