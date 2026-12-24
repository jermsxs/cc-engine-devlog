---
title: Light switches that cut baked light, and leaks through walls
date: 2026-10-16
order: 1
summary: Lamps on switchable circuits that remove their baked bounce light as well as their direct light, and two causes of light leaking through 7 cm walls.
topics: lighting, gameplay
cover: /images/2026-10-16-light-switches-and-leaks/corridor.jpg
---

The house had two storeys, a flashlight in the player's hand and a working editor, but it still behaved like a painting: the wall lamps were on and could not be turned off. Adding switches looks like a small gameplay task. It is not, because most of the light in the house is baked, and baked light cannot simply be switched off. Making rooms truly dark also exposed light that had been leaking through thin walls for weeks.

> **In short**
>
> - **Goal:** a switch in every room with a lamp, and a room that goes truly dark when its lamp is off.
> - **Approach:** each switchable group of lamps (a circuit) gets its own layer of baked light, stored sparsely and added at runtime only where that layer is not at full power.
> - **What worked:** light adds linearly, so zeroing a layer removes exactly that circuit's direct and bounced light. Per-lamp clip fades fitted to wall thickness, and fog sampled one slice nearer, closed the leaks.
> - **What did not:** I could not attribute the remaining gloss to a separate cause; the leaks themselves looked like sheen.
> - **Result:** eight circuits, eight switches, no measurable GPU cost with the lamps on, and the lit trim lines gone.

![The ground corridor lit and switched off](/images/2026-10-16-light-switches-and-leaks/corridor.jpg "The ground corridor, lit (left) and after switching off its twelve-lamp circuit (right). Only the far window remains lit.")

## Why a switched-off lamp was not dark

The house is lit with baked light. A bake is an offline calculation that traces rays from every lamp, bounces them around the rooms and stores the result. A lightmap is a texture on the surfaces that holds the light arriving at each texel. Irradiance probes are a grid of samples in the air that hold the light arriving from around each point, and moving objects and the fog read them. At runtime the engine only reads these, which is cheap and gives soft, believable bounce light.

The bounce is frozen at bake time. A script could switch a lamp off and its direct light disappeared, but the soft glow it had already poured into the lightmap stayed. A room kept the light of a lamp that was off.

> **Background: light adds up.** For a static scene, light transport is linear in the light sources. The lightmap from lamps A and B together equals the lightmap from A alone plus the one from B alone. So baked light can be split. If each switchable group of lamps gets its own bake layer, the runtime shows `base + power_A * layerA + power_B * layerB`. Setting a power to zero removes exactly that group's contribution, direct and bounced, and leaves the rest as it was.

## Circuits as bake layers

A light has a `circuit` name, and every light on one circuit shares one bake layer. The ground corridor's twelve lamps are one circuit and one layer. The layer limit rose from 3 to 15; the house uses 8, plus the base layer for lights that never switch, such as the moonlit window.

Layers are mostly zero, because a lamp's light stays in its room, so I store them as runs of zeros. Eight layers added 5.8 MB to the lightmap file (12.3 to 18.1 MB) and 3.5 MB to the probe file (6.8 to 10.3 MB). Stored in full they would have added about 65 MB. The bake takes 47 seconds.

The runtime cost is limited to rooms that are dark. Each frame the renderer lists the layers that are not at full power, each with a box around its lamps grown by 1.5 m so that bounce through a doorway is covered. A pixel reads a layer only if it is inside that layer's box. With every lamp on the list is empty and the cost is zero. VRAM rose from 401 to 469 MB for the layers, and with every circuit off a frame costs 0.07 to 0.21 ms more on the GPU.

The game session keeps the set of circuits that are off. A light's drawn intensity is its own intensity times its circuit's power, and the intensity stored in the scene stays whatever scripts set. A flickering lamp that is switched off therefore stays off, and when power returns the flicker resumes. The lamp, its globe glow, its shadows and its bounce light go out together.

## The switch itself

I modelled the switch in Blender with a script so it can be rebuilt: a 7.5 by 12 cm aged-brass plate with two slotted dome screws and a bat toggle. In the editor it is a compound. The plate is an interactable with a thin collider so the interaction ray finds it, and the toggle is a separate moving part. A press flips the toggle, cuts the circuit and changes the prompt from "Turn off the light" to "Turn on the light". The click sound is queued but silent until audio exists.

![The brass light switch in Blender](/images/2026-10-16-light-switches-and-leaks/blender-switch.jpg "The switch as modelled in Blender: brass plate, two slotted screws and a bat toggle.")

Each switch sits 1.2 m above the floor on the latch side of its room's door. A press used to rebuild the whole render view and now patches the one interaction in place. Testing found two faults. The toggle moved 0.6 degrees instead of 34, because my script passed radians to a rotation that is in degrees. And in three papered rooms only the screws and toggle showed, because wallpaper stands 4 mm out from the wall and the plate is 3.5 mm thick, so the paper covered it. Those switches now sit on the paper.

## Light leaking through walls

With switches working I could see a problem that had been present for weeks. In a dark room, light seemed to arrive through the walls from the corridor, especially at corners, and the walls looked glossy. A room's own lamp drowned the leaks out; switched off, they showed. To measure them I rendered each room twice at a fixed exposure, once with only its own circuit off and once with every circuit off. The difference is light from other circuits, which should arrive only through doorways.

> **Background: why baked and volumetric light leaks.** Every way of storing or limiting light has a width. A light's clipping box fades over some distance, a lightmap texel covers a patch of surface, a probe stands for a region of air, and a fog cell covers a slab of the view frustum. A wall has a thickness. If that thickness is smaller than the width of the representation, a sample, or the interpolation between two samples, straddles the wall and picks up light from the other side. The usual defences are to clip lights to their rooms, to make soft edges smaller than the geometry that stops light, and to keep samples on the right side of surfaces. The house has 7 cm inner walls, so all these widths matter.

**Cause one: a fade wider than the wall.** Each lamp is clipped to a box around its room, and past the box edge its light falls linearly to zero over a fade distance, avoiding a hard line. The fade was 15 cm for every lamp. A corridor lamp's box ended at the corridor face of the parlor wall, and the parlor face is 7 cm further, so the parlor wall received `1 - 7/15`, about 53% of the corridor lamp's light. The chair rail and baseboard, standing further out, received about 40%. That is the thin lit line along the trim and the soft glow where a lamp hangs on the other side. The bake used the same fade, so the leak was baked in.

![A cross-section of a 7 cm wall with two fade lengths](/images/2026-10-16-light-switches-and-leaks/leak-geometry.svg "Light factor across the wall for a 15 cm fade and a 4 cm fade. The lamp's box ends at the corridor face.")

A light now has its own `boundsFade`. The room-fitting tools measure the wall behind each face of the box and set the fade to 80% of the thinnest, about 4 cm in the house. At open faces such as doorways nothing changes visibly, because the light has already fallen to almost nothing there. The default stays 15 cm, so the hallway is unchanged until it is refitted.

**Cause two: the fog's grid.** A faint glow remained, and a fog-only debug view showed it was the volumetric fog. The fog is stored in view-aligned cells, 160 by 90 by 64 at high quality, with slices spaced exponentially in depth. At 1 m from the camera a cell is about 10 cm deep, deeper than the wall. A pixel on the wall read the fog integrated up to its own depth, and the interpolation reached into the cell the wall stands in, which has samples behind the wall that had gathered the corridor lamp.

![The fog-only view of the parlor wall](/images/2026-10-16-light-switches-and-leaks/fog-glow-before.jpg "The fog-only view with other circuits boosted 16 times, before the fix. A glow from the corridor lamp sits on the wall of the room behind it.")

A surface now reads the fog one slice nearer, which takes only cells that end in front of it. The fog in front of every surface becomes one slice thinner, which I cannot see. In the benchmark images the only visible change is slightly less haze beside the stair rail.

In the parlor, light from other circuits at the east wall fell from 0.70 to 0.49 on average (out of 255), and at the south-east corner from 0.76 to 0.59. What remains is the corridor seen through the open doorway, which is correct.

![The parlor east wall before and after the leak fixes](/images/2026-10-16-light-switches-and-leaks/parlor-east-leak.jpg "Top row before, bottom row after. Left: the parlor with only its own lamp off. Right: light from other circuits boosted 8 times. The lit trim line is gone; the doorway is the corridor itself.")

## The gloss I could not attribute

I checked every source of shine in a dark room. Reflection probes go out with the room, falling 98 to 100% like the diffuse bounce. Screen-space reflections add almost nothing. Switching off the flashlight's bounce barely changes the image. The walls work out at about 0.94 roughness, and the flashlight's specular on them is about 3% of its diffuse. Moonlight grazing the dark corridor's side walls leaves no streaks. I found no separate cause, so I judge that the leaks themselves read as gloss: a thin lit line along trim and a soft glow on a dark wall both look like sheen.

## Results

The house has eight switches on eight circuits. A real press at each one, through the real C# scripts, flips the toggle, puts the lamp out and brings it back. With the lamps on, GPU time is within -1.2% to +4.1% per benchmark pose with identical images, and the leak fixes add nothing measurable, within -3.4% to +0.8%.

Limits remain. The hallway scene keeps the 15 cm fade until it is refitted and rebaked. The switch click is silent. Auto-exposure brightens a dark room over a second or two, as the eye does, so whether rooms stay dark enough has to be judged in play. And more leakage around the doors was still to be found.
