---
title: Measuring a face's structure with contours, head pose, bones and expressions
date: 2026-12-04
order: 1
summary: Tools that measure Mara's face against a photograph point by point, from symmetry and contours to head pose, bone depth and a FACS expression sheet.
tags: tools, assets, animation
cover: /images/2026-12-04-face-structure-tools/df7-lit-before-after.jpg
---

By the end of 2 December and 3 December, Mara had skin, eyes, lashes, brows and a hair groom that I had tuned against the reference photographs (see the [review kit and tone curve post](/posts/2026-12-03-review-kit-and-tone-curve/) and the [reference fit and hanging hair post](/posts/2026-12-03-reference-fit-and-hanging-hair/)). The face still read wrong. Every one of the roughly fifteen front-view ratios I had been checking was inside its tolerance, and the head still did not look like the person in the portrait. I concluded that the structure of the face, the bones under the skin and the proportions of the features, was the largest gap, and that my tools were too coarse to see it. Fifteen hand-read ratios cannot describe an outline.

On 4 December I added a set of tools for this, listed as phase C2 (steps DF1 to DF7) in the photoreal plan. This post covers what each tool measures and why, and what it changed on Mara. All of it is on the branch `characters/photoreal`, which is not merged to master and not pushed. The character builder and spec are described in the [first post on the character tool](/posts/2026-12-02-character-tool/).

## What a face measurement has to compare

A comparison between a render and a photograph is only meaningful if both pictures are measured the same way, from what the camera sees. Two rules follow from this.

First, the measurements are taken in a frame that comes from the face itself. Everything here is expressed in units of the pupil spacing, with the pupils as the origin. A pupil spacing is about 61 mm on this face, so a value multiplied by 61 gives millimetres. This removes differences of zoom, crop and position between the two pictures.

Second, the pictures must show the head in the same pose. That is the subject of the head pose section below, and it mattered more than any single sculpt change.

The reference photographs stay in `Saved/` and are never committed. The pictures in this post are my renders only.

## Symmetry: checking the mesh against itself

The first tool, `face_symmetry.py` (DF1), needs no photograph. Faces are close to mirror images of themselves, and a modelled head can drift from that during sculpting. The tool finds the head's own mirror plane rather than assuming x = 0:

1. Mirror the vertices across a trial plane.
2. For each mirrored vertex, find the nearest vertex of the original mesh.
3. Refit the plane to the bisector of each pair.
4. Repeat, keeping the closest 85 percent of the pairs so that features that really differ (hair, ears) do not pull the plane.

The final distance between each vertex and its partner, by region, is the asymmetry. For Mara it is 0.2 mm overall. The eyes are at 0.18 mm at the 95th percentile, the nose at 0.02 mm, and everything else at most 0.04 mm.

That result changed my aim. Lopsidedness was not the problem. If anything she was too perfect, because real faces differ left to right by a few millimetres. The same tool reported her subnasale 2.3 mm and her nasion 1.6 mm from the midline, but those were errors of the landmark finder, not of the face.

## Dense contours instead of ratios

The next tool, `face_contours.py` (DF3), replaces ratios with outlines. A contour is a named polyline: the upper lid, the lower lid, both borders of the lips, the seam between the lips, the brows, the wings of the nose, the jaw. On the reference photograph I placed each one by hand on a zoomed grid, and the tool then snapped it onto the picture's edge.

> **Background: snapping a line to an edge.** The classic method is the active contour, or snake (Kass, Witkin and Terzopoulos, 1988): a curve that is pulled toward image edges while an internal term keeps it smooth. A plain gradient descent on this energy gets stuck on whichever edge is nearest. A more controllable form samples candidate positions for each point along the line's normal and picks one candidate per point so that the total cost is lowest. The cost has two parts: how strong an edge sits at each candidate, and how much neighbouring points are allowed to disagree. Because the choice is a chain, dynamic programming finds the best choice exactly in time proportional to the number of points times the square of the number of candidates.

My snap works this way. Each point searches along its normal. The edge term has a polarity (dark above light, or light above dark), so that a lid line follows the lid margin and cannot jump to a lash, which has the opposite polarity on one side. A smoothness term couples neighbours.

The settings mattered more than the idea. On the reference photograph an eye is only about 50 px wide. With a search window of 4 px and strong smoothing, the lids jumped to the lid crease and every contour moved rigidly with its neighbours. With a window of 2 px and weak smoothing, the snapped lines followed the margins. I checked this by reading the lids, the seam and the lip borders at 6 to 10 times magnification.

The second tool, `contour_check.py`, carries the reference's contours into a render. It finds the pupils in the render, places the contours by the pupil frame, and snaps them onto the render's own edges. Both pictures then go through the same snap. The output is a table of signed offsets per contour, so that it says which way a feature has to move:

| Contour | Mean | Largest | Reading |
|---|---|---|---|
| Upper lip border | 0.031 | 0.047 | mine 2 to 3 mm low: the upper lip is too thin |
| Lower lip border | 0.020 | 0.034 | mine reaches lower at the sides |
| Lips' seam | 0.015 | 0.026 | mine about 1.2 mm high in the middle |
| Lower lid, left | 0.011 | 0.035 | mine 2 mm low at the inner corner |
| Upper lids | 0.004 to 0.007 | 0.016 | match |

Units are pupil spacings. The lips were the first gap to act on. Three grabs and a smooth on the sculpt layer, each checked in clay from the front, the three-quarter view and the profile, raised the upper vermilion from 5.65 to 7.45 mm. The upper-border mean went from 0.031 to 0.008. My first grab failed: I centred it 9.5 mm above the seam, which lifted the skin under the nose instead of the rolled border of the lip. I reverted it and moved the grab to the roll itself (the labrale superius, 6.5 mm above the seam).

## Why head pose has to be solved first

After the lips, the nose was the next feature to measure, and its numbers disagreed with the other features. The nose wings sat at one offset on the left and another on the right. I suspected the pose of the head before suspecting the nose.

> **Background: why a turned head fools a flat measurement.** A photograph is a perspective projection of a three-dimensional head. If the head is yawed by a small angle, each point shifts sideways by roughly its depth from the turning axis times the sine of the angle. The turning axis runs near the neck. A point 70 mm in front of the axis and a point 20 mm in front of it shift by different amounts, so a turn changes the shape of the face's outline, not just its position. A measurement that ignores the turn reads the difference as a difference of shape: one side of the face looks wider, a feature looks off-centre. The standard fix in computer vision is to estimate the pose, which means finding the rotation and translation that best map known 3D points onto their 2D positions (the perspective-n-point problem), and to compare the pictures only after that rotation has been removed.

![Two points at different distances from a turning axis shift by different amounts when the head yaws](/images/2026-12-04-face-structure-tools/head-yaw.svg "A head turned by the same yaw, seen from above. The farther point moves sideways more than the nearer one.")

`face_pose.py` (DF2) fits the yaw and roll of the head from the character's 3D landmarks to the 2D landmarks that the contours supply. A single front picture cannot give all three angles. Yaw and roll can be recovered if the face is assumed symmetric, but pitch cannot be told from the vertical proportions of one view, so I hold it at zero.

Four design points kept the fit sound:

- **Only what a contour measures counts.** The lips, the seam and the chin give heights, and the nose wings give sideways positions. The end of a contour is only where I stopped drawing, so ends are excluded.
- **Robust rounds.** I use Huber weighting, which reduces the weight of a landmark that disagrees strongly with the rest. Plain least squares absorbed 0.7 mm of a test's 2 mm lip move into the pose and tipped the pitch by 1.75 degrees. With Huber rounds only 1.3 mm of that move stayed in the residual, as a feature that really differs should.
- **Calibrated landmarks.** The builder's landmarks are not defined the way a contour defines them. For example, its labrale inferius is the most forward point of the lower lip, 3 mm above the visible border. So the tool first calibrates the landmarks on a render of the character and uses that render to measure the method's own error.
- **A check against itself.** After the fit, I orbited the capture camera by the fitted yaw and ran the fit again. The residual yaw was under 2 degrees.

The first result was that the reference's head turns 4.6 degrees toward the left of the picture compared with my capture. After I orbited the camera by that angle, the yaw difference fell to between 0.8 and 1.9 degrees, and the mean contour error of the nose wings fell from 0.043 and 0.014 to 0.022 and 0.004 pupil spacings. The apparent difference in the wings was the pose.

That 4.6 degrees was itself later revised. The nose wings sit close to the turning axis and give a weak yaw signal, while the face outline sits 70 mm farther back and reacts strongly to a wrong angle. I explain how I corrected the camera by scoring every orbit against all contours in [the post on fitting by measurement](/posts/2026-12-04-fitting-by-measurement/).

## Why the nose looked short

With the pose matched, the nose showed a second problem. In the reference the nostrils were hidden under the tip, while Mara's showed, and the lower edge of the nose sat about 5 mm lower than hers.

The cause was a definition mismatch. The builder's subnasale, where the columella meets the lip, lay 6 mm behind and under the nose's visible lower edge on Mara. An earlier fit had moved that landmark to where the photograph shows the visible edge, which left the real nose short. A new function, `face_warp.nose_bottom`, now measures the visible edge directly: it walks down the midline profile from the tip to where the underside turns past 45 degrees, and requires the turn to hold for 2 mm so that points inside a nostril, seen through gaps, cannot fake it. The face stage reports it as `noseBottom`.

I lengthened the nose by turning the tip down: the lobule 2.2 mm lower and 0.5 mm back, the columella 1.2 mm, then the lobule 3 mm more, plus MakeHuman's `nose-base-down` target at 1.0. The nose bottom moved from 0.680 to 0.760 pupil spacings under the pupils, against 0.767 in the reference.

![Mara before and after the lip and nose work, front and three-quarter views](/images/2026-12-04-face-structure-tools/dp30-nose-lips-before-after.jpg "Before and after, front (left two) and three-quarter (right two). The upper lip is fuller and the nose is longer with its tip turned down.")

## Contour-driven warping

The contour table says which way a feature should move. Contour warping (DF4) applies the moves. `contour_warp.py` turns the gaps between the render's contours and the reference's into a smooth field of displacements over the head, mirrored so that both sides move together. `sculpt_live.Layer.field` applies the field as one logged stroke on the sculpt layer, so the move is a single entry that I can revert.

Two lessons came from the first use.

The visible borders of the lips are paint, not geometry. Warping the skin under a border does not move it, and one attempt lowered the paint by stretching the skin. So the warp accepts only geometric outlines: the lip seam and the lids. The painted borders come from a new spec field, `skin.lipOutline`, which holds the lips' heights above and below the seam as read from the reference by `contour_check --paint`. The builder draws them through a shape-keeping curve.

The lip landmarks needed a second fix: the most forward point of a lip jumped 2 mm for a 0.02 mm change in the mesh, because a lip's front is a flat crest, so they are now the crest's weighted centre. All lip contours use a 5 mm field radius, since a 3.5 mm field rang at the corners of the mouth. The seam error went from 0.0147 to 0.0061 pupil spacings.

## Bone structure under the skin

A character head is a skin mesh with nothing under it, so I could move a surface into a shape no skull could support. `face_bones.py` (DF5) estimates a skull to check that.

> **Background: soft-tissue thickness.** Forensic facial reconstruction rests on tables of the average thickness of skin and muscle at fixed landmarks of the skull, measured on living adults by ultrasound or scans, for example the glabella, the nasion, the menton and the angle of the jaw. The tables give a mean and a standard deviation. Reconstructors work in the other direction from mine: they place pegs of that length on a skull and model the face over them. The same table can be applied the other way round. If the skin over a bone is much thicker or thinner than the table allows, the bone under it is not plausible.

The tool places 15 bone points under the base head's landmarks at the average adult depths of a published soft-tissue table (2023), from 5.5 mm at the glabella to 12.5 mm at the angle of the jaw. A spec field, `face.bones`, moves a bone in millimetres and the skin over it follows. After every build the face stage reports how deep the skin lies over each bone and flags anything beyond two standard deviations.

For Mara this found one real problem: the skin over the chin was 12 mm thick above the menton, against a table value of 7 mm with a standard deviation of 2.5 mm. I moved the chin bone 5 mm down and took the same move back with a sculpt stroke, so the skin did not change (the contour check was identical) but the skull under it became plausible. Every bone is now within two standard deviations. The practical result is a negative one, and a useful one: the remaining differences from the reference are not skin without a bone under it.

## Expressions and the FACS sheet

The face has to hold up when it moves, and a face that looks right at rest can fail in an expression.

> **Background: action units.** The Facial Action Coding System (Ekman and Friesen, 1978) describes facial movement as action units, each one a visible change caused by one muscle or a small group of muscles. AU1 is the inner brow raiser, AU12 the lip corner puller (a smile), AU26 the jaw drop. Any expression is a combination of units with intensities. Game characters implement these as blend shapes, also called morph targets, which are stored offsets from the neutral mesh. Apple's ARKit names 52 of them, for example `browInnerUp`, `mouthSmileLeft` and `jawOpen`, and most facial animation pipelines map to those names.

Mara has 34 morphs under ARKit-style names, and each one maps to a FACS unit. `face_expressions.py` (DF6) reads the 34 morph targets from the built glTF and runs two checks on each:

- **Symmetry.** The worst of the paired morphs is `eyeSquint`, at 0.37 mm.
- **Self-intersection.** It counts edge-triangle crossings between the lips, the lids and the teeth, and compares them with the rest shape's count, so that surfaces that already touch at rest are not counted. I had first tried ray parity, which failed on the open surfaces of the lips.

Five morphs push the lips through each other in view at full weight: `mouthPress` (52 crossings), `neckTense` (53), `mouthFrown` (43), `mouthStretch` (34) and `mouthRollOut` (28). I listed them without correcting them. A corrective morph for each is a follow-up.

`facs_sheet.py` photographs every morph in clay through the headless engine at full weight and lays the pictures out next to the name and FACS unit, with the failed checks in red.

![A grid of Mara's 34 morphs in clay, each with its FACS unit and a red note on the five that cross the lips](/images/2026-12-04-face-structure-tools/df6-facs-sheet.jpg "The FACS check sheet: each morph at full weight in clay, with its action unit. The morphs that push the lips through each other are marked.")

The sheet caught a naming error immediately. MakeHuman's `mouth-part-later` is a symmetric part of the lips, with the lower lip dropping 12 mm, not a sideways mouth shift. I had mapped it to `mouthLeft`. It is now `lipsPart`, and nothing used the old name. It also showed that the lookdev scene's old expression used `mouthSmileLeft`, which is not one of the 34 morphs, so the engine had been ignoring it.

The same tool fits expressions. `contour_check --expression` finds morph weights that move the render's lids, brows and lips onto the reference's. The option `--held` adds to the expression that the render already shows. I applied the fitted expression through the MCP tools. The contour rms went from 0.0137 to 0.0114, better than the fit's own prediction of 0.0126. A second round did not help (0.0112). The fitted expression adds no new crossings.

## Stable captures and Mara end to end

One supporting change made the measurements trustworthy. Mara's idle animation moved her head by about 8 px between two captures, which is more than some of the gaps I was measuring. Captures now use a copy of the lookdev scene with the animator held at its first frame, with speed 0 and no eye darts. Two captures differ by 0.006 on average.

To judge the whole sequence (DF7), I checked out Mara's assets from before the contour work, captured them from the same still camera with the old expression, and restored the current ones. Contour means, in pupil spacings, before and now:

| Contour | Before | Now |
|---|---|---|
| nose base | 0.132 | 0.005 |
| upper lip border | 0.071 | 0.015 |
| lower lip border | 0.028 | 0.008 |
| nostrils | 0.055 and 0.063 | 0.025 and 0.011 |
| brow tops | 0.030 and 0.032 | 0.003 and 0.006 |
| nose wings | 0.014 and 0.010 | 0.006 and 0.008 |

The lip seam rose from 0.008 to 0.011, because the fitted expression trades it for the lids and the lower lip.

![Mara lit, before the contour work (left) and after it (right), from the pose-matched still camera](/images/2026-12-04-face-structure-tools/df7-lit-before-after.jpg "Before (left) and now (right), from the pose-matched still camera. The nose is longer, the mouth lower, and the lip seam and brows have moved.")

![The same two states in clay](/images/2026-12-04-face-structure-tools/df7-clay-before-after.jpg "The same comparison in clay. The nose is longer with its tip down, the mouth is lower, and the seam and brows have moved.")

## Results and open issues

Most outlines now lie within about a millimetre of the reference along their whole length. Checks on the tools:

- 145 Python tool tests pass with Blender's Python, including new ones for the contour warp, the pose fit (a known pose recovered with and without perspective, a moved landmark left in its residual), the nose bottom, the bones and the expression checks.
- `ctest` passes 130 of 130 after each rebuild and rebake, and every rebake reported no light change.
- The pose fit was checked against itself by orbiting the camera, as described above.

Compared side by side with the reference portrait, Mara still does not read as the same person. The outlines no longer explain the difference. What is left is form and surface, which these tools do not measure:

- the roll of the upper lip pouts forward;
- the lower face is fuller, where the reference's cheeks and jaw taper;
- the nose tip is narrower and less round;
- a crease shows above the bow of the lips;
- the edge of a hair card cuts down the cheek on one side;
- the lookdev key light is flatter than the photograph's light.

The follow-ups are a depth measure from a profile or three-quarter reference, a grab at the upper lip's roll judged in profile clay, corrective morphs for the five lip crossings, and the lens and distance part of the pose fit, which is not done. The next two posts cover the profile and surface work that followed and the measurement-driven fits of the eyes, brows and jaw.
