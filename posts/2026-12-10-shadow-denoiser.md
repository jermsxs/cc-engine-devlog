---
title: A temporal denoiser and checkerboard rays for character shadows
date: 2026-12-10
order: 1
summary: One shadow ray per pixel leaves grain on Mara's neck. Averaging over time and tracing half the pixels per frame cut it at no extra cost.
topics: lighting, gpu
cover: /images/2026-12-10-shadow-denoiser/cover-denoised.jpg
---

Mara's close-up shadows come from rays traced against her own geometry, as the [first ray-traced shadows post](/posts/2026-12-09-ray-traced-shadows/) explains. After I added [lashes, brows and hair](/posts/2026-12-09-rays-through-lashes-and-hair/), one problem was left. A shadow ray aimed at a random point on a wide light, through half-clear hair ribbons, returns a yes or a no. With one ray per pixel, her neck and chest show that as grain. The ray pass also cost 0.51 ms at 1440p, against a budget of 0.5 ms for all the ray work.

This post covers a denoiser written for this one job and a checkerboard ray pattern that pays for it. My rule was that each item stays only if it lowers the measured cost without raising the measured error against the path-traced reference. Several did not stay.

> **In short**
>
> - **Goal:** remove the grain from the traced shadow without exceeding the cost budget.
> - **Approach:** average the shadow over time with reprojection, rejection and clamping, and trace half the pixels each frame in a checkerboard.
> - **What worked:** temporal accumulation of the shadow itself, and packing the traced pixels into half as many threads.
> - **What did not:** a spatial filter that cost 0.08 ms per pass and gained almost nothing, and refitting her body less often, which drew black patches.
> - **Result:** neck grain fell from 0.037 to 0.027 at 0.469 ms against 0.467 ms without.

![Mara's face and neck lit from the side, with the denoiser on](/images/2026-12-10-shadow-denoiser/rt5-denoised-ingame.jpg "In the game: the final image without and with the denoiser (left pair), then the traced shadow alone without and with it (right pair). The grain is gone and no checker pattern shows.")

## Why a few rays give grain

A soft shadow is the fraction of a light that a surface can see. For a pixel in the penumbra, some points on the light are hidden and some are not. A ray tracer estimates the fraction by testing random points, a Monte Carlo estimate, and one sample is a poor one. If the true visibility is *p*, one ray returns 1 with probability *p* and 0 otherwise, so the variance is *p*(1 − *p*), largest where *p* is near one half. The error of an average of *N* rays falls as one over the square root of *N*, so halving the noise takes four times the rays.

The hair adds a second source. The strand proxy is made of partly transparent ribbons, and her neck under the hair gets a random mix of lit and shadowed pixels even where the real shadow is smooth.

Temporal anti-aliasing normally averages noise over frames, but here it does not. It limits its history to the range of colours in the current neighbourhood, so it can reject stale data. The grain is as wide as that range, so the clamp treats the grain as legitimate local colour and keeps it. The averaging has to happen on the shadow itself, before it is multiplied into the shading, where the noise is still a clean 0-to-1 signal.

## Temporal accumulation

If the surface at a pixel has not changed, the rays traced there in earlier frames are samples of the same visibility, and averaging them acts like tracing several rays. Three parts are needed.

**Reprojection.** The pixel does not show the same surface point from frame to frame. The depth prepass writes a motion vector for each pixel, built from skinned positions so her own motion counts. The history is read where that vector points, with the anti-aliasing jitter removed from both frames, using bilinear weights across the four nearest pixels.

**History rejection.** Each history pixel stores its view-space depth, and a tap is dropped if its depth differs by more than 2% of the view depth plus 2 mm. A frame stamp in the history also refuses taps not written on the previous frame, which covers pixels that were not part of her last frame.

**Clamping.** Shadows do not follow motion vectors. If her hair sways the shadow on her skin moves while the skin stays still, so reprojection finds history that is right for the surface and wrong for the shadow. I compute the mean and standard deviation of this frame's rays over the 3 by 3 neighbourhood and clamp the history to the mean plus or minus 2 sigma before blending. A moving shadow edge pulls the history to the new value within a frame or two, and a smooth shadow keeps its average.

The blend is a running average with a capped length:

```hlsl
length  = min(history.length + 1, 16);
average = lerp(clamped_history, raw_ray, 1.0 / length);
```

On a pixel's first frame the new ray has full weight, and the weight settles at 1/16. History resets on a camera jump, a view change, a resize, a dynamic-resolution step and a change to either traced light. The dynamic-resolution case was a bug: the upscaler's own history carries over a resolution step, so the anti-aliasing reset flag did not report it, and my shadow history was reprojected across it.

## Checkerboard rays

With a history, tracing every pixel every frame wastes rays. A checkerboard traces half of them, the pixels where x + y is even on one frame and odd on the next. The temporal pass fills the other half from the history, clamped to the traced neighbours, and where a pixel has no history it uses the mean of its four traced neighbours.

![A six by six pixel grid with alternate cells traced on frame n and the other cells on frame n plus one](/images/2026-12-10-shadow-denoiser/checkerboard.svg "Half the pixels get rays each frame, and the pattern swaps on the next frame.")

Skipping work only helps if the GPU stops doing it. My first version dispatched the same number of threads and skipped untraced pixels inside the shader, and the rays pass fell from 0.231 to 0.169 ms, not to half. A GPU runs threads in groups of 32 or more, called warps, and a skip only saves time when every lane of a warp skips. In a checkerboard each warp holds both kinds of pixel, so most warps still ran the ray path. Packing the traced half into half as many threads took the rays to 0.138 ms.

## A spatial filter that did not pay

The other standard stage is spatial. An edge-stopping a-trous filter blends a pixel with neighbours at growing spacing of 1, 2, 4 pixels, weighting each by depth, normal, the prepass's marks and shadow difference, scaled by the history length. I built it and measured it. In a headless render two passes took neck grain from 0.039 with time alone to 0.037. In the game one pass left it at 0.024, the same as time alone, and each pass cost about 0.08 ms. The default is zero passes, and the large intermediate target is allocated only when two or more are enabled.

## Results

Grain is the RMS of the key light's shadow minus a blurred copy of itself, where visibility runs from 0 to 1. I measured on an RTX 4070 at 1440p in the game, close up, over frames 150 to 420. The headless editor does not animate her, so it never refits her body or reprojects.

| Setting | Total ms | Rays | Denoiser | Neck grain | Cheek grain |
|---|---|---|---|---|---|
| No denoiser | 0.467 | 0.207 | none | 0.037 | 0.045 |
| Time only, every pixel | 0.550 | 0.212 | 0.074 | 0.025 | 0.036 |
| **Time only, checkerboard (default)** | **0.469** | 0.138 | 0.068 | **0.027** | **0.038** |

The saving in rays pays for the denoiser. Tracing every pixel gives slightly less grain for 0.083 ms more.

![Mara's neck without the denoiser, with it, and its traced shadow alone](/images/2026-12-10-shadow-denoiser/rt5-neck-zoom.jpg "Her neck without the denoiser (left), with the default settings (middle), and the traced shadow alone (right).")

With the camera moving at 0.2 m/s toward her, neck grain is 0.036 without the denoiser and 0.028 with it, so the gain survives movement. It is smaller than the ideal. A 16-sample average would cut the standard deviation to a quarter, and the clamp, the resets and the half rate all reduce the gain. I did not separate their shares. Error against the path-traced reference did not change.

I also tried refitting her body's acceleration structure only every second frame. It saved 0.017 ms and drew black patches across her face and chest, because a body one frame behind her drawn surface shadows itself.

![The traced shadow with her body refitted every frame and every second frame](/images/2026-12-10-shadow-denoiser/rt5-body-refit-rejected.jpg "The shadow target with the body refitted every frame (left) and every second frame (right). Skipping the refit gives black patches on her face and chest.")

One limit remains. I have no RTX 3060 to measure on. My estimate from the ratio of ray and compute rates is 1.7 to 2 times the 4070's cost, which would exceed the budget on that card. [Thin-skin light and the exact-visibility check](/posts/2026-12-10-thin-skin-and-exact-visibility/) are covered separately.
