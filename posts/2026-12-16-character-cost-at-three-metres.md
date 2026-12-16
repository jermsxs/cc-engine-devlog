---
title: Halving a character's GPU cost across a room without changing the picture
date: 2026-12-16
order: 3
summary: Where the GPU time of Mara goes at 3 m, how I cut it from 0.83 to 0.47 ms, and how I took the driver's shader swap out of the measurement and showed the picture unchanged.
tags: performance, shadows, renderer
cover: /images/2026-12-16-character-cost-at-three-metres/cost-before-after.svg
---

Mara's face was finished the same day (see the [character tool](/posts/2026-12-02-character-tool/) for how she is built). I then looked at what she costs when she is not the subject of the shot. Across a room, at about 3 m, she added 0.97 ms of GPU time at 1440p on my RTX 4070. The budget I had set for her at that distance is 0.6 ms. Her look was not to change, so the saving had to come from how she is drawn, not from what is drawn.

The work was on the branch `render/character-cost-3m`. It was merged into master on 2026-12-16 and is not pushed.

## Measuring what she adds

A character's cost is not one number. She appears in several passes, and each pass has its own timer. I made the frame log name every GPU pass, and added `Measure-CharacterCost.ps1`, which renders the same view with and without her and prints what she adds to each pass. The differences below are always against the same scene without her.

At 3 m, before the change, the cost sat in three places.

- **Shadows.** The engine redrew seven shadow faces every frame because she breathes.
- **The skin pass and the brows and lashes.** The unnamed share was the pass that spreads light under the skin, 0.076 ms, and her brows and lashes, 0.04 ms.
- **Her pose.** Every vertex of her body, in every pass, read her joint matrices and hair points from system memory over the bus.

A fourth item was not hers at all, and I come to it after the three changes.

## Shadow faces

> **Background: shadow maps for a point light.** A lamp lights in every direction, so its shadow map is a cube of six faces. Each face is a depth image rendered from the lamp's position, and a pixel is in shadow when something in the face is nearer to the lamp than the pixel. Drawing a face costs the geometry of everything inside it. A renderer therefore caches each face and redraws it only when something inside it moves. A static room pays nothing per frame. A single animated character invalidates every face she stands in.

Mara breathes, so none of her faces can stay cached. Two of the seven faces redrawn per frame were her own close-up faces, one for each of the two nearest lamps. A close-up face is a shadow map made for her alone, so its detail goes to her. The other five were the lamps' ordinary cube faces, and they drew the same body again.

![Shadow faces before and after](/images/2026-12-16-character-cost-at-three-metres/shadow-faces.svg "Before, seven faces redrawn per frame. After, two close-up faces redrawn and the lamps' cube faces cached without her.")

The change has two parts.

1. When a close-up face holds her whole body, it now reaches out to the lamp's range. It then gives her shadow on the floor, on the walls and in the fog as well, which until then the cube faces provided.
2. The cube faces leave her out, so they have no moving content and stay cached.

A flag on the lamp records that its close-up face covers her, and the cube pass reads it. The flag applies only when the close-up face holds her whole body. When that is not the case, for example when she is farther away, the cube faces take her back. I checked that this handover does not pop (see the walk test below).

Seven faces fell to two. In the numbers below, shadows at 3 m cost 0.085 ms.

## The skin pass over her pixels only

> **Background: subsurface scattering in screen space.** Skin is translucent. Light enters, scatters a few millimetres and leaves at another point, which is why shadow edges on skin are soft and slightly red. A common real-time approximation blurs the diffuse lighting in screen space with a kernel whose width follows the skin's depth. It runs after the main lighting pass and reads every pixel it is allowed to touch.

My skin pass ran over the whole screen, however small she was in view. It now runs only over a rectangle around her. At 3 m she fills a small part of a 2560 by 1392 image, so the pass shrinks with her. It costs 0.025 ms at 3 m. Her cost in this pass now follows how many pixels she covers, so it falls as she gets farther away. A new test covers the rectangle.

## Her pose in video memory

> **Background: where skinning data lives.** Skeletal skinning moves each vertex by a weighted sum of joint matrices. The matrices are uploaded each frame to a buffer, and every pass that draws the character (depth prepass, shadows, lit pass) reads it. A buffer in the upload heap sits in system memory. The GPU reads it across the PCIe bus, which is slower than reading video memory and is paid by every vertex in every pass.

Her joint matrices and hair points lived in such a buffer. I now copy them to video memory once a frame, before anything draws, with a single `CopyBufferRegion`. The passes then read from fast memory. One copy replaces the bus reads of every pass that draws her.

## Taking the driver out of the measurement

My first measurements said she cost 0.97 ms at 3 m. A scene without her and the same scene with her did not agree on the cost of the walls and floor. The same wall and floor cost 0.53 ms in one run and 0.71 ms in the other, and the difference was charged to her.

The cause was the driver, not the scene. As I described in [the previous driver investigation](/posts/2026-12-10-bug-hunt-and-driver-stall/), about 1.5 s into a run the NVIDIA driver replaces the scene's shaders with faster versions it has optimized in the background. It did so for the test scene without her and never for the one with her. A comparison between the two therefore charged her with the driver's improvement of the other run. I did not find out why the driver holds back when she is there.

I take the effect out by turning the driver's background work off for the measurement (`CC_DRIVER_BACKGROUND=off`). With it off, both runs use the shaders as first compiled and the wall and floor cost the same. `Measure-CharacterCost.ps1` therefore compares both runs on the same shaders. Its option `-DriverShaders` measures as the shipped game runs, with the driver's default, which is the number a player would see.

## Numbers

Quiet frames, 1440p, RTX 4070, before and after.

| View | Same shaders in both runs | Driver left alone, as shipped |
|---|---|---|
| Close up | 2.49 to 1.65 ms | 2.16 to 1.44 ms |
| 3 m | 0.83 to 0.47 ms | 0.96 to 0.69 ms |
| 6 m | 0.61 to 0.31 ms | 0.74 to 0.47 ms |

![Cost before and after at three distances](/images/2026-12-16-character-cost-at-three-metres/cost-before-after.svg "What she adds to the frame in the same-shaders runs: 2.49 to 1.65 ms close up, 0.83 to 0.47 ms at 3 m, 0.61 to 0.31 ms at 6 m.")

> **Background: why quiet frames.** A GPU timer reads the time between two points in a command list. Frames in which something else loads, streams or compiles read higher, so I average only frames where nothing of that kind happened. I also repeat each run, because two runs of one build differ by a small amount, and I only trust a difference that is larger than that.

The figures in the left column are the cost of her alone, because the driver's effect is removed. The right column is what a player sees, because it includes the driver's behaviour. Both fell by a similar amount, 0.36 ms at 3 m in the first column and 0.27 ms in the second.

At 3 m she now costs 0.25 ms in the lit pass, 0.085 in shadows, 0.085 in the depth prepass, 0.03 in the brows and lashes and 0.025 in the skin pass. Her own work is under the 0.6 ms budget. The frame that the shipped game draws still grows by 0.69 ms, 0.09 over the budget, and about 0.2 ms of that is the driver's faster shaders that never arrive when she is in the scene.

## Showing the picture unchanged

A cost change is only worth keeping if the image is the same, so I compared old and new builds on the same frame.

- **Still pictures.** Close up, no pixel differs by more than 1 of 255. At 3 m the largest difference is 4, and at 6 m it is 5. Two unchanged runs differ by 0 to 1, which sets the noise floor.
- **A harder room.** I used a room with sharp lamps throwing her shadow on a wall, because soft light hides shadow errors. The largest difference was 10 of 255, along the shadow's edges.
- **Walking up to her.** I recorded the walk frame by frame in both builds, from 8 m in the hallway and from 7 m in the harder room. The largest difference was 17 of 255 on about a dozen pixels of a frame. The change from one frame to the next is the same in both builds, also at the points where a close-up face starts and where the cubes take her back, so nothing pops.

The other checks:

- `ctest`: 140 of 140 pass. New tests cover the far reach of the close-up face, the light's flag and the skin pass's rectangle.
- `Check-TemporalArtifacts.ps1`: all three cases pass, and there is no lag.
- `Check-FrameSpikes.ps1`: the woods' worst frame is 12.67 ms, the night woods' 12.01 ms, and the hallway past Mara 10.57 ms against a limit of 15. There are no spikes.

## What I left alone

The remaining gap would cost something visible, so I stopped. Measured at 3 m before this change, dropping all her hair strands saved 0.15 ms and dropping both close-up shadow faces saved 0.13 ms. Skinning her once per frame and reusing the result in every pass would save at most 0.07 ms, less what the extra pass costs.

## Open issues

- I do not know why the driver keeps its faster shaders from a scene that has a character in it. In this room it is worth about 0.2 ms.
- With ray-traced shadows on (see the [ray tracing post](/posts/2026-12-10-ray-tracing-open-items/)), the cube faces still draw her.
