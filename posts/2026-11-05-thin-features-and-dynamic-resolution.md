---
title: Thin twigs and lightning through the upscaler, and dynamic resolution
date: 2026-11-05
order: 3
summary: Why features thinner than a render pixel disappear in a temporal upscaler and how I keep them, plus a controller that picks the render scale from GPU timings to hold 60 fps.
tags: renderer, post-processing, performance
cover: /images/2026-11-05-thin-features-and-dynamic-resolution/gate-twigs.jpg
---

The upscaler from the first post matched native TAA on stills and walking, but two things were still wrong. Twigs and fence bars at the gate went soft, and a fixed render scale is a guess about the player's GPU. This post covers the fix for thin features, which I call T4, and the controller that picks the scale from measured GPU time, T6. Both are in `Upscale.hlsl` and the renderer, and neither changes anything at native resolution.

## Thin features and the history clip

At the gate, the twigs and the fence spears were soft when upscaled. I measured the fine detail of a 24-frame mean in wind against native: at 77 % scale the gate kept 83 % of native's detail, and at 50 % only 55 %.

### Why a thin feature disappears

> **Background: history clipping.** A temporal pass blends new samples into a history, and the history can be wrong: it might have been reprojected from the wrong place, or the object it showed might have changed. The common safeguard is to clip the history colour into the range spanned by the current frame's 3 by 3 neighbourhood around the pixel. If the history lies outside what the neighbours of the current frame contain, it is pulled to the nearest colour that is inside. This removes ghosts, and it is the main source of stability in TAA.
>
> The safeguard assumes that the current neighbourhood shows everything that should be in the pixel. That holds when the neighbourhood is dense. It does not hold for a feature narrower than a pixel.

A twig narrower than one render pixel is hit by the sample in some jitter phases and missed in others. In a phase that misses it, the 3 by 3 neighbourhood contains only the background behind the twig. The history, which has accumulated the twig, is outside that range, so the clip pulls it back to the background. The twig is erased from the history. The next phase that hits it brings it back for a frame, and the cycle repeats. At native resolution this mostly does not occur, because every pixel gets a sample every frame. In an upscaler, a lot of pixels get no sample on most frames, so the problem is common.

Established upscalers handle this with extra per-pixel information, such as a lock on thin luma ridges, as AMD's FSR 2 documents. I tried per-pixel locks first. They caught leaves and shingles but gained 1 %, so I removed them.

### What I changed

- **Unchanged regions keep their history unclipped.** I compare the history's local mean, from four taps around the reprojected position, with the current frame's 3 by 3 mean. When they agree within 8 % of the local brightness, with a small floor for night scenes, and neither the camera nor the object has moved, the history is trusted as it is. A twig that the current samples miss is kept. Anything that really changes fails the test and is clipped as before.
- **Wind counts as motion for this test.** In the first upscaler version I dropped object motion below half a pixel from the reprojection, which stopped wind flicker. The night storm's grass then passed as unchanged and smeared. Now any motion of its own keeps the clip.
- **Reactive frames.** Lightning lives in the sun's intensity, and the flashlight is one light. When either changes between two frames, the history has to give way. I compute a value from `4 x |change| / max`, limited to 0..1, and pass it to the upscaler. When it is above zero, the relaxation is off and the new frame comes in with up to half weight. Rain and splashes needed nothing, because they are drawn after the upscaler.

![The gate in wind at three settings](/images/2026-11-05-thin-features-and-dynamic-resolution/gate-twigs.jpg "Mean of 24 frames at the gate in wind. Left: native. Middle: the upscaler at 77 % before the change. Right: after the change.")

### Results

Measured on the RTX 4070 at 2560 x 1440:

| Check | Before | After | Native |
|---|---|---|---|
| Gate in wind, fine detail of the 24-frame mean, 77 % | 83 % | 94 % | 100 % |
| The same at 67 % | 69 % | 77 % | |
| The same at 50 % | 55 % | 63 % | |
| Night storm grass, detail, 77 % | 91 % | 99 % | 100 % |
| Lightning peak (mean brightness), 77 % | 9.85 | 10.38 | 10.22 |
| Night, difference from native after the flash | 1.42 | 1.23 | |

- Pixel reversals stay at or under native at every scale. A walk and a turn at 77 % flicker no more than native does.
- The flashlight switching off in the house is followed on the same frame, with no afterglow.
- The upscale pass costs 0.03 to 0.05 ms more, for the four additional history taps. Native 1.0 is untouched, since the upscaler does not run there. Images were identical on all four benches, and the woods went from 9.82 to 9.87 ms, which is noise.
- The woods walk check gave a mean of 9.95 ms, a worst frame of 12.43 ms and one spike, which passes.
- The full `ctest` run passes, 124 of 124, and so does `Validate-Engine.ps1`.

![Lightning at 77 %, two frames of the flash](/images/2026-11-05-thin-features-and-dynamic-resolution/lightning.jpg "Night storm. Top row: frame 151, the flash, in native, the upscaler before the change and the upscaler after. Bottom row: frame 155, four frames later. The mean brightness is printed in each panel.")

At 50 %, the gate keeps 63 % of native detail. That number is still well below native. It is a real limit of rendering a quarter of the pixels, and I note it as open.

## Dynamic resolution

A fixed render scale is a guess. The woods take about 10 ms at native on my 4070, and a 3060 would need a lower scale there than in the house. Dynamic resolution picks the scale each frame, to hold 60 fps: lower in heavy views, back up when there is room.

### Changing the scale without a hitch

> **Background: why a scale change can stutter.** The scene's render targets, such as colour, depth and normals, have a fixed size. Changing the render size normally means destroying and creating all of them, which stalls the GPU and costs memory allocation time. A game that changes resolution every few frames cannot afford that.

My first version reallocated the targets at each new size. It cost about 21 ms, a visible hitch every time the scale moved. The fix is to allocate every target once at the largest scale, and draw into its top-left corner at the current scale. A smaller render then needs no new memory.

Passes that read a partly drawn target with bilinear filtering would otherwise read stale data past the drawn corner. SSR, the ambient occlusion bounce, the shaft and cloud histories, the sky's clouds and rain clamp their reads to the drawn rectangle (`ActiveUv`). At full size this is exactly the old clamp, which the benchmark confirms.

A second problem was a pop at the first step down from 1.0, a change of 6/255 across the image. It was not the scale. It was the switch from TAA to the upscaler, which restarted the history. In dynamic mode the upscaler now runs at every scale, including 1.0. The worst step now changes a frame by 1.6/255 on average, and frame to frame the change stays at the wind's 1.5/255 mean through three steps.

### Choosing the scale

The controller, `DynamicResolution`, is a small class with no GPU dependencies, which let me test it against a simulated GPU. It works from the GPU frame time that timestamp queries report, and it uses a simple cost model.

```
gpuMs(scale) = fixed + variable * scale^2
```

The variable part follows the pixel count, which goes with the square of the scale. The fixed part does not: shadows, the sky, post-processing and leaf culling do not shrink with the render size. A scale chosen as if the whole frame scaled with resolution would be wrong in the woods, where about half of the frame is fixed, so the controller learns the fixed share. After each change it has a timing before and a timing after at two different scales, and from the two it solves for the split. The starting guess is 0.35, and the share is kept between 0.05 and 0.85.

The rules, all covered by `DynamicResolutionTests`:

- **Down at once.** When the smoothed time passes the budget, after a few timings at the current scale, the controller steps down to the scale the model predicts will meet the budget with headroom, aiming at 90 % of it. Two frames in a row over the budget by 15 % also step down. A step is at most 0.15.
- **Up slowly.** The scale comes back up one 0.05 step, after 45 calm frames, and only if the model predicts that the higher scale will stay under 88 % of the budget. This stops the scale from pumping up and down.
- **Ignore lone slow frames.** One slow frame, such as a shader compile or a screenshot readback, only pulls the average a little. After a change, the next 6 timings are skipped, since those frames were already queued at the old scale.
- **Steps on a grid.** The scale is a multiple of 0.05 below the largest, so the render size only takes a few values. The minimum is 0.6.

The options menu has a Dynamic resolution row under Upscaling. On means 60 fps, between 60 % and the upscaling scale. `--dynamic-resolution=7` sets another budget in milliseconds, for tests.

![The options menu with the Dynamic resolution row](/images/2026-11-05-thin-features-and-dynamic-resolution/menu-on.jpg "The options menu in the woods with a 7 ms budget. The live line reads: renders 1536 x 853, upscaled to 2560 x 1421, GPU 5.7 ms. The row reads Off because the command-line flag overrides the menu.")

### Results

The woods walk check at 1440p on the RTX 4070:

| Mode | Mean | Worst | Spikes |
|---|---|---|---|
| Native | 9.95 ms | 12.43 ms | 1 |
| Dynamic, 8 ms budget | 7.2 ms | | 0 |
| Dynamic, 7 ms | 6.7 ms | | 0 |
| Dynamic, 6 ms (holds 60 %) | 6.31 ms | 9.44 ms | 0 |

With dynamic resolution off, the benches on the woods, hallway, house and kitchen, at native and 0.67, differ from before by 0.00 to 0.03 in mean image difference, which is TAA noise. GPU times are within 3 %. All 125 tests pass.

## Open issues

- At scale 1.0 in dynamic mode, the upscaler keeps 88 % of TAA's fine detail, with less flicker. Raising the sharpen to compensate gained only a few percent, so I reverted it.
- The editor does not use dynamic resolution, and without GPU timestamps the scale stays at its maximum.
- The command-line flag overrides the menu row without changing it, as `--render-scale` does for the Upscaling row.
- A compare of the new upscaler against the old shader on a walk landed on a different pose, so I compared against native instead.
- A final play test at Quality and Balanced closes the track.
