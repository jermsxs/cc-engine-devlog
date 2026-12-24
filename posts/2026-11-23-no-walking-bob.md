---
title: Removing the head bob and counting footsteps by distance
date: 2026-11-23
order: 2
summary: I removed the 1.2 cm walking bob from the first-person view and replaced it with a step clock that reports each heel strike as an event.
topics: gameplay
cover: /images/2026-11-23-no-walking-bob/level-trace-after.jpg
---

The camera plot in the [previous post](/posts/2026-11-23-camera-module/) showed one thing clearly: the eye rising and falling by 1.2 cm, about 0.8 times a second, on a level floor. That is the head bob, and I decided to remove it. This post explains why games use one, why I dropped mine, and what replaced it: a clock that counts steps by distance walked and announces each heel strike as an event.

> **In short**
>
> - **Goal:** a level, steady view on flat ground, while keeping a reliable signal for every footstep.
> - **Approach:** delete the bob, and count steps by distance covered, not by time.
> - **What worked:** the eye now stays exactly level, and footsteps become events that sound, splashes and scripts can use.
> - **What did not:** I expected less walking flicker. The measurements show no change.
> - **Result:** a bob of 0 cm instead of 1.2 cm, with steps 0.73 to 0.77 m apart at walking speed.

![Eye height over the level hallway walk after the change](/images/2026-11-23-no-walking-bob/level-trace-after.jpg "After the change: the eye is flat from 1 s through the stop at 6.7 s. The curve in the first second is the spawn settling by 2 mm.")

## Why games use a head bob

A person walking does not move the head along a straight line. The body rises as weight passes over the planted foot and lowers as the next foot lands, so the head follows a small wave, about twice a second. First-person games copy it for three reasons:

- it suggests a body with weight under the camera, not a floating drone;
- it ties the image to the feet, so speed is felt through the rhythm of the view;
- it hides the stiffness of a camera that glides at a constant height.

The usual implementation is a sine wave on the eye height, with an amplitude of a few centimetres, a frequency near the stride rate, and a weight that fades with walking speed. Mine was exactly that: 0.012 m at 5 rad/s.

## Why I removed it

I did not like how it behaved. After the player stopped, the view carried on moving for about a third of a second. The rise and fall of 1.2 cm was too small to read as a body and large enough to read as a wobble. And the sine knew nothing about where the feet were.

There was a technical reason too. Temporal anti-aliasing and my upscaler reuse the previous frame, and every extra movement of the whole image is another reason for that history to be rejected or blurred. I had spent the weeks before on exactly that problem, described in [the walking haze post](/posts/2026-11-08-walking-haze/).

The rule I set: no walking bob, and no new rolls, leans or sways from walking, strafing or turning. The view still moves where the body really moves. It glides over stairs and slopes, crouches, dips on a hard landing and leans around corners. On flat ground it stays level.

![Eye height over the same walk before the change](/images/2026-11-23-no-walking-bob/level-trace-before.jpg "Before the change: the eye's height is a sine of 1.2 cm, and it settles for 0.38 s after the speed drops to zero at about 6.7 s.")

The two plots are the same scripted walk. Only the top two rows differ. Speed and step weight, in the bottom row, are the same because the feet did not change.

## Counting steps by distance

Without the bob the walk still needs steps. Footstep sounds, water splashes, a flashlight that sways, and the arms and legs planned for the player all need to know when a foot comes down. A sine over time gives this wrongly: it keeps running when the body stops, and its rate does not follow speed.

> **Background: stride length and cadence.** In real walking, the distance between two heel strikes changes with speed much less than the step rate does. Walking faster is mostly taking steps more often, with somewhat longer steps. Footsteps driven by a timer slide against the ground at other speeds. Footsteps driven by distance cannot slide: when the ground has passed by one stride, one step has been taken.

The step clock works on distance.

- **Stride.** At a walk of 1.65 m/s a heel strike comes every 0.75 m, about 2.2 steps a second. Walking slowly at 1.05 m/s it is 0.6 m, and crouched 0.5 m. Between those speeds the stride follows the speed.
- **No ground, no steps.** Walking into a wall covers no distance and takes no steps. Neither does the air.
- **Starting and stopping.** The clock starts with half a stride to go, so the first foot lands half a stride after the player starts. Stopping ends the steps at once.
- **No effect on the view.** The clock reports a phase over one left and one right step, and a weight that eases between standing and walking. It never moves the eye.

Each heel strike is an event carrying the foot (left and right in turn), where it landed (11 cm to the side of the body's centre line, 10 cm ahead, on the ground), the speed and the surface. The surface comes from one short ray cast down at the foot, which reads the physics material of what it hits. That ray is the whole cost of the system.

The events have several users. The water splashes used to count their own stride, a second copy of the same idea, and now take the clock's events. C# scripts can override a footstep handler and read the foot, surface, speed and position. The camera trace records them. The held flashlight used to sway on the bob's sine; it now sways from the clock, by 7 mm side to side over a left and a right step and 3 mm down at each heel strike, so the torch keeps time with the feet.

## Checking the change

I compared new traces with the baseline. Only the eye's height changed, by at most the bob's 12 mm, plus the new step phase. Feet, speed, turns, crouch, lean and shake are identical bit for bit.

| Walk | Before | After |
|---|---|---|
| Level hallway | Bob 1.20 cm; settles 0.38 s after stopping | Bob 0; settles at once; 13 alternating footsteps, 0.73 to 0.77 m apart |
| Woods path | Terrain plus bob 4.5 cm | Terrain 3.5 cm; 20 footsteps, 0.50 m apart while crouched |
| House stairs | Ripple 1.31 cm | Ripple 1.44 cm; 12 footsteps |
| Hallway fall | Landing dip 2.7 cm | Identical |

The stairs' ripple rose by 1.4 mm, because the bob had partly cancelled the rhythm of the stairs on that walk.

## What did not work: less flicker

I had expected the steadier view to reduce flicker while walking. I measured the share of pixels whose brightness reverses direction between frames, on the same fixed-step walks before and after, at 2560 by 1440 with wind and grain frozen.

| Walk | Reversals, top / middle / bottom | Isolated flicker pixels |
|---|---|---|
| Woods | 5.12 / 14.36 / 26.78% → 5.12 / 14.30 / 26.84% | 140,279 → 144,440 |
| Hallway | 2.46 / 6.55 / 1.90% → 2.48 / 6.53 / 1.99% | 1,140 → 1,191 |

The numbers are unchanged, not better. The bob moved the image by about 1 px per frame at most, far less than walking forward does, and the detector counts mostly edges that move with the walk. It shifts by a few percent either way with any change of path. The removal is justified by the feel of the view and the step events, not by flicker.

## Results

- **Level view.** The eye is exactly level over 4 s of speeding up, walking and stopping, and stopping does not move it.
- **Reliable steps.** The first step takes 0.35 m from standing, then steps come 0.74 to 0.77 m apart, alternating, beside the centre line, on the floor. None come once stopped or in the air.
- **No measurable cost.** The benchmark cameras are frozen, so the benchmarks move by noise only: woods GPU 9.926 → 9.891 ms and CPU recording 5.760 → 5.708 ms.

One limit remains. Most scenes' ground has no physics material, so the woods walk reports a default surface at every step. The built-in materials do not include earth, grass or gravel, and footstep sounds will need both.
