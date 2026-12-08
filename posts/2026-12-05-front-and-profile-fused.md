---
title: Front and profile fused into one 3D face, and the camera that hid the depth error
date: 2026-12-05
order: 1
summary: Two photographs and a landmark detector become one 3D face, and the fit exposes how camera distance and camera solving decide what the measures say about depth.
tags: tools, assets, animation
cover: /images/2026-12-05-front-and-profile-fused/cover-side-view.jpg
---

Over the previous two days I had built a landmark detector for measuring Mara's face against the reference photographs, and a loop that fits the mesh to those measurements (see [the face structure tools](/posts/2026-12-04-face-structure-tools/) and [fitting by measurement](/posts/2026-12-04-fitting-by-measurement/)). Every number in that loop came from one front photograph. A single front view fixes width and height well and says almost nothing reliable about depth, so the profile of the face, the part a viewer reads first in a turned shot, was the least measured part of it.

On 5 December I added a second photograph taken from the side and built the tools to use it. This post covers the work that came out of that session: fusing two views into one 3D face, the discovery that camera distance changes the answer by more than the remaining error, measuring the side profile directly from skin pixels, putting the nose back after a fit damaged it, and finding that the measures disagreed because of how the cameras were solved. The work is on the branch `characters/photoreal`. It is not merged to master and not pushed. The reference photographs stay outside the repository, and every picture in this post is a render of my own mesh.

![Mara's face, before and after the landmark fit: two front views, then two side views](/images/2026-12-05-front-and-profile-fused/before-after-front-side.jpg "Before and after the landmark fit, rendered from the photographs' distance: front, then side. The nose and upper lip stand less far forward after the fit.")

## What a landmark detector gives and what it does not

The detector from the earlier posts returns 478 points on a face, each with an x and y in the picture and a depth value. The depth is the detector's guess from a learned average face. In a front photograph that guess is poor on smooth skin, and in a side photograph the points along the midline lean toward an average profile. On the reference's side photograph I found them 40 to 60 pixels outside the real profile, out in the hair. So the depth cannot be taken from either picture alone. It has to come from combining the pictures, in the way a stereo camera does.

> **Background: triangulating a 3D point from two views.** A camera turns a 3D point into a 2D position in the picture. The reverse is not possible from one picture: a picture position fixes only a ray from the camera through the point, and the point can lie anywhere along it. A second picture taken from another direction gives a second ray. The point is where the two rays meet.
>
> In practice the rays never meet exactly, because every detection has an error of a fraction of a pixel and the camera positions are themselves estimates. The standard answer is least squares: choose the 3D point that minimises the sum of squared distances to all the rays, optionally weighting each ray by how much it is trusted. Two things govern the quality of the result. The angle between the views matters, because nearly parallel rays meet at a poorly defined depth, while rays 50° apart pin it well. And the cameras must be known. When they are not, as with two photographs of a stranger's face, the cameras and the points have to be solved together.

![Two cameras each fix a ray to a point; the point lies where the rays meet](/images/2026-12-05-front-and-profile-fused/two-view-triangulation.svg "Each picture fixes a ray from its camera. The 3D point lies where the two rays meet.")

## How I fused the views

`face_fusion.py fuse` takes the detections from each photograph and produces one set of 478 points in 3D, in millimetres, in a frame where the pupils are 61.3 mm apart. It also produces one camera per view. The method is alternating least squares:

- **Cameras.** Each view is modelled as a scaled orthographic camera: `u = s * (R P)[x, y] + t`, where `R` is a rotation, `s` a scale and `t` a shift. With the points fixed, I fit a weighted affine map from the 3D points to the picture, then take the nearest scaled rotation.
- **Points.** With the cameras fixed, each point is the weighted least-squares meeting of its views. The picture's x and y count with full weight. The detector's own depth counts with a small weight, because it is a guess, but it holds points that only one view sees.
- **Weights.** Each detection gets a weight of one over its scatter squared plus a floor squared. The scatter is the spread of the detection over several jittered samples of the same picture, with a floor of half a pixel so no point is ever trusted beyond that. That weight is multiplied by visibility, meaning how squarely the point's surface faces the camera. A cheek that the side view sees edge-on counts for little in that view, and so does the hidden far side of the face, which the detector can only infer.
- **Hidden points.** A point that one view cannot see is drawn toward its mirror partner on the other side of the face. The mirror pairs were voted once from five near-frontal detections and then frozen in `face_mirror.json`.

I checked the method on a synthetic face with known depth and it recovers the shape to about 0.3 mm.

A second command, `compare`, scores two fused faces against each other, using only the points that both faces' views saw squarely, region by region. With `--symmetric` it compares only the mirrored-average part of each face. A real face is a little lopsided: the reference drifts about 2 mm sideways from brow to chin. A sculpt that I mirror can only match the symmetric part, so the symmetric comparison is the fair one.

## Moving the mesh to match

`landmark_fit.py` runs in Blender in the background. It places the fused points of my face and of the reference on the sculpt mesh and turns the differences into one smooth field stroke. Two decisions came from the first rounds:

- **Held regions.** The eyes, the brows and the outline above the jaw were fitted earlier by other measures and stay fixed. The jaw and chin are free.
- **Alignment on held points only.** The two faces are first registered on the held points. When I aligned on every point, a difference in one place leaked into the rest. The next round overshot: the nose went from 0.4 mm back to 0.75 mm forward.

## Why 0.7 m and 2.16 m give different answers

Before trusting the first fit I rendered the same head from two camera distances and fused both. The landmarks differed by 2.4 mm rms. That is more than the whole remaining difference between my face and the reference measured from the farther distance, which was 1.4 mm. Every comparison since the previous week had used a 2.16 m camera with an 85 mm lens. The photographs were taken much closer.

> **Background: perspective distortion and camera distance.** A pinhole camera scales each point by the focal length divided by the point's distance from the camera, so a point 50 mm nearer to the camera than the middle of the face appears larger than one in the middle by roughly `d / (d - 50)`. By this formula, with the camera at 0.7 m the nose tip is magnified about 7.7 % relative to the face's middle plane. With the camera at 2.16 m the figure is 2.4 %. A long lens at a long distance approaches an orthographic projection, in which depth has no effect on size at all.
>
> This is why portraits taken close up exaggerate the nose and flatten the ears, and why portraits taken from far away with a long lens look flatter. It also means that two pictures of the same face from different distances are two different images of it. Positions on the picture, which is all a landmark detector sees, shift by a few millimetres at face scale between 0.7 m and 2.16 m. A comparison between a photograph and a render is only meaningful when both come from the same distance and the same framing.

I added a perspective model to the fusion, `--distance`, which flattens each view before the orthographic fit. It reduced the 2.4 mm difference only to 1.7 mm, because the detector itself responds to perspective and learned from photographs taken at ordinary distances.

The distance of the reference photographs can be estimated. Fuse the front photograph at several assumed distances and take the one that fits best. The front photograph fits best between 0.5 and 1 m. As a check on the method, a render of mine from 0.7 m chose 0.7 to 1 m and a render from 2.16 m chose the orthographic model, so the estimate does distinguish the cases. I used 0.7 m.

Measured again from 0.7 m with a 27.5 mm lens in the same framing, my face was 2.64 mm rms away from the reference, not 1.4 mm. The nose tip and upper lip stood 2.9 mm too far forward and the chin sat 3.2 mm short. The jaw border was 4 to 5 mm off. These are what a viewer sees in a side view as protruding lips and a weak chin, and the earlier 2.16 m comparison had hidden them.

## The fit, and a check the numbers missed

I ran full builds, each measured from 0.7 m on the symmetric parts and the reliable points:

| State | rms (mm) | Nose tip forward (mm) | Upper lip forward (mm) | Chin back (mm) |
|---|---|---|---|---|
| Before (rounds made at 2.16 m only) | 2.64 | 2.92 | 2.88 | 1.31 |
| Round 1 | 2.08 | 2.17 | 2.55 | 3.44 |
| Round 2 | 1.66 | 0.89 | 1.57 | 2.23 |

The same build photographed from different angles repeats to 0.6 mm rms, so most of the remaining 1.66 mm is a real difference. The chin ended further back than where it started. The wide field that keeps the jaw smooth also blends the lips' backward move with the chin's forward move 2 cm lower, and the two cancel.

A separate lesson was about smoothness. Rounds with a 12 to 14 mm reach measured closer to the reference (1.82 mm) but left a lumpy jaw border and puckered mouth corners. The roughness number did not catch it. A 4× crop of the jaw did. Those rounds were discarded, and the defaults are now the smooth setting: 18 mm reach and smoothing of 0.6.

## Measuring the profile from skin pixels

After the landmark fit the profile still looked wrong, with lips too far forward and a weak chin. The landmarks could not fix it, because the detector's midline points lean toward an average face. I needed the profile line itself, read from the photograph.

`face_silhouette.py` traces it in each side view in these steps:

- **Skin mask.** Pixels that are warm enough and bright enough to be lit skin. A grey wall and dark hair both fail the test.
- **Region.** Only skin connected to the near cheek counts. The first version jumped to a warm wall shadow under the chin.
- **Profile.** The front-most skin pixel in each row, converted to millimetres from the near pupil. The scale comes from each view's fused camera, and the height of the iris confirms it.
- **Anchor and comparison.** Each profile is anchored on its own nose bridge, and the two profiles are compared every 2 mm from the brow to below the chin.

`profile_fit.py` turns the difference into one `line_move` stroke per round, which moves a line of points along a profile. It has two modes. The midline mode moves the face's centre line forward or back. Two rounds brought the profile error from 3.50 to 2.73 mm. The first attempt folded 104 triangles, inside the lips' seam, behind the upper lip and under the chin. Smoothing the moves over 5 mm reduced the folds to zero by the second round.

The second mode came from a geometric fact. The side photograph is a view from about 50°, not a true profile. From 50° the outline of the lips and chin is not the midline. It is skin 18 to 26 mm toward the far side of the face, where the surface turns away from the camera, so midline strokes barely moved it. The `--contour` mode finds the vertices that actually form the outline at each height and moves those across the picture. One round took the profile error from 2.73 to 1.87 mm.

| State | Profile rms, 36 to 94 mm below the pupils (mm) | Landmarks rms (mm) |
|---|---|---|
| After the landmark fit | 3.50 | 1.66 |
| Midline round 1 | 2.87 | |
| Midline round 2 | 2.73 | 2.14 |
| Contour round | 1.87 | 2.08 |

The landmark figure for the first row was taken with the side camera at pitch 0. Afterwards I set the side camera to look up 5°, matching the reference's fused camera, which changes the landmark numbers. Full builds repeat to about 0.05 mm.

![Front and side views before and after the profile fit](/images/2026-12-05-front-and-profile-fused/profile-before-after.jpg "Before (left) and after (right) the profile fit, front above and side below. The lips and chin are pulled back, and the nose tip turned up, which became the next problem.")

## The nose turned up

The profile fit had a side effect, and the picture above shows it. Its strokes started at the base of the nose, 36 mm below the pupils. From the front the nose tip now turned up and the nostrils showed. The reference's nostrils are hidden in the same view.

The cause was in the contour round. It had pushed the columella (the strip between the nostrils) and the subnasale (where the nose meets the lip) back by 4 mm, between 40 and 52 mm below the pupils, while the wings of the nose stayed where they were. That opened the nostrils toward a front camera. The side silhouette still read my nose 3.7 mm too far forward at 44 mm, but that reading was the tip sitting 1.3 mm too low, not the columella sitting too far forward. Moving the columella was the wrong correction.

The fix had two steps:

1. Above 48 to 56 mm below the pupils, the layer goes back to its shape from before the profile fit, as one blended per-vertex stroke. It folds fewer triangles than the state it replaced (10 triangles turned past 60° against 24).
2. The lower nose (tip, columella and wings together) moves as one block, 0.6 mm back and 1.7 mm up, with a wide brush so that the nostrils keep facing down.

| State | Profile rms (mm) | Nostrils from the front |
|---|---|---|
| Contour round | 1.87 | open |
| Nose returned | 2.46 | hidden |
| Moved back 1.8 mm | 2.08 | hidden |
| Lifted 1.7 mm (kept) | 1.52 | a hint, as before the profile fit |

![The nose before and after, front above and side below](/images/2026-12-05-front-and-profile-fused/nose-before-after.jpg "Before (left) and after (right) the nose was put back: the nostrils close from the front and the tip sits lower in the side view.")

### Where the measures stop agreeing

Working on the nose showed that the landmark measure and the silhouette measure disagree below the nose, and that the disagreement depends on how the faces are aligned before comparing.

- The fused landmarks' depth for the lower face changes with the set of points used for alignment. The chin moves by up to 7 mm between aligning on every reliable point and aligning on the eyes, brows and upper outline. The eyes and brows span only 25 mm of height, so they barely fix the head's tilt, and the error grows with distance below them.
- A 1.4 mm lift of the nose tip read as almost nothing at the tip, because the all-points alignment spread the move over the face.
- A front-plane round, using only the front pictures and aligning in the picture plane, improved the front error of the lower face from 1.44 to 1.24 mm but worsened the profile from 1.52 to 2.30 mm. The front pictures put my nose 1.3 to 1.8 mm high where the side said 1.3 mm low. I reverted it.

My conclusion was that depth below the nose comes from the silhouette, which is anchored on the bridge in the picture, and that the landmarks are kept for width and height. The next question was why the two disagreed in the first place.

## Why the measures disagreed: the camera solve

For two days the landmark depths and the side silhouette had disagreed by up to 4.6 mm below the nose, so neither could be trusted for the lower face. The cause was in the camera solve of the fusion.

> **Background: camera solving and its ambiguity.** To recover a face from pictures, the fusion has to find the cameras and the points at the same time, and with two views there is a trade between them. A point's depth shows up in the second view as a sideways shift, roughly depth times the sine of the angle between the views. If the solver underestimates the angle between the cameras, it can explain the same shifts by making the face deeper. In the simplest case the depth scales by about sin(49.2°) over sin(36.9°), roughly 1.26. Both answers fit the pictures about equally well. Only extra information separates them: a third view, a known camera, or a silhouette.

My renders were taken 49.2° apart, but the fusion placed them 36.9° apart in every round. The reference photographs fused 49.3° apart. So the two faces were compared at different depth scales, and the depth errors I was trying to fix partly belonged to the measurement.

The fix was `face_fusion.py --refine`. It searches the angles between the cameras directly: a scan over yaw, then Nelder-Mead on the picture residuals. The front camera's yaw is held fixed, because the detector's own bias leaves it loose by 8° either way, and the search would otherwise drift along that freedom. With refinement, the same two faces read 1.72 mm rms instead of 2.72 mm, and the depths agreed with the silhouette: both put the nose tip about 2.7 mm behind the reference's. Holding the front yaw at -8°, 0° or +8° moved the conclusions by less than 0.7 mm.

One smaller correction followed from the same review. The refined fusion puts the reference's side photograph at about 53° and my render at about 50°. The silhouette swings by up to 2 mm with that difference, so the side render now uses 54.7° and a pitch of 2.5°, the closest match, good to about ±2°.

With the measures reconciled, I corrected the chin and the nose's underside:

- **The chin.** It bulged at 93.6 mm below the pupils, 7.9 mm forward and almost level with the lower lip, and its crisp corners formed the side outline below it. A smooth stroke rounded the pad (its sharpness went from 0.82 to 0.21 mm) and two more rounded the corners.
- **The nose's underside.** It sloped down toward the lip, where the reference's rises. A grab lifted it 2 mm and moved the silhouette at 44 mm from -3.0 to +0.3 mm.
- **The bridge.** It moved forward 1.5 mm from the nasion.

The chin landmarks went from 1.13 to 0.80 mm, the jaw from 3.04 to 2.49 mm, the reliable points from 1.96 to 1.85 mm rms, and the profile from 2.49 to 2.26 mm.

![Nose to chin before and after, front above and side below](/images/2026-12-05-front-and-profile-fused/chin-nose-before-after.jpg "Before (left) and after (right) the chin rounding and the nose underside: the chin pad no longer bulges and its corners no longer draw the outline.")

## Results and open issues

Tool tests (203 at the time of the fusion work, 218 after the camera refinement) and the 130 ctest tests pass. New tests cover two-view recovery on a synthetic face, perspective flattening, the symmetric part, alignment and reliability weights, the registration on a sphere, move smoothing and held regions, the skin mask, the profile trace on a synthetic side view and the outline vertices on a cylinder. The landmark test classes now skip without numpy, as the others do. The Python that ctest launches has none, and `FaceLandmarksTests` had been failing there.

What remains:

- The lips are still about 1.5 mm forward and the chin about 2 mm back. Fixing both needs a tool that moves two features 2 cm apart in opposite directions without making bumps.
- The jaw angle and cheek edges are not seen squarely by either photograph. A three-quarter photograph would pin them, and I added one the same day.
- The nose's form is still different. The reference's is narrower, with a smaller round tip and smaller nostrils.
- The 0.7 m distance is an estimate from a 0.5 to 1 m range.

The next post covers the hollows under the mouth's corners and a shading comparison that I tried and did not keep as a tool.
