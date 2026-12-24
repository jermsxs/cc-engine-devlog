---
title: Cutting the cost of swaying shadows from 2.1 ms to 0.35 ms
date: 2026-11-09
order: 1
summary: Wind-animated shadows cost 2.15 ms a frame at native. Letting cascades take turns and swaying only the nearest one cut that to about 0.35 ms.
topics: performance, lighting
cover: /images/2026-11-09-merge-and-swaying-shadow-cost/one-cascade.jpg
---

[Swaying shadows](/posts/2026-11-08-wind-and-swaying-shadows/) made the woods feel alive: the shade patches on the ground now move with the leaves above them. They also cost 2.15 ms a frame in the day woods at native resolution, where the frame went from 9.97 to 12.12 ms. My target is 1440p at 60 fps on an RTX 3060-class card, a budget of about 8 ms, so that was too much. This post explains where the cost came from and how I removed most of it without changing what the shadows look like.

> **In short**
>
> - **Goal:** keep shadows that sway with the wind, at a fraction of their cost.
> - **Approach:** measure the shadow pass, then redraw each swaying cascade less often and limit sway to the cascade where it is visible.
> - **What worked:** cascades taking turns, and swaying only cascade 0.
> - **What did not:** leaving cascade 0's area out of cascade 1, which saved nothing.
> - **Result:** the shadow pass fell from 2.45 to 0.54 ms at native, and the whole cost of swaying from 2.15 ms to about 0.35 ms.

## Where the cost was

I measured before changing anything. These are shadow-pass GPU times over a woods walk at native resolution, with the triangles and pixels the pass handled in a frame.

| What was drawn | Shadow GPU | Triangles a frame | Pixels shaded a frame |
|---|---|---|---|
| Swaying shadows off | 0.01 ms | 0.5 M | 3.5 M |
| Cascade 0 only | 0.88 ms | 2.6 M | 58 M |
| Cascades 0 and 1 (the default) | 2.46 ms | 7.8 M | 127 M |

The pixel count explains the cost.

> **Background: why foliage is expensive in a shadow map.** A shadow map draws depth only, so the pixel shader does very little. For a solid object that is cheap. A leaf is a flat quad with an alpha-tested texture, so the shadow pass must run a shader that samples the texture and discards transparent texels. A depth test cannot reject hidden layers early, because the shader may still discard a texel and let the layer behind show through. Every leaf layer over a texel is shaded, and a crown holds many layers. The cost scales with the layers per texel and the texels drawn, not only with the triangle count.

Two tiles of 2048 by 2048 texels hold 8.4 M texels. Shading 127 M pixels into them is about 15 alpha-tested leaf layers per texel, and the wind also moves 7.8 M triangles in the vertex shader. Trunks, rocks and the ground make up 27% of the triangles but almost none of the pixels. Drawing only the swaying casters every frame saved 0.2 ms, so I did not build a separate cache for the still casters.

## Cascades take turns

Two cascades sway, and each was redrawn every frame. I changed it so each is redrawn every other frame, staggered so that exactly one is redrawn per frame. That halves both the triangles and the pixels.

![Cascade 0 and cascade 1 alternating over six frames](/images/2026-11-09-merge-and-swaying-shadow-cost/turns.svg "Each swaying cascade is redrawn every other frame, staggered, so one is redrawn on each frame. A resting cascade keeps the sway it was drawn with.")

This works because the motion per frame is so small. A leaf moves a millimetre or two a frame, which is under one texel of the nearest cascade (4 mm). A shadow one frame old is at most one texel behind its leaf. Before swaying shadows existed, shadows were a whole swing (66 mm) away from their leaves.

The rules for resting are strict. A resting cascade keeps its tile only if that tile was drawn swaying from the same face and with the same casters. A cascade that has to move, or one where a caster came or went, is redrawn at once. A resting cascade also keeps its face and moves on its own turn. The torch's shadow is still redrawn every frame, since it is close to the player and was never the cost.

I walked 1,880 frames of the woods at native in mirrored order:

| | Every frame (before) | Turns (after) |
|---|---|---|
| Day woods, native: frame | 12.19 / 12.14 ms | 11.07 / 11.06 ms |
| Shadow pass (GPU) | 2.44 / 2.40 ms | 1.23 / 1.19 ms |
| Slow frames found by the spike check | 1 + 1, both walks failed | 0 + 0, both passed |
| Day woods, Performance: GPU | 5.31 / 5.31 ms | 4.95 / 4.95 ms |

At native the swaying shadows now cost about 1.0 ms instead of 2.15 ms. At Performance the GPU does 0.36 ms less a frame, but the frame waits on the CPU and stays near 5.9 ms, so that is headroom for a slower GPU.

![The same frame with turns and with every-frame redraw](/images/2026-11-09-merge-and-swaying-shadow-cost/turns-vs-every-frame.jpg "The same frozen-camera frame with the swaying cascades taking turns (left) and redrawn every frame (right). The leaf shadows and sun patches look the same.")

I captured the same frame in both modes. The shadows match in detail, and only the moment of the wind differs. The wind runs on the real clock, so two runs of the same mode differ as much as turns against every frame. There are no seams or doubled shadows where cascade 0 hands over to cascade 1.

## An idea that saved nothing

The shader reads cascade 0 wherever its tile covers a receiver, so cascade 1 never shows the casters in that area. Leaving them out of cascade 1 looked like a free saving. I built it exactly: cascade 0's far plane reached the scene's deepest receiver, and cascade 1 was redrawn whenever cascade 0 moved. The walk took 11.15 and 11.32 ms with it and 11.25 and 11.26 ms without. A tree's crown is too large to fit inside cascade 0's square and clear of its blend band, so almost nothing was left out, and the deeper far plane added casters to cascade 0. I took it out.

## Only the nearest shadows sway

After turns, the swaying shadows still cost about 1 ms, nearly all of it cascade 1, whose texels are 9 mm and which covers the ground from about 5 to 11 m. Cascade 0 covers the ground within about 5 m, where a leaf's shadow is easiest to see moving. I limited swaying to cascade 0. With one cascade swaying, it is redrawn every other frame, so its own cost halves too.

Woods walk at native, 1,880 frames, mirrored order:

| | Two cascades (before) | One cascade (after) | No swaying |
|---|---|---|---|
| Frame | 11.00 / 11.03 ms | 10.36 / 10.40 ms | 10.02 ms |
| Shadow pass (GPU) | 1.27 / 1.29 ms | 0.54 / 0.53 ms | 0.13 ms |
| Slow frames | 0 + 0 | 1 + 0, both passed | 0 |

![The path start with one cascade swaying](/images/2026-11-09-merge-and-swaying-shadow-cost/one-cascade.jpg "The path start looking down at the ground, with only cascade 0 swaying. The leaf shadows and sun flecks match a capture with two cascades swaying.")

The same still frame with one cascade and with two swaying matches in the leaf shadows on the path and in the sun flecks, and only the moment of the wind differs. I found no seam and no doubled shadow where the swaying near shadows hand over to the still ones further out.

## Results

- At native, swaying shadows cost about 0.35 ms, against 2.15 ms at first and 1.0 ms after the turns.
- The shadow pass went from 2.45 to 0.54 ms, close to the 0.13 ms it takes with no swaying.
- Beyond about 5 m the shadows are cached and do not move with the wind.

Two limits remain. Swaying is on at every graphics preset, so a lower preset has no way to drop it except a command-line switch. And the cost that is left is leaf layers: most triangles in a visible tree win no pixel, and only culling at a finer grain than whole plants could skip them.
