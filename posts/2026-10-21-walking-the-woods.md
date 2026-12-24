---
title: Walkable woods: triangle-mesh colliders, an iron gate and a house
date: 2026-10-21
order: 3
summary: Triangle-mesh colliders let the player walk on uneven ground. I then built a gate and house at the path's end and tuned them against references.
topics: outdoors, gameplay
cover: /images/2026-10-21-walking-the-woods/gate-and-house.jpg
---

The woods looked better, but I could only judge them from fixed cameras. The physics code knew boxes, capsules, spheres and convex hulls, and none of those can describe a bumpy forest floor, so the player fell straight through the ground. The work had three parts: make the woods walkable, give the path a destination, and keep tuning the look against the references.

> **In short**
>
> - **Goal:** walk the woods at eye height, and end the path at a gate and a house that match the references.
> - **Approach:** collide against the ground's real triangles through a tree of boxes, and build the gate and house as authored models.
> - **What worked:** the triangle collider, a seam rule for thrown objects, and a fix for pale rims on leaves.
> - **What did not:** a brighter sky, big trees near the gate and more light through the leaves each changed nothing useful. The far pose stays half as bright as its reference.
> - **Result:** the player stays within 6 cm of the ground on a 25 m slope and never nearer than 0.35 m to a trunk. The gate pose measures 57.8 against the reference's 58.2.

![The gate and the house from just outside the fence](/images/2026-10-21-walking-the-woods/gate-and-house.jpg "The gate and house from just outside the fence.")

## Colliding with real triangles

Collision between two shapes is cheap when both are convex. A convex shape has a simple support function, the farthest point in a given direction, and algorithms such as GJK and the separating-axis test work from that alone. Boxes, spheres, capsules and convex hulls are convex. A hill with a hollow in it is not, because no convex shape wraps it without filling the hollow.

A triangle-mesh collider uses the model's actual triangles, so a bumpy hill collides like a bumpy hill. The cost is that a mesh may hold tens of thousands of triangles, and testing all of them per query is far too slow. The usual remedy is a bounding volume hierarchy: a tree of boxes over the triangles, where a query descends only into boxes it overlaps. I sort the mesh once, splitting the triangles in half along the axis of their longest spread until a box holds at most four. The woods ground has 38 thousand triangles, and the player's capsule touches a few dozen of them per frame.

Standing, walking, interaction rays, script raycasts, sweeps and box queries all work on top of it. A mesh has no volume, so it cannot be a dynamic body and serves only static things. A rigid body that asks for one gets its convex hull instead, with a validation warning. Copies of a tree at different uniform scales share one mesh, so 520 meshed colliders do not hold 520 copies of the triangles.

### The seam problem

Thrown props must land on the ground too. A rigid body meets each triangle as a thin wedge, a quarter of a metre deep under the face, so the existing convex code works on it unchanged.

![Cross-section of two neighbouring triangles, each with its wedge](/images/2026-10-21-walking-the-woods/wedges.svg "Each triangle becomes a wedge a quarter of a metre deep, and contacts with a wedge's shared side face are ignored.")

That produces a problem known from physics engines as ghost collisions. A rolling ball hopped about 5 cm whenever it crossed from one triangle to the next, because it touched the edge of the neighbouring wedge and not its face. A sliding box tripped on the side of the next wedge. Three rules fix it:

- Contacts with a wedge's side faces are dropped.
- A contact that leans toward the face takes the face's normal.
- A ball keeps one contact, at its deepest point, and only when that point lies over the triangle.

A ball rolled across a mesh cut into small triangles now follows the same path as on one flat box floor, within 4 mm. A box slid across it follows the flat path within 0.1 mm.

### In the woods

The ground, every tree and every sapling trunk get triangle-mesh colliders, and stumps get convex hulls. Bushes, undergrowth, stones and the thick border band stay walk-through, as a player would push through them. Four invisible walls keep the player inside the slice, which makes 526 solid colliders in all.

A test plays the real scene without a window. The player stands at the reference pose with the eye 1.62 m above the ground, walks 8 s down the path while keeping that height within 15 cm, and stays grounded. Walking straight at a tree turns the player aside, never nearer than 0.35 m to the bark, where the capsule radius is 0.3 m. Other tests cover a 25 m bumpy slope, a 70 degree bank that blocks, and a box that settles and sleeps on a mesh.

![Eye-level view on the path after a short walk](/images/2026-10-21-walking-the-woods/after-the-walk.jpg "The game after walking six metres down the path, with the eye at standing height over the damp ground.")

Two limits remain. The viewport's collider overlay does not draw triangle meshes, and thin saplings are walls to the player but not to the eye, because their leafy crowns are walk-through and only the stems block.

## A gate and a house

The path ended in a wall of bushes. A third reference frame shows a close view of a wrought-iron double gate with an old two-storey house behind it: grey clapboard, a steep front gable with a round vent, brick chimneys and a pillared porch, standing in shade against a hazy low sun, with a weathered boardwalk curving up to the gate. I built all of it as real models.

- **Gate and fence.** One gate leaf with stiles, rails, spear pickets, a crest of S-scrolls and an oval of mirrored C-scrolls around a ring, plus a pillar with a ball finial, a fence panel with 19 spears, a post and boardwalk sections. My first scrolls had curls that were too large and a bar straight across the middle, so I redrew them as small curls joined by a smooth curve.
- **House.** An 8-thousand-triangle model: brick foundation, a side-gabled block, a front wing whose 56 degree gable holds a spoked round vent, windows, a double door, three chimneys, and a two-storey porch with columns, railings and lattice.
- **Materials.** Five CC0 scans, each checked by name and size before download: painted planks, roof slates, brick, rusty metal darkened for the iron, and brown planks for the boardwalk.
- **Yard.** A second terrain mesh that matches the path's ground vertex for vertex at the fence line.

![The gate, a pillar, a fence panel and a post as plain models in Blender](/images/2026-10-21-walking-the-woods/gate-and-fence-pieces.jpg "The gate and fence parts in Blender, before materials.")

![The house model in Blender before its materials](/images/2026-10-21-walking-the-woods/house-exterior-model.jpg "The house is a shell with a real porch, round vent, columns, lattice and chimneys.")

The scene places the fence across the slice with the gate leaves shut, an invisible wall over the gate and each run of fence, and the house 13 m past the gate, scaled 1.2 times because the reference's house is grander than my 3.3 m storeys. The woods before the gate keep their layout, and only placements inside the new corridor are skipped. A test walks from 4 m short of the gate and checks that the player is held at the gate and at the fence 6 m to either side.

### Tuning against the numbers

The first render was washed out: the house was lit full on, at a mean brightness of 76 against the reference's 58. After each change I rebuilt the scene and measured three poses on a 0 to 255 scale.

| Step | Gate pose (reference 58.2) | Far pose (reference 66.1) |
|---|---|---|
| First pass | 76.3, washed out | 17.3, a dark tunnel |
| Camera back to 10 m, siding darkened | 36.5 | 26.2 |
| Crowns moved off the gate's sky | 56.0 | 37.3 |
| West flank lowered, undergrowth at the gate | 67.1 | 38.1 |
| A grove on the yard's sunny side | 41.8 | 25.6 |
| House scaled 1.2 times, last near trees moved | 61.5 | 36.1 |

Two causes mattered most. The woods' sun, tuned for the path, shines from behind the player's right, so the house's front faced it, while in the reference the house is backlit and in shade. Turning the sun would have broken the path's match, so a grove of tall trees on the yard's east side now shades the front. Separately, the far trees' crowns roofed the gate and house, and moving them aside opened the sky the references show.

![First pass and tuned pass of the gate view](/images/2026-10-21-walking-the-woods/gate-close-first-pass-and-tuned.jpg "Left: the first pass, a washed-out house under bright haze. Right: after tuning, with the boardwalk, a house in shade and the gate in frame.")

## Pale rims on every leaf

Every leaf card had a thin pale-yellow rim. The edge texels measured about 232, 227, 183 where the leaf colour is 126, 117, 64.

A texture with transparent regions stores some colour in its transparent texels, and bilinear filtering blends that colour into a leaf's edge, so the card must carry sensible colour up to and beyond the edge. My card had been un-premultiplied after rendering, which divides colour by alpha. For a nearly clear texel the alpha is tiny, so the division magnifies whatever error the colour held. The tree script now grows the solid texels' colour outward over the soft edges and the clear texels. The glowing outlines are gone, and the canopy also got darker, since the rims had been lifting it.

![A bush before and after the fringe fix](/images/2026-10-21-walking-the-woods/leaf-fringe-fix.jpg "Left: leaves with pale rims. Right: the rims are gone.")

Bloom had a similar effect on the house, which showed cream where the references show dark grey. At the balcony it measured 133 against about 64. With the sun off it still read 100, and with bloom off it fell to 85. Bloom spreads bright pixels over their neighbours, and the wide bloom from the open sky was veiling the house. Bloom is now 0.1 from a threshold of 2.0, where it was 0.3 from 1.2. I also darkened the siding to a cool grey and gave each window a yellowed blind.

I tried and dropped a brighter sky cap of 4, big trees on the sun's side before the gate, and more light through the leaves with transmission at 0.85. The first brightened everything with no more contrast, the second dropped the gate frame to 32 because auto-exposure sits on its floor, and the third changed nothing measurable.

## Results

| Pose (mean, 0 to 255) | Reference | Before | After |
|---|---|---|---|
| The path | 36.7 | 38.0 | 36.8 |
| At the gate | 58.2 | 61.5 | 57.8 |
| Farther back | 66.1 | 36.1 | 33.6 |

At the gate the dark share (66% under 64 against 77%) and the bright share (12.5% over 150 against 12.2%) also match. GPU time was the same or slightly lower at every pose, 4.5 to 5.6 ms on an RTX 4070 at 1440p.

Open problems:

- The far pose is half as bright as the reference. The reference's woods there are sunlit and backlit with glowing leaves, and mine keep the dim light tuned for the path.
- My sun patches are still small round coins where the reference has broad, irregular ones, and the path is flat where the reference's is lumpy with puddles and loose leaves.
- The gate does not open, the house is a shell, and its trim reads a little like concrete up close.
