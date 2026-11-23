---
title: Why the far trees flickered, and a double-precision reprojection fix
date: 2026-11-06
order: 3
summary: Distant trunks against bright sky flickered while the camera stood still. The cause was a 0.06 px reprojection error from single precision matrices, and I fixed it in double precision.
tags: renderer, post-processing, foliage
cover: /images/2026-11-06-far-trees-stop-flickering/flicker-native.jpg
---

In the woods, the light coming through the distant trees at the sides of the screen flickered a lot while the camera stood still. It did not look clear and normal. I guessed that wind was the cause, since the branches move. I also wanted the light there to come from above, from the sun, and not from the whole sky map. This entry covers how I measured the flicker, why distant foliage is prone to it, what the actual cause was, and the three changes I made.

## Measuring flicker

A flicker lasts a frame at a time, so I measured it instead of judging it by eye. The scene was `path_slice` at 1280 by 720. The test walks for 200 frames and then stands still for 240 frames, at a fixed 60 Hz step. For every pixel I counted how often it reverses: it changes by more than 8/255 in one direction and then by more than 8/255 back on the next frame. I counted that over the whole frame and over the side band where the light comes in, which is the outer quarters of the screen from 1/8 to 9/16 of the way down. A red map marks the pixels that reverse in at least a fifth of the frames.

## Why distant foliage flickers

> **Background: undersampling.** A render takes one sample per pixel, at one point inside it. A distant twig or a gap of sky between two far leaves is thinner than a pixel. Whether a sample lands on the twig or on the sky depends on exactly where inside the pixel the sample falls. A tiny change in the camera position changes which one you see, and the pixel flips between dark and bright. This is aliasing, and it is strongest where thin dark objects stand against a bright background, such as trunks in front of the sky.
>
> Temporal anti-aliasing (TAA) addresses this. It moves the sample position a little every frame (the jitter), and it averages the results over frames in a history. A thin twig that only some of the jitter positions hit is accumulated into a stable grey. For this to work, the history has to be reprojected, so that each pixel finds where it was in the last frame, and the history must not be rejected too eagerly.

> **Background: reprojection and history rejection.** To reproject, the resolve takes the pixel's depth and reconstructs its world position by multiplying the screen position by the inverse of the view-projection matrix. It then transforms that world position by the previous frame's view-projection matrix, to find where the same point was last frame. That position is the place to read the history from. If the camera stands still, the two positions are the same.
>
> History rejection protects against ghosting. The history colour is clamped to the range of colours in the current frame's neighbourhood. If the history is outside that range, the pixel is probably something new, so the history is pulled in. For a thin feature this is damaging. The neighbourhood in a jitter phase that misses the twig contains only sky, so the clamp wipes the twig out of the history again. The pixel then flips each time the jitter changes phase.

Far foliage is the worst case for both. It is thin, it is bright behind, and a sub-pixel error in reprojection moves the history by a visible amount, because the contrast at each edge is high.

## Experiments to find the cause

With TAA off, the picture barely flickered at all, wind included: 0.006 % of pixels in the side band. The flicker therefore came from the anti-aliasing, and not from the scene. I then took one thing away at a time.

- Keeping the history whenever the scene looked unchanged did not help.
- Dropping the wind's motion did not help.
- Showing only the history, with no new frame mixed in, still flickered.
- Only setting the motion to zero stopped the flicker. This meant that the resolve believed the camera was moving.

A log of the camera showed it standing still to within a micron. The reprojection, however, measured 0.06 px of camera motion in every frame.

## The cause: reprojection in single precision

The reprojection inverted the single-precision product of the view and projection matrices. A 32-bit float carries about seven significant decimal digits. My projection has a near plane at 0.05 m and a far plane at 300 m, and in this scene the camera is 28 m from the origin. Multiplying and inverting matrices with those ranges leaves little precision in the result. The resolve read its history 0.06 px away from the right place in every frame. The error also changed in pattern as the body drifted by a micron, so it was not a constant offset that the history could absorb.

At the edge of a trunk against the bright sky, a shift of 0.06 px is enough. The pixel there is a blend of dark bark and bright sky, and the history is read from a position a little to one side. That swung a pixel by 15 to 70 levels every other frame.

## Three changes

1. **The reprojection is built in double precision.** I build it from this frame's and last frame's view and projection matrices, kept apart, and not from a single-precision product. A still camera now reprojects by 0.0000 px. Both resolves use this (native TAA and the upscaler), and so does the settle that I describe in [the previous post](/posts/2026-11-06-settings-audit-and-standing-still/).
2. **Native TAA uses the upscaler's thin-feature rule.** Where nothing moves and the history's local brightness agrees with this frame's, the history is kept and not clipped. I introduced that rule for the upscaler (see [the thin features post](/posts/2026-11-05-thin-features-and-dynamic-resolution/)). A gap of sky between far leaves, thinner than a pixel and seen by only some jitter phases, now survives the frames that miss it. This halves what the first change leaves. Lightning and the torch still clip at once, because the reactive scalar now reaches native TAA too.
3. **The drawn sky dims toward the horizon.** A new field, `sky.horizonDrawn`, is 0.2 at the horizon and rises to full brightness over 40 degrees of elevation. It is in the inspector and in the sky group of the Look panel. The misty sky map is brightest around the skyline, so every gap between far trunks glowed. Now the visible brightness comes from overhead, which matches my wish that the light come from the sun and the upper sky. The bake, the ambient light and the reflections still see the whole map. I set it on both woods scenes in the editor through MCP.

## Results

The first picture shows the 50 % upscale with wind, the scale I normally use. The second shows native resolution. In both, the top half is before and the bottom half is after, and red marks pixels that reverse in at least a fifth of the frames.

![Pixels that flicker, shown in red, at 50 % upscale with wind](/images/2026-11-06-far-trees-stop-flickering/flicker-50.jpg "The woods path at 50 % upscale with wind, standing still. Top: before. Bottom: after. Red marks flickering pixels in the far canopy and the trunks against the sky.")

![The same view at native resolution](/images/2026-11-06-far-trees-stop-flickering/flicker-native.jpg "The same view at native resolution. Top: before, with many red pixels along the far trunks and leaves. Bottom: after, with only a few.")

The measurements are the share of side-band pixels that reverse by more than 8/255 while standing still, with grain off.

| | Before | After |
|---|---|---|
| Native, wind | 1.887 % | 0.316 % |
| Native, time frozen | 1.176 % | 0.318 % |
| 50 % upscale (my usual scale), wind | 0.905 % | 0.352 % |
| Native, without the thin-feature rule | not measured | 0.698 % |

With the wind on, native now flickers no more than with time frozen, so the wind is no longer a cause. The last row shows what the thin-feature rule contributes by itself. Without it, the double-precision fix alone leaves 0.698 %.

The sky change is small in the main woods, which shows little skyline. `path_slice`, with its open sides, shows it most.

## Checks

- **Tests.** All 125 tests pass. I added two. `TaaTests` checks that the double reprojection matches the float one for a moving camera, and that a still camera 28 m from the origin reprojects by under 0.001 px. `EntitySceneTests` checks that the horizon fields round-trip through save and load.
- **Walking.** The woods walk at native has 13.50 % reversals with the new TAA and 13.50 % with the old one. The new rule only acts when the camera is still.
- **Frame spikes.** `Check-FrameSpikes` on the woods had one 20 ms frame on its first run and failed. The second run passed: worst frame 12.3 ms, mean 10.0 ms, no spikes.
- **Benches** at 2560 by 1440, mean GPU frame, before and after:

| Scene | 67 % | Native |
|---|---|---|
| Hallway | 2.58 to 2.52 ms | 4.09 to 4.10 ms |
| House | 2.39 to 2.40 ms | 3.81 to 3.87 ms |
| Kitchen | 2.16 to 2.17 ms | 3.33 to 3.38 ms |
| Woods | 6.40 to 5.68 ms | 9.64 to 8.23 ms |

At native, TAA costs about 0.03 ms more, from four extra history taps. The drop in the woods is mostly run-to-run noise plus the dimmer skyline.

## A lesson for the tools

The engine reads its shaders from the source tree under the working directory, not from the build folder's copy. Two of my experiments edited the copy and measured nothing. Different shader hashes with identical numbers was the sign that the edits had not been loaded.

## Open issues

- The few pixels that still reverse are scattered leaf edges and the lamp at the gate.
- The horizon dimming changes how the woods look, and I need to judge it in the woods scene itself. It is one field to change back: `sky.horizonDrawn` at 1 turns it off.
