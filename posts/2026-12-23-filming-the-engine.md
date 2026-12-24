---
title: Filming the engine: a camera path and even footage
date: 2026-12-23
order: 3
summary: A camera that flies along keys, and fixed-step capture that stays even however slow a frame is to save, with slow motion.
topics: editor, image
cover: /images/2026-12-23-filming-the-engine/hallway.jpg
---

I wanted a short video of Mara walking in the dress, to show what the engine can do. The game could already save every frame at a fixed time step. What it lacked was a camera that moves with her, a way to film bigger than the monitor, and footage that stays even however slow a frame is to save.

This post describes how a camera move is stored, why capture needs a fixed step, and what I found when I filmed the first two videos.

> **In short**
>
> - **Goal:** film the game from a moving camera, evenly, at 1080p and at 4K, in real time and in slow motion.
> - **Approach:** a text file of camera keys with a smooth curve through them, and a capture mode in which the simulation advances by exactly one fixed step per saved frame.
> - **What worked:** fixed-step capture, which makes the footage even whatever a frame costs to save, and a step of 1/240 s, which gives four times slow motion at 60 frames a second.
> - **What did not:** a window larger than the screen came out smaller until I changed how it is created, and clothes did not simulate when the program started from another folder.
> - **Result:** a 27.7 s video at 1080p60 and a 30.6 s video at 4K, both without flashes or repeated frames.

![Mara walking down the hallway, one frame of the footage](/images/2026-12-23-filming-the-engine/hallway.jpg "A frame from the hallway shot, at 1080p.")

## Why a game cannot film itself in real time

A game normally advances by the time the last frame took. If a frame takes 12 ms, the world moves 12 ms. That is right for play and wrong for recording, for two reasons. Saving a 4K image to disk can take far longer than a frame, so the game would slow down while it saves and the recorded motion would jump. And the time per frame varies, so the footage would be uneven even if saving were free.

The fix is to cut the link between world time and clock time. In fixed-step capture, the world advances by one chosen step for every saved frame. If the step is 1/60 s, then 60 saved frames are exactly one second of world, however long each took to render and save. Played back at 60 frames a second, the video runs at real speed, evenly.

Slow motion follows from the same idea. If the step is 1/240 s and the video plays at 60 frames a second, each second of video holds a quarter of a second of world. Four times slow motion costs nothing extra in the game, because the simulation runs in small steps and the footage is simply more frames.

![Keys on a path, sampled at a fixed step](/images/2026-12-23-filming-the-engine/camera-path.svg "A smooth curve runs through the keys. Each saved frame is one step of world time.")

## The camera path

The camera moves along keys that I write in a text file. Each line holds a time in seconds, where the camera is, what it looks at, and, if wanted, the vertical lens angle and a focus distance. Commas or spaces separate the numbers, and a hash starts a comment.

The program reads the file and checks it. A line that cannot be used is reported with its number. Times must rise from one line to the next. With a focus distance of zero, everything is sharp.

Between keys the camera follows a smooth curve. For each value, which means each coordinate of the camera and of the target, the program uses a cubic curve through the keys. At each key its slope is the one between that key's two neighbours, measured over the time between them. This is a form of the Catmull-Rom spline, adapted to keys that are unevenly spaced in time. At the first and last keys the slope is zero, so the camera starts and ends at rest. Before the first key and after the last, the view holds still.

Why a curve and not straight lines between keys? A straight line changes direction suddenly at each key, and the picture jerks. A cubic with matching slopes has no jerk at a key, so the movement looks like a camera operator's.

Two more details are made for filming:

- The held flashlight is hidden, because it is a gameplay object.
- The path has its own start time, so a shot can begin after the clothes have settled. Simulated clothes need a moment to settle on her before they look right.

## Filming bigger than the monitor

For the second video I wanted her alone, up close, walking and running at real speed, and sharper than 1080p. I set a 4K window, and the image came out as 2564 by 1421 pixels. Windows had shrunk the window to fit the screen, so the capture was the size of the shrunk window.

The program now allows a window larger than the monitor, and the footage has the size that I ask for.

## What the footage showed

### A program that works from any folder

The live viewer showed a split hem on the dress in some runs. The cause was that clothes were not simulated at all when the program was started from another folder. The cloth network's file was searched for in the working directory, and not found. The file is now found in the same way as every other asset. This kind of fault is easy to miss, because the program started and ran. It simply drew garments without simulating them.

### Outlines and smears at 4K

A moving character left thin outlines and orange smears in the 4K footage, and the plain studio background made them clear. That fault is in the temporal resolve and is described in the [post on motion](/posts/2026-12-23-character-in-motion/).

## The two videos

The first video is 27.7 s long at 1080p and 60 frames a second. It has six shots, in the hallway and on the woods path, and I brightened it slightly for phones. One of the shots is shot from the side at four times slow motion.

![A side view in four times slow motion on the woods path](/images/2026-12-23-filming-the-engine/slow-motion.jpg "A frame from the side shot at four times slow motion, with a step of 1/240 s played at 60 frames a second.")

The second video is 30.6 s in 4K. It has ten angles in a plain dark studio, with her walking and running at real speed.

![Mara running in a plain studio, 4K footage](/images/2026-12-23-filming-the-engine/studio-run.jpg "A frame from the studio footage, reduced here from 4K.")

I checked the footage in two ways. A frame-to-frame difference showed no flashes and no repeated frames in any shot, and I looked through every shot for clipping and tearing.

## Limits

Two faults showed in the footage and remain:

- A clip that starts mid-stride at a jog shows a hole at the knee for its first half second, while the dress settles.
- After about five seconds of walking the hem has ridden up and bunches at the calves, and it does not fall back. Seen from behind it looks rough, so the video uses the earlier strides for that view.

Both come from the cloth. Neither is a fault of the camera or the capture.
