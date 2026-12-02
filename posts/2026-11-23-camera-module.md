---
title: The camera measured, then moved into its own module
date: 2026-11-23
order: 1
summary: Before changing how the camera moves, I record it as numbers and move its code into one module, then prove by trace comparison that nothing changed.
tags: architecture, tools, gameplay
cover: /images/2026-11-23-camera-module/woods-lean-frame920.jpg
---

The renderer, the lighting and the foliage had taken most of my time for weeks. The camera had not been looked at since the first player controller. I had a list of changes for it: remove the walking bob, add a real lens with depth of field, add a photo mode, and later put the view on a neck. Before any of those, I wanted two things. The first was a measurement of what the camera does today, so that each change could be judged against numbers. The second was to move the code that builds the view into one place, because it was spread over three files. This post covers both steps, which the plan calls C0 and C1. The cover is a frame from the scripted woods walk, cropped to its left half.

## What a game camera system owns

A camera in a game is more than a position and a rotation. Several pieces of state and several jobs sit behind the image on screen.

> **Background: what a camera system is responsible for.**
>
> - **View and projection.** The view matrix puts the world in front of the eye: it is the inverse of the camera's pose. The projection matrix maps the view frustum to clip space. It is built from the vertical field of view, the aspect ratio and the near and far planes.
> - **Field of view.** The vertical FOV decides how much of the room fits in the frame. A narrow FOV flattens depth and magnifies detail, a wide one stretches the edges. It is also the one number a lens model needs to produce a focal length, which matters in the [lens post](/posts/2026-11-24-lens-and-bokeh/).
> - **Near and far planes.** They bound the depth range and, with the depth buffer's format, decide how precisely depth is stored. A near plane that is too close wastes precision.
> - **Jitter hand-off.** Temporal anti-aliasing and my [temporal upscaler](/posts/2026-11-05-temporal-upscaler/) shift the projection by a sub-pixel amount every frame, and need to know the unjittered projection to compute motion vectors. The camera has to hand both to the renderer.
> - **Smoothing and layers of motion.** The pose that gameplay uses to aim and interact is not always the pose that is drawn. The drawn pose adds eye height, a spring that carries the view over stairs, a crouch, a dip on a hard landing, a lean around corners, and a scripted shake. Each layer is a separate effect that should be added in a defined order.

The distinction between the pose gameplay reads and the pose the renderer draws is the important one. An interaction ray should not shake when the screen shakes, and a flashlight sway should not move the crosshair target.

## How the camera was built before

In my engine, the pieces of that last item were in three places:

- the player controller held the eye height, the stairs spring, the crouch, the landing dip, the lean and the bob;
- the game session added the scripted shake and the inspect focus;
- the held flashlight read the bob's phase to sway.

Nothing was wrong with the result. The problem was that a change to one effect meant reading three files, and that no part of the system could be tested without the physics and the renderer around it.

## C0: measuring the camera

Changing camera feel by judging a screen recording is unreliable. A bob of 1.2 cm is easy to feel and hard to see, and a settle of a third of a second after stopping looks fine until it is plotted. I wanted a record that two runs of the engine could be compared against, bit for bit.

I added a `--camera-trace=<csv>` option to the game and to the editor's Play mode. It writes one row for every frame:

- the rendered eye position and its yaw, pitch and roll;
- the aim pose, which is what gameplay uses;
- the field of view and the focus;
- the feet, the speed, whether the body is grounded or crouched, and the lean;
- the bob's phase and weight;
- whether the view is frozen, and the strength of any scripted shake.

With `--fixed-dt` the engine steps by a constant time and two runs write the same file. A refactor can then be checked by comparing two files. `Scripts/Record-CameraTrace.ps1` runs four scripted walks:

1. the woods path, with two turns, a crouch and a lean;
2. the house stairs;
3. a fall onto the hallway floor;
4. a straight walk down the level hallway, which isolates the bob.

`Scripts/Plot-CameraTrace.ps1` graphs a trace and writes a summary, or compares two traces column by column. A set of tests, `CameraFeelTests`, locks today's behaviour. They check, among other things, that the view does not move at all once settled, that the bob is plus or minus 1.2 cm at 5 rad/s, that a 12-step flight of stairs glides with a ripple of 0.25 cm, that a 1.19 m drop dips the view by 3.0 cm and springs back, and that a scripted shake leaves the aim alone and ends at exactly nothing.

![Plot of the level hallway walk before any change](/images/2026-11-23-camera-module/level-trace-before.jpg "The level hallway walk, the C0 baseline. Top: eye height, a sine of 1.2 cm. Third and fourth rows: no sideways sway and no roll. Bottom: speed and the step weight.")

![Plot of the scripted woods walk](/images/2026-11-23-camera-module/woods-trace.jpg "The scripted woods walk: terrain, the crouch while walking and the lean (0.32 m to the side, 8 degrees of roll).")

The summary of the four walks is the baseline for the rest of the track:

| Walk | What the trace shows |
|---|---|
| Level hallway | Bob 1.20 cm at 0.80 Hz; no sideways sway or roll; settles 0.38 s after stopping; drift standing 0.016 mm |
| Woods path | Bob plus terrain 4.5 cm; settles 0.6 s after stopping; drift standing 0.10 mm |
| House stairs | Ripple 1.3 cm, jolt 0.075 m/s; settles 0.25 s after stopping |
| Hallway fall | Landing dip 2.7 cm |

Two things came up while measuring.

**The landing dip can hide.** When the player falls, the view trails the body by up to 25 cm for the first quarter second, and then catches up. If the landing frame comes right after a long frame of fall, the view is still above the feet when the dip starts, and the two cancel. A drop from 1.0 m produces no dip at all, and one from 1.19 m produces 3.0 cm. The test prints both values. I left this for later work.

**Standing still takes a second or two.** On spawn the physics capsule lifts by its 2 mm collision skin on the first step, and the view spring takes that up slowly, which is the 0.016 mm drift in the table. After that nothing changes by a single bit, and the test locks that.

## C1: one camera module

I created `Engine/Camera` and moved the logic into it, keeping the same maths in the same order. It has four parts:

- **`CameraFrame`** holds the aim pose that gameplay uses, the view pose that is rendered, and the lens.
- **`FirstPersonHead`** is the eyes over the feet: the view spring, crouch easing, landing dip, lean and bob. It holds no physics. The player controller moves the capsule, tells the head what happened, and sweeps the lean against walls on the head's behalf.
- **`CameraShake`** is the scripted shake, unchanged.
- **`CameraRig`** turns the aim into the view in a fixed order: the lean's tilt, the inspect lens, then the shake. The game session asks it for the frame each time it renders.

`PlayerController` keeps its public accessors and forwards them to the head, so nothing outside the module changed. The plan also named a `CameraModifier` interface. I did not write it, because a stack of modifiers needs at least two different kinds and I only had one. It can come with the neck, when a second kind exists. The screen darkening stays in the game session, because it is a post effect and does not move the camera.

The point of the step was that nothing should change. The check is the one C0 built:

- **Traces.** All four walks are identical before and after, bit for bit. The house walk includes the shake from the scare at the head of the stairs.
- **Screenshots.** I captured eight frames from the woods walk (walking and leaning), the stairs and the fall, before and after. The largest difference is 1/255 on 0.04% of pixels. Two runs of the same build differ by as much, up to 1/255 on 0.07%. The fall frame is identical.

![The same woods frame before and after the refactor](/images/2026-11-23-camera-module/woods-lean-before-after.jpg "The scripted woods walk at frame 920, leaning right: the same frame before and after the move into the camera module.")

I also ran the benchmark for the five scenes at 1440p with default settings, comparing the mean GPU time before and after:

| Scene | GPU before → after (ms) | CPU recording before → after (ms) |
|---|---|---|
| Hallway | 4.010 → 4.085, rerun 4.037 | 0.463 → 0.460 |
| House | 3.773 → 3.808 | 0.768 → 0.764 |
| Kitchen | 3.317 → 3.337 | 0.400 → 0.403 |
| Woods | 9.916 → 9.926 | 5.723 → 5.760 |
| Woods at night | 9.277 → 9.274 | 5.524 → 5.507 |

The first hallway run after the change was 4 to 5 degrees Celsius warmer on the GPU (60 to 63 against 55 to 59), and its scene pass, which the camera does not touch, grew. A rerun at the same temperature came within 0.03 ms. The refactor adds no GPU work, only a few float operations on the CPU each frame.

The frame-spike walk in the woods gave a mean of 10.30 ms both before and after, with a 99th percentile of 11.39 and 11.44 ms and no spikes. All 126 tests pass, and the full validation script passes with its runtime checks. I also started the editor with `--camera-trace` and played the hallway for 12.7 s, which wrote 1,816 rows in the same columns as the game.

## Results and open items

The camera is now one module with a measured baseline, and the refactor changed nothing the traces or screenshots can see. That baseline is what the next steps are judged against.

- The bob comes out next, which turns its phase into a step clock. That is [the next post](/posts/2026-11-23-no-walking-bob/).
- The hidden landing dip is still open.
- The walking-flicker and motion-clarity baselines are recorded at the bob's removal, which is the first step that changes how the view moves.

At this point the work was in a working tree on a branch and not yet committed.
