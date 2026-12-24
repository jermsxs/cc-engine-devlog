---
title: Why distant trees flickered: a double-precision reprojection fix
date: 2026-11-06
order: 3
summary: Far trunks against bright sky flickered with the camera still. A 0.06 px reprojection error from single-precision matrices was the cause.
topics: image, outdoors
cover: /images/2026-11-06-far-trees-stop-flickering/flicker-native.jpg
---

In the woods, the light coming through the distant trees at the sides of the screen flickered while the camera stood still. I guessed the wind, since the leaves move. The real cause was a rounding error in a matrix, 0.06 of a pixel in size, that made the anti-aliasing believe the camera was moving. Finding it took measurement, because the camera itself was standing still to within a micron.

> **In short**
>
> - **Goal:** a still camera gives a still picture in the far canopy.
> - **Approach:** measure flicker as a count of pixels that reverse brightness, remove one suspect at a time, and rebuild the reprojection in double precision.
> - **What worked:** double-precision reprojection, then applying the upscaler's thin-feature rule to native anti-aliasing.
> - **What did not:** keeping history where the scene looked unchanged, dropping wind motion and showing history only all failed, because the resolve already believed the camera moved.
> - **Result:** at native resolution with wind, flicker in the side band fell from 1.887 % to 0.316 % of pixels.

![Pixels that flicker at native resolution](/images/2026-11-06-far-trees-stop-flickering/flicker-native.jpg "The woods path at native resolution, standing still. Top: before, with many red pixels along the far trunks and leaves. Bottom: after, with only a few.")

## Measuring flicker

A flicker lasts a frame at a time, so I measured it instead of judging by eye. The test walks for 200 frames and then stands still for 240 frames at a fixed 60 Hz step, at 1280 by 720. For every pixel I count how often it reverses: it changes by more than 8/255 in one direction and then by more than 8/255 back on the next frame. I counted this over the side band, the outer quarters of the screen from 1/8 to 9/16 of the way down, where the sky light comes in. A red map marks pixels that reverse in at least a fifth of the frames.

## Why distant foliage is prone to it

> **Background: undersampling.** A render takes one sample per pixel, at one point inside it. A distant twig, or a gap of sky between far leaves, is thinner than a pixel. Whether the sample lands on the twig or on the sky depends on exactly where inside the pixel it falls, and a tiny change in the camera position flips the pixel between dark and bright. This aliasing is strongest where thin dark objects stand against a bright background, such as trunks in front of sky.
>
> Temporal anti-aliasing (TAA) moves the sample position a little each frame and averages the results in a history, so a thin twig that only some positions hit becomes a stable grey. That needs two things: the history must be reprojected, and it must not be rejected too eagerly.

> **Background: reprojection and history rejection.** To reproject, the resolve takes a pixel's depth and rebuilds its world position by multiplying the screen position by the inverse of the view-projection matrix. It then transforms that position with the previous frame's matrix to find where the same point was last frame, and reads the history there. With a still camera, the two positions are the same.
>
> History rejection protects against ghosting. The history colour is clamped to the range of colours in the current frame's neighbourhood. For a thin feature this is damaging: in a jitter phase that misses a twig, the neighbourhood holds only sky, and the clamp wipes the twig from the history, so the pixel flips each time the phase changes.

Far foliage is the worst case for both. It is thin, it has bright sky behind it, and a sub-pixel error in reprojection moves the history by a visible amount, because contrast at every edge is high.

## Experiments

With TAA off, the picture barely flickered, wind included: 0.006 % of side-band pixels. So the flicker came from the anti-aliasing and not from the scene. I then removed one thing at a time.

- Keeping the history whenever the scene looked unchanged did not help.
- Dropping the wind's motion did not help.
- Showing only the history, with no new frame mixed in, still flickered.
- Only forcing the motion to zero stopped it. So the resolve believed the camera was moving.

A log of the camera showed it standing still to within a micron. The reprojection, however, measured 0.06 px of camera motion in every frame.

## The cause: single precision

The reprojection inverted the single-precision product of the view and projection matrices. A 32-bit float holds about seven significant decimal digits. My projection has its near plane at 0.05 m and its far plane at 300 m, and in this scene the camera is 28 m from the origin. Multiplying and inverting matrices with those ranges leaves little precision in the result. The resolve read its history 0.06 px from the right place in every frame, and the error changed pattern as the body drifted by a micron, so it was not a constant offset that the history could absorb.

At the edge of a trunk against bright sky, 0.06 px is enough. The pixel there is a blend of dark bark and bright sky, and reading the history a little to one side swung it by 15 to 70 levels every other frame.

## Three changes

1. **Reprojection in double precision.** I build it from this frame's and last frame's view and projection matrices, kept apart, instead of a single-precision product. A still camera now reprojects by 0.0000 px. Both resolves use it, native TAA and the upscaler, and so does the settle I describe in [the post on standing still](/posts/2026-11-06-settings-audit-and-standing-still/).
2. **Native TAA uses the upscaler's thin-feature rule.** Where nothing moves and the history's local brightness agrees with this frame's, the history is kept and not clipped. This rule came from the upscaler work, which [the thin features post](/posts/2026-11-05-thin-features-and-dynamic-resolution/) describes. A sky gap thinner than a pixel, seen by only some jitter phases, now survives the frames that miss it, and this halves what the first change leaves. Lightning and the flashlight still clip at once.
3. **The drawn sky dims toward the horizon.** A new scene field, the horizon brightness, is 0.2 at the horizon and rises to full brightness over 40 degrees of elevation. The misty sky is brightest around the skyline, so every gap between far trunks glowed. Now the visible light comes from overhead, which matches the sun and upper sky I want. The bake, the ambient light and the reflections still see the whole sky. I set it on both woods scenes in the editor.

## Results

The first picture shows the 50 % upscale with wind, the scale I normally use, and the second shows native resolution. In both, the top half is before and the bottom half is after.

![Flicker at 50 % upscale with wind](/images/2026-11-06-far-trees-stop-flickering/flicker-50.jpg "The woods path at 50 % upscale with wind, standing still. Top: before. Bottom: after. Red marks flickering pixels in the far canopy and the trunks against the sky.")

The measurements are the share of side-band pixels that reverse by more than 8/255 while standing still, with grain off.

| | Before | After |
|---|---|---|
| Native, wind | 1.887 % | 0.316 % |
| Native, time frozen | 1.176 % | 0.318 % |
| 50 % upscale (my usual scale), wind | 0.905 % | 0.352 % |
| Native, without the thin-feature rule | not measured | 0.698 % |

With wind on, native now flickers no more than with time frozen, so wind is no longer a cause. The last row shows what the thin-feature rule adds: without it, the double-precision fix alone leaves 0.698 %.

Walking is unchanged. The woods walk at native has 13.50 % reversals with the new TAA and with the old one, because the new rule acts only when the camera is still. At native, TAA costs about 0.03 ms more, for four extra history samples.

| Mean GPU frame, 2560 by 1440 | 67 % | Native |
|---|---|---|
| Hallway | 2.58 to 2.52 ms | 4.09 to 4.10 ms |
| House | 2.39 to 2.40 ms | 3.81 to 3.87 ms |
| Kitchen | 2.16 to 2.17 ms | 3.33 to 3.38 ms |
| Woods | 6.40 to 5.68 ms | 9.64 to 8.23 ms |

The drop in the woods is mostly run-to-run noise plus the dimmer skyline. A test confirms that the double reprojection matches the float one for a moving camera, and that a still camera 28 m from the origin reprojects by under 0.001 px.

One practical trap cost me two experiments. The engine reads its shaders from the source tree under the working directory, not from the build folder's copy, so edits to the copy measured nothing. Different shader hashes with identical numbers was the sign that an edit had not been loaded.

The few pixels that still reverse are scattered leaf edges and the lamp at the gate. The horizon dimming changes how the woods look, so I still need to judge it in the woods scene itself. Setting the field to 1 turns it off.
