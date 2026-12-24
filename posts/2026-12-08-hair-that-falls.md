---
title: Making hair hang: a body distance field and a settle solver
date: 2026-12-08
order: 1
summary: Mara's hair read as a wig because nothing made it fall. I built a body distance field and a settle solver, and measures that need no photograph.
topics: hair
cover: /images/2026-12-08-hair-that-falls/fall-front.jpg
---

After three rounds of shaping Mara's hair to the outline of the reference photographs, it still did not fall down neatly. It read as a wig. Each round had improved a number against the photographs, and none had made the hair behave like hair. That told me the method was wrong, not the tuning: a shape fitted to a picture has no reason to hang, rest or pile up the way real hair does.

I stopped fitting hair to photographs and set out to build a general hair engine, one that makes hair hang from physics and can serve later characters. This post covers the diagnosis, the research that shaped the solver, and the first working version. The earlier posts on this character are [the character tool post](/posts/2026-12-02-character-tool/) and [the first hair engine post](/posts/2026-12-07-hair-engine/).

> **In short**
>
> - **Goal:** hair that hangs under gravity and rests on the head and shoulders, judged by measures that need no photograph.
> - **Approach:** represent the body as a signed distance field, then let each strand settle onto it with a position-based solver and a push between neighbouring hairs.
> - **What worked:** free hair now hangs 3.1° off straight down instead of 18.0°, and no lock path is cut at a shoulder.
> - **What did not:** an unclosed head let the field read the inside as outside, and three solver settings left the hair either unsettled or straight over the face.
> - **Result:** the hair hangs and lies on the shoulders, but it is straight and cut to one blunt line.

![Mara's hair after the settle, front view](/images/2026-12-08-hair-that-falls/fall-front.jpg "After the settle: the hair hangs from the part and lies on the shoulders.")

## Why it read as a wig

I measured the strand file before reading anything. Of Mara's 22,473 strands:

| Fault | Measure |
|---|---|
| No depth | Hair near the body spreads over only 22 mm, as thin sheets |
| Hair does not lie on the body | Below the roots, hair within 3 cm of the body lies a median 18 mm off it |
| Unsupported hair does not hang | Hair 2 cm or more off the body runs a median 18° off straight down |
| Paths are cut, not draped | 811 lock paths are cut where they would jump a shoulder |

The causes were in how the hair was made. Its shape came from 97 guides fitted to photographs and pushed out of the body by geometry, so gravity had no part in it. The runtime physics did no better: every simulated point, tips included, was sprung to a fixed place in the head's frame, so it held a pose and could not let hair hang.

## What decides how long hair falls

Studio tools treat falling hair as a simulation run once to find a rest shape, then frozen. Artists shape the hair near the head by hand and let the simulation drop the rest. I used the same order: the first part of each lock keeps its styled shape, and the remainder falls.

For a real hair, 79 µm thick and weighing about 65 µg per centimetre, bending stiffness balances its own weight over about 5 cm. I derived these figures from fibre data, so they are not a single published number. A 40 to 60 cm strand is therefore ruled by gravity, not stiffness. Three things decide its shape: the angle at which it leaves the scalp, what it rests on, and the pressure of the hair around it. A solver that spends its effort on bending stiffness would be solving the wrong problem.

Depth comes from the third item. Hairs cannot pass through each other, so where many are packed they push each other apart. Published methods add a force where hair is denser than a target. For loose long hair that gives a sheet 4 to 10 mm thick per layer, a figure I derived from fibre counts.

## The body as a field of signed distances

Hair lying on a body needs one question answered thousands of times per step: how far is this point from the skin, and which way is out? Asking a triangle mesh means a nearest-triangle search per point. A signed distance field answers with a lookup.

> **Background: signed distance fields.** A field is a 3D grid. Each cell stores the distance to the nearest surface, negative inside the body and positive outside. The gradient of that distance points out of the body, so the same grid also tells a point which way to move to leave it. A value between cells is read by trilinear interpolation.

I build the field once from the triangles of skin and clothes. The cells are 4 mm. The steps are:

1. Sample the surface more finely than the cells, at 1 mm.
2. Give every cell its nearest sample by passing samples between neighbouring cells until nothing changes, in the manner of a jump flood. The distance is then to a point on the surface, not to a cell middle.
3. Find the outside by flooding from the grid's walls: every cell the flood reaches without crossing the surface is outside. The bottom layer is treated as shut, because the body is cut off at the waist.
4. A cell that holds surface takes its side from the surface's own normal.

The result is cached under a hash of the triangles, so a changed body never reads an old file.

### The hollow field

The first settled build looked right, but the engine's own hair test failed: 511 of 3,072 guide points were up to 9 cm under the skin. The cause was step 3. A head's skin is open at the eyes and the mouth, the flood went in through them, and the whole inside of the head and torso read as outside. A sixth of the settled hair had fallen into the body, where no render shows it, and my "hair inside the body" measure could not see the problem, because most of the inside did not count as inside.

![A closed skin with one opening, and a point outside and a point inside](/images/2026-12-08-hair-that-falls/body-field.svg "A signed distance field needs the inside to be told from the outside, and an opening in the skin can break that.")

I now find the outside past a shell 16 mm thick, which closes holes up to 3 cm wide, and then let the outside back in up to the surface. A test builds a sphere with a hole in it and requires that its middle reads as inside; without the fix it read as 5 cm outside.

## The settle solver

Hair is a chain of points joined by segments, and position-based dynamics is the usual way to simulate it. Each step moves every point by its velocity and by gravity, then applies constraints that push the points back to positions that satisfy them. Velocity is recomputed from where each point ends up. The constraints are length, bending, collision and friction. They interact, so one pass leaves residual error and solvers repeat the length pass.

My solver is plain numpy with no Blender in it, so it can be tested alone. Strands are chains of 1.5 cm segments. Each step does the following:

1. **Forces.** Gravity moves each point down by `g * dt^2`, 0.0027 m per step at 60 steps a second, and 70 percent of the speed is kept. The root stays with its styled shape, fading out over the first 40 percent of the lock's length.
2. **Length.** Each segment takes its length back, with alternate segments corrected at once and then a single pass from the root down to make lengths exact.
3. **Bending.** A joint whose two neighbours have closed to less than 98 percent of two segment lengths apart, about 23° a joint, is opened.
4. **Collision and friction.** A point under the skin by more than 1.5 mm is put back on it along the field's outward direction. What it slid along the surface in the meantime is reduced by friction times how hard it was pressed in. Hair stays put on a gentle slope and slides off a steep one; the friction coefficient is 0.5.

### Hair pushes hair

Without a push between hairs, every strand finds the same lowest path and a head of hair settles into one sheet 1.5 mm off the skin. That is the thin hair I measured. I count how much hair passes through each 12 mm cell of a grid, at points and at segment middles, each shared among the eight nearest cells so the count has no steps as hair moves. Where more strands pass through a cell than it has room for (12), the excess pushes hair down its own slope, up to 2 mm a step. The inside of the body counts as full. Without that, hair lying on skin is pushed into the skin as much as away from it, and a lock stays a sheet.

## What did not work

- **Recomputing the push every step.** The hair never came to rest, because hair that moves changes the push on all the hair around it. The push is now held for 30 steps while the hair finds its rest, then brought up to date by three tenths.
- **Keeping only the first 3 cm of the styled shape.** All the hair fell straight over her face.
- **Judging rest by speed in one step.** Points held between the body and their neighbours tremble a tenth of a millimetre a step and go nowhere, so the settle ran all 600 steps. Rest is now judged by how far the hair travelled in 30 steps, and it ends when 99 percent of the points move at under 2 mm a second.

![The settle run with only the first 3 cm of the styled shape held](/images/2026-12-08-hair-that-falls/fall-unstyled-front.jpg "With only the first 3 cm of the styled shape held, the hair falls straight over the face.")

One limit came from the old runtime solver. Its own field has 1 cm cells, so hair resting 1.5 mm off the body lies inside its collision margin. The solver pushed it out every frame, the groom pulled it back, and the hair never went to sleep. Mara's locks therefore rest 5 mm off the body for now. That is a stand-off for the old solver, not a property of hair, and rebuilding the solver should remove it.

## Measures that need no photograph

The distance field gives the hair measures that do not depend on a picture:

- **inside:** the share of points more than 1 mm under skin or clothes;
- **hangDeg:** for hair that nothing holds up (2 cm or more off the body and past 10 cm from its root), the median angle from straight down;
- **restMm:** for hair below the roots and within 3 cm of the body, the median distance from the body;
- **depthMm:** the spread of that hair off the body, between the 10th and 90th percentile;
- **backOverFront:** the median length of strands rooted on the back half of the scalp over the front half.

## Results

| Measure | Before | After |
|---|---|---|
| Free hair off straight down | 18.0° | 3.1° |
| Hair near the body lies off it | 18.1 mm | 6.3 mm (5 mm is the stand-off) |
| Lock paths cut at a jump over a shoulder | 811 | 0 |
| Strands crossing their neighbours | 2.1 % | 0.9 % |
| Kinks, 99th percentile turn (limit 20°) | 17.1° | 14.0° |
| Blunt ends (limit 0.04) | 0.024 | 0.058 |
| Strand triangles (budget 1,000,000) | 963,754 | 772,530 |

The settle takes 391 steps to come to rest, about a minute in the builder. The clothes now count as body for the hair, which was not the case before.

Blunt ends are past their limit, because locks are now cut to their length and before, the body cut them unevenly. The hair hangs, but it is straight, with even lengths. The shape near the root still comes from guides that were fitted to photographs, and I have only judged still renders, not the hair in motion. The frame cost was not measured again; the strand triangles fell, so it should not have risen.

![Mara's hair after the settle, three-quarter view](/images/2026-12-08-hair-that-falls/fall-threequarter.jpg "Three-quarter view: the lengths are even and the hair hangs straight, with some stray hairs at the right edge.")
