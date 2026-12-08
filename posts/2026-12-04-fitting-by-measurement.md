---
title: Fitting the eyes, brows and jaw by measurement, and a landmark detector
date: 2026-12-04
order: 3
summary: Face structure fitted by a measure, error and re-render loop for the eyes, brows, throat and jaw, with the pixel floor of the photograph and a face landmark detector.
tags: tools, assets
cover: /images/2026-12-04-fitting-by-measurement/eyes-before-after.jpg
---

By the afternoon of 4 December I had tools that could measure Mara's face against the reference photographs, as described in the posts on [face structure tools](/posts/2026-12-04-face-structure-tools/) and on [profile norms and surface features](/posts/2026-12-04-profile-norms-and-surface/). The remaining work was fitting, and I had been doing it in a loose way: look at a close-up, decide that the eye looked wrong, move a slider, look again. I decided that the structure of the face, the shape of an eye or the line of a jaw, must be fitted by measurement and by tools and not by eye. This post covers five fits done that way during the afternoon and evening, and a detector that I added at midnight to measure what a hand-placed contour cannot.

All of it is on `characters/photoreal`, which is not merged and not pushed. Pictures here are my renders only. The reference photographs are kept out of the repository and this post.

## The fit loop

Each fit followed the same four steps.

![A loop of four boxes: measure both pictures, error in millimetres, change the spec or sculpt, rebuild and render again](/images/2026-12-04-fitting-by-measurement/fit-loop.svg "The fit loop used for the eyes, the brows and the jaw.")

1. **Measure both pictures the same way.** The measurement is a function of the picture alone: the same detector, run on the reference and on my render, in the frame of the pupils, with a result in millimetres.
2. **Take the difference.** The error is the render's value minus the reference's, per feature and per position along the feature. The sign says which way to move.
3. **Change the spec or the sculpt by a damped step.** Where a spec value can make the move (a MakeHuman target, a `skin.browLine` value), I change the spec. Where none can, I add a stroke on the sculpt layer. Steps are damped, usually to 60 or 80 percent of the measured error, because the measurement has noise.
4. **Rebuild and render again,** then measure again. A full build takes about 100 seconds. Fast builds with quarter-size textures were used for trials only, because they bias some measures (see the detector section), and every committed change comes from a full build.

The loop is a fixed-point iteration. It converges if each step reduces the error and the measurement does not move when the face does not. The second condition decides how far it can go, and it leads to the pixel floor.

> **Background: the pixel floor of a measurement.** A measurement taken from a picture cannot be finer than the picture's own resolution. The reference photograph shows the face at about 2.3 px per millimetre in the area of the eyes. An edge can be located to a fraction of a pixel by interpolation, but a result of 0.2 to 0.3 mm is about half a pixel and is as small as the method can resolve. Below that level, differences between two builds of the same face are noise, and a fit that chases them only moves the face about at random. Knowing this level lets me decide when to stop: when the error reaches it, the fit is finished, and a further visible difference needs another kind of measure.

## Fitting the eyes

The eyes had been fitted from lid contours that I traced by hand on the reference. That trace was wrong at the corners, so the corners and the width of the eye had never really been measured. I replaced the trace with a detector.

### A detector that works on colour alone

`face_measure.eye_opening` finds the opening of the eye from colour, in the same way in a photograph and in a render. The eyeball, white and iris together, is nearly colourless. Skin is not, and the lash line is dark. The detector uses that to return the upper and lower lids, both corners, the canthus (the darkest point past the inner end of the white) and the gap and colour of the caruncle, the small pink structure in the inner corner. Over the iris the upper lid is read at the half level under the lash line, and both lids are smoothed by a robust fit through the corners.

The lids are found on the clay view, which has no lashes or paint, because a snap on the shaded render wandered onto the lashes over the iris. The detectors still disagree by about 0.5 mm on the right eye, so lid differences smaller than that are noise.

### What the shape targets really do

MakeHuman's eye shape is controlled by named targets. I wrote `target_probe.py`, which applies each target to the base mesh and reports, in millimetres, how the lid edges move relative to the eyeball. The result contradicted what I had assumed:

- `corner1` moves only the outer corner, by 2.1 mm down per unit, and `corner2` moves only the inner corner, by 2.5 mm. The face-fit tool's label `corner1` means the inner corner, and a trial that raised one and lowered the other moved both corners the wrong way.
- `trans-down` moves the eyeball with the lids, so relative to the pupil it does nothing.
- No target lowers the upper lid on its own.

### Fitting and what the targets cannot make

`eye_fit.py` measures both eyes in the reference and the render and turns the difference into the moves the lids need, at six columns for each lid and at both corners. It then solves for target values that produce those moves, using a bounded fit with a pull toward the current values that can be damped. What the targets cannot make, it writes as a warp on the sculpt layer. The warp is restricted to columns at least 2.5 mm inside the corners, because corner controls had spiked the lower lid, and each move follows the front of the eyeball so that a lowered lid edge does not let the eye show through.

The sequence was `corner1`-down 1.0, which overshot the outer corner by 0.45 mm; two fits, the second damped to 60 percent, giving `corner1`-down 0.46, `corner2`-down 0.13, a height of minus 0.3 and 0.7 for the two heights and a scale of 0.86; and one lid-shape stroke on the sculpt layer. At 4 mm of reach the stroke had a roughness of 0.174 mm, over my limit of 0.1 mm. At 8 mm it was 0.092 mm with no folds.

The lid outline error against the reference fell from 0.58 to 0.21 mm rms, which is at the pixel floor described above. The pupil's place under the upper lid measured 0.135 against the reference's 0.14, from 0.245. The opening is 7.85 mm against 8.06 mm.

![Mara's eyes before (top) and after (bottom) the fit: lower outer corners, the upper lid over the iris, a rounder lower lid, a lighter lid](/images/2026-12-04-fitting-by-measurement/eyes-before-after.jpg "Front view, before (top) and after (bottom): lower outer corners, the upper lid over the iris, a rounder lower lid and a lighter lid.")

### The inner corner

Up close the inner corner showed a pale bead below a dark hole. From the end of the white to the canthus the corner read 0.35 to 0.44 of the cheek's brightness, where the reference reads 0.84 to 0.86. The cause was geometric. I had placed the caruncle on the surface of the eyeball's sphere, 11.5 mm toward the nose, which is the side of the sphere and short of the corner. Beyond the eyeball's edge the lids meet in front of an empty socket, and that was the dark hole.

The caruncle now sits at the canthus itself, which I compute as the mean of the lid edge points within 1.5 mm of the inner end, 0.2 mm on into the corner and 0.9 mm behind the edge. Lashes no longer grow on the inner 2 mm of the lid, and the lash line's dark paint stays off the caruncle. The corner then read 0.72 to 0.73 of the cheek. Later I made the caruncle one flat colour, the pink painted at the canthus, and cleared the lash line's paint around it before the lash line darkens the skin, which the earlier clear had done too late.

![The right inner corner up close, before and after: the dark hole filled by the caruncle](/images/2026-12-04-fitting-by-measurement/inner-corner-before-after.jpg "Right inner corner, before (left) and after (right). The caruncle at the canthus fills the dark hole.")

## Fitting the brows

The brows had been drawn by hand along `skin.browLine`. They sat 1 to 2 mm off, had one even thickness and colour, and read olive and bushy, where the reference's are grey-brown, lighter at the inner end and densest past the arch.

A picture of a brow is not its painted line. Hair cards stand up and out from the line, so a thicker band reads higher than its middle. Instead of modelling that, I measure the reference and the render the same way and correct the line by the difference. `face_measure.brow_band` reads, at columns along the brow, the dark band between the lid and the forehead: its core is the darkest point, its top edge is half way back to the forehead's skin, its bottom edge half way back to the lid's crest, and its contrast is how much darker the core is than the forehead. Each column is the mean over 3 mm, because one pixel's column holds only a few hairs. Between two builds of the same line, the random hairs moved the edges 1 to 2 mm.

`brow_fit.py` corrects the line by that difference in a fixed-point step. The height changes by the miss, the visible thickness (a new third value per point) by the ratio, and with `--density`, a hair density (a fourth value) by the contrast ratio. The density spreads the hair cards and lightens the paint where it is sparse. The option `--sides l` fits from one side only, because the photograph's right brow is under hair, and Mara's hair covers the tail of the right brow, which gave misreads of 4 mm when I averaged the two sides.

Over four builds, with the height step damped to half, the height miss at 11 columns went from 1.10 to 0.42 mm rms, and the outer three quarters came within 0.15 mm. The core colour over the skin went from 0.55, 0.50, 0.45 to 0.57, 0.49, 0.51, with the reference at 0.58, 0.51, 0.51.

![Mara's brows before (top) and after (bottom): lower at the inner end, light there, densest past the arch, grey-brown instead of olive](/images/2026-12-04-fitting-by-measurement/brows-before-after.jpg "Front view before (top) and after (bottom): the brows are lower at the inner end, lighter there, densest past the arch, and grey-brown instead of olive.")

The inner end, at minus 10 mm, still swings 1 mm between builds. Under the reference's inner brow there is a lit ridge, with a luma of 57 to 60 at 7 to 9 mm up. Under mine the socket's shade reads 47 to 54, so the lower edge of the band there is the shade and not the hairs. That is a limit of the measure and I have left it in the open issues.

## The throat, the straight-on camera and hair through the head

Three further findings came from measuring other parts of the head.

**The throat angle.** The profile tool now measures the throat with Legan and Burstone's norms: the lower face to throat angle, with a norm of 100 plus or minus 7 degrees, and the lower height to depth ratio, 1.2 plus or minus 0.1. Mara measured 119 degrees, 2.7 standard deviations above the norm. Her under-chin sloped 7 mm down into the neck. Lifting the under-chin by 8 mm at the cervical point gave 110 degrees, and the chin's front points did not move. Lifting further stopped helping, because the vertex of the angle moved down the neck. Nothing in a front photograph supports a lift past that, so I stopped at 110 degrees. On the lit side the front view now shows a thin line under the jaw like the reference's.

This fit exposed a bug in the older measure. The profile's menton had been taken from the per-height front profile, which below the chin is the neck, and it sat 57 mm behind the chin. With the menton corrected, two older measures, the vertical thirds (1.27) and the lip to chin ratio (0.67), read past two standard deviations. The lower face is short by the norms. I kept it, because its outline matches the photograph to about 1 mm and the norms describe a population and not one face.

**The straight-on camera.** Against the photograph, my right outline sat 3.5 to 6 mm inside and my left 6 to 12 mm outside. A capture without hair gave the same left edge, so hair was not the cause. The mesh is symmetric, so a shift like that comes from the view. The capture camera had been orbited 4.6 degrees by the pose fit, and that fit used the nose wings alone, which sit close to the turning axis. The outline lies 70 mm farther back and reacts much more to a wrong angle. I scored every orbit by the mean error over all 19 contours:

| Orbit | All contours | Outline | Nose |
|---|---|---|---|
| 4.6° | 0.0215 | 0.0697 | 0.0159 |
| 2.3° | 0.0192 | 0.0477 | 0.0207 |
| 1.2° | 0.0177 | 0.0376 | 0.0224 |
| 0° | 0.0165 | 0.0235 | 0.0261 |
| -2.3° | 0.0183 | 0.0219 | 0.0333 |

Straight on, at 0 degrees, minimises the total. Only the nose prefers the old turn, which a slightly crooked nose in the photograph would explain. The comparison camera is now straight on. From there the face's width matched at the cheeks within 0.4 mm and narrowed faster below, by 1.3, 2.0 and 2.4 mm at 55, 61 and 67 mm under the pupils. A symmetric field fitted to those widths (mirrored controls, pins at the cheekbone and chin, met to 0.03 mm) widened the lower face by 0.2 to 2 mm per side, and the mean width error from 37 to 67 mm under the pupils went from 1.12 to 0.83 mm. At 74 to 80 mm the visible edge did not move, because that edge is hair and not skin.

![The old 4.6 degree capture (left) and the straight-on capture after the lower face was widened (right)](/images/2026-12-04-fitting-by-measurement/straight-on-before-after.jpg "The old capture, orbited 4.6 degrees (left), and the straight-on capture after the lower face was widened (right).")

**Hair through the head.** While measuring the neck I found dark streaks over the throat. They were six hair cards rooted at the front hairline that ran straight down inside the head and came out under the chin. Each mid and outer card is fitted down the middle of its 10 nearest strands, and at the hairline those go both back over the head and down beside the face, so their middle went through the skull. No single strand was inside the body, which is why my first fix, cutting strands at the body, cut nothing. A card's cluster now keeps only strands that go the same way as its seed, and card and strand paths are cut at their first point inside the body. The build cut 40 paths, and a check of the glTF found no card in front of the middle of the neck.

## The jaw border

Measured straight on, the jaw border at 20 to 40 mm from the middle sat 2 to 4 mm lower than the reference's: a broad flat-bottomed chin where the reference's rises in a steady V toward the ears.

Three methods were tried. A difference of gaussians along the normals (`Layer.ridge`) made a crisper edge but did not move it. A warp of the front plane lifted its anchors 2 mm and moved the border 0.5 mm. Sections through the mesh at constant x showed why: the front-most points at the border's height lie on the near-vertical side face of the jaw, and lifting that face only slides it along itself. What sets the border is the edge where the section jumps back to the neck. So I wrote `Layer.line_move`, which moves everything near a polyline by a move interpolated along the polyline. The polyline is the corner read off those sections, and the lift is 0.8 times the measured miss, 2.0 to 2.5 mm at x from 20 to 40 and nothing at the chin.

| x mm | reference | before | after |
|---|---|---|---|
| -25 | 91.0 | 93.4 | 91.0 |
| 25 | 89.5 | 93.7 | 91.2 |
| 30 | 85.3 | 88.5 | 85.8 |
| 40 | 75.8 | 77.7 | 76.7 |
| 0 (chin) | 101.8 | 101.5 | 101.5 |

The values are in millimetres under the pupils. A close-up then showed a dark shard at the corner of the jaw. Ray tests on the built mesh traced it to the lower gum's back corners, 4 mm outside the narrowed jaw. They are fixed shapes that the sculpt layer never moves, like the teeth and the mouth bag. `character_parts.fit_inside` now pulls all of them 2 mm inside the skin on every build and logs how far.

![Mara's jaw border straight on, before (left) and after (right)](/images/2026-12-04-fitting-by-measurement/jaw-before-after.jpg "Jaw border straight on, before (left) and after (right): the border rises toward the ears.")

## A face landmark detector

My contours are placed by hand and then snapped to edges in the picture, so hair and shade can move them. A single front photograph also has no depth. Late that night I asked whether a trained detector could measure the faces in the pictures without lighting or hair confusing the angles and sizes. I decided to install MediaPipe, with its own OpenCV, and its face landmark model, as authoring tools. Nothing from them ships with the engine.

> **Background: what a landmark detector provides.** A face landmark model takes a picture, finds the face, and predicts a fixed set of points on it, in the same order every time. MediaPipe's Face Landmarker returns 478 points, each with an x and y in the picture and a relative depth, plus an estimate of the head's pose. The network was trained on many annotated faces, so it gives a result on any face, in any lighting, without a hand-placed starting position. Its limits follow from that. The depth is an estimate learned from faces in general, not a measurement of this face. Points on soft outlines, such as the jaw, are placed by the model's idea of a face as much as by the picture's edges. A synthetic face can shift the points because the model learned from photographs, and so the measure can respond to the render's appearance and not only to its shape.

`face_landmarks.py detect` averages 16 slightly jittered copies of a picture, which lowers the model's noise. `compare` reports the miss by region and at single points, in millimetres in the eyes' frame, and draws arrows on the render. No reference pixels are put into the picture.

### Checking the detector before trusting it

I tested the detector as I would test any instrument.

- **Repeatability.** Two full builds of the same face give the same points to within 0.06 to 0.2 mm.
- **Sensitivity.** The previous night's jaw lift reads as a jaw shift of minus 0.92 mm and the chin minus 0.69, with every other region at about 0.1. The detector sees a real change of the size I made.
- **Appearance bias.** The quarter-size textures of a quick build alone moved the jaw's points by about 1 mm. So I compare full builds only, and trust the eyes, nose and lips more than the soft outlines.
- **Pose.** The detector says the photograph's head is turned 2.2 degrees more than my straight-on render. At camera yaw 2.2 degrees the poses match, with minus 4.1 degrees against minus 4.3, and the one-sided misses of a wider face disappear. They were the turn, not the shape.
### What it found

At the matched pose, with the render minus the reference:

| Point | Miss |
|---|---|
| subnasale | -0.2 mm, matches |
| nose tip | -0.8 mm, high |
| upper lip top | +0.8 mm, low |
| lip seam | +1.6 mm, low |
| lower lip | +1.6 mm, low |
| menton | -0.5 mm, matches |

The upper lip is about 1.8 mm too tall, and the lower lip and chin about 2 mm too short. My hand contours agreed on the direction but gave 0.6 to 1.1 mm, because the dark line of the seam sits where the shading puts it. The detector gave a larger number for the same feature.

![The render with arrows toward the reference's landmarks, drawn six times the size of the miss](/images/2026-12-04-fitting-by-measurement/landmark-misses-x6.jpg "My render with an arrow at each detected point, pointing toward the reference's matching point and drawn six times the size of the miss.")

## Results and open issues

- Python tool tests: 168 passed after the afternoon's work, 177 after the eye fit, 181 after the brows, 186 after the jaw and 193 after the detector. Each count includes new tests for the new tool: for example the eye detector on a synthetic eye, `brow_band` on synthetic brows, the polyline distance and `line_move`, and the detector's frame, alignment, region offsets and pose angles.
- `ctest` passed 130 of 130 after each rebake. Every bake reported no light change.
- `character_build` had reported success when the glTF export failed, leaving the old mesh on disk. Blender exits with 0 whatever its script does, so the editor now passes `--python-exit-code 1` and the export retries a busy output four times.

Open issues:

- The border's dark band under the jaw is still wider than the reference's, partly because my throat sits in shade, which is lighting and not shape. The gonion finder still searches too low, and the other fissure measures (`eyeWidth`, `intercanthal`) look like finder errors too.
- A lighting fit that satisfies the side, neck and lid measures at once. A fitted bounce light from below matched the cheek and jaw ratios but over-lit the front of the neck, so the comparison lighting is unchanged.
- The white's inner end is in shade, and the left eye's canthus is sometimes not found.
- The next planned use of the detector is to fit MakeHuman's own face targets to its 478 points, so that the shape stays anatomical, and to replace the stack of 57 sculpt strokes with one smooth residual over that fit. Depth needs a profile or three-quarter photograph.
