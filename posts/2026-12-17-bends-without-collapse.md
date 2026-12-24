---
title: Joints that bend without collapsing: skinning, helpers and shapes
date: 2026-12-17
order: 2
summary: How body skin keeps its volume and stays out of other skin at bent joints, using helper joints, corrective shapes and collision capsules.
topics: body, gameplay
cover: /images/2026-12-17-bends-without-collapse/bends-elbow-knee.jpg
---

A character is a skin mesh driven by a skeleton. Where a joint bends, the standard way of moving the skin gives two faults that every game with characters has to deal with. The skin loses volume, so an elbow or a twisted wrist pinches. At a deep bend the skin of one part also goes through the skin of another: the forearm into the upper arm, the calf into the thigh, the hanging arm into the side of the chest.

This post explains why these faults happen, and the three tools I used on the body from the [previous post](/posts/2026-12-17-body-from-the-skeleton-out/): helper joints, corrective shapes and collision capsules.

> **In short**
>
> - **Goal:** bends that keep their volume and keep skin out of other skin, in any pose the clips and the game can reach.
> - **Approach:** add helper joints that share the work of a bend, fit them to the muscles beneath, then bake a correction for each bend that sends penetrating skin back out.
> - **What worked:** the corrections cut the deepest skin-through-skin at a 133° knee from 28.8 to 4.4 mm, and at the elbow from 18.5 to 9.4 mm.
> - **What did not:** two or three bends at once, as in a squat, are not corrected together, so the squat folds more than before.
> - **Result:** most single bends are clean, the correction costs 12.6 µs a frame, and the worst remaining poses are listed.

![Elbow and knee bends](/images/2026-12-17-bends-without-collapse/bends-elbow-knee.jpg "Each row shows a bend with plain skinning (left), with the corrections (middle) and as the muscles shape it (right). Top: elbow. Bottom: knee.")

## Why plain skinning collapses

In linear blend skinning, each skin point has weights for up to four bones. For a pose, the point is moved as each of its bones would move it, and the results are averaged with the weights. This is cheap, it runs on the GPU, and it is what almost every engine uses.

The average is the fault. Take a ring of skin points around the forearm, between two bones that have turned apart. Each bone would place the ring correctly, and the average of two correct rings, placed apart by an angle, is a smaller ring. A turn of 90° between the ends gives a ring 71 % of the true size, and a turn of 180° gives a ring of zero size.

![A ring blended between two bones](/images/2026-12-17-bends-without-collapse/twist-collapse.svg "A ring of skin points blended between two bones that have turned apart. The blended ring has the size of the cosine of half the angle.")

At a bend, the same averaging pulls the inside of the corner toward the joint and lets the two sides pass through one another.

## Helper joints

The first tool is more joints. The body has 37 helper joints added to the 55 of the base skeleton.

- **Twist joints** lie along the limbs and take a share of the turn of the forearm or thigh, so that the turn is spread over the length of the limb instead of happening in one ring. A twist joint turns the skin about its own bone and nothing else.
- **Half-way joints** sit at each bend, turned half as far as the bend itself, so the skin there is averaged over three or four small steps instead of one large one.

No animation clip needs to know about them. The engine derives their motion from the main joints.

Placing them is a fitting problem. For each bend (elbow, knee, hip, leg back, arm out, arm up) the body is posed together with its muscles, and the helpers are then fitted until the skinned surface lies as near as possible to the surface of the muscles. The fit is saved as the helpers' own keys, so the engine needed no change. The distance from the muscles' skin, as a root mean square in millimetres, went like this:

| Bend | Before | After |
|---|---|---|
| Elbow | 5.29 | 4.34 |
| Knee | 4.00 | 3.17 |
| Hip | 10.85 | 9.04 |
| Leg back | 2.95 | 2.03 |
| Arm out | 2.40 | 2.27 |
| Arm up | 5.65 | 5.45 |

A raised arm now also lifts the shoulder blade by about a third of the way, as a real arm does. The remaining error is what the corrective shapes handle.

## Collision capsules

Fixing skin-through-skin first needs a cheap way to say where each body part is. For that, every bone gets capsules, which are cylinders with rounded ends, fitted inside the finished skin. The body has 45. The two halves of a jointed limb (thigh and calf, upper arm and forearm) stop at the joint, so they never overlap each other.

![Capsules in the rest pose](/images/2026-12-17-bends-without-collapse/capsules.jpg "The 45 capsules drawn in green over the clothed body, from the front, the side and the back.")

Capsules answer two questions quickly: whether two parts are touching, and in which direction one should be pushed to get out of the other. They are not accurate about depth. They sit deep inside soft areas such as the chest, so using them for distance pushed the side of the chest in by 28 mm when nothing was touching. I therefore use them for direction only.

## Corrective shapes

The second tool is a corrected shape for each bend, baked as a morph target. A morph target stores an offset for each vertex. The engine blends it in with a weight, as it blends the skinning.

To make one, the tool poses the bend and finds the skin that has gone through the other part's skin and faces it. It sends that skin back by half the depth, and the other part's skin the other half. The move is spread smoothly over neighbouring points and folds are relaxed.

The engine brings each shape in as its joint turns, along a straight ramp. There are several shapes along each bend, with more where the depth changes quickly, and at most 8 per bend. Two cases needed their own rule:

- **Ball joints** (shoulder, hip, wrist, ankle) turn in several directions. Their shapes fade out as the turn leaves the bend's own axis. Without this, an arm swung back counted as an arm let down, and the skin through skin for "arms back" went from 6 to 12 mm. It is now 6.
- **Boots** are left out. Leather creases at the instep, and pushing it made 255 folds where plain skinning gave 31.

The groin is not relaxed after correction. It is a crease of stacked layers, and relaxing it made a squat fold twice as much.

## How I measured it

A range sweep takes 22 poses to the limits of each joint and reports skin behind skin, skin inside capsules, folded triangles and volume kept, each with and without the shapes. It runs in 27 seconds, and baking all the bends takes about 80. These are the deepest skin through skin, in millimetres, and the folded triangles:

| Pose | Through | Folds |
|---|---|---|
| Standing | 10.8 → 4.4 | 41 → 31 |
| Elbows at 98° | 18.5 → 9.4 | 321 → 37 |
| Knee at 133° | 28.8 → 4.4 | 95 → 58 |
| Heel back | 12.5 → 4.4 | 56 → 32 |
| Wrist flexed | 22.2 → 4.4 | 52 → 31 |
| Knee up (hip at 90°) | 22.9 → 16.4 | 245 → 244 |
| Squat | 28.7 → 27.6 | 585 → 649 |
| Side bend | 27.1 → 29.1 | 48 → 53 |

The 9.4 mm left at the elbow is mostly a spot where the neck meets the chest, which is not a bend. The rows at the bottom are the failures. A raised thigh and a squat bend two or three joints at once. Each correction is baked for one bend and the bends are not corrected together, so in a squat the fold count rises.

![Poses at the ends of the joints' ranges](/images/2026-12-17-bends-without-collapse/range-poses.jpg "Some of the sweep's poses, in the engine: arms up, a twist, a squat and a knee raised. The squat and the raised knee are the ones that still fold.")

## Cost

With the arms hanging, the body has a correction active on every frame, so its cost mattered. My first version wrote every vertex in the moved range, 46,419 of them, mostly face, which cost 98 µs and 1.6 MB a frame. The importer now places the vertices that the shapes move first in the mesh, and the blend stops at the last vertex that is moving. That is 12.6 µs and 108 KiB. The cost of drawing her is unchanged: 0.50 ms at 3 m.

## Results

- **Single bends are largely fixed.** Knee, heel and wrist drop to 4.4 mm, the same value as the standing pose.
- **Multi-joint poses are not.** The squat, the raised knee and a side bend are no better, and some are slightly worse.
- **Smaller faults remain.** The front of a boot ankle keeps a crease. With the thigh raised 100° and the knee bent, a slit stays at the seat. The 130° knee keeps the angular front that skinning gives, and capsule coverage is low at the hands, feet and neck.

The soft parts that move on top of the skeleton are the subject of [soft tissue in motion](/posts/2026-12-17-soft-tissue-in-motion/).
