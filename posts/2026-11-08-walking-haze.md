---
title: Walking as clean as standing still, and the real cause of the haze
date: 2026-11-08
order: 3
summary: I measure walking detail against converged stills, find that repeated history resampling blurs a moving image, and mix in a sharp bicubic of the current frame.
tags: renderer, post-processing, foliage
cover: /images/2026-11-08-walking-haze/walking-before-after.jpg
---

At Max the woods look good. At the other presets, all the foliage went hazy as soon as I moved, and the motion blur I had added earlier that day did not help. My goal was that walking looks as clean as standing still at the same setting. This post describes how I put a number on that goal, the cause I found, and the change to the upscaler that fixed most of it.

## A number for "as clean as standing still"

The method is the dolly test I described in [the far leaves post](/posts/2026-11-07-far-leaves-in-motion/). The camera moves forward at a steady speed with time frozen, and each moving frame is compared with a fully converged still frame at exactly the same pose. Three numbers come out of it:

- **Detail** is the moving frame's local contrast divided by the still frame's. A value of 1.0 means it is as sharp as standing still.
- **Error** is the difference from the still frame.
- **Noise** is the frame-to-frame change that the still frames do not explain.

Before the change, detail was 0.79 at native, 0.54 at Quality, 0.49 at Balanced and 0.41 at Performance. That is the haze, as a number.

## Finding the cause

I switched each suspect off on its own and measured again.

- **The colour box, which is the history check.** Detail rose to 0.56, but the error rose from 14.6 to 20. The history it keeps is smeared, so the box is not the main loss.
- **Less of the current frame.** The picture became softer (0.375). So the history was softer than the frame itself.
- **Motion from the centre sample instead of the nearest-depth one.** No gain.

Those results pointed at the history itself. While the camera moves, an output pixel that no render sample landed near takes almost nothing of the new frame. Its history then lives on for many frames, resampled at a new place each frame, and every resample softens it a little. At 50% render scale that is most of the pixels.

## How resampling filters blur

> **Background: history resampling.** A temporal resolve keeps a history image. When the camera moves, a pixel's content has moved too, so the resolve reprojects: for each output pixel it computes where that content was in the previous frame, and reads the history there. That position almost never falls on a texel centre. The read must interpolate between texels, with a filter.
>
> The cheapest filter is bilinear, a blend of the four nearest texels. At a fractional offset f along one axis, it mixes two texels with weights (1 - f) and f. This is a small blur. The variance of the weights is f(1 - f), which is 0.25 texels squared at the worst case, a half-texel offset. A sharp feature one texel wide is spread over two texels with half the peak value.
>
> That would not matter if each read were applied once. In a temporal history, the result of one frame is the input of the next. Each read blurs the previous result again, and the blurs add. The variances of repeated filters add, so after n reads at a half-texel offset the feature has a variance of 0.25 n texels squared, and its width grows with the square root of n. After 16 reads it is about two texels wide in standard deviation, and its peak has fallen to roughly a fifth of the original. The new frame's samples are blended in each frame, but if the share is small, the blur wins.
>
> Better filters limit the damage. Bicubic filters such as Catmull-Rom have negative lobes that restore some of the contrast that a bilinear read removes, so a single read is much closer to the original. They can overshoot, which the resolve prevents by clamping the result to the range of the four nearest texels. Even so, a cubic read is not the identity at fractional offsets, so repeated reads still soften, only more slowly. The only fully sharp option is to avoid reading old content at all, and use the current frame.

![One bright texel read at a half-texel offset in each of four frames](/images/2026-11-08-walking-haze/history-resampling.svg "A bilinear read at a half-texel offset, repeated: a single bright texel spreads to two texels, then three, then four, and its peak falls from 1.00 to 0.375 after three reads.")

My resolves already use a clamped Catmull-Rom for the history, in five bilinear taps. That slows the softening, but it does not stop it. This is the same mechanism I found in a slow pan, where a twig was read thirty times and blurred into the sky.

## The change: a sharp current frame, mixed in while moving

While the camera moves, the upscaler now mixes in this frame's own render samples, upsampled with Catmull-Rom at the output pixel's position and clamped to the range of the samples themselves. The upsample reads only the current frame, so it cannot carry accumulated softening. Its weakness is that it is the current frame's aliasing, with no history to average it.

The share is 0.3 at Quality, falling to 0.2 at Performance. A larger share costs crawl where samples are sparse. When standing still, the share is zero and nothing changes. Still frames are identical at 77%, 67% and 50%.

![Walking in the woods at the same frame, before and after the change](/images/2026-11-08-walking-haze/walking-before-after.jpg "The same frame while walking. Left column, top to bottom: Performance before, Quality before, native (Max) for reference. Right column: Performance after, Quality after, Balanced after.")

### Measured against the stills

| Dolly against stills | Detail before | After | Error before | After | Noise before | After |
|---|---|---|---|---|---|---|
| Native (reference) | 0.79 | | 8.2 | | 8.9 | |
| Quality (77%) | 0.54 | **0.79** | 11.7 | 9.3 | 8.0 | 9.9 |
| Balanced (67%) | 0.49 | **0.71** | 12.6 | 10.5 | 8.5 | 10.5 |
| Performance (50%) | 0.41 | **0.56** | 14.6 | 12.6 | 8.9 | 9.9 |

The error against the still picture drops at every scale. Quality now reaches the same detail as native. The noise rises, which is the price of the share of the current frame. The cubic is the current frame's own aliasing, so some crawl is expected.

A real walk, with the wind and head bob live, gives the same direction. Detail here is the moving local contrast, and flicker is the frame-to-frame reversal rate.

| Real walk | Detail before | After | Flicker before | After |
|---|---|---|---|---|
| Native (Max) | 3.61 | | 14.7% | |
| Quality | 2.32 | **3.40** | 12.0% | 14.6% |
| Balanced | 2.10 | **3.05** | 11.4% | 13.9% |
| Performance | 1.76 | **2.38** | 10.4% | 13.0% |

Quality now walks like native. The lower settings flickered less before only because the haze hid the flicker. They now stay at or under Max's flicker.

## What I tried and rejected

- A larger share at 50%, from 0.3 to 0.5. Detail rose from 0.63 to 0.75, but noise rose from 11.2 to 14.2, which is too much crawl.
- A speck clamp on the bicubic, and a plain blend floor. Both sat on the same trade-off curve or worse.

## Motion blur is off by default

The motion blur from [the previous post](/posts/2026-11-08-motion-blur/) was not the right fix for haze, because the haze was not in the fast pixels. It was everywhere. Motion blur is now off by default. Scenes keep their `post.motionBlur` value, and a switch in the graphics menu turns it on. The presets already avoid 50% at 1440p (Prioritize performance uses Balanced there, and Performance appears only at 4K), so I did not need to rebalance them.

## Verification

- 125 of 125 tests pass.
- Still frames are identical at 77%, 67% and 50%.
- The woods walk, run back to back: Performance went from 5.76 to 6.01 ms, and Quality was 9.43 ms both times. No spike failures.

## Open issues

- My own settings file still has motion blur on, because it was saved when the option first appeared. It is one switch in the Escape menu.
- At 50% the leaf edges show stair-steps while moving. These are the render samples' own aliasing, no longer blur.
- Performance is 0.56 of still detail, against 0.79 at Quality and native. I have not closed that gap.
