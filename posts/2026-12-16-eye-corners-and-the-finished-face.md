---
title: Eye corners, checks that measured the wrong thing, and accepting the face
date: 2026-12-16
order: 2
summary: Widening Mara's eyes, then finding that a flash counter, a light, a depth window and a gate had each measured the wrong thing, and why I accepted the face with its misses.
tags: tools, animation, retrospective
cover: /images/2026-12-16-eye-corners-and-the-finished-face/likeness-rows.svg
---

The [first post of the day](/posts/2026-12-16-eyeballs-sheen-and-skin-colour/) ended with the finishing plan's last steps in place and Mara's face still short of the plan's "Done means", which asks that every row of the likeness report passes at every angle. Her eyes were still 3 to 4 per cent too narrow, the lids ran off the curve of the reference photograph, and several rows of the report failed. This post closes those items. Most of the day's real progress came from finding that something I used to measure was measuring the wrong thing.

I went through the open items in turn, and in five of them the fault was in the check, the fitting step or the light, and not in the face. All of it is on the branch `characters/z7-sockets`. At the end of the day I looked at the face and accepted it, and the branch was merged to master that day. Nothing is pushed.

## Opening the eyes to the traced lines

Measured on the eyeball that shows, her eyes were 0.433 and 0.422 of the distance between the pupils wide. The photograph's are 0.448 and 0.438, so her eyes were 3 to 4 per cent narrow. The lids were off too: the outer half of the right lower lid hung up to 0.9 mm under the line traced on the photograph, and the left upper lid's outer end sat as high over it. The result was a blunt outer corner.

How I measure the opening matters, because it is the first of the wrong measures. The likeness report uses a face detector, MediaPipe, which places landmarks at the eye's corners. So I added a second reading: a render with the eyeballs coloured pure green, so that the opening is the green that shows, measured at its true edges. The detector reads a render's eye 0.018 narrower than those true edges. A row that compares the detector's width in photograph and render would therefore fail for a correct eye. That row now allows for the offset, and two new rows read the true edges.

The tool `photo.eye_size` makes two changes.

1. **Size.** Each eye grows by about 4 per cent about its own joint, the point it turns on. The growth is a warp of space and fades out over 18 to 38 mm of the surrounding skin. Because it is a warp of space, the eyeball, the caruncle (the pink corner), the lids and the lashes keep their contacts, and every expression goes through the same move.
2. **Lid lines.** The lids then slide over the eyeball to the lines traced on the front photograph. The slide is a turn about the eyeball's joint, so a lid neither sinks into the eyeball nor lifts off it. It fades out over 0.28 eye widths of skin, and the inner corner, where the caruncle lies, is left alone.

Lashes move stiffly with their roots.

### A fairer report

Widening the eyes changed the score, and I had to be sure it was the face that changed and not the ruler. I changed the report in four places.

- Eye width is also read on the true edges (two new rows).
- The detector's eye row allows for its 0.018 offset.
- The brow row reads the brow's core and not a disc on its edge.
- On a turned head, only the near half of the face is read, on the same half in photograph and render.

I also refitted the soft test light on 28 patches of plain skin, and its error went from 2.35 to 1.1 L.

Then I scored the old face and the new face with the same, new report, which is the only fair comparison.

| View | Before | After |
|---|---|---|
| Front, flash | 23 of 30 | 28 of 30 |
| Front, soft light | 12 of 20 | 11 of 20 |
| 26 degrees, soft light | 8 of 20 | 8 of 20 |

The first post gave 21 of 28 under flash. That cannot be compared with 28 of 30, because two of those rows came from the report's own changes. I corrected a second figure at the same time. I had written down a result for 33 degrees, but the turned photograph is at 26 degrees, so that comparison was made at the wrong angle.

A review of the code found four hazards, all fixed: the surface directions now turn with the moved lids, a turned head is read on the same half in both pictures, the import rule is narrower, and a rerun into a used folder is refused.

My tests had a measurement fault of their own. The suite `AssetToolTests`, which `ctest` runs, had been failing, because 21 of its test files needed numpy or OpenCV and the plain Python that `ctest` uses has neither. They are now skipped there and run in a separate vision environment. The failure had hidden three broken package rules: a file over 400 lines, imports in the wrong direction, and a character named in shared code. As the first post notes, I had started the test programs directly, so that set had not run.

## Wide eyes hold their corners

The wide-eye expression had a fault the old face had too. Seen from 33 degrees, a dark gap showed at both corners of a fully open eye. The base mesh lifted the lids at the corners as well, 2.7 mm at the inner one and 1.7 mm at the outer. Real lids are tied down at both ends and only the middle opens.

`photo.eye_wide` fixes this by weighting the move by distance from each corner: none of it within 1 mm of a corner, all of it from 11 mm on, since an opening is about 27 mm wide and its middle third keeps the whole move. The skin and lashes round a corner hold. 
## Two checks that measured the wrong thing

Three items were still open from the earlier steps: the walking shimmer check, a pale near cheek at 26 degrees, and the dark gap that I had just fixed. The first two were measurement faults.

### The shimmer check counted moving edges as flashes

> **Background: what the shimmer check is for.** Temporal anti-aliasing keeps a history of earlier frames. A thin bright feature, such as a lash, a glint or a strand, can fall on and off a pixel from one frame to the next and show as a flash. The check moves the camera past the character, counts the flashes before and after anti-aliasing, and compares them. A low ratio means anti-aliasing removed most of them.

The walking case read 0.33 against a limit of 0.3 and failed. I counted the flashes by place and found that 61 per cent were on the brass wall lamp, which kept 0.57 of its raw flashes. Her head kept 0.11. The cause was in the counter: it counted any crisp edge that moved a pixel as a flash. The lamp's brass arm, which is a bright edge moving across the screen as I walk, therefore failed the walk alone.

![A diagram of two brightness traces: an edge that moves steps once, a flash rises and falls](/images/2026-12-16-eye-corners-and-the-finished-face/flash-count.svg "A moving edge steps from dark to bright and stays. A flash is bright for a frame or two and returns to the earlier level.")

A flash has to come and go again. A moving edge steps up and stays. The new count requires the brightness to return to the earlier level. I kept the old count in the table as "steps". Two self-tests guard the new one: a line that moves reads 0 flashes, and single-frame sparks read 360. The walk now reads 0.20 on flashes, 0.33 on the old count, and the swaying cases keep 0.000 to 0.001 of their raw flashes. With a counter that no longer over-counts, I lowered the limit from 0.3 to 0.25.

### The 26 degree photograph was compared under the wrong light

The face scored poorly at 26 degrees, and the far half of her face read 12 to 15 L too dark whatever I did to the skin. The reason was in the setup. The photograph was lit differently from the front one, and I had compared it under the front photograph's light. I made a light of its own for it, `phototurned`, fitted on 21 patches of plain skin. The error went from 8.0 to 2.3 L. The skin colour step also learns from the near side of that photograph now, and the near cheek, which had been 3.4 short of red in the same light, is inside its band.

Scored in the same report, front flash went from 23 of 30 on the finishing plan's face to 28 after the eye openings and 28 now, front soft light from 12 to 11 to 10 of 20, and 26 degrees in its own light from 7 to 9 to 9 of 20.

## The lids' paint was landing behind the lid

My notes on the wide eyes said that the lids could not be fitted, because their reading jumped by 4 L with where the detector's landmark fell. That diagnosis was wrong. The jump belonged to my fitting step, which read one detection. The likeness report reads eight and is steady to 1 to 2 L.

There was a second fault under it. To find the skin under a patch, the step averaged all skin within 20 mm behind the front surface. The lid has folded skin 18 to 27 mm behind it, so the lid's place fell between the two layers. On her right side no skin at all lay within 2 mm of it. I had asked five passes for some 9 L and the picture moved by 0.5, because the paint landed on skin that the lid hides.

> **Background: a depth window.** The tool reads the render's skin through a picture, so for every patch it must decide which texels of the mesh the patch shows. It takes all texels within a depth of the nearest one. A window deeper than a thin feature averages the layer behind it into the feature, and where a fold lies behind a lid that average is neither layer.

![A depth axis showing the lid at the front, folded skin 18 to 27 mm behind, and two windows](/images/2026-12-16-eye-corners-and-the-finished-face/lid-paint-window.svg "The old window averaged the first 20 mm behind the front and reached the edge of the folded skin. The new window reads the first 5 mm.")

Now only the first 5 mm count, with a test for it. The step also reads as the report does: eight detections, the cheek taken out, and the report's own patches for the lid, under the brow and under the eye.

| Row | Photograph, flash / soft | Before | Now |
|---|---|---|---|
| Lids, lightness against the cheek | -19.0 / -23.2 | -18.0 / -17.1 | -19.2 / -19.5 |
| Under the eyes | -10.4 / -12.9 | -9.5 / -9.6 | -10.4 / -10.3 |

Soft light went from 10 to 12 of 20, flash stayed at 28 of 30, and at 26 degrees the lids' lightness passes. There is a limit that fitting cannot move. The soft photograph wants the lids 4 L darker than the flash one does, while the render differs by 0.3. The bands take up 4.0, so the lids' b* (4.4 apart) and the row under the brow (4.3 apart) must miss in one light or the other.

## Lips and under-eyes between three photographs

Until then every step had fitted the front photographs. The turned photograph then asked for less red on the lips and more blue under the eyes, and the front ones left room for both. I checked each row of the report for whether one colour could pass in all three views at once.

`photo.balance` is the result, and it runs last. For each row it reads all three views the way the report does. Where one shift puts the row inside its band in every view with room to spare (1.0 in the row's own units, since the report's reading wanders by about half of that), the skin takes the shift in the middle of that window. Where the photographs disagree, nothing moves.

It moved two rows: the lips 3 a* less red in all views and the under-eyes 2.8 b* cooler. Both pass in all three views. The 26 degree view went from 9 to 13 of 20, of which two are these rows. The others are readings at a band's edge that wandered in. Flash stayed at 28 of 30 and soft light at 12 of 20.

## Folded skin at the eye corners

The gate is the last of the measurement errors, and a different kind: I had not run it. "Done means" in the plan asks that the character's gate passes. The gate is the set of checks on the finished character's shape and colour.

It failed: 9 folded triangles and 2 crossings at the outer eye corners, present in every face committed since I widened the eyes.

> **Background: folded triangles.** A warp that moves vertices by different amounts can turn a triangle over (a fold) or push one through another (a crossing). A move that is even round a triangle keeps it clean, because neighbouring points stay in order.

`photo.eye_size` slides the lids over the eyeball, and at the outer corner the slide changed too fast over 1 to 2 mm. The function `unfolded` repairs it. It welds the mesh so that seams stay one move, finds the triangles that the move folds or drives through another and that the old surface did not, and evens out the move round them by repeatedly averaging each vertex's move with its neighbours. It widens the ring for a stubborn one. It stops when the mesh is as clean as it was before, and raises an error when it does not clear. I put the same repair on the installed face, where no point moved more than 0.35 mm.

| Gate | Before | After |
|---|---|---|
| Folds | 9 | 0 |
| Crossings | 2 | 0 |

The expressions come back to the old face's fold counts or near them (wide left eye 8, it was 5; right 1, it was 6; squint right 11, it was 9). The openings still lie on the photograph's lines at 0.005 eye widths rms. The report on the repaired face reads 28 of 30 under flash, 12 of 20 soft and 12 of 20 at 26 degrees. Angles never scored before: -26 degrees reads 11 of 20 and 50 degrees 8 of 20, whose light was never fitted. At 90 degrees the detector finds no face in the render, so there is no score.

The gate still fails on three colour steps: on the forehead and in front of both ears. Two of them already failed on the map of 14 December. I measured where the steps lie. The steepest places are where the hairline step paints dark hair roots on purpose, at the edge of the tested skin. In front of the left ear it is the skin colour step's own slope, 0.3 DE per mm.

Leaving out skin near the hair's roots would not make the gate pass. Twelve millimetres and more from any root the forehead falls from 1.44 to 0.18 DE per mm, but in front of the ears both sides stand at 0.30, while the painted map has 0.05 to 0.12 there and the rule allows 1.25 times that. The cheeks pass at 0.44, because the painted cheeks have as much. The rule asks skin matched to photographs to be as flat as paint. A least step that always passes would fix it, but it would change what the gate accepts, so I left the rule and the code as they were.

The shimmer check (walk 0.20, limit 0.25) and the close-up cost (2.17 ms, limit 2.4) pass on the repaired face.

## The face I accepted

![Bars of the rows inside their bands for five views of the accepted face](/images/2026-12-16-eye-corners-and-the-finished-face/likeness-rows.svg "Rows inside their bands for the accepted face, with the finishing plan's own face as a dashed line where it was scored under the same view.")

The plan ends with my looking at her face, and I looked at it. My verdict was that it looks good. I accepted it with the misses listed below, and I state plainly that it does not meet the plan's "Done means". I merged the finishing work to master: sockets, eyeballs, eye openings, sheen, skin and lip tone, brows, lashes and the hairline. I ran the full Python suite, a Debug build and all engine tests again on the merged face.

These are the misses I accepted:

- **Likeness:** 28 of 30 rows in flash, 12 of 20 in soft light, 8 to 12 of 20 at the other angles, and no score for the full side view.
- **The gate:** it still fails three colour steps, and I left its rule as it was.
- **Opposite wishes:** the flash and soft photographs ask for opposite changes of the lids, the sheen and the skin under the brow, so no one set of maps passes both.
- **Eye shape:** three of the four detector eye rows cannot pass in every view with one eye shape.

My follow-ups are the olive tint of the shut lids, which no photograph shows and so needs my own eye and no fit, the gate's colour rule, the painted hair edge at the nape (it belongs with the hair work I have set aside for later), and her GPU cost at 3 m (0.97 ms against the 0.6 ms first planned).

## What the day taught me about measuring

Five things I relied on were wrong in different ways: a detector that reads an eye too narrow, a counter that treated moving edges as flashes, a light that did not belong to the photograph it was compared with, a depth window that straddled two layers, and a gate I had not run. Each time a number told me what to change, and the number was at fault. The face itself had changed less than my scores suggested.

I do the same each time: compare the old and the new thing with the same new ruler, write a self-test that fails on the faulty reading (the moving line that must count 0 flashes), and state the correction where I wrote the wrong claim.
