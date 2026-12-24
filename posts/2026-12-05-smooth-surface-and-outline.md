---
title: Measuring bumps and fitting a face's side outline in 3D
date: 2026-12-05
order: 3
summary: A curvature-based bump measure and a 3D silhouette fit remove lumps and a brow bump that point measures could not see on Mara's face.
topics: faces
cover: /images/2026-12-05-smooth-surface-and-outline/outline-p90.jpg
---

Mara's face had been through about ninety local strokes: a brow here, a jaw width there, the mouth, the nose, the chin (see [the fusion of the photographs](/posts/2026-12-05-front-and-profile-fused/) and [the hollow fits](/posts/2026-12-05-hollows-and-shading-comparison/)). Each stroke was smooth by itself, and every measure said the face was close to the reference photographs. The renders told a different story. The face had bumps and lines across it and did not look like a smooth sculpted model.

No landmark measure could see this, because landmarks are single points. This post is about two measures that could, and the faults they exposed: lumps left where strokes overlap, and a bump between the eyebrows that I had put there by fitting the wrong part of the surface. The reference photographs stay outside the repository and this post; every picture is my render.

> **In short**
>
> - **Goal:** make the face smooth and give its side profile a correct curve, using measures that can see what points cannot.
> - **Approach:** compare the surface with a smoothed copy of itself to find lumps, and fit the side outline in 3D by finding which vertices actually draw it.
> - **What worked:** the smoothness measure after every stroke, and an outline fit that moved the right part of the surface.
> - **What did not:** the earlier forehead and nose guesses, which moved the wrong surface, and a rotation of the nose tip that swung the columella forward.
> - **Result:** roughness fell from 0.175 to 0.093 mm rms, and the side outline error from 4.7 to 0.6 mm.

## Measuring bumps

The problem is local overlap. Strokes on the sculpt layer are smooth fields, but where two overlap, or where one lands on the coarse lower face with 2 to 3 mm between vertices, they leave dents and ridges a few millimetres across. Under light these read as lumps, and the jaw's outline turns in facets.

> **Background: separating lumps from form with curvature.** Light reveals the second derivative of a surface. A flat plane and a constant slope both shade uniformly, and brightness changes only where the slope changes, which is curvature. A lump is a place where curvature changes sign over a short distance, so the short-wavelength part of the surface is what the eye reads as lumpiness, and the long-wavelength part is the face's form.
>
> To separate them, compare the surface with a smoothed copy of itself. The copy keeps the long waves, and the difference along the surface normal is the short-wave content. Laplacian smoothing, which moves each vertex toward the average of its neighbours, also shrinks the whole shape when repeated. Taubin smoothing alternates a shrinking step with a slightly larger inflating step, factors of about +0.5 and −0.53, and removes short waves without changing the overall size.

Each vertex is compared with a Taubin-smoothed copy at about a 10 mm scale, 20 iterations on this mesh, and its height over the copy along its normal is the bump. A heat map shows the bumps from the front, red above the smoothed surface and blue below.

![A surface and its smoothed copy, with the gap between them marked as the bump](/images/2026-12-05-smooth-surface-and-outline/bump-definition.svg "The bump at a vertex is its distance along the normal to the Taubin-smoothed surface.")

The eyes, the nose wings and nostrils, and the lips are left out. They are made of sharp turns, and a smoothness measure would call each one a defect.

![The bump map before smoothing: red lumps and blue dents on a point grid over the face](/images/2026-12-05-smooth-surface-and-outline/bump-map.jpg "The bumps before smoothing, as dots on a grid: red lumps, blue dents. The grey areas are the left-out eyes, nose and mouth.")

A smoothing command adds one stroke equal to minus the bump, in a couple of passes. On the built head the roughness went from 0.175 to 0.093 mm rms. The dents at the corners of the mouth, the lines and the faceted jaw border are gone, and the landmark measures held. I now run this as the last step after every stroke, since checking after each round is cheaper than finding two days later that ten rounds each left a small ridge. A variant measures only the strokes' own bumps, the current layer minus its starting shape, so the nose can be smoothed without flattening the base mesh's real creases.

![The face before and after the smoothing stroke](/images/2026-12-05-smooth-surface-and-outline/smoothed.jpg "Before (left) and after (right) the smoothing stroke. The dents beside the mouth and the facets along the jaw are gone.")

## A bump that every number missed

That evening I looked at the side profile in zoomed renders and saw three faults: the nose did not curve as it should, a bump stood out between the eyebrows, and another sat where the nostrils are. Every number said the profile was close. The numbers were part of the cause. The side photograph is a view from about 50°, not a true profile, and its outline is drawn by the far side of the brow and of the bridge, not by the midline. My earlier strokes at the nasal root and glabella had guessed which surface draws the outline, and guessed wrong.

> **Background: silhouette fitting.** The outline of a smooth object in a picture is its occluding contour, the surface points where the normal is perpendicular to the viewing ray. It is a property of the view and not a fixed curve on the object: turn the head and the contour moves to different points. A 2D outline therefore constrains the 3D shape in one direction only, across the picture at each height. To fit a surface to it, find for each height which surface point draws the outline in that view, compare its position with the photograph's outline, and move that point and its neighbours by the difference.
>
> The risk is attributing the outline to the wrong part of the surface. At 50°, an outline drawn by the far brow is not the glabella, and a fit that moves the glabella to match it creates a bump exactly where the outline came from somewhere else.

The fit finds, in my own mesh, the vertex that draws the outline at each height under the photograph's fused camera, with perspective from 0.7 m. I validated it on my own render: with the head's turn against the front camera calibrated, the mesh's outline matches the outline read from the render to 0.63 mm rms. Four details made it stable:

- **Pitch alignment.** My front picture holds the head 4.6° more pitched than the reference's, so the mesh is first turned by the rigid rotation between the two fused point sets.
- **Mirrored cross-sections.** Each height's cross-section moves as one mirrored block in depth, which keeps the face symmetric and its widths unchanged.
- **Where the outline can come from.** Only surface within 22 mm of the midline that faces the outline's side may draw it. Without that limit the eye socket and the far temple took over and the fit ran away.
- **Moves along depth.** I first moved the outline along its normal, which narrowed the bridge and creased its crest.

The fit found what my guesses had missed, in millimetres from the near pupil: the forehead was 4 to 5 mm too far back, the glabella 4 to 6 mm too far forward (the bump), the nasion 7 to 8 mm too far forward, and the tip 2 mm back. The earlier root strokes had made the bridge nearly vertical. After the fit the outline error went from 4.7 to 0.5 mm, and to 0.6 mm after smoothing.

![The 50 degree side view before (left) and after (right) the outline fit](/images/2026-12-05-smooth-surface-and-outline/outline-s.jpg "The 50 degree side view before (left) and after (right) the outline fit: the bump between the brows is gone and the bridge slopes.")

## Reading the profile as one curve

A second tool reads the midline as the exact cut by the plane through the middle of the face, with its curvature. It was needed because the forehead's move had ended 40 mm above the pupils, which left a ledge below the hairline in a 90° view. The forehead now continues as one 70 mm arc into the hairline, and I count the bends where the curvature exceeds 0.08 per mm along the whole curve. This changed how I judge a profile. I no longer read it from offsets at chosen heights. I read the whole curve and look at zoomed side views.

![A true side view after the fit, with one arc from the hairline to the tip of the nose](/images/2026-12-05-smooth-surface-and-outline/outline-p90.jpg "A 90 degree side view after the fit. The profile runs as one arc from the hairline to the tip of the nose.")

## The ledge at the nostrils had two causes

- **Shape.** The tip hung with a nearly flat underside and turned sharply into the lip. A tool that raises the lobule's underside by 2.5 mm and fades out before the subnasale brought the aligned outline under the tip from 2.7 and 5.5 mm forward to 2.0 and 2.1 mm.
- **Paint.** The 5 mm darkening around the nostril openings met on the columella and darkened its midline to 0.65 of the forehead's brightness. That made a dark band that read as a bump although the geometry was smooth. Only the openings are dark now, and the nose tip's red-to-green ratio against the forehead went from 2.33 to 1.36, with the reference at 1.37.

A rotation of the tip about a pivot in the bridge failed, because it swung the base of the columella forward. A second 1.5 mm lift gained 0.6 mm in the outline but put a sharp bend high under the tip.

## A fit can score well and have the wrong proportions

Every measure so far had been scaled by the pupil distance. When three-view numbers said everything outside the eyes was 5 percent narrow, I could not tell whether the reference face was wider or my eyes were too far apart, because the scale assumed the pupil distance was right. Ratios of 3D distances on the same face remove the scale and do not depend on pitch. Against the height from nasion to menton, the reference's inner eye corners were 2.5 percent closer than mine and every feature below the eyes was 2.5 to 5 percent wider. A ratio is only as good as its denominator, which should be measured well, stable across expressions and not one of the quantities being fitted.

The ratios exposed a weakness in the rms measure. Moving the eyes 1 mm closer dropped the rms from 1.69 to 1.45 mm while it made every height 3 percent too long, because the rigid alignment absorbed the scale error. Proportion changes that followed, each a smooth stroke and a smoothing pass, brought the reliable points over three views from 1.90 to 1.18–1.22 mm rms.

## Limits of the outline measure

- Comparing outlines is meaningless without accounting for the pitch difference between the front frames. Without the alignment the nasion looked forward after the fix, because the far eye then drew my outline.
- The head-turn calibration varies by about 2° between renders, which is 1.4 mm at 40 mm from the pupils.
- With the alignment, the lips and chin read 2 to 4 mm behind the reference's while the fusion says they fit. This region is the most pitch-sensitive, so I left it alone.

## Results

The profile is now one smooth arc and the three faults I saw in the zoomed renders are gone. The side outline from forehead to tip is 0.6 mm rms from the reference, down from 4.7, and the nasion sits 16 mm behind the tip, where the reference's is about 17. What remains: the reference's tip is rounder and fuller, the underside of the nose is also dark because my lookdev key light sits above the face, which is lighting and not shape, and the lips and chin disagree by 2 to 4 mm between the aligned outline and the fusion, which I need to settle before moving them.
