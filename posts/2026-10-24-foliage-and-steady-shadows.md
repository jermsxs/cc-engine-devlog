---
title: Why walking slowed down: shadow caching for cascades and turns
date: 2026-10-24
order: 1
summary: A scripted walk showed sun shadows redrawing every frame. Stepped cascades and spread-out redraws cut shadow time from 3.3 ms to 0.08 ms.
topics: outdoors, lighting
cover: /images/2026-10-24-foliage-and-steady-shadows/grass-at-the-path-edge.jpg
---

Measured against the second reference, my woods still lacked three things. Whole sprays read as big cut-out fronds from a few metres away, the thin upright young trees were missing, and the path edges had bare dirt where the reference has tall grass. I added finer crowns, young trees and grass. Then I noticed that the frame rate dipped while walking, and that leaves seemed to change places as they came closer. Both turned out to be the same kind of fault: work that was repeated every frame, or changed visibly, when it should not have been.

> **In short**
>
> - **Goal:** keep the woods cheap and steady while the player walks and turns.
> - **Approach:** measure a scripted walk, find what the sun's shadow cache was redrawing, and make its inputs change only in coarse steps.
> - **What worked:** cascades that move in steps, casters chosen from a coarse cell, and redraws spread over frames after a turn.
> - **What did not:** levels of detail that thinned the leaf cards made leaves visibly change place as the player approached.
> - **Result:** walking cost 2.4 ms less per frame, and the worst frame in a quick-turn test fell from 13.20 to 11.02 ms.

![Grass at the edge of the path](/images/2026-10-24-foliage-and-steady-shadows/grass-at-the-path-edge.jpg "Tufts of grass at the path's edge, with sun patches on the mud.")

## Finer crowns, young trees and grass

Tree cards are now 0.7 times the size and about twice as many, and leaves deeper in a spray are darker and drawn under the others, so a spray reads as a cluster of leaves and not a frond.

![Twig cards with depth shading](/images/2026-10-24-foliage-and-steady-shadows/twig-card-depth.jpg "The finer twig cards: leaves deeper in the spray are darker and sit under the others.")

My first attempt reshaped every tree. The tree skeleton and the card placement shared one random generator, so asking for more cards grew different limbs. A large dark trunk vanished, and auto-exposure then brightened the gate view by 13 levels. The cards now draw from their own generator, and the bark is identical to before.

I also added 102 young trees, 7 to 11 m tall and mostly bark, and about 400 grass tufts along the path edge. The grass is real geometry of 70 to 110 blades each, which sways in the wind and glows when lit from behind. My first version fanned out evenly like spiky stars and stood in the middle of the path, so the blades now flop one way per tuft. Grass as a masked material costs about 0.2 ms in view, and drawn as an opaque material it measured slower. The average GPU frame still went from 6.27 to 6.19 ms.

## Why walking got slower

I measured a scripted walk down the path, 2,600 frames at 1440p, before changing anything.

| Walk down the path | GPU average | Shadow | Worst second's p95 (CPU) |
|---|---|---|---|
| Before the new foliage | 9.24 ms | 2.71 ms | 13.9 ms |
| With the finer crowns | 10.01 ms | 3.26 ms | 13.9 ms |
| After the fix | 7.59 ms | 0.08 ms | 11.2 ms |

There were no single long frames, so the dips came from steady extra work, and the shadow pass was where it sat.

### How a shadow cache works

A shadow map depends on three things: the light, the geometry of the casters, and the volume the map is fitted to. If none changes, the next frame's map would be identical, so the tile can be kept and the draw skipped. Redrawing a tile submits every caster inside its volume again, which here means thousands of trees and plants.

A cascade is fitted to a slice of the camera's view, so in principle any camera movement invalidates it. Snapping its origin to whole texels, which I had added to stop edges crawling, still moves the tile each time the camera has moved one texel. For the nearest cascades a texel is millimetres to centimetres, so the tile changed on almost every frame of a walk. Standing still, tiles stay cached and cost nothing, which is why the standing-still benchmark never showed it.

### Moving cascades in steps

Each cascade's tile is now a sixteenth larger than the slice it covers, and its origin moves in steps of that sixteenth, 0.5 m for the nearest cascade. Until the camera has moved a step, the tile is reused. The cost is a sixteenth of each cascade's resolution. Shadow time while walking fell from 3.3 ms to 0.08 ms.

![The origin of a cascade tile against the camera's position](/images/2026-10-24-foliage-and-steady-shadows/tile-steps.svg "A tile fitted to the camera every frame is redrawn every frame; a tile whose origin moves in whole steps is redrawn only when a step is reached.")

Two more things invalidated tiles:

- **A tree cast its shadow with the level of detail the camera saw.** Each time one switched level, every tile it was in was redrawn. The full mesh now always casts.
- **About 2,500 plants with a cull distance** dropped in and out of the shadow as the player walked. Their cull distance for shadows is now measured from the camera's position rounded to a 4 m cell, so the casters change only when the player crosses a cell.

The general rule is that the set of casters in a cached tile must depend only on coarse state. Anything that changes with every metre of camera motion defeats the cache.

## Leaves that changed places

My tree levels of detail kept every second, then every fourth, pair of twig cards at a larger size, which saved triangles but changed the arrangement of the crown. Walking toward a tree swapped one arrangement of leaves for another, and leaves appeared in new places. A level of detail that changes silhouette or density is visible as a pop, because the eye can resolve the change.

The levels now simplify only the bark: twig bark is dropped and trunks and limbs get fewer sides, so one tree goes from 11.1 thousand triangles to 7.0 thousand and then 6.1 thousand. The leaves are identical at every distance. Compared with full meshes, an image differs by 2.8 at the path start where run-to-run noise is 2.0, and by 1.0 further down, below the noise.

Standing still, the poses now cost 0.1 to 0.7 ms more because far trees keep all their leaves. The reference pose went from 6.83 to 6.96 ms, and the slowest pose is about 14 ms on a 3060-class card by estimate, against a budget of 16.6.

![The path's start after the fix](/images/2026-10-24-foliage-and-steady-shadows/after_path_start.jpg "The start of the path with grass, young trees and the finer crowns.")

## Turning quickly

With cascades stepping, they stay put while I walk. A turn is different. It swings every cascade's slice around, so all four wanted to move in the same frame, and redrawing thousands of casters cost 3 to 4 ms in one frame. I could feel it as a small dip.

A periodic cost that arrives all at once appears as a spike even when its average is small. The remedy is to give the work a budget per frame and let the rest wait, which is acceptable only if the stale result is still usable. On a frame where several cascades want to move, only the farthest one, which has nothing coarser behind it, moves together with one other. The others keep their last drawn face and cached tile until their turn, the one that has waited longest first. After a turn all four are in place within three frames.

This costs no quality, because the shader uses the first cascade whose tile holds a point. Where a held cascade no longer reaches, the next, coarser cascade shadows that point for a frame or two. A sun that turns, or a new tile, still moves all of them at once.

I added a test that stands at the path start and whips the view left and right 20 times, 30 frames each, uncapped at 1440p:

| Quick turns | Average | p95 | Worst frame overall |
|---|---|---|---|
| Before | 7.39 ms | 10.01 ms | 13.20 ms |
| After | 7.14 ms | 9.31 ms | 11.02 ms |

A turning frame's worst case is now within about 0.6 ms of a standing frame's worst. The remainder comes from the view, since looking into the denser banks costs more than looking down the path. The woods benchmark images are pixel-identical to before, and walking the path is unchanged at 7.56 ms against 7.59 ms.

![Two frames after a turn and the difference from the settled frame](/images/2026-10-24-foliage-and-steady-shadows/difference_from_settled.jpg "Top: the view two frames after a turn ends. Bottom: its difference from the settled frame 20 frames later. Only leaves moving in the wind differ, with no blocky shadow change on the ground.")

## Results

Walking now spends almost nothing on the sun's shadows, and a quick turn no longer produces a visible spike. The remaining limits:

- The farthest cascade still redraws in the frame it moves, and it holds the most casters. A wider margin would trim the rest.
- A caster crossing a cull-distance cell still redraws the cascades it touches in one frame.
- Opaque two-sided foliage cost about 0.5 ms even out of view, and I do not know why yet.
- Bushes have no levels of detail, and far trees could use cheaper leaves, such as a combined card cloud or an impostor. Thinning the cards was not that.
