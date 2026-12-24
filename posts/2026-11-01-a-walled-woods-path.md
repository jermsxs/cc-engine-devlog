---
title: A Path tool for the editor, and a woods path walled in by plants
date: 2026-11-01
order: 1
summary: A spline Path tool builds walls and scatters plants along a curve, so the woods' path holds the player in, with a closed start and clear crowns.
topics: outdoors, editor
cover: /images/2026-11-01-a-walled-woods-path/first-bend-after.jpg
---

In the reference photographs of a forest path, the player is held on a directed route. The bushes on each side are too dense to walk into, and the puddles lie on the path itself. In my woods the ground was open, and the player could wander anywhere between the trees.

I could have placed plants by hand, but then every change to the route would mean replacing them. I built a Path tool in the editor instead: move a point on a curve, and the walls and the plants follow. This post covers the tool, how I closed the path's start with forest, and two placement and lighting fixes that came from walking the result.

> **In short**
>
> - **Goal:** hold the player on a path through the woods, walled by dense plants, the way the reference photographs show.
> - **Approach:** a spline entity with child points, rebuilt on demand into invisible wall boxes and scattered plant copies that stand on the ground.
> - **What worked:** placing plants by the edge of their crown and not by their trunk, and ends-only layers for a deep backdrop that costs nothing along the rest of the path.
> - **What did not:** the first backdrop still showed the bank through the bushes. The bush walls also cost 5% to 16% of GPU time per view before I thinned them.
> - **Result:** the player stops 1.48 to 1.60 m from the path's centre line, the shade on the path reads about twice as bright as before, and the sunlit views barely moved.

![The first bend after the Path tool](/images/2026-11-01-a-walled-woods-path/first-bend-after.jpg "The first bend of the path: bushes and plants wall it in on both sides.")

## How a path tool places a wall of plants

A path in a level is described by a few control points and a curve through them. A common choice is a Catmull-Rom spline, which passes through every control point and takes its tangent at a point from its two neighbours. Sampling the curve at small steps gives a centre line. At each sample the tangent gives the direction of travel, and the perpendicular to it in the ground plane gives the direction across the path. Everything else is an offset along that perpendicular: the path's edges at plus and minus half its width, a wall just outside, a band beside it in which to place plants.

Placing plants in a band is a sampling problem. Each layer has a density in copies per square metre, a minimum spacing, a range of scale and a random seed. The number of copies is the band's area times the density. To avoid clustering near the centre line, positions are drawn uniformly by area and not by distance. Each copy is stood on the ground by a ray cast and given a random rotation and scale. Because the seed is stored, a rebuild gives the same result, and a change to the curve moves the copies without reshuffling them.

In my engine a path is an entity with point entities as children. The centre line is a Catmull-Rom curve through the points, and a point's X scale widens the path there, so a clearing is made by scaling a point. The Rebuild Paths command in the Edit menu puts invisible box walls along both edges of the curve, copies template entities (any entity found by name) into each scatter layer's band, and stands each copy on the ground colliders. A layer sets density, spacing, scale, sink and seed.

Everything generated replaces the previous result as one undo step. A scene of this size has thousands of generated entities, so I added a replace operation that swaps about 2,400 entities in one compaction pass and not 2,400 of them. The path also knows when it is out of date: moving a point or editing a template turns its line red in the viewport, and validation says to run the rebuild. The editor's tools expose the same operation to scripts.

The woods' path has 19 points and is 208 m long. Its layers are edge plants (nettle, weed, fern, grass, small shrub), bush walls of three bushes and two large shrubs 0.4 to 3.2 m from the edge, saplings, a few close trees, and puddle decals on the path.

### Checking the walls and the cost

I checked the walls in the game with scripted walks. Walking straight at the bushes from the middle, on both sides and at two places, the player stopped 1.48 to 1.60 m from the centre line. From the kitchen side the player walked 11.8 m onto the path, and at the far end the gate stopped them.

The cost was real. The editor's cost check showed +13% to +26% per view, mostly in the depth prepass, which grew by 0.5 to 1.0 ms. Thinning the hidden bush rows and edge plants won back 0.1 to 0.2 ms, and a 60 m cull distance on the bush copies up to 0.4 ms more. Against the build before the path, 1440p GPU time on the RTX 4070 rose 0.5 to 1.7 ms per pose, +5% to +16%: the path start went from 10.31 to 11.57 ms, the first bend from 8.99 to 10.47 and the long stretch from 10.33 to 12.01.

## Closing the path's start with forest

At the start of the path I turned around, and behind me it simply stopped. The ground was open, and past it stood the outer bank's row of curved trunks on a bare, sunlit slope. A walled path has two ends, and the ends are where a level most often shows its seams. The remedy is the one used at the outer edge of a level: close the end with collision, and put dense geometry behind it, deep enough that no gap lets the eye through. A single row of bushes shows what is behind it wherever the leaves are thin, so the backdrop needs depth and not only a front row.

![Looking back from the start of the path, after](/images/2026-11-01-a-walled-woods-path/back-after.jpg "A backdrop of bushes, saplings and trunks fills the view behind the start, where the path used to end in open ground.")

The tool got a close-start and a close-end option. Rebuild Paths then puts a half circle of wall boxes around that end, and every scatter layer's band wraps around it as a half ring, filled as densely as the sides. A second field makes a layer fill only those half rings, so a deep backdrop costs nothing along the other 208 m. The woods' path has two ends-only layers: bushes and saplings from 2.8 to 22 m beyond the edge at 0.3 per square metre, and trees from 3 to 24 m at 0.1 per square metre.

The first version was not enough. The closed end hid the ground, but the bank still showed over and through the bushes. I made the backdrop deeper, from 14 to 22 m, and then thinned it to half the copies at a larger scale, which looks the same and costs 1 ms less. A ray back from the path meets the wall about 1.75 m past the start, and in the game the player stops 1.5 m past it. The new pose that looks back from the start costs 9.23 ms of GPU time, where it had cost 6.75 ms when it was open ground. The denser first backdrop cost 10.28 ms.

### The editor's flashlight had been in my comparisons

While tuning exposure I noticed that the game's frame was much darker than the editor's at the same pose: 0.113 against 0.204 in mean luma. The editor meters the scene 0.9 EV brighter, because its preview flashlight is on by default and the game starts with it off. Every earlier editor comparison against the references had been made with the flashlight on. The comparison tool now reports whether it is on and leads with a warning when it is. I retuned exposure without it.

## Keeping bushes out of the camera, and light in the shade

Walking the path, I had two complaints. Large bushes poked out into the path and filled the view, and the path was too dark, even though I wanted the trees to block most of the sun.

### Placing by the trunk or by the crown

A scattered plant has an origin, usually its base, and a crown that spreads around it. If the placement rule measures the distance from the path to the origin, a plant at 0.4 m with a 1.5 m crown overhangs the path by about a metre. Scaling it up makes it worse, because the crown grows and the origin stays. The correct rule measures to the edge of the crown. A crown's reach is the template mesh's widest horizontal extent from its origin, multiplied by the template's own scale and the copy's random scale.

![A plant placed by its trunk and by its crown edge](/images/2026-11-01-a-walled-woods-path/crown-band.svg "Seen from above. Left: a plant placed by its trunk, with its crown overhanging the path. Right: a plant placed by its crown edge, which stops at the near limit.")

My layers measured by trunk, so a bush 0.4 m from the edge with a 1.5 m crown, scaled to 1.5, leaned up to 1.8 m over a 2.5 m path. A clear-crowns option on each layer now measures the band from each copy's crown edge, so no leaf comes nearer the path than the layer's near limit. Where no meshes are loaded, as in a headless run, the layer reports that crown sizes are unknown and places by trunk, instead of silently using a guess. Bushes, saplings and edge plants use clear crowns, and the edge plants may lean 10 cm onto the path edge. Trees are left alone, because their canopy over the path is what blocks the sun.

### Light under a canopy

Under a closed canopy most of the sun is blocked, and the light that reaches the ground is sky light through gaps and light scattered between leaves, a few stops lower than in a clearing. An automatic exposure system meters the frame's average luminance, converts it to an exposure value (EV100) and moves the camera toward it. Moving all the way makes every frame the same average brightness and removes the difference between a sunlit clearing and a dark stretch, so the target stops a fraction of the way from a fixed anchor to the metered value:

`target EV100 = anchor + adaptation * (metered EV100 - anchor)`

With adaptation at 1 every view is metered to mid grey, and near 0 the exposure stays at the anchor. The shade was dark because adaptation was only 0.2, which held every view near the anchor, so the sunlit start and the shaded stretches got almost the same exposure. I raised adaptation to 0.65, local shadows from 0.6 to 1.0, and lowered exposure compensation from 1.8 to 0.2 so that the sunlit poses stayed near the reference. Mean luma in the game, with no flashlight:

| Pose | Before | After |
|---|---|---|
| Sunlit pose from the reference (reference 0.176) | 0.180 | 0.209 |
| Long stretch | 0.079 | 0.148 |
| Fallen tree | 0.092 | 0.152 |
| Last stretch | 0.113 | 0.175 |

The shade nearly doubled and the sunlit views moved only about 0.03.

![The long stretch before](/images/2026-11-01-a-walled-woods-path/long-stretch-before.jpg "Before: the shaded path reads almost black, and bushes lean over its edges.")

![The long stretch after](/images/2026-11-01-a-walled-woods-path/long-stretch-after.jpg "After: the shade holds detail, and the bush walls stand back from the path.")

The bake's light-change check flagged one spot at +76% on the last stretch, where the bushes left the path, and the volume overall changed +1%. The cost check read -6%, -4%, -1% and -0% across its views, and the 1440p benchmark moved GPU time between -3.0% and +2.0% per pose.

## Results and limits

The path is now a tool and not a layout. I can move a point and rebuild the walls, the plants, the closed start and the crown clearance in one undo step, and the player is held on the path.

Several differences from the references remain. One reference has open sky over the path and sunlit golden leaves close by, where mine is a tunnel of leaves, and the canopy there is many trees deep. The wet path reads pale grey because it reflects the sky, so it needs reflection captures along the new path or darker water. My saturation is about 0.05 low. A frame-spike walk still shows a hitch of 16 to 23 ms near frames 213 to 234, which looks like shadow cascade redraws. The build from before this work shows the same hitch, worse at 23.2 ms.
