---
title: No copies behind a moving character, and shadows that behave
date: 2026-12-23
order: 2
summary: Fast characters left copies of themselves behind; I fixed the temporal resolve, motion blur edges, hair shadows and a lagging sun shadow.
topics: image, lighting
cover: /images/2026-12-23-character-in-motion/woods-after-images.jpg
---

When my character Mara moved quickly, or when I dragged her across the scene, the picture showed copies of her trailing behind. Her legs repeated along the ground like a row of stamps. Nearby I also saw a dark blotch of shadow under her ponytail, dashes of shadow on her dress, a hard outline around her when motion blur was on, and a sun shadow that stayed where she had been.

These are separate faults. They share a theme: a renderer that reuses information from earlier frames and from shadow maps has to know when that information is out of date. This post goes through each.

An [earlier post](/posts/2026-12-10-character-after-image/) covers a different after-image. That one was a soft smear a few frames long that followed her slow idle sway, caused by a rule that dropped tiny motion. This one is about fast movement leaving sharp copies of her in the background, and it has a different cause.

> **In short**
>
> - **Goal:** a character that moves fast leaves no copies behind her, and her hair and clothes carry clean shadows.
> - **Approach:** teach the temporal resolve to discard history that belongs to a different surface, give motion blur soft edges, and stop two kinds of shadow from misreading a thinned strand of hair as a solid wall.
> - **What worked:** a depth-based test in the resolve, a pass that finds the fastest motion in each tile, and no contact shadows on hair.
> - **What did not:** a steady pattern for hair tips, which looked no better than random.
> - **Result:** no copies in the test swing, 0 to 1 wrong pixels against a reference sun shadow at 10 m instead of about 42, and the woods flicker measurements unchanged.

![The woods, swung from side to side at up to 5 m/s: before and after](/images/2026-12-23-character-in-motion/woods-after-images.jpg "Before: copies of her arms, dress and feet behind her. After: none. The character was swung from side to side at up to 5 m/s.")

## How the copies appeared

[Temporal anti-aliasing](/posts/2026-09-28-taa-volumetric-fog/) blends each new frame into a history image, so that edges smooth out over several frames. For each pixel the resolve reads the history at the place the surface was in the previous frame. A surface that stands still can be read straight from the same pixel, and it keeps its history.

The fault came from the word "still". Ground behind her does not move. When she walks away from a patch of ground, the patch is uncovered. Its pixel is still, so the resolve trusted the history, and the history held her. The ground kept her old colours, and each frame she moved on and left another copy.

![The rule that kept her old pixels](/images/2026-12-23-character-in-motion/history-rule.svg "A pixel she has just uncovered looks still. The old rule kept its history, which was her. The new rule starts afresh.")

I fixed it in two ways.

1. **A depth check on still pixels.** The resolve now asks whether the history showed the same surface. A still pixel whose history is clearly nearer than it, on one side, starts afresh. History that is nearer is what she left behind.
2. **A mark for what moves fast.** The history now records which pixels move over 2 pixels a frame on their own, with a negative depth as the mark. Where that motion was and is no more, nothing is kept. This removed the last specks: the edges of her feet on the ground, single hairs and the table behind her.

The upscaler that runs after the resolve got the same change.

### The editor's smear

The editor viewport also ran the scene's motion blur, whatever the graphics settings said. A dragged character smeared as a result. The viewport has no motion blur now. Play mode and the game are as before.

![The editor, before and after dragging a character quickly](/images/2026-12-23-character-in-motion/editor-drag.jpg "A character dragged quickly in the editor. Before the fix she was a smear; after, a clean picture.")

## Motion blur with soft edges

Motion blur averages the picture along each pixel's motion. Mine blurred the inside of a moving character but left a hard outline. A pixel just outside her silhouette has no motion of its own, because it shows the background, so it stayed sharp.

> **Background: gathering along motion.** A motion blur that reads along each pixel's own motion cannot blur a pixel that has none, even when something fast is next to it. The alternative is to ask, for each pixel, whether anything fast is nearby, and to gather along that motion.

I added a pass that finds the fastest motion in each tile of 20 pixels. Every pixel near something fast gathers along that motion, so her edges are soft on both sides of the outline.

![A moving character with motion blur, before and after](/images/2026-12-23-character-in-motion/motion-blur-edges.jpg "Before: a hard cut-out edge around the blurred body. After: soft on both sides. The ponytail's edge is blurred too.")

## Shadows under hair and on cloth

Two shadow faults came from one cause. A contact shadow is a cheap shadow computed from the picture's depth: a pixel is dark if something nearby is in front of it. Hair is drawn as strands thinned by a dither pattern, which keeps some strands and drops others, so that a thin strand can look like a soft surface. In the depth buffer a kept strand is a solid wall. The contact shadow therefore darkened the skin and the dress under the ponytail with a blotch, and put dashes across the dress.

![A shadow under the ponytail, before and after](/images/2026-12-23-character-in-motion/ponytail-shadow.jpg "Before: a blotch under the ponytail and dashes on the dress. After: clean.")

The fixes:

- Hair casts no contact shadow. The shadow maps hold it, and those are a better source.
- Clothes take no contact shadow from a light that has a shadow map.
- Hair in the shadow maps is thinned by a finer noise than the 4x4 pattern that showed as a halftone.
- The close-up lamp's shadow turns its samples by a quarter as much from frame to frame, so a moving hand has less grain.

## A sun shadow that stayed behind

The sun's shadow is expensive, so beyond the nearest part of the view it is redrawn over several frames. It started again from the beginning if anything in it changed. A walking character changes every frame, so the redraw never finished, and her shadow stayed where she had been.

A pose no longer starts the redraw over. She is drawn in the last part of it instead. I compared against a sun shadow drawn anew every frame:

| Distance | Wrong pixels before | After |
|---|---|---|
| 10 m | about 42 | 0 to 1 |
| 16 m | 14 to 22 | 5 to 13 |

A character's bounds now also contain her hair where it really is. Before, hair was cut off at the screen's edge or at the edge of a shadow.

## Thin outlines in 4K

In 4K footage of a character moving against a plain background I also saw thin outlines and orange smears. The rule that keeps far leaves from flickering let old pixels stay in two cases. On a flat far background, the leftover line widened the tolerance itself, and wherever skin was as bright as the floor, only brightness was compared. The resolve now asks for some texture in the current frame and for the colours to agree. The woods are unchanged: in the long-stretch measurement, flicker went from 4.70 to 4.69 % near and 7.88 to 7.85 % far.

## Checking that nothing else moved

- At rest in the hallway, one pixel of the picture differs by more than 8 levels out of 255 (it differs by 9).
- The motion-clarity check, over one of its two poses, gives the same numbers to the last digit with old and new shaders. The temporal-artifact check passes in all three of its cases, with no lag and no flashes in the sway. A frame-spike check found no spikes by day and by night, with a worst frame of 12.9 ms against a limit of 15.
- With the wind frozen and the camera still in the woods, 2 to 3 % more pixels change from frame to frame than before: 5,750 against 5,591 of 2 million in the first pair.
- GPU time at 1440p on an RTX 4070, old shaders against new: hallway 6.92 to 6.89 ms, woods 12.15 to 12.17 ms. Motion blur costs 0.16 ms when it is on.

To make such tests possible I added a flag that swings an entity back and forth in the game or the editor, with a chosen path and frame count.

## Results and limits

The copies are gone in the test swing, the shadows under hair and on cloth are clean, motion blur has soft edges, and the sun shadow keeps up with a walking character.

Some faults remain:

- Fast hair still breaks into fine dots at its tips. Strands thinner than a pixel are drawn by chance for each pixel, and in motion there are too few frames to average. A steady pattern looked no better. Dark specks at her hairline are the same fault.
- A faint grain on her palm in a run, and a necklace chain that turns to dots from a distance.
- Dragged this hard, the dress rides up to her waist. That comes from the cloth and not from the renderer.
