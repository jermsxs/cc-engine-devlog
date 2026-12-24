---
title: Writing a per-pixel motion blur, and scaling it with render scale
date: 2026-11-08
order: 2
summary: A motion blur built from per-pixel motion vectors for fast near foliage, and why its strength must fall when the upscaler already softens the picture.
topics: image
cover: /images/2026-11-08-motion-blur/walk-blur.jpg
---

[The previous post](/posts/2026-11-08-foliage-aware-upscaling/) found that walking noise sits on near foliage, the pixels that cross the screen fastest. Motion blur acts on exactly those pixels and leaves the calm far canopy and the still picture alone. It is also part of the look I am aiming for, since the Resident Evil engine ships with it. I wrote my own as a pass after the resolve. It worked at native resolution and was too strong below it, so I scaled it down.

> **In short**
>
> - **Goal:** soften fast near foliage while walking, without touching still frames or the far canopy.
> - **Approach:** a post-process gather along each pixel's motion vector, weighted by depth and motion so that fast near objects blur over what is behind them.
> - **What worked:** a 12-tap gather after the resolve, so the history stays sharp.
> - **What did not:** the full shutter at lower render scales, which stacked with the upscaler's own softness.
> - **Result:** at native, walking flicker fell from 14.67% to 13.17% for 0.34 ms. Below native, the strength now follows the render scale squared.

## How motion blur works

> **Background: shutter, velocity and blur.** A camera does not capture an instant. Its shutter stays open for part of the frame time, and anything that moves meanwhile is smeared along its path. A 180-degree film shutter is open for half of each frame, so a point is smeared along half the distance it travels between frames. Games imitate this because perfectly sharp consecutive frames look like snapshots, and because the smear hides the small steps of fast motion.

Real-time motion blur is a post-process. The renderer already writes a motion vector for each pixel: the difference between its position in this frame and the last. The blur pass reads that vector and gathers colour from several points along it, which averages the picture in the direction of travel.

```
blurred = average of colour(uv + v * t)   for t in [-0.5, +0.5]
v = motion vector * shutter
```

A shutter of 0.5 gives the 180-degree look. A simple gather with equal weights has two flaws. A fast object in front of a still background should blur over the background, but the background should not smear over the object. Equal weights smear both ways and leave a halo of background colour on the object's edges. The reverse case matters too: a still pixel next to a moving one has a short vector, yet the moving neighbours should still blur into it.

McGuire and colleagues (2012, "A reconstruction filter for plausible motion blur") fix both by weighting each tap by depth and by the tap's own motion. A tap in front of the pixel contributes over the length of its own blur. A tap behind contributes only over the pixel's blur.

## How I built it

The pass runs after the resolve, whether that is TAA or the upscaler, and before exposure, bloom and the post pass. It writes its own image, so the resolve's history stays sharp. Blurring the history would make the blur accumulate over frames.

Each pixel is smeared along its motion by half that distance. Anything that moves less than half a pixel a frame is left exactly as it was, so standing still, slow turns and leaves in the wind stay sharp. The vector has a maximum length. The sky has no motion vector because it is not drawn as a surface, so its vector comes from the camera's turn through the reprojection matrix.

![The taps of the gather along a motion vector](/images/2026-11-08-motion-blur/blur-taps.svg "The gather for one pixel: 12 taps spread evenly along its blur vector, centred on the pixel.")

I follow the McGuire weighting. Each tap is weighted by which of the two surfaces is nearer, after a short fade over 5% of the depth:

- A tap nearer the camera spreads over this pixel as far as the tap's own motion reaches.
- A tap behind the pixel spreads only as far as the pixel's own motion reaches.
- Where both blurs reach the distance between the two, a third term gives the tap full weight whatever the depth order.

A near leaf's blur therefore spreads over the trees behind it, and the trees do not smear across the leaf.

The published method first finds the longest vector in each screen tile and its neighbours, so the main pass can skip still tiles. I did not build those two passes. Each pixel reads its own vector and the vector and depth of each tap. That means more reads per pixel but no intermediate textures, and the measured cost, below, did not call for the culling.

The scene sets the strength from 0 to 1, with a default of 0.5, and the graphics menu has a switch that turns the pass off.

![Walking past near grass without and with motion blur](/images/2026-11-08-motion-blur/walk-blur.jpg "Walking past near grass. Left: motion blur off. Right: on, at 0.5. The near blades soften along the motion and the far ground stays sharp.")

## Results at native resolution

I measured a real walk in the woods over 60 frames. Flicker is the share of pixels that reverse by more than 8/255 between frames. The near band is the noise measure on the pixels near the camera. Moving detail is the local contrast of the moving frame.

| | Flicker off | on | Near band off | on | Moving detail off | on |
|---|---|---|---|---|---|---|
| Native | 14.67% | 13.17% | 25.5 | 22.8 | 3.61 | 2.65 |
| Performance (50%) | 10.42% | 9.54% | 18.4 | 16.8 | 1.76 | 1.43 |

Still frames are identical with and without the pass (mean difference 0.0000). Native went from 11.37 to 11.71 ms, which is 0.34 ms more. Performance went from 5.82 to 5.88 ms.

At Performance, stronger shutters lowered flicker further: a factor of 1.5 gave 8.80% (detail 1.31) and 2 gave 7.86% (detail 1.22). That is calmer but softer in motion, so the default stays at 0.5.

## Why the strength falls with render scale

At Performance the blur was far too strong. At the full shutter, the ground and the bushes a few metres away went soft as well as the near grass. At 50% the upscaler's picture is already softer in motion, because less of each frame is new and more is reconstructed from history. The two sources of softness stacked.

The upscaler already scales its motion weight by the render scale squared, because the number of render samples per output pixel falls with the square of the scale. I applied the same factor to the blur. Below native the strength is multiplied by the render scale squared: Quality by 0.6, Balanced by 0.45 and Performance by 0.25. Native is unchanged.

![Performance while walking with a full and a scaled shutter](/images/2026-11-08-motion-blur/perf-scaled.jpg "Performance while walking. Left: full shutter. Right: scaled. The ground and bushes keep their detail.")

Two other approaches did worse at Performance. A higher threshold, with nothing blurred under 2 pixels a frame and full blur at 6, gave flicker of 9.81% and detail of 1.54, and would also have changed native. Scaling by the render scale alone gave 10.07% and detail 1.58, which still looked soft.

| Real woods walk, flicker (moving detail) | Off | Before scaling | After scaling |
|---|---|---|---|
| Native | 14.67% (3.61) | 13.17% (2.65) | 13.17% (2.65) |
| Quality (77%) | 12.57% (2.43) | 11.51% (1.95) | 12.04% (2.13) |
| Performance (50%) | 10.42% (1.76) | 9.54% (1.43) | 10.29% (1.68) |

At Performance the blur now removes 0.13 points of flicker where it removed 0.88 before, and it keeps almost all of the moving detail (1.68 of 1.76). The effect is small. I judged it by eye as well as by these numbers, because the reason for the change was that I could see it was too much.

## Results

At native resolution the blur calms fast near foliage for 0.34 ms and leaves still pictures untouched. Below native it is deliberately weaker, because the upscaler already trades sharpness for calm. The same day I found that the haze while walking came from the upscaler's history resampling and not from a missing blur, and I turned the blur off by default; [the walking haze post](/posts/2026-11-08-walking-haze/) has that. A later change made the pass blur only fast motion. The pass shares the TAA GPU timestamp, so its cost is not reported separately.
