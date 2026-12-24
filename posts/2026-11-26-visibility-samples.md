---
title: Extra visibility samples for foliage, built twice and measured
date: 2026-11-26
order: 2
summary: I built the four-sample rebuild into the renderer twice. Two samples inside the prepass cost 1.35 ms and cut far flicker by 13 to 18%.
topics: outdoors, image
cover: /images/2026-11-26-visibility-samples/finished-off-two.jpg
---

[The previous post](/posts/2026-11-26-coverage-culling/) ended with an offline result: four depth samples per pixel with one shaded sample, rebuilt by borrowing neighbouring colours, closed most of the steadiness gap to true four-sample shading. The offline test used a larger dump as a stand-in for a real frame. Here I put the idea in the real renderer, at 1440p, after the temporal resolve, with a cost attached. I built it twice. The first version was easy and too expensive. The second is the form I would keep.

> **In short**
>
> - **Goal:** steadier far foliage at a price that fits a 72 fps frame.
> - **Approach:** sample visibility, meaning depth and the winning triangle, several times per pixel, shade once, and give the other samples a neighbour's colour.
> - **What worked:** two samples drawn inside the existing depth prepass lower flicker by 13 to 18% in every band and raise detail.
> - **What did not:** the first version drew the scene a second time and cost about 3.5 ms for four samples. The second version needed a fix for depth values that no longer matched bit for bit.
> - **Result:** two samples cost 1.35 ms per frame in the woods benchmark.

![Far canopy with the feature off and with two visibility samples](/images/2026-11-26-visibility-samples/finished-off-two.jpg "A still of the far canopy at 4x. Left: feature off. Right: two visibility samples.")

## What a visibility sample is

> **Background: visibility and shading are separate questions.** Rendering a pixel answers two questions. Which surface is visible there? And what colour does that surface have under the lights? The first needs only geometry: a depth and an identifier of the triangle that won. The second needs textures, lights, shadows and fog, and it is the expensive one. A deferred renderer separates them loosely by writing surface data to a buffer and lighting it later. A visibility buffer goes further and stores only the triangle identifier per pixel. My woods scene already has a depth prepass for plants that writes depth and the winning triangle id, so the visibility information exists before any shading is done.

Because visibility is cheap, it can be sampled more densely than shading. A visibility sample is one depth and id at one position inside a pixel. With four per pixel, a thin leaf's coverage is known to a quarter, while the lit pass still shades one sample per pixel.

The step that needs care is turning several visibility samples back into one colour. Only one sample per pixel is shaded, so each of the others must get its colour from somewhere. My rebuild gives each sample the colour of the shaded pixel, among this one and its eight neighbours, that is nearest to it in depth. The pixel is then the mean of its samples.

![The pipeline: several samples, shade once, rebuild](/images/2026-11-26-visibility-samples/visibility-flow.svg "The prepass takes several depth and id samples per pixel, the lit pass shades the centre sample once, and the rebuild gives the other samples a neighbour's colour before averaging.")

## First version: an added pass

The first version drew the opaque scene a second time after the prepass, writing only depth and winner ids into targets with 1, 2, 4 or 8 samples per pixel. A full-screen step before the temporal resolve did the rebuild. I measured it on the woods benchmark: 12 poses, 2560 by 1421, an RTX 4070.

| | Off | 1 sample | 2 | 4 | 8 |
|---|---|---|---|---|---|
| Prepass, ms | 3.45 | 6.13 | 6.56 | 6.86 to 7.22 | 8.79 |
| Frame, ms | 9.6 to 9.8 | 12.4 | 13.0 | 12.9 to 13.7 | 14.9 |

Drawing everything again costs 2.7 ms on its own. Going from one sample to four adds 0.7 to 1.1 ms on top, and to two samples 0.4 ms. The rebuild step is 0.30 ms. As an added pass, four samples cost about 3.5 ms per frame.

The flicker measure compares each moving frame with a settled still of the same pose. The two numbers in each cell are two walking paths.

| Band | Off | 2 samples | 4 samples |
|---|---|---|---|
| Near flicker | 4.69 / 6.18% | 3.98 / 5.39 | 3.69 / 5.04 |
| Middle flicker | 4.66 / 4.19% | 3.81 / 3.46 | 3.41 / 3.00 |
| Far flicker | 7.86 / 13.21% | 6.58 / 11.41 | 5.87 / 10.47 |
| Far detail | 0.930 / 0.868 | 0.970 / 0.920 | 0.953 / 0.904 |

Four samples lowered flicker by 18 to 28% in every band and noise by 8 to 18%, with detail up. Two samples gave 13 to 18%. That is about half of what true 2 by 2 supersampling gave at 1280 by 720, which was 37 to 56%.

![A still with and without the temporal resolve, with the feature off and with four samples](/images/2026-11-26-visibility-samples/rebuild-off-on.jpg "The far canopy. Top row: no temporal resolve. Bottom row: with it. Left column: feature off. Right column: four samples, with smoother leaf edges in both rows.")

The first version did what the offline test predicted, but the cost was too high to keep. It also had two weaknesses: skinned meshes were drawn in their bind pose in the extra pass, and the rebuild matched by depth only.

## Second version: the prepass takes the samples

The finished form removes the extra pass. The prepass itself draws into targets with two or four samples per pixel. The first sample sits at the pixel's centre, which needs programmable sample positions, and the second on its upper-left corner. A full-screen step copies the centre sample to the usual targets and depth, so the rest of the frame runs as before. The rebuild runs before the temporal resolve, using the depth samples and the shaded colours of the pixel and the three pixels around its corner.

### A depth-equal problem

Two passes in my renderer, the lit foliage pass and the leaf attribute pass, draw their geometry again and test depth for equality with the prepass, so that only the winning surface is shaded. That works only if the depth computed in the second pass is bit-identical to the one stored in the first.

A multisample pass does not guarantee this. The depth of its centre sample is not bit-equal to what a one-sample pass computes at the same place. Copied as it was, 5.8% of pixels lost their surface in the lit pass, far leaves most. The difference is never more than one float step.

I fixed it in two parts. The centre copy stores the depth one step farther. With the feature on, the two passes that tested for equal depth test less-or-equal instead and run the cut-out and fade tests themselves. I chose the offset by measuring the share of pixels clearly different from the normal image:

| Depth stored farther by | 0 steps | 1 | 2 | 4 | 8 |
|---|---|---|---|---|---|
| Pixels clearly different from the normal image | 6.7% | 0.024% | 0.031% | 0.048% | 0.082% |

One step is the smallest value that works, and each step beyond it gives up a little more.

### Cost and flicker

Same benchmark, two runs each.

| | Off | 2 samples | 4 samples |
|---|---|---|---|
| Frame, ms | 9.52 to 9.56 | 10.86 to 10.92 | 11.85 |
| Prepass | 3.40 to 3.43 | 4.10 to 4.12 | 4.98 |
| Lit pass | 3.30 | 3.68 | 3.70 |
| Post (rebuild included) | 0.87 | 1.11 to 1.14 | 1.18 |
| Heaviest pose | 11.1 to 11.2 | 12.6 | 13.7 |

Two samples cost 1.35 ms, more than the 0.7 to 0.8 ms I had estimated. The parts are 0.7 ms in the prepass for the two samples and the centre copy, 0.4 ms in the lit pass because leaves now make their own cut-out test, and 0.25 ms for the rebuild. Fewer taps in the rebuild saved only 0.02 ms.

With two samples, flicker is down 13 to 18% in every band (near 3.98 / 5.40, middle 3.86 / 3.44, far 6.68 / 11.43, against 4.69 / 6.18, 4.66 / 4.19 and 7.86 / 13.21 with the feature off) and far detail rises from 0.930 / 0.868 to 0.960 / 0.910. That matches what the added pass gave with two samples. In the frame-spike walk in the woods, the mean was 10.61 ms off and 11.88 ms with two samples, with a worst frame of 13.88 ms and no spikes in either run. A 72 fps frame allows 13.9 ms.

## Results and limits

Two visibility samples inside the prepass give 13 to 18% less flicker and more detail for 1.35 ms in the woods. With the feature off, the picture matches the earlier one within run-to-run noise: 0.1% of pixels, at most 6 levels.

Whether that is worth 1.35 ms is a judgement I wanted to make by eye on a real walk as well as by script. The setting is an environment variable read at startup, so no automated test turns it on, and a graphics-menu setting and a test would be needed to keep it.

The result also leaves a doubt. The flicker measure compares each moving frame with a still taken with the same feature switched on, so it cannot see a picture that has become softer. I came back to this by measuring the samples against a different reference in [the next experiment on joining samples with leaf history](/posts/2026-11-27-the-join/).
