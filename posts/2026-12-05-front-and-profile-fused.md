---
title: Fusing two photographs into a 3D face, and the camera error in it
date: 2026-12-05
order: 1
summary: Two photographs and a landmark detector become one 3D face, and the work shows how camera distance and camera solving decide what depth measures say.
topics: faces
cover: /images/2026-12-05-front-and-profile-fused/cover-side-view.jpg
---

Every number in my face-fitting loop had come from one front photograph. A front view fixes width and height well and says almost nothing reliable about depth, so the profile of Mara's face, the part a viewer reads first in a turned shot, was the least measured part of it. I added a second photograph taken from the side and built the tools to use it (the earlier tools are in [the post on fitting by measurement](/posts/2026-12-04-fitting-by-measurement/)).

The result was less a better fit than a better understanding of the measurement. Depth measured from photographs depends on two camera facts that I had not controlled: how far away the camera was, and what angle the solver assumed between the two views. Both moved the answer by more than the error I was trying to remove. The reference photographs stay outside the repository and this post; every picture is my render.

> **In short**
>
> - **Goal:** measure Mara's depth against the reference and fit it.
> - **Approach:** fuse the landmark detections of two views into one 3D face, trace the side profile from skin pixels, and fit the sculpt to both.
> - **What worked:** comparing from the photographs' distance, and solving the angle between the two cameras directly.
> - **What did not:** comparing at the wrong distance, which hid the real faults, and a nose correction that turned the tip up.
> - **Result:** a comparison error of 2.72 mm rms fell to 1.72 mm with the camera fix alone, and the profile error fell from 3.50 to 1.52 mm.

![Mara's face before and after the landmark fit: two front views, then two side views](/images/2026-12-05-front-and-profile-fused/before-after-front-side.jpg "Before and after the landmark fit, rendered from the photographs' distance: front, then side. The nose and upper lip stand less far forward after the fit.")

## Why one detector is not enough for depth

The landmark detector returns 478 points on a face, each with a position in the picture and a depth value. The depth is a guess from a learned average face. It is poor on smooth skin in a front photograph, and in a side photograph the points along the midline lean toward an average profile. On the reference's side photograph I found them 40 to 60 pixels outside the real profile, out in the hair. Depth has to come from combining the pictures, as a stereo camera does.

> **Background: triangulating a 3D point from two views.** A camera turns a 3D point into a 2D position. The reverse is impossible from one picture: a position fixes only a ray from the camera through the point, and the point can lie anywhere along it. A second picture from another direction gives a second ray, and the point is where they meet.
>
> The rays never meet exactly, because every detection has an error and the cameras are themselves estimates. The standard answer is least squares: choose the 3D point that minimises the summed squared distances to the rays, with each ray weighted by how far it is trusted. The angle between the views matters, because nearly parallel rays meet at a poorly defined depth. And when the cameras are unknown, as with two photographs of a stranger, cameras and points must be solved together.

![Two cameras each fix a ray to a point; the point lies where the rays meet](/images/2026-12-05-front-and-profile-fused/two-view-triangulation.svg "Each picture fixes a ray. The 3D point lies where the two rays meet.")

## How the fusion works

The fusion produces one set of 478 points in millimetres, in a frame where the pupils are 61.3 mm apart, and one camera per view. It alternates between two least-squares steps. With the points fixed, each view is fitted as a scaled orthographic camera, a rotation, a scale and a shift. With the cameras fixed, each point becomes the weighted meeting of its views.

The weights carry most of the care. A detection counts as one over its scatter squared plus a floor squared, where the scatter is its spread over several jittered copies of the picture, with a floor of half a pixel. That is multiplied by visibility, how squarely the surface faces the camera, so a cheek seen edge-on counts for little in that view. A point that one view cannot see is drawn toward its mirror partner on the other side of the face. On a synthetic face with known depth the method recovers the shape to about 0.3 mm.

A comparison scores two fused faces using only points that both views saw squarely, and only the mirrored-average part of each face, because a mirrored sculpt cannot match the reference's lopsidedness. The reference drifts about 2 mm sideways from brow to chin.

## The camera distance changes the answer

Before trusting the first fit I rendered the same head from two camera distances and fused both. The landmarks differed by 2.4 mm rms. That is more than the whole remaining difference between my face and the reference, 1.4 mm, which I had measured from a camera at 2.16 m with an 85 mm lens. The photographs were taken much closer.

> **Background: perspective and camera distance.** A pinhole camera scales each point by the focal length divided by the point's distance. A point 50 mm nearer than the middle of the face appears larger by roughly d / (d − 50), where d is the distance in millimetres. With the camera at 0.7 m the nose tip is magnified about 7.7 percent relative to the face's middle plane. At 2.16 m the figure is 2.4 percent. This is why close portraits exaggerate the nose and long-lens portraits look flat. Two pictures of one face from different distances are different images, and a render and a photograph are only comparable from the same distance and framing.

A perspective model in the fusion reduced the 2.4 mm difference only to 1.7 mm, because the detector itself was trained on photographs at ordinary distances and responds to perspective. I also estimated the reference's distance by fusing its front photograph at several assumed distances and taking the best fit, which landed between 0.5 and 1 m. As a check, a render of mine from 0.7 m chose 0.7 to 1 m and one from 2.16 m chose the orthographic model. I used 0.7 m.

Measured again from 0.7 m with a 27.5 mm lens, my face was 2.64 mm rms from the reference, not 1.4 mm. The nose tip and upper lip stood 2.9 mm too far forward and the chin sat 3.2 mm short, which a viewer sees in a side view as protruding lips and a weak chin. The earlier comparison had hidden them.

Two full-build rounds then moved the face toward the reference: rms 2.64, then 2.08, then 1.66 mm, with the nose tip error falling from 2.92 to 0.89 mm. The chin ended further back than where it began, because the wide field that keeps the jaw smooth blends the lips' backward move with the chin's forward move 2 cm lower, and they cancel. Rounds with a 12 to 14 mm reach measured closer, at 1.82 mm, but left a lumpy jaw border and puckered mouth corners that a 4× crop showed and a roughness number missed. I discarded them.

## Measuring the profile from skin pixels

After the landmark fit the profile still looked wrong, and the detector's midline points could not repair it. I traced the profile line itself. A skin mask keeps pixels that are warm and bright enough to be lit skin, so a grey wall and dark hair fail. Only skin connected to the near cheek counts, because the first version jumped to a warm wall shadow under the chin. The profile is the front-most skin pixel in each row, in millimetres from the pupil, and the two profiles are compared every 2 mm from the brow to below the chin.

A fitting stroke moves a line of points along the profile. Two rounds on the midline brought the error from 3.50 to 2.73 mm. The side photograph is taken from about 50 degrees, not true profile, so the outline of the lips and chin is skin 18 to 26 mm toward the far side of the face, where the surface turns away from the camera. Midline strokes barely moved it. A second mode finds the vertices that actually form the outline at each height and moves those across the picture. One round took the error from 2.73 to 1.87 mm.

![Front and side views before and after the profile fit](/images/2026-12-05-front-and-profile-fused/profile-before-after.jpg "Before (left) and after (right) the profile fit, front above and side below. The lips and chin are pulled back, and the nose tip is turned up, which became the next problem.")

## The nose turned up

The profile fit had a side effect. From the front the nose tip now turned up and the nostrils showed, where the reference's are hidden. The contour round had pushed the columella and the subnasale back by 4 mm while the wings stayed where they were, which opened the nostrils toward a front camera. The side silhouette still read the nose 3.7 mm too far forward at 44 mm below the pupils, but that was the tip sitting 1.3 mm too low, not the columella sitting too far forward. Moving the columella was the wrong correction.

I restored the upper nose to its earlier shape and moved the lower nose, tip, columella and wings, as one block 0.6 mm back and 1.7 mm up with a wide brush, so the nostrils keep facing down. Profile error went from 1.87 to 2.46 mm when the nose was restored, then to 1.52 mm after the block move, and the nostrils show only a hint from the front, as before the profile fit.

![The nose before and after, front above and side below](/images/2026-12-05-front-and-profile-fused/nose-before-after.jpg "Before (left) and after (right) the nose was put back: the nostrils close from the front and the tip sits lower in the side view.")

## The camera solve was the real fault

Working on the nose also showed that the landmark depths and the side silhouette disagreed by up to 4.6 mm below the nose, so neither could be trusted for the lower face. Aligning on different point sets moved the chin by up to 7 mm, and a front-only round improved the front error of the lower face from 1.44 to 1.24 mm but worsened the profile from 1.52 to 2.30 mm. I reverted it.

The cause was in the camera solve itself.

> **Background: camera solving and its ambiguity.** With two views, cameras and points trade against each other. A point's depth shows in the second view as a sideways shift of about depth times the sine of the angle between the views. If the solver underestimates that angle, it can explain the same shifts by making the face deeper, by a factor of about sin(49.2°) over sin(36.9°), roughly 1.26. Both answers fit the pictures about equally well. Only extra information separates them: a third view, a known camera or a silhouette.

My renders were taken 49.2° apart, but the fusion placed them 36.9° apart in every round, while the reference photographs fused 49.3° apart. The two faces were being compared at different depth scales, so part of the depth error I was fitting belonged to the measurement.

The fix searches the angles between the cameras directly, with a scan over yaw and then a simplex search on the picture residuals. The front camera's yaw is held fixed, because the detector's own bias leaves it loose by 8° either way. With the refinement, the same two faces read 1.72 mm rms instead of 2.72, and the depths agreed with the silhouette, both putting the nose tip about 2.7 mm behind the reference's. Holding the front yaw at −8°, 0° or +8° changed the conclusions by less than 0.7 mm.

With the measures reconciled, I rounded the chin pad, which had bulged 7.9 mm forward at 93.6 mm below the pupils, and lifted the nose's underside by 2 mm, which moved the silhouette at 44 mm from −3.0 to +0.3 mm. The chin landmarks improved from 1.13 to 0.80 mm and the jaw from 3.04 to 2.49 mm.

![Nose to chin before and after, front above and side below](/images/2026-12-05-front-and-profile-fused/chin-nose-before-after.jpg "Before (left) and after (right) the chin rounding and the nose underside: the chin pad no longer bulges and its corners no longer draw the outline.")

## Results and limits

Fusing two views gave depth that a single photograph cannot, and it showed that the largest errors in my comparison came from the cameras and not from the face. The lips are still about 1.5 mm forward and the chin about 2 mm back, and fixing both needs a tool that moves two features 2 cm apart in opposite directions without making bumps. The jaw angle and cheek edges are not seen squarely by either photograph, so a three-quarter photograph is needed. The nose's form also differs: the reference's is narrower, with a smaller, rounder tip and smaller nostrils. The 0.7 m distance is an estimate from a 0.5 to 1 m range.
