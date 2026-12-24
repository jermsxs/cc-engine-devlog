---
title: Cutting GPU time by 45% and moving to one GGX lighting model
date: 2026-09-28
order: 3
summary: Culling and a depth prepass halved GPU time with no visible change, then one physically based GGX model replaced the hallway-specific shader code.
topics: lighting, materials
cover: /images/2026-09-28-lean-renderer-pbr/closet-door.jpg
---

By 28 September the engine drew a convincing dark hallway, but the scene shader knew which hallway it was drawing. It contained the corridor's coordinates, its floor and ceiling heights, reflection streaks painted onto the floor, lamp pools painted onto the walls, contact darkness at known seams and a hand-built flashlight. It looked right from the angles I had tuned and would not work in any other room. The editor I am building has to light any room, so the shader had to stop depending on this one.

I set a budget of about 11 ms per frame at 1440p on an RTX 3060-class GPU, aiming at the look of Resident Evil 7 and Village, and worked in two steps. The first made the renderer cheaper without changing the picture. The second removed the hallway-specific code and lit every surface with one physically based model.

> **In short**
>
> - **Goal:** a cheaper renderer, and a lighting model that works in any room.
> - **Approach:** cull what cannot be seen and add a depth prepass, then replace the hand-tuned shader with GGX microfacet shading, tested against energy conservation.
> - **What worked:** back-face culling gave the largest gain, and the physically based shader came out at 250 lines instead of 886.
> - **What did not:** the usual diffuse weighting let a white surface reflect up to 128% of the light it received. A white furnace test found it.
> - **Result:** the start pose went from 5.93 ms to 0.70 ms of GPU time. Every change meant to keep the image unchanged was pixel-identical on the benchmark.

![Six hallway poses after the physically based shader](/images/2026-09-28-lean-renderer-pbr/pbr-bench-after.jpg "The six benchmark poses after the switch: the plaster and wood read as materials, and the lamps make real pools of light.")

## Measuring first

Film grain and the flashlight flicker both read the clock, so two runs of the same build never produced the same image. I changed the benchmark to freeze shader time. Two runs of one build now match pixel for pixel, and timings repeat within about 1%. Every change below was compared with the previous state for GPU time and for pixel differences. The numbers come from a Debug build on an RTX 4070 at 1440p, rendering six fixed camera poses.

## Where the time went

A forward renderer costs roughly the vertices it transforms plus the pixels it shades, and here the pixel shader was the expensive part. Most of the gain came from shading fewer pixels and submitting less geometry.

> **Background: culling and the depth test**
>
> A triangle has a front and a back, decided by the winding order of its vertices on screen. The back faces of a closed mesh point away from the camera and are always covered by front faces, so back-face culling drops them before shading. Frustum culling works on whole objects: an object's bounding box is tested against the six planes of the camera's view volume, and an object entirely outside is never submitted.
>
> The GPU can also run the early depth test: if a nearer surface is already stored at a pixel, the new fragment is rejected before its pixel shader runs. That only works if the shader cannot change the outcome. A shader containing `discard` may throw a pixel away, so the hardware cannot write depth early and the optimisation is lost for everything drawn with that shader.

**Back-face culling** was the largest single gain. Every triangle was being drawn from both sides, and the old shader also discarded some floor and wall faces per pixel, which disabled the early depth test for all of them. Those discards depended only on which face was being drawn, so the CPU now skips those faces and the picture stays identical. Opaque draws cull back faces. Double-sided materials and mirrored objects use a separate two-sided pipeline, and a separate alpha-tested pipeline is the only one that may discard. The scene pass became 28 to 50% faster.

**Frustum culling** reduced the starting pose to 25 drawn objects out of 70.

**A depth prepass** removes overdraw. In a forward renderer a pixel can be shaded several times, for example a far wall and then a nearer door drawn over it. A prepass draws all opaque geometry once with a vertex shader only, which fills the depth buffer. The lighting pass then runs with the depth known, and each visible pixel is shaded once. The cost is submitting the geometry twice, and the prepass must use the same vertex shader as the main pass so the depths match exactly. I would add it only if it measured faster, and it did, by another 3 to 26%, mostly in long corridor views where many surfaces line up behind each other.

| Pose | GPU frame before | after |
|---|---|---|
| south_start | 5.93 ms | 2.88 ms (−51%) |
| east_closet_door | 4.70 ms | 2.96 ms (−37%) |
| north_corridor_long | 5.87 ms | 2.98 ms (−49%) |
| north_locked_door | 5.02 ms | 2.78 ms (−45%) |

The picture changed very little. At most 196 of 3.7 million pixels differ per pose, all at seams where two coplanar faces tie in depth and the later one now wins. Turning culling off again made the images match exactly.

## How physically based shading works

The scene shader was still the old one. To replace it I needed a model that behaves correctly for any light and any material.

### Light leaving a surface

For each pixel the renderer computes radiance, the light travelling from the surface point toward the eye. It equals the light the surface emits plus, summed over every direction `l` in the hemisphere above the surface, the radiance arriving from `l`, times the surface's reflectance for that pair of directions, times the cosine of the angle between `l` and the normal `n`:

```
Lo(v) = Le(v) + ∫ f(l, v) · Li(l) · (n·l) dl
```

The cosine exists because light arriving at a grazing angle is spread over a larger area. A point or spot light arrives from one direction, so the integral becomes a sum with one term per light. For each light I compute how much light arrives (intensity, falloff, cone, shadow) and evaluate the reflectance function `f` once.

### The BRDF

`f` is the bidirectional reflectance distribution function (BRDF): for light arriving from `l`, the share that leaves toward `v`. A plausible one obeys two rules. Reciprocity means swapping `l` and `v` gives the same value. Energy conservation means the integral of `f · (n·l)` over all `l` is at most 1, because a surface cannot return more light than it receives.

I split `f` into diffuse and specular parts. **Diffuse** light enters the material, scatters and leaves in an effectively random direction, so the surface looks the same from every angle. I use the Lambert model, `albedo / π`. The `π` normalises it, since the cosine-weighted integral of a constant over the hemisphere is `π`.

**Specular** light bounces off the surface itself. At microscopic scale even a smooth-looking surface is made of tiny facets, each a perfect mirror. A facet reflects light from `l` toward `v` only if its normal points along the half vector `h`, the normalised sum of `l` and `v`.

![The vectors n, l, v and h at a surface made of microscopic facets](/images/2026-09-28-lean-renderer-pbr/microfacet.svg "Only the facets whose normal equals the half vector h send light from l toward v.")

The standard microfacet form, due to Cook and Torrance, multiplies three terms:

```
f_spec = D(h) · F(v, h) · G(l, v) / (4 (n·l) (n·v))
```

- **D, the normal distribution,** is the share of facets whose normal is `h`. A rough surface has facets pointing in many directions, so `D` is wide and low. A smooth one has a narrow, tall `D`.
- **F, Fresnel,** is the share of light reflected instead of absorbed. It depends on the angle, and every material tends toward full reflectance at grazing angles. Looking along the floor toward the far end of the hallway shows the lamps, not the wood.
- **G, geometry,** is the share of those facets visible to both the eye and the light, instead of hidden behind neighbouring facets.

I use **GGX** for `D`, with `α` the square of the roughness, which spreads the visible change evenly across the slider:

```
D(h) = α² / ( π · ((n·h)² (α² − 1) + 1)² )
```

GGX has a sharp core and a long, slowly falling tail, which matches measured highlights better than a Gaussian-like lobe: a lamp reflected in a glossy floor shows a bright centre inside a wide faint halo. Roughness is clamped to 0.045 so a highlight never collapses to a one-pixel speck. Fresnel uses Schlick's approximation, `F = f0 + (1 − f0) · (1 − v·h)^5`, where `f0` is the reflectance when looking straight at the surface. For `G` I use Smith's height-correlated form and fold the `4 (n·l)(n·v)` denominator into it.

Metalness decides the colour of the reflection. Paint, plaster and wood reflect about 4% of light, untinted, and the rest becomes diffuse. A metal has no diffuse part and reflects with `f0` equal to its own colour, so the shader blends with `f0 = lerp(0.04, baseColor, metallic)`.

### Energy conservation, tested

Diffuse and specular share one budget of incoming light, and light the specular lobe reflects is not available to the diffuse lobe. A common approximation scales the diffuse term by `1 − F` for each light.

I wrote the BRDF once in HLSL and once in C++ so that I could test it. One test is a white furnace: a white surface sits in a uniform environment of radiance 1, and the total reflection must not exceed 1 at any view angle. It integrates the specular lobe with GGX importance sampling. The test showed that the `1 − F` weighting let a white dielectric reflect up to 128% of the light it received at grazing angles. That factor describes one light direction, while the diffuse term has to leave room for the lobe's total reflectance at the current view angle. I now weight diffuse by `1 − EnvBRDF(f0, roughness, n·v)`, where `EnvBRDF` is Karis's analytic fit of that total reflectance. The worst case is 105%, which is the error of the fit itself.

### Lights

Brightness follows the inverse square law in a windowed form, `saturate(1 − (d / range)^4)² / max(d², radius²)`. The window forces a light to exactly zero at its range, which allows a per-object light list. The `max` with the bulb radius stops the result going to infinity next to the lamp. For each object the CPU picks the 8 lights that matter most, with the flashlight always included, and a light keeps its slot unless a newcomer is at least 10% stronger, so lights do not flicker in and out as the camera moves.

## What I removed

Floors and walls became ordinary library materials, going through the same path as the glTF door and lamp. The scene shader went from 886 lines to about 250, and about 20 hallway-specific functions are gone. A shader test now fails if the retired hallway terms come back.

Once walls could cast shadows, the wall around each lamp darkened in a hard wedge. The wall was shadowing its own lit side, because its front face sat at almost exactly the depth stored in the shadow map. Drawing back faces into the shadow map fixed it: a wall is a closed box, so its back face lies 8 cm behind the lit face, and the lit surface passes the depth comparison.

![A hard shadow wedge on the wall, and the same wall fixed](/images/2026-09-28-lean-renderer-pbr/shadow-wedge.jpg "Left: the lamp's own wall shadowing itself in a wedge. Right: the fixed, smooth pool of light.")

## Results

| Pose | GPU frame before | after | Scene pass before | after |
|---|---|---|---|---|
| south_start | 2.87 ms | 0.70 ms | 2.56 ms | 0.38 ms |
| east_closet_door | 2.94 ms | 0.66 ms | 2.63 ms | 0.35 ms |
| north_corridor_long | 2.95 ms | 0.68 ms | 2.63 ms | 0.36 ms |
| north_locked_door | 2.76 ms | 0.61 ms | 2.44 ms | 0.28 ms |

Together with the culling work, the start pose went from 5.93 ms to 0.70 ms. The forward pass now sits well inside its 2.5 ms budget on this card, which leaves room for shadows, ambient occlusion, reflections and fog.

![A wall lamp grazing the plaster beside a closet door](/images/2026-09-28-lean-renderer-pbr/closet-door.jpg "Lamp light skimming the plaster brings out its relief, while the door and frame sit in the gloom.")

The picture is not finished. With the painted tricks gone, the floor lost its fake gloss, and the space between the lamps is flat and very dark.
