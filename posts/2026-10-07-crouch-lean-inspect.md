---
title: First-person crouch, lean and inspect, and clearing lamp haze
date: 2026-10-07
order: 1
summary: A camera rig that crouches, leans without entering walls and inspects objects with depth of field, plus fixes for the haze around far lamps.
topics: gameplay
cover: /images/2026-10-07-crouch-lean-inspect/close-after.jpg
---

The hallway and the house were walkable, lit, and full of objects I could throw. The player was still a camera on a pole: it could walk and turn, and nothing else. A horror game depends on small, vulnerable movements: ducking under a low beam, looking round a door frame without stepping into the room, turning a strange object over in my hands. I built those, and in testing them I saw that the far lamps looked foggy and that the lamps themselves were not brighter than the walls they lit. Both needed fixing.

> **In short**
>
> - **Goal:** crouch, lean and inspect for the first-person camera, and lamps that read as the brightest thing in view.
> - **Approach:** keep the camera separate from the collision capsule and offset it with eased terms and sphere sweeps; blur the background by depth when inspecting; raise bloom's threshold, limit fog near lamps and raise the bulbs' emission.
> - **What worked:** a sphere sweep that stops the head short of walls, and an overlap test before standing up.
> - **What did not:** treating any time in the air as a fall broke the stairs, and spreading a lamp's glow from the lit wall produced haze.
> - **Result:** the camera stays out of geometry in every pose, and the far corridor loses its halos while the bulbs still glow.

![Leaning round a doorway: upright, left, then right toward the wall](/images/2026-10-07-crouch-lean-inspect/lean.jpg "Three frames at one doorway: the head moves sideways and the view rolls while the feet stay put, and toward the wall the sweep stops the head short of it.")

## How the camera rig works

A first-person camera is not the player. The player is a collision body, here a capsule 0.3 m in radius and 1.9 m tall, driven by the physics world. The camera is a separate point that follows it. Keeping them apart lets the camera do things the body cannot, such as leaning or dipping. The body decides where the player can be, and the camera is placed relative to it with its own smoothing and its own collision check:

```text
eye = feet + (view height above the feet) + head bob + landing dip + lean offset
```

Each term eases over time with an exponential approach, `value += (target - value) * (1 - exp(-rate * dt))`. The `exp` form gives the same motion at 30 and 240 frames per second, which a plain `rate * dt` does not at large time steps.

### Crouching

Crouching changes two things at different speeds. The collision capsule changes at once: on the frame crouch starts it shrinks from 1.9 m to 1.15 m with the feet fixed, which always succeeds because it only removes volume. The eye eases down by the same 0.75 m, from 1.62 m to 0.87 m, at a rate of 9 per second, a time constant of about 0.11 s, so the view is mostly down after a third of a second. Instant following would make the view jump.

Standing up is the harder direction, because growing the capsule under a low ceiling would push it into the geometry. Before it grows, an overlap query with a capsule that covers only the added height, its radius reduced by 2 cm so that touching a wall does not count, checks that the space is free. If it is blocked the player stays crouched and tries again each frame. Crouched movement is capped at 0.8 m/s, against 1.65 m/s walking.

### Leaning

Leaning moves only the head. At full lean the eye moves 32 cm sideways and 5 cm down and the view rolls by 8 degrees, eased at a rate of 7 per second. The difficulty is walls: a head that moves 32 cm sideways beside a wall ends up inside it, and then the camera sees the inside of the wall or the near clip plane cuts the surface. The remedy is a sweep:

1. Take the upright eye position.
2. Sweep a sphere of radius 0.13 m, a rough head, along the lean vector. The physics world returns the fraction of the path completed before a hit.
3. Scale the offset by that fraction, so the head stops a head's width short of the wall.
4. Scale the roll by the same fraction, since a tilt with no sideways movement looks wrong.

If the sweep starts already touching something, the lean is zero. The roll applies only to the rendered view and not to the aim ray, so interaction stays accurate. Leaning also broke the light clusters and the fog grid, which had assumed the camera's up axis was world up. Both now use the view's own axes, which also holds at plus or minus 90 degrees of pitch.

### Landing and stairs

A drop dips the view by a few centimetres and lets it spring back with a critically damped spring, 2.5 cm per m/s of fall speed above 2 m/s, capped at 12 cm. The view already used a similar spring so that climbing stairs reads as one glide, and that lag held the view above the body after a fall. It now follows the body in a fall. A fall is detected by more than 0.25 s of air time. My first version counted any time in the air, and stepping off each riser produced 13.5 cm of bounce going down. With the air-time rule, the house stairs show 0.3 cm of ripple going up and 0.7 cm going down.

## Inspecting an object

Pressing E on something light, up to 5 kg, brings it up close to the face, as near as its size allows. The mouse rotates the object while the camera stays fixed, E returns it to the hands, and the right button sets it down. Two rendering problems had to be solved: the background and the light.

### Depth of field

A real lens focuses on one distance. A point at another distance projects onto the sensor as a disc, the circle of confusion, which grows with distance from the focus plane, and the image is the sum of those discs. A real-time renderer approximates this in a post-process: convert each pixel's depth to a distance, compute its circle of confusion, and gather colour from taps spread over a disc of that radius.

Gathering has a known failure. A sharp object in front of a blurred background must not bleed into it, or it leaves a halo. The usual correction weights each tap by its own circle of confusion, so sharp pixels contribute little to a blurred neighbour.

The focus distance is the distance to the held object. My circle of confusion is `saturate((depth - focus) / max(focus * 0.75, 0.15))`: zero at or in front of the focus and 1 at 1.75 times the focus distance. Each blurred pixel takes 24 taps on a golden-angle spiral, which spreads them evenly over the disc, with weight `saturate(2 * tapCoC / coc)`. The held object has a circle of confusion of zero, so it adds nothing to the background's blur and no halo forms. The pass returns at once when nothing is inspected, so benchmark images are identical to the previous build.

### Lighting the held object

The flashlight is held at hip height, and its beam passed beside an object held at the eyes, leaving it almost black. Turning the beam onto the object overcorrected: light falls with the square of distance, and the object was 0.4 m from the light instead of the usual 1.5 to 3 m, a ratio of about 14, so it washed out. While inspecting, I dim the beam as if the light were 1.5 m away.

![Inspecting a mug: carried, brought close with the corridor blurred, then turned](/images/2026-10-07-crouch-lean-inspect/inspect.jpg "Frames 50, 90 and 135 of an inspect run: the mug is carried, brought close with the corridor out of focus, and rotated with the mouse.")

## Haze around far lamps

A door seen from the far end of the hallway, next to a lamp, looked foggy. The bloom-only and fog-only debug views showed two causes.

**Bloom from the wall.** Bloom models light scattering inside a lens: the renderer finds pixels above a brightness threshold, blurs them at several sizes and adds the result back. If the threshold is too low, ordinary lit surfaces glow, and a glow on a surface reads as fog in the air. My threshold was 0.36, about twice mid grey. The plaster beside each sconce is lit from 23 cm away and is very bright, so the bloom came mostly from the wall, and its halo spread over the distant door. I raised the threshold to 1.2, widened the soft knee to 0.6, reduced the blur radius to 1.2 and set the strength to 0.45. Bulbs and hot highlights still bloom, and lit walls do not.

**An inverse-square spike in the fog.** The volumetric fog divides the view into a 3D grid of cells, samples the lights once per cell and accumulates the scattered light along each pixel's ray. A point light's intensity is proportional to 1 / d^2, which grows without limit as d approaches zero. At the far end of the hallway a cell is about 1.4 m deep, and a sample 5 cm from a lamp is 400 times brighter than one 1 m away, so the accumulated history spread a blob as large as the door. The fog now treats a lamp as at least half a cell's depth away. Near the camera, where cells are thin, the lamp's own radius still decides.

![The far corridor before the change](/images/2026-10-07-crouch-lean-inspect/haze-before.jpg "Before: halos around the far lamps and a milky patch over the door between them.")

![The far corridor after the change](/images/2026-10-07-crouch-lean-inspect/haze-after.jpg "After: the halos are smaller and the door is readable, while the bulbs still glow.")

Two smaller changes: a shadowed lamp no longer lights fog behind a wall, because the shadow strength setting had been lifting the air as well as the surfaces, so 8 percent of the light reached behind walls; and the fog's forward scattering went from 0.45 to 0.3.

## Lamps that outshine what they light

With the haze gone, the wall beside each sconce was visibly brighter than the bulb. A real bulb is far brighter than the plaster it lights. Each sconce is a point light of about 10 at the globe's centre, 0.23 m from the wall. The plaster nearby received about 20, and the globe's emissive value was 3.2. Spreading that much light over a globe 6 cm across would call for roughly 850.

In a high dynamic range renderer pixel values are not limited to 1, and exposure and tone mapping later map the range to the display. That headroom lets a source be far brighter than a surface that is only lit, and if both have the same brightness the picture cannot tell them apart. I set the emissive values in the sconce authoring script: 40 for the opal globe (was 3.2), 60 for the tulip sconce's bulb (was 6) and 4 for its frosted glass (was 0.55). Bloom now starts at the bulb and is centred on it.

The reflection probes had captured the old dim globes, and the bake's freshness check hashes the scene's emissive multiplier and not the glTF's own value, so nothing reported them stale. I rebaked both scenes, which took 7.0 s for the hallway and 9.7 s for the house.

![A sconce after the change](/images/2026-10-07-crouch-lean-inspect/close-after.jpg "After: the globe is the brightest object in view and the wall reads as lit by it.")

## Results and open issues

The player can crouch, lean, land and inspect objects with the camera kept out of walls. Benchmarks in both scenes are within noise of the previous build, so the lamp glow costs nothing measurable. Two items remain: the glow is part of the asset, so a lamp whose light I dim in a scene keeps a bright globe (it already follows flicker), and bloom strength may need raising now that it comes from the bulbs and not the walls.
