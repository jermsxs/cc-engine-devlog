---
title: A first-person view that stops exactly when the body stops
date: 2026-11-25
order: 2
summary: Traces showed the view overshooting, drifting and the feet zig-zagging at a stop. Fixes make the view come to rest on the frame the body does.
topics: gameplay
cover: /images/2026-11-25-start-and-stop/woods-walk-stopped.jpg
---

After the [walking bob came out](/posts/2026-11-23-no-walking-bob/), I did not want any other motion to take its place when the player starts, stops, strafes or turns. A first-person view is the player's eyes, and the right amount of motion is exactly what the body does, no more. So I put one question to the camera traces: when the player lets go of the keys, does the view stop on the same frame as the body?

On a level floor it did. In the woods it did not.

> **In short**
>
> - **Goal:** the view moves exactly as far as the body moves, and comes to rest when the body does.
> - **Approach:** record stops in the woods, find each unwanted movement, and fix its cause in the view spring and the collision code.
> - **What worked:** three separate faults were found by measurement and removed, with tests that fail on the old code.
> - **What did not:** nothing failed, but one fix exposed a second fault in step-up climbing, which I also fixed.
> - **Result:** the woods stop settles in 0 s instead of 0.617 s, and drift and sideways stepping are gone.

![The woods walk at the point where it stops](/images/2026-11-25-start-and-stop/woods-walk-stopped.jpg "Where the woods walk stops, at the edge of the path, as the game renders it.")

## How the player speeds up and slows down

The player's speed does not jump to its target. Each frame the velocity moves a share of the way toward the target:

```
blend = 1 - exp(-acceleration * dt)
velocity += (target - velocity) * blend
```

The acceleration is 10 per second, an exponential ease with a time constant of 0.1 s. The speed covers 63% of the gap in 0.1 s and 95% in 0.3 s. Walking speed is 1.65 m/s, so the player is at full pace about a third of a second after the key goes down.

> **Background: why the ease uses an exponential.** A fixed fraction per frame, such as `v += (target - v) * 0.1`, eases faster at 144 Hz than at 60 Hz, so the feel would depend on the frame rate. Writing the blend as `1 - exp(-k * dt)` makes it the exact solution of dv/dt = k (target - v). One long step gives the same velocity as two half-length steps, so movement is the same at any frame rate.

The shape matters on camera. A person cannot reach 1.65 m/s in one frame, and a view that starts or halts in a single frame reads as a camera moved by a program, not as a body with mass. A short ease on both sides gives weight without adding motion to the image.

An exponential ease has one problem at the end: it approaches zero but never reaches it. After the keys are released the body would creep a millimetre or less per frame for most of a second. With temporal anti-aliasing that is visible, because a tiny constant motion keeps the image slightly soft until the creep ends and then it sharpens, like a focus pull. So below 0.03 m/s with no input the body stops dead. From walking speed that takes about 0.4 s, and the body travels about 16 cm. This part needed no change.

## What the traces showed

I recorded the stop in the woods and plotted the eye's height above the feet and the feet's sideways step each frame, with the forward key released at frame 760. The level hallway walk was already clean. The woods trace had three faults.

**The view rose past the feet.** The feet stopped climbing within two frames, but the view rose 5 mm above where it should be and sank back over 1.2 s. The spring that carries the view over slopes and stairs follows the ground's climb, averaged over the last half metre walked. A stop adds only a few centimetres to that window, so the earlier climb in the average kept pushing the view up after the body had stopped.

**The feet zig-zagged.** For the last fifth of a second they stepped 1 to 2 mm sideways and back, every frame or two. A contact log showed a wall that the body was brushing against.

> **Background: collision skin.** A character controller does not leave the capsule exactly on a surface. Each contact pushes it out by the penetration depth plus a small skin, here 2 mm, so that numerical error does not leave it touching and re-penetrating on the next step. The skin has a side effect: when the capsule rests against a wall, the next move into the wall can be shorter than the skin, so the swept test misses the wall and the capsule moves. The move after that is long enough to reach the wall again and is pushed back out.

That produced the zig-zag: one frame's move missed the wall, the next reached it and was pushed out.

**A spawn drifted.** On its first step the capsule lifts by its 2 mm skin, and the view rose after it on its spring for 1.5 s. This was the 0.1 mm drift seen when standing still in the woods.

## The fixes

- **The view stops with the body.** With the keys released, the view's distance from the feet may only shrink each frame, and it never crosses the feet. On a level floor this changes nothing. On a slope the view lands at eye height on the frame the body stops.
- **A spawn starts the view on the feet.** A spawn is a cut, so the first grounded step puts the view directly on the feet. A spawn in the air is left to the fall and the landing dip.
- **Standing holds exactly still.** While standing, the capsule's height can change in its last bits each frame, from gravity followed by the skin push. Within 0.01 mm of the feet the view now holds still.
- **The controller slides along a wall it rests against.** Before moving, it looks for near-vertical walls within 1.5 times the skin and removes the part of the motion that goes into them, so the feet slow smoothly along the wall instead of stepping. The cost is one capsule overlap per moving step, about 2 µs on the woods walk's game update.
- **A step-up must touch no higher than a step.** The wall fix exposed a fault in step-up climbing. A test of walking at the toilet in the house ended with the player standing on it. Its collider is a box 0.44 m high and step-up allows 0.28 m. Coming down on the box's top edge, the capsule's round bottom touched it part-way up the side with the feet still under 0.28 m, so the step was allowed and the body rode up the edge over a few frames. Now the point where the capsule touches must itself be within the step height.

## Results

I compared traces before and after the change.

| | Before | After |
|---|---|---|
| Woods: stop settle | 0.617 s | 0 |
| Woods: still drift | 0.102 mm | 0 |
| Woods: rise past the feet after letting go | 5.1 mm | 0 |
| Woods: sideways step while stopping | up to 2.05 mm, back and forth | 0 |
| Level walk: bob, sway, roll, settle, drift | 0 | 0 |
| Fall: landing dip | 2.692 cm | 2.692 cm |

After the change the eye follows the feet's own last 0.7 mm climb and 0.4 mm sink, and nothing more.

![The woods stop before and after](/images/2026-11-25-start-and-stop/woods-stop-before-after.jpg "The eye's height above the feet (top) and the feet's sideways step each frame (bottom), with the keys released at 0 s. Orange is before the change, blue after.")

The new tests have tighter limits than the old ones, and I ran them against the old code to confirm that they fail there. They cover exact stillness from the first frame after a spawn, a stop on a level floor, a stop on the crest of a 15% slope, a stop while walking at an angle along a wall, and strafing and turning, which must never move the eye up, down or sideways or roll it. A physics test checks that walking into a 0.44 m box does not climb it, even by its edge.

Two limits remain. The fall still drifts 0.2 mm while its spring settles after the landing dip, and the dip can hide when a long frame of fall comes just before the landing. A view on a neck, where the eye pivots about a point 0.10 m below and 0.08 m behind it, is deferred until the player has a character model, so the neck point can come from a real head and neck instead of guessed offsets.
