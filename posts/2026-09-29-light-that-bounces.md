---
title: Baked bounce light and reflection probes for a dark hallway
date: 2026-09-29
order: 3
summary: How baked irradiance probes and box-projected reflection probes add bounce light and room reflections to a static hallway for about 0.3 ms.
topics: lighting
cover: /images/2026-09-29-light-that-bounces/bench-after.jpg
---

Looking again at the reference, the thing my hallway lacked most was light that bounces. In the reference the ceiling, the far walls and the end of the corridor glow softly from the lamps. In my render each lamp made a bright pool, and every other surface received the same flat grey "ambient" term, whether it sat in a lit corner or in a closet with the door shut.

> **In short**
>
> - **Goal:** soft bounce light that follows the room, and reflections of the room in shiny surfaces, within about 0.3 ms.
> - **Approach:** bake irradiance into a 3D grid of probes with a CPU ray tracer, and bake six reflection cube maps with box projection.
> - **What worked:** octahedral probe storage with a visibility weight that stops light leaking through walls, and a half-resolution lookup pass.
> - **What did not:** the first irradiance pass at full resolution cost 0.7 ms, and the first reflection probes barely changed the picture.
> - **Result:** the shadowed walls became readable, and the 5th percentile of pixel brightness rose from 0.007–0.012 to 0.019–0.040.

![The six benchmark views before the bake](/images/2026-09-29-light-that-bounces/bench-before.jpg "Before: bright pools around the lamps and a uniform dark grey everywhere else.")

## Why direct light alone looks wrong

A direct light model computes, for each pixel, the light that travels straight from a lamp to the surface. In a real room most surfaces receive far more light that has already bounced off something else. A white ceiling above a lamp that points at the floor is lit by the floor, and a shadow is never black, because the rest of the room still lights it.

Formally, the diffuse light arriving at a point with normal `n` is the *irradiance*:

```text
E(n) = integral over the sphere of  L(w) * max(0, n . w)  dw
```

`L(w)` is the light arriving from direction `w`, and `max(0, n . w)` is Lambert's cosine law: light arriving at a grazing angle spreads over more surface and counts for less. Computing `L` needs every other surface's lit appearance, and every surface lights every other, so the exact answer is a very large problem.

An engine can estimate it every frame, in screen space or with a voxel structure, at a cost per frame. Or it can compute it once for a scene that does not change and store the result. My hallway is static, and the GPU frame was already under 3 ms with about 0.3 ms to spend on this one effect, so I chose to bake.

## Irradiance probes

A probe is a sample point in space that stores the irradiance for every direction `n`. A surface looks up the probes near it and blends them.

> **Background: spherical harmonics.** Spherical harmonics (SH) are to functions on a sphere what a Fourier series is to functions on a line. A function of direction is written as a sum of basis functions grouped into bands: one constant, three that vary linearly, five in band 2, and so on. Three bands give nine coefficients per colour channel. Truncating the sum is safe for irradiance because irradiance is radiance convolved with the very smooth cosine lobe, which removes the detail a low order cannot hold. Ramamoorthi and Hanrahan showed in 2001 that nine coefficients reproduce diffuse lighting within a few percent in typical environments. The weakness is very high contrast: a bright lamp beside a dark wall makes the truncated series ring and put a wrong glow on the far side.

I did not use SH. My probes store irradiance as a small 6 by 6 *octahedral map*: the sphere of directions is projected onto an octahedron, unfolded into a square and stored as a texture. Each of the 36 texels holds the already cosine-convolved light for its direction, divided by pi so that a surface's indirect light is simply `albedo * value`. This follows the DDGI approach, and I chose it for three reasons. The GPU can filter it with ordinary bilinear sampling, using a one-texel border that copies the opposite edge of the octahedron's fold. The shader reads a value and evaluates no basis functions. And it holds more directional contrast than nine coefficients at a similar size, 36 RGB texels against 27 numbers.

### Baking

The bake places probes on a 3D grid through the whole house, 0.6 m apart, which gives 6,144 of them. For each probe a ray tracer I wrote on the CPU shoots 192 rays spread evenly over the sphere. For each ray it finds the first surface hit with a bounding volume hierarchy, lights that point with all 12 lamps using a shadow ray toward each, and for later bounces adds the light the probes already computed. The cosine convolution is then a Monte Carlo sum for each texel direction. Each probe also stores, for 8 by 8 directions, the mean distance to the nearest surface and the mean of its square.

I checked the baker against physics. A probe above a lit floor matches a numerical integral of the same setup (0.06290 against 0.06290). A wall between the light and a probe leaves it dark. Extra bounces add less each time, at the rate the albedo predicts. The demo bakes in 2.6 s in a Debug build and the file is about 4 MB.

### Lookups that do not leak

At run time each pixel blends the eight probes around it trilinearly. A probe on the other side of a wall would pour light through it, so each weight is multiplied by a visibility term built from the stored distances.

> **Background: Chebyshev visibility.** Given the mean `m` and the mean of the square `s` of the distance to the nearest surface along a direction, the variance is `s - m*m`. If the shaded point is farther from the probe than `m`, Chebyshev's inequality bounds the chance that the point is visible by `var / (var + d*d)`, where `d` is the excess distance. A point nearer than the surface is fully visible. I cube the result to sharpen the cut-off.

Probes that fall inside a wall are marked invalid and contribute nothing.

![The bounce light alone](/images/2026-09-29-light-that-bounces/indirect-only.jpg "The bounce light on its own. Light gathers near the lamps and on the floor and fades into the far end.")

My first version looked up eight probes per pixel at full resolution and cost 0.7 ms at 1440p, more than twice the budget. Indirect diffuse light is smooth, so it does not need full resolution. It now runs in a compute pass at half resolution, and the scene pass upsamples it with weights that compare depths so the edge between a near and a far surface stays sharp. The pass costs 0.09 ms, plus 0.05 ms in the fog, which now takes its glow from the probes too, so haze brightens near lit walls and stays dark in dark corners.

Baked light is frozen. If a script switches a lamp off, its direct light disappears but the glow it left on the ceiling stays. A bake is also valid only for the scene that produced it, so it records a fingerprint of the walls, props, materials, lamps, ambient and volume, and the status bar shows "Lighting stale" when the scene no longer matches.

With real bounce light the material colours started to matter. I changed the plaster tint to (0.62, 0.62, 0.56) and the floor to (1.0, 0.8, 0.6), made the lamps warm white with a reach of 8 m instead of 4.7 m, and moved exposure compensation from −2.5 to −2.0 EV. Across the benchmark poses the median brightness rose from 0.055–0.066 to 0.078–0.085, and the 5th percentile from 0.007–0.012 to 0.019–0.040 where the reference measures 0.048.

![The probe volume in the editor](/images/2026-09-29-light-that-bounces/editor-probe-volume.jpg "The probe volume selected in the editor: each dot is a probe tinted by its stored light. Red probes are inside walls or outside the building and are ignored.")

![The six benchmark views after the bake](/images/2026-09-29-light-that-bounces/bench-after.jpg "After: the corridor reads as one connected space and the shadowed walls are no longer flat.")

## Reflection probes

A shiny surface also reflects its surroundings. I already had screen-space reflections, which trace the depth buffer and can only reflect what is on screen, so looking down at the floor the lamps behind the camera vanished from it. The fallback was the soft bounce light, as if the room were evenly lit fog.

> **Background: cube maps and roughness mips.** A *cube map* is six square images taken from one point along ±X, ±Y and ±Z, which together picture the whole environment. A perfectly smooth surface reads it along the mirror direction `R = reflect(-view, normal)`. A rough surface scatters light into a lobe around `R` that widens with roughness, so it should read a blurred version of the environment. Prefiltering stores the cube map several times, each copy convolved with the GGX lobe for one roughness, as the mip levels. The shader picks the mip from the surface's roughness and interpolates between two.

My probes are 128 by 128 per face with six mips (128 down to 4), where mip `m` holds roughness `m / 5`. I bake them with the same ray tracer: each probe traces its six faces, lights each surface with all 12 lamps with shadows plus the baked bounce light, and filters the mips by importance-sampling the GGX lobe. Six cubes bake in 3.6 s in a Debug build and the file is 3.1 MB. The demo has one probe for each corridor leg, one for the bedroom and one for the closet.

### Box projection

A cube map is only correct at the point where it was captured, and my hallway is 17 m long, so a probe in the middle would show the wrong thing everywhere else.

> **Background: parallax-corrected projection.** Give each probe the box of its room. For a shaded point `P` and reflection direction `R`, find where the ray from `P` along `R` leaves the box, call it `H`, and read the cube map in the direction from the capture point `C` to `H`. That is the direction in which `C` would see that part of the wall, so the reflection shifts correctly as the viewer walks along the corridor. The method is exact when the room is a box and approximate otherwise.

![Box projection](/images/2026-09-29-light-that-bounces/box-projection.svg "Reading the cube map along the reflected ray gives the wrong wall. Reading it toward the ray's exit point H gives the right one.")

Where probe boxes overlap, such as at the corridor corners, the smaller box wins, and each probe fades out over 0.4 m past its box. Screen-space reflections keep priority where they find the reflection on screen, and the probe fills in everywhere they cannot see.

![The reflections alone](/images/2026-09-29-light-that-bounces/reflections-view17.jpg "The ambient specular on its own. Left: the old even stand-in. Right: the probes. The corridor, its trim and the lamps are mirrored in the floor where they belong.")

My first version barely changed the picture, and the reflection-only debug view showed why: only the brass sconces had changed. A probe's influence fell to zero at the edge of its box, and a corridor's box is its walls, floor and ceiling, so every wall and floor pixel sat exactly on that edge. Influence is now full inside the box and fades only beyond it.

The effect is subtle on rough plaster and a satin floor, because a non-metal reflects only about 4% of light head-on. It costs 0.135 ms per frame, all in the scene pass. The captured surfaces are diffuse only, so highlights on the captured walls are missing, while the lamps' own highlights still come from the lights, live.

## Results

Both bakes use one workflow: add a Probe Volume or a Reflection Probe in the editor and choose Render > Bake Lighting, and the files are written next to the scene. The measured GPU cost at 1440p over six poses, taken back to back:

| | GPU frame |
|---|---|
| Probes off | 2.23 ms |
| Irradiance probes at full resolution, first version | 2.96 ms |
| Irradiance probes at half resolution | 2.37 ms |

The irradiance probes account for 0.14 ms, and the lamps' longer reach adds overlapping light in the scene pass and the fog. The frame is 0.36–0.44 ms slower than the previous benchmark.

The picture still does not match the reference. Bounce light cannot add bare bulbs, a narrow corridor, lit trim, props or a herringbone floor, because those are content.
