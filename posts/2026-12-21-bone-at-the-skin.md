---
title: Collar bones, elbows and knees: mesh form or normal map
date: 2026-12-21
order: 2
summary: Where a lean body shows bone and tendon, and how I split each form between the mesh for its broad part and the surface map for its sharp edge.
topics: body, materials
cover: /images/2026-12-21-bone-at-the-skin/clay-before-after.jpg
---

A lean body shows its bones in a few places whatever else it hides: the collar bones, the notch at the base of the throat, the elbows, the knuckles and the kneecaps. A character that is otherwise detailed looks soft if those places are flat. After the [body was made whole and smooth](/posts/2026-12-21-whole-body-under-separate-clothes/), they were nearly flat on mine.

This post is about getting them back, and mostly about a modelling decision: for each feature, how much belongs in the mesh and how much in the normal map.

> **In short**
>
> - **Goal:** put the visible bone and tendon forms back at the skin, without adding triangles.
> - **Approach:** place 53 forms from the actual bones, then split each form in two: the mesh carries its broad part and the skin's surface map carries its sharp edge.
> - **What worked:** a table of strokes placed from the skeleton, and measuring heights in the engine's own pictures.
> - **What did not:** drawing the forms at full height on the mesh alone crumpled the collar bone, and heights that read well in clay almost vanished in the engine.
> - **Result:** the collar bone now stands 6.2 mm (3.6 mm at the first attempt) and the tendons on the back of the hand 1.6 mm (1.0 mm), with the mesh unchanged in size.

![Shoulder, hand, elbow and two views of the knee in clay, before and after](/images/2026-12-21-bone-at-the-skin/clay-before-after.jpg "Neutral clay under side light. Top: before. Bottom: after. The collar bone, the tendons on the back of the hand, the point of the elbow and the kneecap show.")

## Why these places were flat

My first guess was that smoothing had flattened them. Smoothing does take 20 to 30 percent of a form's height, but that is not the main loss. There were two other causes.

**The forms had been drawn too low.** They were left over from an older body that had more bumps, and they were set at 15 to 40 percent of their real height. A feature drawn at a quarter of its height is a quarter as visible.

**The mesh cannot hold a narrow ridge.** A mesh is a set of samples, and a feature narrower than about two sample spacings falls between them. The collar bone is narrow, and the mesh has a point only every 9 mm there, and every 12 mm at the knee. Drawn at full height on the mesh alone, the bone came out crumpled, because the few points available had to follow a steep, thin edge.

## Placing the forms from the bones

I wrote one table of 53 strokes, and each is placed from the skeleton. A stroke is a short line along the skin, with a height profile. The old collar bone stroke was a straight line that ran up to 17 mm off the bone. The new one follows the bone itself.

Hollows matter as much as ridges, because a bone looks like a bone mostly through the shadow beside it. The table includes the hollow above the collar bone, the one beside the elbow and the kneecap, and the ones between the knuckles.

The old tendons on the back of the hand were painted lines. I removed them, and the tendons are now part of the hand's shape.

## Splitting each form between mesh and map

> **Background: what a normal map does.** Lighting depends on the direction a surface faces, its normal. A normal map is an image that stores a normal at each texel. The shader reads it in place of the mesh's own smooth normal, so a flat surface can shade as if it carried fine relief. The silhouette does not change, because no geometry moved, but light and shadow respond to the relief.

Each form is split in two, as the plot below shows.

- **The mesh carries the broad part.** This is the swell of the bone, wide enough for the available points to follow. It also moves with the skeleton, and it gives the silhouette.
- **The surface map carries the sharp edge.** The ridge and its crisp transition are in the normal map, at a texel size far smaller than the mesh's point spacing.

![Plot of one form: the whole form, the broad part and the difference](/images/2026-12-21-bone-at-the-skin/mesh-and-map.svg "A cross-section over a bone. The dashed curve is what the mesh holds. The gap between it and the solid curve is the sharp edge that the surface map holds.")

The two halves have to add up to the intended form. I enforce that with a test that holds the sum to 0.02 mm of the whole form. No triangle was added, so the cost is unchanged.

The split follows scale: what the mesh's points can follow stays in the mesh, and anything narrower goes in the map.

## Setting heights on the engine's pictures

The first heights were set in grey clay. Under a side light on clay, a 1 mm ridge is easy to see. In the engine, the same heights almost vanished.

The reason is the skin shading. The engine's skin lets light travel under the surface and come out nearby, as real skin does, which blurs and lowers the contrast of fine relief. A form that casts a clear shadow on clay is washed out on skin.

I therefore raised the heights and rebuilt twice, judging each build in the engine's own picture. The collar bone went from 3.6 mm to 6.2 mm and the tendons on the back of the hand from 1.0 to 1.6 mm. The clay pictures above show the final form, but the number that mattered was the one read from the engine.

| Form | First attempt | Final |
|---|---|---|
| Collar bone | 3.6 mm | 6.2 mm |
| Tendons on the back of the hand | 1.0 mm | 1.6 mm |

## A fault the tests caught

The editor's figure sliders use the same strokes, so the "more muscle" slider had begun to swell the knuckles by up to 1.9 mm. Knuckles are bone, and more muscle should not change them. The slider now affects only strokes between muscles, which leaves the bone forms alone.

## Results

The collar bones, the throat's notch, the elbow points, the knuckles and the kneecaps are back at the skin. The checks for lumps, the 19 body outline measurements and both motion tests pass. GPU cost was not measured again, because the parts, the triangles and the map sizes are the same.

Some limits remain:

- In flat front light the collar bones are still soft. They show from the side and under a lamp.
- The knees changed least. In the game they are under the jeans.
- The tank's strap now bridges the hollow above the collar bone, with a visible gap at its edge.
- A sweep through extreme joint poses flags three more arm poses (arms forward, palms in, palms up). All of the flagged points are on the folded edge of the tank's strap and none on the skin, so they wait for the garment to be redone.
