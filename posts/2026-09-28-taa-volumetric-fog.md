---
title: Temporal anti-aliasing and volumetric fog from a froxel grid
date: 2026-09-28
order: 7
summary: Smooth edges by combining jittered frames, and light-aware fog from a 3D grid in front of the camera, for 0.1 ms on top of the frame.
topics: image, lighting
cover: /images/2026-09-28-taa-volumetric-fog/fog-final-and-fog-only.jpg
---

Two problems remained after ambient occlusion and reflections. Every edge in the hallway was a staircase: the trim, the door frames, the sconce shades. The shadow filter, the occlusion and the reflection rays also used fixed noise patterns that could not be averaged away. The air was empty as well. The old fog blended every pixel toward one dark colour by distance and knew nothing about lights, so it could not give the look of a Resident Evil room, where lamps glow in the air and the flashlight lights the dust in front of you.

Both fixes use one idea: do a small amount of work each frame and combine the results over time.

> **In short**
>
> - **Goal:** clean edges and noise-free filtering, plus fog that is lit by the lamps and the flashlight.
> - **Approach:** shift the camera by a sub-pixel amount each frame and blend with reprojected history; store fog in a screen-aligned 3D grid that is lit, smoothed over time and integrated along each view ray.
> - **What worked:** clipping the history to the colours of the current neighbourhood, and giving the current frame more weight where pixels move.
> - **What did not:** forward-scattering dust at the planned strength made the flashlight beam disappear.
> - **Result:** the fog passes cost 0.1 ms on an RTX 4070, and the anti-aliasing resolve got cheaper, from 0.25 to 0.21 ms in one pose.

![The final image on two corridor poses, and below it the fog alone](/images/2026-09-28-taa-volumetric-fog/fog-final-and-fog-only.jpg "Top: the final image. Bottom: the fog alone, with a halo around each sconce and the corridor falling into haze.")

## Temporal anti-aliasing

### Why edges alias, and the cure

The renderer takes one sample per pixel, the colour at its centre. An edge that crosses a pixel is rounded to one side, and a diagonal becomes a staircase. The cure is to ask more questions per pixel and average. Rendering at a higher resolution does that but is too expensive. Multisampling smooths only geometric edges and does nothing for specular shimmer or the noise from my shadow and occlusion filters. Temporal anti-aliasing (TAA) takes the extra samples over several frames.

Each frame the camera's projection is shifted by less than a pixel, following eight offsets from a Halton sequence in bases 2 and 3. Over eight frames every pixel has been sampled at eight positions inside its area, and averaging them gives the anti-aliased value.

### Motion vectors and reprojection

The average has to survive movement, so the renderer must know where each surface was last frame. A *motion vector* is the difference between a surface point's screen position now and before. The depth prepass writes one per pixel. It comes from the camera's previous un-jittered matrix and, for moving objects such as doors, from each object's previous world matrix. The resolve pass then reads the history at the current position minus the motion, which is *reprojection*, and blends it with the new frame. A new-frame weight of 0.1 makes an exponential moving average that reduces independent noise as much as averaging about 19 frames.

Reprojection assumes that the old position showed the same surface, and where it did not the result is wrong:

- **Ghosting:** an object moves and its old colour stays behind as a trail.
- **Disocclusion:** a surface that was hidden last frame has no valid history.
- **Flicker:** one very bright pixel next to a dark one dominates any average.

### My resolve pass

The resolve runs at full resolution after the reflections and before exposure and bloom. For each pixel:

1. It uses the motion of the nearest surface in the 3 × 3 neighbourhood, so an edge moves with the foreground object and not the background.
2. It reads the history with a 5-tap Catmull-Rom filter, which stays sharp under sub-pixel motion.
3. It discards the history if last frame's depth at the reprojected position differs from this pixel's by more than 10% plus 10 cm, or if the position is off screen.
4. It computes the mean and standard deviation of the current 3 × 3 neighbourhood in YCoCg colour space, which separates brightness from colour, and pulls the history inside a box of 1.25 standard deviations around the mean. Colours that the current frame can no longer justify fade within a frame or two.
5. It blends colours weighted by `1 / (1 + luma)`, so a bright lamp next to a dark wall neither smears nor flickers.

![The baseboard at 3 times zoom, jagged without TAA and clean with it](/images/2026-09-28-taa-volumetric-fog/edges-before-after.jpg "Left: without TAA, a staircase edge. Right: with TAA, a clean edge, and the plaster keeps its texture.")

The shadow filter, the occlusion sampling and the reflection rays now take a new random pattern each frame, and the same history averages it out. Reflection rays scatter across the floor's gloss in proportion to its roughness, as real light does, instead of being blurred afterwards. The history resets whenever the camera jumps, so each benchmark pose sees the same frames every run and two runs gave identical screenshots.

### Softness in motion

TAA is tested by moving. I opened the closet door while panning at 25° per second, with and without TAA, and saw no trails behind the door frame or the lamps. Softness was the weaker point. I measured it on plaster beside a lamp, with grain off, as mean edge strength:

| Setup | Still | 20°/s pan |
|---|---|---|
| No TAA | 0.122 | 0.132 |
| TAA, first version | 0.113 | 0.100 |
| TAA, after the fix | 0.113 | 0.119 |

Raising the sharpening only over-sharpened still images. The fix was to give the current frame more weight where pixels move, from 0.1 up to 0.35, reached at 3 pixels of motion per frame. Still images stay the same and edges stay smooth in motion. The tuning is a trade between ghosting and blur: more history is smoother and blurrier, and a tighter clip box removes ghosts but lets more flicker through.

![Plaster during a 20 degree per second pan: no TAA, TAA before, TAA after](/images/2026-09-28-taa-volumetric-fog/taa-motion-sharpness.jpg "Plaster during a pan, zoomed. Left: no TAA. Middle: the soft first version. Right: close to the left one's detail, without its jagged edges.")

## Volumetric fog

### How light moves through fog

Air with dust or mist contains particles that absorb light or scatter it out of a ray. Together that is the *extinction* `σt` per metre. In a uniform medium the share of light that survives a distance `d` is the Beer–Lambert law, `exp(−σt · d)`.

Scattering also adds light, because particles redirect light from the lamps toward the eye. That is the glow around a lamp and the visible flashlight beam. The amount sent toward the eye depends on a *phase function*, which says how much light scatters at each angle. I use the Henyey–Greenstein function:

```
p(θ) = (1 − g²) / ( 4π · (1 + g² − 2g·cosθ)^1.5 )
```

The anisotropy `g` is 0 for scattering equally in all directions and positive when light mostly keeps going forward. The fog light for a pixel is the sum along its view ray of the scattered light at each point times the transmittance back to the eye, and the surface behind is dimmed by the transmittance of the whole ray.

### A grid in front of the camera

To evaluate that I need density and light at many points on every view ray. A 3D grid aligned to the screen does it well. Its cells are called *froxels*, frustum voxels.

![The fog volume from above, with depth slices that get thicker with distance](/images/2026-09-28-taa-volumetric-fog/froxel-slices.svg "Slices are spaced exponentially in depth, so detail is spent near the camera.")

My grid is 160 × 90 × 64 cells, each about 16 × 16 pixels at 2560 × 1440. Slice boundaries lie at `0.1 m · (30 / 0.1)^(k/64)`, so each slice is about 9.3% deeper than the one before, out to 30 m. A cell is 9 cm deep at 1 m and about 93 cm at 10 m. The textures take 22 MB. Three compute passes fill it:

1. **Injection.** One thread per cell computes the density at a point inside the cell and the light scattered toward the eye there. Density is a constant, plus height fog that is thickest at the floor, plus dust from two octaves of drifting 3D noise, so the haze is patchy. The light is the ambient term plus every lamp and the flashlight in range, with the same falloff, cones and shadow maps as surfaces, and the phase function.
2. **Temporal blend.** The sample point moves inside the cell each frame, and the result is blended into last frame's grid, reprojected, at 8% per frame. Each cell ends up averaging its whole volume, so a coarse grid becomes smooth haze without banding. This is the TAA idea applied to a 3D grid.
3. **Integration.** One thread per screen column walks the slices outward, adding `T · light · (1 − exp(−σ·d)) / σ` and then multiplying the transmittance `T` by `exp(−σ·d)`. The integral is solved exactly inside each cell, so constant fog is right whatever the slice depth. A test compares constant fog with the closed-form answer at three densities.

The scene shader reads the result at each pixel's depth with trilinear filtering and computes `colour · T + scattered`.

### Choosing the look

My plan called for strongly forward-scattering dust with `g = 0.6`, and the flashlight beam disappeared. The flashlight sits almost at the eye, so its light must scatter nearly straight back to reach the camera, at 180°. There the phase function gives `(1 − g) / (1 + g)²` times the even-scattering value: 0.16 for `g = 0.6`, under a sixth, and 0.26 for `g = 0.45`. At 0.45 the beam reads and the sconces still get a forward glow.

Denser fog looked more atmospheric in a still image but lifted the blacks toward grey and washed out the floor reflections. I settled on a light haze: constant density 0.025 per metre, dust 0.1, height fog 0.03 and an ambient share of 0.4. The constant part alone still lets 78% of the light through over 10 m.

![The six benchmark poses with volumetric fog](/images/2026-09-28-taa-volumetric-fog/bench-after.jpg "The six poses after the fog: lamps glow in the air, the far end of the corridor falls into haze, and the blacks stay black.")

## Results

The fog passes take 0.1 ms on an RTX 4070: density 0.02, lighting 0.06 and integration 0.02. I estimate about 0.2 ms on an RTX 3060, far inside the 1.5 ms budget. The remaining extra time is in the scene pass, which now reads the fog at every pixel.

| Pose | GPU frame before fog | after | TAA resolve before | after |
|---|---|---|---|---|
| south_start | 1.96 ms | 2.15 ms | 0.25 ms | 0.21 ms |
| north_corridor_long | 1.90 ms | 2.08 ms | 0.24 ms | 0.22 ms |
| north_locked_door | 1.78 ms | 1.88 ms | 0.22 ms | 0.18 ms |

All numbers are from a Debug build at 1440p. The TAA work itself adds about 0.4 ms to the frame.

The fog is a patchy haze and not individual specks, since a cell is about 16 pixels wide. Single motes would need a particle system. The fog history also reprojects by camera motion only, so a door swinging through a beam would update its shadow in the fog a frame or two late. At this density I cannot see it.
