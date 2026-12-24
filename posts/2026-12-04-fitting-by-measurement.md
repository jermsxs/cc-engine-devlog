---
title: Fitting a face by measurement: eyes, camera angle and jaw
date: 2026-12-04
order: 3
summary: A measure, error and re-render loop for Mara's eyes and jaw, with the pixel floor that says when to stop and a landmark detector as a second opinion.
topics: faces
cover: /images/2026-12-04-fitting-by-measurement/eyes-before-after.jpg
---

Once I could measure Mara's face against the reference photographs (see [the contour and head-pose tools](/posts/2026-12-04-face-structure-tools/)), I still fitted it the loose way: look at a close-up, decide an eye looked wrong, move a slider, look again. That cannot converge, because the eye that decides is tired and the slider has no unit. I changed the rule. A feature is changed only by a number that comes from measuring both pictures the same way, and the change is kept or reverted by the next number.

This post follows that rule through three fits, the eyes, the camera angle and the jaw, and ends with a trained landmark detector that I used as a check on my own measurements. The reference photographs stay outside the repository and this post; every picture is my render.

> **In short**
>
> - **Goal:** fit the eyes and jaw to the reference with numbers and not by eye.
> - **Approach:** measure both pictures the same way, take the signed difference in millimetres, change the face by a damped step, rebuild, and repeat until the error reaches the resolution of the photograph.
> - **What worked:** probing what each control really does before using it, scoring camera angles against every contour, and moving the jaw along a measured line.
> - **What did not:** a camera angle taken from the nose wings alone, a difference-of-gaussians edge filter, and a warp of the front plane of the jaw.
> - **Result:** lid outline error fell from 0.58 to 0.21 mm rms, the face widths agreed with the reference at the cheeks within 0.4 mm and the jaw border came within about 1 mm.

![Mara's eyes before (top) and after (bottom) the fit](/images/2026-12-04-fitting-by-measurement/eyes-before-after.jpg "Front view before (top) and after (bottom): lower outer corners, the upper lid over the iris, a rounder lower lid and a lighter lid.")

## The loop and its stopping point

Each fit has four steps.

![A loop of four boxes: measure both pictures, error in millimetres, change the spec or sculpt, rebuild and render again](/images/2026-12-04-fitting-by-measurement/fit-loop.svg "The fit loop used for the eyes and the jaw.")

1. **Measure both pictures identically.** The same detector runs on the reference and on my render, in the frame of the pupils, with the result in millimetres.
2. **Take the signed difference** per feature and per position along it. The sign says which way to move.
3. **Change the spec or the sculpt by a damped step.** Where a spec value can make the move, I change the spec. Where none can, I add a stroke on the sculpt layer. Steps are 60 to 80 percent of the measured error, because the measurement is noisy.
4. **Rebuild and render again.** A full build takes about 100 seconds. Quick builds with quarter-size textures served for trials only, because they bias some measures. Every kept change comes from a full build.

> **Background: the pixel floor of a measurement.** A measurement cannot be finer than the picture it comes from. The reference shows the face at about 2.3 px per millimetre around the eyes. An edge can be located to a fraction of a pixel by interpolation, but 0.2 to 0.3 mm is about half a pixel and is the smallest result the method can resolve. Below that, differences between two builds of the same face are noise, and a fit that chases them moves the face about at random. The floor tells me when a fit is finished.

## Fitting the eyes

My earlier eye fit used lid contours traced by hand, and the trace was wrong at the corners. I replaced it with a detector that works on colour alone. The eyeball, white and iris together, is nearly colourless, skin is not, and the lash line is dark. The detector returns both lids, both corners and the caruncle, the small pink structure in the inner corner, in the same way for a photograph and for a render. It reads the lids on a clay view without lashes or paint, because on the shaded render the line wandered onto the lashes. Smaller lid differences than 0.5 mm count as noise.

### What the shape controls do

The eye shape comes from named targets on the base mesh. Before using them I applied each one alone and measured in millimetres how the lid edges moved relative to the eyeball. The results contradicted my assumptions:

- `corner1` moves only the outer corner, by 2.1 mm down per unit, and `corner2` moves only the inner corner, by 2.5 mm. My tool labelled them the other way round, so one trial that raised one corner and lowered the other had moved both the wrong way.
- The target that lowers the eye moves the eyeball with the lids, so relative to the pupil it does nothing.
- No target lowers the upper lid on its own.

A solver then chose target values to produce the moves the lids needed, at six columns on each lid and at both corners. What the targets cannot make, it applies as a warp on the sculpt layer. The warp stays at least 2.5 mm inside the corners, because corner controls had spiked the lower lid. A stroke with 4 mm of reach had a roughness of 0.174 mm, over my limit of 0.1 mm. At 8 mm it was 0.092 mm.

The lid outline error against the reference fell from 0.58 to 0.21 mm rms, which is at the pixel floor. The pupil's place under the upper lid measured 0.135 against the reference's 0.14, from 0.245.

### The inner corner

Up close, the inner corner showed a pale bead below a dark hole. Between the end of the white and the canthus, the point where the lids meet, the corner read 0.35 to 0.44 of the cheek's brightness, where the reference reads 0.84 to 0.86. The cause was geometric. I had put the caruncle on the surface of the eyeball's sphere, 11.5 mm toward the nose, which is the side of the sphere and short of the corner. Beyond the eyeball's edge the lids meet in front of an empty socket, and that was the dark hole.

The caruncle now sits at the canthus, computed as the mean of the lid-edge points within 1.5 mm of the inner end. The corner then read 0.72 to 0.73 of the cheek.

![The right inner corner before and after: the dark hole filled by the caruncle](/images/2026-12-04-fitting-by-measurement/inner-corner-before-after.jpg "Right inner corner, before (left) and after (right). The caruncle at the canthus fills the dark hole.")

## The camera was wrong, not the face

Compared with the photograph, my right outline sat 3.5 to 6 mm inside and my left 6 to 12 mm outside. A capture without hair gave the same left edge, so hair was not the cause. The mesh is symmetric, so an offset like that comes from the view.

The capture camera had been orbited 4.6 degrees by the pose fit, and that fit used the nose wings alone. They sit close to the turning axis and give a weak signal. The outline lies 70 mm farther back and reacts strongly to a wrong angle. I scored each orbit by the mean error over all 19 contours:

| Orbit | All contours | Outline | Nose |
|---|---|---|---|
| 4.6° | 0.0215 | 0.0697 | 0.0159 |
| 2.3° | 0.0192 | 0.0477 | 0.0207 |
| 0° | 0.0165 | 0.0235 | 0.0261 |
| -2.3° | 0.0183 | 0.0219 | 0.0333 |

Straight on minimises the total. Only the nose prefers the old turn. With the camera straight on, the face width matched at the cheeks within 0.4 mm and fell short below, by 1.3, 2.0 and 2.4 mm at 55, 61 and 67 mm under the pupils. A symmetric field fitted to those widths widened the lower face by 0.2 to 2 mm per side, and the mean width error from 37 to 67 mm under the pupils went from 1.12 to 0.83 mm. At 74 to 80 mm the visible edge did not move, because there the edge is hair and not skin.

![The old 4.6 degree capture (left) and the straight-on capture after the lower face was widened (right)](/images/2026-12-04-fitting-by-measurement/straight-on-before-after.jpg "The old capture, orbited 4.6 degrees (left), and the straight-on capture after the lower face was widened (right).")

## The jaw border

Straight on, the jaw border 20 to 40 mm from the middle sat 2 to 4 mm lower than the reference's. Mara had a broad, flat-bottomed chin, where the reference's border rises in a steady V toward the ears. I tried three methods.

- **A difference of gaussians along the normals** made a crisper edge but did not move it.
- **A warp of the front plane** lifted its anchors 2 mm and moved the border 0.5 mm. Sections through the mesh at constant x showed why. The front-most points at that height lie on the near-vertical side face of the jaw, and lifting that face only slides it along itself. What sets the border is the edge where the section jumps back to the neck.
- **A line move** worked. It moves everything near a polyline by a move interpolated along the polyline. The polyline is the corner read from those sections, and the lift is 0.8 times the measured miss: 2.0 to 2.5 mm at 20 to 40 mm from the middle and nothing at the chin.

| x (mm) | Reference | Before | After |
|---|---|---|---|
| -25 | 91.0 | 93.4 | 91.0 |
| 25 | 89.5 | 93.7 | 91.2 |
| 30 | 85.3 | 88.5 | 85.8 |
| 40 | 75.8 | 77.7 | 76.7 |
| 0 (chin) | 101.8 | 101.5 | 101.5 |

Values are millimetres under the pupils. A close-up then showed a dark shard at the jaw's corner. Ray tests traced it to the lower gum's back corners, 4 mm outside the narrowed jaw. Fixed shapes such as the gum, the teeth and the mouth bag are never moved by the sculpt layer, so every build now pulls them 2 mm inside the skin.

![Mara's jaw border straight on, before (left) and after (right)](/images/2026-12-04-fitting-by-measurement/jaw-before-after.jpg "Jaw border straight on, before (left) and after (right): the border rises toward the ears.")

## A landmark detector as a second opinion

My contours are placed by hand and snapped to edges, so hair and shade can move them. As an independent check I installed a trained face landmark model as an authoring tool. Nothing from it ships with the engine.

> **Background: what a landmark detector provides.** A face landmark model finds the face and predicts a fixed set of points on it, in the same order every time. This one returns 478 points, each with x, y and a relative depth. It was trained on many annotated faces, so it gives a result in any lighting without a hand-placed start. The limits follow: the depth is learned from faces in general and is not a measurement of this face, and points on soft outlines such as the jaw are placed partly by the model's idea of a face.

I tested it as I would any instrument. Two full builds of the same face gave the same points within 0.06 to 0.2 mm. The jaw lift I had just made read as a jaw shift of 0.92 mm and a chin shift of 0.69 mm, with every other region at about 0.1, so it sees a real change of the size I made. Quarter-size textures alone moved the jaw's points by about 1 mm, so I compare full builds only and trust the eyes, nose and lips more than the soft outlines. It also reported the photograph's head turned 2.2 degrees more than my straight-on render. At that camera yaw the one-sided misses of a wider face disappeared. They had been the turn, not the shape.

At the matched pose, the render minus the reference gave:

| Point | Miss |
|---|---|
| Nose tip | -0.8 mm, high |
| Upper lip top | +0.8 mm, low |
| Lip seam | +1.6 mm, low |
| Lower lip | +1.6 mm, low |

The upper lip is about 1.8 mm too tall, and the lower lip and chin about 2 mm too short. My hand contours agreed on the direction but gave 0.6 to 1.1 mm, because the dark line of the seam sits where the shading puts it.

![The render with arrows toward the reference's landmarks, drawn six times the size of the miss](/images/2026-12-04-fitting-by-measurement/landmark-misses-x6.jpg "My render with an arrow at each detected point, pointing toward the reference's matching point and drawn six times the size of the miss.")

## Results and limits

The eye outline reached the pixel floor, the camera now views the face straight on, and the jaw border is within about 1 mm of the reference. The dark band under the jaw is still wider than the reference's, partly because my throat sits in shade, which is lighting and not shape. The detector's depth needs a profile or three-quarter photograph to mean anything, and the lower lip and chin fit it flagged is still to be made.
