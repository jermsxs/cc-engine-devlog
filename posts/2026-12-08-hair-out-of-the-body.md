---
title: Keeping hair out of the body, at rest and in an animation pose
date: 2026-12-08
order: 2
summary: Exact segment-triangle tests find and clear hair inside the body, contact skinning keeps it on posed shoulders, and a shadow bug is fixed.
topics: hair
cover: /images/2026-12-08-hair-out-of-the-body/clear-threequarter.jpg
---

Once Mara's hair hung and rested on her shoulders, as in [the previous post](/posts/2026-12-08-hair-that-falls/), the renders from other sides still showed hair clipping into her body at the bottom. A picture can hide this: a strand under a shoulder strap is simply not visible. I wanted a count that is exactly zero, wired into the builder so that it can never write hair that passes through the model, and I wanted the same to hold when she stands in an animation pose.

The earlier posts on this character are [the character tool post](/posts/2026-12-02-character-tool/) and [the hair engine post](/posts/2026-12-07-hair-engine/).

> **In short**
>
> - **Goal:** no strand passes through the body or the clothes, in the built pose or in the first frame of any animation.
> - **Approach:** an exact segment-against-triangle test on a grid, a clearing pass that moves hair off the surface, and contact skinning that lets hair on a shoulder move with that shoulder.
> - **What worked:** the count of strand segments through the body fell from 4,382 to 0 in the built pose, and from 32,553 to 170–290 at the start of each clip.
> - **What did not:** three variations of contact skinning gave fanned or jagged strands, and a shadow-pass bug stained her cheek.
> - **Result:** no visible clipping; strands still bend sharply on posed shoulders because they do not yet collide while they move.

![Mara in three-quarter view with hair hanging clear of the face and shoulders](/images/2026-12-08-hair-out-of-the-body/clear-threequarter.jpg "After clearing: the hair hangs on her left side and over the shoulder with no segment passing through the body.")

## Counting hair in the body exactly

The body distance field from the previous post answers "is this point inside" to within one cell, which is 4 mm. A hair is under a tenth of a millimetre thick and a strap of cloth is thinner than the cell, so the field cannot back a measure that has to say zero.

A strand is a chain of straight segments, so the exact question is whether any segment passes through any triangle of the body or clothes. The standard answer is the Möller–Trumbore segment–triangle test. For a segment from `a` to `b` and a triangle with corner `v0` and edges `e1` and `e2`, it solves

```
a + t (b - a) = v0 + u e1 + v e2
```

for `t`, `u` and `v`. The segment hits the triangle when `t` is between 0 and 1 and `u` and `v` are both at least 0 and sum to at most 1. Each test is cheap. The cost is the number of pairs: a character has about 410,000 segments and 150,000 triangles, so testing every pair is out of the question. I use a uniform grid, putting each triangle and each segment in the cells its bounding box touches and testing only pairs that share a cell. The builder raises an error when the count is not zero.

### What the count found

Before any fix, 4,382 segments passed through the body or clothes, nearly all of them at the shoulder straps. Three causes stacked:

| Cause | Detail |
|---|---|
| Only lock paths were kept off the clothes | The strands made around each lock were not |
| The 4 mm field is wrong by up to 3 mm at thin cloth | Cloth is thinner than the cell |
| A pocket between skin and strap | The field read it as outside, so hair lay under the strap |

The pocket is the case a distance field cannot express. Between skin and a strap lying on it there is a gap of air, enclosed on most sides. Hair that rides on top of the strap cannot be in it. I leave out the skin that has cloth over it, and the cloth faces that look at skin, so the pocket counts as inside.

## Clearing the hair

Detection says where hair is wrong. The clearing pass makes it right, in this order:

1. Every point near the body is put 2 mm off the nearest triangle that hair may lie on, on that triangle's outer side. The question goes to the triangles themselves, because the field is only good to about a cell; the field only says which points are near enough to ask.
2. The moves are shared along the strand. Moving each point on its own makes a strand zigzag at a strap's rim or a fold.
3. Every segment is tested against all the triangles. Where one still passes through, its middle becomes a point and that stretch is held further off. In the diagram, both end points are clear of the surface and the segment between them cuts through a ridge.
4. Leftover sharp corners are rounded where that stays clear.
5. What nothing clears is cut at that point. None of Mara's strands needed a cut.

![A segment whose end points are both outside a ridge, with the line between them passing through it](/images/2026-12-08-hair-out-of-the-body/segment-through-ridge.svg "A point test misses this case; a segment test finds it, and a middle point over the ridge fixes it.")

A second defect sat in how strands were built. A strand beside a lock was placed at a fixed offset in the lock's turning frame. At the root, "up the scalp" in that frame is a direction along the head, but once the lock hung down the same offset pointed out from the head, so those strands curved away from their neighbours. A strand is now a blend of up to three locks around its root that run the same way, with no rigid offset.

| Measure | Before | After |
|---|---|---|
| Segments through body or clothes | 4,382 | 0 |
| Strands crossing neighbours | 0.9 % | 0.65 % |
| Kinks, 99th percentile turn (limit 20°) | 14° | 21.7° |
| Lone strands (limit 0.7 %) | 0.6 % | 0.9 % |
| Strand triangles (budget 1,000,000) | 773k | 796k |

Kinks and lone strands moved past their limits. Both come from the new blend and from where strands land on the shoulders.

## Hair in the body while she stands in a pose

The built pose is clean, but in the game Mara stands in the first frame of an animation clip, where her shoulders drop and her arms turn. The hair was carried by the head alone, so it passed through the shoulders. I measured this first by skinning the body at a clip's time and counting segments through a triangle. At the start of the Idle clip the count was 32,553 of 411,996 segments, from 12,165 strands.

In linear blend skinning every vertex is bound to a few joints with weights, and its posed position is the weighted sum of what each joint's matrix does to its bind-pose position. A hair vertex bound to a head joint moves with the head. When a shoulder rises, nothing in that binding knows a shoulder is underneath.

### Contact skinning

A hair vertex near the skin therefore takes part of its motion from the nearest place on that skin. Within 6 mm of the skin it takes all of it, past 40 mm none, and in between the share falls off along a straight line. Hair lying on a shoulder stays on it; hair hanging more than 4 cm away moves with the head as before.

Two details keep this from doing damage. Only skin that moves differently from the vertex's own joint counts, because the scalp does not move under head hair and holding to it would keep that hair away from its guides. And the hold is spread along each strand, so a strand does not bend sharply where the hold ends. The weights are computed once when the hair is bound, and the vertex shader applies them through the same palette, so a frame costs nothing extra.

| Measure | Before | After |
|---|---|---|
| Segments through the body, built pose | 0 | 0 |
| Segments through the body, start of each clip | 32,553 of 411,996 (Idle) | 170 to 290, 183 in Idle (under 0.1 %) |
| Sharpest bends in a posed strand, 99th percentile | 49 to 64° with a per-row hold | 36 to 50° |

I tried three other ways and dropped each by its measure: handing the hold on past its reach, blending skin across rows, and searching for the nearest skin that moves differently. They gave fanned strands, more crossings and jagged strands at the side of the hair. The 36 to 50° bends that remain need strands to collide with the body while they move, which is the subject of [the physics post](/posts/2026-12-08-hair-physics-and-shadow/).

## A dark stain that was a shadow bug

Renders showed a dark streak on her cheek that moved when she blinked. It was not hair on the face.

A shadow map is a depth image rendered from the light. For a skinned object the shadow pass runs the same vertex shader as the camera pass, so that the caster has the same pose as the one the camera sees. Any value the shader needs for skinning must therefore be passed in both passes. My skinning table holds the joints, then a set of face-shape records for the blink and other morph targets, then the hair's guide points. A number I call the morph code tells the shader how many face-shape records sit in front of the guide points. The camera pass wrote it and the shadow pass did not.

Without it, every shadow map of a blinking character skinned the hair by the wrong rows. Some hair was pulled toward the origin and its shadow cast long streaks across her face. The camera pass was correct, which is why the hair looked right and only its shadow was wrong. The shadow pass now writes the same code, and cached shadow faces re-render when the face's shape changes, since a blink changes what the hair's shadow should be.

![Mara with a dark streak across her cheek and under her eye](/images/2026-12-08-hair-out-of-the-body/stain-before.jpg "Before: dark streaks across the cheek and on the chest, cast by hair that was skinned by the wrong rows.")

![Mara's face after the shadow fix, with no marks on the cheeks](/images/2026-12-08-hair-out-of-the-body/front-after.jpg "After the shadow fix: the cheeks are free of marks.")

## Results and limits

The count of segments through the body or clothes is 0 in the built pose and 170 to 290 in the first frame of each clip, from 32,553. The groom has 30,301 strands and 823,992 triangles against a budget of 1,000,000, and character cost is 2.19 ms close up (budget 2.5), 0.58 ms at 3 m (budget 0.6) and 0.47 ms at 6 m.

Several things are still open:

- Strands do not collide with the body while they move, which the 36 to 50° bends at the shoulders need.
- Three groom measures are past their limits: lone hairs 9.0 % (limit 8), lone strands 1.45 % (limit 0.7) and ends cut together 7.5 % (limit 4).
- Looking at the renders, I found no clipping and no bare scalp, but angular tips at the shoulders in a pose, a blunt hem, dark speckle on the side away from the key light, a grey highlight where the reference has a warm brown, a part that reads as a step, and little clumping or colour change between locks remain.
