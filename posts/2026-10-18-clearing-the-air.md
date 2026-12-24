---
title: Taming volumetric fog so surfaces read clearly
date: 2026-10-18
order: 1
summary: How froxel fog hazed the flashlight and lamps, a probe that lit a wall through its neighbour, and why I made the fog nearly invisible.
topics: lighting
cover: /images/2026-10-18-clearing-the-air/torch-turning-after.jpg
---

Playing the house with the corridor lights off and the flashlight in my hand, I kept seeing the same faults. A bright spot flickered on a wall across from where a lamp would be. The flashlight looked foggy, and when I turned, its light dragged behind the camera. With the lamps on, the bulbs and windows sat in a glowing haze. I want to see surfaces lit by light, not air lit by light. Fog is what makes a torch beam look like a beam, so reducing it is a trade, and this post records what each part of the fog added and what I gave up.

> **In short**
>
> - **Goal:** a flashlight and lamps that light surfaces, without a haze over the picture.
> - **Approach:** remove the flashlight from the fog's history, fade its fog near the lens and far away, scale lamp scattering down, and remove the drifting dust.
> - **What worked:** measuring each fog part by rendering with it removed, which showed that lamp glow, not the flashlight, was the largest contributor.
> - **What did not:** fading out only the distant beam was not enough, because the near shaft alone still veiled the far end.
> - **Result:** the fog's total effect fell from 1.8–5.5 to 0.2–2.1 out of 255, mostly distant darkening.

![The flashlight during a turn, after](/images/2026-10-18-clearing-the-air/torch-turning-after.jpg "After the change, mid-turn with the corridor lamps off: the corridor is dark and readable, and the light lands on surfaces.")

## How the fog is computed

> **Background: single scattering.** Air with dust or moisture absorbs and scatters light. The fraction of light that survives a path of length `d` through a medium with extinction coefficient `sigma` is `T = exp(-sigma * d)`, the Beer-Lambert law. Light scattered towards the eye is what makes a beam visible. The simplest model, single scattering, counts light that comes from a source, scatters once at a point in the medium, and travels to the eye. For a view ray, the amount gathered is the sum over points along the ray of `T(eye, point) * sigma_s * L_in(point) * phase(theta)`. `L_in` is the light arriving at the point, with distance falloff and shadows. The phase function says how much is scattered through the angle `theta` between the light's direction and the direction to the eye. I use Henyey-Greenstein, where `g` above zero favours forward scattering, so a lamp is brighter when you look towards it.

The sum is evaluated over a grid of view-aligned cells called froxels, 160 by 90 by 64 at high quality, with slices spaced exponentially in view depth so that cells near the camera are thin. Each frame has three steps:

1. An inject pass fills every cell with its extinction and the light it scatters towards the eye: the ambient light plus the scene lights, each with its shadow. The sample position inside the cell is jittered every frame and blended with last frame's cells, reprojected, so that the history averages the whole cell.
2. An integrate pass marches each column of cells from the camera and stores, for each cell boundary, the light gathered and the transmittance left up to that boundary.
3. The scene pass reads that table at the pixel's depth and adds the gathered light to the surface colour multiplied by the transmittance.

![Single scattering along a view ray](/images/2026-10-18-clearing-the-air/single-scattering.svg "Single scattering along one view ray: each sample receives light from the lamp and scatters a share towards the eye.")

The usual faults of this method were all visible in the house: a trail behind moving lights where the history lags, coarse cells near the camera, and a grey veil, because any fog bright enough to show a beam also scatters light from everything the beam crosses.

## Why the flashlight looked foggy

Three things made the flashlight foggy and unsteady.

1. **History.** The fog keeps about 92% of each frame's light from the frame before, reprojected by world position. That works for lamps, which do not move. The flashlight moves with the camera, so every turn left a trail of where the beam had been, fading over about a dozen frames. That was the dragging.
2. **Cells near the lens.** A cell close to the camera is much wider than the beam is at that distance, so it spreads the beam into a glowing cloud over the lower right of the screen.
3. **Strength.** At full strength the house's dusty air scattered the beam into a wash that hid what it lit.

The fixes mostly leave things out. The flashlight and its bounce light are removed from the history pass. The integrate pass lights them at each cell's centre every frame, because relative to the camera they hardly change between frames and need no history. The beam's fog fades in over its first 1.5 m, which removes the cloud at the lens. A setting, `flashlight.fogScatter` from 0 to 1, sets how much of the beam the fog shows, and it started at 0.35. I captured both versions mid-turn, with the mouse moving right for 50 frames first, because that is where the history trail shows.

![The flashlight during a turn, before](/images/2026-10-18-clearing-the-air/torch-turning-before.jpg "Before, corridor lamps off and mid-turn: the beam is a wash of fog that hides the floor and washes out the far window.")

## Lamps and windows

The flashlight read correctly, but the lamp bulbs and windows still sat in a haze. The fog scattered the full light of every lamp and window towards the eye. Light near a bulb follows the inverse-square law, so the cells next to a bulb are very bright, and a view ray that passes near it gathers a large amount of scattered light. That is a halo, and it is a different effect from bloom, which is a screen-space filter on the bright pixels themselves.

I added a matching strength control for scene lights, `volumetrics.lightScatter`, from 0 to 1 with a default of 1 so other scenes do not change. The house and the hallway used 0.35. The bloom on the bulbs stays.

## Measuring what the fog adds

The fog was better, but I could still see it in places, mainly while moving. I rendered six places with the fog on, with it off, and with each part removed, and compared the images. The figures are the mean change per pixel out of 255, and a repeat run differs by less than 0.1.

| Part of the fog | What it added |
|---|---|
| Lamp and window light scattered by the fog | 0.1 to 4.3, the most in the corridor and foyer |
| Drifting dust (noise that moves through the air) | 0.7 to 1.6 everywhere |
| Ambient light scattered by the fog | 0.1 to 1.2 |
| The flashlight | under 1 |

The flashlight was no longer the main cause. The lamps' glow was the largest part. The dust matters for a different reason: the fog's density is a sum of a constant, a height fog that thins with altitude, and the dust, which is noise that drifts through the air. The dust patches slide past as I walk, so the fog shows most in motion.

I decided that the fog should be nearly invisible in this house. I set `lightScatter` from 0.35 to 0.1, the same as the flashlight, `dustDensity` from 0.05 to 0, and `ambientStrength` from 0.4 to 0.2, as scene values in the house and the hallway. The fog's total effect fell from 1.8–5.5 to 0.2–2.1. What remains is mostly the fog darkening distant surfaces, which keeps the sense of depth, and not a visible glow.

## The beam at a distance

The last piece was the beam at medium and long range. Looking down a corridor, every pixel's view ray passes through the lit shaft just in front of the torch, so at 0.35 that shaft laid a grey veil over everything the beam reached. I first tried fading out only the distant part of the beam, and it was not enough, because the near shaft alone still veiled the far end. So the beam's fog, and its bounce's, now fades out between 2 and 4 m from the lens after fading in over the first 1.5 m, and beyond 4 m those cells skip the flashlight entirely. That also made the house's GPU frame 0.01 to 0.07 ms faster. And `flashlight.fogScatter` dropped from 0.35 to 0.1.

![Down the south corridor with all lights off, before](/images/2026-10-18-clearing-the-air/long-before.jpg "Before, at strength 0.35: the shaft in front of the torch veils the corridor in grey.")

![Down the south corridor with all lights off, after](/images/2026-10-18-clearing-the-air/long-after.jpg "After, at 0.1 and fading out by 4 m: the far end reads as dark, clear space.")

## A bright spot behind a dark wall

One of the faults was not fog at all. With the corridor lamps off, a spot of light flickered on the corridor wall, and my first suspicion was the corridor lamp. It was the dining room's reflection probe.

> **Background: reflection probes.** A reflection probe is a 360-degree image of a room captured once, from one point, and stored as a cube map with a chain of blurred mip levels. A surface inside the room reflects by computing the reflection vector, looking up the cube in that direction, and choosing a blurrier mip for rougher materials. Because a lookup assumes the room is infinitely far away, a probe usually corrects it by intersecting the ray with a box that approximates the room. The capture is meaningful only inside the room, so a probe's influence fades out over some distance beyond its box to avoid a hard edge.

The dining room's box ended 8 cm behind the corridor wall, and the probe's influence fades over 0.5 m past its box, so the fade carried through the wall. The corridor face picked up the dining room's cube, projected onto the same spot, showing the dining room's lit wall. It flickered because the dining lamp flickers.

![A bright spot on a dark corridor wall](/images/2026-10-18-clearing-the-air/wall-spot-before.jpg "With the corridor lamps off, a spot of light on the corridor wall. It came from the neighbouring room's reflection probe, through the wall.")

Outside its box, a probe now gives nothing to a surface that faces away from the box, because that surface is on the far side of the box's wall. A floor in a doorway faces neither way, so it still blends. I also changed how reflections go dark. Switching lamps off used to scale a probe's whole reflection down, so a dark corridor lost the moonlit window from its reflections as well. Each probe is now baked a second time with every switchable lamp out, and the renderer blends towards that as the lamps go off. The house's reflection data doubled, from 8.9 to 17.8 MB.

## Results

Each change gives up some visible shaft for a clearer picture, and I accept that for the house. The beam is now a pool of light on surfaces, with a hint of fog near the torch. Together, the second probe sample and the flashlight's extra work in the integrate pass cost 0.01 to 0.04 ms of GPU time per benchmark pose, and the benchmark shows no other change beyond noise.

Each part has one setting in Render Settings: Fog Light Scatter, Fog Ambient, the dust density and Flashlight Fog Scatter. Setting Quality to off removes the fog entirely, including the darkening of distant surfaces. A more visible shaft is a matter of raising Flashlight Fog Scatter.
