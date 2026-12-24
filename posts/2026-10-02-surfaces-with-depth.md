---
title: Giving surfaces depth up close: parallax, triplanar and wear
date: 2026-10-02
order: 2
summary: Parallax occlusion mapping, triplanar blending, baked occlusion and shape-driven wear make floors, walls and furniture hold up at close range.
topics: materials
cover: /images/2026-10-02-surfaces-with-depth/wear-counter.jpg
---

In a first-person game the player looks at surfaces from arm's length, and mine were still flat pictures. The normal maps bent the light correctly, but a groove never hid anything: from a low angle, tile grout and the seams between boards looked painted on. The furniture looked new, with every edge crisp and every joint clean. This post covers four changes that make a surface respond when the camera comes close.

> **In short**
>
> - **Goal:** surfaces that show depth, contact shading and age at close range, at a small GPU cost.
> - **Approach:** ray-march a height map in the shader, blend texture projections on curved surfaces, bake occlusion and wear masks per vertex when a mesh loads, and encode textures at higher quality.
> - **What worked:** a step count that adapts to the viewing angle, and masks computed from the mesh's own shape.
> - **What did not:** the first parallax cost up to 1.1 ms per frame, and the first occlusion bake showed almost nothing because the meshes had too few vertices.
> - **Result:** grout sinks behind tile edges, trim reads as one profile, joints darken and paint chips along edges. Each step costs about 0.04 to 0.21 ms.

![A kitchen cupboard without and with wear](/images/2026-10-02-surfaces-with-depth/wear-counter.jpg "Left: new paint. Right: the paint chips to wood along the stiles and drawer edges, and the panel joints, drawer gaps and plinth gather grime.")

## Parallax occlusion mapping

A normal map changes the direction a surface reports to the lighting, but it does not change where the surface is. Looking at tile from a low angle, the grout lines should sit below the tile faces, with the near edge of each groove hiding part of its far wall. A flat polygon cannot do that.

> **Background: parallax and height maps.** Hold a finger in front of you and move your head: near things shift against far things. A flat polygon has no such shift. Parallax mapping restores it using a height map, a greyscale image that says how far below the polygon's surface each texel lies. A view ray enters the polygon's plane at some point, but if the real surface is deeper there, the ray travels on and meets the surface further along. The textures should be read where the ray meets the height field, not where it crossed the polygon.

Parallax occlusion mapping (POM) finds that point by marching. In tangent space, the ray's travel across the surface is `-v.xy / v.z * depth` for a ray that goes a full `depth` down, where `v` is the unit vector to the eye. The march splits that travel into equal depth steps and compares the ray's depth at each step with the height map. It stops at the first step below the surface and interpolates between the last two to estimate the crossing. Colour, normal and roughness are then sampled at the shifted coordinate.

![A view ray stepping through a height map](/images/2026-10-02-surfaces-with-depth/parallax-march.svg "The ray enters at the polygon's surface but meets the groove's far wall, and the texture is read at the hit.")

The limits are well known: the polygon's silhouette stays flat, too few steps give terraces at grazing angles, and the cost is one height read per step per pixel.

**My version.** The engine already had height maps in its material library that nothing sampled. Each material's descriptor block now holds a sixth texture, bound at a new register so no later register had to move. A material value gives the depth of the darkest texel in metres, and its default of 0 keeps parallax off, so other materials are unchanged. A simplified loop:

```hlsl
float steps = round(lerp(16.0, 6.0, saturate(vt.z)));  // more steps at grazing angles
float2 stepUv = reach / steps;                         // uv travel per step
float stepDepth = 1.0 / steps;
for (int i = 0; i < 16 && rayDepth < surfaceDepth; ++i)
{
    current += stepUv;
    rayDepth += stepDepth;
    surfaceDepth = ReliefDepthAt(current);             // the height map, as depth below the surface
}
// then interpolate between the last step above the surface and the first below it
```

It takes 6 steps when looking straight at a surface and up to 16 at a grazing angle. It fades out by 6 m, where 3 mm of relief is under a pixel at 1440p, and at very grazing angles, where it would need too many steps. I wrote height maps for the parquet (sunk seams, bevels, a slight cup per board), the plaster and two tiles (recessed grout), with depths of 4 mm for parquet and 3 mm for plaster and tile.

![Wall tile at a low angle, with parallax off on the left and on the right](/images/2026-10-02-surfaces-with-depth/tile-zoom.jpg "Left: the grout is painted flat. Right: it sinks behind the tile edges and the lit rims of the tiles show.")

The first version cost up to 1.1 ms of GPU time per frame at 1440p, 10 to 30 percent, far too much for millimetre detail. Three changes brought it to 0.05 to 0.21 ms: the depth prepass no longer runs parallax, since its normals barely change; the fade distance went from 11 m to 6 m; and the step counts went from 8 to 28 down to 6 to 16. The dark wood floor, used on 68 surfaces, gets no parallax because its grain relief was too soft to be worth the cost.

The plaster's first height map also had broad swells half a metre across. Parallax shifts the lookup in proportion to depth, so broad height differences made a whole patch of wall slide as the player walked. The generator now removes everything broader than a twelfth of the texture and keeps trowel marks, pits and bubbles.

## Triplanar projection for curved trim

Most of the house has no texture coordinates. Walls, floors and stairs are boxes, and baseboards and rails are authored mouldings. For these the shader derives coordinates from the world position: for each pixel it picks the axis the surface faces most and projects the texture along it. On a flat, axis-aligned face that is exact. On the rounded bead of a baseboard the facing direction swings through 90 degrees, and the projection jumped from side to top partway round the curve. The grain jumped there, and on the next slope it stretched into bands, because projecting along an axis nearly parallel to the surface stretches the texture. The result was a sawtooth along the top of every baseboard.

> **Background: triplanar mapping.** Project the texture along all three axes and blend the three results by how much the surface faces each axis. The weights come from the normal, `w = |n|^k`, normalised to sum to 1. On a flat face one weight is 1, and where the surface turns the projections cross-fade, so no jump occurs. The exponent `k` sets the blend width: at `k = 1` surfaces blur together over a wide range of angles, while a larger `k` keeps one axis dominant and narrows the blend to where it is needed. Normal maps need care, because each axis has its own tangent frame. Each projection's offset is converted to a world-space bend and the bends are added before renormalising.

I use `pow(|n|, 8)`. A face counts as flat when one weight is at least 0.98, and axes with a weight under 0.01 are skipped, so flat faces take a single sample at the old cost. Only real curves and rotated boxes pay for three. The blend costs +0.01 to +0.20 ms in the hallway, whose corridors are lined with trim, and -0.04 to +0.05 ms in the house.

![A baseboard before and after triplanar blending](/images/2026-10-02-surfaces-with-depth/trim-zoom.jpg "Left: a sawtooth of stretched grain along the cap. Right: the bead and cove read as one continuous profile.")

Checking the normals view turned up two older faults. On walls, the texture's v ran up the wall, so every image was upside down: nobody noticed on plaster, but the damask's flowers pointed down and its water stains ran upward from the baseboard. And DirectX-convention normal maps (green channel pointing down the image) had their vertical component flipped on world-projected surfaces, so every bump was lit as if it were a dent. The flip now depends on the projection: on world projection the bitangent runs down the image, so DirectX maps need no flip, and on authored coordinates it runs up the image, so they still do.

## Baked occlusion and better texture compression

A drawer under a worktop and the bead of a moulding should be a little darker, because less light reaches them. Ambient occlusion is the fraction of the hemisphere above a point that is open to the sky within some distance. My screen-space version catches some of it, but it runs at half resolution and sees only what the camera sees. So the engine also bakes occlusion into the vertices when a mesh is imported.

Each vertex casts 48 cosine-weighted rays into its hemisphere. A hit within reach counts as occlusion, fully when near and hardly at all at the edge of the reach. The reach is 0.35 of the mesh's diagonal, between 2 cm and 25 cm. The rays use the probe baker's bounding-volume hierarchy on every core, and the house's 30 meshes take about 0.4 s in all.

The first look showed almost nothing. Occlusion is stored per vertex and interpolated across a triangle, and my box faces had vertices only at their four corners, so there was no vertex along a joint to darken. The mesh builder now splits box faces into cells of at most 6 cm. The wardrobe went from about 600 triangles to 15,900, which the GPU does not notice.

![The butler sink cupboard with baked occlusion off and on](/images/2026-10-02-surfaces-with-depth/ao-zoom.jpg "Left: no baked occlusion. Right: the curtain darkens where it tucks under the sink frame, and the joints around the posts pick up contact shading.")

Textures got an upgrade too. GPUs store textures in 4 by 4 pixel blocks. BC1 spends 8 bytes per block, with two endpoint colours and a 2-bit index per pixel, so a block holds only four colours. BC7 mode 6 spends 16 bytes: two 8-bit endpoints and a 4-bit index per pixel, giving 16 levels. Smooth dark gradients, which describe most of this house, band visibly in BC1. I wrote a BC7 encoder with principal-axis endpoints, least-squares refinement and all four p-bit pairs tried. On the plaster scan it scores 51.4 dB against BC1's 40.5 dB, at one byte per pixel instead of half a byte.

## Wear and grime from the shape

Old things wear where hands and feet touch them and collect dirt where a cloth never reaches. Painting that on every piece by hand does not scale, and my pieces come from scripts. The shape already says where wear belongs. Material tools use a curvature map for this: convex edges, where paint chips and metal shows through, and concave corners and joints, where grime gathers. A third useful signal is height above the floor.

The engine computes three masks per vertex when a mesh loads, using ray queries:

- **Edge.** Short rays along the surface from just under each vertex. A convex edge is where such a ray leaves the solid within a short reach, and gentle curves do not count.
- **Crevice.** Rays from just over the surface that meet a face turned back at them, or that pass from one part of the mesh into the next, mark a concave corner or a joint. Two boxes butted flush make a grimy joint, not a worn edge.
- **Floor.** For meshes standing on the floor, how close the vertex is to the bottom.

![The wear masks shown as a debug view](/images/2026-10-02-surfaces-with-depth/wear-masks.jpg "The mask view: edges red, crevices and joints green, the floor blue.")

Each material then says what shows through. Painted trim chips down to bare wood, brass and nickel rub bright, cast iron wears to metal and mahogany polishes at the edges. Grime darkens and roughens joints, crevices, feet and the darkest occlusion corners. Glass, water, mirrors and bulbs stay clean.

Smooth vertex masks would make every edge wear the same, so the shader thresholds each mask against noise fixed to the object, which keeps it attached when a door swings. A broad second noise leaves whole stretches of an edge untouched. My first try outlined the hallway door's panels in bright lines, and broader noise with softer wood colours fixed that. Box faces also gained a row of vertices 8 mm in from every edge, so the worn band stays narrow.

## Results and limits

Parallax added 0.04 to 0.21 ms per pose in the hallway and the wear layers 0.04 to 0.08 ms per pose in the house. Every pose stays under 3.7 ms at 1440p.

- The library's walls and floors are built-in boxes with no vertex masks, so they get the detail maps but no wear. Their dirt still comes from decals.
- Wear on lathes and sweeps follows their own vertex density, so coarse rings wear in wider bands.
- Parallax has no self-shadowing, so a groove does not shadow itself under a low lamp.
