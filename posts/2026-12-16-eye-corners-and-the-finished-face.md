---
title: Five measurements that were wrong, and the face I accepted
date: 2026-12-16
order: 2
summary: Widening Mara's eyes, then finding that a flash counter, a test light, a depth window and a quality gate had each measured the wrong thing.
topics: faces
cover: /images/2026-12-16-eye-corners-and-the-finished-face/likeness-rows.svg
---

After [the eye and skin work](/posts/2026-12-16-eyeballs-sheen-and-skin-colour/), Mara's face still fell short of my own definition of done, which asks that every row of the likeness report passes at every angle. Her eyes were 3 to 4 per cent too narrow, the lids ran off the curve of the reference photograph, and several rows failed.

Closing these items taught me more about measuring than about faces. In five of them the fault was in the check, the fitting step or the light, and not in the face. The face had changed less than my scores suggested.

> **In short**
>
> - **Goal:** widen the eyes to the photographs and bring the likeness report as close to passing as one face can.
> - **Approach:** compare the old and new face with the same new ruler, and write a self-test that fails on each faulty reading.
> - **What worked:** correcting the five measuring faults; a repair that cleared every fold the eye change had made.
> - **What did not:** several fits that chased numbers a faulty check had produced.
> - **Result:** front flash 28 of 30 rows, soft light 12 of 20, 26 degrees 12 of 20. I accepted the face with the misses listed at the end.

![Rows inside their bands for five views of the accepted face](/images/2026-12-16-eye-corners-and-the-finished-face/likeness-rows.svg "Rows inside their bands for the accepted face, with the earlier face as a dashed line where it was scored under the same view.")

## Opening the eyes to the traced lines

Measured on the visible eyeball, her eyes were 0.433 and 0.422 of the distance between the pupils wide, against 0.448 and 0.438 in the photograph. The outer half of the right lower lid hung up to 0.9 mm under the line traced on the photograph, and the left upper lid's outer end sat as high over it. The result was a blunt outer corner.

How I measure the opening is the first wrong ruler. The likeness report uses a face detector, MediaPipe, which places landmarks at the eye's corners. I added a second reading from a render with the eyeballs coloured pure green, so the opening is the green that shows, measured at its true edges. The detector reads a render's eye 0.018 narrower than those edges, so a row comparing the detector's width in photograph and render would fail for a correct eye. That row now allows for the offset, and two new rows read the true edges.

The fix makes two changes. Each eye grows by about 4 per cent about its own joint, the point it turns on. The growth is a warp of space that fades out over 18 to 38 mm of the surrounding skin, so the eyeball, the pink corner, the lids and the lashes keep their contacts and every expression goes through the same move. The lids then slide over the eyeball to the lines traced on the front photograph, as a turn about the same joint, so a lid neither sinks into the eyeball nor lifts off it.

Widening the eyes changed the score, and I had to be sure the face changed and not the ruler. So I made the report fairer in four places: eye width is read on the true edges, the detector row allows for its offset, the brow row reads the brow's core and not a disc on its edge, and on a turned head only the near half of the face is read, the same half in photograph and render. I also refitted the soft test light on 28 patches of plain skin, and its error went from 2.35 to 1.1 L. Then I scored the old and new face with the same new report:

| View | Before | After |
|---|---|---|
| Front, flash | 23 of 30 | 28 of 30 |
| Front, soft light | 12 of 20 | 11 of 20 |
| 26 degrees, soft light | 8 of 20 | 8 of 20 |

## Wide eyes hold their corners

In the wide-eye expression, seen from 33 degrees, a dark gap showed at both corners of a fully open eye. The base mesh lifted the lids at the corners as well, 2.7 mm at the inner one and 1.7 mm at the outer. Real lids are tied down at both ends and only the middle opens. I weighted the move by distance from each corner: none of it within 1 mm of a corner and all of it from 11 mm on, since an opening is about 27 mm wide and its middle third keeps the whole move.

## A counter that treated moving edges as flashes

Temporal anti-aliasing keeps a history of earlier frames. A thin bright feature such as a lash or a glint can fall on and off a pixel from one frame to the next and show as a flash. My shimmer check moves the camera past the character, counts flashes before and after anti-aliasing and compares them. A low ratio means anti-aliasing removed most of them.

The walking case read 0.33 against a limit of 0.3 and failed. Counted by place, 61 per cent of the flashes were on the brass wall lamp, which kept 0.57 of its raw flashes, while her head kept 0.11. The counter treated any crisp edge that moved by a pixel as a flash, so the lamp's arm, a bright edge crossing the screen as I walk, failed the walk on its own.

![Two brightness traces: a moving edge steps once, a flash rises and falls](/images/2026-12-16-eye-corners-and-the-finished-face/flash-count.svg "A moving edge steps from dark to bright and stays. A flash is bright for a frame or two and returns to the earlier level.")

A flash has to come and go again, while a moving edge steps up and stays. The new count requires the brightness to return to its earlier level, and two self-tests guard it: a line that moves reads 0 flashes, and single-frame sparks read 360. The walk now reads 0.20, the old count 0.33, and the swaying cases keep 0.000 to 0.001 of their raw flashes. With a counter that no longer over-counts, I tightened the limit from 0.3 to 0.25.

## A turned photograph under the wrong light

At 26 degrees the far half of her face read 12 to 15 L too dark whatever I did to the skin. The photograph was lit differently from the front one, and I had compared it under the front photograph's light. I made a light of its own for it, fitted on 21 patches of plain skin, and the error went from 8.0 to 2.3 L. The skin colour step now also learns from the near side of that photograph, and the near cheek, 3.4 short of red under the wrong light, is inside its band.

## Lid paint that landed behind the lid

I had written that the lids could not be fitted, because their reading jumped by 4 L with where the detector's landmark fell. That diagnosis was wrong. The jump belonged to my fitting step, which read one detection, while the report reads eight and is steady to 1 to 2 L.

A second fault lay under it. To find the skin under a patch, the step averaged all skin within 20 mm behind the front surface. The lid has folded skin 18 to 27 mm behind it, so the average fell between two layers and matched neither. On her right side no skin lay within 2 mm of that average. Five passes asked for about 9 L, and the picture moved by 0.5, because the paint landed on skin that the lid hides.

![A depth axis with the lid at the front, folded skin 18 to 27 mm behind, and two windows](/images/2026-12-16-eye-corners-and-the-finished-face/lid-paint-window.svg "The old window averaged the first 20 mm behind the front and reached the folded skin. The new window reads the first 5 mm.")

Only the first 5 mm count now, with a test for it. The step also reads the way the report does: eight detections, the cheek taken out, and the report's own patches for the lid, under the brow and under the eye. Lid lightness against the cheek went from −18.0 and −17.1 to −19.2 and −19.5 (photographs −19.0 flash and −23.2 soft). Under the eyes, from −9.5 and −9.6 to −10.4 and −10.3 (photographs −10.4 and −12.9). Soft light went from 10 to 12 of 20 rows.

One limit cannot be fitted away. The soft photograph wants the lids 4 L darker than the flash one does, while the render differs by only 0.3, so some rows must miss in one light or the other.

## Folds the eye change had left behind

The last wrong reading was not a measurement but a check I had not run: the gate, the set of checks on the finished character's shape and colour. It failed with 9 folded triangles and 2 crossings at the outer eye corners, present in every face since I widened the eyes.

A warp that moves vertices by different amounts can turn a triangle over, which is a fold, or push one through another, which is a crossing. A move that is even round a triangle keeps it clean. At the outer corner the lid slide changed too fast over 1 to 2 mm. The repair welds the mesh so seams stay one move, finds the triangles that the move folds or drives through another and that the old surface did not, and evens out the move round them by repeatedly averaging each vertex's move with its neighbours. It widens the ring for a stubborn one, stops when the mesh is as clean as before, and raises an error if it does not clear. On the installed face no point moved more than 0.35 mm.

Folds fell from 9 to 0 and crossings from 2 to 0. The openings still lie on the photograph's lines at 0.005 eye widths rms, and the report on the repaired face reads 28 of 30 under flash, 12 of 20 soft and 12 of 20 at 26 degrees. Two angles never scored before read 11 of 20 at −26 degrees and 8 of 20 at 50 degrees. At 90 degrees the detector finds no face in the render, so there is no score.

The gate still fails three colour steps, on the forehead and in front of both ears. The steepest places on the forehead are where the hairline step paints dark hair roots on purpose. In front of the ears both sides stand at 0.30 DE per mm, while the painted map has 0.05 to 0.12 and the rule allows 1.25 times that. The rule asks skin matched to photographs to be as flat as paint. A rule that always passes would change what the gate accepts, so I left it as it was.

## The face I accepted

I looked at the face and accepted it, with these misses stated plainly. It does not meet my original definition of done.

- **Likeness:** 28 of 30 rows in flash, 12 of 20 in soft light, 8 to 12 of 20 at the other angles, and no score at the full side view.
- **The gate:** it still fails three colour steps.
- **Opposite wishes:** the flash and soft photographs ask for opposite changes of the lids, the sheen and the skin under the brow, so no one set of maps passes both.
- **Eye shape:** three of the four detector eye rows cannot pass in every view with one eye shape.

The shimmer check (walk 0.20 against a limit of 0.25) and the close-up cost (2.17 ms against 2.4) pass on the repaired face. Still open are the olive tint of the shut lids, which no photograph shows, the painted hair edge at the nape, and her cost across a room, which [the next post](/posts/2026-12-16-character-cost-at-three-metres/) addresses.

Five things I relied on were wrong in different ways: a detector that reads an eye too narrow, a counter that treated moving edges as flashes, a light that did not belong to its photograph, a depth window that straddled two layers, and a gate I had not run. Each time a number told me what to change, and the number was at fault. What I do now is score the old and new thing with the same new ruler, write a self-test that fails on the faulty reading, and state the correction where I had written the wrong claim.
