---
title: A physical lens and bokeh depth of field
date: 2026-11-24
order: 1
summary: I give the scene camera a focal length, sensor, f-stop and focus distance, and draw the blur that lens would make with a half-resolution bokeh pass with near and far fields.
tags: renderer, post-processing
cover: /images/2026-11-24-lens-and-bokeh/inspect-after.jpg
---

My engine had a depth-of-field effect before this, used only when the player inspects an item. It was a blur curve I had made up: what lay beyond the item became fully blurred at 1.75 times the item's distance, drawn by a 24-tap disc at full resolution inside the post pass. It cost 0.75 ms, it doubled the outlines of objects behind the item, and it left a dark fringe along the item's edge. No other part of the engine could use it. Resident Evil uses depth of field for this kind of close look, and a real camera's blur follows directly from its lens, so I replaced the curve with a lens model and a blur that comes from it.

## How a physical camera model works

> **Background: focal length, sensor and field of view.** A camera lens projects the scene onto a sensor. The focal length f, in millimetres, together with the sensor's height H, sets the field of view:
>
> ```
> vertical FOV = 2 * atan(H / (2 * f))
> ```
>
> A longer focal length on the same sensor gives a narrower view, which magnifies distant things. Games usually specify the field of view directly. A lens model turns it around: the engine keeps the FOV the scene already has and derives the focal length from it, for a sensor of a stated size. I chose the Super 35 sensor of most cinema cameras, 18.66 mm tall. On that sensor the default 58-degree FOV is a 16.8 mm lens and the house's 46 degrees a 22 mm lens.

> **Background: aperture, f-stops and focus distance.** The aperture is the opening in the lens that lets light through. Its diameter is A = f / N, where N is the f-number, written f/2.8 for N = 2.8. A smaller N is a wider opening. A wider opening lets in more light and also makes the blur of out-of-focus things larger. The lens can be focused at one distance s from the camera. Things at that distance are sharp on the sensor. Things nearer or farther are not.

### Circle of confusion

A point of light at distance z from a lens focused at distance s does not land as a point on the sensor. The cone of light from the lens converges to a point behind or in front of the sensor, and on the sensor it is a disc. That disc is the circle of confusion (CoC). For a thin lens its diameter on the sensor is

```
c(z) = A * f / (s - f) * |1 - s / z|,   A = f / N
```

Read the formula in parts. The factor |1 - s / z| is zero at z = s, grows as the point moves away from the focus, and approaches 1 for a point at infinity. The factor A * f / (s - f) is the largest blur, the one at infinity, and it grows with the square of the focal length and falls with the f-number. That matches what photographers see: long lenses and wide apertures give shallow depth of field, and short lenses and narrow apertures give a deep one.

For rendering it is convenient to measure the CoC as a share of the image height. Dividing by the sensor height H gives

```
blur(z) = K * (1 - s / z),   K = f^2 / (N * (s - f) * H)
```

K is the blur at infinity. The expression is signed: negative for points nearer than the focus, which form the near field, and positive for points beyond it, the far field. The two fields need different treatment, as the next section explains. I implemented this in `Engine/Camera/CameraLens.h`, with the sensor height, f-stop, focus distance and shutter angle on the scene camera, next to its FOV. A focus distance of 0 means no depth of field, so normal play stays sharp. The shutter angle scales the motion blur, and the default of 180 degrees is what the motion blur already used. Setting the focal length in the inspector or with `field_set` sets the FOV.

## How bokeh depth of field is rendered

A rasteriser renders a sharp image and has no lens, so depth of field is a post-process. Each pixel has a depth, so the blur(z) formula gives each pixel a blur size. The renderer then blurs the sharp image by those sizes.

> **Background: gather and scatter.** There are two ways to write a variable-size blur.
>
> - **Scatter.** Each source pixel is drawn as a disc of its own blur size, and the discs are added together. This is physically what happens, and it keeps bright points as visible discs, which is bokeh. It is expensive, because a large disc touches many pixels, and the overlapping writes are awkward on a GPU.
> - **Gather.** Each output pixel reads many neighbours and averages them. It maps well to a GPU, but it does not know which neighbours have a disc that reaches this pixel, unless the shader checks the neighbour's own blur size.
>
> A gather that checks each neighbour's size and only accepts a neighbour whose disc covers this pixel is the standard way to scatter in a gather's form. The cost scales with the number of taps and with the resolution the blur runs at.

> **Background: near and far fields.** Blur from behind the focus plane and blur from in front of it behave differently at an object's edge. A sharp object in front of a blurred background keeps a sharp edge, and the background colour must not bleed into the object. A blurred near object in front of a sharp background has a soft edge, because the near object's disc spreads over the background behind it. One blur with one weight per pixel cannot do both, so renderers split the image into a far layer and a near layer and blur them with different rules.

### My implementation

The pass runs after motion blur and before bloom, and only while something is in focus. It is three compute passes.

1. **Prefilter at half resolution.** Each half-resolution pixel averages its 2×2 block with a weight that falls with brightness. A lone bright pixel stays a speck, while a lit highlight keeps its disc. Each half-resolution pixel also takes the signed blur size of the nearest texel in its block, and each 8×8 tile records the largest near-field blur it contains.
2. **Scatter as gather, at half resolution.** The shader reads 49 taps: a centre tap and rings of 8, 16 and 24, each standing for an equal share of the disc's area.
   - In the far layer a tap counts only where both its own disc and this pixel's reach, so the room behind the item never smears over the item.
   - In the near layer a tap covers whatever lies behind it, out to its own disc.
   - Taps outside a disc that has been shifted toward the image centre are left out, so the bokeh turns into a cat's eye toward the corners, as it does in a real lens.
3. **Composite at full resolution.** It blends the far layer in as the blur passes about one pixel. The upsample keeps the colour of a sharp edge out of the blur just behind it. Then it lays the near layer over the result.

The first version of the gather did not conserve light. I tested that a near point's light stays within 10% of the original for disc radii from 2 to 12 px and gather radii up to twice as large. The first version faded a disc's edge over one fixed pixel, and lost 27% of the light when the gather radius was twice the disc. It now fades over the spacing of the rings. The tap pattern and the spread function live in `CameraLens.h`, so that the tests can check what the shader does.

### Where the focus comes from

When the player inspects an item, the focus is just past the item, using the scene's own lens at f/2. In the house that gives K of about 0.02, which is a blur of 29 px at infinity at 1440p, and about 13 px on the table behind the book. Nothing is nearer than the item, so the near layer is skipped.

In code, `GameSession::FocusAtDistance`, `FocusAtPoint` and `FocusAtEntity` set the focus, and `ClearFocus` removes it. The entity version is followed every frame. The focus moves with a smooth pull in dioptres, which is 1 divided by the distance. A focus puller on a film set works the same way: a pull from 0.5 m to 1 m takes as long as one from 1 m to infinity. The C# calls for these come later, with the horror moments.

## Results

### The inspect view

I measured the house's dining-room book at 2560×1440 with a fixed step and the same frames. The GPU time of the post pass went from 0.606 ms before the item was picked up, to 1.352 ms while inspecting with the old disc, and to 0.788 ms with the new depth of field. The blur therefore costs 0.18 ms instead of 0.75 ms, and the whole frame fell from 4.06 to 3.39 ms.

![The book inspect with the old disc](/images/2026-11-24-lens-and-bokeh/inspect-before.jpg "Inspecting the book in the house dining room, before: the old 24-tap disc.")

![The book inspect with the lens model](/images/2026-11-24-lens-and-bokeh/inspect-after.jpg "After: the lens at f/2.")

![A crop of the cups behind the book, old and new](/images/2026-11-24-lens-and-bokeh/inspect-crop-before-after.jpg "Crop. Left: the old disc doubles the cups' outlines and fringes the book's edge. Right: the new blur has neither.")

### Near and far fields together

In the woods at 1440p, focused at 6 m at f/1.4, the post pass went from 0.71 to 1.06 ms, an increase of 0.35 ms, inside the plan's limit of 0.5 ms. I ran each twice and got 0.709 and 0.712 before and 1.060 and 1.064 after. The machine has an RTX 4070. On a 3060 the cost should be closer to the limit, but I have not measured it there.

### A plant close-up

I compared the woods path from 0.4 m up, in a view like `realism_foliage_closeup.webp` from my reference set. Focused on a grass clump at 1.7 m at f/1.4, the clump and the sapling beside it are sharp, and the trees behind fall away smoothly, about as soft as in the reference, where the background blurs by about 1% of the image height. Focused at 6 m, the near ground softens and blurs over what lies behind it with no seams. On the default 17 mm lens the near blur is weak, as the physics says. This scene has no small sunlit highlights, so it does not show bokeh discs the way the reference's flowers do.

![The woods close-up without focus](/images/2026-11-24-lens-and-bokeh/woods-closeup-sharp.jpg "The woods path from 0.4 m up, no focus: everything sharp.")

![Focused on the grass clump at 1.7 m, f/1.4](/images/2026-11-24-lens-and-bokeh/woods-closeup-focus-1.7m-f1.4.jpg "Focused on the clump at 1.7 m, f/1.4: the background trees are blurred and the clump is sharp.")

![Focused at 6 m, f/1.4](/images/2026-11-24-lens-and-bokeh/woods-closeup-focus-6m-f1.4.jpg "Focused at 6 m, f/1.4: the near ground is soft and the far trees are sharp.")

### Normal play and tests

In normal play none of the new passes run. The benchmarks at 1440p with default settings, from the previous step to this one:

| Scene | GPU (ms) | Post (ms) |
|---|---|---|
| Hallway | 4.037 → 3.876 | 0.617 → 0.589 |
| House | 3.904 → 3.820 | 0.606 → 0.577 |
| Kitchen | 3.345 → 3.204 | 0.598 → 0.573 |
| Woods | 9.891 → 9.590 | 0.724 → 0.720 |
| Woods at night | 9.255 → 8.978 | 0.727 → 0.723 |

The post pass lost about 0.03 ms indoors because the old disc's branch is gone. A later run showed that this run was about 3% faster than both the earlier and later ones, in every scene and pass, so the faster GPU times belong to the machine and not to this change. No bench screenshot pixel differs from the previous step by more than 2/255.

The new `CameraLensTests` check the focal length against the FOV, the blur size against an independent thin-lens cone at seven depths, the dependence on the f-stop and the focal length, the focus pull, the inspect lens and the light conservation of the gather. `GameSessionTests` check that play is sharp by default, that the focus cuts, pulls, follows an entity and clears, and that inspect uses the lens. `RendererDescriptorLayoutTests` cover the new descriptor runs. All 127 tests pass.

## Open items

- The depth of field shows in the game and in the editor's Play mode, not in the editor's edit viewport.
- It needs the resolve, TAA or the upscaler, because it reads depth from the resolved image. With TAA switched off it does not run.
- Photo mode is next, and it will drive this lens with a free camera and focal length and aperture controls.

At this point the work was in a working tree on a branch, not committed.
