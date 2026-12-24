---
title: Why moving foliage went hazy, and a sharper upscaler for motion
date: 2026-11-08
order: 3
summary: Repeated history resampling blurs a moving image. Mixing in a sharp cubic upsample of the current frame restores walking detail at the lower presets.
topics: image
cover: /images/2026-11-08-walking-haze/walking-before-after.jpg
---

At Max the woods look good. At the other presets all the foliage went hazy as soon as I moved, and the motion blur I had just added did not help. My goal was that walking looks as clean as standing still at the same setting. This post covers how I put a number on that goal, what caused the haze, and the change to the upscaler that removed most of it.

> **In short**
>
> - **Goal:** walking as sharp as standing still at every preset.
> - **Approach:** measure detail against converged still renders of the same poses, find which stage loses it, and mix a sharp upsample of the current frame into the history while the camera moves.
> - **What worked:** a Catmull-Rom upsample of this frame's own samples, clamped to their range, mixed in at 0.3 (Quality) down to 0.2 (Performance).
> - **What did not:** a larger mix at 50%, which added too much crawl, and switching off the colour box.
> - **Result:** moving detail at Quality rose from 0.54 to 0.79 of a still, the same as native. Performance rose from 0.41 to 0.56.

![Walking in the woods before and after](/images/2026-11-08-walking-haze/walking-before-after.jpg "The same frame while walking. Left column, top to bottom: Performance before, Quality before, native for reference. Right column: Performance after, Quality after, Balanced after.")

## A number for "as clean as standing still"

The test is the steady camera move I described in [the far leaves post](/posts/2026-11-07-far-leaves-in-motion/). The camera advances at a constant speed with time frozen, and each moving frame is compared with a converged still frame at exactly the same pose. Three numbers come out. Detail is the moving frame's local contrast divided by the still's, so 1.0 means as sharp as standing still. Error is the difference from the still. Noise is the frame-to-frame change that the stills do not explain.

Before the change, detail was 0.79 at native, 0.54 at Quality, 0.49 at Balanced and 0.41 at Performance. That is the haze, as a number.

## Finding the cause

I switched each suspect off on its own and measured again.

- **The colour box that checks the history.** Detail rose to 0.56, but error rose from 14.6 to 20, because the history it keeps is smeared. The box is not the main loss.
- **Less of the current frame.** The picture became softer, 0.375. So the history was softer than the frame itself.
- **Motion from the centre sample instead of the nearest-depth one.** No gain.

The history itself was the problem. While the camera moves, an output pixel that no render sample landed near takes almost nothing from the new frame. Its history lives on for many frames, resampled at a new place each time, and every resample softens it. At 50% render scale most pixels are in that state.

## How repeated resampling blurs

> **Background: history resampling.** A temporal resolve keeps a history image. When the camera moves, each pixel's content has moved too, so the resolve works out where that content was in the previous frame and reads the history there. That position almost never falls on a texel centre, so the read interpolates between texels.
>
> The cheapest filter is bilinear, a blend of the four nearest texels. At a fractional offset f along one axis, it mixes two texels with weights (1 - f) and f, which is a small blur. A bright feature one texel wide is spread over two texels, and at a half-texel offset its peak halves.
>
> That would not matter if each read were applied once. In a temporal history, one frame's result is the next frame's input, so the blurs add. The variances of repeated filters add, so after n reads at a half-texel offset the feature's variance is 0.25 n texels squared, and its width grows with the square root of n. After 16 reads it is about two texels wide in standard deviation, and its peak is roughly a fifth of the original. Each frame blends some new samples in, but if that share is small, the blur wins.

![One bright texel read at a half-texel offset in each of four frames](/images/2026-11-08-walking-haze/history-resampling.svg "A bilinear read at a half-texel offset, repeated: a single bright texel spreads over two texels, then three, then four, and its peak falls from 1.00 to 0.375 after three reads.")

Better filters slow this. A bicubic filter such as Catmull-Rom has negative lobes that restore some of the contrast a bilinear read removes, and the resolve clamps the result to the range of the four nearest texels so it cannot overshoot. A cubic read still is not the identity at fractional offsets, so repeated reads soften more slowly, not never. My resolves already read the history with a clamped Catmull-Rom in five bilinear taps. The only fully sharp option is not to read old content at all and to use the current frame. It is the same mechanism that blurred a twig read thirty times in a slow pan.

## The change: a sharp current frame mixed in while moving

While the camera moves, the upscaler now mixes in this frame's own render samples, upsampled with Catmull-Rom at the output pixel's position and clamped to the range of the samples. The upsample reads only the current frame, so it cannot carry accumulated softening. Its weakness is that it carries the current frame's own aliasing, with no history to average it.

The share is 0.3 at Quality and falls to 0.2 at Performance. A larger share costs crawl where samples are sparse. Standing still, the share is zero and the picture is identical at 77%, 67% and 50%.

| Steady move against stills | Detail before | After | Error before | After | Noise before | After |
|---|---|---|---|---|---|---|
| Native (reference) | 0.79 | | 8.2 | | 8.9 | |
| Quality (77%) | 0.54 | 0.79 | 11.7 | 9.3 | 8.0 | 9.9 |
| Balanced (67%) | 0.49 | 0.71 | 12.6 | 10.5 | 8.5 | 10.5 |
| Performance (50%) | 0.41 | 0.56 | 14.6 | 12.6 | 8.9 | 9.9 |

Error against the still drops at every scale, and Quality reaches the detail of native. Noise rises, which is the price of the current frame's share. Some crawl is expected from it.

A real walk, with the wind and head bob live, shows the same direction. Detail is the moving local contrast, and flicker is the frame-to-frame reversal rate.

| Real walk | Detail before | After | Flicker before | After |
|---|---|---|---|---|
| Native | 3.61 | | 14.7% | |
| Quality | 2.32 | 3.40 | 12.0% | 14.6% |
| Balanced | 2.10 | 3.05 | 11.4% | 13.9% |
| Performance | 1.76 | 2.38 | 10.4% | 13.0% |

The lower presets flickered less before only because the haze hid the flicker. They now stay at or under native's flicker.

## What I tried and rejected

A larger share at 50%, from 0.3 to 0.5, raised detail from 0.63 to 0.75 but noise from 11.2 to 14.2, which is too much crawl. A speck clamp on the cubic, and a plain blend floor, sat on the same trade-off curve or a worse one.

The motion blur from [the previous post](/posts/2026-11-08-motion-blur/) was also the wrong remedy. The haze was not in the fast pixels, it was everywhere. I made motion blur off by default. Scenes keep their value, and a switch in the graphics menu turns it on.

## Results

Walking at Quality now keeps the detail of native, and Balanced and Performance recover part of the gap. In the woods walk, Performance went from 5.76 to 6.01 ms and Quality stayed at 9.43 ms, with no frame spikes.

Two limits remain. At 50% the leaf edges show stair-steps while moving, which are the render samples' own aliasing and no longer blur. Performance reaches 0.56 of still detail against 0.79 at Quality and native, and I have not closed that gap.
