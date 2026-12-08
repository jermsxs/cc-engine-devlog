---
title: Fitting the face to a reference and fixing hair cards that crumpled
date: 2026-12-03
order: 3
summary: Heavier lids and eye makeup, a tapered jaw, a front-view reference fit for lids and brows, and the hair cards that crumpled because their frame was built from the wrong direction.
tags: assets, materials, tools
cover: /images/2026-12-03-reference-fit-and-hanging-hair/dp20-hair-flat.jpg
---

By the end of the first part of the day (the [review kit and tone curve](/posts/2026-12-03-review-kit-and-tone-curve/) and the [closed photoreal plan](/posts/2026-12-03-photoreal-plan-closed/)) every step of the photoreal plan was marked done, and Mara still did not look like the reference portrait. I use one close-up photograph as the target for her face, her colour and her hair. It stays in a local folder and is never committed. Compared with it, her eyes were too wide open, her skin was yellow-peach where the portrait is warm tan, and the hair at both sides of her face broke into saw-tooth steps.

This post covers the next stretch of that day: heavier lids with eye makeup, a colour correction that moved the albedo and not the light, the hair bug, a tapered jaw, a front-view fit of the lids and brows against the portrait, and a night pass on the part of the hair, the lips, the skin detail and the lashes. The character tool and the first look-development passes are described in the posts on the [character tool](/posts/2026-12-02-character-tool/) and the [Character panel and face](/posts/2026-12-02-character-panel-and-face/). All of this work is on the branch `characters/photoreal`. It is not merged to master and not pushed.

I show only my own renders here. Where I compare against the portrait I give numbers and describe the difference in words.

## Heavier lids and eye makeup

The portrait's eyes sit under heavy lids with dark lashes. Mara's were wide open. I added two skin fields:

- `skin.lidFold` (default 1) sets how deep the upper lid's crease is and how far the fold above it overhangs.
- `skin.eyeMakeup` (0 to 2) paints a soft brown lid shade toward the outer corner, a darker lash line and mascara. Mascara gives up to 40 percent more upper lashes, thicker and gathered toward their tips.

Mara has `eyeMakeup` 0.7 at this point. The heavy-lidded look itself comes from the held expression and not from the mesh: the `lookdev_window` scene now holds `eyeBlink` at 0.35 and a squint at 0.2, so the lids cover the top of the iris as they do in the portrait. A later pass in the day lowered both, because blink and squint stacked on top of the fitted lids made her look sleepy.

> **Background: eyelid and lash geometry.** An eyelid is a thin fold of skin that slides over the eyeball. Three parts matter for a render. The lid margin is the rounded rim where the lid meets the eye; it carries the wet line and the lashes. The crease (the fold) is the line above it where the skin tucks when the eye opens; it makes the shadowed band that gives an eye its depth. The lid must also keep a small, even gap from the eyeball surface: if the margin moves without the eyeball, the lid either cuts into the eye or floats off it.
>
> Lashes are the hard part to render. A real upper lash is a curved hair about 10 mm long that leaves the lid toward the viewer and then turns up. A lower lash is shorter and turns down. In a real-time character, lashes are usually flat cards, each with a texture (an atlas) of drawn lash strokes and an alpha mask. The strokes have to be thin compared with the pixels they land on, or they merge into a brown band.

I build lashes as cards with a procedural atlas, and the texture resolution mattered more than I expected, as described below.

## Colour: the yellow was in the albedo, not the light

Every region I measured read 5 to 9 degrees too yellow in hue: skin, eyes and hair alike. A common offset suggests a common cause, and the obvious candidate was the warm key light. I tested it before changing anything. Setting the key and the fill to near-neutral colours moved the hue by only 0.4 degrees. The light was not responsible, so I put it back and changed the albedos:

- skin tone [0.6, 0.335, 0.245] to [0.6, 0.31, 0.235] and redness 0.3 to 0.22;
- lips [0.28, 0.08, 0.07] to [0.24, 0.06, 0.06], with lip roughness 0.22 to 0.16;
- hair [0.085, 0.062, 0.052] to [0.07, 0.05, 0.045].

The numbers I compare are the median hue, saturation and luma of fixed regions of the render against the same regions of the portrait, both read under the same tone curve (described in the [review kit and tone curve post](/posts/2026-12-03-review-kit-and-tone-curve/)). After the change the lips and hair matched within a few hundredths. The forehead stayed the least saturated region (0.241 against 0.289), and the cheek's hue, which had matched, moved to 19.0 degrees against the portrait's 16.5.

## Why the side hair crumpled

At 85 mm and close up, the side locks showed groups of parallel hairs that jogged sideways together in stair steps, like a saw blade. The hair was the largest visible gap, so I looked for the cause properly before changing anything.

> **Background: hair cards.** Rendering a hundred thousand individual hairs is expensive, so most game characters use hair cards. A card is a thin ribbon of polygons, usually a strip of a few rows, that carries a texture of many drawn hairs with an alpha mask. Hair is built from layers of overlapping cards, each one following the flow of a group of strands. The cost is the card count, not the hair count.
>
> A card is more than a path. Each row of the ribbon needs a frame: a point on the hair's centre line, the direction along the hair, and the direction across it that sets the ribbon's width. The across direction has to be square to the along direction, and it has to be chosen so that the card lies on its layer of hair, flat against the head, and not edge-on to it. The usual rule is that the across direction is perpendicular to both the hair's flow and the head's outward direction at that point. If the outward direction is wrong, the across direction is wrong, and the ribbon twists.

### Ruling out the paths and the skinning

My builder grows hair in two steps. It simulates strand paths from guide strands, then fits cards to clusters of those paths (`groom.fit_card`, the idea of converting strands to cards). The first suspect was the paths. I probed the built `mara.blend` and printed the turn angle at every joint of every card and strand. Only 0.8 percent of card joints turned more than 30 degrees, and the strands' sharp turns sat at their crown roots, not at the sides. The paths were fine.

Skinning was the next suspect, and it was easy to rule out: the hair is weighted rigidly to the head, so nothing bends it differently from row to row.

### Looking at the mesh instead of the render

A Blender workbench render of the same built mesh, with flat lighting and no engine shading, settled it in a minute. The side cards were folded and twisted like crushed paper.

![The side cards in a flat Blender render, before the fix](/images/2026-12-03-reference-fit-and-hanging-hair/dp20-blender-cards-before.jpg "Blender workbench render of the built mesh before the fix: the cards at both sides of the face are folded and twisted.")

`fit_card` builds each row's frame from an outward function I pass in. For the head that function was `scalp_outward`, which returned the direction away from the nearest point of the whole body. That works over the scalp. For a card hanging past the jaw or over a shoulder, the nearest body point is the jaw line, the neck or the top of a shoulder, and the normal there points up. A hanging card runs down. So the outward direction was parallel to the card's own direction, and the across direction, which is square to both, was a cross product of two nearly parallel vectors. It was undefined, and it flipped from one row to the next.

![Two side views of a card hanging next to a body. On the left the outward direction points up, along the card. On the right it points horizontally out from the neck axis.](/images/2026-12-03-reference-fit-and-hanging-hair/card-frame.svg "The outward direction used to build a hanging card: pointing up along the card before the fix, and horizontally out from the neck after it.")

### The fix

Over the 6 cm below the eyes, the outward direction now blends from the nearest-point direction to a horizontal direction pointing out from the neck's axis. The blend weight is `(eye_z - z) / 0.06`, clamped to 0 to 1. A horizontal outward direction is square to hanging hair at every row and turns smoothly around the head. The cap and flyaway cards, which computed the same nearest-point direction inline, now use the same function.

My first guess had been two smoothing passes on the strand paths after the push off the body. They remove the small kinks that the push creates, so they stay in, but they were not the cause. I note that because the probe, not the guess, found the real problem.

![The side cards in a flat Blender render, after the fix](/images/2026-12-03-reference-fit-and-hanging-hair/dp20-blender-cards-after.jpg "The same Blender view after the fix: the side cards hang as flat ribbons.")

In the engine, in photo mode at 85 mm on the `lookdev_window` scene:

![Mara's side hair before the fix](/images/2026-12-03-reference-fit-and-hanging-hair/dp20-hair-crumpled.jpg "Before: groups of hairs at both sides of the face jog sideways in saw-tooth steps.")

![Mara's side hair after the fix](/images/2026-12-03-reference-fit-and-hanging-hair/dp20-hair-flat.jpg "After: the side hair hangs straight round the neck.")

I rebuilt I rebuilt Ruth, my second test character, with the same code. Her short curly hair reads as chaotic cards both before and after, so there is no regression and no fix. Her curl is cut at 2 cm segments, which makes zigzag cards, and I left that open.

## The jaw: clay first, then the engine

After the hair fix the face was the largest gap, and Mara read as a doll: a rounded U-shaped jaw, a long chin, small almond eyes under high arched brows and a long, pinched nose. The portrait narrows from high cheekbones to a small chin, with larger eyes under a heavy lid and low, straight brows.

A full character build takes four minutes, and shape changes are easy to overshoot, so I checked each one in about 30 seconds first. `build_character.py --stage sculpt-base` writes only the shaped head, and a Blender workbench clay render of it goes next to the previous one. Clay shows form without skin shading or a light that can hide a problem.

In that view her width at mouth level was already about 1.55 eye spacings against the portrait's 1.57, so the doll look was not width. It was the outline and the vertical proportions. In units of the distance between the pupils (the interpupillary distance, IPD), eyes to mouth measured 1.12 against 1.03, and mouth to chin 0.71 against 0.52. The chin was far too long.

I changed these MakeHuman face targets:

| Target | Before | After |
|---|---|---|
| `chin-width-decr` | 0.4 | 0.7 |
| `head-invertedtriangular` | none | 0.35 |
| `chin-height` | +0.085 | -0.5 |
| `chin-prognathism-incr` | 0.253 | 0.35 |
| `nose-scale-vert-decr` | none | 0.35 |
| `eye-scale-incr` | 0.75 | 1.0 |
| `eye-height2-decr` | 0.6 | 0.25 |
| `mouth-scale-horiz-incr` | 0.15 | 0.4 |

The mouth change compensates for the narrower jaw, which had narrowed the mouth. I also sculpted a hollow under the cheekbones and moved the jaw and brow regions.

The first full build overshot: the face looked gaunt and long, the mouth narrowed to 39.9 mm and the concave jaw caught a bright ridge in the engine's lighting. Clay had hidden that ridge, so clay shows structure but cannot replace the engine's light for judging a surface. I eased the values back to the table. The jaw then measured 79.4 mm (a z-score of -2.2 against human averages, narrow by design) and the mouth came back to 43.4 mm.

## The brows and the cheek

The spec defaults include `eyebrows/eyebrows-angle-up` 0.2 and a character's spec merges over the defaults, so Mara had inherited an arch without anyone choosing it. I set it to 0 and added a slight downward angle. I raised the makeup `highlighter` from 0.8 to 1.3 so the cheekbones catch more of the key, and lowered `oiliness` from 0.8 to 0.5 so less white specular washes out the forehead's colour. The gains were small, and I noted that spec values had mostly run out: what was left was in the shading.

## The reference fit

The next step began with a plain judgement: the face looked distorted and did not match the portrait's structure, so I needed a strong tool for fitting it. The tool is a loop that turns measurements into spec changes.

> **Background: fitting to a reference.** To fit a model to a photograph, the photograph must become numbers. The standard approach is to find landmarks, such as pupil centres and eyelid edges, and to express every distance in a unit that does not depend on the photo's size or the camera. I use the interpupillary distance as that unit. The same landmarks are measured on a render of the model from a matching camera. The difference per measure, divided by a tolerance, gives a z-score. A fit step then moves the model's parameters in the direction that reduces the largest errors, and the loop repeats until every measure is inside its tolerance. Two things limit this. Measures can only correct what they measure, so a face can be exact at the landmarks and still look wrong between them. And a render and a photograph have to be aligned the same way every time, or the numbers shift with the framing and not with the face.

### The measures

`face_check.py` runs the face stage of the builder and prints every front-view measure against the portrait with its tolerance, z-scores and an rms. With `--image` it also renders orthographic clay views at 0, 35 and 80 degrees and an overlay of clay edges on the reference. It takes about 36 seconds.

The eye measures now come from the visible lid edge and not from a mesh vertex position. The lid fit (`face_warp.lid_shape`, `lid_measures`, `lid_moves`) then does two things. It moves 14 points per lid toward the portrait's lid heights, and then it slides the points over the eyeball surface so that the lid keeps its distance from it. The second step is the geometric constraint from the background above: without it, a lid that moves up also moves away from the eye and opens a gap.

The brow works the same way. `skin.browLine` stores the middle of the brow as points in millimetres, out from the eye's centre and above it, read off the portrait. The brow cards and the painted brow both follow that line.

### What the spec changed to

The fit and my own judgement produced these spec values, all set through MCP `character_set`:

- lids fitted at 0.036 IPD (upper) and 0.103 IPD (lower) below the pupils;
- cheeks 2.0 IPD;
- a shorter neck, `neck-scale-vert-decr` 0.4;
- brows on the portrait's line at 0.62 thickness;
- lips lighter, `eyeMakeup` 0.45 to 0.3 and sclera 0.49;
- the held expression neutral in the lookdev scene.

![Eye close-up before and after the reference fit](/images/2026-12-03-reference-fit-and-hanging-hair/dp23-refit-eye.jpg "Left: before the reference fit. Right: after, with the lid on the fitted line, a thinner brow on its own line and a lighter lash band.")

### Two problems the fit uncovered

The fit shortened the neck, and the head dropped by about 1 cm. That exposed two faults in the hair.

First, the hair's guide strands were attached to the old head position. My code moved each guide's root to the nearest scalp point, and for the side guides that slid them sideways. The hair grown from them then crossed the forehead. The fix is `groom.carry_guides`: each kept guide now moves by the head's own vertex moves, because the groom file's head is the body's mesh. The hair travels with the head, as it would if it were glued on.

Second, a strand rooted near the part blended guides heading left and heading right. Their mean pointed straight down through the head and out under the chin, which made a sheet of hair over the front of the neck. The part line in the spec (`x = 0.04 × part`) is not where the combed guides actually split. `groom.agreeing` now lets a child blend only guides that head the same way as its nearest guide. The number of strand islands in front of the neck fell from 100 to 3.

Three smaller fixes came out of the same session. The eye rims no longer scatter light, because the darkened skin at the lash line scattered into a saturated red all round the open eye. The skin's oil lobe is tighter (0.4 of the roughness, 20 percent of the energy), so its sheen breaks up at the pores. And the review's region boxes, which were fixed in the frame, now follow the pupils, because they had slid off the face when the head dropped.

The front-view fit ended inside tolerance on every measure, with an rms of about 0.01 IPD.

## The night pass: part, lips, skin and lashes

With the structure fitted, four visible gaps were left: a bare notch of forehead under the part, a lower lip that overhung a crisp crease, skin with half the portrait's fine detail and an orange cast, and lashes that read as a brown band of clumps.

**The part.** The notch was forehead skin, not scalp. The hair rooted in front of the part ran sideways at once, at hairline height. I first tried keeping roots near the front instead of squeezing them toward the part. Only a few strands reached the notch, so I reverted that. The cause was in the groom: the guides at the front of the part had been grabbed down over the top of the forehead. One guide now runs 2.4 cm lower with a forward move, so it lies on the forehead and not inside it, and the two guides on her left of the part run 1.7 cm lower. The hair now sweeps from the part over the forehead to the temple, as it does in the portrait.

**The lips.** I sculpted the lips through the sculpt layer with mirrored strokes, checking each set in orthographic clay close-ups at the front, three-quarter and profile before a build. The clay profile showed the lower lip about 2 mm ahead of the upper with a deep undercut, and the undercut was the crisp dark crease in the render. The lower lip went back 3 mm, the upper lip inflated 0.65 mm, and the undercut was filled by 1.2 mm and smoothed.

**The skin.** `pores` and `microDetail` went from 0.6 to 0.85. The tone moved slightly (green 0.295 to 0.288, blue 0.235 to 0.238) and `lipColor` became 0.33 / 0.118 / 0.106.

**The lashes.** At an atlas width of 512 a lash was two texels wide on a 28 mm lid, and the upper lashes smeared into a brown band. At 1024 with the old texel thickness they were half as wide and read light brown. I scaled the stroke thickness to the new atlas and kept the 1024 by 512 size. In the same pass the upper lashes fan out and lengthen toward the outer corner, the lower lashes became 4.5 mm and the lower lash line got stronger.

The measures after the pass, render against portrait:

| Region | Before | After | Portrait |
|---|---|---|---|
| Cheek hue | 18.8 | 16.6 | 16.5 |
| Cheek detail (1 px) | 0.007 | 0.013 | 0.013 |
| Forehead hue | 22.5 | 20.5 | 20.1 |
| Forehead detail | 0.005 | 0.015 | 0.010 |
| Nose hue | 20.0 | 18.1 | 18.0 |
| Lips luma | 0.480 | 0.505 | 0.504 |
| Lips hue | 11.0 | 9.9 | 9.7 |
| Cheek luma | 0.607 | 0.578 | 0.607 |

The forehead's detail now overshoots, and the cheek is 0.03 darker than the portrait.

## Results

The asset-tool tests passed 105 of 105 and `ctest` passed 130 of 130 after rebaking the scenes (0 percent light change). The character cost at 1440p was 1.92 ms close up, 0.55 ms at 3 m and 0.32 ms at 6 m, against a budget of 2.5 ms and 0.6 ms.

The reference look is not reached. Next to the portrait Mara still reads as computer graphics:

- the eyes look narrower and more deep-set;
- the lower face is long and the jaw narrow under a broad cheek;
- the nose is long and narrow;
- the skin is evenly lit, with a strong specular sheet on the forehead;
- the hair cards are visible at the crown and the sides.

Two lessons from this stretch apply beyond this character. When I suspect geometry, I look at the built mesh in Blender before blaming the renderer. And when one offset appears in every region, I test the obvious cause before accepting it: neutral light moved the hue by 0.4 degrees, so the yellow was in my albedos. The next post covers the catchlights, the lips in more detail and a bug that had removed the lamp shadows from every photograph I had taken that day.
