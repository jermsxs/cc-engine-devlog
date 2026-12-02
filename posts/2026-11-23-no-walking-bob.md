---
title: No walking bob, a step clock and footstep events
date: 2026-11-23
order: 2
summary: I remove the 1.2 cm head bob from the first-person view and count steps by distance walked, so footsteps become events for sound, splashes and scripts instead of a sine wave.
tags: gameplay, animation, scripting
cover: /images/2026-11-23-no-walking-bob/level-trace-after.jpg
---

When I measured the camera in the [previous post](/posts/2026-11-23-camera-module/), the first thing on the plot was the head bob: the eye rising and falling by 1.2 cm at 0.8 Hz on a level floor. I decided to remove it. This post explains why games use a bob, why I took mine out, and what replaced it: a step clock that counts the player's steps by distance walked and sends each heel strike out as an event.

## Why games use a head bob

A person walking does not carry their head along a straight line. Each step lifts the body slightly as the weight passes over the planted foot and lowers it as the next foot lands, so the head follows a small wave, about twice a second for a normal walk. First-person games copy this wave for three reasons:

- it gives a sense of a body with weight under the camera, instead of a floating drone;
- it ties the image to the feet, so the player feels speed through the rhythm of the view;
- it hides the stiffness of a camera that glides over the ground at a constant height.

The usual implementation is a sine on the eye height with an amplitude of a few centimetres, a frequency near the stride rate, and a weight that fades in and out with the walking speed. That is what mine was, and the plot shows it: a sine of 0.012 m at 5 rad/s, eased by a weight.

## Why I removed it

I did not like how it behaved. After I stopped, the view carried on moving for about a third of a second before it settled, and the whole image moved with it. What remained was a 1.2 cm rise and fall, too small to read as a body and large enough to read as a wobble. The walk's only sense of steps was a sine over time, with no relation to where the feet were.

There was also a technical reason. Temporal anti-aliasing and my temporal upscaler reuse the previous frame, and every extra movement of the whole image is another reason for that history to be rejected or blurred. I had spent the previous weeks on exactly that, in the [walking flicker and haze work](/posts/2026-11-08-walking-haze/). My plan expected a steadier picture from the change.

I made the decision as a rule for the track: no walking bob, and no new rolls, leans or sways from walking, strafing or turning. The view still moves where the body really moves. It glides over stairs and slopes, crouches, dips on a hard landing and leans around corners. On flat ground it stays exactly level.

## How the bob was in the trace

![The level hallway walk before the change](/images/2026-11-23-no-walking-bob/level-trace-before.jpg "Before: the eye's height over the walk is a sine of 1.2 cm, and it settles for 0.38 s after the speed drops to zero at about 6.7 s.")

![The same walk after the change](/images/2026-11-23-no-walking-bob/level-trace-after.jpg "After: the eye is flat from 1 s through the stop at 6.7 s. The curve in the first second is the spawn settling, 2 mm. The orange line is the step weight.")

The two plots are the same scripted walk down the level hallway. Only the top two rows changed. The speed and the step weight, in the bottom row, are the same, because the feet did not change.

## Counting steps by distance, not by time

With the bob gone, the walk still needs steps. Footstep sounds, water splashes, a held flashlight that sways and the arms and legs I plan for the player all need to know when a foot comes down. A sine wave over time gives that wrongly, for two reasons. It does not stop when the body stops, because time keeps running, and it does not follow speed, because the wave has a fixed frequency.

> **Background: stride length and cadence.** In real walking, the stride length, the distance between two heel strikes, changes with speed far less than the cadence does. Walking faster is mostly taking steps more often, with somewhat longer steps. A game that drives footsteps from a timer plays them at a fixed rate and the feet appear to slide on the ground at other speeds. A game that drives footsteps from distance walked cannot slide: if the ground passes by 0.75 m, one step has been taken.

I wrote `StepClock` in the camera module to do this. It works with distance.

- **Strides.** Walking at 1.65 m/s, a heel strike comes every 0.75 m, which is about 2.2 steps a second. Walking slowly at 1.05 m/s it is 0.6 m. Crouched it is 0.5 m. Between the walking speeds, the stride follows the speed.
- **No steps without ground.** Walking into a wall covers no distance and takes no steps. Neither does the air.
- **Starting and stopping.** The clock starts with half a stride to go, so the first foot comes down half a stride after the player starts walking. Stopping ends the steps at once.
- **No effect on the view.** The clock reports a phase, from 0 to 4 pi over one left and one right step, and a weight that eases between standing and walking. It never moves the eye.

Each heel strike is an event that carries:

- the foot, left and right in turn;
- where it came down: 11 cm to the side of the body's centre line, 10 cm ahead, on the ground;
- the speed;
- the surface.

The surface comes from one short ray cast down at the foot, which reads the physics material of what it hits. The cost of the whole system is that one ray per step.

The events go to several places:

- **The water splashes.** They used to count their own stride, a second copy of the same idea. They now take the step clock's events.
- **C# scripts.** Every script can override `OnFootstep(Footstep step)` and read `step.Foot`, `step.Surface`, `step.Speed` and `step.Position`.
- **The camera trace.** The `events` column has entries such as `footstep_left_wood`, and the exit log prints the number of footsteps.
- **Later work.** Footstep sounds and the player's legs and arms will use the same events.

The held flashlight used to sway on the bob's slow sine. It now sways from the step clock, in the torch model only: side to side once over a left and a right step by 7 mm, and down 3 mm at each heel strike. The torch keeps time with the feet.

## Checks

I compared the new traces against the baseline from the previous post with `Plot-CameraTrace.ps1 -Compare`. Only the eye's height (and the aim, which is the eye) changed, by at most the bob's 12 mm, and the new step phase. The feet, speed, turns, crouch, lean and shake are identical, bit for bit.

| Walk | Before | After |
|---|---|---|
| Level hallway | bob 1.20 cm at 0.80 Hz; settles 0.38 s after stopping; drift 0.016 mm | bob 0; settles at once; drift 0; 13 footsteps, alternating, 0.73 to 0.77 m apart |
| Woods path | terrain plus bob 4.5 cm; settles 0.60 s | terrain 3.5 cm; settles 0.62 s; 20 footsteps (0.50 m apart while crouched) |
| House stairs | ripple 1.31 cm, jolt 0.075 m/s; settles 0.25 s | ripple 1.44 cm, jolt 0.079 m/s; settles at once; 12 footsteps |
| Hallway fall | landing dip 2.7 cm | identical |

The stairs' ripple rose by 1.4 mm. The spring that carries the view over stairs is unchanged, and the bob was partly cancelling the rhythm of the stairs on that walk.

I also measured whether the steadier view reduced the walking flicker. I used the same fixed-step walks before and after, in the woods (frames 300 to 379) and in the hallway (frames 150 to 229) at 2560 by 1440, with wind and grain frozen. The measure is the share of pixels whose brightness reverses direction between frames, split into the top, middle and bottom of the frame.

| Walk | Reversals, top / middle / bottom | Blips |
|---|---|---|
| Woods | 5.12 / 14.36 / 26.78% → 5.12 / 14.30 / 26.84% | 140,279 → 144,440 |
| Hallway | 2.46 / 6.55 / 1.90% → 2.48 / 6.53 / 1.99% | 1,140 → 1,191 |

The numbers are unchanged, not better. I had expected an improvement and there is none to measure. The bob moved the image by about 1 px a frame at most, which is far less than walking forward does. The blip detector counts mostly edges that move with the walk, and it moves by a few percent either way with any change of camera path. I did not rerun the motion clarity check, because it moves a frozen camera that never had a head or a bob, so this change cannot affect it.

Tests in `CameraFeelTests` cover the new behaviour:

- the eye is exactly level (0 mm) over 4 s of speeding up, walking and stopping;
- the first step takes 0.35 m from standing, then steps are 0.74 to 0.77 m apart, left and right in turn, beside the centre line, on the floor;
- walking slowly gives steps 0.6 m apart;
- no step comes once stopped or in the air, and a stone floor reports "stone";
- stopping does not move the eye at all;
- the stairs' ripple is 0.17 cm, down from 0.25;
- the landing and the lean are unchanged.

The water splash tests now drive the splashes through the step clock, and the scripting tests check `OnFootstep` for the foot, surface, speed and position.

The benchmark moves by noise only. The bench cameras are frozen, so they never run the head or the step clock:

| Scene | GPU (ms), before → after | CPU recording (ms) |
|---|---|---|
| Hallway | 4.085 → 4.037 | 0.460 → 0.451 |
| House | 3.808 → 3.904 | 0.764 → 0.772 |
| Kitchen | 3.337 → 3.345 | 0.403 → 0.397 |
| Woods | 9.926 → 9.891 | 5.760 → 5.708 |
| Woods at night | 9.274 → 9.255 | 5.507 → 5.488 |

The bench screenshots differ by at most 1/255 indoors. The woods differ by up to 8/255 on 0.17% of pixels, and a second run of the same build differs from the first by as much (up to 9/255 on 0.16%).

In the frame-spike walk in the woods, the previous build had a mean of 10.30 ms, a 99th percentile of 11.44 ms, a worst frame of 11.81 ms and no spikes. The new one had a mean of 10.35 ms, 11.62 ms and 13.20 ms, and no spikes. A first run of the new build had failed on two frames, a 12.8 ms present wait and a 13 ms recording frame, while I had started a file search on the machine. The rerun with nothing else running passed.

## Open items

- **Surfaces.** Most scenes' ground has no physics material, so the woods walk reports `default` at every step. The built-in materials do not include earth, grass or gravel. Footstep sounds will need both.
- **The stairs and the landing.** The ripple of 1.4 cm and the hidden landing dip are not covered by a step of their own yet.
- **Next.** The lens model and depth of field, in [the next post](/posts/2026-11-24-lens-and-bokeh/).

At this point the work was in a working tree on a branch, not committed.
