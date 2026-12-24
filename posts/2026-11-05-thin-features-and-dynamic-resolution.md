---
title: Keeping thin twigs in the upscaler, and dynamic resolution
date: 2026-11-05
order: 3
summary: Why features thinner than a render pixel vanish in a temporal upscaler, how I keep them, and a controller that picks render scale to hold 60 fps.
topics: image, performance
cover: /images/2026-11-05-thin-features-and-dynamic-resolution/gate-twigs.jpg
---

My temporal upscaler matched native anti-aliasing on stills and walking, but two problems remained. Twigs and fence bars at the gate went soft, and a fixed render scale is a guess about the player's GPU. This post covers the fix for thin features and a controller that picks the scale from measured GPU time. Neither changes anything at native resolution. The upscaler itself is described in [an earlier post](/posts/2026-11-05-temporal-upscaler/).

> **In short**
>
> - **Goal:** keep twigs and lightning correct when upscaling, and hold 60 fps without the player choosing a scale.
> - **Approach:** stop clipping history where the scene has not changed, reset history when a light changes, and pick the render scale from a cost model fitted to GPU timings.
> - **What worked:** trusting unchanged history, and allocating every render target once at the largest size.
> - **What did not:** per-pixel locks on thin ridges gained only 1 % and were removed, and reallocating targets at each scale cost about 21 ms per change.
> - **Result:** gate detail at 77 % scale rose from 83 % to 94 % of native, and a walk with a 6 ms budget averaged 6.31 ms with no spikes.

![The gate in wind at three settings](/images/2026-11-05-thin-features-and-dynamic-resolution/gate-twigs.jpg "Mean of 24 frames at the gate in wind. Left: native. Middle: the upscaler at 77 % before the change. Right: after the change.")

## Why a thin feature disappears

At the gate, twigs and fence spears were soft when upscaled. I measured the fine detail of a 24-frame mean in wind against native: at 77 % scale the gate kept 83 % of native's detail, and at 50 % only 55 %.

> **Background: history clipping.** A temporal pass blends new samples into a history, and the history can be wrong: it may have been reprojected from the wrong place, or the object it showed may have changed. The common safeguard is to clip the history colour into the range spanned by the current frame's 3 by 3 neighbourhood around the pixel. If the history lies outside what the neighbours contain, it is pulled to the nearest colour inside. This removes ghosts and is the main source of stability in temporal anti-aliasing. It assumes that the current neighbourhood shows everything that should be in the pixel, which fails for a feature narrower than a pixel.

A twig narrower than one render pixel is hit by the sample in some jitter phases and missed in others. In a phase that misses it, the neighbourhood holds only the background behind the twig. The history, which has accumulated the twig, is outside that range, so the clip pulls it back to the background and the twig is erased. The next phase that hits it brings it back for a frame, and the cycle repeats. At native resolution this rarely occurs, because every pixel gets a sample every frame. In an upscaler most pixels get no sample on most frames, so it is common.

Established upscalers use extra per-pixel information, such as a lock on thin luma ridges, which AMD's FSR 2 documents. I tried per-pixel locks first. They caught leaves and shingles but gained 1 %, so I removed them.

## What I changed

- **Unchanged regions keep their history unclipped.** I compare the history's local mean, from four samples around the reprojected position, with the current frame's 3 by 3 mean. When they agree within 8 % of the local brightness, with a small floor for night scenes, and neither the camera nor the object has moved, the history is trusted as it is. A twig that the current samples miss is kept. Anything that really changes fails the test and is clipped as before.
- **Wind counts as motion for this test.** The first upscaler dropped object motion below half a pixel from the reprojection, which stopped wind flicker. The night storm's grass then passed as unchanged and smeared. Now any motion of an object's own keeps the clip.
- **Light changes reset the history.** Lightning lives in the sun's intensity, and the flashlight is one light. When either changes between two frames, the history has to give way. I compute a value from four times the change divided by the larger of the two intensities, limited to 0..1. When it is above zero, the relaxation is off and the new frame comes in with up to half weight. Rain and splashes need nothing, because they are drawn after the upscaler.

![Lightning at 77 %, two frames of the flash](/images/2026-11-05-thin-features-and-dynamic-resolution/lightning.jpg "Night storm. Top row: frame 151, the flash, in native, the upscaler before the change and the upscaler after. Bottom row: frame 155, four frames later. The mean brightness is printed in each panel.")

| Check, at 2560 x 1440 on the RTX 4070 | Before | After | Native |
|---|---|---|---|
| Gate in wind, fine detail of the 24-frame mean, 77 % | 83 % | 94 % | 100 % |
| The same at 67 % | 69 % | 77 % | |
| The same at 50 % | 55 % | 63 % | |
| Night storm grass, detail, 77 % | 91 % | 99 % | 100 % |
| Lightning peak (mean brightness), 77 % | 9.85 | 10.38 | 10.22 |
| Night, difference from native after the flash | 1.42 | 1.23 | |

Pixel reversals stay at or under native at every scale, and the flashlight switching off in the house is followed on the same frame, with no afterglow. The pass costs 0.03 to 0.05 ms more, for the four extra history samples. At 50 % the gate keeps 63 % of native detail. That is a real limit of rendering a quarter of the pixels.

## Dynamic resolution

A fixed render scale is a guess. The woods take about 10 ms at native on my 4070, and a 3060 would need a lower scale there than in the house. Dynamic resolution picks the scale every frame to hold 60 fps: lower in heavy views, back up when there is room.

### Changing the scale without a hitch

> **Background: why a scale change can stutter.** The scene's render targets, such as colour, depth and normals, have a fixed size. Changing the render size normally means destroying and recreating all of them, which stalls the GPU and costs allocation time. A game that changes resolution every few frames cannot afford that.

My first version reallocated the targets at each new size and cost about 21 ms, a visible hitch every time the scale moved. The fix is to allocate every target once at the largest scale and draw into its top-left corner at the current scale, so a smaller render needs no new memory. Passes that read a partly drawn target with bilinear filtering would otherwise read stale data past the drawn corner, so screen-space reflections, the occlusion bounce, the shaft and cloud histories, and the sky's clouds and rain clamp their reads to the drawn rectangle. At full size this is exactly the old clamp.

A second problem was a pop at the first step down from 1.0, a change of 6/255 across the image. It was not the scale. It was the switch from TAA to the upscaler, which restarted the history. In dynamic mode the upscaler now runs at every scale, including 1.0. The worst step now changes a frame by 1.6/255 on average, close to the wind's own 1.5/255.

### Choosing the scale

The controller is a small class with no GPU dependencies, so I could test it against a simulated GPU. It works from the GPU frame time that timestamp queries report, with a simple cost model:

```
gpuMs(scale) = fixed + variable * scale^2
```

The variable part follows the pixel count, which goes with the square of the scale. The fixed part does not: shadows, the sky, post-processing and leaf culling do not shrink with the render size. In the woods about half of the frame is fixed, so a controller that assumed the whole frame scaled would choose wrongly. It learns the fixed share instead. After each change it has timings at two scales and solves for the split. The starting guess is 0.35, and the share is kept between 0.05 and 0.85.

The rules:

- **Down at once.** When the smoothed time passes the budget, it steps down to the scale the model predicts will meet the budget at 90 % of it. Two frames in a row over by 15 % also step down. A step is at most 0.15.
- **Up slowly.** The scale rises by 0.05 after 45 calm frames, and only if the model predicts the higher scale stays under 88 % of the budget. This stops it pumping up and down.
- **Ignore lone slow frames.** A shader compile or a screenshot readback only pulls the average a little. After a change, the next 6 timings are skipped, since those frames were queued at the old scale.
- **Steps on a grid.** The scale is a multiple of 0.05 below the largest, with a minimum of 0.6.

The options menu has a Dynamic resolution row under Upscaling. On means 60 fps, between 60 % and the chosen upscaling scale.

![The options menu with the Dynamic resolution row](/images/2026-11-05-thin-features-and-dynamic-resolution/menu-on.jpg "The options menu in the woods with a 7 ms budget. The live line reads: renders 1536 x 853, upscaled to 2560 x 1421, GPU 5.7 ms. The row reads Off because the command-line flag overrides the menu.")

## Results

A walk through the woods at 1440p on the RTX 4070:

| Mode | Mean | Worst | Spikes |
|---|---|---|---|
| Native | 9.95 ms | 12.43 ms | 1 |
| Dynamic, 8 ms budget | 7.2 ms | | 0 |
| Dynamic, 7 ms | 6.7 ms | | 0 |
| Dynamic, 6 ms (holds 60 %) | 6.31 ms | 9.44 ms | 0 |

With dynamic resolution off, the benchmarks differ from before by 0.00 to 0.03 in mean image difference, which is anti-aliasing noise, and GPU times are within 3 %.

Limits remain. At scale 1.0 in dynamic mode the upscaler keeps 88 % of TAA's fine detail, with less flicker, and raising the sharpening to compensate gained only a few percent. The editor does not use dynamic resolution, because without GPU timestamps the scale stays at its maximum.
