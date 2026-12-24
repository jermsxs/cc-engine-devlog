---
title: Soft tissue in motion, and hair kept off the body
date: 2026-12-17
order: 3
summary: Damped springs fitted to measured soft-tissue motion, a keep-out between body parts, and hair kept outside the body.
topics: body, gameplay
cover: /images/2026-12-17-soft-tissue-in-motion/gaits.jpg
---

A skeleton moves rigidly, but a body does not. Fat and muscle lag behind the bones when they accelerate, overshoot a little, and settle. Without that, a walking character looks like a statue on a puppet's strings. With it done carelessly, the motion looks like a toy: parts that bounce for show, or soft parts that pass through an arm or a thigh.

This post covers three things: the spring that moves the soft tissue and how its numbers were set from measurements, how the soft tissue is kept out of other body parts, and how the hair and the body were kept from entering each other.

> **In short**
>
> - **Goal:** soft-tissue motion that matches measured behaviour, is the same at 30 and 240 frames a second, and never pushes one part into another.
> - **Approach:** a damped spring per soft region, solved exactly each frame, with a second, stiffer spring below the rest position. A keep-out that trims each move against the neighbouring parts' capsules.
> - **What worked:** fitting the spring to published motion data, and solving it in closed form.
> - **What did not:** a single linear spring could not give both the swing and the limit that the data show.
> - **Result:** the soft tissue settles in 0.8 to 1.1 s after a stop, agrees between 30 and 240 frames a second to 0.015 mm, and adds at most 0.24 mm of depth inside other parts in all three gaits.

![Walk, jog and creep](/images/2026-12-17-soft-tissue-in-motion/gaits.jpg "Frames from the gait clips in the engine: a walk, a jog and a slow creep, with the soft tissue simulated.")

## A spring that is the same at every frame rate

The model for each soft region is a mass on a spring and a damper, attached to the bone. The bone's own acceleration pushes on the mass. The spring pulls it back to its rest position, and the damper takes energy out, so it settles. Two numbers describe it: a frequency, which is how fast it would swing without damping, and a damping ratio.

The usual way to run this in a game is to advance it by one small step per frame. That has a defect: the result depends on the step. At 30 frames per second the spring behaves differently from at 240, and a stiff spring can become unstable. A player on a different machine would see different motion.

A spring like this has an exact solution. Within one frame the driving acceleration can be treated as constant, and the new position and speed follow from the old ones by a formula that depends on the frequency and damping and holds for any step length. I solve it with that formula. The same motion then comes out at 30, 60, 120 or 240 frames per second.

> **Background: why a stiff spring and a long step do not mix.** A step-by-step integrator moves the mass by its current speed for a short time. If the spring is stiff, the force changes within that time, and the estimate is wrong enough to add energy each step. The mass then swings further each time instead of settling. The exact solution has no such error, because it does not estimate.

The flesh hangs on 11 of these springs. They are tuned for a supported figure: the tissue settles after a step and does not bounce for show.

## Setting the numbers from measurements

The earlier values, 4.2 Hz and a 16 mm limit, were not tied to any measurement. I looked for what has been measured and found two results for the largest soft mass on the torso.

- Running at 10 km/h, relative to the trunk, the tissue in a supportive garment moves up and down by 51 mm and reaches 9 mm below its rest position (Mills, Scurr and others, 2011, 23 subjects).
- It is held more stiffly below its rest than above: about 658 N/m against 73.5 N/m (Cai and others, 2018).

A single linear spring cannot reproduce both. If it is soft enough for the 51 mm swing, it has no extra stiffness below the rest. The engine therefore allows a joint to have a second spring that applies only below the rest position, with its own frequency and damping. Both springs are solved exactly. Since the force changes at the rest position, the engine finds the moment the mass crosses it, by bisection inside the frame, and solves each part of the step with the right spring.

![Force against displacement](/images/2026-12-17-soft-tissue-in-motion/piecewise-spring.svg "The restoring force of the two-part spring, in the measured ratio of stiffnesses of about 9 to 1.")

I fitted the spring on the jog clip, at 2.5 m/s. The frequency is 2.3 Hz above the rest and 12.65 Hz below it. The spring itself swings 46 mm, with 9 mm of that below the rest. The motion shown in the game is limited, in a soft way, to 30 mm, and shows 35. Before this change the spring ran at 4.2 Hz with a 16 mm limit, and the displayed motion was 26 mm in the jog and 11.5 mm in the walk.

These are the checks on the installed character, with every vertex watched:

| Clip | Settles after a dead stop | Up and down (below rest) | At 120, 60, 30 fps |
|---|---|---|---|
| Walk, 1.25 m/s | 0.86 s | 17.3 mm (−3.7) | 17.3 / 17.2 / 16.4 |
| Creep, 0.62 m/s | 0.82 s | 4.8 mm (−0.2) | 4.8 / 4.7 / 4.6 |
| Jog, 2.5 m/s | 1.08 s | 34.7 mm (−8.5) | 34.6 / 34.5 / 33.3 |

The swing shown, 35 mm, is below the 46 mm of the spring and the 51 mm that was measured, because of the soft limit. The settling time has no published value to compare with, so I set a bar of 1.2 s, and all three clips are below it. The 30 fps column reads a little lower than the others, most clearly in the walk (16.4 against 17.3 mm). The solver's own position at 30 and 240 fps agrees to 0.015 mm.

## Soft tissue that stays out of other parts

When an arm hangs against the chest, or one thigh passes the other, soft tissue that moves on its own can enter the neighbouring part. To prevent it, each soft joint gets 16 probe points when the character is imported. Half of them are placed where the character's clips bring another part's capsule near, such as an arm hanging by the torso or one thigh by the other. The rest are spread over the soft patch.

Each frame, the engine trims the move of the tissue so that no probe goes deeper into another part's capsule than the rigid skin there already is. The spring keeps running underneath the trimmed move, so the tissue does not jump when the limit stops applying.

The test was a jog with the left arm held across the chest. Without the keep-out and then with it, the depth of the arm's soft tissue inside the neighbouring parts went from 1.09 to 0.47 mm, the chest's from 1.67 to 0.64 mm and the belly's from 0.56 to 0.17 mm. Over all three gaits, the depth that the soft tissue adds inside other parts is at most 0.24 mm. The keep-out costs 5.3 to 5.5 µs a frame, of 6.6 to 6.9 µs for all the soft tissue.

A related fault was a ledge under the cloth. The tissue's share of each vertex had been a round patch that fell off inside the soft mass, so the front moved and the underside stayed. The weights now follow how far the surface stands out of the chest wall, measured from a plane fitted around the border of the mass, so the whole mass moves as one piece.

## Hair and body kept apart

Hair is simulated separately, as strands, and it needs to know where the body is so that it does not go through it. The engine keeps that as a field, a grid in space where each cell stores whether it is inside the body. Three faults came from the new body.

- **The ponytail burst into spikes in a walk.** A strand's stiffness fell off along its own length, so a short strand's loose tip lay beside the stiff middle of a long one, and the tip blew out of the tail. Stiffness is now set by distance from where the hair is held. In a test, short strands end 3 mm from their neighbours, where before they ended 60 mm away.
- **The ponytail went through her back**, with 5,211 strand segments inside the body. It is now pressed off the surface it hangs against, innermost strands most. No segment is inside in the standing pose, and at most three in any clip.
- **Hair entered the body during a head turn**, 841 and 1,434 segments at two frames against an allowance of about 246. The cause was a hole. Under the tank top, the skin that cloth covers is removed, since nobody sees it, and a closer fit took away skin past the armhole's hem as well. That left an opening into the body under the arm. The field is filled from the outside, so the fill came in through the opening and marked the inside of the body as outside. The hair then had nothing to collide with.

![The ponytail before and after](/images/2026-12-17-soft-tissue-in-motion/ponytail-before-after.jpg "A ponytail in a jog. Left: stiffness ran along each strand's own length and the tail burst into spikes. Right: stiffness set by distance from the tie.")

The fix works at the edge of removed skin. Where the removed skin meets skin that stays, near a hem, the cloth must lie within 10 mm of the edge, or the faces there return. My first attempt put skin back all along the crease under the chest, and it showed through the top. Two rules stopped that: skin that the cloth presses on never returns, and only skin within 4.5 cm of a hem counts.

A new engine check names the fault directly. The fields must read the middle of the head and the chest as inside. It failed on the leaky body and passes on the new one, and in the head turn there are now 3 and 7 segments inside, close to the 7 of the first body.

## Results and limits

- **Measured, not tuned by eye.** The swing and the asymmetry come from published data, and the check is the settling time, the penetration and the agreement across frame rates.
- **Cheap.** The soft tissue costs 6.6 to 6.9 µs a frame.
- **The jog swing is smaller than measured.** It shows 35 mm against 46 mm for the spring and 51 mm measured. At 45 mm a ridge forms under the cloth mid-stride, because the skin there only translates, and 16 probes no longer keep the tissue off the held arm.
- **Not yet measured.** The jog clip's bounce has no landing jolt, and the springs for the seat, belly and arms are unmeasured, since I found no data for them.
