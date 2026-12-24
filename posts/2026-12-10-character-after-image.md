---
title: Fixing the soft after-image on a swaying character in TAA
date: 2026-12-10
order: 5
summary: Temporal anti-aliasing treated Mara's slow idle sway as standing still, so her picture ran 8 frames behind her. I measured the lag and fixed the rule.
topics: image
cover: /images/2026-12-10-character-after-image/cover-after.jpg
---

In her idle animation Mara only sways a little, yet she left a soft after-image behind her, and the picture was noisy while the camera moved. The cause was a rule in the temporal anti-aliasing resolve that had been written for the woods, where it was correct, and that quietly broke for a slow-moving character. The [earlier posts on her](/posts/2026-12-02-character-tool/) cover how she is built and shaded.

This post explains how temporal anti-aliasing reuses old frames, how I measured the lag it was producing, and why a single hard threshold was the cause.

> **In short**
>
> - **Goal:** remove the after-image on Mara's idle sway without bringing back flicker in the woods.
> - **Approach:** measure the picture's lag against a version rendered without TAA, then replace a hard motion threshold with a blend.
> - **What worked:** each pixel keeps its own slow motion for reprojection, and drops it only where it was borrowed from a nearer surface.
> - **What did not:** my first version also fed the kept motion into the weight and clip logic. Swaying leaves then counted as moving and the woods flickered 2.5 times as often.
> - **Result:** her lag went from 7 to 9 frames to 0, and isolated flashes fell from 0.101% to 0.016% of pixels.

![Mara's face after the fix](/images/2026-12-10-character-after-image/cover-after.jpg "Mara's face mid-sway after the fix.")

## How temporal anti-aliasing works

A single frame has one colour sample per pixel, taken at the pixel's centre, so edges and thin features alias. A hair thinner than a pixel is either in the sample or not. [Temporal anti-aliasing](/posts/2026-09-28-taa-volumetric-fog/) shifts the camera by a sub-pixel offset that follows a fixed sequence, so over several frames each pixel is sampled at several places. A resolve pass blends each new frame into an accumulated history image:

```
output = lerp(clamp(history, neighbourhoodBox), current, weight)
```

With a weight near 0.1, the output averages roughly the last ten frames. That is how a hair a third of a pixel wide becomes a soft, stable line.

The history is only useful if it lines up with the current frame. When the camera turns or an object moves, the history for a surface sits somewhere else, so the resolve needs a **motion vector** per pixel: how far that surface moved on screen since the previous frame. It has two parts. Camera motion is computed in the resolve from depth and the previous view-projection matrix. Object motion is written by the geometry pass, and for a skinned character it is the vertex's screen position now minus its position last frame, using last frame's bones. The resolve then reprojects, reading the history at `uv - motion`.

Two safeguards cover failed reprojection. A depth comparison catches surfaces that were hidden last frame. Neighbourhood clipping pulls the history colour into the box spanned by the 3 by 3 pixels around the current one. A stale colour usually falls outside that box and is pulled to the current frame, but a history that is only slightly wrong stays inside the box and shows as a smear.

## Measuring the lag

My first impression was only "soft and noisy". I captured sixty frames of her face at 1440p with TAA on and with TAA off, with time and film grain frozen so only her animation moved. The no-TAA frames serve as the truth. I then compared each TAA frame with the earlier no-TAA frames and asked which it matched best. If TAA works, the best match is the frame at the same time. If it lags, it is an earlier one.

> **Background: lag and error.** Two numbers separate two failures. The *lag* is the age, in frames, of the no-TAA frame the TAA frame resembles most. The *error against the truth* is the difference from the mean of seven no-TAA frames centred on the same moment, which approximates a perfectly converged image. A calm image can have a large lag and a correct image can be noisy, so one number is not enough. I also count *flashes*: pixels that differ by more than 0.08 from their own 5 by 5 neighbourhood, which in no-TAA frames is pure aliasing.

The TAA picture best matched the frame **8 frames earlier**: 7 for the face, 9 for the hair, 6 for the neckline. She was drawn more than a tenth of a second behind herself. I ruled out three other causes. The shadow rays were off in the hallway. Switching off the hair's dithered cut-out left the noise unchanged. A lower weight for the new frame (0.12 instead of 0.35) looked calmer but sat further from the truth, since it keeps more of the stale frame.

![Mara's face before and after the fix, with the change from the frame before in the bottom row](/images/2026-12-10-character-after-image/before-after.jpg "Top: her face mid-sway before (left) and after (right). Bottom: change from the previous frame, multiplied by 10. Before, the hair sparkles; after, only her moving edges change.")

## The cause: motion under half a pixel was dropped

The resolve contained one rule: object motion under half a pixel per frame was thrown away, and the pixel was reprojected with camera motion only. The rule had a good reason. In the woods, a leaf smaller than a pixel is drawn in a pixel that also shows sky through gaps. The resolve takes the motion of the nearest surface in the 3 by 3 neighbourhood to follow thin geometry, so a sky pixel next to a leaf borrowed the leaf's motion. When wind swayed the leaf by a fraction of a pixel, the sky's history slid with it and the whole canopy flickered. Dropping sub-half-pixel object motion removed that flicker, as the [canopy flicker post](/posts/2026-11-01-canopy-flicker-and-sky/) describes.

But the rule applied to every pixel, not only the borrowed ones. Mara's idle sway is mostly under half a pixel per frame, so the resolve treated her as stationary. It read history from where she had been, and the clip dragged the stale colours toward the new ones at its own pace. The picture trailed by about eight frames.

![Her real motion and the delayed motion in the picture](/images/2026-12-10-character-after-image/lag.svg "The history stayed where it was, so the picture followed her sway several frames late. The shape is schematic.")

There was a second symptom. In the faster moments of the sway, her motion crossed the threshold and reprojection switched on. The history jumped to the right place at once, and the image changed in a single frame by the whole accumulated lag. Those were the isolated flashes. A hard switch on a continuous quantity puts slow motion on one side or the other of it. The two cases need different treatment: a sky pixel should not follow a swaying leaf, and a hair pixel should follow its own hair.

## The fix

A pixel now keeps its own slow motion for reprojection. The motion is still dropped where it is borrowed, meaning where the pixel lies about 5 to 15 percent or more behind the nearest surface of its 3 by 3 neighbourhood. That is the leaf-and-sky case. The two cases become a smooth blend:

```
objectMotion = motion - cameraMotion
kept         = smoothstep(0.4, 0.6, length(objectMotion in pixels))
borrowed     = smoothstep(1.05, 1.15, viewZ / viewZ of nearest surface)
motion       = cameraMotion + objectMotion * lerp(1.0, kept, borrowed)
```

On the nearest surface `borrowed` is 0 and the full object motion is used. Clearly behind it, `borrowed` is 1 and the old rule applies.

My first version also fed the kept motion into other readers of motion: the test for an unchanged surface, the measure of whether a pixel is moving that sets the blend weight and clip box, the thin-feature handling, and the cubic share of my [temporal upscaler](/posts/2026-11-05-temporal-upscaler/). That was wrong. Swaying leaves counted as moving with the camera still, and the woods at 67 percent render scale flickered 2.5 times as often. The final version keeps the old dropped-everywhere motion for all of those and uses the kept motion only for reprojection. The upscaler's shader carries the same rule.

## Results

All numbers are at 1440p on an RTX 4070, with the camera still and Mara in her idle sway.

| Measure | Before | After |
|---|---|---|
| Lag of the picture | 7 to 9 frames | 0 (hair 1 to 2) |
| Error against the truth | 22.6 | 15.5 |
| Isolated flashes on her | 0.101 % (worst frame 0.291) | 0.016 % (0.049) |
| Same, at 67 % render scale | not measured | 0.012 % (0.023), lag 0 |

Where nothing should change, nothing did. In the woods with a still camera and live wind, reversals stayed at 0.001 to 0.002 %, and a woods walk stayed within 0.001 of before in every band. A slow walk up to her improved from 23.96 to 21.71 against the truth. The TAA pass stays at 0.29 to 0.38 ms close up, since a blend replaced a threshold and no pass was added.

Some noise remains on her hair while the player walks. It comes from the moving weight of 0.35, which I set in the woods so that walking keeps its detail. Lowering it calmed her hair but moved the picture further from the truth, so it stays. Calmer hair in motion would need a lower weight for hair pixels only, at the price of some lag.

The measurement became a check that runs on its own, described in the [next post on stutter and temporal artifacts](/posts/2026-12-10-finding-the-stutter/), because a bug that no check can see comes back.
