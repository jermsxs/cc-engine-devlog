---
title: Far leaves, walking noise and the cost of history weight
date: 2026-11-07
order: 1
summary: Four fixes to temporal accumulation in the woods, and the trade-off between history weight, ghosting and blur that each of them sat on.
tags: renderer, post-processing, foliage
cover: /images/2026-11-07-far-leaves-in-motion/moving-perf.jpg
---

The day before, I had found and fixed the cause of the far-canopy flicker, a reprojection that lost precision at 28 m from the origin (see [the far-canopy fix](/posts/2026-11-06-far-trees-stop-flickering/)). The camera was then steady, but the picture still had three faults in the woods. On the performance settings the far leaves looked thin and grainy while standing still. They also thinned out during a slow pan and darkened again when the camera stopped. And walking made everything around the player noisy, then, after my first fix for that, hazy.

All four fixes were changes to one thing: how much of the previous frames the picture keeps, and what that keeps or loses. This post describes them in order, with the concept that links them first.

## Background: history weight is a trade between noise and blur

> **Background: what the history weight decides.** A temporal resolve, such as TAA or my own upscaler (described in [the temporal upscaler post](/posts/2026-11-05-temporal-upscaler/)), builds each frame as a blend of two things: the current frame, which has one jittered sample per pixel (or fewer, when upscaling), and a history of earlier frames reprojected to this frame's pixel positions.
>
> ```
> result = lerp(history, current, currentWeight)
> ```
>
> The current weight is small, around 0.1 when the camera is still. Each frame then contributes a little, and the result is an average over roughly twenty frames. That average is what removes aliasing: a leaf edge that is covered in a third of the jitter positions converges to a third coverage.
>
> A high current weight shows mostly the single new sample. The picture follows motion exactly and shows no ghost, but it also shows the sample's own aliasing, which changes every frame because the jitter changes. That is crawl and shimmer. A low current weight averages that out, but the history is old. Where the scene has changed since, the old content shows as a ghost or trail.
>
> Two mechanisms protect against stale history. The first is the neighbourhood clip: the history colour is clamped to a box built from the current frame's 3 by 3 neighbourhood, centred on its mean and sized in standard deviations. A small box rejects history aggressively and avoids ghosts, but it also drags a correct history toward each frame's samples, which brings the noise back. A large box trusts the history more. The second mechanism is the current weight itself, which the engine raises when the camera moves.
>
> The result is that the weight, the box size and the rules about when to ignore them cannot be tuned independently. Every change in one direction costs something in the other, and each of the four fixes below moved along that line.

## How I measured: stills, a dolly and a comparison build

Measurements need to separate noise from real motion. The flicker count I used on the previous days, the share of pixels that change by more than 8/255 one way and then back the next frame, cannot tell them apart. On moving textured ground, pixels reverse whether or not anything is wrong. I used two methods.

**Standing still.** The camera stands still after a walk, for 120 frames in the `path_slice` view at 2560 by 1440, with the Performance preset and with Max. I count the pixels that reverse by more than 8/255 in the side band, where the sky shows through the canopy, and the pixels whose average change between frames is over 6/255.

**A dolly against converged stills.** I added a test camera, `--dolly=M`, which moves a frozen `--camera` forward at a steady speed. Every frame's pose is therefore known, so each moving frame can be compared with a fully converged still render of the same pose (time frozen, 1440p, woods, 1.4 m/s from the path start). Three numbers come out of it.

- **Error** is the plain difference from the still.
- **Detail** is the moving frame's local contrast divided by the still's. A value of 1.0 is as sharp as standing still.
- **Noise** is the part of each frame-to-frame change that no blur of the true change explains. A steady blur scores nothing, and shimmer and crawl score high.

## Far leaves that hold at every setting

On the performance settings, the far leaves looked very thin, blended into the sunlight, and looked static and grainy. Max did the same, to a lesser degree.

![Pixels that keep changing, shown in red, with the Performance preset and a still camera](/images/2026-11-07-far-leaves-in-motion/leaf-flicker-perf.jpg "Pixels that keep changing while the camera stands still, in red, with the Performance preset. Top: before. Bottom: after.")

I took the causes away one at a time. With time frozen, the numbers did not change, so the wind was not responsible. With only the history shown and no new frame, the picture was perfectly still, so the history itself was fine. The clip box was dragging it back to each frame's sample.

Every frame samples a slightly different spot inside each pixel. A far leaf thinner than a pixel is hit on some frames and missed on others. I had a thin-feature rule for this case, which keeps the history where nothing moves. It applied only when this frame's local brightness agreed with the history's to within 8%. In dense far canopy against the sky, the jitter swings that brightness by more than 8%. At 50% render scale each render sample covers four screen pixels, so every miss shows as a coarse grain. The phases that sample inside a pixel always clipped, so leaves faded toward the sky and returned, frame after frame.

The tolerance now also allows twice the history's own spread over its four taps. A leaf-and-sky mix that the history has already built up is not a change. I apply this only where it is safe, which I defined as either across a depth edge (a leaf against the trees or sky behind it) or more than 10 to 20 m away. Near continuous surfaces, such as pebbled ground under a sliding sun patch, keep the old clip. At 50% the upscaler also keeps the history on its inside phases in those places.

![Far leaves at Performance in three consecutive frames](/images/2026-11-07-far-leaves-in-motion/leaf-frames-perf.jpg "Far leaves at Performance, three frames in a row, magnified 2 times. Top: before. Bottom: after.")

| Side band, standing still, 1440p, wind on | Reversing before | Reversing after | Changing over 8/255 before | Changing over 8/255 after |
|---|---|---|---|---|
| Performance preset (50%) | 0.261% | 0.033% | 1.99% | 0.78% |
| Max (native) | 0.305% | 0.066% | 1.54% | 0.73% |

Variants I tried and rejected:

- Depth edges only, without the distance term, gave 0.081% at Max. Dense crowns, where all leaves are at one depth, kept flickering.
- Keeping the inside-phase clip everywhere in the upscaler gave 0.087% at Performance.
- Dropping the inside-phase clip everywhere gave 0.031%, but it carries a risk, described next. The version I kept drops the clip only where the new rule applies, and gave 0.033%.

The risk is the reason the inside-phase clip exists. Bright blocks once grew round the screen edges at 50% after hundreds of frames standing still. I stood still for 1,500 frames with the new rule and nothing grew. From frame 300 to 1800, 0.7% of pixels change either way, as before. Walking reversals are unchanged (Performance 9.904% before and after, Max 13.150% and 13.149%), so nothing smears in motion.

## Far leaves that keep their weight in motion

Standing still was now fine. But the far leaves still thinned out while the camera moved, and when it stopped they went back to being darker. The change at the stop looked wrong.

I measured it with `path_slice` at 1920 by 1080: 120 frames of walking, then a slow pan of 0.05 to 0.2 degrees a frame, then a stop and a settle. I compared the sharpness of the far-canopy band (its mean gradient) during the pan with the settled picture after the stop. I aligned the frames by hand to compare crops, because turn smoothing shifts the content.

### Why a slow pan blurs the history

When the camera moves, the history is read between its texels each frame, because the reprojected position almost never falls on a texel centre. A bilinear read averages four texels. My resolves use a clamped Catmull-Rom filter, which keeps more sharpness, but it still softens a little on each read. A slow pan brings little new information each frame, so a twig thinner than a pixel is re-read twenty or thirty times and blurs into the sky. When the camera stops, the reads land on texels again, and the jittered samples rebuild the twig dark and sharp. The post on [the haze while walking](/posts/2026-11-08-walking-haze/) returns to this mechanism and explains the filters.

During the pan, the far canopy had 0.46 of its settled sharpness at Performance and 0.60 at Max. Three other things held the old, blurred history longer:

- the anti-flicker cut (a factor of 0.25 on high-contrast pixels), which still applied while moving slowly;
- the current weight, which rose only slowly with speed;
- at 50%, the upscaler's history cap of four frames' worth of samples, which ignores the current weight.

### The changes

1. **History sharpening.** The history read adds back the difference between the cubic read and a plain bilinear read. The amount depends on how far between texels the read lands: none on a texel, the most halfway. The result is still clamped to the four nearest texels, so it cannot overshoot. It works below 1 pixel a frame and fades out by 3 pixels. Walking and turning use a larger current weight, which keeps the image sharp, and sharpening there only added flicker (walk reversals at Max 13.15% to 13.68% when ungated, 13.20% when gated).
2. **The anti-flicker cut fades out** as soon as the camera moves at all, by 1/12 of the moving measure, and the current weight ramps up three times sooner.
3. **At 50%, the upscaler's cap falls to a quarter** once moving, so the new frame counts.

![Far canopy at Performance while panning and after settling](/images/2026-11-07-far-leaves-in-motion/moving-perf.jpg "Far canopy at Performance (50%), aligned crops. Top: panning before. Middle: panning after. Bottom: settled after the stop.")

| Far-canopy band, panning at 0.2 degrees a frame | Sharpness panning / settled, before | After | Walk reversals before | After |
|---|---|---|---|---|
| Performance (50%) | 0.463 | 0.813 | 9.904% | 10.089% |
| Max (native) | 0.603 | 0.829 | 13.149% | 13.199% |

Each step on its own, at Performance and Max: turning the anti-flicker cut off when moving gave 0.463 and 0.665. Adding the upscaler cap gave 0.622 at Performance. Adding the faster ramp gave 0.622 and 0.721. Adding history sharpening gave 0.813 and 0.829. A sharpening range to 3 pixels instead of 2 gave 0.900 and 0.868, with more flicker in the pan (side band 3.3% against 2.8% at Performance), so I kept 2. The difference from the settled picture just after the stop fell as well: at Performance from 13.4 to 12.5 levels at the stop, and from 7.5 to 5.7 twenty frames later.

## Walking stops turning the woods noisy

The fix above did not help what I saw next. Walking turned everything around the player noisy, and standing still looked fine. I wanted to see it fixed at every setting and resolution, and I now had the dolly measure to check it.

The cause was the weights I had just described. In motion, the resolves gave the new frame a weight of 0.35 at native resolution, so a third of every picture was a single jittered sample, and every leaf and grass edge crawled. Standing still, about 20 frames are averaged. The upscaler raised the weight by 1/ratio³, where ratio is the render scale. That reached 1 at 67% and below, so walking at Balanced or Performance showed only the current frame's few samples, and the grid of render pixels crawled with the jitter. On top of this, the history sharpening from the previous section made walking noisier, and it was the only part of that change that did (Performance noise 10.7 to 11.9). Repeated over many frames with little new frame, sharpening builds maze-like patterns.

![Walking at Performance, same pose, three states](/images/2026-11-07-far-leaves-in-motion/walking-perf.jpg "Walking at Performance (50%) at the same pose. Left: moving, before. Middle: moving, after. Right: standing still.")

I ruled out several other causes, each by measurement. The camera is smooth: a per-frame log of the walk shows no shake. The wind adds no noise in motion. A fixed shadow or AO noise pattern changes nothing. The reprojection lands correctly, because a history-only image lines up with the true frame. Using each pixel's own motion instead of the nearest surface's is no better.

I changed four things:

- motion weight 0.12 (the engine default and every demo scene, set through the editor's MCP interface);
- the clip box narrows to 0.75 deviations in motion, so the longer history does not trail;
- the upscaler divides by ratio² instead of ratio³, which gives a weight of 0.48 at 50% and 0.27 at 67%;
- history sharpening removed.

The still picture is unchanged, within 0.0005 levels at native.

| Noise (lower is calmer) | Before | After | Error before to after |
|---|---|---|---|
| Max (native) | 9.06 | 7.95 | 8.17 to 9.43 |
| Quality (77%) | 10.25 | 8.14 | 9.91 to 11.66 |
| Balanced (67%) | 11.26 | 8.70 | 10.88 to 12.59 |
| Performance (50%) | 11.87 | 9.13 | 13.30 to 14.65 |

Noise fell at every setting. The error rose, because moving texture became a quarter to half a pixel softer. This is the trade from the background section: in motion, a frame either shimmers or softens, and at Performance the softening shows.

I also tried and dropped these:

- A lower weight on foliage only, chosen from the prepass's visibility ids, depth edges and local contrast. It was no better than lowering the weight everywhere, because the near grass is not marked and the noise there needs the lower weight too.
- A post-sharpen boost in motion, which brings the noise straight back (7.96 to 9.73).
- A wider upscale kernel in motion, which gave more noise, because a wide kernel lets every pixel take the new frame.
- Scaling the jitter down in motion, which changed little.
- Keeping the thin-feature "unchanged" rule in motion, which ghosts.
- An upscaler weight divided by ratio, which was as calm but softer than ratio².

## Walking looks like it did before the settings

After that change, in the woods (leaves, trees, shrubs), walking still looked noisy and hazy, and it had not before the graphics settings were added. The hallway was fine. The measurements above compared my builds against each other, so none of them could say what the earlier picture really looked like.

### Comparing against the older build

I built the engine as it was just before the temporal upscaler and the graphics settings (`306b7bb`) in a separate checkout, with only the `--dolly` camera added. Both builds walked the same woods stretch with my own `Graphics.json` (Max, native, sharpness High) at 1440p with the wind live. Two numbers came out of it. Flicker is the share of pixels that reverse by more than 8/255 between frames. Moving detail is the mean local contrast, the difference from a 5 by 5 average.

| Build | Flicker | Moving detail |
|---|---|---|
| Before the settings (`306b7bb`) | 5.97% | 2.58 |
| Previous build (motion weight 0.12, box 0.75) | 5.46% | **2.24** |
| Before that (0.35, box 0.75, High sharpness) | 6.45% | 2.65 |
| Now (0.35, box 1.25), High sharpness | 6.43% | 2.69 |
| Now, Normal sharpness | 6.23% | 2.60 |

The numbers explain what I saw. My noise fix swapped flicker for blur, and moving detail fell 13% below the old build while standing still kept the full detail. So every step washed the woods out, and every stop sharpened them again, which is the haze I noticed. Before that, the settings work had narrowed the in-motion box and added High sharpening (1.5 times), and the woods flickered about 8% more than they used to. The settings themselves made little difference: mesh detail Max against High, lens distortion and the scene file did not matter. Neither did frame pacing, with no spikes in either build, 9.8 against 11.4 ms with my settings.

![Walking in the woods in the older build, the previous build and the current one](/images/2026-11-07-far-leaves-in-motion/walking-restored.jpg "The same walking frame. Left: before the settings (306b7bb). Middle: the previous build, with motion weight 0.12, softer. Right: now, with 0.35 as before.")

The native resolve is back to the values the woods had: motion weight 0.35 and a box of 1.25 deviations in motion. The upscaler keeps the calmer walking from the previous section by taking 0.12/0.35 of the motion weight, so its numbers are unchanged (Balanced 8.70, Performance 9.13). High sharpness still adds about 3% flicker over Normal, and Normal matches the old engine's sharpening.

## Verification

- 125 of 125 tests pass after each change.
- `Check-FrameSpikes woods` passes after the first three changes, with a worst frame of 12.0, 12.7 and 14.3 ms. In the last check, the old and new shaders gave 9.97 and 9.99 ms back to back with no spikes. Three earlier runs failed on a single 15 to 25 ms frame each while leftover build processes were still running.
- Benchmarks at 2560 by 1440 on four scenes are within noise. In the woods the first fix measured 5.68 to 5.67 ms at 67% and 8.23 to 8.26 ms at native. The second measured 5.67 to 5.65 ms and 8.26 to 8.25 ms, with the resolve costing about 0.01 ms more (0.348 to 0.358 ms). The noise fix has no cost: committed against new gave 8.63, 8.61, 8.63 and 8.58 ms, with the resolve going from 0.39 to 0.38 ms.

## Open issues

- Some flicker is left in the far-left canopy at Performance. Leaves nearer than 10 m inside a dense bush, with no depth edge, keep the old rule.
- In motion, the pan side band reverses more than before (Performance 0.84% to 2.8%). Mostly these are leaf edges that are now kept sharp, and the figure is still well under walking's 6 to 8% on the same band.
- Some softening in motion remains (0.81 to 0.83 of settled). Removing the rest would take a sharper history format, not more sharpening.
- Walking at Performance is visibly softer than standing still. The remaining gap of about 4% against the older build at native is half lens overscan, which gives sharper edges, and half unexplained.
