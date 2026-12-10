---
title: Hair physics without a patented step, and a hair shadow rebuilt from ordered strands
date: 2026-12-08
order: 3
summary: A strand solver that puts all segment lengths right in one tridiagonal solve, strands pushed out of the body where they are drawn, and the hair's own baked shadow rebuilt after a cook bug.
tags: animation, shadows, assets
cover: /images/2026-12-08-hair-physics-and-shadow/portrait-after.jpg
---

The hair plan from [the post on letting hair fall](/posts/2026-12-08-hair-that-falls/) had its runtime physics as step G4. [The previous post](/posts/2026-12-08-hair-out-of-the-body/) ended with strands that were clear of the body in the bind pose and in the first frame of each clip, but not while the hair moves. Separately, the research for the plan had found that my runtime solver used a velocity correction that a patent covers. G4 was to rebuild the solver without it and keep strands out of the body in motion.

While I checked the result in pictures, a bug in the mesh cook turned up that had kept the hair's baked light out of the game since the day I wrote it. Fixing it showed that the bake itself was too coarse, and that the hair's colours had been tuned around the bug. That is the second half of this post. The earlier posts on this character are the [character tool post](/posts/2026-12-02-character-tool/) and the [hair engine post](/posts/2026-12-07-hair-engine/). The work is on the branch `characters/photoreal`, which is not merged and not pushed.

## The solver

### How strand physics works in general

Hair is simulated as a chain of points joined by segments. The usual method is position-based dynamics. Each step moves every point by its velocity and by the forces on it, which gives a predicted position. Constraints then move the predicted positions to places that satisfy them, and the new velocity is the distance the point travelled divided by the step. For a strand the main constraint is length: the distance between neighbouring points must stay at the segment's rest length. Other constraints keep the hair out of the body and keep it near its groomed shape.

Length is the awkward one. Each point belongs to two segments, so correcting one segment disturbs the next. A solver can sweep along the strand and fix the segments one after another. Because a correction is a change of position made inside a step, it also changes the velocity that the next step derives, and it takes energy out of the motion. Solvers of the follow-the-leader family fix the segments in order from the root and then add a velocity correction to compensate. My old solver (`LeaderCorrection` in `HairSim.cpp`) did that. The research page for the plan records US patent 9,785,729, which covers the velocity correction of follow-the-leader hair, and I noted that it needs a professional read before anything ships. I make no legal claim here. I removed the step.

### What I use instead

I put all the lengths of a strand right at once. Take a strand with points `p[0]` to `p[n-1]`, where `p[0]` is the root and does not move, and one constraint per segment:

```
|p[i] - p[i-1]| = length[i]
```

One Newton step linearises each constraint around the current positions. A constraint touches only two points, and neighbouring constraints share one, so the system for the corrections along the segments is tridiagonal. Row `i` has this form, with a mass weight of 1 for each point and 0 for the root:

```
(w[i-1] + w[i]) c[i] - w[i] (a[i].a[i+1]) c[i+1] - w[i-1] (a[i-1].a[i]) c[i-1] = over[i]
```

Here `a[i]` is the unit direction of segment `i`, `over[i]` is how much longer than its rest length the segment is, and `c[i]` is the correction along it. A tridiagonal system is solved in order `n` by a forward sweep and a back substitution, known as the Thomas algorithm. Then each point moves by the corrections of its two segments. A pull at the tip reaches the root in the one step, and what moves one point moves its neighbours by their masses. Nothing has to be handed back up the strand as a velocity, which is why the correction is not needed. `SolveLengths` in `HairSim.cpp` is this solve, and it runs twice before the body is met and again afterwards if the body moved anything.

### The rest of the step

- **A spring to the groom.** Each point has a spring to its groomed place, stiff at the root (40 rad/s) and loose at the tip (5 rad/s), with a damping ratio of 0.5 so that it settles and does not ring.
- **Gravity by how far down has turned.** The groom is the shape that already balances gravity. If gravity pulled on every point at full strength, hair would sag as soon as the simulation started. Gravity therefore pulls only by how far "down" has turned from the groom as the head tilts.
- **The body pushes guides out, with friction.** Each guide point is tested against the body's distance fields (head and upper spine, the fields described in [the earlier post](/posts/2026-12-08-hair-that-falls/)) and pushed out along the gradient. The slide along the surface is reduced by a friction coefficient of 0.5 times the depth it was pushed.
- **Rest.** A few points that creep along the body, a tip sliding down a shoulder a millimetre a frame, no longer keep the hair awake.

The simulation runs at 120 steps a second with at most 8 steps a frame, and its guides are split across two threads. The 256 guides carry about 30,000 strands.

| Measure (Mara, 256 guides) | Value |
|---|---|
| Head turn: swing off the groom | 12.2 cm |
| Stretch of a strand | 0.0025 % |
| Cost | 0.55 ms a frame |
| Frames to rest after a clip settles | 78 to 133 |

I tried four other designs and dropped each by the count of strand segments in the body at rest. Full gravity with the groom's support worked out from statics gave 425 to 962 segments, and some guides never rested. Carrying a guide's place by the body under it gave up to 2,630. A guide keeping its groomed distance from the body gave up to 2,300. One distance field per joint under the hair gave the same counts and took a quarter more time.

## Keeping strands out of the body where they are drawn

The simulation moves 256 guides, and 30,000 strands follow them through skinning. A strand beside its guide can pass into a shoulder where the guide does not. The guide is a sample of its neighbourhood, and the strands around it are not all at its distance from the body.

The vertex shader now moves a strand vertex that is inside the body back out to 4 mm over the skin. The body's distance fields are packed once per mesh into a GPU buffer. One element per cell holds the eight corner distances of that cell, so a trilinear sample is one load and not eight. The pass runs for camera views only and only within 2.5 m of the camera, so the shadow passes do not pay for it. The motion vector takes the same offset, so the temporal filter sees no motion that is not there.

| Strand segments in the body (of 411,996) | As the guides carry them | Kept out |
|---|---|---|
| Head turn, frame 20 | 2,014 | 112 |
| Head turn, frame 40 | 518 | 28 |
| At rest, IdleGuarded | 1,136 | 374 |
| At rest, IdleTilt | 1,441 | 437 |
| At rest, Idle and IdleShift | 181 and 218 | 202 and 216 |

The first design put the fields behind the skinning table, used 24 cells a record and ran in the shadow passes too. It cost 1.3 ms and I replaced it. The one I kept costs 0.06 ms close up. In the two plain idle poses the count does not fall, because the guides already keep those strands out.

## A cook bug that hid the hair's baked light

### What the bake is for

Hair is lit by the light that reaches it through the rest of the hair. Tracing that per pixel is far more than a frame can afford, so the builder bakes it. Each hair vertex stores how much light reaches it through the hair and the head, as four numbers packed into its vertex colour. One is a mean optical depth and three are a lean that depends on the light's direction `w`:

```
depth(w) = visMean + dot(visLean, w)
```

The shader turns the depth into the light that gets through.

### The bug

The mesh cook bakes ambient occlusion and wear into every vertex colour. It did that for the hair as well, and it overwrote two of the four numbers. The game had drawn hair since phase H with no shadow of its own beyond a direction and no ambient light, and I had tuned the hair's colours against that.

The fix is that the occlusion and wear bakes skip groom vertices. A new test (`TestCook`) cooks Mara the way the game does and checks that no hair vertex lost its light.

With the baked values in use, the hair was 2.4 to 4 stops too dark. I measured two causes.

### A density grid cannot tell which strand is on top

The old bake counted hair in a grid of 4 mm cells and treated the cell as a uniform fog. A hair's width of hair takes about a third of the light. In a cell, every strand got the depth of the cell's middle. So the outermost strands, which a light reaches first, were baked as shadowed. A 2 mm cell still had this problem.

The second cause was the fit of the four numbers. It opened a surface hair only within 48 degrees of straight out.

### Ordering strands along the light

The replacement is in the family of deep opacity maps, and the name `DeepOpacity` in my code follows that idea. For one direction toward the light, every piece of strand is laid on a plane across the light in 1 mm squares. Within each square the pieces are sorted by how far toward the light they are. The depth at a vertex is what lies between it and the light, in the four squares round it. The first piece of strand in a square, the one nearest the light, gets none.

![Three pieces of strand in one square, sorted toward the light, with depths 0, one in front and two in front](/images/2026-12-08-hair-physics-and-shadow/deep-opacity.svg "Strands sorted along the light inside one square. A piece's depth is what lies between it and the light.")

I do this from 48 directions. The body closes the directions it stands in, through the grid and the body's distance fields. The fit of the four numbers now minimises the error in the light that gets through, which is the quantity the shader uses, and not the error in the depth.

| Check (printed by the cook) | Value |
|---|---|
| Of the hair a view sees, the light from the view's side that arrives | 58 % traced, 50 % after the fit |
| The same under a light 40° aside | 43 % |
| Bake time (about 550,000 hair vertices) | 9 s, on the build's worker |

## Hairs are not opaque threads

With the strands in order but every hair treated as an opaque blocker, the visible hair got half the light on average but only a third in the middle. The result was a black mass under a few lit strands.

![Mara's hair with correct order but opaque hairs, too dark](/images/2026-12-08-hair-physics-and-shadow/opaque-hairs.jpg "Ordered strands with every hair opaque: the lit side is right and the middle of the hair is a black mass.")

A hair is a translucent fibre. Most of the light it does not absorb goes on through it. The method that production engines use for this is dual scattering (Zinke and colleagues, 2008, used in Unreal's and Frostbite's strand shading). It splits the light a point receives into a part that passes forward through the hair in front of it and a part that scatters among nearby fibres. My shader's forward part treats light that has passed `depth` hairs' worth of hair as arriving at

```
exp(-depth * (1 - forward))
```

tinted by the hair's colour and spread wider by 0.12 radians for each hair. The spreads add as variances, so the spread grows with the square root of the depth. The forward term for one hair is `0.909 * sqrt(colour)`.

Other changes that went with it:

- **The colour a groom is given is the hair's colour as a mass.** A single fibre is lighter, so the shader raises the colour to a power to get the fibre's colour. I set the power to 0.88 that day. The shader source holds 1.0 now, set by a later measure against a flash-lit view, so treat 0.88 as the day's value.
- **No screen-space occlusion on the groom.** Its baked light already contains its own hair and the head, and the screen pass counted them twice.
- **Strand-to-strand pigment variation is narrower**, a sixth either side instead of a quarter. With real self-shadowing the wide range gave pale streaks.

![Three-quarter view before the fix, with the baked light missing](/images/2026-12-08-hair-physics-and-shadow/threequarter-before.jpg "Before: with the cook bug in place the hair has no shadow of its own and reads as dark strands on a dark mass.")

![Three-quarter view after the fix](/images/2026-12-08-hair-physics-and-shadow/threequarter-after.jpg "After: ordered strands, dual scattering and the corrected colour. The strands have depth and the lit and shadowed lengths are distinct.")

![The back of the hair before the fix](/images/2026-12-08-hair-physics-and-shadow/back-before.jpg "Before: the back of the hair is a black slab with a few bright strands.")

![The back of the hair after the fix](/images/2026-12-08-hair-physics-and-shadow/back-after.jpg "After: the back shows strand structure and a brown mass in place of the black slab.")

## A tool for the hair's tone, and a calibration mistake

I wanted a number for the hair's tone and not a judgement by eye. `hair_tone.py` measures patches of hair in a picture in linear light: the middle, dark and bright tenths, the colour, and the contrast from strand to strand. `Review-Hair.ps1` prints it for every review and compares it with a photograph's patches when their numbers are in `Saved/HairReview/tone_reference.json`.

My first calibration of the fibre exponent was wrong. One reference patch took in the wall behind the hair, so the target was too bright and the exponent came out at 0.72, which gave ash-brown hair. A review caught it. I set the exponent again from seven patches that contain only hair, on views matched to two photographs, using the median. That gave 0.88 with a median difference of -0.05 stops.

## Two reviews

The code review found no bugs in the sort, the sums, the fit or the shader. I applied three changes from it: a guard for a groom with no area, one transmittance function for point and area lights, and a comment moved back beside its code.

The render review compared the pictures with the reference photographs. Better than before: strand structure and depth, the back and sides (which had been black slabs), a finer sheen and the part. Worse at first: the hair was too light and ashy, which is the calibration above. Still apart from the reference portrait, in its order: the hair hangs ruler-straight where the photographs have soft waves and volume; the streakiness is even where the photographs have a few wide bands of light; the ends are thin and wispy at the shoulders, with skin and dress showing through the lengths; the part is hard with one strand across the forehead; there is little clumping at middle distance; and there are stripes on the back.

## Verification

- The Release build is clean. 132 engine tests pass and 436 Python tests pass, 8 of them new for `hair_tone.py`.
- `HairGroomTests` cover the fit on a surface hair, a buried hair and an all-dark one, and check that the packed keep-out matches the plain one within 0.013 mm. `CharacterTests` cover the keep-out in a head turn and at rest in four clips, that the cook keeps the hair's light, and the bake's own check.
- `CharacterTests` failed in some runs of the whole suite and never alone. It has a limit on the hair simulation's time a frame, taken by the clock, and the other tests' bakes took its cores: 7.2 ms in one such run, 0.55 ms alone. It now runs on its own inside the suite, and four full runs in a row pass.
- Character cost is 2.27 ms close up against a budget of 2.5 ms, 0.59 ms at 3 m against 0.6 ms, and 0.48 ms at 6 m.

![Mara at portrait distance after the hair light was rebuilt](/images/2026-12-08-hair-physics-and-shadow/portrait-after.jpg "Portrait distance after the rebuild: the hair is lit from its own depth and the colour reads as brown.")

## Open issues

- **The look.** Under one broad frontal light, straight hair lies on the highlight's cone along its whole length, so it reads paler than the photographs' wavy hair. The lit and shadowed sides are 2 to 3 stops further apart than in the photographs, because the lookdev room has little fill light.
- **Cover at the lengths.** Skin and dress show through the hair below the shoulders. Matched patches there read 1.5 to 2 stops too bright.
- **Waves, volume and clumps** (G2 and G3 of the hair plan), the part, and the strand across the forehead.
- Strands at rest in a pose still bend 34 to 52 degrees at the shoulders, against 16 degrees as built.
- Three groom measures are past their limits: lone hairs, lone strands and blunt ends.
