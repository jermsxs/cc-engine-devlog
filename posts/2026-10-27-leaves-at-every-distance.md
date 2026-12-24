---
title: Real leaves at every distance, thinned by size on screen
date: 2026-10-27
order: 2
summary: Bushes and saplings draw real 3D leaves at every distance and thin them leaf by leaf by on-screen size, so no switch to flat cards is left to see.
topics: outdoors, performance
cover: /images/2026-10-27-leaves-at-every-distance/thinning-by-pixels.jpg
---

A dithered cross-fade had removed the visible jump between leaf cards and leaf geometry. I could still see the switch, though. A bush a few metres ahead was a card, and as I walked up to it leaves appeared and the bush changed colour and density. The fade hides the exact moment of the swap, but not the fact that two different representations exist.

So I stopped switching. Bushes and saplings are now drawn with their real 3D leaves at every distance, and far plants draw fewer of them.

> **In short**
>
> - **Goal:** no visible change as the player walks up to a bush.
> - **Approach:** rank every leaf, draw only a share of them at distance, and enlarge the kept leaves so total coverage stays the same. The share depends on how large a leaf appears on screen.
> - **What worked:** thinning by pixels instead of metres, thinning inner leaves first, a cheaper far twin of each leaf, and reusing the prepass's cut-out in the lit pass.
> - **What did not:** a vertex shader without motion-vector work gave an identical image and no speed-up.
> - **Result:** walk-in frames differ from full detail by a mean of 0.06 to 0.10 out of 255, but the frame costs about 0.8 to 1.8 ms more, and the woods are over budget.

![Walking in at 18, 11 and 8 m with three schedules](/images/2026-10-27-leaves-at-every-distance/thinning-by-pixels.jpg "Each row is one distance. Left: thinned from 3 m. Middle: thinned from 12 pixels. Right: every leaf.")

## Why a level-of-detail switch is visible

A level of detail (LOD) replaces an object with a cheaper one once it is far enough that the difference should not show. For foliage the assumption fails twice.

1. The cheaper version is a different kind of thing. A card is a flat texture, and a leaf mesh is geometry. Their colour, density, lighting and silhouette never match exactly, and the eye follows a bush as you approach.
2. A switch at a fixed distance means a fixed number of pixels per leaf only for one resolution and field of view. On another monitor it happens at a different apparent size.

Cross-fading shortens the problem to a few frames of dither. Removing the switch removes it.

## Thinning leaf by leaf

Real leaves at distance cost triangles. A bush covering 40 pixels still has the same hundreds of leaves as one covering 400. The answer is to draw fewer leaves with no visible event when the number changes.

I used stochastic simplification, described by Cook, Halstead and others in 2007 for dense natural scenes. A plant with `N` leaves keeps a random share `s` of them and enlarges each kept leaf so that the total coverage stays about constant. The plant looks as full as before and costs `s` times as much. A leaf's area is scaled by `1/s`, which is a linear scale of `1/sqrt(s)`.

My version:

- **Ranking in the mesh.** A build script gives every leaf of a plant a rank and sorts the index buffer by rank, so the triangles of the first `s·N` leaves are a contiguous prefix. A draw call takes just that prefix, so far bushes really cost fewer triangles.
- **Leaf offsets in the vertex.** Each vertex carries its leaf's offset from the stem point, packed into the vertex colour beside the baked occlusion. The vertex shader can then scale the leaf about its own stem.
- **A soft edge for the share.** A leaf at the boundary does not vanish. It shrinks to its stem over a band of 15% of the share, and a point draws nothing. Walking changes nothing visible, because only a few leaves grow or shrink a little per step. With `rank` between 0 and 1:

```
shown = saturate((keep * (1 + 0.15) - rank) / (0.15 * keep));
pos   = stem + offset * (grow * shown);   // grow = 1/sqrt(keep)
```

- **Stems.** Spray stems and the finest branches have their own mesh slot. They thin the same way but only shrink, so far bushes do not become tangles of bare twigs.
- **No card levels.** The card files for bushes and saplings are gone. Trees keep their levels, because their crowns are far overhead.

Shadows follow the share. Faces near the player use the camera's share in steps of 1/64, so cached torch and lamp shadows re-render only when it really changes. The sun's cascades are soft and use the share squared, because fewer, larger leaves cast the same shade. The fixed faces use the floor share, so they stay cached.

### The first schedule: distance

The first version drew every leaf within 3 m, then let the share fall as the square of the distance down to a floor of 1 in 36. The square follows from geometry: a plant's on-screen area falls as `1/d²`, so keeping `1/d²` of the leaves keeps leaves per pixel about constant. Walking in at 7, 5, 3.5 and 2.5 m, I saw no switch.

![Walking in toward a bush](/images/2026-10-27-leaves-at-every-distance/walk-in.jpg "Day woods walking in toward a bush at 7, 5, 3.5 and 2.5 m, top left to bottom right. The bush does not change character at any step.")

## Thinning by size on screen

I walked up to bushes again and still saw leaves appear a few steps before I reached them. Thinning started at a fixed 3 m, where a leaf is about 50 pixels long. At that size each added or removed leaf is individually visible, and by 6 m the remaining leaves were already scaled to twice their size.

The right variable is the leaf's size in pixels, not a distance in metres. The schedule now draws full detail out to where a leaf is 12 pixels long, about 12.5 m at 1440p and nearer at lower resolution, where leaves are also smaller on screen. Beyond that the share still falls as the distance squared, so kept leaves stay about 12 pixels long.

I also made the thinning harder to see. The build script now ranks a plant's leaves by how deep in the crown they sit, with 75% weight, plus 25% randomness. Hidden inner leaves go first, and the outer shell, which the eye follows, goes last.

I measured walk-in frames at 24, 18, 14, 11, 8 and 6 m against the same frames with every leaf drawn, as the mean absolute difference over 8-bit pixels:

| Thinning starts | Mean absolute difference |
|---|---|
| at 3 m | 0.49 to 1.50 |
| at 16 pixels | 0.12 to 0.15 |
| at 12 pixels | 0.06 to 0.10 |
| at 8 pixels | 0.03 to 0.07 |

![A bush at mid distance with cards, every leaf and thinned leaves](/images/2026-10-27-leaves-at-every-distance/cards-full-thinned.jpg "Left: the old cards. Middle: every real leaf. Right: thinned. The thinned bush reads close to the full one.")

## Paying for it

Drawing every leaf out to 12.5 m is expensive: with every leaf everywhere the frame took 25 ms. Two measures recovered much of it.

**The lit pass reuses the prepass's cut-out.** A depth prepass draws the scene's depth first, and the lit pass then draws with a depth test of EQUAL, so each pixel is shaded only by the surface that won it. For alpha-tested leaves, the prepass discards a leaf's transparent pixels, and the lit pass was repeating the test and discarding too. A shader that can discard weakens early depth rejection, so hidden leaf pixels were still being shaded. The lit pass for foliage now trusts the prepass: depth EQUAL and no discard, so hidden leaf pixels never run the shader. The image is unchanged to within rain noise, at most 3 pixels over 8 levels at three poses.

**A far twin of each leaf.** A leaf mesh has 9 vertices and 8 triangles, folded along the midrib. The far twin uses the same vertices and draws 4 triangles from the edge vertices. The outline is identical and only the fold is flattened. It is used where a leaf is 12 pixels long, since the fold is then smaller than a pixel, and in every shadow, which needs only the outline. Exactly one of the near and far pair is drawn at any distance.

A third idea failed. A lit-pass vertex shader without last frame's position, which only motion vectors need, gave a bit-identical image and was no faster. Rendering a quarter of the pixels at 720p still kept about 75% of the extra cost. The cost is the triangles, not vertex work or pixels.

## Results

At 1440p without TAA in the night woods, frame times with thinning from 3 m against from 12 pixels in the same build:

| Pose | From 3 m | From 12 px | Change |
|---|---|---|---|
| path start | 9.77 | 11.40 | +1.63 |
| first bend | 7.27 | 8.34 | +1.07 |
| clearing | 8.66 | 9.73 | +1.07 |
| up at the canopy | 5.81 | 6.75 | +0.94 |
| gate close | 6.22 | 7.06 | +0.84 |

![Into the bank with real leaves at every distance](/images/2026-10-27-leaves-at-every-distance/into-the-bank.jpg "Saplings and bushes in the night woods, with real leaves out to the distance where thinning starts.")

Walking with a quick turn, the GPU mean is 11.47 ms, against 9.86 with thinning from 3 m. The worst frame is 22.0 ms, which is a lightning flash redrawing every sun cascade and the far fixed face, about 4,500 to 5,000 casters each. With no leaves in the shadows at all that second still costs 1.19 ms of shadows against 0.38 for the base, so most of the spike predates the leaf work. Thinning from 16 pixels would save about 0.3 ms at twice the difference from full detail.

The picture now shows no switch at any distance, and far bushes read slightly sparser than the old cards, which were denser than the real sprays (200 leaves for a card spray against 48 real). The woods are over budget: 11.4 ms at the path start on my RTX 4070, against a target of about 8 ms on an RTX 3060-class GPU. Further cuts could be a 2-triangle twin at a larger distance or fewer triangles in the near leaf, and the flash spike could be spread over frames or kept on the cached shadow faces.
