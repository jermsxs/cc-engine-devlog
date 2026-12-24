---
title: A film-camera chain: auto-exposure, bloom, LUT grading and sRGB
date: 2026-09-28
order: 5
summary: How a dark scene gets exposure limits, glow around lamps, a colour grade and exact sRGB output, in a post-processing chain that costs 0.25 ms.
topics: image
cover: /images/2026-09-28-the-camera/bloom-sconce.jpg
---

What happens after the 3D scene is drawn decides whether the image reads as a photograph. It controls how bright lights glow, how the camera copes when the view moves from a dark room to a lit one, the colour palette and the grain. Until now all of that was one pass with a hand-made blur and a fixed exposure. I replaced it with a chain of separate steps.

> **In short**
>
> - **Goal:** an image that behaves like a film camera in a dark house: lamps glow, exposure adapts but never lifts the darkness, and the colours have a palette.
> - **Approach:** render in linear HDR, meter with a histogram, build bloom from a chain of shrinking images, then tone map, convert to sRGB and grade with a colour look-up table.
> - **What worked:** percentile metering with exposure limits, and a bloom that discounts single extreme pixels.
> - **What did not:** the old bloom produced blocky squares around the sconce glass, and a power of 2.2 stood in badly for the sRGB curve near black.
> - **Result:** the whole post stage fell from about 0.32 ms to 0.25 ms while doing more.

![A wall sconce, with the old bloom on the left and the new mip chain on the right](/images/2026-09-28-the-camera/bloom-sconce.jpg "Left: the old single-pass bloom. Right: the new bloom wraps a smooth glow over the glass and collar.")

## Linear light, HDR and the display

A lamp is thousands of times brighter than a wall in shadow. The renderer keeps those real ratios as high dynamic range (HDR) numbers, in a 16-bit floating point target. A bulb can be several hundred in arbitrary units while a dark corner is a few thousandths. A screen shows 256 levels per channel. *Exposure* chooses which part of the range becomes visible, and *tone mapping* decides how to compress what lies above it.

Light adds linearly, since two equal lamps give twice the light, so lighting, blending and blurring must run on linear values. Screens and 8-bit images are not linear. Human vision is more sensitive to differences in dark tones, so the sRGB transfer function spends more of its 256 codes on the darks:

```
encoded = 12.92 · c                      for c ≤ 0.0031308
encoded = 1.055 · c^(1/2.4) − 0.055      otherwise
```

I had been using a power of 2.2 as an approximation, which differs near black because the sRGB curve has a short straight segment there. A linear value of 0.002 becomes level 15 of 255 with the power and level 6.6 with sRGB. In a scene this dark that matters. The back buffer now has an sRGB view, so the graphics hardware applies the exact curve when a pixel is written. The editor's interface was designed for plain bytes, so it draws through a second, non-sRGB view of the same memory, and an editor capture before and after changed no pixel outside the scene viewport. The scene itself gets deeper blacks, by up to 9 of 255 levels in the darkest tones.

## Exposure that cannot lift the darkness

Photographers measure light in stops, where one stop is a factor of two, and exposure value (EV) counts stops. A scene with average luminance `L` has:

```
EV100    = log2( L · 100 / K )          K = 12.5, a standard calibration constant
exposure = 1 / ( 1.2 · 2^EV100 )
```

An average luminance of 0.1 gives an EV100 of −0.32 and a multiplier of about 1.04. Doubling the brightness halves the multiplier.

The obvious choice for `L` is the average of all pixels, and it fails here: a bulb at 500 across 50 pixels outweighs a million pixels at 0.01. Averaging in the log domain gives every stop equal weight, which is what a histogram of log luminance provides.

- A compute pass bins each pixel's log2 luminance into 64 bins covering 2^−12 to 2^4, about a quarter stop per bin, sampling every second pixel in each direction.
- A second pass averages the bins between the 5th and 95th percentiles, ignoring the darkest and brightest 5%, so one lamp or one black corner cannot decide the exposure.
- The result becomes a target EV100. The camera moves toward it with `adapted += (target − adapted) · (1 − exp(−dt · speed))`, which behaves the same at any frame rate. The speed is 1.2 per second when the scene gets darker and 3.0 when it gets brighter, because an eye closes down faster than it opens up.
- When the clock is frozen or the camera jumps, exposure snaps to the target, so screenshots never catch it mid-adjustment.

A normal camera metering a nearly black room would open up until the average looked mid-grey, which is the opposite of the look I want. The scene therefore sets a minimum EV100 of −3 and a compensation of −3.3 EV. The highest exposure the camera can reach is `1 / (1.2 · 2^(−3 + 3.3)) = 0.68`, up from the fixed 0.5 used before. Dark views stay dark, while looking into a lamp or pointing the flashlight at a close door lowers the exposure so the picture is not blown out. Exposure now lives in the post pass, so bloom reads the same value and its threshold means "as bright as the camera sees it".

![Fixed exposure in the upper six views, metered auto-exposure in the lower six](/images/2026-09-28-the-camera/exposure-manual-vs-auto.jpg "Top: fixed exposure 0.5. Bottom: the metered camera with the limits. Dark views are unchanged, and the bright door and lamp views close down.")

## Bloom

A real lens or eye scatters a small share of the light from a very bright source into a glow around it. The screen cannot be brighter than white, but the glow tells the viewer that the source is far brighter than its surroundings. Bloom copies the bright parts of the image, blurs them and adds them back.

The difficulty is the radius. A believable glow around a lamp spans many pixels at 1440p, and the cost of a blur grows with its radius. My old pass took a handful of samples per pixel and produced blocky squares around the glass. The new bloom follows the mip-chain method from *Call of Duty: Advanced Warfare*:

1. **Shrink** the exposed image six times, to 1/64 of its width, each step with a 13-tap filter.
2. **Grow** it back. Each level is upsampled with a 3 × 3 tent filter and added into the next larger one, so the largest level ends up holding the sum of all six.

A small kernel on a small image covers a large area of the full image, so each level doubles the effective radius. The sum is tight near the bulb and wide and soft far from it, like a lens glow. The levels together are a third of one full-resolution pass, and the whole bloom costs 0.09 ms. Its strength is 0.38 in the demo scene, and a soft-knee threshold on the first shrink lets only bright pixels glow.

### Single pixels that flicker

The sconce bulb sits a few centimetres behind its glass, so some glass pixels carry HDR values hundreds of times brighter than the wall. If a 2 × 2 group contains one such pixel, the group average is a quarter of an enormous value. After more shrinking and bilinear growing, that pixel becomes a bright block, and it flickers as the camera moves because the pixel enters and leaves the group. The first shrink therefore uses a *Karis average*, weighting each sample by `1 / (1 + luma)`. A sample's contribution then grows as `L / (1 + L)`, which approaches 1, so one extreme pixel counts for little more than a bright one.

## Tone mapping and the grade

After exposure and bloom, values still range far above 1. A hard clamp turns everything above 1 into flat white and clips each channel separately, so bright colours shift hue. A *tone-mapping curve* maps the whole range into 0 to 1 with a toe that deepens the darks, a middle close to linear, and a shoulder that lets highlights approach white without a hard edge. I use the ACES filmic fit published by Narkowicz, per channel:

```
y = x · (2.51 x + 0.03) / ( x · (2.43 x + 0.59) + 0.14 )
```

![The ACES fit compared with a hard clip](/images/2026-09-28-the-camera/tone-curve.svg "The curve rises faster than linear in the shadows, then flattens. An input of 1 maps to 0.80 and an input of 4 to 0.97.")

Between 0.05 and 0.1 the output rises from 0.044 to 0.126, a steeper slope than linear, which adds contrast in the darks. Above 1 the slope falls, so a lamp-lit wall at 4 keeps some gradation at 0.97 instead of clipping.

A colour look-up table (LUT) is a 3D cube: the input colour selects a position, and the entry there is the new colour. Colourists use them to give a film its palette, and applying one costs two texture reads per pixel. Mine is 32 × 32 × 32, stored as a 1024 × 32 strip. Blue picks the slice, a bilinear read in each of the two nearest slices handles red and green, and a linear blend between them handles blue. A script writes two LUTs: a neutral one, and `re7_hallway`, which is desaturated with cool green-grey shadows, slightly warm highlights and crushed blacks. The neutral LUT moves no colour by more than 1/255, and on a real frame it changed pixels by at most 1/255, so the machinery adds no tint of its own. The grade runs after tone mapping and sRGB encoding, since the LUT's domain is the display range.

![The neutral LUT above and the re7_hallway LUT below, applied to the same views](/images/2026-09-28-the-camera/lut-neutral-vs-re7.jpg "Top: the neutral LUT. Bottom: the tuned grade, colder and greener in the shadows with warmer lamp light.")

## Vignette, grain and dither

The vignette darkens the corners with a smooth falloff. Film grain is per-pixel noise on the display image, scaled by `4 · L · (1 − L)` for display luminance `L`, so it is strongest in the midtones and zero at pure black and white, which keeps dark gradients from turning noisy. The strength is 0.04 and the vignette 0.62 in the demo scene. The noise pattern advances with a frame counter that stops when the clock stops, so two benchmark runs give identical screenshots, which I checked.

An 8-bit image has only 256 levels per channel, so a slow dark gradient spans a few levels and shows bands. A *dither* adds a small noise before rounding, here triangular noise of one level, so the rounding error no longer follows the image content.

## Results

The chain got cheaper while doing more. Bloom takes 0.09 ms and the exposure meter 0.03 ms. The post stage was about 0.25 ms, down from 0.32 ms, well under its 1 ms budget for an RTX 3060-class card. Measurements are from a Debug build on an RTX 4070 at 1440p.

| Pose | GPU frame before | after | Post before | after |
|---|---|---|---|---|
| south_start | 1.04 ms | 0.97 ms | 0.32 ms | 0.25 ms |
| north_corridor_long | 1.00 ms | 0.92 ms | 0.32 ms | 0.25 ms |
| west_lamp_closeup | 1.05 ms | 0.97 ms | 0.32 ms | 0.25 ms |

![The six benchmark poses with the new camera chain](/images/2026-09-28-the-camera/bench-after.jpg "The six poses after the camera work: metered exposure, the new grade, mip-chain bloom and grain.")

Metering averages the whole frame, and a centre-weighted meter would probably suit the flashlight better once there is gameplay to judge it by. The older tint controls still run before tone mapping and overlap with the LUT, so they are candidates for retirement.
