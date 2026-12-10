---
title: Removing hair speckle, giving each tress its own wave, and fixing the body field under the hair
date: 2026-12-08
order: 7
summary: I traced a dotted speckle on Mara's hair to a screen-space contact shadow, gave tresses their own waves and curls, and fixed a body distance field that pushed hair into the skin.
tags: assets, materials, animation
cover: /images/2026-12-08-waves-curls-and-the-body-field/waves-now.jpg
---

Mara's hair was drawn as curves by the end of the previous session (see [the post on strands as curves](/posts/2026-12-08-strands-as-curves/)), and I kept having the pictures reviewed. The reviews found a short list of faults, and I took them one at a time. The three that mattered were a dotted speckle on the hair seen from behind, waves that ran in one step over the whole head, and hair that was still in the body in some poses. I also wanted hair with different volumes and definitions: wavy hair, curly hair and hair with some lift at the roots, not one flat sheet.

Earlier posts on this character are the [character tool post](/posts/2026-12-02-character-tool/), the [hair engine post](/posts/2026-12-07-hair-engine/) and the [post on letting hair fall](/posts/2026-12-08-hair-that-falls/), which explains the body distance field used in the last section. The work is on the branch `characters/photoreal`, which is not merged and not pushed.

![Mara from the front with waved hair](/images/2026-12-08-waves-curls-and-the-body-field/waves-now.jpg "The front view after the tresses wave apart (one panel of the before and after pair, cropped).")

## The speckle on hair seen from behind

### The problem

Seen from behind, under the camera's lamp, the hair had a dotted speckle and dark blotches on every lit tress. From the front it was not visible. I needed a measure before I changed anything, so I defined one: for every lit hair pixel, how far it is from the mean of the pixels above and below it along the strands, as a share of its own light. Strands run vertically in that view, so a smooth strand should match its vertical neighbours, and a dot should not. The measure read 0.081 at the back and 0.088 at the nape. From the front it read 0.018.

### Finding the cause by removing one thing at a time

I switched off, one at a time, each part of the shading that could print a dot, and read the measure after each change.

| Tried | Back | Nape | Kept |
|---|---|---|---|
| As it was | 0.081 | 0.088 | |
| The strands' coverage dither replaced by a fixed cut (a test only) | 0.060 | 0.056 | no |
| The hair's shadow map off (a test only) | 0.081 | 0.089 | no |
| The skin's own contact shadow off (a test only) | 0.081 | 0.088 | no |
| The scene's half-resolution contact shadow off for hair | 0.064 | 0.062 | yes |
| A golden-ratio sequence in time for the dither | 0.071 | 0.065 | no, worse |
| With the new waves and the final build | 0.055 | 0.051 | |

> **Background: screen-space contact shadows.** A shadow map is too coarse for shadows from details a few millimetres across, so a contact shadow adds them from the depth buffer. For each pixel a short ray is marched from its surface position toward the light. At each step the ray's depth is compared with the depth buffer, and if the buffer holds something nearer the camera, the pixel is darkened. The ray starts offset along the surface normal so that it does not hit its own surface, and that normal is often rebuilt from the depth buffer by differencing neighbouring pixels. This is accurate on a smooth surface that covers many pixels. The pass is often run at half resolution to save cost.

The contact shadow was the cause. In my renderer it is marched at half resolution, from a normal rebuilt out of the depth buffer. A strand is about a pixel wide, so its neighbours in the depth buffer belong to other strands or to the wall behind. The rebuilt normal on a strand is noise. The ray's start is noise, and so is the light it finds. The result printed dots on each lit tress and dark blotches between them.

I made hair take no screen-space contact shadow, on every kind of light. A code review found that the area lights still applied it, and I fixed that. Under the flash, the hair's tone moved by 0.1 stop or less in three of four patches; her left side reads 0.5 stop brighter.

![The back of the head before and after, and the same crop enlarged](/images/2026-12-08-waves-curls-and-the-body-field/speckle-before-after.jpg "Left before, right after. The dotted speckle and dark blotches on the strands are gone. The lower row is an enlarged crop of the upper.")

### A change to the lit pass

A strand's ribbon is three times its strand, so many layers of cut-away ribbon lie in front of a pixel's hair, and with a less-or-equal depth test each ran the whole hair shader before it was discarded. The hair's lit pass now tests depth for equality against the prepass, as the plants' lit pass does. The picture is the same, within run-to-run noise (0.07 to 0.12 out of 255). I did not confirm the saving, because another program was using the GPU. Among the least disturbed frames the hair's share of the opaque pass read 0.45 ms against 0.84 ms before.

## Each tress its own wave

### The problem

`hair.wave` had one wave length and one smoothly varying phase over the whole head. Hair that waves in step from ear to ear reads as hair that was crimped in one piece. Real hair hangs in tresses, and each tress waves on its own.

### How it works

A wave is a sideways swing added to a lock's path. In `hair_settle.wave`, past a start fraction of its length (the wave eases in over a quarter of the lock, with a smoothstep), the lock swings `amplitude` metres to each side, once every `length` metres along it:

```
offset(along) = amplitude * ramp * sin(phase + 2 * pi * along / length)
```

The offset is taken across the lock and along the surface it lies on. A lock that waves also lifts a little off the body at every second crest, and never toward it. A `tighten` value shortens the wave length toward the tip, because hair is lighter at its ends and curls tighter there.

### Tresses

The locks are now gathered into tresses about 3 cm across at the scalp. `hair_settle.tresses` places one centre in each cell of a 3 cm grid, moves it up to 0.35 of a cell from the middle, and gives each root the tress of its nearest centre. The moving makes the tresses neither square nor of one size.

`hair_settle.waved_apart` then gives each tress its own wave, scaled by a new spec value, `hair.wave.variety`, between 0 and 1 with a default of 0.5. At variety 1 a tress can be half a wave out of step with its neighbour, a third longer or shorter in its wave, and nearly half again as wide or as narrow, with its own lift at the crests and its own tightening toward the tip. Locks of one tress share these, with a small phase of the lock's own, so the locks of a tress wave together. At variety 0 the whole head waves as one, as it did before. The Character panel in the editor has a Wave variety row.

![The front and the back before and after the tresses wave apart](/images/2026-12-08-waves-curls-and-the-body-field/waves-before-after.jpg "Left before, right after. The waves no longer run level across the head and the single hairs can be made out at the nape.")

I tried waved styles from the spec alone with `Scripts/Try-HairStyle.ps1`, on scratch copies of the spec.

![Waved hair from the spec alone: every tress in step, variety 0.6 and curls with variety 1](/images/2026-12-08-waves-curls-and-the-body-field/wavy-styles.jpg "Three waved styles grown from the spec alone, from behind above and three-quarter below. Left to right: every tress in step, variety 0.6, and curls with variety 1.")

Waved hair needs more points a strand, so the budget pays for about 19,000 strands instead of 30,000, each drawn wider.

## Curls that spiral

### The problem

A wave that swings only from side to side is a zigzag when it is seen from anywhere but straight on. The review of the waved pictures said the curls were flat zigzags, the waves started low and were small, and there was little volume at the roots beside the part.

### How I implemented it

`hair.wave.curl`, from 0 to 1 with a default of 0, makes the lock leave the body as well as swing across it. The off-body offset is one minus the cosine of the same phase:

```
side(along) = amplitude * sin(turn)
off(along)  = amplitude * k * 0.5 * (1 - cos(turn))
```

`k` is 2 at curl 1. In a section across the lock, the path is then a circle of radius `amplitude` that touches the lock's own path from the outside. That is a ringlet, and it never moves toward the body. Between 0 and 1 the section is an ellipse, which is a wave with depth. At curl 0 the section is nearly flat, which is the old zigzag.

![The path of a lock in section, at three curl values](/images/2026-12-08-waves-curls-and-the-body-field/curl-section.svg "Section across a lock, looking along it, at curl 0, 0.35 and 1. The ellipse's width is the wave's amplitude and its height grows with curl.")

Two trials from the spec alone:

| Trial | `wave` | Strands | Segments in the body | Reads as |
|---|---|---|---|---|
| Ringlets | amplitude 11 mm, length 5 cm, variety 1, curl 1 | 16,190 | 0 | Spiral coils, tighter near the face |
| Soft waves | amplitude 20 mm, length 20 cm, start 0.05, variety 0.5, curl 0.35 | 25,580 | 1, then 0 (below) | Large soft waves from near the roots |

Ringlets take about twice the points of a strand, so the budget pays for 16,000 strands, each drawn 0.63 mm wide. Both read past the `hair_check` limits for crossing and lone hair, which were set from straight hair.

![A side-to-side wave and a spiral](/images/2026-12-08-waves-curls-and-the-body-field/curls-flat-and-spiral.jpg "Left: a side-to-side wave with an amplitude of 22 mm and a length of 6 cm. Right: a spiral with an amplitude of 11 mm, a length of 5 cm and curl 1.")

### Root lift

Hair that lies on the scalp from its first millimetre reads as wet or as a cap, and dry hair leaves the scalp at an angle and bends over. The spec value `hair.lift` (metres, 0 to 0.02, default 0) does this in `hair_settle.lifted`. After the fall, each lock stands off what it grows from. It rises over its first 12 mm and is given back over 12 cm, with most of the lift on the top of the head and none where the scalp faces sideways or down.

I measured it on Mara's own hair with 8 mm, on strands rooted on the top of the head.

| Along the strand | Off the scalp without | With |
|---|---|---|
| 0.5 to 2 cm | 2.2 mm | 5.6 mm |
| 2 to 5 cm | 3.4 mm | 8.5 mm |

I did not change Mara's spec, so her lift stays 0. With 8 mm her `loneBand` read 1.35 percent against a limit of 1.2 percent.

![Large soft waves from the spec alone, and the same with 10 mm of root lift](/images/2026-12-08-waves-curls-and-the-body-field/soft-waves.jpg "Top row: large soft waves from the spec alone. Bottom row: the same with 10 mm of root lift. The last picture in each row is from above.")

## A segment in the body that the builder did not see

The soft-waved trial reported one strand segment in the body. I do not allow hair in the body in any pose. The trial script now keeps the tried strand file, which let me find it: the first segment of one strand on the crown, 14 mm long, leaving the scalp at about 9 degrees and 0.1 mm off the skin. The builder tested against its own triangles and passed it. `hair_check` tests against the exported triangles, and the glTF exporter splits each quad its own way. A drawn root is now tested from 0.5 mm along it (`ROOT_NEAR`) where the check asks from 2 mm. The same trial then read 0, for 51 more points. On Mara's own hair the stricter test changed four strands of 29,571.

## Hair put into the skin by the wrong body field

### The problem

I still saw hair in the body in some poses. The Python pose check said 3 to 25 strand segments of 491,000 in the idle poses, which did not match what I saw. The engine's own test, which runs the hair simulation as the game does, said 53 to 354.

### Where they were

`CharacterTests` now prints, for each idle pose, the body part each remaining segment passes. Most were through the head's skin at eye height beside the face. They were short hairs of the hairline, under 6 cm, which ride on the head and are not simulated. The vertex shader's keep-out had moved them 2 to 3 mm, though they should not move at all.

### The cause

The body under the hair in the engine is two distance fields, one for the head and one for the trunk, each carried by its own joint. A field is a grid of distances to the nearest surface, described in [the earlier post](/posts/2026-12-08-hair-that-falls/). Both fields are cut from one grid. Inside a field's box, the cells nearest the other joint's surface kept their distance from that surface.

The trunk's field therefore held a copy of the face as it stood in the bind pose. The trunk's field moves with the trunk. When the head leaned forward against the trunk, hair on the head arrived at that stale copy. Against the copy, the hair read as nearer the body than it was in the groom, and was put out of it, along a slope that pointed into the real skin. The same copy pushed the long strands beside the cheek across it.

### The fix

In `BuildFields` each field now keeps only its own surface. Cells nearest another joint's surface take their distance from this field's own surface. This is a second distance per group, spread by the same fill. The importer version went to 14 so that meshes are read again.

| Hair at rest in | Segments in the body before | Now | Of |
|---|---|---|---|
| Idle | 53 | 4 | 491,318 |
| IdleGuarded | 354 | 43 | |
| IdleShift | 99 | 23 | |
| IdleTilt | 312 | 222 | |

![The temple view before and after](/images/2026-12-08-waves-curls-and-the-body-field/temple-before-after.jpg "Left before, right after. The spray of strands across the edge of the cheek is gone and the ear is clean.")

![The edge of the cheek enlarged](/images/2026-12-08-waves-curls-and-the-body-field/cheek-edge-before-after.jpg "The same edge enlarged. Before, strands lie across the skin. After, they stop at its surface.")

I also tightened the engine test's limit from one segment in 700 to one in 2,000.

### What is left

In IdleTilt, 215 of the 222 remaining segments are at her left ear: segments 2 to 3 cm long whose two ends are clear of the ear while the line between them is not. The keep-out moves vertices, so it cannot mend a line between two of them. A drawn point every 12 mm on hair within 2 cm of the head took the pose from 222 to 141 and cost 11 percent of the strands, and 137 still stayed at the ear. The ear is thinner than the field's 1 cm cells, so what is left to try is a finer field for the head or the ear closed into a bump.

`hair_pose_check.py` carries the hair rigidly and by contact, without the simulation or the keep-out, so it under-reports what the game shows. For whether hair is in the body in the game, the engine test is the measure.

## Two faults in the tools

- **Pictures did not repeat.** A requested picture is taken on frame 90, but the world was stepped by the clock. When another program used the GPU, the same `photo_capture` call gave a different pose and exposure each time. A `--photo-capture` run now steps 8 ms a frame whatever the clock says. I measured 8 ms: it reproduces the idle machine's pictures (Mara's face within 0.3 of 255, where 7.5 and 8.5 ms are 3 off). Three runs under load now differ by 0.02 to 0.1 of 255.
- **The cost script's median was thrown by a shared GPU.** Two runs read 2.77 and 2.74 ms for the close-up against 2.5 allowed, but their least disturbed frames read 2.39, as the day before. `Measure-CharacterCost.ps1` now also prints `quietMs` and `busy`, and warns when the GPU was shared.

## Results

Mara's hair after the full build, before (the last commit) and now:

| Measure | Before | Now | Limit |
|---|---|---|---|
| Speckle along the strands, back / nape | 0.081 / 0.088 | 0.055 / 0.051 | |
| Strands drawn / triangles | 29,825 / 982,200 | 29,571 / 982,758 | 1,000,000 |
| Strands running together (`flow`) | 0.9894 | 0.9879 | min 0.984 |
| Cells where strands cross | 0.13 % | 0.15 % | 0.6 % |
| Hair by itself (`lone`) / drawn as a band (`loneBand`) | 2.25 % / 1.12 % | 2.31 % / 1.19 % | 3 % / 1.2 % |
| Sharpest 1 % of turns (`kinks`) | 19.0° | 19.1° | 20° |
| Segments in the body, bind pose | 0 | 0 | 0 |

`loneBand` is close to its limit. 506 Python tests pass, four of them new, and the 132 engine tests pass. In the first run of the session `CharacterTests` failed once and I had not kept its output, so the cause is not known. It has a timed check, and another program was using the machine, which is the likely cause but is not confirmed. Both scenes' lighting was baked again after the full build.

A review of the pictures still found, most visible first: the hair lacks a broad silky sheen and reads lighter and greyer toward the ends, although the tone measures put it within a stop of the reference, so I need a better measure first; the loops on the shoulder show corners in a close-up; and waved heads look thin and damp, because they have fewer, wider strands.

## Open issues

- The cost of the hair on an idle machine. Another program was on the GPU during every measurement that day.
- `hair_check` limits for waved and tied hair.
- The remaining segments at the ear in IdleTilt.
- Step G5 of the hair plan, my own verdict on the hair as a whole.
