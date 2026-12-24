---
title: Upscaler sweep: bloom sizing, edge smear and bright blocks
date: 2026-11-06
order: 1
summary: A second look at my upscaler fixed bloom sizing and a frozen-pixel weight, capped sharpening that smeared edges, and stopped bright blocks.
topics: image
cover: /images/2026-11-06-upscaler-sweep-and-edge-smear/path-slice-50-standing-before-after.jpg
---

My temporal upscaler and the graphics presets were new, and I had looked at them in only a few scenes. I went through them again in three passes. The first read the code for faults. The second asked why a still picture at Performance (50 % render scale) looked smeared at the edges. The third chased a defect that appeared only after standing still for a few seconds: bright blocks in the canopy. The features are described in [the upscaler post](/posts/2026-11-05-temporal-upscaler/) and [the settings post](/posts/2026-11-05-graphics-settings/).

> **In short**
>
> - **Goal:** make the upscaler and presets correct in scenes and settings I had not tried yet.
> - **Approach:** check every suspected fault against the code, then measure each reported symptom against native rendering.
> - **What worked:** sizing bloom from the output image, capping the sharpening raise at 1.6 times, and clipping history on phases that can see the pixel.
> - **What did not:** the shadow setting saved nothing at first, because shadows were already cheap and cached.
> - **Result:** bloom at 50 % came to within 0.44 of native instead of 0.92, 50 % stills now reach 0.97 to 1.02 of native sharpness, and bright blocks no longer build up.

![A walk and 800 still frames at 50 %, before and after](/images/2026-11-06-upscaler-sweep-and-edge-smear/path-slice-50-standing-before-after.jpg "Path slice at 50 % after walking and standing for 800 frames. Top: before the fix, with bright dashes and blocks against the sky at both sides. Bottom: after the fix.")

## Faults found by reading the code

I checked every suspected fault in the code before changing anything. Some applied. Others did not, for example one that depended on a scene being loaded twice in one run, which the engine never does.

### Bloom was sized from the render, not the output

> **Background: how bloom is built.** Bloom is the glow around bright areas. The renderer takes the bright part of the image, blurs it widely and adds the blur back. A single wide blur is expensive, so the usual method is a chain: the image is downsampled step by step to half, a quarter, an eighth of its size and so on, each level a small, cheap blur of the one before. The levels are then upsampled and added together. A pixel in a coarse level covers many screen pixels, so a small filter there gives a very wide glow. The width of the glow on screen therefore depends on the size of the first level.

Bloom reads the image after the upscaler has run, which has the screen's size. I had sized the bloom levels from the render size, which is smaller. At 50 % each level was half as large as it should be, so each covered twice the screen width, and the glow spread 1/ratio wider than at native. The first downsample also read from a texture whose texels were bigger than it expected, and so missed most of each texel.

The levels now follow the image bloom actually reads. Comparing the hallway lamp at 50 % with native by the low-frequency difference of the glow, the figure fell from 0.92 to 0.44. At 77 % it went from 0.42 to 0.33. The change costs 0.025 ms.

![The hallway lamp at 50 %: native, before and after](/images/2026-11-06-upscaler-sweep-and-edge-smear/bloom-hallway.jpg "The hallway wall lamp, left to right: native, 50 % before the fix, 50 % after the fix with the bloom levels sized from the output image. The glow in the right panel matches the left panel.")

### Output pixels that almost never updated

At 50 % a render pixel covers four output pixels, and an output pixel far from every sample centre gathers only tiny weights, in some cases as small as 3e-6. My blend divided the sample weight by the larger of the pixel's confidence and 1e-3. That floor was above those weights, so a pixel far from any sample almost never took in the new frame and stayed close to frozen. The floors are now 1e-30, only a guard against division by zero. At 67 % and above the weights are never that small, so nothing changes there.

### Smaller fixes

- **Dynamic resolution without TAA.** With TAA off, or with an orthographic camera, the renderer cannot draw into a corner of a larger target, so every scale change recreated the targets. That was the 21 ms hitch that dynamic resolution exists to avoid. The controller now holds the largest scale until drawing into a corner is possible again.
- **Stepping up from an off-grid minimum.** From a minimum of 0.6 under a largest scale of 0.67, the controller jumped straight to 0.67. It now goes to 0.62.
- **Options menu.** Clicking a row's label changed the setting, and now only the arrows and the value do. Holding Escape could release the mouse after the menu had closed, and the cursor could be hidden while the menu was open. Both are fixed.
- **Saved settings.** A hand-edited settings file that still named a preset had its edits reset to that preset. The preset is now applied only if the file still matches it.

The dark specks at 50 % that I had left open turned out to be fewer than at native: 3,956 against 4,728 frames above 0.08 while walking, and almost none in wind. I closed that item. At native, the benchmarks were unchanged, with images identical (0.00 to 0.03 mean) and GPU times within noise. At 0.67 the images change where bloom is, by up to 1.1 mean, and frames cost 0.02 to 0.05 ms more.

## Crisp in the middle, smeared at the edges

On a custom set at Performance, standing still, the picture looked sharp in the middle and distorted at the edges. I also felt that the settings did not do their job: lowering them should save time, and leaving them on Max should look best.

### The cause was the sharpening

> **Background: sharpening after an upscale.** An upscaled image is slightly softer than a native one, because it blends samples from different frames and positions. A sharpening filter compensates by adding back the difference between a pixel and a blurred copy of its neighbourhood: `out = c + amount * (c - blur(c))`. Too high an amount causes halos and exaggerates noise. It also acts unevenly: wherever the upscaled image was already sharp, extra amount makes it sharper than native, and wherever it was soft, the same amount only brings it back toward native.

When the picture was upscaled, I raised the sharpening by a factor of `1 + 2.4 * (1 - ratio)`. At 50 % that is 2.2 times the scene's amount, and 3.3 times with Sharpness set to High. The centre came out 1.2 to 1.4 times as sharp as native. The corners did not, because lens distortion softens them and the leaf cards that alias at a quarter of the pixels sit near the edges. A still frame read as crisp in the middle and smeared around it.

I capped the raise at 1.6 times, reached at 75 % and below. Sharpness against native for the 50 % stills is now 1.12 in the woods, 1.04 at night, 0.98 in the house, 1.04 in the kitchen and 1.00 in the hallway, and the PSNR against native rose in all five (31.5 dB in the woods, 41.0 dB in the hallway). The aliasing of leaf edges at 50 % remains. It is in the raw render, which has a quarter of the pixels.

![A 50 % still of the woods: native, before the cap, after the cap](/images/2026-11-06-upscaler-sweep-and-edge-smear/upscale-50-edge-before-after.jpg "Rows from the top: native, 50 % before the cap, 50 % after. Each row shows the left edge (left) and the centre (right) of the same frame.")

### Do the settings do their job

I lowered every setting one at a time from all-High at native, at 2560 by 1440, and measured the mean GPU frame over the benchmark poses. The base was 9.62 ms in the woods and 3.83 ms in the house.

| Lowered | Woods | House |
|---|---|---|
| Meshes Low / Max | -10 % / +10 % | 0 |
| AO Medium / Off | -4 % / -7 % | +1 % / -4 % |
| Volumetrics Low | -3 % | -3 % |
| Shadows Medium / Low (before) | 0 / -3 % | noise / -3 % |
| Reflections off | 0 | -4 % |
| Contact shadows off | 0 | -1 % |
| Textures Low | memory only | memory only |

Shadows were the weak row. The sun's cascades are cached while the camera holds still, and in a walk the whole shadow pass takes 0.1 ms, so smaller shadow tiles saved nothing. Shadows Medium now also pulls the cascades in to three quarters of their distance. Low pulls them to half, turns off the contact-hardening soft shadow filter, and drops the lamps' shadows, so only the flashlight casts one. The far shadow face still covers everything past the last cascade. That saves 0.6 ms in the house benchmark and 0.1 to 0.4 ms in a woods walk. Shadows are cheap in this engine, and the menu line for the setting says what Low does.

![The house parlor with Shadows High and Low](/images/2026-11-06-upscaler-sweep-and-edge-smear/shadows-high-vs-low-house.jpg "The house parlor, Shadows High (top) and Low (bottom). At Low the lamp shadows and the soft edges are gone; the flashlight still casts its shadow.")

The presets do scale. For a woods walk at 1440p:

| Preset | Mean (ms) | 99th percentile (ms) |
|---|---|---|
| Max | 11.06 | 12.48 |
| Prioritize graphics | 9.65 | 10.94 |
| Balanced | 7.70 | 8.84 |
| Prioritize performance | 5.42 | 6.33 |

That is a factor of two from top to bottom, most of it from resolution, mesh detail and AO. The leaf prepass barely shrinks with resolution (3.27 to 2.98 ms at 77 %), because triangle count limits it, not pixel count.

I could not reproduce a report that the mouse would not drag properly after pressing Escape. A scripted run opened the menu in the woods, moved the cursor, hovered, clicked, and dragged with the button held. The cursor moved freely and was never clipped, and clicks changed settings.

## Bright blocks when standing still at 50 %

With the custom set at 50 % and Sharpness High, walking looked fine. After I stopped, the centre stayed focused and the area around it became noisy, bright and hazy.

### Reproducing it

I walked for 300 frames at 1600 by 900 and then stood still. Native was clean. Upscaled, it was clean at frame 40, showed dashes by frame 150, and kept getting worse to frame 1200. It happened at every scale, weakest at 77 %, and with sharpness off, with time frozen (so not wind), and with reprojection forced to zero (so not motion). Turning off the thin-feature rule removed it.

### Why the thin-feature rule caused it

That rule, described in [the thin features post](/posts/2026-11-05-thin-features-and-dynamic-resolution/), keeps history unclipped where its local mean agrees with the current frame's, so that a twig the current samples happen to miss survives. It applied on every jitter phase. In the first frames after the camera stops, an output pixel between samples is filled from the nearest sample, and that sample is sometimes sky. Against dense canopy the two local means agree anyway, since both are dark, so the sky value was never clipped out. Bright blocks and dashes built up wherever canopy thins against the sky, at the sides of the screen. The centre looks down the darker path, which is why it stayed clean.

### The fix

History now stays unclipped only on phases whose nearest sample lands outside the output pixel. Those phases cannot see what is in the pixel, so they must not change the history. A phase that samples inside the pixel clips as usual and corrects the history every few frames. Thin twigs still survive, and wrong sky samples are removed.

Measured against native at 2560 by 1440:

- **At 77 %,** walk flicker is unchanged at 11.64 % of pixels reversing, and wind produces no blips. PSNR in stills is higher in every view (woods 34.0 to 34.8 dB, kitchen 39.8 to 41.7 dB), and sharpness is 0.90 to 1.03 of native.
- **At 50 %,** the walk is at 9.21 % and wind gives 2 blips, both as before. PSNR is higher in all five views (house 34.8 to 36.3 dB, kitchen 36.3 to 37.1 dB, woods 31.5 to 31.9 dB), and sharpness is 0.97 to 1.02 of native.

Native is untouched, since only the upscaler changed. A walk through the woods at native has a mean of 9.93 ms and no spikes.

Two limits remain. At 50 % with Textures Medium the near ground is softer than native, which is a quarter of the pixels plus half the texture detail. And a scale change still restarts the half-resolution histories for clouds, shafts and screen radiance, because reprojecting them would need last frame's drawn size.
