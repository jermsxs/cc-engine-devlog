---
title: A sweep of the upscaler and settings, the edge smear and the bright blocks
date: 2026-11-06
order: 1
summary: I reviewed my temporal upscaler and graphics settings, fixed bloom sizing and a frozen-pixel weight, capped the sharpening that smeared the edges at 50 %, and stopped bright blocks building up while standing still.
tags: renderer, post-processing, performance
cover: /images/2026-11-06-upscaler-sweep-and-edge-smear/path-slice-50-standing-before-after.jpg
---

The day before, I had finished my own temporal upscaler and the graphics settings with their presets (described in [the upscaler post](/posts/2026-11-05-temporal-upscaler/) and [the settings post](/posts/2026-11-05-graphics-settings/)), together with the thin-feature rule and dynamic resolution ([the third post](/posts/2026-11-05-thin-features-and-dynamic-resolution/)). Both features were new and had only been looked at in a few scenes. On 6 November I went through them again, in three passes. The first was a review of the whole branch. The second was a look at why a still picture at Performance (50 % render scale) looked smeared at the edges. The third was a defect I could reproduce only after standing still for a few seconds: bright blocks in the canopy.

## A review of the branch

I had three reviews done, each of one part of the branch's changes against master: the upscaler, dynamic resolution, and the settings together with the options menu. I checked every finding in the code before I changed anything. Some findings were real. Others did not apply, for example one that depended on a scene being loaded twice in one run, which the engine never does. A few were too small to matter yet. They are listed at the end of this section.

### Bloom was sized from the render, not the output

> **Background: how bloom is built.** Bloom is the glow around bright areas. The renderer takes the bright part of the image and blurs it widely, and then adds the blur back on top. A single wide blur is expensive, so the usual method is a chain. The image is downsampled step by step to half, quarter, eighth of its size and so on. Each level is a small, cheap blur of the one before. The levels are then upsampled and added together. A pixel in a coarse level covers many screen pixels, so a small filter in a coarse level gives a very wide glow. The width of the glow on screen therefore depends on the size of the first level, and on how many pixels the first downsample reads.

Bloom reads the image after the upscaler has run. With upscaling on, that image has the screen's size, but I had sized the bloom levels from the render size, which is smaller. At 50 % the levels were half as large in each direction as they should have been, so each level covered twice the screen width, and the glow spread 1/ratio wider than it does at native resolution. The first downsample also took its taps from a texture whose texels were bigger than it expected, and so missed most of each texel.

The levels now follow the image bloom actually reads, which is the output image when upscaled. I compared the hallway lamp at 50 % against native using the low-frequency difference of the glow. Before the change it was 0.92, and after it was 0.44. At 77 % it went from 0.42 to 0.33. The change costs 0.025 ms.

![The hallway lamp at 50 %: native, before and after](/images/2026-11-06-upscaler-sweep-and-edge-smear/bloom-hallway.jpg "The hallway wall lamp, left to right: native, 50 % before the fix, 50 % after the fix, with the bloom levels sized from the output image. The glow in the right panel matches the left panel.")

### Pixels between samples at 50 %

> **Background: how a temporal upscaler fills pixels.** The renderer draws a small image each frame, and each frame moves the camera by a sub-pixel jitter. The upscaler places those render samples on the output grid. Every output pixel gathers the nearby samples with a weight that falls with distance, and the weighted sum is blended into a history that accumulates over frames. A normalisation divides the frame's contribution by the pixel's total confidence, so that a pixel that has seen little data still moves toward the new value quickly.

At 50 % a render pixel covers four output pixels. An output pixel far from every sample centre gathers only tiny weights, in some cases as small as 3e-6. My blend used `sample weight / max(confidence, 1e-3)`. The floor of 1e-3 was above those weights, so a pixel far from any sample almost never took in the new frame. It stayed close to frozen. The floors are now 1e-30, which is only a guard against dividing by zero. At 67 % and above the weights never get that small, so nothing changes there.

### Other fixes

- **Dynamic resolution without TAA.** Dynamic resolution draws into the corner of targets that are allocated once at the largest scale. With TAA off, or with an orthographic camera, the renderer cannot draw into a corner, so every scale change recreated the targets. That was the 21 ms hitch that dynamic resolution had been built to remove. The controller now holds the largest scale until drawing into a corner is possible again.
- **Stepping up from an off-grid minimum.** From a minimum of 0.6 under a largest scale of 0.67, the controller jumped straight to 0.67. It now goes to 0.62. There is a test for it.
- **Options menu.** Clicking a row's label changed the setting. Now only the arrows and the value do. Holding Escape could release the mouse after the menu had closed while the game was running, and now only the first press does. F1 could capture and hide the cursor while the menu was open, and that is fixed too.
- **Saved settings.** A hand-edited `Graphics.json` that still named a preset had its edits reset to that preset. The preset is now applied only if the file still matches it, apart from upscaling. Otherwise the file's own settings are kept.
- **Orthographic views.** Texture streaming for an orthographic view at a scale below 1 asked for mips for the output height, although those views are only stretched.

I measured the dark specks at 50 % that had been open since the thin-feature work, as dark pixels that last one frame. The 50 % walk has fewer than native (3,956 against 4,728 a frame above 0.08, where walking inflates both), and in wind it has almost none. I closed that item.

Benches on the woods, hallway, house and kitchen at 2560 by 1440, on an RTX 4070, were unchanged at native: images identical (0.00 to 0.03 mean) and GPU times within noise. At 0.67 the images change where bloom is, on lamps and on sky seen through the canopy, by up to 1.1 mean, and frames cost 0.02 to 0.05 ms more. The woods walk (`Check-FrameSpikes`) has a mean of 9.93 ms and no spikes. All 125 tests pass.

Left for later:

- A scale change still restarts the half-resolution histories (clouds, shafts, screen radiance). Reprojecting them needs last frame's drawn size.
- The flashlight bounce bounds its sampling disc by the allocated size, which matters only in a portrait viewport.
- If the upscaler's targets fail to allocate under dynamic resolution, the frame shows the drawn corner.
- The house shows run-to-run differences at native too, for example one wall spot by a lamp, up to 58/255. I compare it with care.

## Crisp in the middle, smeared at the edges

On a custom set at Performance (50 %), standing still, the picture looked sharp in the middle and distorted at the edges. I also felt that the settings did not do their job. Lowering them should save time, and leaving them on Max should look best.

### The cause was the sharpening

> **Background: sharpening after an upscale.** A temporal upscaler produces an image that is slightly softer than a native render, because it blends samples from different frames and positions. A sharpening filter compensates. It adds back the difference between a pixel and a blurred copy of its neighbourhood, scaled by an amount: `out = c + amount * (c - blur(c))`. Higher amounts increase contrast along edges. If the amount is too high, the result shows halos and exaggerates noise. The effect also differs across the image. Wherever the upscaled image was already sharp, extra amount makes it sharper than native, and wherever it was soft, the same amount only brings it back toward native.

When the picture was upscaled, I raised the sharpening amount by a factor of `1 + 2.4 * (1 - ratio)`. At 50 % that gives 2.2 times the scene's amount, and 3.3 times when Sharpness is set to High. The centre came out 1.2 to 1.4 times as sharp as native. The corners did not. Lens distortion softens them, and the leaf cards that alias at a quarter of the pixels sit near the edges. A still frame therefore read as crisp in the middle and smeared around it.

I capped the raise at 1.6 times, which is reached at 75 % and below. The sharpness against native for the 50 % stills is now 1.12 in the woods, 1.04 at night, 0.98 in the house, 1.04 in the kitchen and 1.00 in the hallway, and PSNR against native went up in all five (31.5 dB in the woods, 41.0 dB in the hallway). The aliasing of leaf edges at 50 % is still there. It is in the raw render, which has a quarter of the pixels. The next post explains how I later tuned the sharpening further, from measurements.

![A 50 % still of the woods, left edge and centre: native, before the cap, after the cap](/images/2026-11-06-upscaler-sweep-and-edge-smear/upscale-50-edge-before-after.jpg "Rows from the top: native, 50 % before the cap, 50 % after. Each row shows the left edge (left) and the centre (right) of the same frame.")

### Do the settings do their job

I lowered every setting one at a time from all-High at native, at 2560 by 1440, and measured the mean GPU frame over the bench poses. The woods base was 9.62 ms and the house 3.83 ms.

| Lowered | Woods | House |
|---|---|---|
| Meshes Low / Max | -10 % / +10 % | 0 |
| AO Medium / Off | -4 % / -7 % | +1 % / -4 % |
| Volumetrics Low | -3 % | -3 % |
| Shadows Medium / Low (before) | 0 / -3 % | noise / -3 % |
| Reflections off | 0 | -4 % |
| Contact shadows off | 0 | -1 % |
| Textures Low | memory only | memory only |

Shadows were the weak row. The sun's cascades are cached while the camera holds still, and in a walk the whole shadow pass takes 0.1 ms, so smaller shadow tiles saved nothing. Shadows Medium now also pulls the cascades in to three quarters of their distance. Low pulls them to half, turns off PCSS (the contact-hardening soft shadow filter), and drops the lamps' shadows, so only the flashlight casts one. The far shadow face still covers everything past the last cascade. That saves 0.6 ms in the house bench and 0.1 to 0.4 ms in a woods walk. Shadows are cheap in this engine, and the menu line for the setting says what Low does.

![The house parlor with Shadows High and Low](/images/2026-11-06-upscaler-sweep-and-edge-smear/shadows-high-vs-low-house.jpg "The house parlor, Shadows High (top) and Low (bottom). At Low the lamp shadows and the soft edges are gone; the flashlight still casts its shadow.")

The presets do scale. For a woods walk at 1440p, along the route that `Check-FrameSpikes` uses, the mean GPU time and the 99th percentile were:

| Preset | Mean (ms) | 99th percentile (ms) |
|---|---|---|
| Max | 11.06 | 12.48 |
| Prioritize graphics | 9.65 | 10.94 |
| Balanced | 7.70 | 8.84 |
| Prioritize performance | 5.42 | 6.33 |

That is a factor of two from top to bottom. Most of it comes from resolution, mesh detail and AO. The leaf prepass barely shrinks with resolution (3.27 to 2.98 ms at 77 %), because triangle count limits it, not pixel count.

I could not reproduce my report that the mouse would not drag properly after pressing Escape. A Win32 driver opened the menu in the woods at 1600 by 900, moved the cursor, hovered, clicked, and dragged with the button held. The cursor moved freely and was never clipped, hover followed it, and clicks changed settings.

Two additions came with this work. `--graphics-file=PATH` lets automated runs (benches, captures) use a settings file without touching `Saved/Settings/Graphics.json`. The upscaler's wind rule, which drops object motion under half a pixel a frame, now measures that half pixel in output pixels.

## Bright blocks when standing still at 50 %

With my custom set at 50 % and Sharpness High, walking looked fine. After I stopped, the centre stayed focused and the area around it became noisy, bright and hazy.

### Reproducing it

I ran my settings file through `--graphics-file` at 1600 by 900, walked for 300 frames and then stood still. Native was clean. Upscaled, it was clean at frame 40, showed dashes by frame 150, and kept getting worse to frame 1200. It happened at every scale, weakest at 77 %. It happened with sharpness off, with time frozen (so not wind), and with reprojection forced to zero (so not motion). Turning off the thin-feature rule removed it.

### Why the thin-feature rule caused it

> **Background: history clipping and its exception.** A temporal resolve clips the history to the range of colours in the current frame's 3 by 3 neighbourhood. History outside that range is stale, so it is moved inside. The effect on a very thin object is harmful, because a twig thinner than one render pixel is only hit by some of the jitter phases. In the other phases the neighbourhood contains only background, and the clip erases the twig from the history. My thin-feature rule (see [the earlier post](/posts/2026-11-05-thin-features-and-dynamic-resolution/)) keeps the history unclipped where its local mean agrees with the current frame's. A twig that the current samples happen to miss is then retained.

The rule applied on every jitter phase. In the first frames after the camera stops, an output pixel between samples is filled from the nearest sample, and that sample is sometimes sky. Against dense canopy, the two 3 by 3 means agree anyway, since both are dark, so the sky value was never clipped out. Bright blocks and dashes then built up wherever canopy thins against the sky, which is at the sides of the screen. The centre looks down the darker path, which is why it stayed clean.

### The fix

The history now stays unclipped only on phases whose nearest sample lands outside the output pixel. Those phases cannot see what is in the pixel, so they must not change the history. A phase that samples inside the pixel clips as usual and so corrects the history every few frames. Thin twigs still survive, and wrong sky samples are removed.

![Walk, then stand for 800 frames at 50 %: before (top) and after (bottom)](/images/2026-11-06-upscaler-sweep-and-edge-smear/path-slice-50-standing-before-after.jpg "Path slice at 50 % after walking and standing for 800 frames. Top: before the fix, with bright dashes and blocks against the sky at both sides. Bottom: after the fix.")

I measured capture sets against native at 2560 by 1440.

- At 77 %, walk flicker is unchanged (11.64 % of pixels reversing), and wind produces no blips. In stills, PSNR is higher in every view (woods 34.0 to 34.8 dB, kitchen 39.8 to 41.7 dB), and sharpness is 0.90 to 1.03 of native.
- At 50 %, the walk is at 9.21 % and wind gives 2 blips, both as before. In stills, PSNR is higher in all five views (house 34.8 to 36.3 dB, kitchen 36.3 to 37.1 dB, woods 31.5 to 31.9 dB), and sharpness is 0.97 to 1.02 of native.
- All 125 tests pass. The native woods walk has a mean of 9.89 ms and one spike. Native is untouched, since only the upscaler changed.

## Open issues

At 50 % with Textures Medium, the near ground is softer than native. That is a quarter of the pixels plus half the texture detail, so I do not count it as a fault. The leaf edges' own aliasing at 50 % remains. The next post covers a further audit of every setting and a fix for the picture seeming to refocus while standing still.
