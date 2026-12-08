---
title: Catchlights, fitted lips and the photo captures that had no lamp shadows
date: 2026-12-03
order: 4
summary: Eye catchlights and a lookdev key light moved to the camera axis, lips fitted by measurement, darker hair, and a capture bug that had removed every lamp shadow from my character photographs.
tags: materials, lighting, tools
cover: /images/2026-12-03-catchlights-lips-and-capture-shadows/dp24-eye.jpg
---

The afternoon and night of the same day went into the details that make a face read as alive: the eyes, the lips, the hair's colour and the fullness of the cheeks. I took them one at a time, measured each against the reference portrait, and changed the spec or the shader only where a measurement pointed at a cause. Part way through I found that every picture I had taken of Mara since the character work began had been rendered without lamp shadows, which changed how I read several earlier results.

This continues the [previous post](/posts/2026-12-03-reference-fit-and-hanging-hair/), which covers the lid and brow fit, the jaw and the hair-card bug. The character tool itself is described in the [first post on it](/posts/2026-12-02-character-tool/). All work here is on the branch `characters/photoreal`, which is not merged to master and not pushed. Images show only my renders. Where I compare to the portrait I give numbers.

## Catchlights and where the key light sits

Next to the portrait, Mara's eyes looked dead. They had no catchlight, a dark band under the brows, and lashes that stood on the lid like a comb.

> **Background: catchlights and the key light.** The cornea is a wet, curved dome, so it behaves like a small convex mirror. Every bright light in the room leaves a tiny, sharp reflection on it: the catchlight. It is a small white spot, and it is what makes an eye look wet and alive. Its position tells you where the light is. A catchlight just above and to the side of the pupil's centre means a light close to the camera's axis, only slightly above and to one side.
>
> The direction of the main light (the key) also decides how much of a face's form is visible. Light that comes from high above puts the brow ridge's shadow over the eye sockets and under the nose. Light that comes almost along the view direction lights every surface that faces the camera by a similar amount. It hides the shadows that carry depth, which is why frontal flash photographs look flat. A key near the axis is flatter, but cleaner: eyes without dark sockets, and an even skin tone. For comparing against a photograph that was lit that way, it is the right setup.

My lookdev key sat 32 degrees above the eyes, and the brow ridge shaded the lids. The portrait's catchlight is just above and to the left of the pupil, which puts its key near the camera axis. I moved the key from (0.3, 1.45, -1.2) to (-0.12, 0.93, -1.6), about 9 degrees above the eyes and just left of the camera, and widened its `sourceRadius` from 0.12 to 0.2. I did it first in a scratch copy of the scene, then through `field_set` and `scene_save`. The dark band under the brows went.

![Side view of a camera, a face and two key light positions: one 32 degrees above the eyes and one about 9 degrees above, near the camera axis.](/images/2026-12-03-catchlights-lips-and-capture-shadows/key-light-side-view.svg "The key light before, 32 degrees above the eyes, and after, about 9 degrees above and near the camera axis.")

### A grey ball instead of a catchlight

With the key moved, the pupil showed a soft grey glow and not a sharp spot. Two causes, both in how my shader treated the cornea.

My renderer models the size of a light by widening the GGX specular lobe, a cheap way to make a larger light give a softer highlight. A cornea is nearly a mirror, with a roughness around 0.04. A widened lobe has a long tail, and over a near-mirror surface that tail lays a grey glow over the black pupil. The debug view of roughness showed a second cause: my specular anti-aliasing, which raises roughness where a normal varies within a pixel, had lifted the cornea's roughness from 0.04 to about 0.65. The cornea's curve is resolved geometry and not sub-pixel bumps, so it should not be treated as one.

I made two changes in `Character.hlsli`:

- The light's disc is now evaluated by its representative point (Karis, 2013). For a spherical light, take the point on the sphere that is nearest to the mirror reflection ray, and shade with the direction to that point, at the film's own roughness. The result is scaled by (alpha / alpha') squared to keep the energy right. The catchlight becomes a small, sharp white spot.
- The cornea's specular anti-aliasing is capped at `EYE_SPECULAR_AA_CAP`, which is 0.0002 on alpha squared. That keeps the roughness at what the geometry says.

### Lashes, iris and makeup

Each lash is now two segments. The first 40 percent (`CURL_AT`) leaves the lid toward the camera, and the rest turns up on the upper lid and down on the lower. From the front the roots read as one dark line on the lid with the tips above it, which is how real lashes look.

The portrait's iris is 0.196 of the pupil spacing across and Mara's was 0.177, so I raised `eyes.irisRadius` from 5.8 to 6.4 mm and lowered `eyes.pupil` from 0.38 to 0.34. `skin.eyeMakeup` went from 0.3 to 0.6 for darker, fuller lashes and liner.

![An eye before and after the catchlight change](/images/2026-12-03-catchlights-lips-and-capture-shadows/dp24-eye.jpg "Top: before. The pupil is a flat dark disc and the lashes stand off the lid. Bottom: after. A small catchlight sits above the pupil's centre and the lashes curl.")

The review numbers for the front view, render against portrait: eye luma 0.461 against 0.418 (0.497 before), eye detail 0.101 against 0.104 (0.080 before).

## Measuring in a way that survives a moving head

Several of the next changes depended on comparing small regions with the portrait, and the comparison was unreliable at first. The Idle clip moves the head a few pixels up or down from one capture to the next, so a crop at fixed pixel positions sat 5 px off. I now find the pupils in each render from the catchlights, which are the brightest small spots on the eyes, and align every crop by them. The portrait is aligned the same way, so the crops cover the same anatomical region.

For colour I compare in linear light, not display values, and over the same tone curve in both images. The median of each colour channel over a region gives one RGB triple per region. Because the render's skin and the photograph's skin differ slightly, I express a feature relative to the skin beside it where that matters. This is how I fitted the lips.

For colour I compare in linear light and not in display values, because ratios between channels change under gamma encoding. In linear light a ratio of 1.6 means 60 percent more light in that channel at any exposure. Both images also pass through the same tone curve, since a render and a photograph passed through different curves cannot be compared channel by channel.

## The lips

The lips were the largest gap after the eyes. I worked on them over four passes, each driven by a measurement.

### Height and folds

Aligned by the pupils, the upper lip was 34 percent of the lips' height against the portrait's 41 percent. The lips' outline, their width and the chin's length already matched, so the chin did not read long once the crops were aligned.

A crease ran from the nose's wing past the mouth. Front rays through the built mesh found only about 0.1 mm of groove, so it was painted: the nasolabial fold from `face_creases` (0.3 mm at `skin.wrinkles` 0.2). The portrait is a young face without one, so I set `skin.wrinkles` to 0. On the sculpt layer I moved the seam 1.2 mm lower with a wide, flat brush, inflated the upper lip 0.5 mm forward and filled the groove beside the corners by 0.5 to 0.8 mm. The nose's wings spanned 0.60 of the pupil spacing against 0.53, so `nose-scale-horiz-incr` went from 0.539 to 0.35.

### The upper lip's colour

From the front the upper lip was a dark, saturated band with a hard edge. It read as lipstick and liner. Measured in linear light, with the crops aligned by the pupils and the lips' median colour taken over the skin above them:

| | Upper lip (R / G / B) | Lower lip (R / G / B) |
|---|---|---|
| Portrait | 0.715 / 0.403 / 0.421 | 0.851 / 0.476 / 0.601 |
| Before | 0.59 / 0.178 / 0.185 | 0.792 / 0.42 / 0.451 |
| After | 0.715 / 0.406 / 0.388 | 0.792 / 0.42 / 0.451 |

The upper lip's green was less than half the portrait's. I tested the shape first: tilting the lip up by sculpting moved its luma only from 0.44 to 0.45, so the darkness was the paint and not the shading. In `build_character.py` I softened the upper border from 0.35 to 0.7 mm, removed the deeper colour toward the lips' edges (the edge was 17 percent darker than the middle, which outlined them like liner) and made the upper lip take 50 percent of the lip colour instead of 85 percent. On the sculpt layer I rolled the upper vermilion forward by 1.1 mm, cut a 0.4 mm philtrum dip for the cupid's bow notch, and pushed the top of the vermilion back 1 mm so that the lip turns up.

![The upper lip before and after](/images/2026-12-03-catchlights-lips-and-capture-shadows/dp26-upper-lip.jpg "Top row: the lit render. Bottom row: the same lips in clay. Left: before. Right: after, with the border softened and the upper lip's colour lowered.")

The clay shows the bow and the rolled upper lip. The lit render changed little in shape, because the paint draws the outline.

### Fitting the colour

After the capture fix described below I measured the lips again. Over the cheek, my lower lip's green was 1.6 times the portrait's and its blue 1.4 times, so the lips were nearly the skin's colour. `skin.lipColor` is not the colour on screen, because the paint mixes it 85/15 with the skin. I worked the target back through that mix, from 0.33 / 0.118 / 0.106 to 0.30 / 0.058 / 0.058, set through MCP. The lower lip's colour over the cheek then matched within a few percent, and its median luma was 0.557 against 0.533 (it was 0.632). By eye the lips read a little stronger than the portrait's soft nude. The portrait's median includes many small glints that mine lack, and my upper lip's border is still crisper.

### Closing the seam

Toward the corners the seam was a near-black slit. Front rays through the sculpt layer passed clean through the mouth from 8 to 19 mm out from the middle, through a gap 0.2 to 1.2 mm tall. Four narrow grabs, logged in `mara.sculpt.log.json`, close it. The upper lip's lower edge comes down 0.3 to 0.4 mm, the lower lip's top edge comes up 0.4 mm, and the corner curls back and sits lower. Larger moves of 0.7 and 0.5 mm closed it further, but the upper edge crossed into the lower lip as a saw-tooth, so I kept the smaller ones.

| | See-through gap | Darkest luma in the outer columns |
|---|---|---|
| Before | up to 1.2 mm | 0.01 / 0.07 / 0.13 |
| After | up to 0.6 mm | 0.11 / 0.12 / 0.14 |
| Portrait | not measured | 0.23 to 0.37 |

![The lips' seam before and after](/images/2026-12-03-catchlights-lips-and-capture-shadows/dp27-seam.jpg "Top row: the lit render. Bottom row: clay. Left: before. Right: after, with the seam's outer half no longer a black slit.")

The seam is still darker than the portrait's soft line.

## Darker hair

With the frontal key, Mara's hair read mid grey-brown and matte, while the portrait's hair is a near-black brunette with sharp strand highlights. Over the forehead, aligned by the pupils, the median luma was 0.35 against 0.19 and the 10th percentile was 0.29 against 0.11.

The cause was the albedo. The hair rendered about as a diffuse surface of its colour would, at a linear value near 0.07. Scaled by the portrait's hair-to-skin ratio, the albedo should be nearer 0.025 to 0.035. I had raised it earlier under the old 32-degree key, which left the hair in shade. I set `hair.color` from [0.07, 0.05, 0.045] to [0.035, 0.025, 0.022] and `hair.tipColor` from [0.09, 0.064, 0.057] to [0.045, 0.032, 0.028].

Two shader changes tried at the darker colour (a weaker ambient sheen and a wider per-strand tilt) made no measurable difference, so the shader stayed unchanged. After the colour change the median over the forehead was 0.274 against 0.194.

## Fuller cheeks

The mid face read long and pinched next to the portrait's full cheeks. A depth grid of the sculpt layer from the front showed the cheek 14 mm under the eye sitting 2.8 mm behind the eye's surface, and 5.3 mm behind at 22 mm under it. I inflated the cheek apples by 3 mm and, later, the lower cheeks at the mouth's height by about 2.5 mm, smoothing each into the face and checking in clay at 0, 35 and 60 degrees. A pupil-scaled crop of the clay render also showed that the width was right (the built outline matched the portrait's at 1.63 against 1.64 IPD), so the narrow look was a concave cheek plane beside the mouth and not width. I lowered `skin.lidFold` from 1.0 to 0.6 in the same pass. Both changes are visible but small.

## The capture bug: no lamp shadows

At three-quarter, Mara's brows and lashes rendered grey-white and her hair a flat grey. The problem had been open since before the catchlight work.

### What was wrong

The MCP `photo_capture` tool runs the game with a `--photo-capture` flag. The game did not count that flag as an automated run. Automated runs, such as benchmarks, use the authored graphics settings. Non-automated runs read the player's saved settings, and the capture path therefore read `build/Release/Saved/Settings/Graphics.json`, a file from 2026-11-10 with `"shadows": "low"`. At the low shadow setting no lamp casts a shadow (`maxLamps` is 0 unless the quality is high), and only contact shadows remain.

So every Track D picture since the track started was taken without lamp shadows. The portrait lighting has a rim light behind and above the character. Without a shadow it lit the brows, the lashes and the front-facing hair straight through her head.

> **Background: why hair needed that shadow.** A surface normally receives a diffuse term proportional to the dot product of its normal and the light direction (N dot L), which is zero for a surface facing away from the light. Hair is thin and lets light through, so my hair shading has no such gate. A strand lit from behind is supposed to glow. Without it, a rim light behind the head would light the hair facing the camera, and the only thing that stops it is the shadow map: the head blocks the light between the lamp and the strands in front of it. When the shadow is missing, the physical protection is missing too.

### How I found it

1. Zeroing the hair's ambient sheen changed nothing.
2. Turning the scene's lights off one at a time showed it: with the rim light off the brows went dark, and with only the rim on they glowed white while the face stayed dark.
3. The shadow-visibility debug view showed the whole face unshadowed from the rim, even at the smallest bias.
4. `render_stats` in the headless editor counted 20 shadow faces, but the photo log said "Graphics settings: Custom ... Graphics.json". The editor and the capture were using different settings.

The fix, in commit `41e6e72f`, makes photo captures count as automated runs. The log now reads "Prioritize graphics ... not saved (automated run)".

![The rim light alone, before and after](/images/2026-12-03-catchlights-lips-and-capture-shadows/dp25-rim-only.jpg "Only the rim light on. Left: without lamp shadows, the hair and brows glow through the head. Right: with shadows, the hair is dark.")

![Three-quarter view before and after the capture fix](/images/2026-12-03-catchlights-lips-and-capture-shadows/dp25-shadows-tq.jpg "Three-quarter review shot. Left: before. Right: after. The near brow is dark, the hair has shadowed depth and it throws a shadow on the cheek.")

### What I dropped

While I was still looking for the cause I tried several shader changes (a full-occlusion shadow for the hair's fibre lobes, a card's shadow normal turned toward the light, characters casting two-sided into the shadow maps) and groom changes to lift the crown and comb her left side forward. I reverted all of them. With shadows working, two-sided casters measured the same (far brow p95 82 against 78).

### Effect on the numbers

The front view barely changed, because that key sits near the camera: cheeks 0.622 against 0.607, forehead 0.722 against 0.726, nose 0.634 against 0.648. The cost is unchanged, because my benchmarks were already automated runs. Earlier tuning of hair colour, sheen and exposure was judged on pictures without lamp shadows, so I treat it as worth rechecking. I re-measured everything the same night. The eye openings matched by landmarks (width 0.447 against 0.452 pupil spacings, both lids within half a pixel), so what remains in the eyes is shading: a dark rim all round the opening and darker inner corners. The portrait's skin has more modelling, with brighter highlights (nose bridge p99 luma 0.868 against 0.762) and darker shades.

## The nose bridge highlight

My skin's brightness range was compressed: every measured region sat between 0.68 and 0.80 luma. The portrait's brightest skin is a streak down the nose's bridge, with a p99 of 0.868, above a nose tip that is dimmer than mine.

| Try | Bridge p50 / p99 | Kept |
|---|---|---|
| Before | 0.678 / 0.762 | |
| A smoother bridge (roughness -0.2 in a narrow line) | 0.674 / 0.765 | no |
| A raised nasal root (1.1 mm ridge between the eyes) | 0.678 / 0.762 | no |
| Makeup: the highlighter's paler, smoother stripe | 0.703 / 0.784 | yes |
| Portrait | 0.697 / 0.868 | |

The smoother bridge failed for a reason I could work out from the catchlights: the key is near the camera axis, so its reflection lands on the forward-facing nose tip and not on the up-facing bridge. The raised nasal root showed in the profile and three-quarter clay and changed nothing from the front, so I reverted it. The third try, painting the stripe as makeup, worked. `skin.highlighter` now also paints the bridge, 3 mm wide and 15 mm long, ending above the tip, 1.33 times paler at its centre and 0.13 smoother. The median matches. The p99 rose only part of the way, and the rest of the portrait's streak is a narrow specular glint that I do not yet have.

![The nose bridge before and after](/images/2026-12-03-catchlights-lips-and-capture-shadows/dp28-bridge.jpg "Left: before. Right: after, with a paler, smoother stripe down the bridge ending above the tip.")

## What the crown is not

The hair's crown read as a speckled grey helmet. I tried three things and reverted all of them: ragged card roots (the straight edges at the crown and over the brow stayed, so they are not card roots), `hair.density` from 0.65 to 0.85 (no visible change, and 156,816 card triangles against the 150,000 budget), and painting the scalp pure green in a fast build. Green showed only in a thin strip at the hairline beside the part, so the speckled grey is the cap cards seen from above and not bare scalp. The next step is to shade the cap cards themselves.

## Results and open issues

At this point `ctest` passed 130 of 130 after each rebake (0 percent light change), and the asset tests 105 of 105. The character cost at 1440p was 1.82 ms close up, 0.55 ms at 3 m and 0.31 ms at 6 m, inside the budget of 2.5 and 0.6 ms. A rebake was needed before `ctest` once, because `RayTracerTests` correctly failed on a stale hallway bake.

The reference look is not reached. In order of what reads most wrong:

- the hair, with cards visible as flat strips, flat on top, a pale line along the part and strands that lie behind the ears where the portrait's fall in front;
- the brows, which take a grey-white sheen in the three-quarter view and whose far side still catches the rim past her temple;
- the eyes' dark corner pockets and the dark band beneath the brow;
- the lips, which are smooth and one-coloured with no glints;
- the skin, which is evenly lit with a strong specular sheet on the forehead.
