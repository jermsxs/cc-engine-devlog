---
title: Twisted hair cards and a measured fit of the face
date: 2026-12-03
order: 3
summary: Hair cards that crumpled because their frame pointed the wrong way, a yellow cast that was in the albedo, and a loop that fits lids and brows.
topics: faces, hair
cover: /images/2026-12-03-reference-fit-and-hanging-hair/dp20-hair-flat.jpg
---

Mara still did not look like the reference portrait, even though every planned step was done. I use one close-up photograph as the target for her face, colour and hair; it stays in a local folder and is never published. Compared with it, her eyes were too wide open, her skin was yellow-peach where the portrait is warm tan, and the hair at both sides of her face broke into saw-tooth steps. This post follows the two problems that taught me the most: a hair bug that looked like a shading fault and was a geometry fault, and a fit loop that turns measurements into changes to the character's spec.

> **In short**
>
> - **Goal:** close the visible gaps to the reference portrait, using measurements to decide each change.
> - **Approach:** find causes by looking at the built mesh, test the obvious explanation before acting on it, and fit lids and brows by a measured loop.
> - **What worked:** replacing the direction used to build hair cards fixed the crumpled side hair, and testing the light showed the yellow cast was in the albedos.
> - **What did not:** two guesses about the hair, smoothing the strand paths and the skinning, were not the cause, and the first full face build overshot into a gaunt face.
> - **Result:** the front-view fit ended inside tolerance on every measure, with an rms of about 0.01 interpupillary distance. The reference look is still not reached.

## Colour: the yellow was in the albedo

Every region I measured read 5 to 9 degrees too yellow in hue: skin, eyes and hair alike. A common offset suggests a common cause, and the obvious candidate was the warm key light. I tested before changing anything. Setting the key and fill to near-neutral colours moved the hue by only 0.4 degrees, so the light was not responsible. I put it back and changed the albedos: skin tone [0.6, 0.335, 0.245] to [0.6, 0.31, 0.235], lips [0.28, 0.08, 0.07] to [0.24, 0.06, 0.06] and hair [0.085, 0.062, 0.052] to [0.07, 0.05, 0.045]. The lips and hair then matched within a few hundredths. The cheek's hue, which had matched, moved to 19.0 degrees against 16.5, and the forehead stayed the least saturated region (0.241 against 0.289).

## Why the side hair crumpled

At 85 mm and close up, the side locks showed groups of parallel hairs that jogged sideways together in stair steps. Hair was the largest visible gap, so I looked for the cause before changing anything.

> **Background: hair cards.** A hair card is a thin ribbon of polygons that carries a texture of many drawn hairs with an alpha mask, and hair is built from overlapping layers of cards that follow the flow of groups of strands. A card needs more than a path. Each row of the ribbon needs a frame: a point on the centre line, the direction along the hair, and an across direction that sets the ribbon's width. The across direction must be square to the along direction and chosen so the card lies on its layer of hair, flat against the head. The usual rule makes it perpendicular to both the hair's flow and the head's outward direction. If the outward direction is wrong, the ribbon twists.

My builder grows strand paths from guide strands, then fits cards to clusters of those paths. The paths were my first suspect, so I probed the built file and printed the turn angle at every joint of every card and strand. Only 0.8 percent of card joints turned more than 30 degrees, and the strands' sharp turns sat at their crown roots, not at the sides. Skinning was easy to rule out, because the hair is weighted rigidly to the head.

A Blender workbench render of the built mesh, with flat lighting and no engine shading, settled it in a minute. The side cards were folded and twisted like crushed paper.

![The side cards in a flat Blender render, before the fix](/images/2026-12-03-reference-fit-and-hanging-hair/dp20-blender-cards-before.jpg "Blender workbench render of the built mesh before the fix: the cards at both sides of the face are folded and twisted.")

For each row, the card's frame is built from an outward function. For the head, that function returned the direction away from the nearest point of the whole body. Over the scalp that works. For a card hanging past the jaw or over a shoulder, the nearest body point is the jaw line, the neck or the top of a shoulder, and the normal there points up, while a hanging card runs down. The outward direction was parallel to the card's own, so the across direction, a cross product of two nearly parallel vectors, was undefined and flipped from row to row.

![Two side views of a hanging card next to a body](/images/2026-12-03-reference-fit-and-hanging-hair/card-frame.svg "The outward direction used to build a hanging card: pointing up along the card before the fix, and horizontally out from the neck after it.")

Over the 6 cm below the eyes, the outward direction now blends from the nearest-point direction to a horizontal direction pointing out from the neck's axis, with weight `(eye_z - z) / 0.06` clamped to 0 to 1. A horizontal direction is square to hanging hair at every row and turns smoothly around the head. My first guess had been smoothing passes on the strand paths. They remove small kinks, so they stay in, but they were not the cause.

![The side cards in a flat Blender render, after the fix](/images/2026-12-03-reference-fit-and-hanging-hair/dp20-blender-cards-after.jpg "The same Blender view after the fix: the side cards hang as flat ribbons.")

![Mara's side hair before the fix](/images/2026-12-03-reference-fit-and-hanging-hair/dp20-hair-crumpled.jpg "Before: groups of hairs at both sides of the face jog sideways in saw-tooth steps.")

![Mara's side hair after the fix](/images/2026-12-03-reference-fit-and-hanging-hair/dp20-hair-flat.jpg "After: the side hair hangs straight round the neck.")

Rebuilding my second test character with the same code showed no regression, and no improvement: her short curls are cut at 2 cm segments, which makes zigzag cards.

## Judging shape in clay first

After the hair fix the face was the largest gap, and Mara read as a doll: a rounded U-shaped jaw, a long chin, small almond eyes under high arched brows and a long, pinched nose. A full build takes four minutes, so I check each shape change first in about 30 seconds, with a stage that writes only the shaped head and a clay render beside the previous one. In units of the interpupillary distance (IPD), her width at mouth level already matched (1.55 against 1.57), so the doll look was not width. It was the outline and the vertical proportions: eyes to mouth measured 1.12 against 1.03, and mouth to chin 0.71 against 0.52. I changed eight shape targets, for instance narrowing the chin and shortening its height from +0.085 to −0.5.

The first full build overshot: the face looked gaunt and long, the mouth narrowed to 39.9 mm and the concave jaw caught a bright ridge in the engine's light. Clay had hidden that ridge, so clay shows structure but cannot replace the engine's light for judging a surface. I eased the values back. The jaw then measured 79.4 mm (z-score −2.2 against human averages, narrow by design) and the mouth came back to 43.4 mm.

## The reference fit

The next step began with a plain judgement: the face looked distorted and did not match the portrait's structure, so I needed a strong tool for fitting it.

> **Background: fitting to a reference.** To fit a model to a photograph, the photograph must become numbers. Find landmarks such as pupil centres and eyelid edges, and express every distance in a unit that does not depend on the photo's size or camera. I use the IPD. Measure the same landmarks on a render from a matching camera, divide each difference by a tolerance to get a z-score, and move the model's parameters in the direction that reduces the largest errors. Two things limit this. Measures only correct what they measure, so a face can be exact at the landmarks and wrong between them. And render and photograph must be aligned the same way every time, or the numbers shift with the framing.

The check tool runs the face stage and prints every front-view measure against the portrait with its tolerance, z-scores and an rms. It also renders clay views at 0, 35 and 80 degrees, and an overlay of clay edges on the reference. It takes about 36 seconds.

Eye measures come from the visible lid edge and not from a vertex position. The lid fit then moves 14 points per lid toward the portrait's lid heights and slides them over the eyeball surface so that the lid keeps its distance from it. Without that constraint, a lid that moves up also moves away from the eye and opens a gap. Brows work the same way: the middle of the brow is stored as points in millimetres out from the eye's centre and above it, read off the portrait, and the brow cards and the painted brow follow that line.

![Eye close-up before and after the reference fit](/images/2026-12-03-reference-fit-and-hanging-hair/dp23-refit-eye.jpg "Left: before the reference fit. Right: after, with the lid on the fitted line, a thinner brow on its own line and a lighter lash band.")

The fit ended with lids at 0.036 IPD (upper) and 0.103 IPD (lower) below the pupils, cheeks at 2.0 IPD, a shorter neck and brows on the portrait's line.

The fit exposed two faults. Shortening the neck dropped the head by about 1 cm, and my guide strands were attached to the old head position. Moving each root to the nearest scalp point slid the side guides sideways, so the hair crossed the forehead. Each kept guide now moves by the head's own vertex moves, so the hair travels with the head. A strand rooted near the part also blended guides heading left and heading right, whose mean pointed straight down through the head and made a sheet of hair over the neck. A child now blends only guides that head the same way as its nearest guide, and the strand islands in front of the neck fell from 100 to 3.

## Results

The front-view fit ended inside tolerance on every measure. A pass over the part, lips, skin and lashes brought the region measures close to the portrait (render against portrait): cheek hue 16.6 against 16.5, forehead hue 20.5 against 20.1, lips luma 0.505 against 0.504, cheek detail at 1 pixel 0.013 against 0.013. The forehead's detail now overshoots, and the cheek is 0.03 darker than the portrait. The character cost at 1440p is 1.92 ms close up, 0.55 ms at 3 m and 0.32 ms at 6 m, against budgets of 2.5 and 0.6 ms.

The reference look is not reached. Next to the portrait the eyes still look narrower and more deep-set, the lower face is long with a narrow jaw under a broad cheek, the nose is long and narrow, and the hair cards are visible at the crown and sides.

Two lessons apply beyond this character. When I suspect geometry, I look at the built mesh in Blender before blaming the renderer. And when one offset appears in every region, I test the obvious cause before accepting it: neutral light moved the hue by 0.4 degrees, so the yellow was in my albedos.
