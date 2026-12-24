---
title: Lightning as a baked area light, and rain without a simulation
date: 2026-10-25
order: 3
summary: Lightning flashes inside the clouds and lights the woods through a baked bounce layer. Rain falls as lit streaks that roofs keep out.
topics: outdoors
cover: /images/2026-10-25-lightning-and-rain/flash-clearing.jpg
---

With the night, the clouds and the moon in place, the next two weather features were lightning and rain. Both have to read as light in a dark scene. A flash that lights only what a sun would light directly looks wrong under a tree canopy, and rain is invisible unless something lights it.

> **In short**
>
> - **Goal:** lightning that lifts the whole scene including the shade under the trees, and rain that shows in the torch beam and in flashes.
> - **Approach:** a flash is a short pulse of the sun plus a baked sky-bounce layer whose weight follows the pulse. Rain is thousands of streaks placed by a hash of time, lit like the fog, drawn after anti-aliasing and hidden under roofs by a height map.
> - **What worked:** the baked layer gave a general lift under the canopy, and rain costs typically +0.07 ms.
> - **What did not:** direct light alone did nothing under the trees, and the first rain was solid white wires.
> - **Result:** a flash raises mean brightness by 1.13 to 1.72 times depending on the view, and the picture is back to normal after about 40 frames.

![The clearing between flashes, in a flash and six frames later](/images/2026-10-25-lightning-and-rain/flash-clearing.jpg "Left: between flashes, the torch only. Middle: one frame into a flash. Right: six frames later.")

## What a flash does to a scene

A discharge inside the clouds lights the whole cloud deck, which acts as one very large, soft, cold-coloured light above the scene. Three things follow:

- The light is soft and comes from a wide area, so shadows are wide and a puddle reflects a broad patch of sky.
- It reaches places a sun would not. Light from the deck scatters off the trees and the ground and fills the shadows, so even under a canopy there is a general lift.
- It is short and flickers: a return stroke followed by restrikes, which read as two to four quick pulses.

The first two are the hard ones for a renderer.

## How I light it

**The source.** The night scene keeps the day scene's directional sun at intensity 0. A flash raises it to a peak and back. Keeping the sun means keeping its cascaded shadow maps, so a flash casts the trees' shadows across the path without a separate shadow system. The light comes from 40 degrees elevation, high enough to reach down through the canopy.

**The envelope.** A scheduler seeded per scene fires a flash every 8 to 25 seconds. Each has two to four pulses, each starting 50 to 130 ms after the previous one. A pulse rises in 12 ms and decays exponentially with a time constant of 25 to 50 ms, cut off at 4 time constants so it ends at exactly 0. The first pulse is usually the strongest, and a whole flash lasts between a fifth and three-fifths of a second.

**The bounce.** Direct sunlight did nothing under the trees. Indirect light in my engine comes from baked lighting, probes and lightmaps that store how light bounces around the static scene, and a sun at intensity 0 contributes nothing to a normal bake, so there was nothing to scale up during a flash.

The engine already bakes switchable lights into layers of their own, which are added to the base bake when the light is on. The sun is now such a light. Its layer is baked as if the sun were lit, and it also bakes a sky of the flash's colour, because a flash lights the whole deck, which reaches under trees and porches. At rest the layer costs nothing and is not added. During a flash it is added with a weight that follows the envelope, so the bounce rises and falls with the pulses.

**Exposure.** Auto-exposure reacts to a bright frame by lowering exposure, which would make the picture dim at the peak of a flash and brighten after. I hold the meter through the flash and 0.3 s after, so a flash reads as light and not as an exposure change.

**Clouds and shafts.** The flash is also a point of light inside the cloud layer, lighting the cloud around it, with a faint floor over the whole deck so a flash out of view still lifts the sky. I skip the fog's light-shaft march while a flash lasts, about 0.5 ms, and let the fog volume scatter the flash instead. Side by side, the shafts were only a few faint streaks.

![The clouds without and with a previewed flash](/images/2026-10-25-lightning-and-rain/cloud-flash-preview.jpg "Looking up through the canopy: no flash (top) and a previewed flash (bottom). The flash lights the cloud deck from inside.")

| View | Between flashes (mean luma) | Flash | Six frames later |
|---|---|---|---|
| path start | 25.2 | 32.2 (×1.28) | 30.1 |
| clearing | 16.4 | 28.2 (×1.72) | 23.7 |
| up at the canopy | 21.9 | 36.4 (×1.66) | 31.3 |
| gate close | 20.0 | 26.7 (×1.33) | 24.1 |
| gate far | 27.6 | 31.1 (×1.13) | 29.8 |

Open ground under the sky brightens most, and the deep path less.

### Problems on the way

- **Too bright.** At intensity 3 a flash looked like daylight on snow. It is now 0.5 plus the baked sky.
- **Speckled shafts.** The noisy first frame of a flash was frozen into the shafts' temporal history. I later removed the shafts for lightning altogether.
- **A flat pale sky.** The cloud glow's long tail washed the whole deck. I suspected bloom, but frames with bloom on and off were identical. The glow now falls off with the square of its distance term, with a small floor.
- **A 15 ms frame on the first flash.** It drew every shadow cascade and the far face at once. Now a dark sun's shadow faces are selected only until drawn once at load, and a flash redraws only what moved. The first flash costs 11.3 ms (it was 14.9) and later ones about 10.
- **A dark light in every cluster.** Giving the dark sun shadows added 1.3 ms at rest, because every pixel looked up the cascades for a light at 0. Lights at intensity 0 are now in no light cluster.

At rest the night woods are image-identical and 0 to 0.5 ms faster. With a flash every 20 frames as a worst case, the clearing goes from 8.19 to 9.15 ms. A real flash lasts at most 0.6 s.

## Rain

Rain has to show in the torch beam, flash with the lightning and be nearly invisible in the dark. It should fall around the player at any position, stay in place in the world as the player walks, and stop under roofs, all within a budget of 0.5 ms.

### Why rain looks the way it does

A raindrop is a small transparent sphere falling at about 9 m/s. It moves several centimetres while the shutter is open, so a camera records it as a streak: at 1/60 s the streak is about 15 cm long. And it is nearly transparent, so it is visible only where it catches light, which is why rain shows in a torch beam, against a bright background and in a flash.

Real-time options are particles simulated one per drop, a camera-attached texture of scrolling streaks, or instanced streaks whose positions are a pure function of time. The first needs state and a simulation, and the second does not move correctly in 3D when the camera moves. I took the third.

### Drops without a simulation

Up to 32,768 drops live in a 28 by 16 by 28 m box that follows the camera. A drop's position is a hash of its number and the time, wrapped around the box. Nothing is stored between frames, a drop leaving at the bottom reappears at the top, and rain stays put in the world when the player walks, because a position depends on world coordinates and time, not on the camera.

A compute pass after the fog pass places and lights every drop the way the fog is lit at that spot: ambient light and probes, lamps with their shadows, lightning and the torch, dimmed by the fog in front of it. So rain shows in the torch and flashes with the lightning without special cases.

Temporal anti-aliasing accumulates samples by reprojecting last frame's image with motion vectors. A streak moves far every frame and has no useful motion vector, so TAA averaged it into nothing. The streaks go into their own render target and are added in the post pass after TAA. A drop thinner than a pixel is drawn one pixel wide and dimmer in proportion, so far rain does not flicker.

### Keeping rain under roofs

A drop should disappear on reaching a surface and not show under a roof. I use a height map drawn like a shadow map: the scene's fixed solid objects are rendered from straight above, once, into a 1024-pixel tile, and each texel holds the height of the highest surface there. A drop below that height is under cover and hidden. Leaf cards are left out, so rain falls through the canopy, while bark and branches still shelter what is beneath them. The map is redrawn only when the player crosses a 6.4 m step.

It is an approximation with one layer, so it cannot represent a floor under another floor or anything that moves. For the woods and the house's roof it is enough. Faint splash rings grow and fade over 0.3 s on the first surface under the sky, only below eye level.

![Debug colours on the rain drops](/images/2026-10-25-lightning-and-rain/shelter-debug.jpg "Green drops have reached the ground and are correctly hidden; red ones are under a tree crown's branches.")

### What went wrong first

The first frame worked, but the streaks were solid white lines and the splashes bright rings like stickers.

![The first rain, with bright white streaks and sticker-like rings](/images/2026-10-25-lightning-and-rain/rain-first-try.jpg "The first rain at the clearing: the streaks are solid white lines and the splashes are flat bright rings.")

I lowered the brightness to 0.4, gave streaks soft ends, brightest a third from the drop and fading toward the tail, and made splashes smaller, softer and a third as bright. A few splashes sat in tree crowns, on branches the shelter map sees, so they now land only below eye level. Over 40 m most drops were out of view, so the box is 28 m wide to bring the same drops closer.

![No rain, rain, and rain in a flash at the clearing](/images/2026-10-25-lightning-and-rain/rain-clearing.jpg "Left: no rain. Middle: rain lit by the torch. Right: rain in a lightning flash.")

A test scene with a black roof over half a black floor, lit only by ambient light, shows the roof logic: the rain adds 1.15 million levels on the open side and -7 under the roof, splashes show only on the open floor, and amount 0 draws nothing.

![The roof test](/images/2026-10-25-lightning-and-rain/test-roof.jpg "The test scene: the right half of the floor is open and the rain falls on it, and the left half is under the roof and stays dry.")

## Results

Rain lifts the frame by 0.7 to 2 levels, and by far more in a flash: at the clearing, 16.4 with no rain, 18.5 with rain and 30.7 with rain in a flash. Across 11 views at 1440p without anti-aliasing, rain costs +0.03 to +0.23 ms, typically +0.07 ms. Walking the path with a quick turn, the GPU mean was 8.59 and 8.71 ms with rain against 8.57 and 8.63 without. The hallway, house and kitchen are unchanged.

Limits remain. Rain still reads as lit white lines and not as soft grey rain, which the next stage addresses. Drops stop on bark and roofs but not on leaves, on purpose. The far rain is the denser fog alone, scripts cannot yet change the rain, and the flash does not light the low scud clouds yet.
