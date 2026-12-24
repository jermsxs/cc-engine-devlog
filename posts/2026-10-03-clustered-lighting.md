---
title: Clustered lighting, flashlight bounce and per-lamp bounce layers
date: 2026-10-03
order: 2
summary: Lights go into a 3D grid, lifting the eight-per-object limit. The flashlight now bounces, and a switchable lamp takes its baked bounce with it.
topics: lighting, performance
cover: /images/2026-10-03-clustered-lighting/bounce-corridor.jpg
---

After the lightmaps, three things in my lighting still did not behave like light. A long wall or a large floor that several lamps reach could miss some of them, because each object used only its eight strongest lights. The flashlight lit what its beam hit and nothing around it. And when the hallway scare made nearby lamps gutter, the walls kept the soft light those lamps had been bouncing, so the corridor never went properly dark.

> **In short**
>
> - **Goal:** light every pixel with every light that reaches it, make the flashlight light its surroundings, and let a lamp take its bounce light with it when it goes out.
> - **Approach:** a 3D grid of light lists (clustered forward lighting), a virtual light placed where the beam lands, and separate bake layers for lamps that scripts can change.
> - **What worked:** culling lights per grid cell in a compute shader, and scaling a baked layer by the lamp's current brightness.
> - **What did not:** the first layer version cost up to 0.14 ms per frame even when nothing changed, and the bounce measurement at first rejected every pixel.
> - **Result:** 127 lights plus the flashlight instead of 63, with cost within noise (-0.06 to +0.07 ms per pose), and a lamp's bounce that fades to zero when it is switched off.

## Why eight lights per object was a problem

Every frame the CPU chose up to eight lights for each object, and the pixel shader looped over only those. That is cheap, but an object has one list for all its pixels. A floor that runs the length of the hallway gets one list of eight, even though the lamps near one end differ from those near the other. Lights with close scores also swapped places as the camera moved, which a keep-your-slot rule hid, but the limit remained.

> **Background: three ways to light a pixel with many lights.** A pixel's light is the sum of every light that reaches it. The question is how the pixel learns which lights those are.
>
> - **Naive forward rendering** loops over every light for every pixel. It is exact, but most tests are for lights too far away to matter.
> - **Tiled forward rendering** divides the screen into 2D tiles, such as 16 by 16 pixels, and a compute shader builds one list per tile. But a tile is a column from the camera to infinity. If it contains a near wall and, through a doorway, the far end of the hallway, its list holds every light along that depth, and every pixel pays for all of them.
> - **Clustered forward rendering** adds slices along the depth axis, making a 3D grid. Each cell, a cluster or froxel (a voxel shaped like a piece of the view frustum), has its own list. The near wall and the far doorway now fall into different cells, so each takes only the lights near it.

My grid is 24 tiles across the screen, 14 down and 24 slices deep: 8,064 clusters. The slices are not equally thick. Their boundaries are placed at

```text
depth(k) = near * (far / near)^(k / 24)      near = 0.1 m, far = at most 50 m
```

so each boundary is the same multiple of the previous one, about 1.3 times for a 50 m range. A cell near the camera is a thin slab and a distant one is a thick slab. A tile's width on screen grows in proportion to depth, so making slice thickness grow in proportion to depth keeps every cell about the same shape. Equal slices would spend almost all their cells on the distant view.

![A camera frustum cut into tiles and slices](/images/2026-10-03-clustered-lighting/cluster-slices.svg "A top view of the grid: a light's range overlaps three cells and is listed in only those, and slices are thin near the camera and thick far away.")

## Building the lists

A compute shader runs once per frame with one thread per cluster. Each thread builds a sphere around its cell's eight corners. The sphere is slightly larger than the cell, so a light may be listed for a cell it does not quite reach, but is never left out of one it reaches. The thread tests every light against that sphere and rejects a light if:

- its range sphere does not overlap the cell's sphere, or it is switched off, or it is clipped to a room box and the cell is outside it;
- it is a rectangle light and the cell is behind the panel, since a panel emits only forwards;
- it is a spot and the sphere lies outside the cone. The distance from the sphere's centre to the cone's surface is `cos(outer) * across - sin(outer) * along`, where `along` is the distance along the axis and `across` the perpendicular distance. If it exceeds the sphere's radius, the sphere is outside.

The surviving indices go into a fixed slot of a list buffer, with the count first. A cluster holds at most 32 lights. If more reach it, the count still rises so that a debug view can show the overflow, and the extra lights are dropped. The flashlight is tested first, so a full cluster never drops it.

In the pixel shader, a pixel finds its cluster from its screen position and view depth, then loops over that list:

```text
tile  = floor(pixel / screenSize * (24, 14))
slice = floor(log(viewDepth / near) * 24 / log(far / near))
```

Cost now follows the number of lights near each pixel and not the number in the scene. A lamp in a closed room costs only where it shines.

![Lights per pixel with per-object and per-cluster selection](/images/2026-10-03-clustered-lighting/lights-per-cluster.jpg "A debug view of how many lights each pixel shades in the foyer: left, regions follow object outlines; right, regions follow the cluster grid.")

The final image should not change with this kind of work, and it did not: the mean difference from the old renderer was 0.05 to 0.2 out of 255. I tested the culling by brute force: 300 random lights of every kind were checked against 400 random visible points from two cameras, and whenever a light reached a point, that point's cell listed it. None was missed. On the benchmark the cost was within noise, and the lists use 1 MB of video memory.

## A flashlight that bounces

A torch shone at a wall makes the wall glow and faintly light the space around it. In my renderer it lit only the surface it hit.

Light that reaches a point after reflecting off another surface is indirect light. The offline bake follows it for the lamps, but the torch moves, so it cannot be baked. A cheaper approximation is a virtual light: treat the lit patch as a new source placed where the beam lands. A diffuse patch scatters light evenly, so a small area `A` of radiance `L` acts like a source of intensity about `L * A` facing away from the surface.

After the scene is drawn, a compute shader samples the lit image over a disc as wide as the beam's inner cone, about 200 samples. A parallel reduction in group memory averages the light leaving the surface (before exposure), the surface normal from the depth prepass and the view depth. It also counts how many samples hit a surface within the beam's reach, as coverage. The CPU reads the result a couple of frames later and creates a spot light 5 cm off the surface, facing along the normal:

- Its intensity is the measured radiance times the footprint area (`pi * r^2` times coverage), and its colour is the surface's colour, so a red wall glows red.
- Its cone is open to 88 degrees so it spreads like a flat patch, and its range ends where the light falls to 0.002, which is `sqrt(intensity / 0.002)` metres, clamped between 0.5 m and 8 m.
- It casts no shadow, goes through the clusters like any light, and eases in and out over a tenth of a second so the flicker and the frames before a reading arrives do not show.

![The corridor with the flashlight bounce off and on](/images/2026-10-03-clustered-lighting/bounce-corridor.jpg "The same view with the bounce off and on and exposure held fixed. The change is slight: the door frame and the floor beside the lit wall pick up some light.")

At first the bounce never appeared, because the measuring pass found no surfaces. To turn a device depth value back into a distance in metres, the shader computes `P43 / (depth - P33)`. I had added a guard that treated a non-positive denominator as invalid, but with my projection the denominator is always negative in front of the camera, so the guard rejected every pixel. A check meant to prevent a division by zero was the bug.

## Lamps that take their bounce light with them

Baked light is fixed in a texture, so when a script made a lamp gutter or switched it off, the walls kept the light that lamp had bounced into them. Light is linear in its sources: a scene lit by lamps A and B is exactly the scene with only A plus the scene with only B. That allows a bake to be split. Steady lamps go into a base bake, and each lamp that a script may change gets a bake of its own, a layer.

A lamp marked switchable has its bounce baked into a layer, for both the lightmap and the probe grid. While the game runs, the layer is multiplied by the lamp's current brightness divided by its brightness at bake time: half as bright gives half the bounce, and off gives none. A scene can have three switchable lamps, because each costs a bake pass and memory. In the hallway, the three lamps nearest the closet scare are switchable, and the bake takes 7 s for four passes.

A test bakes one room twice, with a lamp in the base and as a layer. Base plus layer must match the whole bake within 6 percent for the lightmap and 10 percent for the probes. The tolerance is needed because both bakes are estimates from random rays.

![The hallway's indirect light with a lamp on and off](/images/2026-10-03-clustered-lighting/indirect-on-off.jpg "Indirect light, brightened threefold, beside one wall lamp: on (left) and switched off by a script (right), so that lamp's bounce leaves with it while the other lamps' stays.")

On screen, the indirect light in view went from 23.4 to 15.9 to 7.8 as the lamp went from on to half brightness to off. The remainder is the other lamps' bounce.

### Making layers free when nothing changes

The first version cost up to 0.14 ms per frame in the hallway even though every lamp was at its baked brightness, for two reasons.

- **The compiler did not skip the layers.** The fog and the probes added each layer after testing whether its scale was zero. GPU threads run in groups that execute the same instruction, so a conditional is cheap only if the whole group agrees, and the compiler may run both sides and select the result. It read the layer and multiplied it by zero.
- **A lamp at its baked brightness was not at its baked brightness.** The bake multiplies a light's colour and intensity in a different order than the renderer, so the lamp came out at 0.9999999 of it, and the layers were read every frame.

The GPU now keeps the whole bake as its first layer and adds a lamp's layer only while that lamp is away from its baked brightness, behind a single test the compiler keeps. Within 0.1 percent counts as unchanged. With the lamps steady, the layers cost nothing I can measure.

One fault came out here: switching the flashlight off hung the GPU. The culling shader combined "a flashlight exists" and "it reaches this cluster" in one condition, and HLSL evaluates both halves. With the flashlight off its index was -1, so the second half read light number -1. A buffer bound as a root descriptor has no bounds check, so the read hung the GPU and Windows reset it. The test is now an explicit branch.

## Results

With the layers, the hallway costs -0.02 to +0.05 ms per pose and 8 MB of video memory. The house, which has no switchable lamps, shows -0.01 to +0.07 ms, which is the flashlight bounce's real cost now that its light is no longer frozen at the first pose. The house bake stays at 10 s. A scene holds 127 lights plus the flashlight, up from 63.

One problem remained. The globe of a lamp that had gone out still glowed, and the baked reflections still held its light.
