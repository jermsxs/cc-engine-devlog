---
title: A whole body under separate clothes
date: 2026-12-21
order: 1
summary: Why I stopped cutting the body mesh to fit the garments, how skin stays hidden under clothes, and a shadow fix for the edge of cloth.
topics: body
cover: /images/2026-12-21-whole-body-under-separate-clothes/tank-shadow-edge.jpg
---

Character artists normally build the body bare and make each garment a separate mesh over it. My character had been built the other way round. The body mesh had been cut away wherever a garment covered it and shaped to suit the garment, so the clothes and the body could not be judged apart.

That shortcut cost more than it saved. Faults in a garment appeared as faults in the body, I could not look at the body alone, and every change to a garment altered the surface under it.

> **In short**
>
> - **Goal:** a complete, smooth body mesh that no garment changes, with each garment as its own surface above it.
> - **Approach:** mark the covered skin instead of deleting it, keep it in the file but out of the picture, fit each garment to the body as it is, and measure the body's smoothness with its own gate.
> - **What worked:** separating the layers, building garments as stretched surfaces at least 1.5 mm off the skin, and correcting the shadow offset used on cloth.
> - **What did not:** a garment with moulded cups either copied or capped the form beneath, and a planned remesh of the trunk was dropped once I found that its reason was a measurement fault.
> - **Result:** the body is whole at 73,014 triangles, no skin shows through any garment, lumps over their limit on the finished skin fell from 10 to 0, and cost at 3 m stayed at 0.51 ms.

![The back of the tank top, before and after the shadow fix](/images/2026-12-21-whole-body-under-separate-clothes/tank-shadow-edge.jpg "The back of the tank top. Left: the shadow edge runs in and out along the ribbed weave. Right: after the fix the shading follows the garment's shape.")

## What was wrong

I measured three causes.

- **The skin under every garment was deleted.** A routine removed the skin faces a garment covered, so the body ended at the hems.
- **The chest was flattened before the top was fitted.** To make the garment sit well, a 42 mm patch of chest was levelled, and 300 rounds of smoothing then flattened the whole front of the chest by about 3 cm. The top was cut over that flattened form, and the body kept the flattened shape.
- **The check sheets drew clothes as the body.** The preview sheets pushed the skin onto a cloth line, so a picture of the "body" was really a picture of the garment.

Each of these hides information. The first removes anything that could be checked under the cloth, the second changes the body to flatter the clothes, and the third makes any check meaningless.

## One complete body, covered faces kept

Garments are cut from fabric, so a real garment never changes the body under it. The model should do the same.

The body is now built as a single closed surface, open only at the neck seam, where the head attaches. Faces that a garment covers are marked, not deleted. They are exported as a separate part of the file with their own tag, they use the same texture maps, and their texture coordinates sit outside the packed square so that no texels are lost.

The engine's importer leaves that part out. The covered skin is therefore in the file and is part of the body for everything that treats the file as a body (the skeleton, the skin weights, the corrective shapes that fix joints, the checks), but it is neither drawn nor cast as a shadow.

> **Background: why keep what you do not draw.** Hidden skin still has to move with the body. If it were deleted, the covered area would have no surface to deform, no weights to inspect and no shape to measure. It would also leave the body open under every hem, which makes a smoothness check impossible. Keeping it costs nothing at run time because the importer skips it.

![Cross-sections of the body with a garment, before and after](/images/2026-12-21-whole-body-under-separate-clothes/body-and-garment.svg "Before the change the body stopped under the garment. Afterward it is complete, and the covered part is kept but not drawn.")

## Garments that float above the skin

A garment mesh over a body has two failure modes: skin poking through the cloth, and cloth collapsing onto a hollow that real cloth would span. I built each garment as a membrane with these properties.

- It stays at least 1.5 mm off the skin everywhere, so the skin cannot show through or flicker against it.
- It spans hollows as stretched fabric does. The jeans bridge any hollow that a 34 mm ball does not fit into, which stops the denim crumpling into creases it would not form.
- It is cut cleanly on the field that records where the garment's coverage ends.

The body under a garment is never moved. The tank top is drawn taut, its hems no longer turn over, and no skin comes through any garment. The folds behind the knees, which had been a stack of even rings, are now two slanting sets that cross and fade.

I also tried a garment with moulded cups. It either copied the peak of the form beneath it or capped it, and I dropped it. A plain stretched membrane gives the right result without extra design.

## Measuring smoothness

A separate body needs its own definition of "smooth". I wrote a gate that measures the fold angle between neighbouring triangles in a region, as the median, the 95th percentile and the share of triangles above 15 degrees, together with how quickly the curvature changes. It reads both the bare skin and the finished skin.

The first numbers were a baseline rather than a pass. Even the thigh, which I had accepted, did not pass, because at edges of about 16 mm its facets fold more than 15 degrees.

| Region | Bare skin | Finished skin |
|---|---|---|
| Upper back | 15.8°, 5.5 % | 15.9°, 5.8 % |
| Thigh (control) | 21.9°, 24.7 % | 24.4°, 28.1 % |

*(95th percentile fold angle, then share of triangles over 15°.)*

A gate that fails the accepted region has to be set by measurement, so later work used it as a target to bring numbers down instead of a pass mark.

## The soft parts and the engine

Some parts of the body are soft: the engine watches 24 points per soft part and keeps them out of the body parts nearby. Once the tank was drawn taut, these points turned out to have been placed on the clothes, and the peak of one soft part was 20 mm off. They are now found on the skin.

I also fixed an engine fault in the keep-out step. Each watched point was kept off its nearest body part only. When the forearm of a held arm lay against the upper arm, flesh went 3 mm into the second-nearest part. The step now keeps each point off every part within reach, at a cost of 5 to 6 microseconds of CPU per frame. I had tried more watched points, other selection rules and margins from 1.5 to 8 mm first, and none fixed it, which showed the cause was elsewhere.

## The shadow edge on cloth

Cloth drawn taut over the body showed another fault. The shadow edge on the back of the tank ran in and out along the ribbed weave.

> **Background: shadow offsets.** A shadow map stores the depth of the nearest surface as seen from a light. To test a pixel, the shader compares the pixel's depth with the stored depth. A surface seen at a grazing angle compares unreliably against its own stored depth and shadows itself, so the shader moves the lookup point a small distance along the surface's normal, and further when the surface is steep to the light.

The shader worked out that distance from the normal map, which stores fine detail such as the weave. The weave's slope varies from rib to rib, so the offset varied with it and the shadow edge moved with every rib. The offset should depend on the large-scale surface, not on detail the light never resolves.

All materials except foliage now take the offset from the geometric surface. In the hallway, house, kitchen and both woods scenes, under 0.1 percent of the pixels changed by more than 4 out of 255, and the brightness did not change.

## What I dropped

A planned remesh of the trunk was dropped. Its reason was a faceted-looking surface, and that turned out to be largely a checking fault: the finished skin's regions were looked up at the wrong scale, as described in [the previous post](/posts/2026-12-19-finding-lumps-in-a-surface/). The chest passes on today's mesh, and a remesh would have risked a seam that had already been accepted.

## Results

![Clay limbs: knee, leg and elbow with forearm](/images/2026-12-21-whole-body-under-separate-clothes/limbs-clay.jpg "The body in neutral clay: the knee, the leg from the side, and the elbow and forearm.")

| Measure | Before | After |
|---|---|---|
| Lumps over their limit, finished skin | 10 | 0 |
| Chest fold gate, finished skin (95th percentile) | 21.5°, fail | 13.4°, pass |
| Triangles drawn, without strands | 148,153 | 145,470 |
| GPU cost at 3 m / close | 0.517 / 1.707 ms | 0.509 / 1.668 ms |

The body keeps its form under any garment, and a garment can change without altering the body. Limits remain. Thigh and cleft folds are over their gate under the jeans because the mesh is coarse there. Thirteen extreme poses still fail, because cloth folds on itself at the waist, hip crease, boot shaft and strap hem, or an arm presses into the side when the character bends sideways. None of those appear in the character's animation clips.

The same day I also worked on the [collar bones, elbows, hands and knees](/posts/2026-12-21-bone-at-the-skin/).
