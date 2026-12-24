---
title: Real-time hair: a strand solver and hair that shades itself
date: 2026-12-08
order: 3
summary: A strand solver that fixes all segment lengths in one tridiagonal solve, strands kept out of the body as drawn, and the hair's baked shadow rebuilt.
topics: hair, lighting
cover: /images/2026-12-08-hair-physics-and-shadow/portrait-after.jpg
---

Mara's strands were clear of the body in the built pose and in the first frame of each animation clip, as [the previous post](/posts/2026-12-08-hair-out-of-the-body/) showed, but not while the hair moves. I also wanted the runtime solver to drop a velocity correction that a patent covers. I make no legal claim about it; I replaced it with a method that does not need it.

While I checked the result in pictures, a bug in the mesh cook turned up that had kept the hair's baked light out of the game since the day I wrote it. Fixing it showed that the bake itself was too coarse, and that the hair's colours had been tuned around the bug. The second half of this post is about that. For how the hair is built see [the post on letting hair fall](/posts/2026-12-08-hair-that-falls/).

> **In short**
>
> - **Goal:** hair that moves plausibly, stays out of the body where it is drawn, and is shaded by the hair in front of it.
> - **Approach:** put all segment lengths right with one tridiagonal solve, push drawn strands out of the body in the vertex shader, and bake hair-on-hair shadow by sorting strands along the light.
> - **What worked:** strands in the body in a head turn fell from 2,014 to 112, and the hair's baked light now reaches the game.
> - **What did not:** four other guide designs left hundreds to thousands of segments in the body, and treating each hair as opaque left a black mass.
> - **Result:** 0.55 ms for the simulation, and hair with depth where it had been a dark slab.

![Mara at portrait distance after the hair light was rebuilt](/images/2026-12-08-hair-physics-and-shadow/portrait-after.jpg "Portrait distance after the rebuild: the hair is lit from its own depth and the colour reads as brown.")

## How strand physics works

Hair is simulated as a chain of points joined by segments, usually with position-based dynamics. Each step moves every point by its velocity and the forces on it, which gives a predicted position. Constraints then move the predicted positions to places that satisfy them, and the new velocity is the distance travelled divided by the step. For a strand the main constraint is length: neighbouring points must stay at the segment's rest length.

Length is awkward because each point belongs to two segments, so correcting one disturbs the next. Solvers of the follow-the-leader family fix the segments in order from the root and then add a velocity correction to compensate for the energy that the position changes remove. My old solver did that, and that correction is the patented step.

## Fixing all the lengths at once

Take a strand with points `p[0]` to `p[n-1]`, where `p[0]` is the root and does not move, and one constraint per segment:

```
|p[i] - p[i-1]| = length[i]
```

One Newton step linearises each constraint around the current positions. A constraint touches only two points and neighbouring constraints share one, so the system for the corrections along the segments is tridiagonal. A tridiagonal system is solved in linear time by a forward sweep and a back substitution, known as the Thomas algorithm. Then each point moves by the corrections of its two segments. A pull at the tip reaches the root within one step, and nothing has to be handed back as a velocity, which is why the correction is not needed. The solve runs twice before the body is met and again afterwards if the body moved anything.

The rest of the step:

- **A spring to the groomed shape.** Stiff at the root (40 rad/s), loose at the tip (5 rad/s), with a damping ratio of 0.5 so that it settles and does not ring.
- **Gravity by how far down has turned.** The groomed shape already balances gravity. Full gravity on every point would make hair sag as soon as the simulation started, so gravity pulls only by how far "down" has turned from the groom as the head tilts.
- **The body pushes guides out, with friction.** Each guide point is tested against the body's distance fields and pushed out along the gradient, with the slide reduced by a friction coefficient of 0.5 times the depth it was pushed.
- **Rest.** A tip sliding a millimetre a frame down a shoulder no longer keeps the hair awake.

The simulation runs at 120 steps a second with at most 8 steps a frame, with its guides split across two threads. The 256 guides carry about 30,000 strands. A head turn swings the hair 12.2 cm off its groomed shape, a strand stretches 0.0025 %, and the cost is 0.55 ms a frame.

I tried four other designs and dropped each by the count of strand segments in the body at rest. Full gravity with the groom's support worked out from statics gave 425 to 962 segments, and some guides never rested. Carrying a guide's place by the body under it gave up to 2,630. A guide keeping its groomed distance from the body gave up to 2,300. One distance field per joint gave the same counts and took a quarter more time.

## Keeping strands out of the body where they are drawn

The simulation moves 256 guides and 30,000 strands follow them through skinning. A strand beside its guide can pass into a shoulder where the guide does not, because the guide only samples its neighbourhood. The vertex shader therefore moves a strand vertex that is inside the body back out to 4 mm over the skin.

The body's distance fields are packed into a GPU buffer with the eight corner distances of each cell stored together, so a trilinear sample is one load instead of eight. The pass runs for camera views only and only within 2.5 m, so shadow passes do not pay for it, and the motion vector takes the same offset so the temporal filter sees no motion that is not there. The first design put the fields behind the skinning table and ran in the shadow passes too. It cost 1.3 ms. The one I kept costs 0.06 ms close up.

| Strand segments in the body (of 411,996) | As the guides carry them | Kept out |
|---|---|---|
| Head turn, frame 20 | 2,014 | 112 |
| Head turn, frame 40 | 518 | 28 |
| At rest, one tilted idle pose | 1,441 | 437 |

In the two plainest idle poses the count does not fall, because the guides already keep those strands out.

## A cook bug that hid the hair's baked light

Hair is lit by the light that reaches it through the rest of the hair. Tracing that per pixel costs far more than a frame can afford, so the builder bakes it: each hair vertex stores how much light reaches it through the hair and the head, as four numbers in its vertex colour. One is a mean optical depth and three are a lean that depends on the direction `w` of the light:

```
depth(w) = visMean + dot(visLean, w)
```

The mesh cook bakes ambient occlusion and wear into every vertex colour, and it did so for hair as well, overwriting two of the four numbers. The game had therefore drawn hair with no shadow of its own, and I had tuned the hair's colours around that. The occlusion and wear bakes now skip hair vertices, and a test cooks Mara the way the game does and checks that no hair vertex lost its light.

With the baked values in use, the hair was 2.4 to 4 stops too dark. There were two causes.

### A density grid cannot tell which strand is on top

The old bake counted hair in 4 mm cells and treated each cell as uniform fog, giving every strand in it the depth of the cell's middle. The outermost strands, which the light reaches first, were baked as shadowed. A 2 mm cell had the same flaw.

The replacement belongs to the family of deep opacity maps. For one direction toward the light, every piece of strand is laid on a plane across the light in 1 mm squares, and within each square the pieces are sorted by how far toward the light they are. A vertex's depth is what lies between it and the light, taken over the four squares around it. The first piece, the one nearest the light, gets none. I do this from 48 directions, and the body closes the directions it stands in. The four numbers are now fitted to minimise the error in the light that gets through, which is what the shader uses, not the error in depth.

![Three pieces of strand in one square, sorted toward the light](/images/2026-12-08-hair-physics-and-shadow/deep-opacity.svg "Strands sorted along the light inside one square: a piece's depth is what lies between it and the light.")

The cook prints a check: of the hair a view sees, 58 % of the light arriving from the view's side is traced, 50 % after the fit. The bake takes 9 s for about 550,000 hair vertices, on the build's worker.

### A hair is not an opaque thread

With the strands in order but every hair treated as an opaque blocker, the visible hair got half the light on average and only a third in the middle, which left a black mass under a few lit strands.

![Ordered strands with every hair opaque](/images/2026-12-08-hair-physics-and-shadow/opaque-hairs.jpg "Ordered strands with every hair opaque: the lit side is right and the middle of the hair is nearly black.")

A hair is a translucent fibre, and most of the light it does not absorb goes on through it. Production engines handle this with dual scattering (Zinke and colleagues, 2008), which splits the light a point receives into a part passing forward through the hair in front and a part scattering among nearby fibres. My forward part treats light that has passed `depth` hairs' worth of hair as arriving at

```
exp(-depth * (1 - forward))
```

tinted by the hair's colour and spread wider by 0.12 radians per hair. Spreads add as variances, so the spread grows with the square root of the depth. I also stopped applying screen-space occlusion to hair, because its baked light already includes its own hair and the head and the screen pass counted them twice, and narrowed the strand-to-strand colour variation to a sixth either side, since with real self-shadowing the wider range gave pale streaks.

![Three-quarter view with the baked light missing](/images/2026-12-08-hair-physics-and-shadow/threequarter-before.jpg "Before: with the cook bug in place the hair has no shadow of its own and reads as dark strands on a dark mass.")

![Three-quarter view after the fix](/images/2026-12-08-hair-physics-and-shadow/threequarter-after.jpg "After: ordered strands, dual scattering and the corrected colour. The strands have depth and the lit and shadowed lengths are distinct.")

## Results and limits

The simulation costs 0.55 ms a frame. Character cost is 2.27 ms close up against a budget of 2.5 ms, 0.59 ms at 3 m against 0.6 ms, and 0.48 ms at 6 m. The back and sides of the hair, which had been black slabs, now show strand structure.

Open problems remain:

- Under one broad frontal light, straight hair lies on the highlight's cone along its whole length and reads paler than the photographs' wavy hair. The lit and shadowed sides are 2 to 3 stops further apart than in the photographs, because the lookdev room has little fill light.
- Skin and dress show through the hair below the shoulders, where matched patches read 1.5 to 2 stops too bright.
- The hair still lacks waves, volume and clumps, and the part is hard.
- Strands at rest in a pose still bend 34 to 52° at the shoulders, against 16° as built.
