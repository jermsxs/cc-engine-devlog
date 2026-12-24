---
title: Temporal history in the woods: far leaves, pans and walking noise
date: 2026-11-07
order: 1
summary: How much of earlier frames the picture keeps decides grain, ghosting and blur. Changes to that weight calmed far leaves and walking in the woods.
topics: image, outdoors
cover: /images/2026-11-07-far-leaves-in-motion/moving-perf.jpg
---

After the [far-canopy flicker fix](/posts/2026-11-06-far-trees-stop-flickering/) the camera was steady, but the woods still had three faults. On the performance settings the far leaves looked thin and grainy while I stood still. They thinned out during a slow pan and darkened again when the camera stopped. And walking made everything near the player noisy.

All three come from one decision: how much of the previous frames the picture keeps. Every fix moved that setting, and each one cost something somewhere else.

> **In short**
>
> - **Goal:** a steady, sharp far canopy standing still, panning and walking, at every quality setting.
> - **Approach:** measure each case against converged still renders of the same camera pose, then adjust when the temporal resolve trusts its history.
> - **What worked:** a looser history test for far thin leaves, a faster switch to the new frame once the camera moves, and a higher history weight while walking.
> - **What did not:** sharpening the history while walking, and a lower weight for foliage only.
> - **Result:** far-leaf flicker at rest fell from 0.261% to 0.033% of pixels, and walking noise fell at every setting, at the price of slightly softer moving texture.

![Pixels that keep changing with the camera still](/images/2026-11-07-far-leaves-in-motion/leaf-flicker-perf.jpg "Pixels that keep changing while the camera stands still are shown in red. Top: before. Bottom: after.")

## What the history weight decides

A temporal resolve builds each frame from two things: the current frame, which holds one jittered sample per pixel (fewer when upscaling), and a history of earlier frames moved to this frame's pixel positions. The blend is `result = lerp(history, current, currentWeight)`. My own upscaler, described in [the temporal upscaler post](/posts/2026-11-05-temporal-upscaler/), works this way too.

With the camera still, the current weight is about 0.1, so the result averages roughly twenty frames. That average is what removes aliasing: a leaf edge that covers a third of the jitter positions settles at one third coverage.

A high current weight follows motion exactly and leaves no ghost, but it shows each frame's own aliasing, which changes with the jitter and looks like crawl. A low weight averages that away, but the history is old, and where the scene has changed it shows as a trail.

Two things guard against stale history. The first is the neighbourhood clip: the history colour is clamped to a box built from the current frame's 3 by 3 neighbourhood, sized in standard deviations. A small box rejects history firmly and prevents ghosts, but it also pulls a correct history toward each frame's samples, which brings the noise back. The second is the current weight, which the engine raises when the camera moves. These settings cannot be tuned alone. Each change in one direction costs something in the other.

## How I measured

The measure I used before, the share of pixels that change by more than 8/255 one way and back the next frame, cannot separate noise from real motion. On moving ground, pixels reverse whether or not anything is wrong. I used two other methods.

For standing still, I held the camera for 120 frames at 2560 by 1440 and counted reversing pixels in a band where sky shows through the canopy.

For motion, I added a test camera that moves at a steady speed. Every frame's pose is known, so each frame can be compared with a fully converged still render of the same pose. Three numbers come out of it: error (the plain difference from the still), detail (local contrast relative to the still, where 1.0 is as sharp as standing still), and noise (the part of each frame-to-frame change that no blur can explain, so a steady blur scores nothing and shimmer scores high).

## Far leaves that hold still

On the performance settings the far leaves looked thin, blended into the sunlight, and grainy. Freezing time left the numbers unchanged, so the wind was not the cause. Showing only the history, with no new frame, gave a perfectly still picture, so the history was fine. The clip was dragging it back to each frame's sample.

Each frame samples a slightly different spot inside a pixel. A leaf thinner than a pixel is hit on some frames and missed on others. A thin-feature rule already kept the history where nothing moves, but it applied only when this frame's local brightness agreed with the history's to within 8%. In dense far canopy against the sky the jitter swings brightness by more than that, so the leaves faded toward the sky and returned, frame after frame. At 50% render scale each sample covers four screen pixels, so every miss shows as coarse grain.

The tolerance now also admits twice the history's own spread over its four taps. A leaf-and-sky mix the history has already built up is not a change. I apply this only where it is safe: across a depth edge, or more than 10 to 20 m away. Near continuous surfaces, such as pebbled ground under a sliding sun patch, the old clip stays.

![Far leaves at Performance in three consecutive frames](/images/2026-11-07-far-leaves-in-motion/leaf-frames-perf.jpg "Far leaves at Performance in three consecutive frames, magnified twice. Top: before. Bottom: after.")

| Side band, standing still, 1440p | Reversing before | Reversing after |
|---|---|---|
| Performance (50%) | 0.261% | 0.033% |
| Max (native) | 0.305% | 0.066% |

Using depth edges alone, without the distance term, left dense crowns flickering (0.081% at Max). Dropping the upscaler's inside-phase clip everywhere gave 0.031%, but that clip exists because bright blocks once grew at the screen edges after hundreds of still frames. With the new rule I stood still for 1,500 frames and nothing grew, and walking reversals did not change.

## Far leaves in a slow pan

The far leaves also thinned during a slow pan and darkened when the camera stopped. When the camera moves, the history is read between its texels, because the reprojected position rarely lands on a texel centre. Each read softens it a little. A slow pan brings little new information per frame, so a twig thinner than a pixel is re-read twenty or thirty times and blurs into the sky. When the camera stops, the reads land on texels again, and the twig rebuilds dark and sharp.

During the pan the far canopy had 0.46 of its settled sharpness at Performance and 0.60 at Max. Three things kept the old, blurred history: the anti-flicker cut that still applied at low speed, a current weight that rose slowly with speed, and, at 50%, the upscaler's cap of four frames' worth of samples. I made the cut fade out as soon as the camera moves, ramped the weight up three times sooner, and cut the cap to a quarter once moving. I also added a sharpening step to the history read, which restores the difference between a cubic and a bilinear read.

![Far canopy while panning and after settling](/images/2026-11-07-far-leaves-in-motion/moving-perf.jpg "Far canopy at Performance, aligned crops. Top: panning before. Middle: panning after. Bottom: settled after the stop.")

Sharpness while panning, relative to settled, rose from 0.463 to 0.813 at Performance and from 0.603 to 0.829 at Max, and the jump at the stop shrank with it.

## Walking noise, and what sharpening did

Walking turned everything around the player noisy. The cause was the weights themselves. In motion the native resolve gave the new frame a weight of 0.35, so a third of every picture was one jittered sample. The upscaler divided by the cube of the render scale, which reached full weight at 67% and below, so at Balanced and Performance walking showed only the current frame's few samples. The history sharpening made it worse: repeated over many frames with little new data, it builds maze-like patterns.

![Walking at Performance in three states](/images/2026-11-07-far-leaves-in-motion/walking-perf.jpg "Walking at Performance at one pose. Left: moving, before. Middle: moving, after. Right: standing still.")

I ruled out the camera (a per-frame log shows no shake), the wind, fixed shadow or ambient-occlusion noise patterns, and reprojection error. Then I changed four things: a motion weight of 0.12, a narrower clip box (0.75 deviations) so the longer history would not trail, the upscaler's division by the square of the render scale (a weight of 0.48 at 50%), and removal of the history sharpening. The still picture did not change.

| Noise while walking (lower is calmer) | Before | After |
|---|---|---|
| Max (native) | 9.06 | 7.95 |
| Quality (77%) | 10.25 | 8.14 |
| Balanced (67%) | 11.26 | 8.70 |
| Performance (50%) | 11.87 | 9.13 |

Error rose slightly, because moving texture became a quarter to half a pixel softer. In motion a frame either shimmers or softens, and at Performance the softening shows.

A lower weight for foliage only, chosen from visibility ids and local contrast, did no better than lowering it everywhere, because the near grass is not marked and needs it too. Boosting sharpening after the resolve brought the noise straight back (7.96 to 9.73).

## Checking against the older build

Walking in the woods still looked hazier than it had before the graphics settings were added, and my own builds could not say what the earlier picture was. I built the older engine in a separate folder and walked the same woods stretch in both at 1440p with the wind on.

| Build | Flicker | Moving detail |
|---|---|---|
| Before the graphics settings | 5.97% | 2.58 |
| Motion weight 0.12, box 0.75 | 5.46% | 2.24 |
| Motion weight 0.35, box 1.25, High sharpness | 6.43% | 2.69 |

The noise fix had traded flicker for blur: moving detail was 13% below the old build, while standing still kept full detail. Every step washed the woods out and every stop sharpened them, which was the haze I saw. At native resolution I restored a motion weight of 0.35 and a box of 1.25 deviations. The upscaler keeps the calmer walking by using 0.12/0.35 of that weight, so its numbers did not change. The [walking haze post](/posts/2026-11-08-walking-haze/) follows this further.

## Results

- **Standing still:** far-leaf reversals fell from 0.261% to 0.033% at Performance and from 0.305% to 0.066% at Max.
- **Panning:** far canopy keeps 0.81 to 0.83 of its settled sharpness.
- **Walking:** noise fell at every setting, and native walking matches the older build's detail.
- **Cost:** none measured. The resolve cost about 0.01 ms more in the woods (0.348 to 0.358 ms), and the weight changes cost nothing.

Limits remain. Some flicker is left in the far-left canopy at Performance, in leaves nearer than 10 m inside a dense bush with no depth edge. Walking at Performance is still visibly softer than standing still, and about 4% of detail against the older native build is unexplained.
