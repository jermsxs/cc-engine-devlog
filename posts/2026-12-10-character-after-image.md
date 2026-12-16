---
title: A soft after-image on Mara, and the TAA rule that caused it
date: 2026-12-10
order: 5
summary: Temporal anti-aliasing treated Mara's slow idle sway as standing still, so her picture ran 8 frames behind her. I measured the lag against a no-TAA truth and fixed the rule.
tags: renderer, post-processing, animation
cover: /images/2026-12-10-character-after-image/cover-after.jpg
---

I played the hallway from the editor and looked at Mara, my character, in her idle animation. She only sways a little, but she left a soft after-image behind her, and the picture was noisy while the camera moved. The [earlier posts on her](/posts/2026-12-02-character-tool/) cover how she is built and shaded. This post is about a bug in the temporal anti-aliasing resolve that showed up on her, why it was invisible in the woods where the rule was written, how I measured it, and the change that fixed it. The work is on the branch `render/track-rt`, which was merged to master on 2026-12-10 and is not pushed.

## How temporal anti-aliasing works

The [TAA post from September](/posts/2026-09-28-taa-volumetric-fog/) describes my first implementation. Here is the part that matters for this bug.

A single frame has one colour sample per pixel, taken at the pixel's centre. Edges and thin features therefore alias: a hair thinner than a pixel is either in the sample or not. Temporal anti-aliasing takes a different sample position in each frame. The camera's projection is shifted by a sub-pixel offset that follows a fixed sequence, so that over several frames each pixel has been sampled at several places. The resolve pass blends the new frame into an accumulated history image:

```
output = lerp(clamp(history, neighbourhoodBox), current, weight)
```

With a weight of about 0.1, the output is an average over roughly the last ten frames. That is how a hair of a third of a pixel ends up as a soft, stable, anti-aliased line.

The history is only valid if it is lined up with the current frame. If the camera turns or an object moves, the history's pixel for this surface is somewhere else. The resolve has to find where, and for that it needs a **motion vector** per pixel: how far the surface at this pixel moved, in screen space, since the previous frame. The engine builds it from two parts:

- the **camera motion**, computed in the resolve from the pixel's depth and the previous frame's view-projection matrix;
- the **object motion**, written by the geometry pass: for a skinned character, the screen position of the vertex now minus its position in the previous frame, using the previous frame's bone palette.

The resolve then **reprojects**: it reads the history at `uv - motion` instead of at `uv`. When the motion vector is right, the history for a moving hair lies exactly under the new hair, and the blend keeps accumulating.

Two safeguards deal with the cases where reprojection fails: a surface that was hidden last frame, or a motion vector that is wrong. The first is a depth comparison between the history and the current neighbourhood. The second is **neighbourhood clipping**: the history colour is pulled into the box spanned by the colours of the 3x3 pixels around the current one. If the history is stale, its colour is usually outside that box and gets pulled toward the current frame. The box is the reason a stale history is not visible as a plain ghost, and the reason it can still show up as a smear: a history that is a little wrong stays inside the box, and the clip only moves it as far as the edge of the box.

TAA artifacts follow from this structure. Ghosting is history that survives when it should not. Flicker is history that is thrown away and rebuilt inconsistently from frame to frame. Both depend on getting the motion vector right.

## What I measured

My first impression was only "soft and noisy", which could have come from several places. I captured sixty frames of her face at 1440p with TAA on and with TAA off. Time and film grain were frozen, so that only her animation moved between frames. The no-TAA frames are the truth: the same renderer without accumulation.

Then I compared every TAA frame with the no-TAA frames before it, and asked which of those it matched best. If TAA is working, the best match is the frame at the same time. If it lags, the best match is an earlier frame.

> **Background: measuring lag and truth.** Two numbers separate the two failures. The *lag* is the age, in frames, of the no-TAA frame that the TAA frame resembles most. The *error against the truth* is the difference between the TAA frame and the mean of seven no-TAA frames centred on the same moment, which approximates what a perfectly converged anti-aliased image would show. A calm image can have a large lag, and a correct image can be noisy, so one number is not enough. I also count *flashes*: pixels that change by more than 0.08 relative to their own 5x5 neighbourhood, compared with the same count in the no-TAA frames, where the flashes are pure aliasing.

The result was that the TAA picture matched the frame from **8 frames earlier** best. By region the best match was 7 frames behind for the face, 9 for the hair and 6 for the neckline. That is a picture of her running more than a tenth of a second behind her, which is the soft after-image.

I ruled out several causes before I found the real one:

- The shadow rays were off in the hallway, so they were not the source of the noise.
- The hair's dithered cut-out, a random pattern for the transparent ribbons, was switched off, and the noise stayed the same.
- A lower weight for the moving frame, 0.12 instead of 0.35, gave a calmer image but one further from the truth, because a lower weight keeps more of the old frame, and the old frame was the problem.

![Mara's face before and after the fix, with the change from the frame before in the bottom row](/images/2026-12-10-character-after-image/before-after.jpg "Top: her face mid-sway before (left) and after (right) the fix. Bottom: the change from the previous frame, multiplied by 10. Before, the hair sparkles and the face is a frame-lagged smear; after, only her moving edges change.")

## The cause: motion under half a pixel was dropped everywhere

The resolve contained one rule: object motion under half a pixel per frame was thrown away, and the pixel was reprojected using only the camera motion.

That rule had a good reason. It was written for the woods. A leaf smaller than a pixel is drawn in a pixel that also shows sky through the gaps around it. The resolve looks at a 3x3 neighbourhood and takes the motion of the nearest surface in it, to follow thin geometry. A sky pixel next to a leaf therefore borrows the leaf's motion vector. When the wind swayed the leaf by a fraction of a pixel, the sky's history slid to and fro with it, and the whole canopy flickered against the sky. Dropping sub-half-pixel object motion removed the flicker. The [canopy flicker post](/posts/2026-11-01-canopy-flicker-and-sky/) covers that work.

The rule was applied to every pixel, not only to the borrowed ones. Mara's idle sway is mostly under half a pixel per frame. So the resolve treated her as stationary: it read the history from where she had been, not from where she was now. She moved a little each frame, the history did not follow, and the neighbourhood clip dragged the stale colours toward the new ones at its own pace. The result was an image that trailed behind her by about eight frames.

![Her real motion and the delayed motion in the picture](/images/2026-12-10-character-after-image/lag.svg "The history stayed where it was, so the picture followed her sway several frames late. The shape is schematic.")

There was also a second symptom. In the faster moments of the sway, her motion crossed the half-pixel threshold and the reprojection switched on. The history jumped to the right place at once, so the image changed in one frame by the whole accumulated lag. That produced the isolated flashes.

The threshold is a hard switch on a continuous quantity, so a slow motion fell on one side or the other of it. The correct behaviour is different for the two cases: a sky pixel should not follow a swaying leaf, and a hair pixel should follow its own hair.

## The fix

A pixel now keeps its own slow motion for reprojection. The motion is still dropped where it is borrowed: where this pixel lies about 5 to 15 percent or more behind the nearest surface of its 3x3, which is the surface it took the motion from. That is exactly the leaf-and-sky case. In the shader the two cases are a smooth blend:

```
objectMotion = motion - cameraMotion
kept         = smoothstep(0.4, 0.6, length(objectMotion in pixels))
borrowed     = smoothstep(1.05, 1.15, viewZ / viewZ of nearest surface)
motion       = cameraMotion + objectMotion * lerp(1.0, kept, borrowed)
```

When a pixel is on the nearest surface, `borrowed` is 0 and the whole object motion is used for reprojection. When it is clearly behind it, `borrowed` is 1 and the old rule applies.

The first version of the fix also fed this kept motion into the other places that read the motion: the shortcut that decides whether a surface is unchanged, the "is this pixel moving" measure that sets the blend weight and the clip box, the thin-feature handling and the cubic share of my [temporal upscaler](/posts/2026-11-05-temporal-upscaler/). That was wrong. Swaying leaves counted as moving with the camera standing still, and the woods at 67 percent render scale flickered 2.5 times as often. The final version keeps the dropped-everywhere motion for all of those, and uses the kept motion only for the reprojection. `Taa.hlsl` and `Upscale.hlsl` carry the same rule.

## Results

All numbers are at 1440p on an RTX 4070.

| Her idle sway, camera still | before | after |
|---|---|---|
| lag of the picture (best-matching no-TAA frame) | 7 to 9 frames | 0 (hair 1 to 2) |
| error against the truth (mean of 7 no-TAA frames, centred) | 22.6 | 15.5 |
| isolated flashes on her (pixels changing by 0.08 more than their 5x5) | 0.101 % (worst frame 0.291) | 0.016 % (0.049) |
| same, 67 % render scale (upscaler) | not measured | 0.012 % (0.023), lag 0 |

The second table shows that the rest of the picture did not change where it should not have:

| Unchanged where it should be | before | after |
|---|---|---|
| slow walk up to her (0.15 m/s): error against the truth | 23.96 | 21.71 |
| same: her hair's reversals (the 0.35 moving weight's noise) | 3.88 % | 3.65 % |
| woods, still camera, live wind, native: reversals | 0.000 to 0.001 % | 0.001 to 0.002 % |
| woods, same, 67 %: first_bend middle third | 0.007 % | 0.008 % |
| woods walk (the motion clarity check, both poses, all bands) | not measured | within 0.001 of before |
| TAA pass, her close-up | 0.29 to 0.37 ms | 0.29 to 0.38 ms |

The TAA pass time did not change beyond run-to-run noise. The fix replaces a threshold with a blend and adds no passes.

The noise left on her while the player walks is the moving weight: 0.35 of each new frame, which I set in the woods so that walking keeps its detail. Lowering it calmed her hair but moved the picture further from the truth, so it stays. If I want calmer hair in motion, the option is a lower weight for hair pixels only, which mark themselves in the surface target. That would cost some lag again.

## Checks and tests

I ran the shader compile, TAA, upscaler, foliage, skinned render, GPU, shader reload, reference compare, descriptor layout, character, dynamic resolution and graphics settings tests, and all of them pass. A review of the first version raised four findings, and checking showed all four to be refuted. I measured its upscaler claim anyway, and the 67 percent flicker it predicted was real, which led to the revision above. A second review of the revision found nothing.

The measurement became a check that runs on its own. The [next post on the same day](/posts/2026-12-10-finding-the-stutter/) describes the temporal artifact check and the other tools I added after this fix, because a bug that no check can see comes back.
