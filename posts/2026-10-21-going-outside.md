---
title: Taking the renderer outdoors: sky, cascaded shadows and leaves
date: 2026-10-21
order: 1
summary: The first outdoor renderer steps: a photographed HDR sky, cascaded sun shadows, leaf-shaped shadows, light through leaves and wind.
topics: outdoors, lighting
cover: /images/2026-10-21-going-outside/o2-box-woods-four-cascades.jpg
---

Until this point the engine had only drawn interiors: a hallway, a two-storey house and a kitchen with a sunlit window. Every pixel that no object covered was a hard-coded near-black, and "sky" meant one flat ambient colour. That is enough for a corridor and no use for a forest.

The next scene opens the kitchen's back door onto a path through woods that ends at an old iron gate. Before building any of it, the renderer needed three things: a sky, a sun whose shadows reach across a whole forest, and leaves that behave like leaves. I tested each on cheap stand-ins, sixty box trees and a single test bush, so the feature is visible without any art in the way. Those images are renderer tests, not the woods.

> **In short**
>
> - **Goal:** a renderer that can draw a daylight forest: sky, long sun shadows, leaf-shaped shadows and moving foliage.
> - **Approach:** a captured HDR sky, four cascaded shadow maps for the sun, alpha-tested cut-outs in every pass that reads depth, and wind in the vertex shader.
> - **What worked:** each feature, checked on a stand-in scene.
> - **What did not:** plain mip-mapping made distant leaves vanish, and the shadow cache means swaying trees still cast still shadows.
> - **Result:** four cascades cost 0.12 to 0.15 ms in the opaque pass on an RTX 4070 at 1080p, plus 0.45 ms in the fog.

![Box trees casting long shadows across the ground](/images/2026-10-21-going-outside/o2-box-woods-four-cascades.jpg "Four cascades: each tree's shadow reaches the ground, including the far ones.")

## The sky

Air molecules scatter short wavelengths far more than long ones, which is why the daytime sky is blue and a low sun, whose light crosses more air, turns orange. Dust and droplets scatter all wavelengths about equally and mostly forward, giving the pale glow around the sun and the haze at the horizon.

A renderer can reproduce this by marching a ray through a modelled atmosphere, or it can use a captured sky: a panorama stored as linear radiance, an HDR image, which already contains the scattering as it was measured. It can be drawn behind the scene, and it can also light the scene, because for each direction it says how much light arrives from there. I used a captured sky, since the woods have one specific hazy look to match and a photograph reaches a plausible sky faster than tuning a model. The cost is a fixed time of day. I have not built a procedural sky for this scene.

The sky is a CC0 hazy afternoon from Poly Haven with no ground or tree line in it, so that my trees do not compete with a photographed horizon. I wrote the loader for the Radiance HDR format, which stores each pixel as three 8-bit values with a shared exponent, compressed by run-length encoding.

Two details decide how it works as a light:

- **The sun in the photograph is clamped.** The scene has its own sun, a directional light with shadows. If the photographed sun kept its full brightness, every bake would contain a second sun that casts no shadow. A radiance cap on the map leaves the real sun to the directional light.
- **Rays and normals are different queries.** For baked lighting, rays that leave the scene read the map in their own direction. Where no probe reaches, the ambient fallback is the mean radiance of the upper and lower hemispheres, a smooth average, because a surface normal is not a ray.

A test sky of coloured quadrants gave the right colour looking up, down, west, backwards and from behind a wall.

## Cascaded shadow maps for the sun

In a room, one shadow map can cover the whole volume the sun lights. In a forest, a 20 m oak must shadow a path 60 m away, and the player also needs a crisp shadow at their feet. One map cannot do both.

A shadow map has a fixed number of texels, so its sharpness depends on the area it covers: texel size is the area divided by the resolution. A 2048 map spread over 120 m has texels of about 6 cm. Spread over 9 m, they are about 4 mm. A perspective camera shows near things large and far things small, so near surfaces need much finer texels than far ones.

Cascaded shadow maps cut the camera's view into depth slices and give each slice its own orthographic map. Near slices are small with fine texels. Far slices are large and coarse, where distance hides it. The renderer picks the slice for each pixel from its position.

![A top-down view of the camera's view split into four distance slices](/images/2026-10-21-going-outside/cascades.svg "Four cascades: each slice has its own shadow map, so shadow detail is fine near the camera and coarse far away.")

Three decisions set the quality.

**Where to put the splits.** Even slices waste resolution on the far field and starve the foreground. Logarithmic slices give every slice the same ratio of far to near depth, matching how perspective shrinks things, but they make the first slice absurdly thin. The usual compromise mixes the two: `split(i) = lambda * n * (f / n)^(i/N) + (1 - lambda) * (n + (f - n) * i/N)`. I use lambda 0.75, four slices and a 60 m range, which puts the boundaries near 4, 9, 19 and 60 m.

**How to stop edges shimmering.** Each cascade is an orthographic box in light space. A tight box around the slice's frustum changes size as the camera turns, so the texel size changes and every shadow edge swims. I fit a bounding sphere instead, whose radius does not depend on rotation. It wastes a little area. The second source of shimmer is translation: if the map moves by a fraction of a texel, every texel samples slightly different geometry. Each cascade's origin is snapped to whole texels.

**How to hide the seams.** At the border between cascades the texel size and the bias differ, so the shadow jumps. Over the outer tenth of each tile the shader blends toward the next cascade.

A bounded sun, as in the kitchen, keeps its own box map in front of the cascades and its millimetre texels. The shadow atlas has sixteen 1024-pixel blocks, and the cascades take ten. With the kitchen's box face and the flashlight, one is left, so a cascade that finds no tile is dropped together with those after it, and the frame statistics report how many were drawn. A combined kitchen-and-woods scene will have to use smaller cascades or fewer of them.

On the RTX 4070 at 1080p, four cascades cost 0.12 to 0.15 ms in the opaque pass for the slice pick and soft filter. The fog costs another 0.45 ms, because the sun's light shafts march through 80 m of air and query the cascades at every step. The shadow pass itself costs nothing here, since its maps are cached while nothing moves.

![The same box trees without shadows](/images/2026-10-21-going-outside/o2-box-woods-no-cascades.jpg "With no cascades, an unbounded sun cast no shadows at all.")

## Shadows with the shape of a leaf

A leaf in real-time graphics is a flat card of two triangles with a picture of leaves on it, and the transparent parts are cut away. The camera sees the cut-out. A shadow pass that ignores it draws the whole card, so every leaf casts a square and a canopy reads as a roof.

The fix is alpha testing: sample the texture's alpha at each pixel and discard the pixel if it is below a cutoff. The shadow pass now draws masked submeshes with a pixel shader that clips at the material's cutoff, and the light bakers do the same, continuing a ray through clear texels. I tested it with a quad that is opaque on one half and clear on the other.

![A masked card and its shadow](/images/2026-10-21-going-outside/o2-test-leaf-card-masked.jpg "A test card, opaque on the left half only: the shadow on the right is half the width of a solid card's.")

The floor under the opaque half measured 72. Under the clear half it measured 210, against 180 for open floor. Under a fully opaque card the same spot measured 69.

Ambient occlusion, reflections and anti-aliasing also read the depth prepass, which still drew each card as a solid square, so the prepass now clips leaves the same way.

A third problem appeared with distance. A mip is a half-size copy of a texture used when it covers few pixels. Averaging a leaf's alpha with the clear texels around it means a leaf that is half opaque at full size is a quarter opaque at the fourth mip, and the cutoff then removes it, so distant trees go bald. The mip generator now scales each mip's alpha by the smallest factor, between 1 and 8, at which the share of texels above the cutoff equals the full-size image's.

Alpha-tested edges are jagged. With single-sample targets and temporal anti-aliasing, masked foliage dithers its cutoff with noise that changes every frame, so an edge pixel is inside on some frames and outside on others, and the temporal resolve averages it into a soft edge. The prepass dithers identically, so the depth test still holds.

## Light through the leaves, and wind

Standing under a tree and looking toward the sun, the leaves are not dark. They glow green, because a leaf is thin enough for some light to scatter out through its front, tinted by the leaf. Full subsurface scattering is expensive, so foliage uses a thin-surface approximation. A diffuse term, `max(N·L, 0)`, is zero for a surface lit from behind. A back-lit term, `max(-N·L, 0)`, scaled by leaf colour and a transmission factor, adds the scattered light, weighted so that it is brightest when the viewer looks toward the light. A card lit from behind by the sun came out well over twice as bright as the same card with a plain material.

![A card lit from behind as a foliage material](/images/2026-10-21-going-outside/o3-test-leaf-card-backlit-foliage.jpg "A leaf card with the foliage material: the sun comes through it.")

![The same card as a plain material](/images/2026-10-21-going-outside/o3-test-leaf-card-backlit-plain.jpg "The same card with a plain material is nearly black.")

A pile of flat cards also reads as a heap of planes, so each card's shading normal bends toward the direction pointing out from the centre of its object, a little above the middle. A cluster of cards then shades like a rounded crown.

Wind is a vertex shader job: each vertex is displaced from its position, the time and per-vertex weights painted into the mesh, with no CPU work per frame. A tree moves at several scales, and the shader has three terms:

- **Sway** bends the whole mesh. It grows with the square of height up the object's bounds, so the base stays rigid, and is 8 cm at strength 1.
- **Branch flutter** moves vertices sideways by a painted phase, 3 cm at strength 1.
- **Leaf flutter** moves vertices along their normal, 1.5 cm at strength 1.

Each object gets its own phase from where it stands, and gusts multiply the strength by a slow sum of two sine waves. Temporal anti-aliasing needs motion vectors, so the shader also computes each vertex's position a frame ago, using the previous time. Without that, leaves smear and ghost. Materials without sway or flutter skip all of it, so interiors pay nothing.

![A test bush with its shadow cut out leaf by leaf](/images/2026-10-21-going-outside/o3-cluster-and-its-shadow.jpg "A test bush in the sun: the shadow follows the individual leaves.")

## Results

The renderer now has a sky, a sun that shadows near and far, leaf-shaped shadows, light through leaves and wind. The hallway, house and kitchen benchmarks stayed image-identical after each step, with timings inside the noise.

Two limits remain. Every test scene still looks like a box wood or a single bush, so none of this has yet met a real forest. And the shadows of swaying trees stand still, because the shadow cache redraws only when something moves.
