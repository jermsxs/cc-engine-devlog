---
title: Auditing graphics settings, and fixing a camera that refocused
date: 2026-11-06
order: 2
summary: Checking each setting alone exposed a lens zoom, over-sharp centres, hazy bloom and a dead texture setting; a still camera then stopped refocusing.
topics: image, performance
cover: /images/2026-11-06-settings-audit-and-standing-still/lens-framing-before-after.jpg
---

After [a first sweep of the upscaler](/posts/2026-11-06-upscaler-sweep-and-edge-smear/), I still had observations that no single cause explained. Switching lens distortion on and off zoomed the picture. The look of a sharp centre and blurry edges had come back. Bloom seemed to haze the picture. Instead of fixing these one by one, I toggled every setting on its own and measured it. The audit found five faults. Then I turned to a separate problem: after the camera stopped, the picture sharpened, softened again and moved slightly, like a lens hunting for focus.

> **In short**
>
> - **Goal:** every graphics setting does what its menu line says, and a still camera gives a still picture.
> - **Approach:** toggle each setting alone, measure luma and sharpness separately for the centre and the edges, and for the still camera measure image shift and sharpness frame by frame.
> - **What worked:** a wider field of view to absorb lens cropping, a sharpening boost that follows measurement, and a history cap that follows the render scale.
> - **What did not:** the still-camera sharpness drift is treated, not explained: a longer history ends up softer, and I do not know why.
> - **Result:** the lens no longer crops the frame, the 50 % centre no longer exceeds native sharpness, and a stopped camera reaches 0.00 px of shift within 10 frames.

![The woods path start with lens distortion on, before and after](/images/2026-11-06-settings-audit-and-standing-still/lens-framing-before-after.jpg "Woods path start. Top: before, with the lens on and the frame cropped by 2.8 %. Bottom: after, with the authored framing and the lighter bloom described below.")

## How I audited

I toggled each setting by itself in a woods test scene at 1600 by 900. For each run I measured luma and sharpness (gradient energy) separately for the centre of the frame, where the radius from the screen centre is under 0.35, and for the edges, where it is over 0.75. A gap between those two regions is what I had seen as a focused centre and blurry edges.

## Lens distortion changed the framing

> **Background: why a lens effect zooms.** Barrel distortion bends straight lines outward, like a wide camera lens. The post-process pass implements it as a lookup: each output pixel reads from a source position a little further from or closer to the centre, depending on the radius. Near the edges the source lies beyond the frame, where there is no data. To avoid reading past the border, the pass scales the image about its centre so that the most extreme lookup stays inside. The price is a crop, and the picture is magnified by the same factor.

My pass scales by `1 + 2k`, where `k` is the distortion strength. At the woods' strength of 0.014 that is 2.8 %, and a little more with the margin for chromatic aberration. With the scene drawn at its authored field of view, switching the lens on cropped the frame by that much, which was the zoom I had seen.

The fix is an overscan. While lens distortion is above zero, the scene is drawn with a wider vertical field of view, `tan(fov / 2)` times the reciprocal of the lens scale, so that the part the post pass crops is already in the render. The centre keeps the authored framing and only the edges bend. The cascades, clusters, fog, leaf detail and texture detail all use the wider view. Every scene that uses lens distortion changes framing a little, which accounts for most of the image differences in my comparisons.

## The sharp centre came from the sharpening boost

An upscaler leaves a little softness, so the sharpening must be matched to it. Too much pushes regions that were already sharp past native, while regions the lens or the content keep soft stay behind, and the picture looks focused in one area and blurred in another.

I measured the unsharpened image against native for the centre and for the edges.

| Render scale | Unsharpened centre / edges vs native |
|---|---|
| 77 % | 0.91 / 0.91 |
| 67 % | 0.90 / 0.88 |
| 50 % | 0.98 / 0.86 |

At 50 % the centre is already 0.98 of native before any sharpening, yet I applied a boost of 1.6 times on top of Sharpness High. It lifted the centre past native. The edges stayed behind, because the lens softens them and because they hold thin canopy against bright sky, rendered with a quarter of the pixels. The boost is now 1.4 times at 67 % and above and falls to 1.0 at 50 %. About 0.87 of native sharpness remains at the edges at 50 %, which I treat as a limit of the method.

## Bloom was set too strong for the sky

Bloom takes the pixels above a brightness threshold, blurs them widely and adds the blur back, scaled by a strength. In a dark scene with a very bright sky, a low threshold lets the entire sky feed the blur, and its glow spreads over whatever is in front of it. That lowers contrast and looks like haze.

The woods had strength 0.1 and threshold 2. The sky behind the canopy at the sides of the screen is far above 2, so its glow veiled the trees there, while the centre, which looks down the darker path, had none. That doubled the sharp-centre look. This was a matter of the scene's values and not a renderer fault. I set the woods to strength 0.05 and threshold 4. Edge luma went from 0.173 to 0.163 and edge sharpness from 64.9 to 67.9, and the lamps and the low sun still bloom, since they are much brighter than 4.

![Bloom 0.1 with threshold 2, and 0.05 with threshold 4](/images/2026-11-06-settings-audit-and-standing-still/bloom-before-after.jpg "A woods test scene. Top: bloom strength 0.1 with threshold 2, where the sky's glow veils the trees at the sides. Bottom: strength 0.05 with threshold 4.")

## Texture quality did nothing

The Textures setting scaled the pixels per metre that texture streaming asked for. Most surfaces near the camera are already magnified, with fewer texels than pixels, so a smaller request still rounded to mip 0, the finest level. Low looked the same as High and used the same memory.

Quality is now a mip bias applied after the screen's request: Medium is one level coarser and Low two. Lowering the setting drops the mips already held at once, instead of waiting for memory pressure.

![The near ground at Textures High, Medium and Low](/images/2026-11-06-settings-audit-and-standing-still/textures-high-medium-low.jpg "The near ground of the woods path, left to right: Textures High, Medium and Low. Fine relief and grain in the soil are lost step by step.")

## A flashlight flare found by the benchmarks

One outlier showed up in the benchmarks. In the house, the nursery pose at render scale 0.67 lost its flashlight beam, while 0.5, 0.6, 0.77, 0.9 and 1.0 were fine. The flashlight's bounce light is built from the mean colour of a disc around the screen centre, and at that pose the centre sits on a room corner. On some jitter phases one or two pixels there read something far brighter, the moonlit outside seen through the wall seam. Among about 200 samples that swung the mean to 50 times the wall's light, the flaring bounce lowered the exposure, and the beam read at a third of its brightness. Each sample is now weighted by `1 / (1 + luminance)`, the weighting that Brian Karis described for bloom downsampling, so a few hot pixels cannot dominate. The nursery at 0.67 now matches 0.6.

![The nursery at 0.67, before and after the fix](/images/2026-11-06-settings-audit-and-standing-still/nursery-bounce-before-after.jpg "The house nursery at render scale 0.67. Top: the bounce light flares and the flashlight beam is gone from the floor. Bottom: after the fix, the beam is back.")

The other settings, occlusion, volumetrics, reflections, meshes and shadows, behaved as their menu lines say.

## A still camera that appeared to refocus

After standing still for a moment, the picture sharpened, softened again, and the screen moved and shook slightly. A still camera must give a still picture. This had four causes, and three of them were not in the renderer.

I walked 200 frames and then stood still for 240 frames at a fixed 60 Hz step, at 1280 by 720 with my settings (Performance 50 %, sharpness High, grain on). For every frame I measured the global shift against the previous frame by phase correlation, which detects the screen moving, and the sharpness. Then I turned each setting off in turn, and froze time, to isolate the cause.

### Three causes were movement

1. **The body crept on.** Walking speed eased toward zero by `exp(-acceleration * dt)`, and an exponential never reaches zero, so the view crept a millimetre or less a frame for most of a second. With no input the body now stops outright below 0.03 m/s.
2. **The head bobbed after stopping.** The bob's phase ran on at full rate while its weight faded, so the head bobbed once or twice more, by up to 1.2 cm. The phase now advances only as far as the bob is on, and the head eases straight back to rest.
3. **The view drifted on a slope.** A spring carries the view over steps. It chased the feet, so on a slope it trailed them by 4 cm on the woods path, and after the stop it caught up with half a second of drift. The spring now follows the slope of the ground over the last half metre walked, for slopes up to 0.3 only, so stair risers are left alone. On stairs the up ripple is 0.34 cm (0.31 before), the down ripple 0.85 cm (0.73) and the jolt 0.11 m/s, against a limit of 0.25.

### The fourth cause: the anti-aliasing pulled focus twice

> **Background: why a temporal resolve can look like focusing.** While the camera moves, the resolve gives the current frame a high weight, so that moving detail does not smear. While the camera is still, it uses a low weight, so the history accumulates many jittered samples and the picture becomes sharp and smooth. A cap limits how many frames each pixel averages. If the weights change abruptly when the camera stops, or the cap lets the history grow for seconds, the sharpness changes over time with no change in the scene. To a viewer that looks like a lens hunting for focus.

- **The weights jumped.** On the frame the camera stopped, both resolves switched from the moving weights to the still ones: the current frame's weight went from 0.35 to 0.1, and from 0.35 to 0.025 on hard edges. The picture fell back on the softer history and rebuilt detail over half a second. The camera's motion value is now held and faded with a time constant of 0.1 s, so the weights glide.
- **The history at 50 % kept growing.** At 50 %, a frame brings an output pixel only about a quarter of a sample, so TAA's cap of 10 frames, or 40 on edges, took 90 to 350 frames of real time to fill. The picture came sharp half a second after the stop and then went about a quarter softer over two seconds. Grain, sharpening, the lens and wind had no effect, and native resolution did not show it. The cap is now `16 * ratio^2`, which is 4 at 50 % and 9 at 75 %, the same number of frames of real information at every scale.

Sharpness is gradient energy. Peak is the maximum in the first second, and later is the mean over seconds 2 to 4.

| | Peak | Later (mean, swing) | Frame-to-frame noise |
|---|---|---|---|
| Before | 539 | 410 (-24 %), +-3.3 % | 2.08 |
| After | 541 | 506 (-7 %), +-4.6 % | 2.30 |
| Native (grain off) | 582 | 578, +-0.6 % | 2.25 |

After the stop, the image shift falls to 0.00 px within 10 frames and stays there, and the eye settles with about 0.35 mm of overshoot. A test walks for 2 s, lets go, and waits 0.6 s. Over the next 60 frames the feet must not move and the eyes must not reverse. It fails on the old controller. Walking is unchanged.

## Results

The benchmarks show no measurable cost. At 2560 by 1440 the mean GPU frame changed from 9.73 to 9.64 ms in the woods at native, and from 6.45 to 6.40 ms at 67 %. The other scenes came out up to 0.18 ms lower, which is within run-to-run noise.

Two limits remain. At 50 %, a still picture swings about 5 % in sharpness over each 32-frame jitter cycle, a little more than the 3 % before the cap, which I accepted in exchange for not going soft. And I do not fully understand why a longer history ends up softer rather than sharper at 50 %: zeroed motion, a narrower sample footprint and a flipped jitter sign each changed nothing, so the cap treats the symptom and not the cause.
