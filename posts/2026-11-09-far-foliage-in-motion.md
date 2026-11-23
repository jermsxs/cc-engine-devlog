---
title: Far foliage in motion, and steadier walking
date: 2026-11-09
order: 2
summary: I built a check that measures image clarity by distance while walking, found motion blur was costing the near ground a third of its detail, and balanced the shadow redraw that caused late frames.
tags: renderer, post-processing, performance
cover: /images/2026-11-09-far-foliage-in-motion/ground-walking-blur-before-after.jpg
---

Standing still, the woods looked right to me. While walking, the far foliage flickered and turned into a pixelated haze, and the frame rate was not as steady as it should be. My settings for this work were Max quality, native 1440p, high sharpness, motion blur on, and the day version of the woods.

I had tuned this image for several days using whole-screen error numbers and screenshots, and the numbers did not agree with what I saw while walking. This entry describes a check that measures the picture by distance, what it showed, the one change it led to in the image, and two changes to the shadow redraw that reduced late frames.

## A check that sees distance

My earlier measurements summed the error over the whole screen. In the woods the near ground covers most of the screen, so it dominated the sum, and a problem in the far trees was a small part of it. Most of those runs also used default settings, not mine.

The new script, `Scripts/Check-MotionClarity.ps1`, works like this:

1. It moves the camera forward at walking pace and captures eight frames.
2. For each captured frame it renders a settled still at the same camera pose. The still is the reference, because a still image has had time to accumulate every jittered sample.
3. It compares each moving frame with its still, separately in three distance bands: nearer than 10 m, 10 to 25 m, and beyond that including the sky.
4. It runs with the player's own `Graphics.json`, so the settings are the ones I actually use.

The bands come from a new debug view (view 19) that colours each pixel by its distance band. Red is near, green is middle and blue is far. The near band is the ground and the plants within 10 m. The middle and far bands are visible only through the gaps in the foliage.

![The distance bands: red near, green middle, blue far](/images/2026-11-09-far-foliage-in-motion/distance-bands.jpg "Debug view 19. Red is nearer than 10 m, green is 10 to 25 m, and blue is beyond that. The near ground fills the lower half of the screen.")

For each band the script prints six numbers:

- **Detail kept.** The sharpness of the moving frame divided by the sharpness of the still. Below 1 means haze.
- **Brightness.** The mean of the moving frame against the still.
- **Error.** The difference from the still.
- **Noise.** The part of the error that blurring the still cannot explain. A blurred frame has error but little noise; a flickering frame has both.
- **Flicker.** How much a pixel changes from frame to frame beyond what the still itself changes.
- **Still change.** How much the stills themselves differ from one step to the next, which is the amount of change that is legitimate.

## What it found at my settings

I ran two poses, `long_stretch` and `last_stretch`. The numbers below are written pose 1 / pose 2.

| Band | Detail kept | Noise | Flicker |
|---|---|---|---|
| Near | 0.65 / 0.63 | 0.88 / 1.02 | 5.7 / 7.4 % |
| Middle | 0.84 / 0.80 | 1.10 / 1.13 | 4.6 / 4.3 % |
| Far | 0.84 / 0.75 | 1.59 / 2.17 | 8.1 / 13.4 % |

Two things stand out. The near ground lost a third of its detail while walking. And the far band flickers two to three times as much as the middle band, which matches what I saw.

I then switched each suspect off in turn and measured the far band against this table. The result was clear for a few of them.

| Switch | Result |
|---|---|
| Motion blur off | Near detail 0.65 to 0.85, far 0.84 / 0.75 to 0.88 / 0.83. The biggest lever. |
| Sharpness Normal or off | Far noise within 3 %. |
| Leaves at full detail; meshes High | No change, or 4 % less. The leaf detail switches are not the cause. |
| No temporal resolve at all | Far noise 2.10 / 2.52, so the resolve already removes a quarter of the noise. |
| Resolve trusts history more for far pixels | Flicker 30 % lower, but detail 0.84 to 0.66-0.70. That is haze, so I dropped it. |
| Other jitter patterns (2 phases, 4 phases, reordered) | No change. |
| No speck clamp while moving | Brightness 0.98 to 0.995, detail up 0.04, noise the same. |
| No clip box, unclamped history filter, camera-only reprojection | No gain. The motion vectors are correct. |
| Cut-out dither off; blurrier far cut-out mips | 5 % less noise, but worse in other respects. |
| Current frame filtered 3 by 3 | A large blur for a small gain. |
| 2 by 2 supersampling | Far noise 32 % lower, flicker 42 % lower. |

The speck clamp is the one I keep. It is what stops the single-frame flashes I described in [the walk flashes entry](/posts/2026-11-03-walk-flashes/), so the small gain from removing it is not worth the flashes.

### Why the far band is undersampled

> **Background: undersampling.** A renderer produces one colour per pixel by taking one sample, usually at the pixel centre. That is correct only when the picture varies slowly across the pixel. A thin object is different. If a leaf is half a pixel wide, whether the sample lands on the leaf or on the sky behind it depends on exactly where the leaf is relative to the sample position. Move the leaf by a fraction of a pixel and the answer changes. The signal has more detail than the sample grid can record, which is called undersampling, and the visible result is flicker or shimmering.
>
> Temporal anti-aliasing reduces this by jittering the sample position a little every frame and averaging the frames. With the camera still, eight jittered frames together cover the pixel properly and the average is the right coverage. With the camera moving, the history is no longer aligned with the current frame, so the resolve has to rely more on the current frame or the picture smears. The current frame is a single sample per pixel, and that is the undersampled signal again.

In the woods, a far leaf against the sky is about one pixel wide. Each frame takes one sample per pixel, so as the camera moves each pixel's sample lands on leaf or sky more or less by chance. That explains the table: nothing on the resolve side, such as the clip box, the history filter or the jitter pattern, moved the far band by more than 5 % without adding haze. Only the 2 by 2 supersampling, which takes more samples, did. I come back to this in [the next entry on this subject](/posts/2026-11-10-what-flickers-measured/).

## Motion blur only on fast motion

The near-ground loss was easier to fix, and the table already named the cause. [My motion blur](/posts/2026-11-08-motion-blur/) smears each pixel along its screen-space motion. Walking at pace moves the ground and the near plants 2 to 7 pixels a frame, and the blur was applying to all of that. That is a blur on motion the temporal resolve already handles, and it removes detail the eye expects to see at walking speed.

I changed the blur to depend on how far a pixel moves in a frame. It starts at 6 pixels of motion per frame and is at full strength at 18 pixels, measured at 1440 lines. The weight rises between the two values, so a slow walk gets none and a fast turn gets all of it.

Walking measurements, pose 1 / pose 2:

| | Before | After |
|---|---|---|
| Near detail kept | 0.65 / 0.63 | 0.81 / 0.80 |
| Far detail kept | 0.84 / 0.75 | 0.88 / 0.82 |
| Near flicker | 5.7 / 7.4 % | 4.3 / 5.7 % |

I also checked turns. A turn of 20 degrees per second stays sharp, and a turn of 120 degrees per second is blurred as before.

![The ground while walking, before and after](/images/2026-11-09-far-foliage-in-motion/ground-walking-blur-before-after.jpg "The ground while walking. Left: before the change, with motion blur applied to walking speed. Right: after. The leaf litter and the sun patch have visibly sharper edges on the right.")

For the far trees I compared a settled still with a walking frame after the change, both enlarged twice.

![Far trees, standing still and walking](/images/2026-11-09-far-foliage-in-motion/far-trees-still-vs-walking.jpg "Far trees enlarged twice. Left: standing still. Right: walking, after the change. The two are close. The remaining difference is frame-to-frame change in the leaf and sky pixels, which a single frame cannot show.")

## Late frames: a cascade's spread was lopsided

I also wanted better performance while moving, and started with the late frames, because a single late frame is easier to notice than a small change in the mean.

### Why 72 frames per second

> **Background: vsync and the frame deadline.** With vsync on, a finished frame is shown on the next screen refresh. My monitor refreshes at 144 Hz, which is one refresh every 6.9 ms. A frame that is ready in time is shown on the next refresh. A frame that takes longer misses it and is shown one refresh later, which doubles the time that frame is on screen. If the GPU needs about 12 ms per frame, every frame takes two refreshes (13.9 ms), and the game runs at 72 frames per second. A frame that needs more than 13.9 ms misses the second refresh as well and shows as a visible hitch.

My woods walk needs about 12 ms of GPU time per frame, so with vsync the game runs at 72 fps on my 144 Hz monitor, with under 2 ms of room before a frame arrives a refresh late. Anything that makes one frame heavier by 2 ms can show.

### The sun shadow cascades and the spread

The sun's shadows come from a set of cascades. When the sun or the camera moves enough that a cascade's shadow map has to be redrawn from a new position, I spread that move over up to six frames, in slices by depth along the sun's direction. Each frame draws one slice of the casters, so a move never costs one frame the whole cascade.

The slices are meant to carry equal cost. I measured them and found the last slice of a move was drawing most of the cascade: 14 million triangles and 2 ms, against 0.3 to 0.5 ms for each of the five slices before it.

The cause was the cost estimate. The slices were sized from the cost of each draw run at the run's nearest depth. But casters are drawn at their own depth, which is later than the run's nearest depth for most of a run's contents. The undergrowth, which is the heaviest part, all landed in the last slice. I now gather the costs per caster, so a slice is sized from what its casters really cost.

A second effect remained. A slice and the redraw of the swaying cascade sometimes landed in the same frame. The sway redraw happens every other frame (I describe why in the entry on [the merge and the cost of swaying shadows](/posts/2026-11-09-merge-and-swaying-shadow-cost/)). The spread now rests on the frames where the swaying cascade is redrawn, so the two never add up.

I measured the woods walk over 1,880 frames at my settings.

| | Before | After |
|---|---|---|
| Frames over 10 M shadow triangles | 21 | 0 to 1 |
| Shadow pass, worst frame | 3.1 to 4.4 ms | 1.5 to 2.2 ms |
| Slowest frame, no vsync | 14.4 to 14.9 ms | 13.5 to 13.7 ms |
| Late frames with vsync (over 17 ms) | 7 | 1 and 4 |
| Mean frame, no vsync | 11.9 ms | 11.9 ms |

The mean did not change, as expected, since the same triangles are drawn in total. The worst cases are what moved.

Two things remain. One frame in the four walks still drew 14 million triangles, on the frame where the cascade's contents changed as it committed. And the late frames that are left are not GPU load: they show a present wait of 12 to 14.5 ms on a GPU frame of 9.5 to 12.7 ms. I have not explained that yet.

## What each setting costs on the walk

Because the mean did not move, I also measured how much frame time each setting is worth, lowering one at a time from my own file, on the same walk.

| Setting | Frame | Saves |
|---|---|---|
| Mine (Max) | 11.87 ms | |
| Meshes High | 10.49 ms | 1.38 ms, all in the prepass (4.46 to 3.20 ms) |
| Ambient occlusion Medium | 11.33 ms | 0.54 ms |
| Shadows Medium | 11.47 ms | 0.40 ms |

I compared stills at Meshes High against Max. Detail kept is 0.98 to 1.00, brightness is the same, and the motion numbers are the same or slightly better. Max keeps full leaf detail 1.5 times as far out. In these poses that buys nothing that measures.

## Results and open issues

Walking now keeps more detail: near detail went from 0.65 to 0.81, and the near flicker fell by about a quarter. The shadow redraw no longer puts 2 ms in one frame, and the worst frame at my settings is about 1 ms shorter.

The far band's flicker is unchanged, and I do not see a way to remove it in the resolve. The options that remain are supersampling as a setting above native resolution, which costs about four times the pixels, or art changes that reduce the contrast between far leaves and the sky. I also have the unexplained present waits, and 2.3 ms of CPU shadow bookkeeping every frame, to look at. The mean frame time did not improve in this session. A moving capture through the MCP tools was planned and I have not built it.
