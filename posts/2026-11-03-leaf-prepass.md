---
title: Splitting the foliage depth prepass into two cheaper passes
date: 2026-11-03
order: 2
summary: The depth prepass was the biggest cost in the woods. Shading only the winning leaf triangles in a second pass saved 3 to 10 percent of the frame.
topics: performance, outdoors
cover: /images/2026-11-03-leaf-prepass/long_stretch-after.jpg
---

In the woods, the largest single cost was the depth prepass, the pass that runs before the main lighting. At the path start, at 1600 by 900, it took 2.7 ms of a frame of about 6 ms. A forest is mostly leaves, and a leaf is a worst case for this pass. I changed the pass so that the expensive part runs once per visible pixel, instead of once for every leaf that covers the pixel.

> **In short**
>
> - **Goal:** make the foliage prepass cheaper without changing the picture.
> - **Approach:** split it into a visibility pass that writes only depth and a triangle id, and an attribute pass that shades only the triangles that won a pixel.
> - **What worked:** an equal-depth test in the second pass, so that hidden fragments never run their shader.
> - **What did not:** a cheaper vertex shader broke the depth match, and switching off one write mask silently removed another output.
> - **Result:** the woods frame is 3 to 7 % faster by day and 5 to 10 % faster at night, with no visible change.

![Long stretch of the woods path after the split](/images/2026-11-03-leaf-prepass/long_stretch-after.jpg "The long stretch of the woods path after the split. No pixel differs by more than 12 levels from the render before.")

## Why foliage makes a prepass expensive

> **Background: depth prepasses and overdraw.** A pixel on screen is often covered by several surfaces, one behind another. If a renderer shades them in arbitrary order, it may run the full pixel shader for a surface and then overwrite the result with a nearer one. That wasted work is called overdraw. A depth prepass avoids most of it. The scene is first drawn with a trivial shader that writes only depth, so that the depth buffer holds the nearest surface at every pixel. It is then drawn again with the expensive shader, and the depth test rejects every fragment that is not at the stored depth. Each pixel is shaded once.

The prepass has a cost of its own. Every triangle is transformed again, and every covered pixel still runs a depth-writing shader. It pays off when the main shader is expensive enough that skipping its overdraw saves more than the prepass costs.

Foliage is the worst case. A bush is hundreds of small leaves stacked in depth, and a view down the path looks through dozens of them at every pixel. A leaf is not a rectangle, so its shader must also read the leaf's alpha and discard the pixels where the leaf is absent. That test cannot be skipped, and it turns off the hardware's early depth rejection, which would otherwise discard hidden pixels before the shader runs.

I had already cut every leaf to its outline with 8 triangles, so the empty texels of a card were mostly gone. What was left was real depth overdraw. At the path start the prepass drew 10.3 million triangles and ran its pixel shader 19.7 million times, 13.7 times the pixel count of the screen. Each run read the material and wrote four outputs: the normal, roughness and metalness, motion vectors, and a visibility id. Of the 13.7 layers drawn on average, only the nearest matters.

My renderer already had a step that finds, after the prepass, which triangles own at least one pixel, and the later passes draw only those. The prepass in front of it was the remaining cost, because it did the full attribute work for pixels that were overwritten a moment later.

## How the split works

For plants, the prepass now has two parts.

1. **Visibility pass.** It writes depth and the visibility id only. It still runs the cut-out tests, the leaf's alpha and the distance fade, because those decide whether a pixel exists. It skips the material reads and the roughness and motion outputs.
2. **Attribute pass.** It runs after the step that finds the winning triangles. It draws only those triangles and fills in normal, roughness, metalness and motion. Its depth test is "equal", with no discard and no depth write.

The result is one fully shaded pixel per visible leaf pixel, where it was one per covered pixel. Everything that is not a plant keeps the old prepass.

> **Background: the equal-depth test.** A depth test normally passes a fragment that is nearer than or equal to the stored depth. If a second pass draws the same geometry after the first has stored the nearest depth, changing the test to "equal" lets through only the fragment that is exactly the nearest. All hidden fragments fail before their pixel shader runs, and no depth needs to be written.
>
> The test is safe only when both passes compute exactly the same depth for the same triangle. Depth is a floating-point result of the vertex shader's position maths and the rasteriser. If the two passes use shaders compiled differently, the compiler may reorder floating-point operations, and the results can differ in the last bits. A triangle then fails the test against itself and disappears. This is why code that relies on it marks position calculations `precise`, or shares one compiled function between the passes.

## Two things that went wrong first

**A cheaper vertex shader broke the depth match.** One variant of my vertex shader computes both this frame's and last frame's position, the second for motion vectors. I made it skip last frame's position, which should be a pure saving. The compiled maths for this frame's position changed enough that the leaves' depth no longer matched the visibility pass, and the equal test discarded most leaves. I reverted it. The variant is identical to the normal one again. It could be revisited only if every pass that tests for equality uses the same compiled position maths, through `precise` or one shared function.

**Switching off a write mask removed a second output.** In the visibility pass I turned off writing to render target 0, because the pass no longer produces a normal. With that mask off, the visibility id, which lives in another target, was no longer written either, and the leaf compaction test lost 68 % of its compacted leaves. I found it by toggling the pixel shader, the vertex shader and the masks one at a time until the loss followed the mask. The pass now writes a zero normal to target 0, and the attribute pass overwrites it for the winners. In this pipeline, a write mask on target 0 changes what lands in the other targets.

## Results

I ran the benchmark on an RTX 4070 with the editor closed, as two before and after pairs that agreed within 0.02 ms. Times are GPU frame time.

| Scene | Poses | Frame, before to after | Prepass | Attribute pass and compaction |
|---|---|---|---|---|
| Day woods (1600 by 900) | 12 | −0.22 to −0.45 ms (−3 to −7 %) | −0.27 to −0.51 ms | +0.08 to +0.14 ms |
| Night woods | 11 | −0.24 to −0.56 ms (−5 to −10 %) | | |
| House, kitchen | 15 | within noise | | |

At the path start in the day woods, the frame went from 6.11 to 5.76 ms and the prepass from 2.70 to 2.28 ms. The attribute pass adds back part of the saving, since it still shades the winning pixels, so the gain is smaller than the work removed from the prepass.

The images did not change. No pixel in any scene differed by more than 12 levels out of 255, and the mean difference was 0.00 to 0.03. The few single-pixel peaks are depth ties.

![Path start after the split](/images/2026-11-03-leaf-prepass/path_start-after.jpg "The path start after the split. It is visually identical to the render before.")

The leaf compaction test gives the same numbers as before: the compacted result differs from whole draws by 0.00002 at 4 m and at 6 m. A walk through the woods at 1440p gave a mean frame of 9.79 ms, against 10.48 ms before, a worst frame of 12.13 ms and no spikes.

The prepass still takes 2.3 ms at the path start. The vertex work for 10 million triangles and the depth overdraw remain, and those need fewer leaf triangles, not a smarter pass.
