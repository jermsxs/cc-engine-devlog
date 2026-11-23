---
title: Per-pixel motion blur for walking through foliage
date: 2026-11-08
order: 2
summary: I build a motion blur from the engine's motion vectors, then scale its strength with the render scale because it stacked with the upscaler's softness.
tags: renderer, post-processing, foliage
cover: /images/2026-11-08-motion-blur/walk-blur.jpg
---

[The previous post](/posts/2026-11-08-foliage-aware-upscaling/) located the walking noise on near foliage: the pixels that cross the screen fastest. Motion blur works on exactly those pixels and leaves the calm far canopy and the still picture alone. Resident Evil's engine ships with it on, together with film grain, so it also belongs to the look I am aiming for. I wrote my own, as a pass after the resolve, with a strength set by the scene and a switch in the graphics menu. The same day I had to reduce it below native resolution, because it was too strong there.

## How motion blur works

> **Background: shutter, velocity and blur.** A camera does not capture an instant. Its shutter stays open for a fraction of the frame time, and anything that moves during that time is smeared along its path. A film camera with a 180-degree shutter is open for half of each frame, so a point is smeared along half of the distance it travels between frames. Games imitate this because a sequence of perfectly sharp frames looks like a series of snapshots, and because the smear hides the small steps of fast motion.
>
> Real-time motion blur is done as a post-process. The renderer already writes a motion vector for each pixel, the difference between the pixel's position in this frame and in the last one. The blur pass reads that vector and gathers colour from several points along it, which averages the picture along the direction of travel.
>
> ```
> blurred = average of colour(uv + v * t)   for t in [-0.5, +0.5]
> v = motion vector * shutter
> ```
>
> A shutter of 0.5 gives the 180-degree look. The simple gather has two known artifacts. A fast object in front of a still background should blur over the background, and the background should not smear over the object. A gather that weighs all taps equally smears both ways, and shows a halo of background colour on the object's edges. The second artifact is the blur of a still object that sits next to a moving one: the still pixel has a short vector, but nearby moving pixels should still blur into it.
>
> McGuire and colleagues (2012, "A reconstruction filter for plausible motion blur") address both by weighing each tap by depth and by the tap's own motion. A tap in front of the pixel contributes over the length of its own blur. A tap behind the pixel contributes only over the pixel's blur. Their method also first computes, for each tile of the screen, the longest vector in the tile and in its neighbours (tile max and neighbour max), so the main pass can skip tiles where nothing moves and limit the search radius to the actual blur.

## How I implemented it

The pass runs after the resolve (TAA or the upscaler) and before exposure, bloom and the post pass. It writes its own image, so the resolve's history, which the next frame builds on, stays sharp. If it blurred the history, the blur would accumulate over frames.

Each pixel is smeared along the way it moved since the last frame by half of that motion, which is the 180-degree shutter. What moves less than half a pixel a frame is left exactly as it was, so standing still, slow turns and leaves in the wind stay sharp. The vector is clamped to a maximum length. The sky has no motion vector, because it is not drawn as a surface, so its vector comes from the camera's own turn through the reprojection matrix.

![The taps of the gather along a motion vector](/images/2026-11-08-motion-blur/blur-taps.svg "The gather for one pixel: 12 taps spread evenly along its blur vector, centred on the pixel.")

The gather uses 12 taps spread evenly along the vector, centred on the pixel. I use the McGuire weighting. Each tap is weighed by which of the two surfaces is nearer, after a short fade over 5% of the depth.

- A tap nearer the camera spreads over this pixel as far as the tap's own motion reaches.
- A tap behind the pixel spreads only as far as the pixel's own motion reaches.
- Where the tap's blur and the pixel's blur both reach the distance between them, a third term (a cylinder) gives the tap full weight, whatever the depth order.

A near leaf's blur therefore spreads over the trees behind it, and the trees do not smear across the leaf.

I did not build the tile max and neighbour max passes. Each pixel reads its own vector and, for each of its 12 taps, the tap's vector and depth. That is more reads per pixel, but it avoids two extra passes and their intermediate textures. The measured cost is below, and I did not need the culling to stay within it.

The scene sets the strength, as Motion Blur in the inspector's Lens and grain group, from 0 to 1, with a default of 0.5. The graphics menu can switch it off. Presets leave that switch alone, like the other camera effects.

![The graphics menu with the new Motion blur row](/images/2026-11-08-motion-blur/options-menu.jpg "The graphics options menu in the woods with the new Motion blur row, set to On.")

### Results at native resolution

I measured a real walk in the woods over 60 frames, with the native settings in my own settings file, and again at Performance (50%).

![Walking past near grass without and with motion blur](/images/2026-11-08-motion-blur/walk-blur.jpg "Walking, near grass. Left: motion blur off. Right: on, at 0.5. The near blades soften along the motion and the far ground stays sharp.")

| | Flicker off | on | Near band off | on | Moving detail off | on |
|---|---|---|---|---|---|---|
| Native | 14.67% | 13.17% | 25.5 | 22.8 | 3.61 | 2.65 |
| Performance (50%) | 10.42% | 9.54% | 18.4 | 16.8 | 1.76 | 1.43 |

Flicker is the share of pixels that reverse by more than 8/255 between frames. The near band is the noise measure on the pixels near the camera. Moving detail is the local contrast of the moving frame.

Stronger shutters at Performance lowered the flicker further: a factor of 1.5 gave 8.80% (detail 1.31) and a factor of 2 gave 7.86% (detail 1.22). That is calmer, but softer in motion, so the default stays at 0.5 and a scene can raise it. Still frames are identical with and without the pass (mean difference 0.0000). In the woods walk, run back to back, native went from 11.37 to 11.71 ms, which is 0.34 ms more, and the off run had one 20 ms spike that the on run did not. Performance went from 5.82 to 5.88 ms. 125 of 125 tests pass, with the descriptor layout and look-group tests updated for the new slot and field.

## Why the strength falls with the render scale

I tried it at Performance, and it was far too strong. The frames agree. At the full shutter, the ground and the bushes a few metres away went soft as well as the near grass. Walking forward with head bob moves everything a few pixels a frame. At 50% the upscaler's picture is already softer in motion, because less of each frame is new and more of the picture is reconstructed from history. The two sources of softness stacked.

The upscaler already scales its motion weight by the render scale squared, for the same reason: the number of render samples per output pixel falls with the square of the scale. I applied the same factor to the blur. Below native, the strength is multiplied by the render scale squared: Quality by 0.6, Balanced by 0.45 and Performance by 0.25. Native is unchanged.

![Performance while walking with a full and a scaled shutter](/images/2026-11-08-motion-blur/perf-scaled.jpg "Performance (50%) while walking. Left: full shutter. Right: scaled. The ground and bushes keep their detail.")

I tried two other approaches at Performance and measured them:

- A higher threshold, with nothing blurred under 2 pixels a frame and full blur at 6 pixels. It gave flicker of 9.81% and detail of 1.54. It would also have changed native.
- The render scale alone, not squared, gave 10.07% and detail 1.58. This was still visibly soft.

| Real woods walk, flicker (moving detail) | Off | Before | After |
|---|---|---|---|
| Native | 14.67% (3.61) | 13.17% (2.65) | 13.17% (2.65), identical |
| Quality (77%) | 12.57% (2.43) | 11.51% (1.95) | 12.04% (2.13) |
| Performance (50%) | 10.42% (1.76) | 9.54% (1.43) | 10.29% (1.68) |

At Performance the blur now removes 0.13 points of flicker where it removed 0.88 before, and it keeps almost all of the moving detail (1.68 of 1.76). That is a small effect. I judged it by eye as well as by the numbers, because the point of the change was that I could see it was too much.

## Open issues

- The blur is timed inside the TAA GPU timestamp. It could have its own timestamp if it grows.
- Whether the woods should get a stronger shutter is a scene value, which I set through the editor once I have lived with it.
- The same day I found that the haze while walking came from the upscaler's history resampling, not from a missing blur, and I turned the blur off by default. See [the walking haze post](/posts/2026-11-08-walking-haze/). The pass in the engine now also blurs only fast motion, which I made in a later change that this post does not cover.
