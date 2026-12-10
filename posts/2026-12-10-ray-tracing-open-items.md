---
title: Ray tracing open items, the real cost of thickness rays and a double-darkened eye
date: 2026-12-10
order: 4
summary: A stale shader copy hid the thickness rays' real cost. I cut it from 0.115 to 0.05 ms, removed a double shadow from the eyes under a traced light, and measured an eye-sized shadow tile against the rays.
tags: renderer, performance, shadows
cover: /images/2026-12-10-ray-tracing-open-items/cover.jpg
---

Track RT adds ray-traced shadows for Mara, my character, on top of the engine's shadow maps. By the end of the previous day it had a [ray-traced character shadow](/posts/2026-12-09-ray-traced-shadows/), a [temporal denoiser with checkerboard rays](/posts/2026-12-10-shadow-denoiser/), and [thickness rays and an exact visibility compare](/posts/2026-12-10-thin-skin-and-exact-visibility/). The track had a budget of 0.5 ms close up on my RTX 4070 at 1440p. This post is about the items that those steps left open. Some I built, some I measured and decided not to build, and the first one corrects a statement I had written.

For each item I built something only where a measurement said it would pay. The rest are recorded with the reason. All of the work is on the branch `render/track-rt`, which is not merged and not pushed.

## A correction first: the thickness rays were not free

My notes for the thickness rays said that they cost nothing measurable. That was wrong. The cause was a mistake in how I measured, and it is worth describing because it can affect any shader timing in the engine.

The game reads its shaders from a copy in the build folder, `build/Release/Engine/Renderer/Shaders`. My timing runs had edited only the source tree. The shader that ran was not the one I had changed. Every run, stubbed or not, logged the same hash for the ray shader, `RaytracedShadowCS`, which is what showed the mismatch.

> **Background: measuring a pass by removing part of it.** A GPU pass's cost is read from timestamp queries around it. To find what part of a pass costs, I replace that part with a stub that returns a constant, so the compiler removes the work, and compare the pass's time with and without it. The method only works if the stub is in the shader that actually runs, so I check the shader hash in the log, and I repeat each run twice because two runs of one build differ by a little.

With the stub placed in the build folder's copy, the numbers were these (two runs each, close up, in the game):

| | Track RT in all | rays pass |
|---|---|---|
| thickness rays stubbed | 0.470 ms | 0.139 |
| RT4b as committed (3 cm, both checkerboard pixels) | 0.583 ms | 0.254 |

The thickness rays therefore cost about 0.115 ms (0.583 ms against 0.470 ms), and they put Track RT 0.08 ms over its budget. The dolly flicker check from the day before had the same fault, so I repeated it.

## Making the thickness rays cheaper

### How thickness rays work, briefly

Skin transmits a little light: a thin ear or the edge of a nose glows when a strong light is behind it. The thickness rays find how much skin the light passes through. From a surface point on the side facing away from the light, a ray goes into the skin and a second ray finds where it leaves. The distance between them is the thickness, and a small thickness lets light through. The [thin skin post](/posts/2026-12-10-thin-skin-and-exact-visibility/) has the full explanation. Here I only need that it is two more rays per pixel for the light that matters.

I stubbed one part at a time to see where the cost sits. The onward ray, which checks that the way in can see the light through her hair, costs 0.08 ms. The exit ray costs 0.03 ms. Tracing the checkerboard's untraced half as well doubled both.

> **Background: checkerboard rays.** A checkerboard traces rays for half the pixels each frame, in a chessboard pattern that swaps on the next frame, and the temporal denoiser fills in the other half from the previous frame. It halves the ray cost at the price of a little noise when the camera moves. The [denoiser post](/posts/2026-12-10-shadow-denoiser/) explains how the denoiser decides which history to keep.

### What I tried

| Tried | Track RT | Kept |
|---|---|---|
| reach 15 mm instead of 3 cm | 0.555 | yes |
| reach 10 mm | 0.549 | no |
| the pair takes this pixel's answer where it is the same skin | 0.585 | no |
| the untraced half keeps last frame's thickness | 0.515 | no |
| **one thickness per fixed pair of pixels** | **0.520** | **yes** |
| 4 strand-proxy classes instead of 8 | 0.468 | no |
| 6 strand-proxy classes | 0.515 | no |

Each decision has a reason.

- **Reach.** Light through the skin falls off quickly with the thickness it crosses, so a ray that looks 3 cm deep is mostly measuring skin that passes under 0.1 % of the light. Cutting the reach to 15 mm lost nothing visible. The floored skin error changed by at most 0.004 stops (key 0.391 to 0.387, body 0.371 to 0.374). A reach of 10 mm saved only 0.006 ms more and cuts into light that does pass, so I kept 15 mm.
- **The pair that takes this pixel's answer.** This saved nothing, because the lanes at edges still trace.
- **Last frame's thickness for the untraced half.** It was the cheapest of the thickness changes, at 0.515 ms. It also left 6 % more pixels flickering on her shadow side with a moving camera. I counted sign reversals of a pixel's brightness over a dolly move, repeated three times, and the middle third of the move went from 2.13 % to 2.31 %. I rejected it.
- **One thickness per fixed pair of pixels.** Each GPU thread always holds the same two checkerboard pixels, and the left pixel's answer is written to both. Neighbouring pixels of skin have almost the same thickness, so one answer serves both. The cost is 0.520 ms. The flicker is unchanged (2.12 % and 2.13 % against 2.14 %), and the in-game frame differs from a full-rate frame by less than two runs of one build differ from each other.
- **Fewer strand-proxy classes.** I tried this to pay for the rest. With 4 classes the key rig's skin error went from 0.58 to 1.07 stops, and its visibility error from 0.064 to 0.203. With 6 classes the error was the same. The error was too large for the saving, so I kept 8.

The thickness rays now cost about 0.05 ms. Track RT is 0.52 ms close up with them and 0.47 ms without. That is 0.02 ms over the budget. Whether light through thin skin is worth that is my decision, and I have not yet made it.

![A bar chart of Track RT's cost: 0.470 without thickness rays, 0.583 as committed, 0.555 with a 15 mm reach, 0.520 with one answer per pixel pair](/images/2026-12-10-ray-tracing-open-items/thickness-cost.svg "Track RT's cost close up in the game, with the 0.5 ms budget marked. The last bar is the shipped version.")

After a late review of the code diff, I made one more change. At a lid's edge, an eye pixel on the left of a pair gave its answer of "no thin skin" to the skin pixel beside it. This is the documented trade-off of sharing, but removing it cost nothing, so the pair now takes its answer from its skin pixel, and an eye's thickness is never read. The cost is still one trace per lane, 0.520 ms. The final shader in the game measured 0.520 ms: 0.261 for the structures, 0.190 for the rays and 0.068 for the denoiser.

## The eyes under a light along the view

### The symptom

After the exact visibility compare, the flash rig's eyes still had a darkest quarter of +1.10 stops away from the path tracer. The 16° rig that measured it has few eye pixels, so I added a rig, `flash_eyes`, that frames the flash close up at 6°. There the eyes' darkest quarter is +0.26, inside my target of ±0.5. The +1.10 had come from a handful of pixels.

The same measurement showed the real fault. Over the whole eye, the engine was 0.9 stops too dark, and the error was the same with rays on and off (0.947 against 0.950). Rays did not change it, so it did not come from shadows.

### Why occlusion darkens the eye twice

> **Background: screen-space occlusion on the eye.** An eyeball sits in a socket under the lids and brow. Light that reaches the white of the eye and the iris passes the lids' edge, so the part near the lids is shadowed. A shadow map cannot show this: the lids are millimetres thick and the shadow map's texel is bigger than the lid. A common technique is ambient occlusion: darken a point by how much geometry is close to it in front of it.
>
> My `EyeOcclusion` function does that along the view. It takes 16 depth samples around the pixel, at radii of 2 mm and 5 mm, and counts how many lie 0.6 mm to 12 mm in front of the eyeball's surface. The result darkens the eye's colour by up to `EYE_OCCLUSION_STRENGTH`, 0.65:
>
> `1 - 0.65 * saturate(covered / 16 * 3)`
>
> It darkens all light on the eye, with no knowledge of where the light comes from.

A traced light along the view, such as the flash, has rays that start at the eye and go to the light. The lids that stand in front of the eyeball along the view are, for a light along the view, the same lids in front of it along the light. The rays already see their shadow exactly. The occlusion band then darkens the same light a second time. The eye ends up too dark by the rays' share of the light.

I measured the eyes' mean absolute error in stops with the rays on, with the occlusion strength set to 0.65, 0.35 and 0:

| Rig | 0.65 | 0.35 | 0 |
|---|---|---|---|
| key, close up | 1.54 | 1.55 | 1.58 |
| three lights | 0.36 | 0.32 | 0.40 |
| window | 1.28 | 0.98 | 0.93 |
| torch | 0.81 | 0.46 | 0.19 |
| flash | 0.95 | 0.59 | 0.31 |

For the flash and the torch rigs, where the light is along the view, the error falls as the occlusion is reduced. For the key and the three-light rig it does not. In the portrait, the key comes from the side, with l·v of 0.31, where l is the direction to the light and v the direction to the camera. For a light from the side the occlusion band also stands for the crease that the light loses behind the lid, and the rays do not replace that. Removing the band entirely made the portrait's key 0.5 stops too bright.

### The fix

The lift now depends on the geometry. A traced light's direct diffuse on the eye loses the occlusion by the rays' share times (l·v)². For a light along the view, (l·v)² is near 1 and the band comes off. For a light from the side it is near 0 and the band stays. Ambient light and lights that are not traced keep it. I describe the rule in `Character.hlsli`, with the measurement beside it.

The table gives the eyes' mean absolute error in stops, with the rays on, without and with the lift:

| Rig | Without | With |
|---|---|---|
| flash | 1.017 | 0.490 |
| torch | 0.809 | 0.347 |
| window | 1.263 | 0.986 |
| fill | 0.647 | 0.503 |
| window, whole figure | 1.175 | 0.841 |
| flash, close up | 0.947 | 0.313 |
| torch, close up | 0.809 | 0.283 |
| window, close up | 1.281 | 0.918 |
| key, three, portrait, key and three close up | 2.205 / 0.515 / 0.537 / 1.542 / 0.363 | 2.217 / 0.520 / 0.552 / 1.543 / 0.359 |

The rigs that already agreed are within 0.015 stops. Skin and hair are unchanged. With the rays off the engine's picture is identical to before, within 4·10⁻⁶.

![Two rows of Mara's eyes, each showing before, with the eye lift, and the CUDA path tracer](/images/2026-12-10-ray-tracing-open-items/eye-lift.jpg "The eyes under the flash (top) and the torch (bottom), rays on. Left: before. Middle: with the eye lift. Right: my CUDA path tracer. Before, the whites are grey. With the lift and in the path tracer they are white. The path tracer draws a darker lid rim that the engine does not.")

The window rig improved least, from 1.263 to 0.986. I did not find the cause. A window is a large light, which may be why; I recorded it as a limit.

## The finest raster against the rays

My Track RT plan had two raster controls, designed to show whether shadow maps alone could do what the rays do: a 4096 by 4096 tile, and a tile sized to the eyes. If a very fine shadow map were as good as the rays, the rays would not be worth their cost. I built only the eye tile.

`CC_FOCUS_TILE="radius,x,y,z[,size]"` points the close-up shadow tile at a sphere. At a radius of 0.05 m and 2048 px over her eyes, one texel is 0.05 mm. The table gives the rig's error in floored stops, with the rays off:

| key close up | raster as shipped | eye tile | rays |
|---|---|---|---|
| eyes | 0.656 | 0.480 | 0.246 |
| skin | 0.659 | 0.705 | 0.341 |
| light leaking into the eyes | 0.0084 | 0.0010 | 0.0009 |

The tile does what a finer shadow map should. It stops the light leaking into the eyes, with the leak down from 0.0084 to 0.0010. But it darkens the eyes, by 0.36 stops on average, and the skin in the tile gets worse (0.659 to 0.705). I did not investigate why. The rays beat it on every measure. The three-light close-up shows the same ordering (eyes 0.717, 0.668 and 0.551), and the window, torch and flash close-ups do not change. I did not build the 4096 tile, because the smaller tile already lost.

## Items I recorded and did not build

- **The hallway's neck.** In the hallway scene, her neck shows 4.7 % false shadow on the second light. I suspected the strand proxy that stands in for hair in the rays. I changed one setting at a time in the visibility compare: 16 classes gave 5.4 %, ribbons 12 times wider gave 4.4 %, a presence of 0.2 gave 4.3 %, a cross width of 0.4 gave 4.4 %, and no proxy at all gave 4.2 % (and 5.3 % leak on the first light). The proxy is not the cause, so the defaults stay and the 4.7 % is recorded as a known limit.
- **Cost by render scale.** `Measure-RaytraceInGame.ps1` with the game's arguments gave, before the thickness cuts: scale 1.0 at 0.585 ms, 0.77 at 0.484, 0.67 at 0.448 and 0.5 at 0.400. The structure builds stay at 0.25 to 0.26 ms at every scale. The rays go about 0.09 + 0.16 × scale², since they follow the pixels traced, and the denoiser follows the pixels.
- **A GeForce RTX 3060.** I have no such card here. From the split above and the published ray and compute rates of the two cards, my estimate is about 1.0 ms at native 1440p and 0.8 ms at render scale 0.67. It is an estimate, not a measurement.
- **Async compute for the structures.** Parked. The structure builds cost 0.26 ms, and overlapping them with other work could win about 0.1 ms. That needs a compute queue, fences and resource-state handling that my renderer does not have, and the gain cannot be measured without building most of it.
- **The learned hair correction's weak case.** In the [learned hair correction post](/posts/2026-12-10-learned-hair-correction/), a light left out of training did worse in five of eleven tests. I checked why, and the answer is in that post: only the flash falls outside the range of the others, and the fix is more training lights.

## Tests and what is left

After the final build these pass: `ShaderCompileTests` (run from the repository root, since it reads the docs), `RaytracingTests`, `LightSelectionTests`, `RendererDescriptorLayoutTests`, `GraphicsSettingsTests`, `OptionsMenuTests`, `EntitySceneTests`, `ShaderReloadTests`, `ReferenceCompareTests`, `GpuTests`, `EditorToolHostTests`, `EditorSessionTests` and `CharacterTests`, plus 16 Python tests.

One limit of the checks: the headless renders have no history, so they never run checkerboard frames. I checked the pair-shared thickness in the game instead, in the frames and in the dolly test.

What is left:

- My decision on the thickness rays: 0.05 ms for light through thin skin, with Track RT at 0.52 ms against the 0.5 ms budget.
- The cost on a real GeForce RTX 3060.
- More training lights for the hair correction.
- The plan's next steps: the right-side reference photograph into the face solve, then another run of CU4.
