---
title: A turnaround check for a face, and one smooth shape solve
date: 2026-12-12
order: 1
summary: Mara looked right from the front and wrong from every other side. A check that views her from sixteen angles and a single smooth solve fixed it.
topics: faces
cover: /images/2026-12-12-walking-around-her/after-clay.jpg
---

After the [measured human work](/posts/2026-12-11-the-measured-human/) Mara looked right from the front. Then I walked around her. From the side and from behind I found a bump in the forehead, a streak with a ridge on her left cheek, darker patches on the head, and no clear view of the face's shape through the loose hair. Every earlier check looked at the face from the cameras of the reference photographs, so none of them could see what happened away from those cameras.

A fit that improves one view can damage another, and nothing shows it unless some check looks from the other side. This post covers the check I added, the change to how the face is shaped that removed the lumps, and a fault in how the scalp is shaded under hair.

> **In short**
>
> - **Goal:** make the head correct from every angle, not only from the photograph cameras.
> - **Approach:** a measured gate that runs at the end of every build and views the head from sixteen directions, plus one smooth solve in place of about a hundred local edits.
> - **What worked:** limits taken from a clean build, a bending penalty on the shape change, and a measure of "openness" for scalp shade.
> - **What did not:** removing the painter's edge term in the scalp shade changed nothing, because the cause was the hair.
> - **Result:** 0 folds and 0 crossings, a fit error that fell in all seven photographs, and a scalp shade that no longer spills onto bare skin.

![The shape alone in clay from the sides, front and above, before the fixes](/images/2026-12-12-walking-around-her/before-clay.jpg "Before: the head in clay. The forehead bump, the creased cheek running down from the ear and the lumps left by stacked local edits all show.")

## A gate in every build

A gate is a set of measured checks that a build must pass before its result is kept. The useful ones take their limits from data, not from round numbers. A limit equal to a clean build's value plus a small tolerance allows the natural variation of the surface and rejects anything outside it. A gate also has to see the whole object, so its views must cover every direction.

The gate runs at the end of every build and checks four things:

- **The mesh.** No folded triangles (faces turned more than 100 degrees from a neighbour), no self-crossings and no degenerate faces.
- **Bumps.** For each region, the height of the surface relative to a smoothed copy of itself, measured only on visible skin. The 95th percentile and the maximum must stay within the clean build's value times 1.15 plus 0.05 mm.
- **Profiles.** Curvature along sections through the midline, brows, pupils, cheekbones and jaw. Dips must stay within those of the base head, the anatomical average the face is sculpted from, plus a tolerance.
- **Colour.** Left against right difference within 2 on the CIEDE2000 scale, the skin-tone angle varying by at most 5 degrees across the face, and colour steps per millimetre within the painter's own steps times 1.25.

It also renders sheets of sixteen views in clay, which are the pictures here. Clay, one neutral colour with no texture, shows shape without colour to hide small errors.

## Replacing a hundred edits with one solve

The face had been shaped by about a hundred local edits, each fitted to a feature in a photograph. Each moved a patch of surface, and the patches overlapped. Where several landed on one area the result was a lump, and where the edges of two met the result was a ridge. The creased cheek and the forehead bump were such places.

> **Background: thin-plate smoothing.** To change a surface so that it matches measurements and still looks like skin, I solve for all the changes at once and put a penalty on how much the result bends. On a triangle mesh the standard bending energy is computed with the cotangent Laplacian, a matrix that measures how far each vertex lies from the average of its neighbours, weighted by the angles of the surrounding triangles. Minimising it makes the change vary smoothly, so it cannot make creases, steps or mounds unless a measurement asks for one.

One solve minimises the sum of three terms:

```text
sum  w^2 (r + J E)^2                      what the photographs measure
+ lambda * (D + E)^T L M^-1 L (D + E)     bending of the change from the base anatomy
+ sum keep_i |E_i|^2                      details meant to stay, and a small hold elsewhere
```

E is the displacement of each vertex that the solve finds. In the first term each measurement is a row in pixels: a residual r, a Jacobian J (how many pixels the point moves per millimetre of motion) and a weight w of one over its uncertainty. The second term uses the cotangent Laplacian L and the lumped vertex areas M, with D the change already in the sculpt. The third holds lids, lips and nostrils in place. The system is symmetric and positive definite, so a preconditioned conjugate gradient method solves it without building the matrix.

The smoothing weight lambda is the one free choice. I set it to 20 by leave-one-out over the photographs: leave one out, solve from the rest, and measure the error on the one left out.

The gate reports 0 folds and 0 crossings, and the fit error went down in all seven photographs. In the clay sheet the cheek ridge is gone and the forehead is smooth.

![Sixteen views of the head in clay after the fixes](/images/2026-12-12-walking-around-her/after-clay.jpg "After: sixteen clay views with no folds, no crossings, no ridge on the cheek and a smooth forehead.")

## Hair out of the way

To judge the face without hair across it, I tied the hair back. The hair engine, described in the [hair engine post](/posts/2026-12-07-hair-engine/), simulates 256 guide strands of 12 points each. A ponytail band is a ring in the groom. A guide that passes within reach of the ring's middle is held in its groomed shape up to the ring and hangs free beyond it. The reach is the band's farthest vertex from its middle plus 4 mm. The band is left out of the fields that keep hair out of the skin, because its cords belong to the hair.

The groom also got room for the ears, a fringe and a nape line. Crossings at bind fell from 60 to 0, strands through the nape from 722 to 1, and tufts sticking out from 11 to 0. The nearest strand to the ears is 3.95 mm away, and none is inside them.

## The scalp shade under the hair

![The scalp's shade from the side, the back and above](/images/2026-12-12-walking-around-her/scalp-after.jpg "The scalp without hair, with painted skin. The shade follows the hair roots and fades out softly at its edges.")

The scalp is shaded darker where hair roots lie under the skin. At the temple an olive band showed through the hair, and the bald view had a hard painted outline. Removing the painter's edge term changed only 0.85 out of 255 on average, so the painter was not the cause.

The hair was. The step that grows short cover hairs wherever scalp shows had placed them 0.7 mm apart along the slicked hairline: about 2 roots per square millimetre against 0.3 on the rest of the head, 4.4 times the usual density. The shade follows root density, so it painted a dark band. Three changes fixed the source: cover hairs are no denser than the head's own strands, they no longer grow on the hair's outer edge, and the shade follows a wider 8 mm density at an outer edge, so it ramps in over the published hairline width of 0.5 to 1 cm.

That version still failed in parts. Parts inside the hair, 4 to 8 mm wide, stayed 55 to 74 % unshaded, and narrow strips of hair got no shade. Root density alone cannot tell hair on one side, an edge, from hair all round, a part.

![Two arrangements of hair roots around a point](/images/2026-12-12-walking-around-her/openness.svg "The point to be shaded is gold and the roots are grey. At an edge the roots lie on one side of it; in a part they lie on both.")

I added a measure called openness: the Gaussian-weighted middle of the nearby roots, measured from the point. It is about 1 on a straight edge and about 0 with hair rooted all round. At an outer edge the shade follows the 8 mm density. In a part or on a strip it follows a tight 2.5 mm density, so a part stays bare and sharp. The cover hairs use the same measure.

One more fault remained: in a gap 12 mm or wider, in a concave corner such as the notch above the ear, and on the last row of roots, bare skin took a quarter to a half of the shade. The shade now never exceeds what the tight density allows.

| Measured on the built strands | Before | After |
|---|---|---|
| Cover hairs | 6,600 | 3,268 |
| Strands where roots are over 2 times the usual density | 10,055 | 5,023 |
| Root density, 99th percentile (times usual) | 4.7 | 2.88 |
| Shade on bare skin over 2 mm from a root, 99th percentile, at the temple, the side and ear, and the nape | 0.33, 0.81, 0.30 | 0, 0, 0 |

The nape had a related fault. The shade stopped in a straight cut at the seam between the head's texture and the body's, because it was painted on the head alone. It now continues onto the body's texture and follows the roots.

## Skin colour without the photograph's light

Painting skin colour from a photograph also copies the photograph's light: the nose's shadow on a cheek, a glint on the forehead. In the engine that light is added a second time. I built a step that finds the main lamp in each photograph's fitted light, rejects pixels that are in its shadow, too bright for the light (shine) or seen at a grazing angle, and fuses brightness and chromaticity separately. I did not apply it, because the photograph-based map still loses to the painted map in the angled views. One colour step stays just over the gate on the photograph-based map: the right jaw at 0.163 against a limit of 0.160 colour difference per millimetre. A wider seam gave the same 0.163, so the seam is not the cause.

## Results

- **No hidden side.** The sixteen-view sheets show no folds, crossings or cheek ridge.
- **A solve, not a pile of edits.** One smooth fit replaced the hundred strokes and lowered the error in every photograph.
- **Hair judged on its own terms.** The scalp shade follows the roots and leaves bare skin bare.
- **Cost.** Close up she costs 2.60 to 2.87 ms against 3.28 to 3.29 ms before, though the GPU was shared and frames ran 43 to 49 % over their quiet times. At 3 m she costs 0.67 ms against a budget of 0.6 ms, and was over it before this work.

Open: the jaw colour step on the photograph-based map, and the openness measure where roots are below a twentieth of the usual density, where the cover may treat the inside of the area as an edge.
