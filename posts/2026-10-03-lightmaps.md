---
title: Lightmaps for walls and furniture, and a baker 40 times faster
date: 2026-10-03
order: 1
summary: Bounce light baked onto walls and furniture instead of a coarse probe grid, with stitched seams, no leaks, and a bake cut from 263 s to 6.5 s.
topics: lighting
cover: /images/2026-10-03-lightmaps/hallway.jpg
---

Bounce light is the light that reaches a surface after bouncing off other surfaces, not straight from a lamp. In a dark house it is most of what is visible in the shadows, and it is what makes a corner darker than the middle of a wall. Until now every surface took it from a grid of probes: points in space, 60 cm apart, that store the light around them and are blended. A grid that coarse cannot show the darkening where a wall meets the floor, and near walls some probes sit partly inside the wall, so light smears through. The result was bright blobs on floors and walls that no lamp explained.

I replaced the coarse guess with an answer baked onto the surfaces themselves.

> **In short**
>
> - **Goal:** correct, detailed bounce light on walls, floors and furniture.
> - **Approach:** bake the light arriving at each patch of surface into a texture, the lightmap, and store a dominant light direction so that normal-mapped bumps react to it.
> - **What worked:** a faster ray-tracing tree, charts cut from each mesh without a second set of texture coordinates, and a least-squares stitch across chart seams.
> - **What did not:** lightmaps on rounded cushions came out in jagged steps until the seams were stitched, and the first smoothing filter carried light under walls.
> - **Result:** the house bake went from 263 s to 6.5 s (Release), the hallway floor now darkens along its walls, and cost stays within noise.

![The hallway lit by probes versus lightmaps](/images/2026-10-03-lightmaps/hallway.jpg "Top row, indirect light only: probes on the left, lightmap on the right. Bottom row, the final image. The floor darkens along the walls and the bright smear at the far end is gone.")

## How a lightmap works

Some lighting is too expensive to compute 60 times a second but does not change while the player moves: a lamp's light bouncing around a room does not depend on the camera. So it is computed once and stored in a texture. Each texel, a pixel of that texture, holds the light arriving at one small patch of surface, and at run time the shader reads it instead of computing it. Lamps and the flashlight still light everything live, so flicker and scripts keep working. Only the soft bounce light is baked.

For this every point of a surface must own a unique spot in the texture, with no overlaps and no tiling. That needs a second set of texture coordinates from unwrapping: cutting the surface into flat pieces called charts and packing them into one atlas.

Each texel stores diffuse irradiance, written as `E / pi`, the same unit my probes use, so the shader can swap one for the other. The bake is a gather. For each texel the baker sends up to 256 cosine-weighted rays over the hemisphere above it. A ray that hits a surface brings back that surface's albedo times the direct light there, computed with shadow rays to the lamps, plus the probe grid's light at the hit, which stands in for light that has bounced more than once. A ray that escapes sees the ambient sky. This is not a full path tracer: it traces one bounce and reads cached light for the rest, which is much cheaper and adequate in a house this dark.

Rays are random, so each texel is noisy, and the error shrinks with the square root of the ray count. A texel stops early once its standard error is under 4 percent of its mean, with rays going out in batches of 64. A single ray's radiance is capped at 2.0 so rare bright hits do not leave white pixels.

## Walls first

Walls, floors and ceilings are simple boxes, so they came first. Each face gets its own rectangle in one atlas at 10 texels per metre.

Texels inside other geometry, where a wall meets the floor, have nothing meaningful to compute. A texel sends 16 rays first, and if at least a fifth hit back faces it is marked invalid and filled from valid neighbours. The same filling serves the padding around each chart, because bilinear filtering reads four texels. About a third of a typical scene's texels are buried this way, so skipping them saves much of the work.

The house is dark and nearly all bounce light comes from a few lamp-lit patches of wall, which a texel's rays find only occasionally. That left blotches. Giving all texels on a face the same ray pattern turned blotches into streaks, and clipping bright rays barely helped. What worked was a smoothing filter that is wide where a texel is in the open and narrow near corners, so it keeps the darkening where surfaces meet.

## Baking 40 times faster

The first house bake took six minutes. Skipping buried texels brought it to about 100 seconds, but the whole lighting bake still took 263 seconds in a Release build and many minutes in Debug, which the editor's automation interface runs. I made the baker time each stage and added a command that times the ray tracer alone and counts work per ray. Each ray tested about 2,400 triangles.

> **Background: bounding volume hierarchies.** To find what a ray hits among 100,000 triangles you do not test them all. Triangles are grouped into boxes, boxes into larger boxes, up to one root. A ray tests the root first, and if it misses, everything inside is skipped. Builders choose where to split a node with the surface area heuristic, which estimates the expected cost of a ray crossing each candidate split. A fast version sorts triangles into a few bins along one axis and evaluates splits at the bin edges.

My builder used binned splits along one axis. When all of a node's triangles fell into one bin, as happens with thousands of small triangles from a vase beside one long wall triangle, it gave up and made one leaf of thousands of triangles, which every nearby ray tested in full. Twenty-four threads ran only 4.5 times faster than one, because they waited on memory.

The fixes:

- **The tree.** Try all three axes, split nodes that binning cannot separate at the median, and keep only small nodes, at most 8 triangles, as leaves.
- **The traversal.** Each node's box was tested twice, once when its parent looked at it and again when it came off the stack. It is tested once now. Triangles are stored in tree order with edges precomputed, so one test reads one small record.
- **The bake itself.** Lamps are clipped to their room in the renderer, but the baker traced shadow rays to lamps in other rooms. It now honours the boxes, so the bake matches what is drawn.

| | Before | After |
|---|---|---|
| Triangles tested per ray | 2,369 | 4.5 |
| Boxes tested per ray | 144 | 61 |
| Rays per second (24 threads) | 0.6 M | 14.3 M |
| House bake, Release | 263 s | 6.5 s |
| House bake, Debug | many minutes | 55 s |
| Hallway bake, Release | 11.5 s | 1.6 s |

## Furniture without a second set of coordinates

Furniture, door frames and trim still took the probes, so a bed frame did not darken where it met the floor. The usual route is to unwrap every mesh. I avoided that: when a mesh loads, it is cut into charts, groups of triangles that face the same way, each flattened along that direction into its own rectangle of the atlas. Every triangle records its chart and the shader finds the triangle from the GPU's primitive number, so the meshes do not change. A mesh placed many times at different sizes gets its own charts for each placement. Door leaves move, so they keep the probes, as do glass and double-sided parts.

![The bedroom with and without lightmaps on furniture](/images/2026-10-03-lightmaps/bedroom.jpg "Top: bounce light only, walls lightmapped on the left and furniture too on the right. Bottom: the final image. The bed frame and wardrobe darken in their recesses, and the armchair keeps the probes.")

Curved furniture was the problem. My first version put the armchair's rounded cushions in lightmaps and they came out in jagged steps. A 10 cm texel stores light for one direction, and a cushion's 3 cm curve turns from facing up to facing forward inside a single texel, crossing from one chart to another where each side has its own value. Probes shade a curve with each pixel's own normal, which handles this well. So at first only boxy meshes got a lightmap, those with at least three quarters of their surface facing within 15 degrees of one of their own axes. 134 of the house's meshes qualified.

Charts follow each object's own axes, because flattening along the world's axes fails for a chair turned 53 degrees. And since the lightmap already contains the occlusion baked into furniture vertices, that vertex occlusion is taken back out on lightmapped surfaces.

## Stitching the seams

Where two charts meet along a curve, each holds its own texels and a pixel reads the chart its triangle belongs to, so the border zigzags. That was the jagged line down the armchair's arm.

After the bake, every smooth edge where two charts meet is read from both sides, and the texels on both sides are adjusted by a least-squares solve until they agree. The solve compares what the shader would compute, the light and its direction, so seams also agree on bumpy surfaces. The armchair's seams went from 41 percent apart to 1.4 percent. Rounded furniture can now join the lightmap: 205 meshes in the house, up from 134, and 64 in the hallway, up from 31.

![The armchair's indirect light with probes, with a jagged seam and stitched](/images/2026-10-03-lightmaps/armchair-stitched.jpg "Indirect light times 3. Left: probes. Middle: lightmap with a jagged seam down the arm. Right: stitched, smooth, with contact shading.")

## The direction of the light

A texel held one colour, the light arriving at a surface facing one way, so bumps from normal maps such as plaster pits and floorboard grain reacted to lamps but not to bounce light. Several engines store directional information per texel to fix this. The cheapest form is one dominant direction: a pixel whose normal leans toward it receives more of the texel's light.

Each texel keeps `d`, the luminance-weighted mean direction of its gather rays, and records `w = 0.5 + dot(d, n)` at its own normal. The shader shades a pixel with normal `N` as `E * (0.5 + dot(d, N)) / w`, a soft half-Lambert falloff that is exact at the texel's own normal. Under an even sky a surface tilted 60 degrees gets 71 percent of the light, close to the 75 percent a real tilted plane sees. It costs four bytes per texel.

The first version cost 0.18 ms per frame, about 10 percent of the scene pass, because reading the lightmap at the top of the shader kept its values in registers through the whole direct-light loop. The shader now reads after the loop, and the cost is no longer measurable.

## Leaks under walls

The smoothing filter works on one face at a time, and a floor that runs under a wall is one face, so the filter carried light from one side of the wall to the other. A floor roofed over next to a wall came out 47 percent brighter beside it than a little further in. The filter now also checks that a neighbour's light comes from a similar direction, which it does not across a wall. A test fails without the check: 0.075 beside the wall against 0.051 further in.

The probes also disagreed with the lightmaps: across ten benchmark views they gave 1.34 times the lightmap's light on the same surfaces, because they sit in open air and cannot see a wall right beside a surface. Each probe is now scaled to match the lightmap texels near it, and the same measurement gives 1.01, so door leaves and glass, which stay on probes, sit at the right brightness.

## Results and limits

Bakes take 2.7 s for the hallway and 9.9 s for the house in Release, including 0.75 s for stitching and filtering. The benchmark stays within noise, at most +0.03 ms per pose, and video memory grows by 1 MB. The change is subtle in a house this dark, but contact darkening grounds objects in a way the probes could not.

- A 4-wide SIMD tree would roughly double the tracer, and baking on the GPU would make bakes interactive.
- One room cannot yet be rebaked alone when only it changes.
- Rounded meshes still depend on stitching. Charts that bend around curves would need a real unwrap.
