---
title: A night scene lit by a torch, and ray-marched volumetric clouds
date: 2026-10-25
order: 1
summary: A stormy night built with exposure limits and a colour table, and a flat painted sky replaced by ray-marched volumetric clouds.
topics: outdoors
cover: /images/2026-10-25-woods-at-night/gate-close.jpg
---

The woods were finished as a day scene: a muddy path, several hundred trees and bushes, a wrought-iron gate and a large house behind it, all in low afternoon light. Weather came next. The target is a stormy night with rain, lightning that flashes inside the clouds and lights the trees, and a player who has only a torch.

This post covers the first two parts of that: making the night itself, and building a sky that lightning can later light from within. The sky took two attempts.

> **In short**
>
> - **Goal:** a dark woods at night where the torch is the main light, under a storm sky with real depth.
> - **Approach:** a night variant of the scene with its own exposure limits and colour table, and clouds drawn by marching a ray through a 3D density field.
> - **What worked:** a lower exposure floor, a teal-leaning colour table, and a volumetric cloud pass at half resolution with temporal smoothing.
> - **What did not:** a flat noise layer on a plane looked like a texture on a ceiling.
> - **Result:** a night scene that is cheaper than the day scene, and a cloud pass costing 0.08 to 0.35 ms.

![The gate at night with clouds and the lit window](/images/2026-10-25-woods-at-night/gate-close.jpg "The gate at night, with clouds, an early version of the moon's glow and a lit upstairs window.")

## Building the night scene

The night is its own scene file, made by the same script as the day woods with a night switch. The same seeds place every tree, so the path, gate and house are identical, and the day scene's numbers stay unchanged. The differences:

- **Sky and ambient light.** With no sky map, the probe bake that supplies ambient light falls back to the scene's ambient colours, which I set to a very dim blue-grey. Away from the torch the woods are lit by almost nothing.
- **Sun.** It stays in the scene at intensity 0, so that later a flash can use it as a light with its shadow cascades and cast tree shadows across the path.
- **Torch and air.** The hand torch reaches 22 m. The fog is thicker, cold and blue-grey.
- **Window.** One upstairs window glows as if a lamp were on, giving the eye a destination beyond the gate. It uses an emissive material that the day scene sets to 0.

### How exposure works

A camera does not show scene luminance directly. It scales it by an exposure multiplier. A physically based renderer expresses the camera setting as EV100, the exposure value at ISO 100:

```
exposure = 1 / (1.2 * 2^(EV100 - compensation))
```

A lower EV100 means a more sensitive camera, and the multiplier doubles for each step down. Auto-exposure measures the frame and picks the EV100 that lands the average on a middle brightness. Mine builds a 64-bin histogram of log luminance on the GPU, averages the bins between two percentiles so a few extreme pixels do not dominate, converts that to an EV100 using a metering constant of 12.5, and moves the adapted value towards it over time. The result is clamped between a minimum and a maximum.

The clamp matters at night. A dark forest asks for a very sensitive camera, and an unclamped camera obeys, lifting near-black woods towards mid grey. The lower clamp decides how dark the frame may be.

My first night render averaged a luma of 33 to 49 and read as dusk. The exposure floor allowed EV100 down to -6, and the day scene's amber colour grade turned the haze tan.

![The first night render, too bright and yellow](/images/2026-10-25-woods-at-night/first-try-too-bright.jpg "The first attempt: the exposure floor lets the camera lift the woods, and the amber grade tints the haze.")

At -3, the value I use in the house, the torch spot peaked at only 93 of 255. I settled on -4.25, where the multiplier is about 16. That explained a second problem: an emissive value that is invisible by day is multiplied by 16 at night, and the window's 0.15 clipped to white. I lowered it to 0.04, which gives a dim cream-amber.

### How a colour look-up table works

Colour grading ends the pipeline with a 3D look-up table, a small colour cube. Mine has 32 entries on each axis, stored as a 1024 by 32 strip image. The red, green and blue of the tone-mapped pixel index into the cube, and each entry stores the colour the pixel should become. The shader samples it with trilinear filtering. Any transform that depends only on one pixel's colour, such as desaturation, a cold tint in the shadows or a shifted highlight, can be baked into one table and applied for one texture sample.

The night table keeps about a quarter of the colour, leans the dark tones cold, and turns the torch's white towards a cold white instead of amber.

### Result of the night pass

![The day scene against the night scene from the same three positions](/images/2026-10-25-woods-at-night/day-vs-night.jpg "The day scene (left) and the night scene (right) from the same three positions. The torch is the main light.")

At the path start the mean luma falls from 82.3 by day to 24.6 at night, and 68% of night pixels are under 20 of 255. The night is also cheaper than the day: at 1440p without TAA on an RTX 4070 the path start takes 8.93 ms against 9.50 ms, and the gate close 5.89 against 6.33. Nearly all of the saving is the fog, which falls from 0.8 to 0.16 ms because a sun of intensity 0 has no light shafts to march.

![The start of the path lit by the torch](/images/2026-10-25-woods-at-night/night-path-start.jpg "The torch at the start of the path. Everything outside its cone is close to black.")

## The first sky: a flat layer

A storm needs clouds, and lightning needs something to light from inside. My first version used the existing sky pass without ray marching. Each view ray was intersected with a flat plane 1500 m up, layered noise at that point gave the shapes, and finer noise gave lumps on the undersides. A flash was a soft patch of extra light.

Even after I fixed a smear towards the zenith and reduced the cloud size from 3000 m to 900 m, it still looked like a texture on a ceiling. A night reference frame shows large dark storm clouds with silver edges, a moon behind them, its glow showing through thin parts. A flat pattern cannot do this. It has no thickness, so it cannot be lit from behind. Its brightness has no relation to how much cloud the light crosses. And it can only slide sideways, never change shape. I replaced it with a volume.

## How volumetric clouds work

### A density field and ray marching

A cloud is not a surface. It is a region where water droplets are suspended, and what matters is how many there are per unit volume. A renderer stores this as a density function `d(p)`, from 0 (clear air) to 1 (dense cloud), for every point in a layer of sky.

The function comes from noise. Perlin noise gives soft, rounded lumps. Worley noise assigns a random feature point to each grid cell and returns the distance to the nearest one; inverted, it gives rounded bumps with sharp valleys, like the billows of cumulus. The common shape noise, used for example in Horizon Zero Dawn, is Perlin-Worley: Perlin noise remapped so Worley cells carve into it. A finer noise erodes the edges. Both are tiling 3D textures. A height profile fades density to zero at the bottom and top of the layer.

To draw it, the renderer fires a ray from the eye through each pixel, finds where it enters and leaves the layer, and walks the segment in steps, sampling density and accumulating light. This is ray marching. Cost is pixels times steps times the cost of a sample, which is why clouds are heavy and are usually traced at reduced resolution.

### Absorption

Light crossing a medium is attenuated exponentially with the amount of medium (the Beer-Lambert law):

```
T = exp(-sigma * d * length)
```

`T` is the transmittance, the fraction that gets through, and `sigma` is the extinction per metre at density 1. Doubling the thickness squares the transmittance rather than halving it, which is why a thin edge is translucent and a thick core opaque. In the march, each step's transmittance multiplies a running total, and the light scattered toward the eye in that step is added in proportion to what the step absorbed, scaled by the transmittance that survived to reach it. When the running total falls below a small threshold the march stops.

### Lighting each step

At each sample three things estimate the light scattered toward the eye.

The **phase function** says in which direction droplets scatter. Cloud droplets scatter strongly forward, and the Henyey-Greenstein function approximates that, with a parameter `g` from -1 to 1. At `g` near 0.8 almost all light continues forward, so looking toward the moon through a cloud's edge, the edge glows: the silver lining in the reference. I mix a forward lobe (g = 0.8) with a weak backward lobe (g = -0.25) at a 30% share.

**Light marching** finds how much light reaches the sample at all. A second short march from the sample toward the light accumulates density, and Beer-Lambert turns it into a transmittance. This gives self-shadowing: the lit side is bright and a thick core is dark. I use five light steps that start at 6% of the layer's thickness and grow by 1.8, sampling only the coarse density.

**Multiple scattering and powder.** Light in a real cloud bounces many times, and single scattering leaves thick clouds too dark. A cheap approximation sums three octaves, each with half the extinction and half the phase anisotropy of the last. The powder effect darkens thin edges seen from the side facing away from the light, and I leave it off when looking at the moon so the silver lining stays.

### Making it affordable

A march of dozens of steps with a light march at each is too expensive at full resolution. The march runs at half resolution. Each pixel's start along the ray is also jittered differently every frame, and the result is blended into the previous frame's. Jitter turns the banding of a fixed step count into noise, and the blend averages that noise away.

Clouds are so far away that only the camera's rotation moves them, so the shader transforms the view direction with the previous frame's matrix, with no translation, and reads history there. I blend in 12% of each new frame and keep 88% of history. That smooths the image, and it is also why a fast change such as a lightning flash needs a higher weight, 0.6 while a flash is active, or it lags.

## My implementation

- **Noise.** Two tiling 3D textures, generated on the GPU on first use: shape at 128³ and detail at 64³.
- **Layer.** A shell 1.5 km deep around a planet of radius 6360 km, so the layer curves away to the horizon. The march takes 56 steps.
- **Skipping covered pixels.** Where trees fill the pixel nothing is marched. The woods hide most of the sky, so this saves most of the cost.
- **Movement.** Shapes drift with the wind, and the noise scrolls through itself so clouds swell and dissolve.
- **Lighting.** The moon lights each step through the light march, the sky above lights the tops more than the undersides, and a flash is a point light inside the layer dimmed by the cloud between it and the sample.

### Tuning

The first render was lit like an afternoon overcast, because light bouncing inside the clouds was too strong. Weaker scattering and twice the density gave dark bodies with bright edges. The colour table leaned blue, so the sky could not turn teal; it now leans teal.

![Two early attempts viewed from above the trees](/images/2026-10-25-woods-at-night/cloud-tuning.jpg "Left: clouds lit like daytime overcast. Right: dark bodies, but speckled edges.")

## Results

Against the reference frame, measured only in the sky of the upper middle of a 960 by 540 crop, the reference has a mean luma of 99 and my render above the trees 115, with 5th to 95th percentiles of 64 to 166 against 65 to 181. The distribution is close, with my sky slightly brighter and bluer.

![The flat cloud layer and the volumetric clouds](/images/2026-10-25-woods-at-night/flat-vs-volumetric.jpg "Top: the gate. Bottom: looking up through the canopy. The old flat layer is on the left, the volumetric clouds on the right: darker and with structure.")

The cloud pass costs 0.08 to 0.35 ms at 1440p on an RTX 4070, highest where the player looks up and most of the frame is sky. The day woods are pixel-identical to before, since the pass does not run without clouds.

Limits remain. The woods hide most of the sky, so the clouds show best at the gate and in clearings. The ground is not moonlit as it is in the reference, where it is faintly teal; my frame means are 15 to 27 against 56. The moon is still a small dot inside the cloud pass.
