---
title: Raising the sun so dappled light reaches the woods path
date: 2026-11-03
order: 1
summary: The woods path got no direct sun. Raising the sun from 18 to 66 degrees let dappled light through, and I retuned exposure to match.
topics: outdoors, lighting
cover: /images/2026-11-03-sun-dapple/fallen-tree-after.jpg
---

In the two reference photographs I compare the woods against, patches of warm sunlight lie on the path between areas of shade. In my woods the path was lit evenly, and the ground read 0.03 to 0.05 too bright in luma. There was no dapple at all. I found out why, and then raised the sun until the canopy let light through.

> **In short**
>
> - **Goal:** warm sun patches on the path between darker shade, and a ground that is not too bright.
> - **Approach:** find why the sun never reached the ground, sweep the sun's elevation and azimuth against a sun-visibility debug view, and retune exposure.
> - **What worked:** a sun at 66 degrees, which lets irregular patches through the canopy with no painted texture.
> - **What did not:** I first tried to deepen the shade with the wrong local exposure setting, which lifted it instead.
> - **Result:** the median luma at the main comparison pose now matches the reference, 0.158 against 0.157, and the shade is 0.02 to 0.03 darker across 12 poses.

![The fallen tree pose after the change](/images/2026-11-03-sun-dapple/fallen-tree-after.jpg "The fallen tree pose after raising the sun. Patches of sunlight break up the ground.")

## Why there was no direct sun

The sun stood 18 degrees above the horizon. The sun-visibility debug view shows, per pixel, how much of the sun's light reaches a surface. In that view the sun appeared only on distant trunks near the horizon, at every one of my 12 benchmark poses. The ground was lit entirely by flat ambient light from the light probes.

![Sun visibility before](/images/2026-11-03-sun-dapple/sun-visibility-before.jpg "Sun visibility before. Dark blue is shadowed and bright is sunlit. Only far trunks near the horizon receive direct sun.")

> **Background: how dappled light forms.** Direct sunlight is a nearly parallel beam. A leaf blocks it, and the region behind the leaf is in shadow. A canopy holds thousands of leaves at different heights, so most paths through it are blocked. Light reaches the ground only through a gap that stays open along the whole slanted line from the ground to the sky. Each such line is a small tunnel, and the patch of sun it throws is the tunnel's cross-section, which is why dapples are irregular and often shaped like the gaps between leaves.
>
> The sun's elevation sets how many tunnels are open. A beam descending at elevation e crosses a layer of thickness t over a slanted length of about t divided by sin(e). For a layer 10 m thick that is about 32 m at 18 degrees and about 11 m at 66 degrees. The longer the slant, the more leaves it meets, and the chance that all of them leave a gap shrinks quickly. A low sun is stopped by the bushes at the edge of the path. A high sun has a short way through the foliage and finds gaps.

## Shadow maps already make the dapple

The sun's shadow comes from cascaded shadow maps. The scene is drawn from the sun's point of view into depth textures, and when a pixel is shaded, its position is transformed into that view and compared with the stored depth. If something nearer the sun is stored there, the pixel is in shadow.

My leaves are cut out to their outline, so the shadow map has holes where there is no leaf, and sunlight passes through them. That produces dapple without any special code. The shape of a patch comes from the leaves that cut the beam, and its edge is softened by the shadow filter. No dapple texture is painted. The only thing to tune is the angle at which the holes line up through the whole depth of the canopy.

## Finding an angle by sweeping

I did not pick the angle by eye. I swept the sun's elevation and azimuth, and for each candidate I ran the benchmark with the sun-visibility view at all 12 poses.

- At 46 degrees nothing reached the ground.
- At 57 degrees one spot did.
- At 66 degrees, with the azimuth turned by 34 degrees, irregular sun patches lay along most of the path. They showed at the first bend, the long stretch, the third bend, the last stretch, the path start, the clearing and the fallen tree.

![Sun visibility after](/images/2026-11-03-sun-dapple/sun-visibility-after.jpg "Sun visibility after, at the same pose. Irregular patches of sun cross the path, with their edges following the crowns above.")

The scene changes, made in the editor, were:

- **Sun elevation:** 18 to 66 degrees.
- **Sun intensity:** 0.4 to 0.5.
- **Sun colour:** (1, 0.84, 0.62) to (1, 0.94, 0.84), slightly less orange.
- **Sun fog scatter:** 0.6 to 0.45. A stronger, higher sun lights the haze more. At 0.45 the haze stays as it was. My first try at 0.8 laid a grey veil over the image.

No lighting rebake was needed. The sun is not part of the baked light, so the probes are unchanged and the shadow pass stays cached.

## Global and local exposure

A higher sun changed the brightness balance of the whole frame, so I retuned exposure. Two mechanisms are involved, and they are easy to confuse.

> **Background: global and local exposure.** A scene covers far more brightness than a display, and exposure picks the window. The renderer works in linear HDR, and a global exposure multiplies every pixel by the same number before the tone curve compresses the result. Auto-exposure chooses that number from the frame's average brightness, and an exposure compensation in stops (EV) shifts it. A compensation of 0.2 means a fifth of a stop brighter.
>
> A single number cannot treat a sunlit patch and a shaded patch differently, and in a woods they differ by a factor of several. Local exposure does. It estimates a local brightness for each pixel in log space and scales the pixel's distance from the frame's key, its target mid brightness. There are two factors. The highlights factor applies to pixels brighter than the key, and the shadows factor to pixels darker than it. A factor of 1 leaves a pixel where it is. A factor below 1 pulls the pixel toward the key.

I changed the compensation from 0.2 to −0.15, and the highlights factor from 0.6 to 0.65. The shadows factor stays at 1.

### A mistake with local exposure

I wanted deeper shade, so my first attempt lowered the shadows factor. I had the meaning backwards. A shadows factor below 1 brings dark pixels closer to the key, which lifts the shade and flattens the contrast I was adding. I then lowered the highlights factor further, which squashed the sun patches. The ratio between sunlit and shaded ground at the main comparison pose showed it: 1.7 with both settings wrong, and 2.8 once the shadows factor was back at 1. At the finished setting it is 2.1, against about 2.7 in the reference.

## Results

These figures are luma on a 0 to 1 scale at the main comparison pose, with the editor's preview flashlight off, because it adds light to every comparison.

| | Before | After | Reference |
|---|---|---|---|
| Mean | 0.207 | 0.198 | 0.176 |
| Median | 0.199 | 0.158 | 0.157 |
| Sunlit ground | none | 0.36 | about 0.40 |
| Shaded ground | 0.17 (all of it) | 0.17 | about 0.14 |
| Sun to shade ratio | none | 2.1 | 2.7 |
| Thirds (top, middle, bottom) | 0.21, 0.21, 0.21 | 0.15, 0.16, 0.28 | 0.19, 0.17, 0.16 |

The median now matches. The bottom third is brighter than the reference because about 60 % of the near ground at this pose lies in a sun patch, against about 30 % in the reference. The top is darker than the reference's sunlit canopy and sky gaps. That gap existed before, and it comes from the canopy's content, not from exposure.

Across the 12 benchmark poses the shade became 0.02 to 0.03 darker, which was the "ground too bright" half of the goal.

![Poses 1 to 6, before and after](/images/2026-11-03-sun-dapple/poses-1-before-after.jpg "Mean luma, before and after: clearing 0.209 to 0.184, fallen tree 0.141 to 0.119, first bend 0.202 to 0.197, gate close 0.254 to 0.224, gate far 0.203 to 0.177, into the bank 0.107 to 0.088.")

![Poses 7 to 12, before and after](/images/2026-11-03-sun-dapple/poses-2-before-after.jpg "Mean luma, before and after: last stretch 0.177 to 0.171, long stretch 0.155 to 0.130, path start 0.215 to 0.216, start back 0.204 to 0.170, third bend 0.162 to 0.137, up at the canopy 0.289 to 0.260.")

The change costs nothing measurable. Two before and after pairs over the 12 poses read +1 to +4 % and −2 to +1 %, and the first run in a batch always runs slow. The shadow pass stays cached at 0.01 ms, and a walk through the woods gave a mean of 10.48 ms with no spikes.

Two gaps remain. The sunlit ground is a little bright and yellow, and the shade is 0.03 lighter than the reference, which darker, more mottled dirt with leaf litter in the sun would address. The view back along the path toward the start became darker, from 0.20 to 0.17 against 0.26 in its reference, because my canopy closes over the start and the reference opens to pale sky.
