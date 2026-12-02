---
title: Extra visibility samples, first as an added pass and then inside the prepass
date: 2026-11-26
order: 2
summary: I built the offline four-sample rebuild into the renderer behind a switch, first as a second pass and then as the prepass itself. Two samples cost 1.35 ms and cut flicker by 13 to 18 %.
tags: renderer, foliage, performance
cover: /images/2026-11-26-visibility-samples/finished-off-two.jpg
---

[The previous post](/posts/2026-11-26-coverage-culling/) ended with an offline result. Four depth samples per pixel with one shaded sample, rebuilt by borrowing neighbouring colours, closed most of the steadiness gap to true four-sample shading. The offline test used a larger dump as a stand-in. This post covers the two renderer versions I built to test it in the real frame, at 1440p, after the temporal resolve, with a cost attached.

Both versions are behind the environment variable `CC_VISIBILITY_SAMPLES`. Unset, nothing is created or drawn and the game is unchanged. They are on a branch that I did not merge.

## What a visibility sample is

> **Background: visibility and shading are separate questions.** Rendering a pixel answers two questions. The first is which surface is visible there. The second is what colour that surface has under the lights. The first needs only geometry: depth and an identifier of the triangle that won. The second needs textures, lights, shadows and fog, and it is the expensive one.
>
> A deferred renderer already separates them in a loose way, by writing surface data to a buffer and lighting it later. A visibility buffer goes further and stores only the triangle identifier per pixel, and fetches the attributes when shading. My woods scene has a depth prepass for plants that writes depth and the winning triangle id, and the lit pass reads them. So the visibility information is available before any shading is done.
>
> Because visibility is cheap, it can be sampled more densely than shading. A visibility sample is one depth and id value at one position inside a pixel. With four of them per pixel, a thin leaf's coverage is known to a quarter, as described in the previous post, while the lit pass still shades one sample per pixel.

The step that needs care is turning several visibility samples back into one colour. Only one sample per pixel is shaded, so each of the others has to get its colour from somewhere. My rebuild gives each sample the colour of the shaded pixel, among this one and the eight around it, that is nearest to it in depth. The pixel is then the mean of its samples.

![The visibility pipeline: N samples, shade once, rebuild](/images/2026-11-26-visibility-samples/visibility-flow.svg "The prepass takes N depth and id samples per pixel, the lit pass shades the centre sample once, and the rebuild gives the other samples a neighbour's colour before averaging.")

## First version: an added pass

The first version drew the opaque scene a second time after the prepass, writing depth and winner ids only, into targets with 1, 2, 4 or 8 samples per pixel. A full-screen step before the temporal resolve (`VisibilitySamples.hlsl`) did the rebuild described above. `CC_VISIBILITY_REBUILD=0` leaves the rebuild out, so the extra pass can be timed alone.

### Cost of the added pass

Woods bench, 12 poses, my settings, 2560 by 1421, RTX 4070. The extra pass lands in the prepass time.

| | Off | 1 sample | 2 | 4 | 8 |
|---|---|---|---|---|---|
| Prepass, ms | 3.45 | 6.13 | 6.56 | 6.86 to 7.22 | 8.79 |
| Frame, ms | 9.6 to 9.8 | 12.4 | 13.0 | 12.9 to 13.7 | 14.9 |

Drawing everything again costs 2.7 ms on its own. Going from one sample to four adds 0.7 to 1.1 ms on top, and to two samples 0.4 ms. The rebuild step is 0.30 ms. As an added pass, four samples cost about 3.5 ms per frame.

### Flicker while walking

I measured with `Check-MotionClarity.ps1` on `long_stretch` and `last_stretch`, the two numbers in each cell in that order.

| Band | Off | 2 samples | 4 samples |
|---|---|---|---|
| Near flicker | 4.69 / 6.18 % | 3.98 / 5.39 | 3.69 / 5.04 |
| Middle flicker | 4.66 / 4.19 % | 3.81 / 3.46 | 3.41 / 3.00 |
| Far flicker | 7.86 / 13.21 % | 6.58 / 11.41 | 5.87 / 10.47 |
| Far detail | 0.930 / 0.868 | 0.970 / 0.920 | 0.953 / 0.904 |

Four samples lowered flicker by 18 to 28 % in every band and noise by 8 to 18 %, with detail up in every band. Two samples gave 13 to 18 %. That is about half of what true 2 by 2 supersampling gave at 1280 by 720, which was 37 to 56 %.

![A still with and without the temporal resolve, with the prototype off and with four samples](/images/2026-11-26-visibility-samples/rebuild-off-on.jpg "The far canopy. Top row: no temporal resolve. Bottom row: with it. Left column: prototype off. Right column: four samples. Leaf edges are smoother with four samples in both rows.")

The first version did what the offline test predicted, and the cost was too high to keep, because it was an added pass. Skinned meshes were drawn in their bind pose in that pass, and the rebuild matched by depth only.

## Second version: the prepass takes the samples

The finished form removes the extra pass. With `CC_VISIBILITY_SAMPLES` set to 2 or 4, the prepass itself draws into targets with that many samples per pixel. The first sample sits at the pixel's centre, which needs programmable sample positions, and the second on its upper-left corner. A full-screen step (`VisibilityCentre.hlsl`) copies the centre sample to the usual targets and depth, so the rest of the frame runs as before. The rebuild runs before the temporal resolve (`VisibilitySamples.hlsl`), using the depth samples and the shaded colours of the pixel and the three pixels around its corner.

### The depth-equal problem

Two passes in my renderer, the lit foliage pass and the leaf attribute pass, draw their geometry again and test depth for equality with the prepass, so that only the winning surface is shaded. That works only if the depth value computed in the second pass is bit-identical to the one stored in the first.

A multisample pass does not guarantee this. The depth of the centre sample is not bit-equal to what a one-sample pass computes at the same place. Copied as it was, 5.8 % of pixels lost their surface in the lit pass, far leaves most. The difference is never more than one float step.

I fixed it in two parts. The centre copy stores the depth one step farther. With the feature on, the two passes that tested EQUAL test LESS_EQUAL and run the cut-out and fade tests themselves. With the rebuild off, the image then matches the normal one except for 0.006 % of pixels. I chose the offset by measuring the share of pixels clearly different from the normal image:

| Depth stored farther by | 0 steps | 1 | 2 | 4 | 8 |
|---|---|---|---|---|---|
| Pixels clearly different from the normal image | 6.7 % | 0.024 % | 0.031 % | 0.048 % | 0.082 % |

One step is the least of the values tried that works, and each step beyond it gives up a little more.

### Cost

Same bench as above, two runs each.

| | Off | 2 samples | 4 samples |
|---|---|---|---|
| Frame, ms | 9.52 to 9.56 | 10.86 to 10.92 | 11.85 |
| Prepass | 3.40 to 3.43 | 4.10 to 4.12 | 4.98 |
| Lit pass | 3.30 | 3.68 | 3.70 |
| Post (the rebuild is in it) | 0.87 | 1.11 to 1.14 | 1.18 |
| Heaviest pose | 11.1 to 11.2 | 12.6 | 13.7 |

Two samples cost 1.35 ms, more than the 0.7 to 0.8 ms I had estimated. The parts are 0.7 ms in the prepass for the two samples and the centre copy, 0.4 ms in the lit pass because leaves now make their own cut-out test, and 0.25 ms for the rebuild. Fewer taps in the rebuild saved only 0.02 ms.

### Flicker while walking

| Band | Off | 2 samples |
|---|---|---|
| Near flicker | 4.69 / 6.18 % | 3.98 / 5.40 |
| Middle flicker | 4.66 / 4.19 % | 3.86 / 3.44 |
| Far flicker | 7.86 / 13.21 % | 6.68 / 11.43 |
| Far detail | 0.930 / 0.868 | 0.960 / 0.910 |

Flicker is down 13 to 18 % in every band and detail is up. That is the same as the added pass gave with two samples.

![A still of the far canopy at 4x, with the feature off on the left and two samples on the right](/images/2026-11-26-visibility-samples/finished-off-two.jpg "Left: feature off. Right: two visibility samples. A still at 4x.")

### Verification

- The full test suite, 129 of 129, passes with the feature off. The default path gained three shader programs and nothing else.
- With the feature off, the still matches the earlier one to within run-to-run noise: 0.1 % of pixels, at most 6 levels.
- `Check-FrameSpikes.ps1` in the woods at my settings: off, mean 10.61 ms and worst 12.29. Two samples, mean 11.88 ms, 99th percentile 13.18, worst 13.88. There are no spikes in either run. The worst frame with two samples sits at the 13.9 ms a 72 fps frame allows.

## Limits and what I did next

The switch is an environment variable read at startup, so no automated test turns the feature on. Skinned meshes and every other prepass surface are handled in this version, and the bind-pose limit is gone. I did not check the editor's selection outline with the feature on.

Whether a 13 to 18 % drop in flicker is worth 1.35 ms is a judgement, and I wanted to make it by eye on a real walk and not by the script alone. If I keep it, it needs a graphics-menu setting in place of the variable, and a test. The lit pass's 0.4 ms might come back by matching leaf pixels on the visibility id.

The two-sample result also left a doubt. The measure I used compares each moving frame with a still taken with the same switch on, so it cannot see a picture that has become softer. I came back to this when I measured the samples again against a different reference, in [the join post](/posts/2026-11-27-the-join/).
