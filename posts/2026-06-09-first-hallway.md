---
title: Lamp falloff, a shadow map and a flashlight for the hallway
date: 2026-06-09
order: 1
summary: How I gave lamps a finite, tunable falloff, added a filtered shadow map and a flashlight, and turned the scene into data that the running game reads.
topics: lighting, scenes
cover: /images/2026-06-09-first-hallway/lamp-pool-flashlight.jpg
---

On 6 June the engine could draw a lit, textured corridor, but the light was crude: every lamp reached every wall, nothing cast a shadow, and the only way to change the scene was to edit code. On 8 and 9 June I changed that. Lamps got a falloff curve with a defined radius, one light got a shadow map, a flashlight was added, and the hallway became data that the running game reads instead of code.

I took no screenshots on those two days. The picture below is a later render from 27 September that shows what the same lamp, shadow and flashlight code produces on a wall with a door.

> **In short**
>
> - **Goal:** pools of warm light with dark between them, a shadow to anchor surfaces, and a scene an editor could change.
> - **Approach:** a lamp falloff with a finite reach, a 2048-pixel shadow map with a 13-tap soft filter, a camera-mounted spot light, and the scene stored as entities and components.
> - **What worked:** the falloff curve gave compact pools of light, and moving the scene into data allowed tests that need no GPU.
> - **What did not:** the first flashlight lit walls into a flat bright disc and erased the plaster pattern, so I changed how the beam multiplies the material.
> - **Result:** a dark loop corridor with lamp pools, one shadow and a readable flashlight. Several parts were still hard-coded for this one corridor.

![A green-grey plaster wall with a wall lamp and a closed wooden door, lit inside a round flashlight cone](/images/2026-06-09-first-hallway/lamp-pool-flashlight.jpg "The warm pool beside the lamp, the circular flashlight cone and the darkness outside both come from the June lighting code.")

## How a frame is drawn

The renderer is a forward renderer, and it writes to a floating-point image. Both choices shape everything below.

> **Background: forward rendering and HDR**
>
> A forward renderer draws each mesh once. For every pixel a triangle covers, the pixel shader reads the material, loops over the lights that reach the pixel, adds their contributions and writes the final colour. The alternative, deferred rendering, first stores surface properties in several full-screen images and lights those afterwards. It handles very many lights well but needs more memory bandwidth and copes badly with transparent surfaces. A narrow corridor with a dozen lamps does not need it.
>
> The shader writes to an off-screen image in the format `R16G16B16A16_FLOAT`, so a pixel can hold values above 1.0. This is high dynamic range, or HDR. A bare bulb is hundreds of times brighter than a wall in shadow, and a target limited to 0 to 1 would clip both to white before any later effect could use the difference. A display can only show 0 to 1, so the last step, tone mapping, compresses the HDR values with the curve `color / (color + 1)` and a gamma encode. A lamp at 100 and one at 16 still end at distinct values, 0.995 and 0.973.

A frame has three passes. The shadow pass draws the scene's depth from a light into a depth texture. The scene pass draws every mesh with lighting and shadows into the HDR image. The post pass reads that image and adds lens distortion, chromatic aberration, bloom, vignette, grain and tone mapping.

![Three passes: a shadow pass writing a depth map, a scene pass writing an HDR image, and a post pass writing the screen](/images/2026-06-09-first-hallway/frame-passes.svg "The three passes of one frame and the image each one writes.")

## Lamp falloff with a defined radius

How light declines with distance decides whether a room looks lit by lamps.

> **Background: the inverse-square law**
>
> A small bulb emits a fixed amount of light in all directions. At distance `d` that light is spread over a sphere of area `4 * pi * d^2`, so the light per unit area falls with `1 / d^2`. Doubling the distance leaves a quarter of the light on each patch of wall.
>
> A renderer cannot use this unchanged. At `d = 0` the value is infinite, and it never reaches zero, so every light would affect every pixel. A shader loops over all lights that reach a pixel, so each lamp should have a finite reach. Real bulbs also have a size: near a glass shade the light does not diverge as `1 / d^2` predicts.

With `d` the distance from lamp to surface, `s` the lamp's source radius and `R` its range, the shader computes:

```hlsl
e       = max(d - s, 0);                       // distance from the edge of the source
range   = pow(saturate(1 - e / R), p);         // eases to zero at R
inverse = 1 / (1 + e * e * k);                 // finite at the lamp, ~1/e^2 far away
atten   = range * lerp(1, range, 0.8) * inverse * shaping;
```

Measuring from the edge of the source removes the infinity, because the surface of the shade is already at `e = 0`. The inverse term is the inverse-square law with a constant added: it equals 1 at the source and behaves like `1 / (k * e^2)` far away. The range window brings the lamp to exactly zero at `R`, and applying it a second time at reduced strength makes the pool more compact. The `shaping` term gives a wall-mounted lamp its pool shape against the wall and floor.

The June scene file uses `p = 2.78`, `k = 0.90`, `s = 0.10 m` and `R` of about 4.7 m. Without `shaping`, the light relative to the value at 0.5 m is:

| Distance from lamp | Inverse square only | My function |
|---|---|---|
| 0.5 m | 1.000 | 1.000 |
| 1 m | 0.250 | 0.366 |
| 2 m | 0.063 | 0.039 |
| 3 m | 0.028 | 0.004 |
| 4 m | 0.016 | 0.0002 |

Within about a metre the curve is flatter than the physical law, which keeps the area around the shade from blowing out. Beyond two metres it is much steeper, because the range window pulls it to zero. That gives separate pools of warm light with dark between them, and each lamp can be skipped beyond 4.7 m. The cost is that the curve is a tuned look, not a physical measurement, so the constants live in the scene data.

## One shadow map

A shadow tells the eye where a surface is and what lies between it and the light, and a lit scene without occlusion looks flat.

> **Background: how a shadow map works**
>
> The scene is first rendered from the light's point of view, storing only depth. The result, the shadow map, records the distance to the nearest surface in each direction. When the camera draws a pixel, the shader transforms its position into the light's view and compares its depth with the stored one. If the pixel is farther from the light, something closer blocks it and it is in shadow.
>
> The map has finite resolution, which causes two artifacts. Shadow acne appears when a sloped surface compares against a texel that covers a range of depths, so parts of it shadow themselves. A bias that moves the receiver toward the light fixes it, and the bias must grow with the slope. Too much bias detaches the shadow from the base of the object, which is called peter-panning. A single comparison also gives a hard edge that shows the texel grid. Percentage-closer filtering (PCF) compares several neighbouring texels and averages the results for a soft edge, at the cost of one texture read per tap.

My map is 2048 by 2048. The shadow camera is a perspective camera with a 78 degree field of view, and its target, height and back offset are scene settings. The comparison is:

```hlsl
float slope = 1.0 - saturate(receiverNoL);
float bias  = gShadowSettings.y * (1.0 + slope * 1.85);   // base 0.006
visible     = (receiverDepth - bias > mapDepth) ? 0.0 : 1.0;
```

The filter takes 13 taps around the pixel, with weights that add up to 1 and a step of 3 texels. The result is blended with a strength of 0.72, so a shadowed pixel keeps 28 percent of its light instead of going black.

Only one light has a shadow map. Each shadowed light costs a depth pass over the scene and needs its own map, so I started with the light that matters most.

## A flashlight that keeps the wall readable

The flashlight is a spot light attached to the camera, toggled with the L key. Its range is 9.2 m, the inner cone is 13 degrees, the outer cone 33 degrees, and it has a cool white colour and a small flicker.

> **Background: a spot light**
>
> A spot light is a point light restricted to a cone. The shader takes the dot product between the beam's axis and the direction to the pixel, which gives the cosine of the angle between them. Inside the inner cone the light is at full strength, outside the outer cone it is zero, and between them it blends. Real torches have a soft edge, so the blend uses a smooth curve.

I compute `cone = smoothstep(outerCone, innerCone, coneDot)` on the two cosines and raise it to an edge-softness exponent. Distance has its own range term.

The first version failed. It lit walls into a flat bright disc, which removed the plaster pattern exactly where the player was looking. I changed the diffuse term to multiply the real material colour, scaled by the ambient-occlusion value, so the wall texture stays readable inside the cone, as in the picture above.

## The scene becomes data

The largest structural change had no visible effect. The hallway had been built in C++ from a description. It needed to become data that the game reads and an editor can change.

> **Background: entity-component systems**
>
> A game object such as a lamp has a position, a mesh, a light and a name. A common first design is an inheritance tree, where `Lamp` derives from `Light`, which derives from `Object`. It is hard to extend, because a lamp that is also a switch has to choose a parent.
>
> An entity-component design separates identity from behaviour. An entity is only an integer identifier. A component is a plain struct of data, such as a transform or a light, that belongs to an entity by holding its identifier. A lamp is an entity with a transform, a mesh renderer and a light. Adding a switch means adding an interactable component, with no change to a class hierarchy. Systems then work on the components they care about.

My entity is a `uint32_t`, and each of the 14 component types lives in its own `std::vector`. This is not a cache-optimised design, and a scene of this size does not need one. The scene can be written to and read from JSON with stable identifiers, so an object keeps its identity between saves.

What changed was who owns the data at runtime. The application now builds the render scene from the entity scene, and the runtime's changes, such as interaction activation, lamp flicker and the movement of a door, are made on the entity scene instead of a second hard-coded structure. This is the groundwork for an editor, because an editor can only edit data. It also gave me tests that run without a GPU: the hallway's boxes, lights and interactions must all exist as entities.

## What I removed, and what was still wrong

Until then every object was a box, including picture frames, lamp fixtures, grime strips and floor scuffs. I added a glTF mesh importer and removed about 230 lines of box stand-ins, because they hid the fact that no authored props existed. I also kept scares out of the renderer, since a scare belongs in a trigger and a script. The hallway itself became a square loop with lamps on four sides.

## Results

At the end of 9 June I had a dark loop corridor with lamp pools of a defined radius, one shadow map, a flashlight that keeps the wall material readable, the post effects and a scene stored as entities. I checked it with tests and by running the game, and I have no frame-time measurements from those days.

Several things were still wrong. The lighting contained terms written for this one corridor, the floor reflection was a fake that depended on lamp positions, only one light cast a shadow, and there were no authored props.
