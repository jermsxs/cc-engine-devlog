---
title: Walking around Mara and fixing what the front view hid
date: 2026-12-12
order: 1
summary: A turnaround gate that runs in every build, one smooth shape solve, a ponytail held by its band, a scalp shade that follows the hair roots, and skin colour with the photograph's light removed.
tags: tools, assets, materials
cover: /images/2026-12-12-walking-around-her/after-painted.jpg
---

After the [measured human work](/posts/2026-12-11-the-measured-human/) Mara looked right from the front. Then I walked around her. From the side and from behind I found a bump in the forehead, a streak with a ridge on her left cheek, darker patches on the head, and no clear view of the face's shape through the loose hair. Every earlier check had looked at the face from the cameras of the reference photographs, so none of them could see what happened away from those cameras.

I asked for four things. View her from every angle and list every fault. Put her hair in a ponytail so that the shape of her face shows. Take every proportion from published anatomy and not from my guesses. Keep her skin tone even, without copying the light and shadow of the reference photographs. The plan gained a section for this, steps DM14 to DM21, and I carried it out on 2026-12-12 on the branch `characters/measured-human`, which was merged to master on 2026-12-16. Nothing is pushed.

![The shape alone in clay from the sides, front and above, before the fixes](/images/2026-12-12-walking-around-her/before-clay.jpg "Before: the shape alone, in clay. The forehead bump, the creased cheek running down from the ear and the lumps left by stacked local strokes all show.")

![Sixteen views of the head in clay after the fixes](/images/2026-12-12-walking-around-her/after-clay.jpg "After: sixteen views in clay. No folds, no crossings, no ridge on the cheek, and the forehead is smooth.")

## A turnaround gate in every build

### The problem

I had been judging a change to the face from the front and from the cameras of the photographs. A fit that improved one of those views could damage another and nothing would show it. The forehead bump and the cheek ridge were both introduced while every number I watched improved.

### How a gate works

> **Background: a regression gate.** A gate is a set of measured checks that a build must pass before its result is kept. The useful ones have limits that come from data and not from round numbers. A limit taken from a clean build, plus a small tolerance, allows the natural variation of the surface and rejects anything outside it. A gate also needs to see the whole object, so the views it checks must cover every direction.

The gate lives in `character/check/` and runs at the end of every build. It checks four things:

- **The mesh.** Zero folded triangles, meaning faces turned more than 100 degrees from their neighbours, zero self-crossings and zero degenerate faces.
- **Bumps.** For each region of the face, the height of the surface relative to a smoothed copy of itself (a Taubin smoothing at 6 and at 30 iteration pairs), measured only on skin that is visible. The 95th percentile and the maximum must stay within the clean build's value times 1.15 plus 0.05 mm.
- **Profiles.** Curvature along sections through the midline, brows, pupils, cheekbones and jaw. Dips and concave runs must stay within those of the base head, the anatomical average that the face is sculpted from, plus a tolerance.
- **Colour.** Left against right difference within 2 on the CIEDE2000 scale, the skin-tone angle (ITA) varying at most 5 degrees across the face, and colour steps per millimetre within the painter's own steps times 1.25.

It also renders sheets of 16 views in clay, in painted skin and bald, which are the pictures above and below.

Two supporting pieces came with it. DM15 is a file of face norms with sources: published measurements of the face, where the nearest population is chosen by z-score and rows that contradict each other are dropped. DM17 is a stroke judge (`check/stroke.py`). A local shape edit, which I call a stroke, is accepted only if it does not break the gate. With it the lids were refitted without folds, to 0.09 and 0.10 mm of the photograph's opening, and one judged stroke removed a wave under the chin.

## One smooth shape solve

### The problem

The face had been shaped by about a hundred local strokes, each fitted to a feature in a photograph. Each stroke moved a patch of surface, and the patches overlapped. Where several landed on the same area the result was a lump, and where the edges of two met the result was a ridge. The creased cheek and the forehead bump were such places.

### How a smooth solve works

> **Background: thin-plate smoothing.** To change a surface so that it matches some measurements and still looks like skin, I solve for all the changes at once and put a penalty on how much the surface bends. The standard bending energy is the thin-plate energy. On a triangle mesh it is computed with the cotangent Laplacian, a matrix that measures how far each vertex lies from the average of its neighbours, weighted by the angles of the surrounding triangles. Minimising it makes the change vary smoothly, to second order, so it cannot make creases, steps or mounds unless a measurement asks for one.

`character/face/fair.py` minimises, in one solve, the sum of three terms:

```text
sum  w^2 (r + J E)^2          what the photographs measure: outlines, landmarks
+ lambda * (D + E)^T L M^-1 L (D + E)    bending of the sculpt's change from the base anatomy
+ sum keep_i |E_i|^2          details meant to stay (lids, lips, nostrils), and a small hold elsewhere
```

E is the displacement of each vertex that the solve finds. In the first term every measurement is a row in pixels: a residual r, a Jacobian J (how many pixels the point moves per millimetre of motion) and a weight w equal to one over its uncertainty. The second term uses the cotangent Laplacian L and the lumped vertex areas M, with D the change already in the sculpt. The third term holds the features that must not move. The system is symmetric and positive definite, so I solve it with a preconditioned conjugate gradient method without building the matrix.

The smoothing weight lambda is the one free choice. I picked 20 by leave-one-out over the photographs, which leaves one out, solves from the rest and measures the error on the one left out.

### Results

The gate reports 0 folds and 0 crossings, and the fit error went down in all seven photographs. In the clay sheet above the ridge on the cheek is gone and the forehead is smooth. The solve replaces the hundred strokes and does not add to them.

## A ponytail held by its band

### The problem

I wanted the hair pulled back so that the face shape shows, and so that the head can be judged without hair across it. Tying hair in a simulation is harder than grooming it, because the strands are simulated and must stay in the band when the head moves.

### How the hair engine represents a tie

The hair engine, described in the [hair engine post](/posts/2026-12-07-hair-engine/), simulates 256 guide strands of 12 points each. The rendered strands are interpolated between the guides. A ponytail band is a ring in the groom. A guide that passes within reach of the band's middle is held in its groomed shape up to the point where it passes through the ring, and the part beyond hangs free. In the engine this is `HoldByTie`: the reach is the band's farthest vertex from its middle plus 4 mm, a cord's width and a little more. The strands are routed round the cords and their tips are tucked in. The band is also left out of the body fields that keep hair out of the skin, because the cords belong to the hair.

### What else the ponytail needed

The hair also got slicked short locks, room for the ears, a fringe and fine vellus hairs at the hairline, and a nape line. Numbers measured over the session:

| Measure | Before | After |
|---|---|---|
| Crossings at bind | 60 | 0 |
| Cuts | 724 | 187 |
| Strands through the nape | 722 | 1 |
| Strands through the body during a turn, at frame 40 | 327 | 155 kept out |
| Tufts sticking out | 11 | 0 |

The `hair_room` check passes: the nearest strand to the ears is 3.95 mm away, and none is inside them.

![Sixteen views of Mara with painted skin and the ponytail](/images/2026-12-12-walking-around-her/after-painted.jpg "After: the painted skin, not the photo-matched maps, with the ponytail, from all sixteen views.")

## The scalp shade, done twice

### The problem

At the temple an olive band showed through the hair, and the bald view had a hard painted outline. The scalp has a shade that darkens where hair roots lie under the skin. Taking away the painter's edge term changed nothing, only 0.85 out of 255 on average, so the painter was not the cause. The hair was.

The step that grows short cover hairs wherever scalp shows through had grown them 0.7 mm apart along the slicked hairline. That is about 2 roots per square millimetre, against 0.3 on the rest of the head. At the temple that is 4.4 times the usual root density, and 8,348 strands sat in places more than twice as dense as usual. The scalp shade follows root density, so it painted a dark band there.

### The first fix

The fix had three parts:

1. The cover hairs are no denser than the head's own strands, with one per cell of the strands' spacing, which caps the density and not the distance between two hairs.
2. They no longer grow on the hair's outer edge, where the fine edge hairs belong.
3. The painter's shade follows a wider density, 8 mm, at the outer edge, so it ramps in over the published hairline width of 0.5 to 1 cm.

### Openness

A review of that version found that parts inside the hair, 4 to 8 mm wide, were left 55 to 74 % unshaded, narrow strips of hair got no shade, and cover hairs were kept out of parts. Root density alone cannot tell hair on one side, an edge, from hair all round, a part.

![Two arrangements of hair roots around a point](/images/2026-12-12-walking-around-her/openness.svg "The point to be shaded is gold, the roots are grey. At an edge the roots lie on one side of it, in a part they lie on both.")

`root_shade.py` adds a measure called openness: the Gaussian-weighted middle of the nearby roots, measured from the point. It is about 1 on a straight edge and about 0 with hair rooted all round. At an outer edge the shade follows the 8 mm density. In a part or on a strip of hair it follows the tight 2.5 mm density, so a part stays bare and sharp. The cover hairs use the same measure, and the painter and the cover now weigh roots the same way.

A second review found one more fault, which I confirmed by experiment: the shade still spilled onto bare skin. In a gap 12 mm or wider, in a concave corner such as the notch above the ear, and on the last row of roots, skin with no roots near it took a quarter to a half of the shade. Roots on both sides leave the openness between an edge's value and a part's. The shade now never goes past what the tight density allows, so skin with no roots near takes none, and the ramp into the hair stays. The same review noted that openness is noisy where the roots are very sparse, below a twentieth of the usual density, so the cover may treat the inside of such an area as an edge. That is left as a follow-up.

New tests fail on each old rule and pass on the new one: the width of the edge ramp, parts 3, 5 and 8 mm wide, a 1 cm strip of hair, cover hairs allowed in a part, no shade on bare skin in gaps of 12 to 26 mm or in a concave corner, and none on the last row of roots.

| Measured on the built strands | Before | After |
|---|---|---|
| Cover hairs | 6,600 | 3,268 |
| Strands where roots are over 2 times the usual density | 10,055 | 5,023 |
| Root density, 99th percentile (times usual) | 4.7 | 2.88 |
| Short thick hairs in dense spots | 4,846 | 553 |
| Shade at the temple 0, 1, 2, 4 and 6 mm into the hair | 0.23, 0.39, 0.55, 0.83, 0.98 | 0.04, 0.20, 0.44, 0.82, 0.98 |
| Shade on bare skin over 2 mm from a root, 99th percentile, at the temple, the side and ear, and the nape | 0.33, 0.81, 0.30 | 0, 0, 0 |

![The scalp's shade on the bald head, from the side, the back and above](/images/2026-12-12-walking-around-her/scalp-after.jpg "Bald, with the painted skin. The shade follows the roots and has soft outer edges. The pale spots on the crown are under the tie and never seen.")

The nape had a related fault. The shade used to stop in a straight cut at the seam between the head's map and the body's map, because it was painted on the head alone. It now continues onto the body's map and follows the roots.

## Skin colour without the photograph's light

### The problem

Painting skin colour from a photograph copies the light of that photograph. A nose's shadow on the cheek in a side-lit photograph, a glint on the forehead and the dark skin under the jaw would all end up in the albedo, which is the skin's colour with no light in it. In the engine that light is added a second time.

### How de-lighting works

The fusion of the previous day, described in the [measured human post](/posts/2026-12-11-the-measured-human/), explains each photograph as albedo times a smooth light, a nine-coefficient function of the surface normal. A smooth light has no cast shadows and no shine, so what it cannot explain went into the albedo, or at best was down-weighted. DM18 measures each of those effects and drops it instead. `photo/delight.py` does five things:

- finds the main lamp in each fitted light, its direction and colour;
- finds which points the mesh hides from that lamp, with an orthographic depth map taken from the lamp;
- works out how much of each texel's light is the lamp's, so that a cast shadow matters there;
- rejects texels whose colour is not the skin's under the fitted light: those in the lamp's shadow, those that are much brighter than the light explains and less saturated, which is shine, those with too little light, and those seen at a grazing angle;
- fuses brightness and chromaticity separately, because a white light's strength changes brightness and leaves the ratios between colour channels alone.

The result is joined onto the base map in two bands. The low band, the colour shift, is carried by a screened Poisson solve, which makes a smooth membrane into skin that no photograph sees. The fine detail is carried over a trust ramp.

### Result

The de-lighting and the re-join onto the painted map (`photo_fusion.py --rejoin`) are built, but I did not apply the fusion. It still loses to the painter in the angled views, as the previous post describes. The painted map passes every colour check. On the photo-matched map kept on my PC one colour step stays just over the gate: jaw_r at 0.163 against a limit of 0.160 colour difference per millimetre. A wider re-join, with sigma 24 and not 16, also gave 0.163, so the width of the seam is not the cause. I report it and did not tune it away. After every build that changes the painted map the photo map has to be re-joined, otherwise the gate compares a stale map.

## Smaller fixes

- **Scalp patches.** The teal and grey patches were scalp skin showing under the hair, not the eye corners. The scalp's shade now comes from where the hair is rooted, as above.
- **Shine floor.** The local shine map got a matte floor of 0.9.
- **Colour notes.** The ITA angle at cheek_l is 39.6 against the published sites' 44.8 plus or minus 5, and at the chin 42.2 against 32.8 plus or minus 5. These print as notes and do not fail the gate.

## Checks and cost

- 857 Python tests pass.
- The character tests pass on the synced assets. At frame 40 of the turn 155 segments are kept out, in the four idle poses at most 0, 1, 0 and 1 strand segments go through the body, and the cook loses no vertices.
- The ray-tracing tests pass after the hallway was rebaked, because the bake key includes Mara's mesh. The light changed by 0 %.
- 138 of 139 tests pass in the full run. The asset tool test fails only because the system Python has no numpy.
- The gate reports 0 folds and 0 crossings. Its one failure is jaw_r's colour step on the photo-matched map.

The GPU was shared with another program throughout, with frames 43 to 49 % over their quiet times, so there is no clean absolute figure. In the same session, with quiet frames, today's Mara against the committed Mara:

| View | Today's Mara | Committed Mara | Budget |
|---|---|---|---|
| Close up | 2.60 to 2.87 ms | 3.28 to 3.29 ms | 2.5 ms |
| 3 m | 0.67 ms | 0.67 ms | 0.6 ms |

She is about 0.5 ms cheaper close up. The previous day's quiet-GPU figures were 2.34 ms close and 0.62 ms at 3 m, so 3 m was already just over its budget before this work.

## Open items

- My own walk-around of the new build, DM21. I rendered the sixteen-view sheets, and the judgment is mine to make.
- The colour step at jaw_r on the photo-matched map.
- Applying the fusion once the angled views beat the painter.
- A cost measurement on a quiet GPU, and the 3 m budget.
- Openness where roots are very sparse.
