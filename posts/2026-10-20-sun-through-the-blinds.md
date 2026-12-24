---
title: Sunlight through blinds: a directional light and light shafts
date: 2026-10-20
order: 2
summary: A kitchen lit only by the sun through blinds: a directional light with its own shadow map, ray-marched light shafts and a rebuild at real-world scale.
topics: lighting, scenes
cover: /images/2026-10-20-sun-through-the-blinds/s8-game-table.jpg
---

Every light in the engine so far was a bulb, a spot or a glowing panel inside a room. The next scene needed something different: a decayed farmhouse kitchen lit only by the sun coming through the slats of a venetian blind. My visual reference is a dim, grimy kitchen where long hard bars of daylight lie across the floor and walls, and the beams show in the dusty air as pale striped shafts. In my version a suspended ceiling is coming down, a 1950s fridge stands in a corner, and everything outside the sunlight sits in deep warm shadow.

The scene is separate from the hallway and the house, which are untouched. I built it through the editor's tools, and I authored the props as meshes myself.

> **In short**
>
> - **Goal:** a room lit by hard bars of sunlight, with the beams visible in the air.
> - **Approach:** a directional light with an orthographic shadow map fitted to the room, and a separate ray-marching pass for the shafts.
> - **What worked:** both passes. A shadow-map fix stopped the sun leaking through a wall, and rebuilding at real scale made the room read correctly in first person.
> - **What did not:** a 28 degree slat angle gave slits instead of bars, and the fog grid could not draw the stripes at all.
> - **Result:** the kitchen costs 2.84 to 3.55 ms of GPU time per frame at 2560 by 1440 on an RTX 4070.

![The kitchen from the player's eye, toward the range and window](/images/2026-10-20-sun-through-the-blinds/s8-game-table.jpg "In the game, from the player's eye: the dinette in the foreground, the range, cabinets and fridge beyond, and the window's shafts.")

## A sun is not a bright bulb

A lamp is a point in space. Its rays fan out, light falls with the square of the distance, and the shadow of a slat grows with distance from the lamp. The sun is so far away that its rays are effectively parallel. It has no position and no falloff, only a direction, and the shadow of a slat keeps its width.

A shadow map is a depth image rendered from the light's point of view. To shade a pixel, the renderer moves its position into the light's space and compares its depth with the stored depth. If the stored depth is nearer, something blocks the light. A lamp needs a perspective projection for this. Parallel rays need an orthographic one, so each texel covers a fixed width of the world.

The sun in my engine differs from a lamp in four ways:

- **Parallel light.** The slats cast parallel bars, not fanning ones.
- **Clipped to a box.** It lights only the volume I give it, the room and the window reveal.
- **Its own shadow map.** A 2048-pixel orthographic map fitted to that box gives about 3 mm per texel in a 6 m room, fine enough for a slat 5 cm deep.
- **Edges that soften with distance.** The sun is a disc about 0.53 degrees across, so a shadow edge has a penumbra of about `distance * tan(0.53 degrees)`, roughly 0.9 cm per metre between occluder and surface. Bars are crisp near the slats and soft across the room. My shadow filter widens the edge by the same rule.

The light baker traces the sun too, with one shadow ray per sample, so the light that bounces around the room is striped and framed by the same blind.

![The first sun test: bars of light on the floor of an empty room](/images/2026-10-20-sun-through-the-blinds/s1-sun-through-slats.jpg "An early test of the sun in an empty room: parallel bars of light on the floor.")

## Light shafts

Air carries particles that scatter light. Where sunlight crosses air, a viewer sees the scattered part, and a shaft appears where lit air lies next to air in shadow. For one view ray, the amount gathered is the sum along the ray of transmittance, times extinction, times visibility, times a phase term. Visibility is 1 where the sun reaches a point and 0 where something blocks it, and the shadow map answers that. The slats make visibility alternate between 1 and 0, which gives the stripes.

My fog grid cannot show this. The slats repeat every 42 mm, and a pattern can only be captured by samples denser than two per period. A fog cell is a few centimetres wide near the camera and tens of centimetres deep, so the grid smears the bars into one glow. The sun is therefore taken out of the grid and handled by its own pass.

![A view ray marched through the sun's shadow map](/images/2026-10-20-sun-through-the-blinds/shaft-march.svg "Each pixel marches a view ray and asks the sun's shadow map at every step whether the air there is lit.")

Each pixel of a half-resolution image marches its view ray in 24 steps, clipped to the sun's box. At each step it asks the shadow map for the sun's visibility. With `sigma` as the fog's extinction and `dt` as the step length, the step adds `transmittance * (1 - exp(-sigma * dt)) * visibility`, then multiplies the transmittance by `exp(-sigma * dt)`. This is the Beer-Lambert law, which says light in a fog fades exponentially with distance. The total is multiplied by the sun's colour and strength and by a Henyey-Greenstein phase value, which brightens the shaft when I look towards the sun.

Two details keep the result stable. The start of each ray is jittered every frame, and so is the point inside the 2 by 2 pixel block it represents. The result is then blended with the previous frame's, reprojected, which averages the steps into a smooth image. A depth-weighted upsample adds it to the scene before anti-aliasing. Fog and shafts together cost 0.47 to 0.53 ms at 1440p.

## Matching the reference

I put my view next to the reference and measured both: the median luma, the luma at the 95th percentile (where the brightest 5% of the picture starts) and the saturation. The first version was far too dark and the bars were too thin.

The slats were tilted 28 degrees. At that angle the sun passed through only 5 mm of every 42 mm, so the bars were slits and the shafts were thin sheets. At 10 degrees, bars and gaps are about equal, as in the reference. That also removed a ripple in dim shafts, and 48 march steps then looked the same as 24.

Raising the fill first misled me. Most of the room's baked bounce comes from the soft sky light at the window and not from the sun's stripes. With the sky light kept, the bounce raised to the editor's maximum of 4, the sun lowered to 20 and shaft scattering at 1.5, the median luma went from 0.011 to 0.024 against 0.036 in the reference.

## Sun through a wall

A thin bright line glowed along the back of the sink counter even with the sky light off.

My lamps render the back faces of objects into their shadow maps. That moves the stored depth behind the lit surface, so a surface does not shadow itself, and it stops a lamp on a wall from being shadowed by its own wall. For the sun the same rule stored the window wall's inner face. The counter touches that face, so it sat within the shadow's tolerance and was lit straight through 12 cm of wall. The sun's map now keeps whichever face is nearest. Lamps and the flashlight are unchanged.

![The sun leaking through the wall onto the sink counter](/images/2026-10-20-sun-through-the-blinds/s6-counter-leak-before.jpg "Before the fix: a bright line along the back of the counter, which the sun reached through the window wall.")

A related fault showed as bright specks on the ceiling. The sun lit it from behind, because the ceiling's normal map tilted bumps towards the light. Shadow maps test geometry, not shading normals, so they cannot catch this. A surface that faces away from the sun by its geometric normal now receives none of it.

![The first shell with shafts and sparkles on the ceiling](/images/2026-10-20-sun-through-the-blinds/s5-first-shell.jpg "The first furnished room: the shafts work, and the ceiling is covered in bright specks.")

## Rebuilding at real scale

I walked the kitchen and it looked good, but the room felt small and I felt tall in it. The eye height of 1.62 m was right. The room was not: 4.25 by 6.7 m, with the ceiling grid at 2.5 m, a window 1.10 m tall and a two-seater table.

A viewer judges the size of a space from familiar objects and from their ratio to eye height. A room built at the wrong scale reads as a model. Scale also matters to lighting, because a 42 mm slat pitch, the sun's 0.53 degree disc and a shadow map's millimetre texels only give the right look at the right size.

I rebuilt it at 5.6 by 8.4 m, with the joists at 3.25 m and the grid at 2.9 m. Doors are 0.94 by 2.09 m, counters 0.9 m, the dinette 1.44 by 0.90 m, and the window 1.20 by 1.50 m with a 35-slat blind. Ceiling damage is worst towards the window, with debris beneath the holes: broken tiles, plaster with lath, and a cable hanging 3 m across the room.

The larger room needed rebalancing. The sun went from 20 to 12 so the bars stop clipping white, and the window's sky fill went from 1.2 to 1.8.

Bright dots then appeared in the grooves of the beadboard wall. Shadow-map bias is usually scaled by the slope of the surface relative to the light, because a tilted surface covers a range of depths within one texel. The grooves are edge-on to the sun, where that slope grows without limit. The bias reached 10 cm across a few 3 mm texels, enough for a groove's side to see past the 12 cm wall behind it. Capping the sun's slope bias at a tangent of 4 cleared the dots with no acne on the floor.

## Walking into the beam

A walkthrough exposed several problems. The sun at 12 still burned the hutch and floor white, so I halved it to 6 and rebaked; the 95th percentile fell from 0.282 to 0.230, against 0.261 in the reference.

Walking through a beam also distorted the view, for two reasons. Light scattered by the first few centimetres of air in front of the eye was added across the whole view, a veil that swam as the bars swept past. Air that near now scatters nothing and fades in to full strength by 2 m. And the temporal blend kept about ten frames of history, which left the bars lagging behind a moving camera. The blend now admits the new frame faster as the camera moves.

![Walking into the beam, before and after](/images/2026-10-20-sun-through-the-blinds/s9-beam-walk-before-after.jpg "Three frames walking into the beam. Left column: before, with a veil and smeared bars. Right column: after.")

The cabinets and cans also lacked colliders, so I could walk into them, and the props are now rigid bodies that can be pushed, carried and thrown.

## Results

On the benchmark at 2560 by 1440 on an RTX 4070 the kitchen costs 2.84 to 3.55 ms of GPU time per frame. The sun's shadow map is rendered once and cached because the scene is static, so it adds nothing per frame. An RTX 3060 is roughly half as fast, which suggests about 7 ms, an estimate and not a measurement, and still inside 60 frames per second. The hallway and house have no sun, so none of this code runs there.

Limits remain:

- The dinette legs and cart frame use a metallic material at roughness 0.45, the one glossy surface in the room, which I kept separate on purpose.
- Looking straight down a beam towards the window, the shafts wash out the view. A real beam does this against the light, but here it is strong.
- The bounce light sits at the editor's maximum of 4 and stands in for a whole afternoon sky coming through the blind. A sky term in the bake would be the correct fix.
