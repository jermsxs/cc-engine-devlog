---
title: Letting hair fall, with a body distance field and a settle solver
date: 2026-12-08
order: 1
summary: I stopped fitting Mara's hair to photographs, researched how production hair is made to fall, and built a body distance field and a settle solver with measures that need no photograph.
tags: tools, animation, assets
cover: /images/2026-12-08-hair-that-falls/fall-front.jpg
---

After three rounds of shaping Mara's hair to the outline of the reference photographs, I looked at the result again and it still did not fall down neatly. It read as a wig. Each round had improved a number against the photographs and none of them had made the hair behave like hair. I decided to stop fitting it to the photographs and to build a general hair engine instead, one that makes hair hang from physics and can be used for future characters. I paused the face work and parked an unfinished lip-colour fit in a git stash. This post covers the research I did first, and the first two steps of the plan, G0 and G1. The earlier posts on this character are the [character tool post](/posts/2026-12-02-character-tool/), the [hair engine post](/posts/2026-12-07-hair-engine/) and the [hair tools post](/posts/2026-12-07-hair-tools-and-root-bugs/). All of this is on the branch `characters/photoreal`, which is not merged and not pushed.

![A projection of Mara's strand points from the side, the front and above](/images/2026-12-08-hair-that-falls/wig-proj.jpg "Strand points below the shoulders, seen from the side, the front and from above. The hair is thin sheets lying on the body.")

## Why it read as a wig

I measured the strand file with tools before reading anything. These are the faults, from Mara's 22,473 strands.

| Fault | Measure |
|---|---|
| No depth | Hair near the body spreads over 22 mm in all, as sheets |
| Hair does not lie on the body | Below the roots, hair within 3 cm of the body lies a median 18 mm off it |
| What nothing holds up does not hang | Hair 2 cm or more off the body runs a median 18 degrees off straight down |
| Paths are cut, not draped | 811 lock paths are cut where they would jump a shoulder |
| Nothing makes it hang | The shape is 97 guides fitted to photographs, pushed out of the body by geometry. Gravity has no part in it |
| The runtime physics holds a pose | Every simulated point, tips included, is sprung to a fixed place in the head's frame |

The first version of this table was wrong in one place. I wrote that the back hair stops at the shoulders. I had front and back swapped. The back third of the scalp grows the longest hair, with a median of 48 cm, and the front third's is 29 cm. I corrected the page the same day. The other rows hold.

The last two rows are the cause. Nothing in the generator makes hair hang, and nothing in the runtime lets it hang either.

## How hair is made to fall in production

I ran three research passes: grooming practice, generating hair without combing every curve by hand, and real-time strand physics. Where a statement below is my inference and not a source's, I say so.

### Settle, then freeze

Studio tools treat falling hair as a simulation that is run once to find a rest shape. Houdini's guide groom has a Settle mode and a Set Rest State operation. Maya's nHair does the same with the head and shoulders as colliders, then takes the settled shape as the start shape. Artists shape the hair near the head by hand and let the simulation drop the rest, keeping the root third stiff.

### What decides how long hair falls

A hair is about 79 µm thick and weighs about 65 µg per centimetre. Its bending stiffness balances its own weight over about 5 cm. A 40 to 60 cm strand is therefore ruled by gravity and not by stiffness. The research pass derived these numbers from fibre data. They are not a single published figure.

That gives three things that decide the shape of long hair:

1. the angle at which it leaves the scalp;
2. what it rests on, which is the head, the shoulders and the back;
3. the pressure of the hair around it.

Stiffness is not on the list. This matters for how I built the solver. A model that spends its effort on bending stiffness is solving the wrong problem for a 50 cm strand.

### Volume is pressure between hairs

Hair has depth because hairs cannot pass through each other. Where many hairs are packed, they push each other apart. Published real-time and offline methods add a force where hair is denser than a target. Petrovic and colleagues (2005) used a grid force toward a target density, and Quaffure (2025) uses a penalty where hair is denser than a target. For loose long hair the result is a sheet 4 to 10 mm thick per layer, a figure the research pass derived from fibre counts and that is not published.

### Real-time solvers

Shipped solvers share a few habits. They restore each segment's bend relative to the segment before it, so a strand keeps its shape locally. They pull toward the groomed pose only near the root, with the pull fading along the strand. They cap the stretch per substep, use a fixed update rate with substeps, and reset on teleport. Capcom's RE4 characters use about 21,000 to 39,000 strands each, about 20,000 on average, with 1 to 5 percent as simulation guides. My 22,000 strands are in range, so strand count is not the problem.

I did not find a published method for how long hair is made to rest on shoulders and a back without passing through. I design and test that part myself.

### A patent in my own solver

While reading, I found US patent 9,785,729, which covers the velocity correction of "follow the leader" hair. My runtime solver, `HairSim.cpp`, uses a correction of that kind. I am not a lawyer and this needs a professional read before anything ships. The plan replaces the correction with ordinary position-based length constraints, which other engines use. I recorded the other patents I found in the research page and noted what I did not read in full.

## The plan

A hairstyle is a scalp description plus physics. The shape should come from where hair grows, which way it leaves the skin, how long it is cut and how it falls. Photographs may check a result, but they should not make it.

| Step | What is built |
|---|---|
| G0 | Measures that need no photograph |
| G1 | A settle solver: chains, constraints, gravity, the body as a distance field, a density push between hairs |
| G2 | Hair grown from a scalp description (regions, a root-direction field, a length per region) |
| G3 | Children and break-up (clumping, length variation, flyaways) |
| G4 | The runtime physics rebuilt without the patented correction |
| G5 | Review all round and measure the cost |

This post covers G0 and G1. I put G4 ahead of G2 afterwards, because the old runtime solver proved to be a limit on G1, as described at the end.

## The body as a field of signed distances

### Why a distance field

Hair that lies on a body needs one question answered thousands of times per step: how far is this point from the skin, and which way is out. Asking that of a triangle mesh means a nearest-triangle search per point. A signed distance field answers it with a lookup. A field is a 3D grid. Each cell stores the distance to the nearest surface, negative inside the body and positive outside. The gradient of that distance points out of the body, so the same grid gives the direction that a point must move to leave it. Reading a value between cells uses trilinear interpolation.

![Diagram of a closed skin with one opening, and a point outside and inside](/images/2026-12-08-hair-that-falls/body-field.svg "A signed distance field needs the inside to be told from the outside. An opening in the skin can break that.")

### How I build it

`body_field.py` builds the field once from the triangles of the skin and the clothes, in numpy, and keeps it in an `.npz` file under a hash of the triangles, so a changed body is never read from an old file. The steps are:

1. Sample the surface more finely than the cells. The cells are 4 mm and the samples are 1 mm apart.
2. Give every cell its nearest sample by passing samples between neighbouring cells until nothing changes. This is the idea of a jump flood. The distance is then to a point on the surface and not to the middle of a cell.
3. Find the outside by flooding from the grid's walls. Every cell that the flood reaches without crossing the surface is outside. The bottom layer is treated as shut, because the body is cut off at the waist and is open there.
4. A cell that holds surface takes its side from the surface's own normal.

Distances are known up to 10 cm from the surface and read as 10 cm beyond that.

### The hollow field

The first settled build looked right, but the engine's own hair test failed, and its print said that 511 of 3,072 guide points were up to 9 cm under the skin.

The cause was in step 3. A head's skin is open at the eyes and the mouth, and the flood went in through them. The whole inside of the head and torso read as outside. Two things followed. A sixth of the settled hair had fallen into the body, where no render shows it. And my "hair inside the body" measure could not see the problem, because most of the inside did not count as inside.

I fixed it by finding the outside past a shell 16 mm thick, which closes holes up to 3 cm wide, and then letting the outside back in up to the surface. A test builds a sphere with a hole in it and asks that its middle reads as inside. Without the fix it reads 5 cm outside. A second precaution lives in the solver: a point moves at most 3 mm in a step, less than the 4 mm cell, so it cannot cross the skin in one step.

## The settle solver

### How strand physics works in general

Hair is simulated as a chain of points joined by segments. Position-based dynamics is the usual choice. In each step every point is moved by its velocity and by gravity, and then a set of constraints moves the points back to positions that satisfy them. Velocity is recomputed from where the point ended up. The constraints in a hair solver are:

- **Length.** Every segment keeps its length. The correction splits the error between the two ends of each segment.
- **Bending.** A joint may not bend more sharply than hair does.
- **Collision.** A point inside the body is moved out along the field's gradient.
- **Friction.** The movement along the surface during that correction is reduced.

Constraints interact, so one pass leaves residual error. Solvers repeat the length pass a few times each step.

### My solver

`hair_settle.py` is plain numpy with no Blender, so it can be tested alone. Strands are chains of 1.5 cm segments. Each step does the following, in this order.

1. **Forces.** Gravity moves each point down by `g * dt^2`, which is 0.0027 m per step at 60 steps a second. The speed left after damping, 70 percent, is kept. The push of hair on hair is added. The root and the first stretch of the hair stay with the shape they were given, because hair is styled at the head and falls from there. In the builder a lock keeps its combed shape at the root, fading out over the first 40 percent of its length, and the rest falls.
2. **Length.** Segments take their length back. Pairs are corrected in two passes, so alternate segments move at the same time, and then a single pass from the root down makes the lengths exact.
3. **Bending.** A joint whose two neighbours have closed to less than 98 percent of two segments apart, about 23 degrees a joint, is opened.
4. **The body pushes back.** A point that is under the skin by more than 1.5 mm is put back on it, along the field's outward direction. What it slid along the surface in the meantime is reduced by friction times how hard it was pressed in. This is Coulomb friction. Hair stays put on a gentle slope and slides off a steep one, and the friction coefficient is 0.5.

### Hair pushes hair

Without a push between hairs, a head of hair settles into a single sheet 1.5 mm off the skin, since every strand finds the same lowest path. That is the thin hair I measured. The push gives it depth.

I count how much hair passes through each 12 mm cell of a grid, at the points and at the middles of segments, each shared among the eight nearest cells so that the count has no steps as hair moves. Where more strands pass through a cell than a cell has room for (12), the excess pushes hair down its own slope, up to 2 mm a step. The body's inside counts as full, as full as the fullest hair beside it. Without that, hair lying on the skin is pushed into the skin as much as away from it, and a lock stays a sheet.

### Three things that did not work

- **Recomputing the push every step.** The hair never came to rest, because hair that moves changes the push on all the hair around it. The push is now held for 30 steps while the hair finds its rest, then brought up to date by three tenths.
- **Keeping only the first 3 cm of the combed shape.** All the hair fell straight over her face, as in the third picture below. Hair is styled at the head and falls from there, which is what the research says artists do.
- **Judging rest by speed in one step.** Points held between the body and their neighbours tremble a tenth of a millimetre a step and go nowhere, so the settle ran all 600 steps. Rest is now judged by how far the hair travelled in 30 steps, and it ends when 99 percent of the points moved at less than 2 mm a second.

### A limit of the old runtime solver

Hair resting 1.5 mm off the body lies inside the runtime solver's collision margin, because its own field has 1 cm cells. The solver pushed it out every frame, the groom pulled it back, and the hair never went to sleep. The engine's test caught it. Mara's locks rest 5 mm off the body for now (`"fall": {"skin": 0.005}`). This is a stand-off for the old solver and not a property of hair. Rebuilding that solver (G4) should bring it back down, which is why G4 moved ahead of G2.

## Measures that need no photograph

The previous way of judging the hair was to compare it with the photographs. The distance field gives measures that do not need them. `hair_check.py` gained:

- **inside**, the share of the hair's points more than 1 mm under the skin or clothes;
- **hangDeg**, for hair that nothing holds up (2 cm or more off the body and past 10 cm from its root), how far from straight down it runs, as a median in degrees;
- **restMm**, for hair below its roots within 3 cm of the body, how far off the body it lies, as a median;
- **depthMm**, the spread of the same hair off the body, between the 10th and 90th percentile;
- **backOverFront**, the median length of strands rooted on the back half of the scalp over that of the front half.

Long hair is ruled by its weight, so hair that is not resting on something should hang. A hangDeg of 18 degrees says the groom does not hang. A restMm of 18 mm says it does not lie on what is under it.

## Results

The builder now runs the settle behind a spec value, `hair.fall`. Locks are no longer cut where they meet the body, and the photographs' hull and `hair.fill` are not used. The clothes count as body for the hair, which was not the case before, where only the skin did. The settle takes 391 steps to come to rest, about a minute in the builder.

| Measure | Before | Now |
|---|---|---|
| Free hair off straight down (hangDeg) | 18.0° | 3.1° |
| Hair near the body lies off it (restMm) | 18.1 mm | 6.3 mm (5 mm is the stand-off) |
| Lock paths cut at a jump over a shoulder | 811 | 0 |
| Strands crossing their neighbours | 2.1 % | 0.9 % |
| Kinks (99th percentile turn, limit 20°) | 17.1° | 14.0° |
| Lone hairs (limit 0.08) | 0.072 | 0.072 |
| Blunt ends (limit 0.04) | 0.024 | 0.058 |
| Strand triangles (budget 1,000,000) | 963,754 | 772,530 |

Blunt ends are past their limit. Locks are now cut to their length, and before the body cut them unevenly. Giving strands their own lengths is G3's work. I did not measure the frame cost again. The strand triangles fell, so it should not have risen, but that is not a measurement.

Tests: 11 for the solver and 9 for the field. A strand in the air hangs straight down. A strand dropped on a sphere drapes over it and stays. Friction holds a loose end on a gentle slope. A head of hair comes to rest outside the body and moves less than 1 percent of its length when the settle is run on. The push gives a covered head depth. Fairing rounds a zigzag with its root and lengths kept. A hole in the skin does not let the outside in. After the last build, 132 engine tests and 395 Python tests passed.

![Mara's hair after the settle, front view](/images/2026-12-08-hair-that-falls/fall-front.jpg "After the settle: the hair hangs from the part and lies on the shoulders.")

![Mara's hair after the settle, three-quarter view](/images/2026-12-08-hair-that-falls/fall-threequarter.jpg "Three-quarter view: the lengths are even and the hair hangs straight, with some stray hairs at the right edge.")

![The settle run without the styled root shape](/images/2026-12-08-hair-that-falls/fall-unstyled-front.jpg "Before the styled part was kept: with only the first 3 cm of the combed shape held, the hair falls straight over the face.")

## Open issues

- The hair now hangs, but it is straight, and its lengths are even and blunt. A groom with no break-up looks cut to one line. G3 covers this.
- The shape near the root still comes from the combed guides that were fitted to photographs. G2 replaces them with hair grown from a scalp description.
- The 5 mm stand-off exists because the runtime solver cannot rest hair that lies on the body. G4 rebuilds it.
- I have not yet judged how the hair falls in the engine under motion. I only looked at still renders.
