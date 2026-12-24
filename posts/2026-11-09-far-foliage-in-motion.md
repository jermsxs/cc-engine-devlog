---
title: Measuring walking clarity by distance, and steadier shadow frames
date: 2026-11-09
order: 2
summary: A check that scores walking sharpness by distance showed motion blur costing near ground a third of its detail, and led to a shadow-redraw fix.
topics: image, outdoors
cover: /images/2026-11-09-far-foliage-in-motion/ground-walking-blur-before-after.jpg
---

Standing still, the woods looked right to me. While walking, the far foliage flickered into a pixelated haze, and the frame rate was less steady than it should be. The whole-screen error numbers I had tuned against for days did not agree with what I saw. So I built a check that scores the picture by distance, and it explained the disagreement.

> **In short**
>
> - **Goal:** find out what makes walking look worse than standing still, in the near and far woods separately, and make frame times steadier.
> - **Approach:** compare each walking frame with a converged still of the same pose in three distance bands, then switch suspects off one at a time.
> - **What worked:** limiting motion blur to fast motion, and sizing shadow-redraw slices per caster.
> - **What did not:** every change on the resolve side for the far trees. Only supersampling moved far flicker.
> - **Result:** near detail while walking rose from 0.65 to 0.81 of a still. The worst shadow pass frame fell from 3.1 to 4.4 ms to 1.5 to 2.2 ms.

## A check that sees distance

My earlier measures summed the error over the whole screen. In the woods the near ground covers most of the screen and dominated the sum, so a problem in the far trees was a small part of it. Most of those runs also used default settings, not my own, which were Max quality, native 1440p, high sharpness and motion blur on.

The new check moves the camera forward at walking pace and captures eight frames. For each one it renders a settled still at the same pose, which is the reference because a still has had time to accumulate every jittered sample. It then compares each moving frame with its still separately in three bands: nearer than 10 m, 10 to 25 m, and beyond. A debug view colours each pixel by band.

![The distance bands](/images/2026-11-09-far-foliage-in-motion/distance-bands.jpg "The distance bands. Red is nearer than 10 m, green is 10 to 25 m, and blue is beyond. The near ground fills the lower half of the screen.")

Each band gets six numbers: detail kept (sharpness relative to the still, where below 1 means haze), brightness, error, noise (the part of the error that blurring the still cannot explain), flicker, and how much the stills themselves change from step to step, which is the change that is legitimate.

## What it found

The two poses I ran gave nearly the same picture. Written as pose 1 / pose 2:

| Band | Detail kept | Noise | Flicker |
|---|---|---|---|
| Near | 0.65 / 0.63 | 0.88 / 1.02 | 5.7 / 7.4% |
| Middle | 0.84 / 0.80 | 1.10 / 1.13 | 4.6 / 4.3% |
| Far | 0.84 / 0.75 | 1.59 / 2.17 | 8.1 / 13.4% |

The near ground lost a third of its detail while walking, and the far band flickered two to three times as much as the middle band, which matches what I saw. I then switched suspects off one at a time. Motion blur off was the biggest lever: near detail 0.65 to 0.85, far 0.84 / 0.75 to 0.88 / 0.83. The others changed little: sharpness Normal or off (far noise within 3%), meshes at High, other jitter patterns, no clip box, an unclamped history filter and camera-only reprojection (so the motion vectors are correct), and a 3 by 3 filter on the current frame. Letting the resolve trust history more for far pixels cut flicker 30% but dropped detail from 0.84 to 0.66-0.70, which is haze. Turning the resolve off entirely gave far noise of 2.10 / 2.52, so the resolve already removes about a quarter of it.

The speck clamp from [the walk flashes post](/posts/2026-11-03-walk-flashes/) gave a small gain when removed (detail up 0.04), but it stops single-frame flashes, so it stays.

## Why the far band flickers

> **Background: undersampling.** A renderer takes one sample per pixel, usually at the centre. That is correct only when the picture varies slowly across the pixel. If a leaf is half a pixel wide, whether the sample lands on the leaf or on the sky behind depends on exactly where the leaf sits relative to the sample. Move it a fraction of a pixel and the answer changes. The signal has more detail than the sample grid can record, and the visible result is flicker.
>
> Temporal anti-aliasing jitters the sample position each frame and averages frames, so with a still camera about eight frames cover the pixel properly. With a moving camera the history no longer lines up, so the resolve leans on the current frame, which is a single sample per pixel and undersampled again.

A far leaf against the sky is about one pixel wide, so as the camera moves each pixel's sample lands on leaf or sky more or less by chance. That explains the table: no resolve-side change moved the far band by more than 5% without adding haze. Only 2 by 2 supersampling, which takes more samples, did: far noise fell 32% and flicker 42%. [The next post](/posts/2026-11-10-what-flickers-measured/) measures this further.

## Motion blur only on fast motion

The near-ground loss was easier. [My motion blur](/posts/2026-11-08-motion-blur/) smears each pixel along its motion, and walking pace moves the ground and near plants 2 to 7 pixels a frame. The blur was applying to motion the temporal resolve already handles, and it removed detail the eye expects at walking speed.

The blur now depends on how far a pixel moves in a frame. It starts at 6 pixels of motion per frame and reaches full strength at 18, measured at 1440 lines. A slow walk gets none and a fast turn gets all of it. A turn of 20 degrees per second stays sharp, and one of 120 degrees per second is blurred as before.

| Walking, pose 1 / pose 2 | Before | After |
|---|---|---|
| Near detail kept | 0.65 / 0.63 | 0.81 / 0.80 |
| Far detail kept | 0.84 / 0.75 | 0.88 / 0.82 |
| Near flicker | 5.7 / 7.4% | 4.3 / 5.7% |

![The ground while walking, before and after](/images/2026-11-09-far-foliage-in-motion/ground-walking-blur-before-after.jpg "The ground while walking. Left: before, with motion blur applied at walking speed. Right: after. Leaf litter and the sun patch have sharper edges.")

## Late frames: a lopsided shadow spread

> **Background: vsync and the frame deadline.** With vsync on, a finished frame appears on the next screen refresh. My monitor refreshes at 144 Hz, once every 6.9 ms. A frame that needs about 12 ms of GPU time takes two refreshes (13.9 ms), so the game runs at 72 frames per second. A frame over 13.9 ms misses the second refresh as well and shows as a visible hitch.

The woods walk needs about 12 ms per frame, which leaves under 2 ms of room, so a frame made 2 ms heavier can show. The sun shadows come from cascades. When the sun or the camera moves enough that a cascade must be redrawn, I spread that move over up to six frames, in slices by depth along the sun's direction, so no frame pays for the whole cascade.

The slices were meant to carry equal cost. Measuring them showed the last slice of a move drawing most of the cascade: 14 million triangles and 2 ms, against 0.3 to 0.5 ms for each of the five before it. The cost estimate used each draw run's nearest depth, but casters are drawn at their own, later depth, so the undergrowth, the heaviest part, all landed in the last slice. Costs are now gathered per caster, so a slice is sized from what its casters really cost.

A second effect remained: a slice and the redraw of the swaying cascade could land in the same frame. The sway redraw happens every other frame ([why](/posts/2026-11-09-merge-and-swaying-shadow-cost/)), and the spread now rests on the frames where the swaying cascade is redrawn, so the two never add up.

Measured over 1,880 frames of the woods walk at my settings:

| | Before | After |
|---|---|---|
| Frames over 10 M shadow triangles | 21 | 0 to 1 |
| Shadow pass, worst frame | 3.1 to 4.4 ms | 1.5 to 2.2 ms |
| Slowest frame, no vsync | 14.4 to 14.9 ms | 13.5 to 13.7 ms |
| Late frames with vsync (over 17 ms) | 7 | 1 and 4 |
| Mean frame, no vsync | 11.9 ms | 11.9 ms |

The mean did not change, because the same triangles are drawn in total. The worst cases moved.

## Results

Walking keeps more detail: near detail rose from 0.65 to 0.81, and near flicker fell by about a quarter. The shadow redraw no longer puts 2 ms into one frame, and the worst frame at my settings is about 1 ms shorter.

The far band's flicker is unchanged. The resolve cannot remove it without haze, and only supersampling, at about four times the pixels, reduced it. One frame in four walks still drew 14 million triangles, on the frame where a cascade's contents changed as its new position took effect. The remaining late frames are not GPU load: they show a present wait of 12 to 14.5 ms on a GPU frame of 9.5 to 12.7 ms, which I have not explained.

Mesh detail is also cheap to set: Meshes High instead of Max saved 1.38 ms, all in the prepass, and stills compare at 0.98 to 1.00 detail kept, so Max's extra reach for full leaf detail bought nothing measurable in these poses.
