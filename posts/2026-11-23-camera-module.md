---
title: Recording the camera as data before refactoring it
date: 2026-11-23
order: 1
summary: I recorded the first-person camera as per-frame numbers, moved its code into one module, and proved by trace comparison that nothing changed.
topics: gameplay
cover: /images/2026-11-23-camera-module/woods-lean-frame920.jpg
---

For weeks the renderer, the lighting and the foliage had taken my attention. The camera had not been touched since the first player controller. I had a list of changes for it: remove the walking bob, add a real lens with depth of field, add a photo mode, and later put the view on a neck.

Camera feel is hard to judge by eye. A head bob of 1.2 cm is easy to feel and hard to see, and a view that keeps drifting for a third of a second after the player stops looks fine until it is plotted. So before changing anything I wanted two things: a record of what the camera does today, and one place in the code where the camera lives. The code was spread over three files. The cover is a frame from the scripted woods walk, cropped to its left half.

> **In short**
>
> - **Goal:** make camera changes measurable, and give the camera code a single home.
> - **Approach:** log every frame of four scripted walks to a file, then move the code into one module and compare the logs before and after.
> - **What worked:** the logs are identical bit for bit, so the refactor provably changed nothing.
> - **What did not:** nothing failed, but the measuring found two small oddities that I left alone for now.
> - **Result:** a baseline for each later camera change, and a module with no extra GPU cost.

![A leaning frame from the scripted woods walk](/images/2026-11-23-camera-module/woods-lean-frame920.jpg "A frame from the scripted woods walk, cropped to its left half, while the player leans to the right.")

## What a camera system owns

A camera in a game is more than a position and a rotation. Three jobs matter here.

**View and projection.** The view matrix puts the world in front of the eye; it is the inverse of the camera's pose. The projection matrix maps the visible volume, the frustum, to the screen. It is built from the vertical field of view, the aspect ratio and the near and far planes. The field of view also becomes important when a lens model needs a focal length, which the [lens and bokeh post](/posts/2026-11-24-lens-and-bokeh/) covers.

**Jitter.** My anti-aliasing and upscaler shift the projection by a fraction of a pixel every frame. They also need the unshifted projection to compute how pixels moved. The camera hands both to the renderer.

**Layers of motion.** The pose that gameplay uses to aim and interact is not the pose that is drawn. The drawn pose adds eye height, a spring that carries the view over stairs, a crouch, a dip on a hard landing, a lean around corners and a scripted shake, each added in a defined order.

The difference between the aim pose and the drawn pose is the important one. An interaction ray should not shake when the screen shakes, and the flashlight's sway should not move the crosshair target.

Before the change, these layers lived in three places. The player controller held eye height, stairs spring, crouch, landing dip, lean and bob. The game session added the scripted shake and the inspect focus. The held flashlight read the bob's phase to sway. Nothing was wrong with the result, but changing one effect meant reading three files, and no part could be tested without physics and the renderer around it.

## Recording the camera

I added a trace option to the game and to the editor's play mode. It writes one row per frame:

- the drawn eye position with yaw, pitch and roll, and the aim pose;
- the field of view and the focus;
- the feet, the speed, whether the body is grounded or crouched, and the lean;
- the bob's phase and weight, and the strength of any scripted shake.

With a fixed time step the engine advances by the same interval every frame, so two runs write the same file. A refactor can then be checked by comparing two files. Four scripted walks cover the behaviour: the woods path with two turns, a crouch and a lean; the house stairs; a fall onto the hallway floor; and a straight walk down a level hallway, which isolates the bob. A small script plots a trace and compares two traces column by column.

![Plot of the level hallway walk](/images/2026-11-23-camera-module/level-trace-before.jpg "The level hallway walk: the top rows show the eye rising and falling by 1.2 cm, and the rows below show no sideways sway and no roll.")

![Plot of the scripted woods walk](/images/2026-11-23-camera-module/woods-trace.jpg "The scripted woods walk: terrain, the crouch while walking, and the lean of 0.32 m to the side with 8 degrees of roll.")

The summary of the four walks is the baseline for everything that follows.

| Walk | What the trace shows |
|---|---|
| Level hallway | Bob of 1.20 cm at 0.80 Hz; no sideways sway or roll; settles 0.38 s after stopping |
| Woods path | Bob plus terrain 4.5 cm; settles 0.6 s after stopping |
| House stairs | Ripple of 1.3 cm; settles 0.25 s after stopping |
| Hallway fall | Landing dip of 2.7 cm |

I also wrote tests that lock today's behaviour. They check that the view does not move at all once settled, that a 12-step flight of stairs ripples by 0.25 cm, that a drop of 1.19 m dips the view by 3.0 cm and lets it spring back, and that a scripted shake leaves the aim alone and ends at exactly nothing.

Two oddities came out of the measuring. The landing dip can hide: after a fall the view trails the body by up to 25 cm for a quarter of a second, so a drop of 1.0 m produces no dip at all while one of 1.19 m produces 3.0 cm. And on spawn the physics capsule lifts by its 2 mm collision skin, which the view spring takes up slowly. After that nothing changes by a single bit. I recorded both and left them.

## Moving the code into one module

I created a camera module with four parts and kept the maths in the same order.

- **A camera frame** holds the aim pose, the drawn pose and the lens.
- **The first-person head** is the eyes over the feet: view spring, crouch easing, landing dip, lean and bob. It holds no physics. The player controller moves the capsule, tells the head what happened, and sweeps the lean against walls on the head's behalf.
- **The shake** is the scripted shake, unchanged.
- **The rig** turns the aim into the drawn view in a fixed order: the lean's tilt, the inspect lens, then the shake.

I did not write a general stack of camera modifiers. A stack needs at least two different kinds of modifier to justify its design, and I had one. The screen darkening stays in the game session because it is a post effect and does not move the camera.

## Proving that nothing changed

The point of the step was that the picture must not change, so the traces were the test. All four walks are identical before and after, bit for bit, including the shake from the scare at the head of the stairs.

I also captured eight frames from the woods walk, the stairs and the fall, before and after. The largest difference is 1/255 on 0.04% of pixels. Two runs of the same build differ by as much, up to 1/255 on 0.07%, so this is noise. The fall frame is identical.

![The same woods frame before and after the refactor](/images/2026-11-23-camera-module/woods-lean-before-after.jpg "The same woods frame, leaning right, before (left) and after (right) the move into the camera module.")

The benchmark confirmed that there is no extra cost. In the woods the mean GPU time was 9.916 ms before and 9.926 ms after, and the CPU recording time was 5.723 and 5.760 ms. Indoors the difference was no more than 0.075 ms. The one larger gap, in the hallway, came from a GPU that was 4 to 5 degrees Celsius warmer on the first run; a rerun at the same temperature came within 0.03 ms. The module adds only a few float operations on the CPU each frame.

## Results

The camera is one module with a measured baseline, and the refactor changed nothing that the traces or screenshots can see. Each later camera change can now be judged against numbers instead of a feeling. The first of them is the bob's removal, described in [the next post](/posts/2026-11-23-no-walking-bob/). The hidden landing dip is still open.
