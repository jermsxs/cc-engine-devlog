---
title: Auditing every graphics setting, and a still camera that refocused
date: 2026-11-06
order: 2
summary: I checked each setting on its own and fixed lens zoom, over-sharp centres, bloom, texture quality and a flashlight flare, then removed the focus pull and shake that appeared when the camera stood still.
tags: renderer, post-processing
cover: /images/2026-11-06-settings-audit-and-standing-still/lens-framing-before-after.jpg
---

After the sweep described in [the previous post](/posts/2026-11-06-upscaler-sweep-and-edge-smear/), I still had reports that I could not explain with a single cause. Switching lens distortion on and off zoomed the picture. The sharp-centre, blurry-edges look had come back. Bloom looked too strong and seemed to haze the picture. I decided to check every setting on its own and measure it, instead of fixing the reports one by one. The audit found five problems, the last of them a flare in the flashlight light. After that I turned to a separate problem: after the camera stopped, the picture sharpened, softened again and moved slightly, like a camera trying to focus.

## How I audited the settings

I toggled each setting by itself in `path_slice`, a woods scene, at 1600 by 900, with my own settings loaded through `--graphics-file`. For each run I measured luma and sharpness (gradient energy) separately for the centre of the frame, where the radius from the screen centre is under 0.35, and for the edges, where it is over 0.75. A difference between those two regions is what I saw as "focused centre, blurry edges".

## Lens distortion changed the framing

> **Background: lens distortion and why it zooms.** Barrel distortion bends straight lines outward, like a wide camera lens. The post-process pass implements it as a lookup. For each output pixel it computes a source position that is a little closer to or further from the centre, depending on the radius. For barrel distortion, pixels near the edge sample from positions further out than themselves, so the image content at the corners comes from beyond the frame. The frame has no data there. To avoid reading past the border, the pass scales the image about its centre so that the most extreme lookup stays inside the frame. The price is a crop: the picture is magnified by the same factor.

My pass does this scale by `1 + 2k`, where `k` is the distortion strength. At the woods' strength of 0.014 that is 2.8 %, and a little more with the margin for chromatic aberration. When the scene was drawn at its authored field of view, switching the lens on cropped 2.8 % of the frame. That was the zoom I had seen.

The fix is an overscan on the camera. While lens distortion is above zero, I draw the scene with a wider field of view, so that the part the post pass crops is already in the render. The code widens the vertical field of view with `tan(fov / 2) * overscan`, where the overscan is the reciprocal of the lens scale. The centre keeps the authored framing and only the edges bend. The cascades, clusters, fog rays, leaf detail and texture detail all use the widened view, so they cover what is drawn.

![The woods path start with lens distortion on, before and after](/images/2026-11-06-settings-audit-and-standing-still/lens-framing-before-after.jpg "Woods path start. Top: before, with the lens on and the frame cropped by 2.8 %. Bottom: after, with the authored framing and the lighter bloom described below.")

Every scene that uses lens distortion changes framing a little with this fix. That accounts for most of the image differences in my before and after comparisons.

## The sharp centre came from the sharpening boost

> **Background: sharpening and what it can and cannot fix.** A sharpening filter adds back the difference between a pixel and a blurred copy of its neighbourhood. A temporal upscaler needs some, because accumulating several jittered frames blurs fine detail a little. The sharpening amount has to be matched to how much softness the upscaler really leaves. Too little leaves the picture soft. Too much pushes the regions that were already sharp past native sharpness, while regions that the lens or the content keep soft stay behind, and the picture looks focused in one area and blurred in another.

I measured the unsharpened image against native for the centre and for the edges, with the thin-feature rule already in.

| Render scale | Unsharpened centre / edges vs native |
|---|---|
| 77 % | 0.91 / 0.91 |
| 67 % | 0.90 / 0.88 |
| 50 % | 0.98 / 0.86 |

At 50 % the centre is already 0.98 of native before any sharpening. The boost I had applied at 50 % was 1.6 times, on top of Sharpness High. It lifted the centre beyond native. The edges stayed behind, because the lens distortion softens them and because they hold thin canopy against bright sky, rendered with a quarter of the pixels. That is the effect I had seen.

The boost now follows the table. It is 1.4 times at 67 % and above, and it falls to 1.0 at 50 %. What remains at 50 % is about 0.87 of native sharpness at the edges. I treat that as a limit of the method and not as a fault: thin canopy against bright sky is hard to resolve with a quarter of the samples.

## Bloom was set too strong for the sky

> **Background: bloom threshold and strength.** Bloom takes the pixels above a brightness threshold, blurs them widely and adds the blur back, scaled by a strength. The threshold decides what glows. Anything over it feeds the blur. The strength decides how much of the blur is added. In a dark scene with a very bright sky, a low threshold lets the entire sky through, and its glow spreads over whatever is in front of it. That reduces contrast and looks like haze.

The woods had strength 0.1 and threshold 2. The sky behind the canopy at the sides of the screen is far above 2, so its glow veiled the trees there. In the centre, which looks down the darker path, there was no glow. That doubled the sharp-centre look: the edges were hazed and the centre was clean.

This was a matter of the scene's values and not a renderer bug. I set the woods and `path_slice` to strength 0.05 and threshold 4. In the render I captured through the editor's MCP tools, the edge luma went from 0.173 to 0.163 and the edge sharpness from 64.9 to 67.9. The lamps and the low sun still bloom, since they are much brighter than 4.

![path_slice with bloom 0.1 and threshold 2, and with 0.05 and threshold 4](/images/2026-11-06-settings-audit-and-standing-still/bloom-before-after.jpg "path_slice. Top: bloom strength 0.1 with threshold 2, where the sky's glow veils the trees at the sides. Bottom: strength 0.05 with threshold 4.")

## Texture quality did nothing

> **Background: mip levels and texture streaming.** A texture is stored as a chain of mip levels. Each level has half the width and height of the one before. A surface that is far away or small on screen covers fewer pixels than the texture has texels, so the GPU samples a coarser level. That is cheaper to read and avoids shimmering. A streaming system uses the same idea to decide what to keep in memory. It estimates how many texels land on each screen pixel, and it loads only the mips that screen will use. Coarser mips are small, so loading fewer fine ones saves memory. A mip bias shifts the choice coarser or finer. Upscalers use it too: a frame rendered at a lower resolution samples textures as if the screen were smaller, so some pipelines apply a negative bias to keep texture detail that the output resolution can still show.

My Textures setting scaled the pixels per metre that streaming asked for by a quarter at Low. Most surfaces near the camera are already magnified: they have fewer texels than pixels. For those, a smaller request still rounded to mip 0, the finest level. Low looked the same as High and weighed the same.

Quality is now a mip bias applied after the screen's request: Medium is one mip coarser, Low two. In code, the bias is `-log2(textureDetailScale)`, rounded to a whole level. Lowering the setting drops the mips already held at once, instead of waiting for budget pressure. A new test, `TestQualityBiasOnMagnifiedSurfaces`, covers the magnified case.

![The near ground at Textures High, Medium and Low](/images/2026-11-06-settings-audit-and-standing-still/textures-high-medium-low.jpg "The near ground of the woods path, left to right: Textures High, Medium and Low. Fine relief and grain in the soil are lost step by step.")

## A flashlight flare found by the benches

The before and after benches showed one outlier. In the house, the nursery pose at render scale 0.67 lost its flashlight beam. The scales 0.5, 0.6, 0.77, 0.9 and 1.0 were all fine.

> **Background: Karis averaging.** Averaging pixels of very different brightness is unstable. One pixel that is 50 times brighter than the rest dominates the mean, because brightness is linear light. The remedy that Brian Karis described for bloom downsampling is to weight each sample by `1 / (1 + luminance)` before averaging. A bright sample then counts for less, so a few hot pixels cannot dominate, while ordinary samples keep nearly equal weight.

The flashlight's bounce light is built from the mean colour of a disc around the screen centre. In that pose the centre sits on the room's corner. On some jitter phases, one or two pixels there read something far brighter: the moonlit outside, seen through the seam of the wall. Among about 200 samples, that swung the mean to 50 times the wall's light every few frames. The flaring bounce light then lowered the exposure, and the beam's pool read at a third of its brightness. The overscan only moved the pixels enough to hit the seam at 0.67. Spikes were in the 0.6 readings too.

Each sample is now weighted with `1 / (1 + luminance)`. All readings are normal at both scales, and the nursery at 0.67 now matches 0.6.

![The nursery at 0.67, before and after the flashlight bounce fix](/images/2026-11-06-settings-audit-and-standing-still/nursery-bounce-before-after.jpg "The house nursery at render scale 0.67. Top: the bounce light flares and the flashlight beam is gone from the floor. Bottom: after the fix, the beam is back.")

## The rest of the audit

- Chromatic aberration: its 2 times difference at 50 % comes from the sub-pixel reframing of its margin.
- AO, volumetrics, reflections, meshes and shadows behave as their menu lines say.
- The options menu does not reset the upscaler's history, and nothing needed it to.
- The Escape mouse report is still not reproduced.

All 125 tests pass. Benches before and after, mean GPU frame over the poses at 2560 by 1440:

| Scene | Native | 67 % |
|---|---|---|
| Woods | 9.84 to 9.73 ms (-1.1 %) | 6.51 to 6.45 (-0.9 %) |
| Hallway | 4.09 to 4.12 (+0.7 %) | 2.56 to 2.58 (+0.6 %) |
| House | 3.97 to 3.99 (+0.5 %) | 2.43 to 2.47 (+1.4 %) |
| Kitchen | 3.38 to 3.45 (+2.2 %) | 2.17 to 2.19 (+1.0 %) |

For the hallway and house at 67 %, one run read +4 % in the opaque pass. The rerun shown is within noise. The first `Check-FrameSpikes` run on the woods, straight after the benches, failed with 11 spikes in two clusters while a browser and a chat application were busy. The next two passed with no spikes and means of 9.95 and 10.38 ms.

## A still camera that appeared to refocus

I treat this separately from the audit, because it had four causes and three of them were not in the renderer. After standing still for a moment, the picture sharpened, softened again, and the screen moved and shook slightly. I decided that a still camera must give a still picture.

### How I measured it

I used `path_slice` at 1280 by 720 with my settings (Performance 50 %, sharpness High, grain on). The test walks 200 frames and then stands still for 240 frames at a fixed 60 Hz step (`--fixed-dt`). For each frame I measured two things. The first is the global shift against the previous frame, by phase correlation, which detects the screen moving. The second is sharpness. Then I turned each setting off in turn, and froze time, to isolate the cause. A temporary log tracked the eye position frame by frame, and I removed it afterwards.

### Three causes were movement

1. **The body crept on.** Walking speed eased toward zero by `exp(-acceleration * dt)`, and an exponential never reaches zero. The view crept a millimetre or less a frame for most of a second. With no input, the body now stops outright below 0.03 m/s (`StopSpeed`).
2. **The head bobbed after stopping.** The bob's phase ran on at full rate while its weight faded, so the head bobbed once or twice more, by up to 1.2 cm. The phase now advances only as far as the bob is on, and the head eases straight back to rest.
3. **The view drifted after stopping on a slope.** A spring carries the view over steps. It chased the feet, so on a slope it trailed them by `2 * climb / omega`, which is 4 cm on the woods path. After the stop it caught up, which produced half a second of drift up or down. The spring now follows the ground's slope, averaged over the last half metre walked and only for slopes up to 0.3, so stair risers are left alone, times the speed. The climb it follows ends the moment the body stops. For stairs, the up ripple is 0.34 cm (0.31 before), the down ripple 0.85 cm (0.73) and the jolt 0.11 m/s, against a limit of 0.25.

### The fourth cause: the anti-aliasing pulled focus, twice

> **Background: why a temporal resolve can look like focusing.** A temporal resolve blends the current frame into a history with a weight. While the camera moves, it uses a high weight for the current frame, so that moving detail does not smear. While the camera is still, it uses a low weight, so the history accumulates many jittered samples and the image becomes sharp and smooth. Each pixel therefore has a number of frames that it averages, which a cap limits. If the weights change abruptly at the moment the camera stops, or if the cap lets the history grow for seconds, the sharpness of the picture changes over time with no change in the scene. To a viewer that looks like a lens hunting for focus.

There were two separate effects.

- **The weights jumped.** The frame the camera stopped, both resolves switched from the moving weights to the still ones. The current frame's weight went from 0.35 to 0.1, and from 0.35 to 0.025 on hard edges. The picture fell back on the softer history and then built detail again over half a second. I added a settle. It holds the camera's motion value and fades it with a time constant of 0.1 s, so the weights glide.
- **The history at 50 % kept growing.** A frame brings an output pixel only about a quarter of a sample at 50 %. TAA's cap of 10 frames, or 40 on edges, therefore took 90 to 350 frames of real time to fill. The picture came sharp half a second after the stop and then went about a quarter softer over the next two seconds. Neither grain, sharpening, the lens nor wind caused it. Each one off, and time frozen, changed nothing, and native resolution did not show it. The cap is now `16 * ratio^2`, which is 4 at 50 % and 9 at 75 %. It keeps the same number of frames at every scale.

### Results

Sharpness is measured as gradient energy. Peak is the maximum in the first second. Later is the mean over seconds 2 to 4, with its swing and the frame-to-frame noise.

| | Peak | Later (mean, swing) | Frame-to-frame noise |
|---|---|---|---|
| Before | 539 | 410 (-24 %), +-3.3 % | 2.08 |
| After | 541 | 506 (-7 %), +-4.6 % | 2.30 |
| Native (grain off) | 582 | 578, +-0.6 % | 2.25 |
| 77 % before to after (grain off) | 567 to 567 | 525 to 538 | 1.21 to 1.22 |

On the camera side, the image shift against the previous frame falls to 0.00 px within 10 frames after the stop and stays there. The eye settles with about 0.35 mm of overshoot. A new test in `PlayerPhysicsTests` walks for 2 s, lets go, and waits 0.6 s. Over the next 60 frames the feet must not move and the eyes must not reverse. It fails on the old controller.

Walking is unchanged. Reversals at 50 % went from 9.309 % to 9.309 %, because the cap only binds when standing still. On the native path the settle changes reversals from 13.09 % to 13.21 %.

The change has no measurable cost. Benches at 2560 by 1440, mean GPU frame, before and after:

| Scene | Native | 67 % |
|---|---|---|
| Woods | 9.73 to 9.64 ms | 6.45 to 6.40 |
| Hallway | 4.12 to 4.09 | 2.68 to 2.58 |
| House | 3.99 to 3.81 | 2.53 to 2.39 |
| Kitchen | 3.45 to 3.33 | 2.19 to 2.16 |

Resolve time is unchanged at 0.32 to 0.35 ms. All 125 tests pass. The `Check-FrameSpikes` woods walk shows no spikes, with a mean of 9.97 ms and a worst frame of 11.70 ms.

## Open issues

- At 50 % a still picture swings about 5 % in sharpness over each 32-frame jitter cycle, which is half a second. That is a little more than before the cap (3 %). I accepted it in exchange for not going soft.
- I do not fully understand why a longer history ends up softer rather than sharper at 50 %. Zeroed motion, a narrower sample footprint and a flipped jitter sign each changed nothing. The cap treats the symptom and not the cause.
- Sky edges still shimmer by about 1/255 from the jitter. That is inherent to TAA.
