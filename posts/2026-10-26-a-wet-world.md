---
title: Rain as a camera records it, and ground that darkens and pools
date: 2026-10-26
order: 1
summary: Short soft refracting rain streaks, plus a wetness model where porous surfaces darken, water films form and puddles fill hollows and painted ruts.
topics: outdoors, materials
cover: /images/2026-10-26-a-wet-world/flash-puddles.jpg
---

My first rain worked technically but did not look like rain. The drops were white lines, the splashes moved with the player as I walked, and the ground stayed dry under the water falling on it. I compared it with three rain reference frames: a city street in heavy rain, wet asphalt at ground level, and a night street whose pavements mirror the lights. In all three you know it is raining because everything is wet. The streaks themselves are faint, short and easy to miss.

So the rain needed two changes: streaks that look like a camera recorded them, and a ground that responds to being rained on.

> **In short**
>
> - **Goal:** rain you read from wet surroundings rather than from bright lines.
> - **Approach:** short, soft, refracting streaks, and a wetness model that darkens porous materials, adds a water film and fills puddles.
> - **What worked:** weighting drop light with the correct phase sign, splashes pinned to the world, and painting puddles into the terrain's vertex colour.
> - **What did not:** the first water film made the ground look frosted, and a flash turned the clearing to snow.
> - **Result:** soaked ground is darker at every pose, ruts mirror the sky in a flash, and the wet pass costs about 0.33 ms, over its 0.1 ms budget.

![A flash on the clearing before and after the wetness changes](/images/2026-10-26-a-wet-world/flash-puddles.jpg "Left: a bright film over most of the ground. Right: darker mud with water sheets in the ruts and dips mirroring the sky.")

## What a camera does to a raindrop

Three optical facts decide how rain looks in a photograph.

- **Motion blur.** A drop falls at about 9 m/s, so in a 1/60 s exposure it moves 15 cm. The sensor records a streak, and the drop's light is spread along its length, which makes it faint.
- **Refraction.** A drop is a tiny lens. It shows the scene behind it, bent and inverted, and glints where a light is in the right place. A drop in front of dark foliage is nearly invisible.
- **Depth of field.** A drop much closer than the focus distance is out of focus, so the nearest drops are wide and faint, not the sharpest marks in the frame.

My first version had none of this. Each streak was a bright additive line, and the nearest were the brightest.

## Building the streaks

- **A sign error.** A drop's light is weighted by a phase function, as the fog's is, and its sign was flipped relative to the fog's. The torch shines from behind the eye, which counted as forward scattering, the strongest case. Torch-lit drops came out about nine times too bright, while lamps beyond the rain, which should make drops glint, were dimmed.
- **Short, soft streaks.** There are four times as many drops, 131,072 in a box round the player, and each streak is 0.14 m long, about a 1/60 s shutter at 9 m/s. The profile is bell-shaped across and even along, with soft ends.
- **Refraction.** In the pixel shader each side of a streak samples the lit scene a few pixels toward its other side, plus a little of the sky above, since a drop shows the sky upside down. The bend grows with nearness, up to 24 px. Glints of the torch, lamps and lightning are added on top. The rain target therefore stores what the rain changes, not what it adds, and can be negative, so it is a 16-bit float texture.
- **Defocus.** Drops closer than 1.5 m spread over a wider streak, up to 4 px at 0.75 m, with the brightness divided over the larger area.
- **Rain sheets.** Beyond the drops' 28 m box there was only fog. Four cylinders of falling streaks at 16, 23, 33 and 47 m fill the gap. They stop under roofs, fade with the fog and light up with lightning. In the dark they barely show, and in a flash the gaps between the trees fill with rain.

![The rain before and after the streak changes](/images/2026-10-26-a-wet-world/rain-before-after.jpg "Left: long bright streaks. Right: four times as many drops, short, soft and fainter.")

### Splashes that stay in the world

Each splash slot used to pick a random point round the camera, so the whole field of splashes moved with the player. Now the ground is a grid of 25 cm cells, each slot owns one cell near the camera, and a cell splashes at a spot that depends only on the cell and the moment. Walking changes which cells are looked at, never where a splash is. A splash is a crown of six droplets thrown 1 to 5 cm high, down again within a fifth of a second, replacing the flat rings.

To check this I rendered the same moment from two positions 0.6 m apart, looking straight down under a flash, once with splashes and once without. Shifting one difference image by the ground's movement lays the same crowns on the same spots.

![Splash rings before and crowns after](/images/2026-10-26-a-wet-world/splashes-close.jpg "Left: flat white rings. Right: small droplet crowns.")

### Fainter again

A second comparison showed the streaks were still too visible. I lowered the night woods' rain amount from 0.8 to 0.5, which is 65,536 drops, and made the post pass ease a streak's lift above 0.06 instead of 0.15. Measured with TAA at the path start, the rain now covers 2.2% of the frame rather than 5.0%, and the 95th percentile of the lift falls from 83 to 43 levels. Easing harder made the rain vanish. The rain costs +0.14 to +0.41 ms at 1440p on an RTX 4070.

## How wet surfaces look

A dry porous surface such as soil, bark or plaster scatters light diffusely. When water soaks into the pores, light entering the material is trapped: at the boundary between the wet material and the air, much of it reflects back inward and is absorbed on the way out. The surface looks darker and more saturated.

When there is enough water to lie on top, a thin smooth film forms. Water has a refractive index of about 1.33, so a smooth film reflects roughly 2% of light at normal incidence and almost all of it at grazing angles. That is why a night road mirrors distant lights. The film also fills the surface's roughness, so the ground beneath looks smoother.

Water then collects in the lowest places, the ruts, hollows and gaps between stones, so a wet surface is patchy and standing water has crisp edges.

## The wetness model

For the physically based shading a wet point changes three material inputs: albedo, roughness and the normal.

- **How wet the world is.** One number from 0 to 1. It rises while it rains, from dry to soaked in 5 minutes at full rain, and falls over half an hour once the rain stops. Scripts can read and set it. The night woods start soaked.
- **Which points the rain reaches.** The shelter map that the rain already uses, the scene seen from straight above, says what is under cover. A coarser map covers 256 m. My first lookup treated every thin branch as a roof and left blocky dry stripes under the trees. Rain drips from branches and blows under roof edges, so a covered point now also tests four points 0.6 m to each side and counts as open if any is. A small compute pass bakes this erosion whenever a map is redrawn.
- **Porosity.** Each material has a value from 0 to 1 for how much water it takes in: earth 0.9, bark 0.8, plaster 0.7, tile 0.05, painted iron 0.1.
- **Darker albedo.** Albedo is multiplied by `lerp(1, 0.4, wet × 1.5 × porosity)`, so fully soaked porous ground falls to 40% of its dry colour. The pores fill first, so this starts early.
- **The film.** A "collect" value mixes how low the point lies in the material's relief with a patch noise a metre or two across:

```
collect = 0.3 * low + 0.7 * patchNoise
film = saturate((wet * reach - collect) * 4)
roughness = lerp(roughness, min(roughness, smoothest), film)
normal    = normalize(lerp(normal, geometricNormal, film * flatten))
```

On stone or iron the film soon covers everything. On earth it covers patches. Roughness under the film never drops below 0.35 on non-porous surfaces and about 0.5 on earth, a cap I chose because I do not want wet ground to look like plastic. The film also flattens the normal map's grain.

- **Puddles.** Where water is deeper, in the lowest level ground, it stands. The water level rises with wetness, and a point is under water if the level is above its pool height:

```
level  = wet * puddleLevel
pool   = 0.65 * low + 0.35 * noise
puddle = saturate((level - pool) * 12) * levelGroundMask
```

The 12 makes the edge crisp. Puddle roughness is 0.04, near-mirror, and the normal is the flat surface plus ripples while it rains. This is the one exception to my matte-surface preference, and only on level ground. Screen-space reflections apply only to this near-mirror water.

Ripples come from a drop landing at a hashed spot in each 25 cm cell, with a ring running out and fading. Scenes without rain are unchanged: at wetness 0 the function returns at once.

## What went wrong

**Frost.** My first film covered all the ground with a smooth layer that caught a flash on every grain of the relief, and the woods looked frosted. With the film off, the darkening alone looked right. The film now reaches only patches on porous ground, is less smooth, and flattens the normal map beneath it.

![A flash on the ground, with the first film and with the corrected film](/images/2026-10-26-a-wet-world/frost-fixed.jpg "Left: the first film glitters on every grain, like frost. Right: broad wet patches.")

**Snow.** The first puddles were dark and the film covered nearly all the ground. In a flash its reflection of the lightning turned the clearing white, and with the canopy's dappled shadow it looked like snow. Widening the lightning's source did not fix it alone. Film on patches only, and puddles that darken the ground less, did.

**Cost.** The first version cost 0.6 to 1.1 ms. Switching parts off showed that the shelter maps cost nothing measurable. The cost was the film's two 3D noises, paid on every pixel of a frame full of leaves. The film now uses one 2D noise over the ground, leaves return before it, and each shelter lookup is one hardware comparison sample.

![The path ground, dry and soaked](/images/2026-10-26-a-wet-world/dry-vs-soaked.jpg "Torch light on the path: dry on the left and soaked on the right. The soaked ground is darker with a faint sheen.")

## Painting where water collects

Until then water stood wherever the mud's relief and a noise pattern happened to dip. Real tracks hold water in the ruts where wheels and feet have pressed the ground down. The level script now paints those places into the terrain's vertex colour. Red and green were already the dirt and mud layers, and blue now marks where water gathers. A material flag tells the shader to read blue as puddle paint. There, puddles fill almost to the brim (0.95 instead of 0.5), and relief and noise still break up the edges. Ruts run 0.62 m either side of the path's middle, switched on and off in stretches a few metres long.

My first version painted bands narrower than the ground's 0.4 m grid, so only about 1,200 of 72,000 vertices carried paint and nothing reached the screen. A debug view of paint, openness to rain and level ground made that visible. The ruts are now 0.5 m wide and fade over as much again, and 42% of the path's vertices are painted.

![Ruts in a flash, without and with paint](/images/2026-10-26-a-wet-world/ruts-flash.jpg "Left: no puddle paint. Right: painted ruts hold water that mirrors the sky.")

## Results

Soaked ground is darker in the torch at every pose. At the path start mean brightness falls from 25.2 dry to 19.0 soaked, and at the clearing from 16.6 to 13.1. In a flash at the clearing the 99th percentile rises from 146 to 176, because the puddles mirror it.

The torch shows little sheen on wet ground, which is correct. A point light at the eye needs a normal pointing at the eye for a highlight, and level ground seen from head height faces up, so the reflection goes elsewhere. Glints come from lightning, the lamplit window and what the puddles mirror.

The soaked ground costs about 0.33 ms more than dry at 1440p without TAA, over the 0.1 ms I allowed, and the next post cuts it. Painted puddles are within noise. Water running down trunks and walls is not done.
