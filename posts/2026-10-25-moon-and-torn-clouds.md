---
title: A moon veiled by cloud, and storm clouds torn by wind
date: 2026-10-25
order: 2
summary: Compositing the moon behind cloud transmittance, removing black outlines, and shaping storm cloud with curl noise, wind shear and a fast low layer.
topics: outdoors
cover: /images/2026-10-25-moon-and-torn-clouds/veiled-and-clear.jpg
---

My volumetric night clouds worked, but four things in the sky were wrong when I held them next to a reference frame. The moon was a small plain circle that still showed through thick cloud. The clouds were bright blobs in front of a dark sky, where the reference has dark masses in front of a lighter, moonlit overcast. Some clouds had hard black outlines. And the shapes were soft and round, where wind-driven storm cloud is torn into streets and ragged scraps.

> **In short**
>
> - **Goal:** a moon that wind-blown cloud veils and reveals, and storm cloud that reads as dark, torn mass instead of soft fog.
> - **Approach:** draw the moon behind the clouds and multiply it by the cloud's transmittance, re-balance the cloud lighting, and displace the cloud noise with a divergence-free flow field.
> - **What worked:** rescaling transmittance so it reaches zero smoothly, curl-noise tearing, wind shear, and a second fast layer of low cloud.
> - **What did not:** brightening the cloud bodies, thinning clouds where the weather noise is low, and larger cloud cells each made the sky worse.
> - **Result:** the moon appears and disappears behind cloud as a test confirms, the black outlines are gone, and the added cost stays within 0.08 ms.

![The moon veiled by thin cloud and in a clear patch](/images/2026-10-25-moon-and-torn-clouds/veiled-and-clear.jpg "Left: the moon veiled by thin cloud. Right: the moon in a clear patch, with its dark seas and glow (a preview with less cloud).")

## How a bright object sits behind a cloud

A cloud march steps a ray through the cloud and returns two numbers per pixel. `scattered` is the light the cloud adds toward the eye. `T`, the transmittance, is the fraction of the light from behind the cloud that survives the trip through it. Whatever lies behind, here the sky and the moon, is combined with the standard volume equation:

```
final = behind * T + scattered
```

Where `T` is 1 there is no cloud and the moon shows fully. Where `T` is 0 the cloud is opaque and the moon is gone. Thin cloud lies in between and veils it.

The moon makes this equation unforgiving, because its disc is far brighter than the rest of the sky. A leftover of transmittance that is invisible against dim sky is visible against the moon. My march stops when `T` falls below 0.01, meaning 99% of the light is blocked, to save steps. The first version kept that remaining 0.01, and 1% of a very bright disc is still a pale circle. A ray that stops at the cutoff now counts as fully blocked.

## Drawing the moon behind the clouds

The old moon was drawn inside the half-resolution cloud pass and was 0.6° across, so it covered a few blurry pixels. The sky pass now draws it at full resolution, behind the clouds, and multiplies it by the transmittance.

- **Face:** shaded as a sphere. Dark, joined seas on the upper left follow the real near side, finer mottling stands for the highlands, and the rim is slightly darker.
- **Size:** 1.8° across, about 3.5 times the real moon at 0.52°. Films and games exaggerate it so that the seas can be read.
- **Glow:** a tight corona close to the disc plus a soft wide halo. Before, the corona outshone the disc and the disc vanished in it.
- **Position:** 25° above the horizon and 17° left of straight ahead from the gate, in the gap above the roof just beside the chimney. At 30° the canopy hid it from every gate pose.

![The gate before and after the new moon](/images/2026-10-25-moon-and-torn-clouds/moon-before-after.jpg "Left: a faint dot in the glow. Right: the moon beside the chimney, veiled by thin cloud.")

A test looks straight at the moon. In a nearly empty sky the disc stands 33 levels above its surround. Under a thick cloud deck the difference is -0.6, so nothing shows. The cost is within noise.

![The two captures from the moon test](/images/2026-10-25-moon-and-torn-clouds/test-clear-covered.jpg "The test's captures: the clear sky shows the disc on the left, a thick deck hides it on the right.")

## Dark clouds in front of a lighter sky

Side by side, the reference had dark, ragged storm masses in front of a lighter overcast. Mine were the reverse. I found four causes:

- The moon lit the cloud bodies as strongly as its own glow, so the clouds were the brightest thing in the sky.
- The density was so low that each ray averaged the fine noise over hundreds of metres, and the detail washed out.
- Denser clouds became flat cut-outs, and the weather noise left one giant clearing.

A cloud body at night is lit by the moon through the cloud and by diffuse sky glow. Behind and between the dense masses lies a thin, high overcast veil, also lit by the moon. The dense masses read as dark because they stand in front of that bright veil and let almost no light through. If the moon lights the bodies too strongly, the contrast reverses.

The detail problem is one of sampling. A ray's result is the average of its noise samples, and when each sample is small the average converges to something smooth. Raising the density makes each sample count, and a smaller noise scale puts more noise features inside each step.

My changes:

- The moon's share of the body lighting became its own constant, 0.13. The rest stays in the disc, the corona and the veil.
- A faint high overcast now sits behind the clouds, lit by sky light, mottled by broad noise and warm around the moon.
- Density rose from 0.06 to 0.08 and the noise scale fell from 9000 m to 5500 m.
- The cloud above a point now dims the sky light it receives, as an approximation of light that does not reach the lower parts of a thick cloud. One sample at half the distance to the top of the layer was enough; a two-sample version cost 0.65 ms and looked the same.
- Below a density of 0.4 the fringes thin quadratically, so edges go from see-through to solid, and a second finer octave frays them.
- 
I first tuned from views above the canopy, where the clouds looked fine, while from the ground the same clouds looked flat and washed out. All tuning moved to the ground views. 

Sky above the trees from the gate, in luma:

| | Mean | 5th percentile | 95th percentile | Standard deviation |
|---|---|---|---|---|
| Reference frame | 115 | 76 | 175 | 31 |
| Before | 125 | 51 | 234 | 58 |
| After | 113 | 47 | 239 | 58 |

The mean moved to the reference. My contrast is still wider, with darker clouds and a brighter patch round the moon.

## Black outlines from a cutoff

Looking up through the canopy, I saw a flat black cloud with a crisp outline against soft grey cloud.

![Looking up with a hard-edged dark cloud](/images/2026-10-25-moon-and-torn-clouds/high-view.jpg "From 80 m looking up before the fix: the dark cloud left of centre has a crisp outline, and a small dark speck floats above it.")

The cause was the moon fix itself. The march stops at `T = 0.01`, and the fix set `T` to exactly 0 there. But the moon's glow behind the clouds was multiplied by the fourth root of `T`, and `0.01^(1/4)` is about 0.32. A pixel just before the cutoff showed a third of the glow and its neighbour just past it showed none. That jump drew an outline round every dense cloud.

The fix has two parts. `T` is rescaled so it reaches 0 continuously at the cutoff:

```
T = saturate((T - 0.01) / (1 - 0.01))
```

The glow now comes through as the square root of `T`, which suits light scattered forward many times in thin cloud: it spreads the glow into a soft patch, while thick cloud still hides the moon completely.

Two smaller causes remained. Every opaque underside got the same light, because the shading sampled the cloud above at a fixed height. The sky light at each point is now attenuated by the optical depth between the point and the top of the layer, so thin cloud stays bright and thick cores darken gradually. The bodies were also too black, so the sky light on them rose by 15%, the undersides take 60% of the tops' light instead of 50%, and the fringes thin over a wider range.

Brightening the bodies to the veil's level washed the sky into flat overcast. Thinning clouds wherever the weather noise is low thinned almost the whole sky. Larger cells left the ground views looking at a clearing. From 80 m looking up, the darkest 5% of the sky rose by 8 to 15 levels, and the middle stayed about the same.

![Overhead, toward the moon, and high by the moon, before and after](/images/2026-10-25-moon-and-torn-clouds/spots-before-after.jpg "Before on the left, after on the right: the cut-out outlines and the small floating specks are gone.")

## Tearing the shapes

Three things still marked the clouds as computed. The edges were soft everywhere, like fog. The shapes were rounded cells, which near the horizon became a polka-dot field. And everything was one layer moving at one speed.

**Curl noise.** Real cloud edges are eroded by turbulence. Adding fine noise erodes the density but leaves the lumps round. To make edges tear and curl, I displace the lookup position of the fine noise with a vector field. That field must not bunch the noise up in some places and leave gaps in others, so it must be divergence-free, a flow with no sources or sinks. The curl of any vector field has that property, so the standard way to make one is to take three noise functions as a vector potential `P` and use `curl(P)`. In my version the potential is three Perlin noises of two octaves each and the curl comes from finite differences. The result is stored in three channels of the detail texture, with the erosion noise in the fourth. The texture grew from 32³ to 64³, about 1 MB generated once, so the fine detail no longer blurs. The displacement is 150 m, weaker at the tops, so the undersides tear most.

**Wind stretch and shear.** Storm clouds are drawn out downwind into streets, and their tops lean over their bases. I scale the cloud's own space by 0.75 along the wind and shear it with height so the tops sit 600 m downwind of the undersides. Stretched cells line up into rows, so the horizon's polka dots become stratocumulus rows.

**Scud.** Ragged low cloud moves fast beneath a storm deck. I added a second layer at 45% of the deck's height and 350 m deep, with shapes at 30% of the deck's scale, more stretched, drifting 1.7 times as fast, marched in 12 steps before the deck. Two layers at different speeds give a parallax cue, and the eye reads the faster one as nearer. It is a scene setting, so scenes without it are unchanged.

At full strength the sky became brush strokes, and a stretch of 0.75 with 150 m of curl kept it looking like cloud. At full opacity the scud formed dark lenses overhead, so it is translucent at 35% of the deck's density. Whole scraps glowed white near the moon until their moonlight fell off with their own thickness.

![Toward the moon, overhead and high by the moon, before and after](/images/2026-10-25-moon-and-torn-clouds/torn-before-after.jpg "Before on the left, after on the right: the shapes are drawn out into rows, the edges are ragged, and scud passes under the deck.")

## Results

The cloud work cost almost nothing. Measured at 1440p in the night woods, back to back, the curl and the stretch are within noise. The scud adds 0.01 to 0.08 ms for clouds plus volumetrics, which stand at 0.62 to 0.68 ms at the canopy. Frame time at the far gate pose read 6.85, 6.81, 6.81 and 6.86 ms across four runs. The day woods are pixel-identical at all 11 test poses.

Limits remain. The sky still has more contrast than the reference. A lightning flash does not yet light the scud. The scud moves quickly against the 12% history blend, so stills look clean but motion needs checking. I have not found a public-domain photographed night sky to use as the far veil, and I have not decided whether the whole night should be brighter.
