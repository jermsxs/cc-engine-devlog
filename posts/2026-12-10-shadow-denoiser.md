---
title: A temporal denoiser and checkerboard rays for the character shadow
date: 2026-12-10
order: 1
summary: One shadow ray per pixel leaves grain on Mara's neck. I averaged the shadow over time with reprojection and history clamping, and traced half the pixels each frame, at the same cost.
tags: renderer, shadows, performance
cover: /images/2026-12-10-shadow-denoiser/cover-denoised.jpg
---

Track RT gives Mara exact shadows close up by tracing rays against her own geometry with the DXR hardware. I described the first rays and the acceleration structures in [the first ray-traced shadows post](/posts/2026-12-09-ray-traced-shadows/), and the extension to lashes, brows and hair in [the post on rays through lashes and hair](/posts/2026-12-09-rays-through-lashes-and-hair/). After the second of those, one problem was left. A shadow ray through the hair's half-clear ribbons, aimed at a random point on a wide light, returns a yes or a no. With one ray per pixel, the result on her neck and chest is grain. The ray pass also cost 0.51 ms at 1440p, against a budget of 0.5 ms for the whole track.

This post covers step RT5 of the plan: a shadow denoiser written for this one job, and a checkerboard ray pattern that lowers the cost. The plan's rule for the step was that each item stays only if it lowers the measured cost without raising the measured error against the path-traced reference. Several items did not stay. The work is on the branch `render/track-rt`, which is not merged and not pushed.

![Mara's face and neck lit from the side, with the denoiser on](/images/2026-12-10-shadow-denoiser/rt5-denoised-ingame.jpg "In the game: the final image without and with the denoiser (left pair), then the traced shadow alone without and with it (right pair). The grain on the neck and chest is gone, and no checker pattern shows.")

## Why a few rays give grain

A soft shadow is the fraction of a light that a surface can see. For a pixel in the penumbra, some points on the light are hidden by the occluder and some are not. A ray tracer estimates the fraction by choosing points on the light at random and testing each one. This is a Monte Carlo estimate, and a single sample is a poor one. Each ray returns exactly 0 or 1, while the true value for that pixel is a number between them. If the true visibility is p, one ray returns 1 with probability p and 0 otherwise, so the variance of the estimate is p(1 - p). It is largest in the middle of the penumbra, where p is near one half. The error of the average of N rays falls as one over the square root of N, so halving the noise takes four times the rays.

The hair adds a second source of noise. The strand proxy that the rays hit is made of ribbons that are partly transparent, and a ray passing through one is blocked with some probability. Her neck under the hair therefore gets a random mix of lit and shadowed pixels even where the real shadow is smooth.

Temporal anti-aliasing normally averages this away over several frames, because the light sample changes every frame. In my engine it does not, for a reason I measured. TAA limits its history to the range of colours found in the current pixel's neighbourhood (see [the TAA post](/posts/2026-09-28-taa-volumetric-fog/)), so that it can reject stale data. Here the grain is as wide as that range. The clamp sees the grain as the legitimate local colour and keeps it. The averaging had to happen on the shadow itself, before it is multiplied into the shading, where the noise is still a clean 0-to-1 signal.

## How temporal accumulation works

The idea is to reuse the rays from earlier frames. If the surface at a pixel has not changed, the rays traced there in the last frame are samples of the same visibility. Averaging them with this frame's ray gives an estimate that behaves as if it had traced several rays. Three parts are needed.

**Reprojection.** The pixel does not show the same surface point from frame to frame, because the camera and the character move. The depth prepass already writes a motion vector for each pixel: where that surface point was in the last frame's image. My motion vectors come from skinned positions, so Mara's own motion counts, not only the camera's. The shadow history is read at the pixel that vector points to, with the TAA jitter removed from both frames, since the rays are traced at jittered pixel centres. Last frame's position falls between four pixels, so I take the four with bilinear weights.

**History rejection.** A history sample is only valid if it describes the same surface. Each history pixel stores its view-space depth, and a tap is dropped if its depth differs from the current pixel's by more than 2 % of the view depth, plus a 2 mm allowance. The history's alpha channel also holds the frame number modulo 64 beside the sample count. A tap is refused if it was not written on the previous frame. That covers pixels that were not part of Mara last frame and still hold something an older frame left there.

**Clamping to the neighbourhood.** Shadows do not follow motion vectors. If her hair sways, or a light turns, the shadow on her skin moves while the skin underneath stays still, so reprojection finds a history that is correct for the surface and wrong for the shadow. Left alone, it would smear. The common remedy, used in TAA and in most denoisers, is variance clipping. I compute the mean and the standard deviation of this frame's rays over the 3 by 3 neighbourhood, and clamp the history to the mean plus or minus 2 sigma before blending. A moving shadow edge then pulls the history to the new value within a frame or two, while a smooth shadow keeps its accumulated average.

The blend itself is a running average with a cap on its length:

```hlsl
length  = min(history.length + 1, 16);
average = lerp(clamped_history, raw_ray, 1.0 / length);
```

On a pixel's first frame the length is 1 and the new ray has full weight. By the second the weights are even, and so on, until the weight settles at 1/16. This is a true running mean at first, then an exponential average. A longer cap gives less noise and more lag. The history resets in these cases: a camera jump, a change of view, a resize, a dynamic-resolution step, and a change to either traced light. The dynamic-resolution case was a bug a review found. The upscaler's own history carries over a resolution step, so TAA's reset flag did not report it, and my shadow history was being reprojected across it.

The denoiser has its own debug view, number 21, which shows the traced lights' shadow alone: the key in red, the second light in green, and the parts that are not traced in yellow. I added it because the skin's texture hides the noise in the final image, and so hides the effect of any change to the denoiser.

## Checkerboard rays

Once there is a history, tracing every pixel every frame wastes rays. A checkerboard pattern traces half of them. On one frame the rays go to the pixels where x + y is even, on the next to the pixels where it is odd. The untraced half of each frame is filled in by the temporal pass from the history, clamped to the traced neighbours. Where a pixel has no history, the mean of its four traced neighbours stands in. The history stays sharp where the shadow is still, and follows the neighbours where it moves.

![A six by six pixel grid with alternate cells traced on frame n and the other cells on frame n plus one](/images/2026-12-10-shadow-denoiser/checkerboard.svg "The checkerboard: half of the pixels get rays each frame and the parity swaps on the next frame.")

Skipping the work only helps if the GPU stops doing it. My first checkerboard dispatched the same number of threads and skipped the untraced pixels inside the shader. The rays pass fell from 0.231 to 0.169 ms, not to half. A GPU runs threads in groups of 32 or more (warps), and a skip only saves time where every lane of a warp skips. In a checkerboard each warp holds both traced and untraced pixels, so most warps still ran the ray path. I then packed the traced half into half as many threads, so each thread maps itself to its pixel, and dropped the writes for the untraced pixels. That took the rays to 0.138 ms.

Half-resolution rays with a depth-aware upsample were another way to halve the work. I did not build them. The checkerboard gives the same ray count with full-resolution detail where the shadow is still. Lashes, whose shadow penumbra is narrower than a pixel, are not softened by it.

## Spatial filtering

The other standard denoising stage is spatial. An edge-stopping a-trous filter blends a pixel with its neighbours at growing spacing, 1, 2, 4 pixels and so on, so that a small kernel covers a wide area. Each tap is weighted by how likely it is to belong to the same shadow: its depth, its normal, the prepass's marks (an eye's rays leave the eyeball out, so eye and skin must not mix), and how different its shadow value is. The last weight is scaled by the inverse square root of the history length. A new history is noisy, so the filter is loose there. A settled history is tight, so a lid's sharp shadow, which settles at once, is not blurred.

I built it and measured it, and it did not earn its place. In a headless render two passes took the neck grain from 0.039 with time alone to 0.037, and four passes to 0.036. In the game one pass left it at 0.024, the same as time alone, and each pass cost about 0.08 ms. The default is zero passes. The 29 MB intermediate target is only allocated when two or more passes are switched on. The passes stay available as an option, set through the `CC_RT_DENOISE` environment variable.

## Measured results

Grain is the RMS of the key light's shadow minus a blurred copy of itself, in debug view 21, where visibility runs from 0 to 1. I measured on an RTX 4070 at 1440p, uncapped, in the game, with the close-up portrait, over frames 150 to 420. I used the game, not the headless editor, because the headless editor does not animate her, so it never refits her body or reprojects.

| Setting | Total ms | Structure build | Rays | Denoiser | Neck grain | Cheek grain |
|---|---|---|---|---|---|---|
| No denoiser | 0.467 | 0.261 | 0.207 | none | 0.037 | 0.045 |
| Time only, every pixel | 0.550 | 0.264 | 0.212 | 0.074 | 0.025 | 0.036 |
| **Time only, checkerboard (default)** | **0.469** | 0.263 | 0.138 | 0.068 | **0.027** | **0.038** |

The default lowers the neck grain from 0.037 to 0.027 and the cheek's from 0.045 to 0.038, at 0.469 ms against 0.467. The saving in rays pays for the denoiser. Tracing every pixel gives slightly less grain but costs 0.083 ms more.

![Mara's neck at full size without the denoiser, with it, and its traced shadow alone](/images/2026-12-10-shadow-denoiser/rt5-neck-zoom.jpg "Her neck without the denoiser (left), with the default settings (middle), and the traced shadow alone (right).")

With the camera moving at 0.2 m/s toward her, the neck grain is 0.036 without the denoiser and 0.028 with it, and the cheek's is 0.045 and 0.039. The gain survives movement, because the history follows the surface.

The reduction is smaller than a 16-frame average would suggest in theory. An ideal average of 16 independent samples would cut the standard deviation to a quarter. The clamp, the resets and the checkerboard's half rate all reduce it, and I did not separate their shares.

The error against the path-traced reference did not change. On the six fitting rigs it is identical to the step before. A still headless frame has no standing history, so the denoiser passes the rays through unchanged, and the check shows only that the pass-through is correct. The second light's grain did not change in any setting. That light is behind her, so her face is wholly in its shadow, and the measure there picks up the real edge of her necklace.

## What I tried and dropped

Each of these was measured before I removed it.

1. **Refitting her body only on some frames.** Her body's acceleration structure is rebuilt each frame she moves. Skipping the rebuild on the frames when the strand proxy is also skipped saved 0.017 ms. It also drew black patches across her face and chest, because a body that is a frame behind her drawn surface shadows itself.
2. **Ending the strand walk at 1/16 of the light, not 1/64.** The change in cost was within the noise, 0.295 against 0.300 ms, so the walk stays at 1/64.
3. **A checkerboard that skips pixels only inside the shader.** Described above: 0.169 ms, not 0.138.
4. **A-trous passes**, as above.
5. **Async compute for the structure updates.** They cost 0.26 ms, over the plan's 0.1 ms bar for it. The engine has no compute queue today, so I did not add one for this. It stays open for the case where a 3060 shows that it is needed.

![The traced shadow with her body refitted every frame and with her body refitted every second frame](/images/2026-12-10-shadow-denoiser/rt5-body-refit-rejected.jpg "The shadow target with the body refitted every frame (left) and every second frame (right). Skipping the refit gives black patches on her face and chest.")

## Other changes in the step

- **The rays write to their own small target.** It is an RG8 texture holding the two lights' results, so the denoiser reads a clean signal. At 1440p the targets are 7 MB for the rays, 14 MB for the final shadow, and 29 MB for each of the two history buffers.
- **Hair and background pixels inside the ray rectangle get no history write.** Only the final shadow target is written there, as lit.
- **A new timestamp** between the rays and the denoiser lets the frame log report `gpu_raytrace_denoise_ms`.
- **`Scripts/Measure-RaytraceInGame.ps1`** plays the scene in the game for each setting and takes a cost run and a view-21 screenshot.
- **`RendererDescriptorLayoutTests` pass again.** They had failed three checks since the ray work enlarged the frame constants, and I updated their expectations.

## Verification

The Release build is clean. The shader compile, shader reload, ray tracing, descriptor layout, graphics settings, options menu and entity scene tests pass. With the rays off, the key and torch-eyes rigs are bit-identical to before.

A review of the change confirmed two faults, both fixed: the reprojection across a dynamic-resolution step, and a measuring script that set an environment variable the engine never reads. It refuted four others, among them the 64-frame wrap of the stamp and a stale ray on an untraced checker pixel.

## Open issues

- The cost on an RTX 3060 is not measured. I have no such card here. My estimate from the ratio of ray and compute rates is 1.7 to 2 times the 4070's cost, which would put the track over its budget there. Half-resolution rays or async compute may be needed then.
- Light through thin skin and a check of the rays against exact visibility come next. They are in [the thin skin post](/posts/2026-12-10-thin-skin-and-exact-visibility/).
