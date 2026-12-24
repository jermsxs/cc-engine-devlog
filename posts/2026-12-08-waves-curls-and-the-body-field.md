---
title: Hair speckle from a contact shadow, plus tress waves and curls
date: 2026-12-08
order: 7
summary: A dotted speckle on hair seen from behind came from a screen-space contact shadow. Tresses now wave independently, with spiral curls and root lift.
topics: hair
cover: /images/2026-12-08-waves-curls-and-the-body-field/waves-now.jpg
---

Mara's hair was drawn as curves by now, as described in [the post on strands as curves](/posts/2026-12-08-strands-as-curves/), and the faults left in its pictures had narrowed to a short list. Two items mattered most. Seen from behind, the hair had a dotted speckle. And it waved in one step over the whole head, like hair crimped in one piece, with no variety of volume: no loose waves, curls or lift at the roots.

The earlier posts on this character are [the character tool post](/posts/2026-12-02-character-tool/) and [the post on letting hair fall](/posts/2026-12-08-hair-that-falls/), which explains the body distance field used in the last section.

> **In short**
>
> - **Goal:** remove the speckle, and give hair waves, curls and root lift that vary from tress to tress.
> - **Approach:** switch off one shading term at a time and measure the speckle after each, then give each tress its own wave and add a spiral component.
> - **What worked:** removing the screen-space contact shadow from hair cut the speckle measure from 0.081 to 0.064, and to 0.055 with the new waves.
> - **What did not:** a different dither sequence made the speckle worse, and a stricter root lift pushed one measure past its limit.
> - **Result:** wavy, curly and lifted styles grown from the spec alone, and a body-field bug that pushed hair into the skin is fixed.

![Mara from the front with waved hair](/images/2026-12-08-waves-curls-and-the-body-field/waves-now.jpg "The front view after the tresses wave apart (one panel of a before and after pair, cropped).")

## The speckle seen from behind

Seen from behind under the camera's lamp, every lit tress had dotted speckle and dark blotches. From the front it was invisible. I needed a measure before changing anything: for every lit hair pixel, how far it is from the mean of the pixels above and below it along the strands, as a share of its own light. Strands run vertically in that view, so a smooth strand matches its vertical neighbours and a dot does not. The measure read 0.081 at the back and 0.088 at the nape, against 0.018 from the front.

### Switching terms off one at a time

I switched off each part of the shading that could print a dot and read the measure after each change.

| Tried | Back | Nape | Kept |
|---|---|---|---|
| As it was | 0.081 | 0.088 | |
| Strand coverage dither replaced by a fixed cut (test only) | 0.060 | 0.056 | no |
| Hair's shadow map off (test only) | 0.081 | 0.089 | no |
| Skin's own contact shadow off (test only) | 0.081 | 0.088 | no |
| Scene's half-resolution contact shadow off for hair | 0.064 | 0.062 | yes |
| Golden-ratio sequence in time for the dither | 0.071 | 0.065 | no, worse |
| With the new waves and the final build | 0.055 | 0.051 | |

> **Background: screen-space contact shadows.** A shadow map is too coarse for shadows from details a few millimetres across, so a contact shadow adds them from the depth buffer. For each pixel a short ray is marched from its surface position toward the light. At each step the ray's depth is compared with the depth buffer, and if the buffer holds something nearer the camera the pixel is darkened. The ray starts offset along the surface normal so that it does not hit its own surface, and that normal is often rebuilt from the depth buffer by differencing neighbouring pixels. This is accurate on a smooth surface that covers many pixels. The pass is often run at half resolution to save cost.

The contact shadow was the cause. In my renderer it is marched at half resolution from a normal rebuilt out of the depth buffer. A strand is about a pixel wide, so its neighbours in the depth buffer belong to other strands or to the wall behind, and the rebuilt normal on a strand is noise. So is the ray's start, and so is the light it finds. The result was dots on each lit tress and dark blotches between them. Hair now takes no screen-space contact shadow, from any kind of light. Under the flash, the hair's tone moved by 0.1 stop or less in three of four patches, and the left side reads 0.5 stop brighter.

![The back of the head before and after, and the same crop enlarged](/images/2026-12-08-waves-curls-and-the-body-field/speckle-before-after.jpg "Left before, right after. The dotted speckle and dark blotches on the strands are gone. The lower row is an enlarged crop of the upper.")

## Each tress its own wave

A wave is a sideways swing added to a lock's path. Past a start fraction of its length, easing in over a quarter of the lock with a smoothstep, the lock swings `amplitude` metres to each side once every `length` metres:

```
offset(along) = amplitude * ramp * sin(phase + 2 * pi * along / length)
```

The offset is taken across the lock and along the surface it lies on. A waving lock also lifts a little off the body at every second crest, never toward it, and a tightening value shortens the wave length toward the tip, because hair is lighter at its ends and curls tighter there.

The fault was that one wave length and one smoothly varying phase covered the whole head. Real hair hangs in tresses, and each tress waves on its own. Locks are now gathered into tresses about 3 cm across at the scalp: one centre is placed in each cell of a 3 cm grid, moved up to 0.35 of a cell from the middle so the tresses are neither square nor of one size, and each root joins the tress of its nearest centre.

Each tress then gets its own wave, scaled by a variety value between 0 and 1 (default 0.5). At variety 1 a tress can be half a wave out of step with its neighbour, a third longer or shorter in wave length, and nearly half again as wide or narrow, with its own lift at the crests and its own tightening. Locks of one tress share these, with a small phase of their own, so a tress waves as one. At variety 0 the whole head waves together, as before. Waved hair needs more points per strand, so the budget pays for about 19,000 strands instead of 30,000, each drawn wider.

![Waved hair from the spec alone](/images/2026-12-08-waves-curls-and-the-body-field/wavy-styles.jpg "Three waved styles grown from the spec alone, from behind above and three-quarter below. Left to right: every tress in step, variety 0.6, and curls with variety 1.")

## Curls that spiral

A wave that swings only from side to side reads as a zigzag from anywhere but straight on. A curl value, from 0 to 1, makes the lock leave the body as well as swing across it, with an off-body offset of one minus the cosine of the same phase:

```
side(along) = amplitude * sin(turn)
off(along)  = amplitude * k * 0.5 * (1 - cos(turn))
```

`k` is 2 at curl 1. In a section across the lock the path is then a circle of radius `amplitude` that touches the lock's own path from the outside: a ringlet, and never a move toward the body. Between 0 and 1 the section is an ellipse, which is a wave with depth. At curl 0 it is nearly flat, the old zigzag.

![The path of a lock in section at three curl values](/images/2026-12-08-waves-curls-and-the-body-field/curl-section.svg "Section across a lock, looking along it, at curl 0, 0.35 and 1. The ellipse's width is the wave's amplitude and its height grows with curl.")

I tried two styles from the spec alone. Ringlets (amplitude 11 mm, length 5 cm, variety 1, curl 1) gave 16,190 strands and 0 segments in the body, and read as spiral coils tighter near the face. Soft waves (amplitude 20 mm, length 20 cm, starting 5 percent down, variety 0.5, curl 0.35) gave 25,580 strands and read as large soft waves from near the roots. Ringlets take about twice the points per strand, so the budget pays for 16,000 strands drawn 0.63 mm wide, and both read past the hair check's crossing and lone-hair limits, which were set from straight hair.

![A side-to-side wave and a spiral](/images/2026-12-08-waves-curls-and-the-body-field/curls-flat-and-spiral.jpg "Left: a side-to-side wave with an amplitude of 22 mm and a length of 6 cm. Right: a spiral with an amplitude of 11 mm, a length of 5 cm and curl 1.")

### Root lift

Hair that lies on the scalp from its first millimetre reads as wet or as a cap. Dry hair leaves the scalp at an angle and bends over. After the fall, each lock now stands off what it grows from, rising over its first 12 mm and given back over 12 cm, with most of the lift on top of the head and none where the scalp faces sideways or down. With 8 mm of lift, strands rooted on top of the head stand 5.6 mm off the scalp at 0.5 to 2 cm along instead of 2.2 mm, and 8.5 mm at 2 to 5 cm instead of 3.4 mm. Mara's own lift stays at 0, because at 8 mm her band of lone hair read 1.35 percent against a limit of 1.2.

## Hair pushed into the skin by a stale body field

Pose checks still showed hair in the body, and the engine's own test, which runs the simulation as the game does, counted 53 to 354 segments where the Python check counted 3 to 25. Most were through the head's skin at eye height beside the face, on short hairline hairs under 6 cm, which ride on the head and are not simulated. The vertex shader's keep-out had moved them 2 to 3 mm, though they should not move at all.

The body under the hair is two distance fields, one for the head and one for the trunk, each carried by its own joint and cut from one grid. Inside a field's box, cells nearest the other joint's surface kept their distance from that surface. The trunk's field therefore held a copy of the face as it stood in the bind pose, and that copy moved with the trunk. When the head leaned forward, hair on the head met the stale copy, read as nearer the body than it was, and was pushed out along a slope that pointed into the real skin. Each field now keeps only its own surface, and cells nearest another joint's surface take their distance from this field's own surface.

| Hair at rest in | Segments in the body before | Now (of 491,318) |
|---|---|---|
| Idle | 53 | 4 |
| IdleGuarded | 354 | 43 |
| IdleShift | 99 | 23 |
| IdleTilt | 312 | 222 |

In IdleTilt, 215 of the 222 remaining segments are at her left ear: 2 to 3 cm segments whose two ends are clear of the ear while the line between them is not. The ear is thinner than the field's 1 cm cells. The remaining options are a finer field for the head or closing the ear into a bump.

## Results and limits

Mara's hair after the full build keeps all its limits: 29,571 strands and 982,758 triangles against a budget of 1,000,000, strands crossing in 0.15 percent of cells (limit 0.6), turns of 19.1° at the sharpest 1 percent (limit 20°), and no segment in the body in the bind pose. The speckle measure fell from 0.081 and 0.088 to 0.055 and 0.051.

The hair still lacks a broad silky sheen and reads lighter and greyer toward the ends, although the tone measures put it within a stop of the reference. Loops on the shoulder show corners in a close-up, and waved heads look thin and damp because they have fewer, wider strands. The cost of the hair on an idle machine is also still unmeasured, because another program was using the GPU during every measurement that day.
