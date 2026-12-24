---
title: Trimming ray-traced shadow cost and fixing double-dark eyes
date: 2026-12-10
order: 4
summary: A stale shader copy hid the real cost of the skin thickness rays. I cut it from 0.115 to 0.05 ms and removed a double shadow that darkened the eyes.
topics: lighting, gpu
cover: /images/2026-12-10-ray-tracing-open-items/cover.jpg
---

Mara's ray-traced shadows had a budget of 0.5 ms close up on my RTX 4070 at 1440p. They already had a [ray-traced character shadow](/posts/2026-12-09-ray-traced-shadows/), a [temporal denoiser with checkerboard rays](/posts/2026-12-10-shadow-denoiser/) and [thickness rays and an exact visibility compare](/posts/2026-12-10-thin-skin-and-exact-visibility/). This post is about what those left open.

It begins with a correction. I had written that the thickness rays cost nothing measurable, and that was wrong because of a mistake in how I measured. The same mistake can affect any shader timing in the engine.

> **In short**
>
> - **Goal:** bring the ray-traced shadows back inside the 0.5 ms budget and fix the eyes, which were too dark under some lights.
> - **Approach:** time each part of the pass by stubbing it out in the shader that actually runs, and compare eye error against the path tracer for each change.
> - **What worked:** a smaller reach and one shared thickness answer per pair of pixels, and removing the eye's screen-space occlusion where the rays already shadow it.
> - **What did not:** reusing last frame's thickness (more flicker) and fewer hair-proxy classes (error too large for the saving).
> - **Result:** thickness rays fell from about 0.115 to 0.05 ms and the pass to 0.52 ms; eye error under the flash fell from 1.017 to 0.490 stops.

![Mara's face under a ray-traced light](/images/2026-12-10-ray-tracing-open-items/cover.jpg "Mara's face after the eye fix.")

## A measurement that tested the wrong shader

The game reads its shaders from a copy in the build folder. My timing runs had edited only the source tree, so the shader that ran was not the one I had changed. Every run, stubbed or not, logged the same hash for the ray shader, and that is what exposed it.

> **Background: measuring a pass by removing part of it.** A GPU pass's cost is read from timestamp queries around it. To find what part of it costs, I replace that part with a stub that returns a constant, so the compiler removes the work, and compare the pass's time with and without. The method only works if the stub is in the shader that runs, so I check the shader hash in the log. I also repeat each run, because two runs of one build differ a little.

With the stub placed in the correct copy, two runs each, close up in the game:

| | Ray shadows in all | Rays pass |
|---|---|---|
| Thickness rays stubbed | 0.470 ms | 0.139 ms |
| First version (3 cm reach, both checkerboard pixels) | 0.583 ms | 0.254 ms |

The thickness rays cost about 0.115 ms and put the total 0.08 ms over budget. An earlier flicker check had the same fault, so I repeated it.

## Making the thickness rays cheaper

Skin transmits a little light, so a thin ear or the edge of a nose glows when a strong light is behind it. From a point on the side facing away from the light, one ray goes into the skin and a second finds where it leaves. The distance between them is the thickness, and the [thin skin post](/posts/2026-12-10-thin-skin-and-exact-visibility/) explains it fully. Stubbing one part at a time showed the onward ray costs 0.08 ms and the exit ray 0.03 ms. Tracing the checkerboard's untraced half as well doubled both.

> **Background: checkerboard rays.** A checkerboard traces rays for half the pixels each frame, in a chessboard pattern that swaps on the next frame, and the temporal denoiser fills the other half from the previous frame. It halves the ray cost at the price of a little noise when the camera moves.

| Tried | Total | Kept |
|---|---|---|
| Reach 15 mm instead of 3 cm | 0.555 | yes |
| Reach 10 mm | 0.549 | no |
| The untraced half keeps last frame's thickness | 0.515 | no |
| **One thickness per fixed pair of pixels** | **0.520** | **yes** |
| 4 hair-proxy classes instead of 8 | 0.468 | no |
| 6 hair-proxy classes | 0.515 | no |

- **Reach.** Light through skin falls off quickly with thickness, so a ray looking 3 cm deep mostly measures skin passing under 0.1% of the light. Cutting to 15 mm changed the skin error by at most 0.004 stops. A reach of 10 mm saved only 0.006 ms more and cuts into light that does pass.
- **Last frame's thickness.** This was the cheapest change but left 6% more pixels flickering on her shadow side. I counted sign reversals of a pixel's brightness over a dolly move, and the middle third went from 2.13% to 2.31%. I rejected it.
- **One thickness per pair of pixels.** Each GPU thread always holds the same two checkerboard pixels, and one answer is written to both. Neighbouring skin has almost the same thickness. The flicker is unchanged (2.12% and 2.13% against 2.14%).
- **Fewer hair-proxy classes.** I tried this to pay for the rest. With 4 classes the key rig's skin error went from 0.58 to 1.07 stops, so I kept 8.

At a lid's edge, an eye pixel gave its answer of "no thin skin" to the skin pixel beside it. Removing that cost nothing, so the pair now takes its answer from its skin pixel. The final shader measured 0.520 ms: 0.261 for the structures, 0.190 for the rays and 0.068 for the denoiser. That is 0.02 ms over budget, and whether light through thin skin is worth it is a look decision I have not made.

![A bar chart of the ray-traced shadow cost](/images/2026-12-10-ray-tracing-open-items/thickness-cost.svg "Cost close up in the game, with the 0.5 ms budget marked. The last bar is the shipped version.")

## The eyes darkened twice

After the exact visibility compare, the flash rig's eyes still had a darkest quarter 1.10 stops from the path tracer. A closer rig, framing the flash at 6 degrees, put it at 0.26, inside my target of 0.5, so that number had come from a handful of pixels. The same measurement showed the real fault: over the whole eye the engine was 0.9 stops too dark, and the error was the same with rays on and off (0.947 against 0.950). It did not come from shadows.

> **Background: screen-space occlusion on the eye.** An eyeball sits in a socket under the lids and brow, so light reaching it passes the lids' edge and the part near them is shadowed. A shadow map cannot show this, since a lid is thinner than a texel. Ambient occlusion darkens a point by how much geometry is close in front of it. My eye occlusion takes 16 depth samples around the pixel at radii of 2 mm and 5 mm, counts how many lie 0.6 to 12 mm in front of the eyeball, and darkens the eye by up to 0.65. It darkens all light on the eye, with no knowledge of where the light comes from.

For a traced light along the view, such as the flash, the lids in front of the eye along the view are the same lids in front of it along the light. The rays already see their shadow exactly, and the occlusion darkens it a second time. I measured eye error with the occlusion strength at 0.65, 0.35 and 0:

| Rig | 0.65 | 0.35 | 0 |
|---|---|---|---|
| key, close up | 1.54 | 1.55 | 1.58 |
| three lights | 0.36 | 0.32 | 0.40 |
| window | 1.28 | 0.98 | 0.93 |
| torch | 0.81 | 0.46 | 0.19 |
| flash | 0.95 | 0.59 | 0.31 |

For the flash and torch, where light is along the view, error falls as occlusion is removed. For the key it does not. The portrait's key comes from the side, and there the occlusion also stands for the crease behind the lid, which the rays do not replace. Removing it entirely left the portrait's key 0.5 stops too bright.

The fix makes the lift depend on geometry. A traced light's direct diffuse on the eye loses the occlusion by the rays' share times (l·v)², where l points to the light and v to the camera. For a light along the view that factor is near 1 and the band comes off. For a light from the side it is near 0 and the band stays. Ambient light and untraced lights keep it.

| Eye error in stops, rays on | Without the lift | With it |
|---|---|---|
| flash | 1.017 | 0.490 |
| torch | 0.809 | 0.347 |
| window | 1.263 | 0.986 |
| fill | 0.647 | 0.503 |
| flash, close up | 0.947 | 0.313 |
| torch, close up | 0.809 | 0.283 |

Rigs that already agreed moved by at most 0.015 stops, and skin and hair are unchanged. With rays off, the picture is identical to before within 4·10⁻⁶. The window improved least. A window is a large light, which may be why, and I did not find the cause.

![Two rows of Mara's eyes, each showing before, with the eye lift, and the CUDA path tracer](/images/2026-12-10-ray-tracing-open-items/eye-lift.jpg "The eyes under the flash (top) and the torch (bottom). Left: before. Middle: with the lift. Right: the path tracer. The whites were grey before; the path tracer also draws a darker lid rim that the engine does not.")

## A very fine shadow map against rays

The obvious question about the rays is whether a much finer shadow map would do the same job at no ray cost. I built one control, a shadow tile sized to the eyes, which at a radius of 0.05 m and 2048 px gives 0.05 mm per texel. Errors in floored stops, rays off for the first two columns:

| Key, close up | Shadow map as shipped | Eye tile | Rays |
|---|---|---|---|
| Eyes | 0.656 | 0.480 | 0.246 |
| Skin | 0.659 | 0.705 | 0.341 |
| Light leaking into the eyes | 0.0084 | 0.0010 | 0.0009 |

The tile does what a finer map should and stops the leak. But it darkens the eyes by 0.36 stops on average, and the skin inside it gets worse. The rays win on every measure, and the three-light close-up shows the same order. I did not build the larger 4096 tile, because the smaller one had already lost.

## Results and limits

The ray-traced shadows now cost 0.52 ms close up and 0.47 ms without the thickness rays. Cost follows the number of pixels traced: at render scale 0.67 the pass measured 0.448 ms before the thickness cuts, because the rays scale with traced pixels while the structure builds stay at 0.25 to 0.26 ms at every scale. I have no RTX 3060 here. From that split and the cards' published rates, my estimate is about 1.0 ms at native 1440p and 0.8 ms at render scale 0.67, which is an estimate and not a measurement.

In the hallway, her neck shows 4.7% false shadow on the second light. Removing the hair proxy entirely still gave 4.2%, so the proxy is not the cause and the figure stays as a known limit. The headless renders have no history and so never run checkerboard frames, which means I checked the shared thickness in the game itself.
