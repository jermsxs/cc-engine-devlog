---
title: Measuring a face with contours and head pose, not ratios
date: 2026-12-04
order: 1
summary: Replacing hand-read ratios with traced contours and a head-pose fit, so a render of Mara's face can be compared with a photograph point by point.
topics: faces
cover: /images/2026-12-04-face-structure-tools/df7-lit-before-after.jpg
---

Mara, my character, had skin, eyes, lashes, brows and hair that I had tuned against the reference photographs. The face still read wrong. About fifteen front-view ratios, such as eye spacing and nose width, were all inside their tolerances, and the head still did not look like the person in the portrait. Fifteen numbers cannot describe an outline, so the ratios were passing while the shape was off.

This post is about replacing them with measurements that follow the outline of each feature, and about the problem that came up as soon as I did: a photograph measures the camera as much as the face. The character builder itself is described in [the first post on the character tool](/posts/2026-12-02-character-tool/).

> **In short**
>
> - **Goal:** find out, in millimetres and in which direction, where Mara's features differ from the reference.
> - **Approach:** trace each feature as a named contour, snap it to the edges in both pictures, and solve the head's pose before comparing anything.
> - **What worked:** contour tables that say which way to move a feature, and a pose fit that explained an apparent nose error as a head turn.
> - **What did not:** a bone-depth check found one fault and then nothing more, and painted lip borders could not be moved by warping the skin.
> - **Result:** the nose base error fell from 0.132 to 0.005 pupil spacings and the upper lip border from 0.071 to 0.015. Some differences in form remain that outlines cannot show.

![Mara before the contour work (left) and after it (right)](/images/2026-12-04-face-structure-tools/df7-lit-before-after.jpg "Before (left) and after (right), from the same camera. The nose is longer, the mouth is lower, and the lip seam and brows have moved.")

## Measuring in the face's own units

A comparison between a render and a photograph only means something if both are measured the same way. I express every position in units of the pupil spacing, with the pupils as the origin. On this face one pupil spacing is about 61 mm, so multiplying by 61 gives millimetres. Zoom, crop and position then drop out of the comparison.

The reference photographs stay outside the repository. The pictures in this post are my renders.

## Contours instead of ratios

A contour is a named polyline along one feature: the upper lid, the lower lid, both borders of the lips, the seam between the lips, the brows, the wings of the nose, the jaw. I placed each one on the reference by hand on a zoomed grid. A tool then snapped it to the picture's edge.

> **Background: snapping a line to an edge.** The classic method is the active contour, or snake: a curve pulled toward image edges while a smoothness term keeps it from tearing. Plain gradient descent gets stuck on whichever edge is nearest. A more controllable form tries several candidate positions for each point along the line's normal and picks one per point so that the total cost is lowest. The cost has two parts: how strong an edge is at each candidate, and how far neighbouring points disagree. Because the choice forms a chain, dynamic programming finds the best answer exactly, in time proportional to the number of points times the square of the number of candidates.

Each point searches along its normal. The edge term has a polarity, dark above light or light above dark, so a lid line follows the lid margin and cannot jump to a lash, which has the opposite polarity on one side.

The settings mattered more than the method. On the reference an eye is only about 50 px wide. With a search window of 4 px and strong smoothing, the lid lines jumped to the lid crease and moved rigidly with their neighbours. With 2 px and weak smoothing they followed the margins. I checked this at 6 to 10 times magnification.

A second tool carries the reference contours into a render. It finds the pupils there, places the contours by the pupil frame, and snaps them to the render's own edges, so both pictures go through the same snap. The output is a table of signed offsets, which says which way a feature has to move:

| Contour | Mean offset | Reading |
|---|---|---|
| Upper lip border | 0.031 | 2 to 3 mm too low: the upper lip is too thin |
| Lower lip border | 0.020 | reaches lower at the sides |
| Lip seam | 0.015 | about 1.2 mm high in the middle |
| Upper lids | 0.004 to 0.007 | match |

Offsets are in pupil spacings. The lips were the largest gap. Three grabs and a smooth on the sculpt layer, each checked in clay from the front, three-quarter and profile views, raised the upper lip's red from 5.65 to 7.45 mm. My first grab failed. I centred it 9.5 mm above the seam, which lifted the skin under the nose and not the rolled border of the lip. I moved it to the roll itself, 6.5 mm above the seam, and the upper-border mean went from 0.031 to 0.008.

## Solving the head pose first

After the lips came the nose, and its numbers disagreed with the rest. The nose wings sat at one offset on the left and a different one on the right. A nose does not behave like that, so I suspected the pose of the head before the nose.

> **Background: why a turned head fools a flat measurement.** A photograph is a perspective projection of a three-dimensional head. When the head yaws by a small angle, each point shifts sideways by roughly its distance from the turning axis times the sine of the angle. The axis runs near the neck, so a point 70 mm in front of it and a point 20 mm in front of it shift by different amounts. A turn therefore changes the shape of the outline, and a measurement that ignores it reads the turn as one side of the face being wider or a feature being off-centre. The standard remedy is to estimate the pose, the rotation and translation that best map known 3D points onto their 2D positions, and to compare the pictures after removing that rotation.

![Two points at different distances from a turning axis shift by different amounts when the head yaws](/images/2026-12-04-face-structure-tools/head-yaw.svg "A head turned by a given yaw, seen from above. The farther point moves sideways more than the nearer one.")

I fit yaw and roll from Mara's 3D landmarks to the 2D landmarks that the contours supply. A single front picture cannot give all three angles. Pitch cannot be told apart from vertical proportions, so I hold it at zero. Three choices kept the fit sound:

- **Only what a contour measures counts.** Lips, seam and chin give heights, and the nose wings give sideways positions. The ends of a contour are only where I stopped drawing, so they are excluded.
- **Robust weighting.** Huber weighting reduces the pull of a landmark that disagrees strongly with the rest. In a test with a known 2 mm lip move, plain least squares absorbed 0.7 mm of it into the pose and tipped the pitch by 1.75 degrees. With Huber weighting only 1.3 mm stayed in the residual, as a feature that really differs should.
- **Calibrated landmarks.** The builder's landmarks are not defined the way a contour is. Its lower-lip landmark is the most forward point of the lip, 3 mm above the visible border. The tool measures this on a render of the character first and corrects for it.

The fit found that the reference head is turned 4.6 degrees toward the left of the picture relative to my capture. After I orbited the capture camera by that angle, the yaw difference fell to between 0.8 and 1.9 degrees, and the nose-wing errors fell from 0.043 and 0.014 to 0.022 and 0.004. The apparent difference in the wings was the pose.

That 4.6 degrees was later revised. The nose wings sit close to the turning axis and give a weak yaw signal, while the face outline is 70 mm farther back and reacts strongly to a wrong angle. [The next post](/posts/2026-12-04-fitting-by-measurement/) explains how I corrected the camera by scoring every orbit against all contours.

## Why the nose looked short

With the pose matched, the nose showed its own fault. In the reference the nostrils were hidden under the tip. On Mara they showed, and the lower edge of her nose sat about 5 mm too high.

The cause was a definition mismatch. The builder's subnasale, where the columella meets the lip, lay 6 mm behind and under the nose's visible lower edge. An earlier fit had moved that landmark to where the photograph shows the visible edge, which made the real nose short. I wrote a function that measures the visible edge directly. It walks down the midline profile from the tip to where the underside turns past 45 degrees, and requires the turn to hold for 2 mm so that a point inside a nostril, seen through a gap, cannot fake it.

I then lengthened the nose by turning the tip down, with sculpt grabs on the lobule and columella and one base-mesh target. The nose bottom moved from 0.680 to 0.760 pupil spacings under the pupils, against 0.767 in the reference.

![Mara before and after the lip and nose work, front and three-quarter views](/images/2026-12-04-face-structure-tools/dp30-nose-lips-before-after.jpg "Before and after, front (left two) and three-quarter (right two). The upper lip is fuller and the nose is longer with its tip turned down.")

## Moving features from the contour table

A warp applies the moves the table asks for. It turns the gaps between the render's contours and the reference's into a smooth field of displacements, mirrored so both sides move together, and applies it as one revertible stroke on the sculpt layer.

The visible borders of the lips are paint and not geometry, so warping the skin under a border does not move it. One attempt lowered the paint by stretching the skin. The warp now accepts only geometric outlines, the lip seam and the lids, and the painted borders come from a spec field that stores their heights as read from the reference. After that the seam error went from 0.0147 to 0.0061 pupil spacings.

## What the bone check found

A character head is a skin mesh with nothing under it, so I could push a surface into a shape that no skull could support. I placed 15 bone points under the head's landmarks at the average adult tissue depths of a published soft-tissue table, from 5.5 mm at the glabella to 12.5 mm at the angle of the jaw. After every build the face stage reports how deep the skin lies over each bone and flags anything beyond two standard deviations.

For Mara it found one fault. The skin over the chin was 12 mm thick above the menton, against a table value of 7 mm with a standard deviation of 2.5 mm. I moved the chin bone 5 mm down and took the same move back with a sculpt stroke, so the skin did not change but the skull under it became plausible. Every bone is now within two standard deviations. The check therefore rules something out: the remaining differences from the reference are not skin lying over too little bone.

## Results

Mean contour offsets in pupil spacings, before the work and after it, from the pose-matched still camera:

| Contour | Before | After |
|---|---|---|
| Nose base | 0.132 | 0.005 |
| Upper lip border | 0.071 | 0.015 |
| Lower lip border | 0.028 | 0.008 |
| Brow tops | 0.030 and 0.032 | 0.003 and 0.006 |
| Nose wings | 0.014 and 0.010 | 0.006 and 0.008 |

One value worsened: the lip seam went from 0.008 to 0.011, because the fitted expression trades it for the lids and the lower lip. Most outlines now lie within about a millimetre of the reference along their whole length. Captures use a frozen idle animation, because her head had moved about 8 px between two captures, more than some gaps I was measuring.

![The same two states in clay](/images/2026-12-04-face-structure-tools/df7-clay-before-after.jpg "The same comparison in clay. The nose is longer with its tip down, the mouth is lower, and the seam and brows have moved.")

Side by side with the reference portrait, Mara still does not read as the same person. Outlines no longer explain the difference. What remains is form and surface, which these tools do not measure: the upper lip's roll pouts forward, the lower face is fuller where the reference's cheeks and jaw taper, the nose tip is narrower and less round, and the lookdev key light is flatter than the photograph's.
