---
title: A modelled flashlight held in the player's hand
date: 2026-10-14
order: 1
summary: The flashlight becomes an object in the player's hand, with its beam leaving the lens, held back from walls and lowered out of view when inspecting.
topics: gameplay, scenes
cover: /images/2026-10-14-a-flashlight-in-hand/after-closet.jpg
---

Until now the flashlight was a spot light that the renderer placed at a fixed offset from the eye. Nothing was drawn, the light never moved separately from the view, and only a debug key switched it. First-person horror games show a torch in the player's hand, with a beam that leaves it and a click to turn it off. That small object does a lot for the feeling of being in the room, so I built it properly.

> **In short**
>
> - **Goal:** a visible flashlight in the hand whose beam starts at its lens, and which behaves near walls and while inspecting objects.
> - **Approach:** the torch is an ordinary world object whose transform is rebuilt every frame from the eye, with the beam attached to it as a spot light.
> - **What worked:** turning only the beam, not the model, when the torch is pushed against a wall, and dimming the beam for very near surfaces.
> - **What did not:** tipping the whole model down against walls swung its body across the view, and aiming the beam before the torch moved made it miss close objects.
> - **Result:** a torch that sways, lags, clicks and lowers out of view, at no measurable GPU cost.

![The held torch at the closet door](/images/2026-10-14-a-flashlight-in-hand/after-closet.jpg "The held torch at the bottom of the frame as I approach the closet door. The beam leaves from the lens.")

## Two ways to draw a held item

A first-person game shows an item in the player's hand, called the view model. There are two common ways to draw one.

1. **A separate view-model pass.** The item is drawn with its own camera, often with a narrower field of view and a separate depth range, and its depth is cleared or squeezed so it can never intersect a wall. It always looks the same size on screen. It does not receive the scene's lighting and shadows without extra work, and it needs a second set of render state.
2. **A world object that follows the camera.** The item is an ordinary object whose transform is recomputed every frame from the eye position and orientation. The scene lights and shadows it like anything else. It can intersect a wall, so the code has to prevent that.

I use the second, so that the torch is lit by the same light as the room. The torch is modelled in Blender: about 22 cm long, with a rubber tail cap, a ribbed grip, a flared head with a reflector cup, an emissive lens, a thumb switch and a lanyard loop. Its materials use the engine's wear and grime layers. The origin is at the grip and the beam axis is +Z.

## Building the pose each frame

The transform is a chain of small, smoothed offsets from the eye:

```text
model pose = eye pose
           + a fixed offset low and to the right of the view
           + lag behind the view's turn
           + sway from the steps
           + tilt from a lean
           + a click dip
           - a pull back from walls
```

- **Lag.** The torch trails a turn by up to 6 degrees and then catches up, so it feels as if it has mass.
- **Sway.** It moves 7 mm side to side at half the head bob's rate and 4 mm up and down at the bob's rate, scaled by the same walking weight as the bob so it stops when I stand still.
- **Lean.** It tilts with the head when I lean.
- **Click.** It dips 6 mm for 0.12 s when I press F, and F switches the torch in the game and in the editor's Play mode. The lens glows only while it is on. A thumb switch is its own small model, drawn just before the torch; it moves 2.5 mm into the body at the peak of the click and rests 1 mm in while the torch is on.

The beam is a spot light that starts at the lens and points along the torch. It is attached in the torch's own space, so it follows every term of the chain and its shadows move with the hand. The torch model casts no shadow and is never saved with the scene. A script can switch it with `Flashlight.On = false;`, which scares that put the light out will use.

## Walls

Because the torch is an object in the world, pressing against a wall pushed it through the wall. A ray from the eye to the lens now pulls the torch back toward the shoulder by up to 22 cm, so the model never goes through.

The screen still went black against a wall. My first fix tipped the torch downward, which was not enough: turning the whole model onto the wall swung its body across the view. What worked was to turn only the beam. As the torch is pulled back, the beam turns toward the spot the view rests on, completely once the torch has been pulled back by 6 cm. The wall at my face stays lit and the model holds still.

A wall very close to the lens has a second problem. Light falls off with the square of the distance, so with the lens 20 cm from a wall the patch is (1.2 / 0.2)^2 = 36 times brighter than at 1.2 m and blows out to white. A ray from the lens along the beam now finds the nearest surface. A surface closer than 1.2 m is lit as if it were 1.2 m away, with the dimming eased at 12 per second so the beam does not flash as it sweeps over an edge.

![A wall at close range, before](/images/2026-10-14-a-flashlight-in-hand/wall-before.jpg "Before: the patch glares to white.")

![A wall at close range, after](/images/2026-10-14-a-flashlight-in-hand/wall-after.jpg "After: the plaster texture shows through the patch.")

## Getting out of the way while inspecting

When I picked up an object to inspect it, the torch stayed in view and covered the object. While inspecting, the model now eases down 30 cm, back 8 cm and tips 35 degrees down, with the same smoothed blend as the inspect itself, so that by the time the object is close the torch is below the bottom edge of the screen. The light stays in the hand. The beam still starts where the lens was and turns onto the object, so the object is lit from just below the eyes.

This exposed a second fault. I had computed the beam's aim before the torch turned, but turning moves the lens, so with an object 0.3 to 0.75 m away the beam missed it. The beam is now aimed from where the lens ends up. A test checks that the torch's grip and lens are more than 50 degrees below the view and that the beam points at the object.

![Inspecting a book, before](/images/2026-10-14-a-flashlight-in-hand/inspect-before.jpg "Before: the torch covers the corner of the book, and the lit patch is up and to the left of it.")

![Inspecting a book, after](/images/2026-10-14-a-flashlight-in-hand/inspect-after.jpg "After: only the book is in view, lit by the beam.")

## Making the torch readable

The torch first read as a hole, because its body and grip were near-black metal.

> **Background: metals and dielectrics.** A dielectric is any non-metal, such as plastic, paint or rubber. It reflects a small, roughly fixed share of light, about 4% at normal incidence and more at grazing angles, as a white sheen, and it shows its own colour from light that scatters inside the material. A metal has no inside scattering and reflects its own colour. A near-black metal therefore reflects almost nothing and looks like a hole, while a near-black dielectric still catches a faint sheen on its edges.

Black anodising is a dyed oxide coat, which is a dielectric. I changed the coat to a satin dielectric with the 4% sheen, so the grip's ribs, the rounded head and the worn collar now show in lamp light. The bare-metal wear on the edges is unchanged. The thumb switch changed from black to grey rubber so that it shows against the collar.

![The held torch in the corridor after the change](/images/2026-10-14-a-flashlight-in-hand/corridor-after.jpg "After the change, the satin coat shows the torch's shape against the floor. Before, it was a black silhouette.")

## Results

The torch is a lit, shadowed, animated object in the hand. Benchmarks showed no measurable cost: GPU frames were 3 to 5% faster after the change, which is within noise.

Two limits remain. The torch's click has no sound yet, since audio is not built. And each screenshot taken through the editor's automation interface holds its frame for about 300 ms, because encoding a 2560 by 1392 image happens on the main thread; a worker thread would remove it.
