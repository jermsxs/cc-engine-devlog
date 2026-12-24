---
title: Cutting a character's GPU cost across a room in half
date: 2026-12-16
order: 3
summary: Where Mara's GPU time goes at 3 m, how I cut it from 0.83 to 0.47 ms, and how I removed the driver's shader swap from the measurement.
topics: performance, faces
cover: /images/2026-12-16-character-cost-at-three-metres/cost-before-after.svg
---

A character is not always the subject of the shot. In the hallway the player will often see Mara across a room, at about 3 m, and there she should be cheap. At that distance she added about 0.9 ms of GPU time at 1440p on my RTX 4070, against a budget of 0.6 ms. Her look was not to change, so the saving had to come from how she is drawn and not from what is drawn.

Along the way I found that my comparison itself was unfair, because the graphics driver treated the two scenes I was comparing differently. Removing that effect is the second half of the work.

> **In short**
>
> - **Goal:** bring the cost of the character at 3 m under 0.6 ms without changing the picture.
> - **Approach:** measure what she adds to every GPU pass, then change the three passes where the cost sat: shadows, skin lighting and pose data.
> - **What worked:** drawing two shadow faces instead of seven, running the skin pass only over her pixels, and reading her pose from video memory.
> - **What did not:** the first comparison, which charged her with the driver's own speed-up of a different run.
> - **Result:** at 3 m she adds 0.47 ms on equal shaders (was 0.83) and 0.69 ms as the game ships (was 0.96). The picture differs by at most 4 of 255 at that distance.

![What the character adds to the frame at three distances](/images/2026-12-16-character-cost-at-three-metres/cost-before-after.svg "What she adds to the frame in the same-shaders runs: 2.49 to 1.65 ms close up, 0.83 to 0.47 ms at 3 m, 0.61 to 0.31 ms at 6 m.")

## Measuring what she adds

A character's cost is not one number. She appears in several passes, and each pass has its own GPU timer. I made the frame log name every pass and wrote a script that renders the same view with and without her and prints what she adds to each pass. Every difference below is against the same scene without her.

At 3 m the cost sat in three places:

- **Shadows.** Seven shadow faces were redrawn every frame because she breathes.
- **The skin pass and the brows and lashes.** The skin pass, which spreads light under the skin, cost 0.076 ms, and the brows and lashes 0.04 ms.
- **Her pose.** Every vertex of her body, in every pass, read her joint matrices and hair points from system memory across the bus.

## Shadow faces

> **Background: shadow maps for a point light.** A lamp lights in every direction, so its shadow map is a cube of six faces. Each face is a depth image rendered from the lamp's position, and a pixel is in shadow when something in the face is nearer to the lamp than the pixel. Drawing a face costs the geometry inside it, so a renderer caches each face and redraws it only when something inside moves. A static room pays nothing per frame. One animated character invalidates every face she stands in.

Mara breathes, so none of her faces can stay cached. Two of the seven faces redrawn per frame were close-up faces, one for each of the two nearest lamps. A close-up face is a shadow map made for her alone, so its resolution goes to her. The other five were the lamps' ordinary cube faces, which drew the same body again.

![Shadow faces before and after](/images/2026-12-16-character-cost-at-three-metres/shadow-faces.svg "Before, seven faces redrawn per frame. After, two close-up faces redrawn and the lamps' cube faces cached without her.")

The change has two parts. When a close-up face holds her whole body, it now reaches out to the lamp's range, so it also gives her shadow on the floor, the walls and in the fog, which the cube faces had provided. And the cube faces leave her out, so they have no moving content and stay cached. A flag on the lamp records that its close-up face covers her, and the cube pass reads it. When the close-up face does not hold her whole body, for example when she is farther away, the cube faces take her back. Seven faces fell to two, and shadows at 3 m now cost 0.085 ms.

## The skin pass over her pixels only

Skin is translucent. Light enters, scatters a few millimetres and leaves at another point, which is why shadow edges on skin are soft and slightly red. A common real-time approximation blurs the diffuse lighting in screen space, with a kernel whose width follows the skin's depth.

My version of this pass ran over the whole screen however small she was in view. It now runs only over a rectangle around her. At 3 m she fills a small part of a 2560 by 1392 image, so the pass shrinks with her and costs 0.025 ms. Its cost now falls as she gets farther away, and a test covers the rectangle.

## Her pose in video memory

Skeletal skinning moves each vertex by a weighted sum of joint matrices. The matrices are uploaded every frame to a buffer, and every pass that draws the character reads it: depth prepass, shadows and lit pass. A buffer in the upload heap sits in system memory, so the GPU reads it across the PCIe bus. That is slower than video memory, and every vertex in every pass pays for it.

Her joint matrices and hair points lived in such a buffer. I now copy them to video memory once per frame, before anything draws, with a single copy command. One copy replaces the bus reads of every pass that draws her.

## Taking the driver out of the measurement

My first measurements said she cost 0.97 ms at 3 m, but the scene without her and the scene with her did not agree on the cost of the walls and floor. The same wall and floor cost 0.53 ms in one run and 0.71 ms in the other, and the difference was charged to her.

The cause was the driver. About 1.5 s into a run the NVIDIA driver replaces the scene's shaders with faster versions it has optimised in the background (see [the driver investigation](/posts/2026-12-10-bug-hunt-and-driver-stall/)). It did so for the scene without her and never for the scene with her, so the comparison charged her with the driver's improvement of the other run. I did not find out why the driver holds back when she is present.

For measurement I now turn the driver's background work off with an environment variable. Both runs then use the shaders as first compiled, and the wall and floor cost the same. A second mode leaves the driver alone, which measures the game as it ships and gives the number a player would see.

## Results

Quiet frames, 1440p, RTX 4070, before and after:

| View | Same shaders in both runs | Driver left alone, as shipped |
|---|---|---|
| Close up | 2.49 to 1.65 ms | 2.16 to 1.44 ms |
| 3 m | 0.83 to 0.47 ms | 0.96 to 0.69 ms |
| 6 m | 0.61 to 0.31 ms | 0.74 to 0.47 ms |

A GPU timer reads the time between two points in a command list, so frames in which something else loads, streams or compiles read high. I average only quiet frames and repeat each run, and I trust a difference only when it is larger than the spread between repeats.

The left column is the cost of her alone, because the driver's effect is removed. The right column is what a player sees. At 3 m she now costs 0.25 ms in the lit pass, 0.085 in shadows, 0.085 in the depth prepass, 0.03 in the brows and lashes and 0.025 in the skin pass, which is under the 0.6 ms budget. The frame the shipped game draws still grows by 0.69 ms, 0.09 over the budget. About 0.2 ms of that is the driver's faster shaders that never arrive when she is in the scene.

### The picture is unchanged

I compared old and new builds on the same frame.

- **Still pictures.** Close up, no pixel differs by more than 1 of 255. At 3 m the largest difference is 4, and at 6 m it is 5. Two runs of the same build differ by 0 to 1, which is the noise floor.
- **A harder room.** Sharp lamps throwing her shadow on a wall show shadow errors that soft light hides. The largest difference was 10 of 255, along the shadow's edges.
- **Walking up to her.** I recorded the walk frame by frame in both builds, from 8 m in the hallway and from 7 m in the harder room. The largest difference was 17 of 255 on about a dozen pixels. The frame-to-frame change is the same in both builds, including where a close-up face starts and where the cubes take her back, so nothing pops.

The temporal artefact check passes in all three cases with no lag, and the worst frames in a walk stay under the limit: 12.67 ms in the woods, 12.01 ms in the night woods and 10.57 ms in the hallway past Mara, against a limit of 15 ms.

### What I left alone

The remaining gap would cost something visible. At 3 m, dropping all her hair strands saved 0.15 ms and dropping both close-up shadow faces saved 0.13 ms. Skinning her once per frame and reusing the result in every pass would save at most 0.07 ms, less the cost of the extra pass.

Two limits remain. I do not know why the driver keeps its faster shaders from a scene that has a character in it; in this room it is worth about 0.2 ms. And with ray-traced shadows on (see [the ray tracing post](/posts/2026-12-10-ray-tracing-open-items/)), the cube faces still draw her.
