---
title: Start and stop, and what waits for a player body
date: 2026-11-25
order: 2
summary: The view now comes to rest on the frame the body stops, with no overshoot, drift or zig-zag. Track C is merged, and the neck waits for a character model.
tags: gameplay, physics
cover: /images/2026-11-25-start-and-stop/woods-walk-stopped.jpg
---

With photo mode in place, the next step in my camera track was C6, starting and stopping. I had already decided that walking should add no motion of its own to the view. [C5 removed the walking bob](/posts/2026-11-23-no-walking-bob/), and I did not want a roll, a lean or a sway to take its place when the player starts, stops, strafes or turns. The plan for C6 therefore asked for no new motion at all. It asked for proof that the view moves exactly as far as the body does, and no further.

## How the player speeds up and slows down

The player's speed does not jump to its target. Each frame the velocity moves a share of the way toward the target velocity:

```
blend = 1 - exp(-acceleration * dt)
velocity += (target - velocity) * blend
```

`acceleration` is 10 per second. This is an exponential ease with a time constant of 0.1 s: the speed covers 63 % of the gap in 0.1 s and 95 % in 0.3 s. Walking speed is 1.65 m/s, so the player is at full pace about a third of a second after the key goes down.

> **Background: why the ease uses an exponential.** A fixed fraction per frame, such as `v += (target - v) * 0.1`, eases faster at 144 Hz than at 60 Hz, so the feel of the controller would depend on the frame rate. Writing the blend as `1 - exp(-k * dt)` makes it the exact solution of the first-order equation dv/dt = k (target - v). The velocity after one long step equals the velocity after two half-length steps, so the movement is the same at any frame rate.

The shape matters on camera. A first-person view is the player's eyes, and a person cannot reach 1.65 m/s in one frame. A jump from rest to full speed makes the image start moving in a single frame, and the same at the other end makes it halt in a single frame. Both read as a camera that is being moved by a program, not as a body with mass. A short ease on both sides gives the weight, with no extra motion added to the image.

An exponential ease has one problem at the stop. It approaches zero but never reaches it. Letting go of the keys, the body would creep on at a millimetre or less a frame for most of a second. With temporal anti-aliasing this is visible, because a tiny constant motion keeps the image slightly soft until the creep ends, and then it sharpens again, which looks like a focus pull. So below 0.03 m/s, with no input, the body stops dead. From walking speed that happens after `0.1 × ln(1.65 / 0.03)`, about 0.4 s, which matches the stop time that my C0 test locks. Over that time the body travels about 16 cm. I kept both of these as they were. Nothing in this part needed to change.

## What the trace showed

I recorded the stop in the woods and plotted the eye's height above the feet and the feet's sideways step each frame, with W let go at frame 760. The level hallway walk was already clean. The woods trace was not, and it had three faults.

**The view rose past the feet.** The feet stopped climbing within two frames, but the view rose 5 mm above where it should be and sank back over 1.2 s. The spring that carries the view over slopes and stairs follows the ground's climb, averaged over the last half metre walked. A stop walks only a few more centimetres, so the old climb in that average kept pushing the view up after the body had stopped.

**The feet zig-zagged.** For the last fifth of a second, they stepped 1 to 2 mm sideways and back, every frame or two. A contact log found a wall that the body was brushing against.

> **Background: collision skin.** A character controller does not keep the capsule exactly on a surface. Each contact pushes the capsule out by the penetration depth plus a small skin, here 2 mm, so that numerical error does not leave it touching and re-penetrating the surface on the next step. The skin has a side effect: when the capsule rests against a wall, the next move into the wall is shorter than the skin, so the swept test misses the wall entirely and the capsule moves. The following move is long enough to reach the wall again, and it is pushed back out.

That is what I saw. Once a frame's move into the wall was shorter than the skin, the move missed the wall, the next one reached it and was pushed out, and the body zig-zagged.

**A spawn drifted.** On its first step, the capsule lifts by its 2 mm skin, and the view rose after it on its spring for 1.5 s. This was the 0.1 mm still drift in the woods trace.

## What changed

- **The view stops with the body.** In `FirstPersonHead::Follow`, with the keys let go, the view's distance from the feet may only shrink each frame, by at least the square of the speed's drop, and it never crosses the feet. On a level floor this changes nothing. On a slope, the view lands at eye height on the frame the body stops. On the stairs' landing it moved 0.06 mm.
- **A spawn starts the view on the feet.** A spawn is a cut, so the first grounded step puts the view directly on the feet. A spawn in the air is left to the fall and the landing dip, as before.
- **Standing holds exactly still.** While standing, the capsule's height can change in its last bits each frame, from gravity followed by the skin push. Within 0.01 mm of the feet, the view now holds still.
- **The controller slides along a wall it rests against.** In `CharacterController::Slide`, before moving, it looks for near-vertical walls within 1.5 times the skin and removes the part of the motion that goes into them. The feet slow smoothly along the wall instead of stepping. This costs one capsule overlap per moving step. The woods walk's game update averaged 0.1311 ms without it and 0.1333 and 0.1343 ms in two runs with it, about 2 µs.
- **A step-up must touch no higher than a step.** The wall fix exposed a fault in step-up. The house test "walking at the toilet stops at its bowl" failed: the player ended up standing on the toilet. Its collider is a 0.44 m box and the step-up allows 0.28 m. Coming down on the box's top edge, the capsule's round bottom touched it part-way up its side with the feet still under 0.28 m, so the step was allowed, and the body rode up the edge over a few frames. The old code accepted that same step every frame too, and only its next physics phase happened to knock the body back off. Now the point where the capsule touches must itself be within the step height.
- **No new motion.** Nothing rolls, leans or sways when starting, stopping, strafing or turning, and I added no option for it.

## Results

I compared traces against master's build with `Plot-CameraTrace.ps1 -Compare`.

| | Before | After |
|---|---|---|
| Woods: stop settle | 0.617 s | 0 |
| Woods: still drift | 0.102 mm | 0 |
| Woods: rise past the feet after letting go | 5.1 mm | 0 |
| Woods: sideways step while stopping | up to 2.05 mm, back and forth | 0 |
| Level walk: bob, sway, roll, settle, drift | 0 | 0 |
| House stairs: ripple, jolt | 1.444 cm, 0.079 m/s | unchanged (the stop 0.06 mm) |
| Fall: landing dip | 2.692 cm | 2.692 cm |

After the change the eye follows the feet's own last 0.7 mm climb and 0.4 mm sink, and nothing more. On the level walk, the spawn snap moves frame 1 by 2 mm.

![The woods stop before and after C6](/images/2026-11-25-start-and-stop/woods-stop-before-after.jpg "The eye's height above the feet (top) and the feet's sideways step each frame (bottom), with the keys let go at 0 s. Orange is before C6, blue is after.")

![The woods walk at the point where it stops](/images/2026-11-25-start-and-stop/woods-walk-stopped.jpg "Where the woods walk stops, at the edge of the path (frame 800, the game as it runs).")

The tests in `CameraFeelTests` have tighter limits, and I ran them against the old engine code to confirm that the new ones fail there:

- Standing still must be exact from the first frame after a spawn, not after 4 s. The old code drifted.
- A stop on a level floor: the steps shrink every frame and never turn back or sideways, and the eye does not move up, down or roll. The eye is on the frame the body is.
- A stop on the crest of a 15 % slope, which is a terrain mesh: the view closes on the feet without passing them and rests on the frame the body stops. The old code was still moving 2 s later.
- A stop while walking at an angle along a wall: the steps along it shrink smoothly and nothing moves the body off it. The old code moved it 2.05 mm sideways.
- Strafing, turning on the spot and turning while walking never move the eye up or down or roll it, and turning on the spot does not move it at all.

`PhysicsTests` gained one test for the step rule: walking into a 0.44 m box does not climb it, even by its edge. It fails without the new rule.

All 129 tests pass. The frame-spike walk passes, with a mean of 10.24 ms and one spike in the woods (the known shadow-recording one), and a mean of 9.22 ms and none in the woods at night. `Validate-Engine.ps1` passes, including the editor smoke test and the smoothness check of 0 hitches in 1500 frames.

## What is merged, and what waits

C0, C1, C5, C2 and C3 are on master. The merge is `d88a0ed`, with a separate fix to the flicker measurement scripts so that they find their drawing libraries by location under PowerShell 7.7. C6 was committed on its own branch off that merge and merged to master on 2026-12-02. Nothing from this track has been pushed.

C4, a head on a neck, is deferred. The idea is that the eye pivots around a neck point about 0.10 m below and 0.08 m behind it, so looking down moves the eye forward and down, and it moves only with the player's own look input. I decided to wait until the player has a character model, which is Track D. The neck point and the base pose should come from a real head and neck instead of guessed offsets, and the same model gives the arms and legs their place relative to the view.

## Open issues

- **The landing.** It is not part of start and stop. The fall still drifts 0.2 mm while its spring settles after the dip. The dip can also hide when a long frame of fall comes just before the landing.
- **C7 is next:** a smoother, safer shake. The track is on hold while I work on characters.
