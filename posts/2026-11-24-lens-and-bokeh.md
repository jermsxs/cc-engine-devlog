---
title: Depth of field from a physical lens model
date: 2026-11-24
order: 1
summary: The scene camera gets a focal length, sensor, f-stop and focus distance, and a half-resolution bokeh pass draws the blur that such a lens would make.
topics: image
cover: /images/2026-11-24-lens-and-bokeh/inspect-after.jpg
---

My engine already had a depth-of-field effect, used only when the player inspects an item. It was a blur curve I had made up: whatever lay beyond the item became fully blurred at 1.75 times the item's distance, drawn by a 24-tap disc at full resolution inside the post-processing pass. It cost 0.75 ms, it doubled the outlines of objects behind the item, and it left a dark fringe along the item's edge. No other part of the engine could use it.

A real camera's blur follows directly from its lens, so I replaced the curve with a lens model and a blur derived from it. This post explains the optics first, then how the blur is drawn.

> **In short**
>
> - **Goal:** depth of field that comes from real lens settings and can serve inspect views, photo mode and cinematic moments.
> - **Approach:** give the scene camera a focal length, sensor, f-stop and focus distance, compute each pixel's blur size from the thin-lens formula, and draw it in a half-resolution pass with separate near and far layers.
> - **What worked:** the blur is cleaner and cheaper than the old disc, and it conserves light.
> - **What did not:** the first gather lost 27% of a disc's light, which a test caught.
> - **Result:** the inspect blur costs 0.18 ms instead of 0.75 ms. In normal play no new pass runs.

![The book inspect view with the new depth of field](/images/2026-11-24-lens-and-bokeh/inspect-after.jpg "Inspecting the book in the house dining room, with the lens at f/2.")

## How a physical camera model works

> **Background: focal length, sensor and field of view.** A lens projects the scene onto a sensor. The focal length f, in millimetres, and the sensor's height H set the field of view:
>
> ```
> vertical FOV = 2 * atan(H / (2 * f))
> ```
>
> A longer focal length on the same sensor gives a narrower view that magnifies distant things. Games usually specify the field of view directly. The lens model turns this around: the engine keeps the FOV the scene already has and derives the focal length from it, for a sensor of a stated size. I chose the Super 35 sensor of most cinema cameras, 18.66 mm tall. On it the default 58-degree FOV is a 16.8 mm lens and the house's 46 degrees a 22 mm lens.

The aperture is the opening that lets light through. Its diameter is A = f / N, where N is the f-number, written f/2.8 for N = 2.8. A smaller N is a wider opening. A wider opening lets in more light and also makes out-of-focus blur larger. The lens is focused at one distance s from the camera. Things at that distance are sharp; things nearer or farther are not.

### Circle of confusion

A point of light at distance z does not land as a point on the sensor if the lens is focused at a different distance. The cone of light converges in front of or behind the sensor, and on the sensor it is a disc, the circle of confusion. For a thin lens its diameter is

```
c(z) = A * f / (s - f) * |1 - s / z|,   A = f / N
```

The factor |1 - s / z| is zero at the focus distance, grows as the point moves away, and approaches 1 at infinity. The factor A * f / (s - f) is the largest blur, the one at infinity. It grows with the square of the focal length and falls with the f-number. That matches what photographers see: long lenses and wide apertures give shallow depth of field, short lenses and narrow apertures give deep focus.

For rendering it is convenient to measure the blur as a share of the image height. Dividing by the sensor height gives

```
blur(z) = K * (1 - s / z),   K = f^2 / (N * (s - f) * H)
```

K is the blur at infinity. The expression is signed: negative nearer than the focus, which forms the near field, and positive beyond it, the far field. The two need different treatment. In the engine the sensor height, f-stop, focus distance and shutter angle sit on the scene camera beside its FOV. A focus distance of 0 means no depth of field, so normal play stays sharp. The shutter angle scales the motion blur; its default of 180 degrees is what the motion blur already used.

## How the blur is drawn

A rasteriser draws a sharp image and has no lens, so depth of field is a post-process. Each pixel has a depth, so the formula gives each pixel a blur size, and the renderer blurs the sharp image by those sizes.

> **Background: gather and scatter.** There are two ways to write a variable-size blur. *Scatter* draws each source pixel as a disc of its own size and adds the discs. It is physically what happens and keeps bright points as visible discs, which is bokeh, but a large disc touches many pixels and the overlapping writes are awkward on a GPU. *Gather* has each output pixel read many neighbours and average them. It suits a GPU, but it does not know which neighbours have a disc that reaches this pixel unless the shader checks each neighbour's own blur size. A gather that does check, and accepts only neighbours whose disc covers the pixel, is the standard way to scatter in gather form.

> **Background: near and far fields.** At an object's edge, blur from behind the focus plane and blur from in front of it behave differently. A sharp object in front of a blurred background keeps a sharp edge, and the background must not bleed into it. A blurred near object over a sharp background has a soft edge, because its disc spreads over what lies behind. One blur with one weight per pixel cannot do both, so renderers split the image into a far layer and a near layer and blur them by different rules.

The pass runs after motion blur and before bloom, and only while something is in focus. It has three compute stages.

1. **Prefilter at half resolution.** Each pixel averages its 2×2 block with a weight that falls with brightness, so a lone bright pixel stays a speck while a lit highlight keeps its disc. Each half-resolution pixel takes the signed blur size of the nearest texel in its block, and each 8×8 tile records the largest near-field blur it contains.
2. **Gather at half resolution.** The shader reads 49 taps: a centre and rings of 8, 16 and 24, each standing for an equal share of the disc's area. In the far layer a tap counts only where both its own disc and this pixel's reach, so the room behind an item never smears over the item. In the near layer a tap covers whatever lies behind it, out to its own disc. Taps outside a disc shifted toward the image centre are dropped, so the bokeh turns into a cat's-eye shape toward the corners, as in a real lens.
3. **Composite at full resolution.** The far layer is blended in as the blur passes about one pixel, and the upsample keeps the colour of a sharp edge out of the blur just behind it. The near layer is laid over the result.

## What did not work: a gather that lost light

The first gather did not conserve light. A blurred point should keep its total brightness; it only spreads. I wrote a test that a near point's light stays within 10% of the original for disc radii of 2 to 12 px and gather radii up to twice as large. The first version faded a disc's edge over one fixed pixel, and with a gather radius twice the disc it lost 27% of the light. The edge now fades over the spacing of the rings. The tap pattern and the spread function are kept in a header that the tests share with the shader, so the tests check what the shader does.

## Where the focus comes from

When the player inspects an item, the focus is set just past it, using the scene's own lens at f/2. In the house that gives K of about 0.02: a blur of 29 px at infinity at 1440p, and about 13 px on the table behind the book. Nothing is nearer than the item, so the near layer is skipped.

The game can also focus on a distance, a point or an entity, and follow an entity every frame. The focus moves with a smooth pull in dioptres, which is 1 divided by the distance. A focus puller on a film set works the same way: a pull from 0.5 m to 1 m takes as long as one from 1 m to infinity.

## Results

I measured the dining-room book at 2560×1440 with a fixed step and the same frames. The post pass took 0.606 ms before the item was picked up, 1.352 ms while inspecting with the old disc, and 0.788 ms with the new depth of field. The blur costs 0.18 ms instead of 0.75 ms, and the whole frame fell from 4.06 to 3.39 ms.

![The book inspect view with the old disc](/images/2026-11-24-lens-and-bokeh/inspect-before.jpg "Before: the old 24-tap disc.")

![A crop of the cups behind the book, old and new](/images/2026-11-24-lens-and-bokeh/inspect-crop-before-after.jpg "Crop of the cups behind the book. Left: the old disc doubles the outlines and fringes the table's edge. Right: the new blur has neither.")

In the woods at 1440p, focused at 6 m at f/1.4, the post pass went from 0.71 to 1.06 ms, an increase of 0.35 ms, inside my limit of 0.5 ms. Two runs each gave 0.709 and 0.712 before and 1.060 and 1.064 after. The machine has an RTX 4070; on a 3060 the cost should be closer to the limit, but I have not measured it there.

From 0.4 m above the woods path, focused on a grass clump at 1.7 m at f/1.4, the clump and the sapling beside it are sharp and the trees behind fall away smoothly, about as soft as in my visual reference, where the background blurs by about 1% of the image height. Focused at 6 m, the near ground softens and blurs over what lies behind it with no seams. On the default 17 mm lens the near blur is weak, as the physics says. This scene has no small sunlit highlights, so it does not show bokeh discs.

![The woods close-up focused on the grass clump](/images/2026-11-24-lens-and-bokeh/woods-closeup-focus-1.7m-f1.4.jpg "Focused on the clump at 1.7 m, f/1.4: the clump is sharp and the background trees are blurred.")

![The woods close-up focused at 6 m](/images/2026-11-24-lens-and-bokeh/woods-closeup-focus-6m-f1.4.jpg "Focused at 6 m, f/1.4: the near ground is soft and the far trees are sharp.")

In normal play none of the new passes run. Benchmarks at 1440p show GPU times of 4.037 → 3.876 ms in the hallway and 9.891 → 9.590 ms in the woods. A later run showed that this run was about 3% faster than both the earlier and later ones, in every scene and pass, so the faster times belong to the machine and not to this change. No benchmark screenshot pixel differs from before by more than 2/255.

Two limits remain. The depth of field shows in the game and in the editor's Play mode, not in the editor's edit viewport. And it needs the resolve, temporal anti-aliasing or the upscaler, because it reads depth from the resolved image; with anti-aliasing switched off it does not run. [Photo mode](/posts/2026-11-25-photo-mode/) drives this lens with a free camera.
