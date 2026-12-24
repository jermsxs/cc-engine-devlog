---
title: Hunting one-frame flashes and popping shadows while walking
date: 2026-11-03
order: 3
summary: A replayable walk and a detector found two faults: sky specks that slipped past anti-aliasing, and shadows drawn late after a cascade redraw.
topics: image, outdoors
cover: /images/2026-11-03-walk-flashes/speck-before-after.jpg
---

While I walked through the woods, a brief light sometimes appeared in a random spot on the floor or on the trees and then vanished. After I fixed that, a second effect remained: a patch of ground showed sunlight for a moment, and then its shadow appeared. Both lasted too short a time to catch in a screenshot, and they turned out to have unrelated causes, one in temporal anti-aliasing and one in the way shadow maps are redrawn.

> **In short**
>
> - **Goal:** remove flashes and late shadows that appear for a frame or less while walking.
> - **Approach:** replay an identical walk, detect one-frame blips automatically, and switch systems off one at a time to find the cause.
> - **What worked:** holding an isolated bright pixel to its neighbours' second-brightest value, and assigning each shadow caster to a fixed slice of a cascade redraw.
> - **What did not:** weighting samples by exposure also removed blips, but it darkened the canopy's sky gaps, so I dropped it.
> - **Result:** strong blips over a 500-frame walk fell from 234 to 38 (jump over 0.5), and shadow pixels wrongly lit fell from 72,059 to 21,236, with no frame over 500 pixels.

![The speck at frame 342, before and after the fix](/images/2026-11-03-walk-flashes/speck-before-after.jpg "The speck at frame 342. The middle row of the strip shows the earlier build, with a bright pixel at the centre of frame 342. The bottom row shows the fix, with no speck in frames 341 to 343.")

## A replay and a detector

An artifact that lasts one frame cannot be examined by playing and watching. I needed a run that repeats exactly, and a program that finds the frames where something happened.

- **A replay.** The engine records a walk with a fixed time step and writes every frame. I recorded 500 frames. Because the step is fixed, any frame can be rendered again later with a different debug view.
- **A detector.** A script looks for a pixel much brighter than anything within 2 px of it, both in the frame before and in the frame after. A pixel that is bright for one frame only is a blip. Real motion does not look like that, because a moving object is still bright on the next frame.
- **Debug views.** For a blip frame I captured the same frame in several views, such as base colour and sun visibility. A speck with the same colour in every view is not a lit surface. One that shows only in the lighting views is a lighting fault.
- **Switching features off.** To find which system causes a blip, I turned systems off one at a time and counted blips in each run.

## Flashes: sky seen through a one-pixel gap

The worst blips were specks of 1 to 4 pixels that jumped from about 0.1 to 0.9 in brightness for a single frame. At frame 342 the speck's colour was (213, 197, 159) in both the base-colour and the sun-visibility view. A lit surface would differ between those views. This is the pale sky, seen through a gap of a pixel or two in the far canopy that opens for a frame as the leaves sway and the camera's sub-pixel jitter changes. With more leaf detail forced on, the speck disappeared, because more leaves close the gap. Light, shadows and triangle compaction had nothing to do with it.

### Why temporal anti-aliasing let it through

> **Background: neighbourhood clamping.** Temporal anti-aliasing blends the current frame into a history. The history can be wrong, for example after something moves, so it is clamped to the range of colours in the current frame's 3 by 3 neighbourhood around the pixel. History outside that range is moved to the nearest value inside it, which rejects stale colours.
>
> The clamp constrains the history. It does not constrain the current sample, which is blended in with a weight, so whatever it contains enters the result in proportion to that weight. While the camera moves the weight is raised, so that moving detail does not smear. In my woods it is 0.35. A bright speck also defeats the neighbourhood range for a second reason. The range is the minimum and maximum of the nine pixels, and the speck is one of them. It sets the maximum itself, so the range grows to contain it and nothing is clamped.

Two cases produced the flash. A gap that has just opened has no history, so the raw sample is shown. Where there is history, a weight of 0.35 on a sky sample tens of times brighter than the shaded woods is still a white speck.

### The speck clamp

A speck of one or two pixels that is brighter, or darker, than all but one of its 8 neighbours is now held to the second brightest, or second darkest, of them.

```hlsl
float3 speck = clamp(center, low2, high2);   // second lowest, second highest of the 8
result = lerp(history, lerp(center, speck, saturate(cameraSpeed * 4.0)), currentWeight);
```

The clamp applies fully where there is no history. Where there is history, it applies in proportion to the camera's movement, reaching full effect at a quarter of a pixel per frame. With the camera still it does nothing, so a steady gap of sky builds up as before.

The second brightest neighbour matters. A line one pixel wide, such as a thin branch or a blade of grass, has a similar neighbour on each side along its length, so it is not brighter than all but one of its neighbours and is left alone. An isolated pixel has no similar neighbour and is held.

Two other ideas failed. Collapsing thinned leaves to a single point, so that wind could not spread them into tiny triangles, changed nothing. Weighting samples by the frame's exposure halved the last strong blips, from 6 to 3, but it made the sky gaps of the converged canopy 1.8 levels darker in still frames, and the canopy top is already darker than the reference.

I counted blips of up to 12 pixels over the 500-frame walk at 1280 by 720, leaving out the scripted turn, where the detector cannot tell motion from a blip.

| Jump in brightness | Before | After |
|---|---|---|
| over 0.4 | 750 | 427 |
| over 0.5 | 234 | 38 |
| over 0.6 | 62 | 6 |

The pass costs 0.003 ms more. In still frames the woods change in at most 0.6 % of pixels. Specks of three or more pixels, which are bigger sky gaps opening on alternate frames, still blink, more softly. Reaching them would take a bigger kernel or the exposure weighting, at the cost of the canopy's sky gaps.

## Shadows that arrive late

I recorded the same walk in the sun-visibility view and counted pixels that are lit for exactly one frame. Turning features off one at a time gave this:

| Run (120 frames) | One-frame lit pixels |
|---|---|
| As it was | 17,534 |
| Every shadow redrawn every frame | 829 |
| Cascade spread off | 820 |
| Shadow filter rotation frozen | 17,405 |
| Time frozen (no wind) | 18,893 |

Redrawing every shadow each frame removed the problem, and so did turning off the spread of cascade redraws. Freezing the wind or the filter did not. The cause was the spread.

### How cascade redraws are spread

The sun's shadow uses several cascades, each a shadow map covering a different distance from the camera. They are cached. When the camera moves far enough that a cascade must be redrawn, drawing every caster in one frame would cause a spike. The spread, which [an earlier post](/posts/2026-10-28-cascade-spread-and-track-v-close/) describes, draws the new map into a staging map a slice a frame and swaps it in when it is complete. For a few frames the old map is still in use.

> **Background: stale shadow regions.** A cached or incrementally built shadow map is correct only if every caster that belongs in it is drawn. If one is missed, the map holds no shadow there, and the shading code cannot tell "nothing casts a shadow here" from "something should, but was not drawn". The pixel is lit until the map is next rebuilt. Seen from the camera, a patch of light turns dark by itself.

### The cause and the fix

The slices were cut from that frame's list of draw runs, by position in the list. The list is rebuilt every frame, and as the player walks, plants change level of detail and distance band, so runs regroup and shift. A plant that moved into a slice that had already been drawn was never drawn at all. Its canopy was missing from the new map, so the bushes and ground under it were sunlit until the cascade's next move, about half a second later. The frame log showed it: the wrong light began on the frame a spread completed and ended on the next one.

On the first frame of a spread, the slice boundaries are now fixed as depths along the sun's direction, balanced by cost as before. Every caster belongs to the slice of its own depth for the whole spread, however its run looks on a given frame, so each caster is drawn exactly once. Skinned casters, such as the enemy, go in the last slice and are drawn as they stand when the map is swapped in.

![A canopy shadow missing before the fix and in place after](/images/2026-11-03-walk-flashes/shadow-gap-before-after.jpg "Top row: the scene before and after. Bottom row: sun visibility. Before the fix, sun reaches bushes under a canopy whose shadow is missing from the new map. After, those areas are in shadow.")

## Results

With every shadow redrawn every frame as the reference, over the full 500-frame walk:

| | Lit but should be shadowed (pixels) | Frames over 500 |
|---|---|---|
| Before | 72,059 | 57 |
| After | 21,236 | 0 |

In the 120-frame window, one-frame lit pixels fell from 17,534 to 823, the same as redrawing everything (829). The remainder is a few near leaves held at the level of detail their cascade was drawn with. That is accepted by design, and it does not flash.

The cost is not measurable. In the woods benchmark every pose was within 0.02 ms, and the shadow time in the spread frames was 0.193 ms against 0.194. A walk at 1440p gave a mean of 9.85 ms against 9.77, a worst frame of 12.27 ms and no spikes.
