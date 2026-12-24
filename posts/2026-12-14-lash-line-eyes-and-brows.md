---
title: Lash line, eye white, brow hairs, and a float that broke morphs
date: 2026-12-14
order: 3
summary: A continuous lash line, a shaded eye white and 200 brow hairs per brow, and the fix for a 16-million limit on how morph targets were addressed.
topics: faces
cover: /images/2026-12-14-lash-line-eyes-and-brows/morph-code.svg
---

Next to a close crop of the reference photograph's eye, my lashes read as stuck on. They were thin black spikes with pale pink lid showing between their roots, and the white of the eye was flat on one side. The brows were a smooth smudge where the photograph shows single hairs. This post covers three fixes for the eyes and brows, and a fault the brows exposed in the engine: once Mara's mesh moved more than 65,536 vertices in her morph targets, the way the engine addressed them stopped being exact. The pores, freckles and colour by region are in [the previous post](/posts/2026-12-14-pores-freckles-and-creases/). The character tool and its morph system are described in [the character tool post](/posts/2026-12-02-character-tool/).

> **In short**
>
> - **Goal:** make the lashes, the eye white and the brows read like the reference photographs at portrait distance.
> - **Approach:** a dark band painted under thickened lash roots, an eye white rebuilt by frequency band, and 200 generated hairs per brow.
> - **What worked:** each change moved its measured value toward the photograph.
> - **What did not:** the planned warm lift in the shadows would have gone the wrong way, and a packed integer in a float stopped being exact.
> - **Result:** brow texture rose from 3.5 to 4.5 and 3.6 to 5.2 (photograph 5.6 and 5.9), and the morph code now holds up to 4,194,303 moved vertices.

## A continuous dark lash line

At portrait distance lashes do not read as hairs at the root. They read as one dark line along the lid's edge, and individual lashes appear only toward their tips, because the roots are close enough to hide the skin between them. A model that draws each lash as a separate thin tube and leaves the lid pale shows the gaps. The fix is partly geometry (thicker roots) and partly colour (a dark band painted into the skin under the roots).

A tool reads where each of the 268 lashes is rooted from the built mesh and does both:

- **The line.** Round the roots it darkens the head colour map in a soft band: to 0.2 along the upper lids and 0.75 along the lower, over ±0.6 mm counted from 0.5 mm off the root. Neighbouring roots are about 0.4 mm apart, so the band joins into one line. It turns toward dark brown, not black.
- **The lashes.** Each lash's rings are widened about their own centre, in place: ×1.9 at the root, falling to ×1 at 60 % of the length. The roots merge into a dark mass and the tips stay fine. The vertex count does not change, which matters because the blink morph targets are stored per vertex index. Adding or reordering vertices would break them.
- **The glints.** Lash roughness goes from 0.35 to 0.25, so the lashes catch more light, as a wet surface does.

Close-ups in soft light and flash show a continuous dark line, thick roots and small wet glints, with no mascara look at head distance. Not done: 76 upper lashes per eye is fewer than a real lid has, and the reference's outward sweep and curl is not matched.

## The white of the eye

The eye map had two faults. The nose-side half of each white was flat, with no veins or shading, and ended in a sharp edge. And a dark seam ran from the pupil to the rim. In flash, beside the iris, that side read redness 4.3 and yellowness 3.6 where the photograph has 10.4 and 10.2.

> **Background: clipping and why detail goes with it.** A texture stores brightness in a fixed range. When a calculation pushes a texel above the top of that range, it is clamped to the ceiling, and a run of texels that were different becomes a run of identical ones. The detail they carried, here veins and soft shading, is gone, and the edge where clamping starts is a sharp line. A frequency split avoids the loss: divide the texture into its blur, which carries brightness and tint, and the remaining detail as a ratio to the blur. The two can be corrected separately and put back together.

The photograph match fits the white's brightness as one smooth bend along the eye opening. On the nose side the bend ran to its limit of +0.6 stop and the map's 0.92 ceiling flattened it. The seam had a separate cause: the iris is unrolled round its pupil, so the two edges of the unrolled image meet along one line, and a dark row remains where they disagree.

A tool now rebuilds the white from a frequency split. The map's own coarse brightness and tint stay, because its fit was right there. The painted map's detail finer than 10 texels is put back over it as a ratio to its blur. Bright texels ease toward the old ceiling instead of clipping, the seam's row is filled from the rows either side, and the nose side takes a warm tint. I first added the warmth in L\*a\*b\*, but there was no headroom near the top of the range and it clipped back to grey, so the tint is applied in RGB with luminance kept.

| Nose side, in flash | Reference photograph | Before | After |
|---|---|---|---|
| L against the cheek | 0.70 | 0.65 | 0.60 |
| Redness / yellowness | 10.4 / 10.2 | 4.3 / 3.6 | 7.7 / 7.9 |
| Colour error (ΔE) | | 9.6 | 7.7 |

The temple side already matched. The nose side stays a little dark and a little less warm than the photograph.

## A warm lift that would have gone the wrong way

My plan called for a warm lift in the shadows of the skin. Before building it, I binned the face's skin by lightness and measured each bin's colour in all three reference photographs and in my renders. In the photographs darker skin is less saturated at about the same hue: chroma 26, then 20, then 15, at a hue of 48 to 54 degrees. In my renders it was more saturated and redder: chroma 27, then 29, then 22, with the hue going from 49 to 40 degrees. A warm lift would have added to a fault already in that direction.

I switched off each suspect in turn. Skin scatter, softened normals and ambient occlusion changed nothing, and one flat colour for the whole map behaved like the photographs. The shading was sound; the excess was in the colour map, because the darker places of the face are its saturated places. Two regions stood out: the upper lids at +5.3 redness against the photograph, and the inner sockets at +6.4, both an orange eyeshadow look. A correction of -8 redness and -4.5 yellowness over those regions brought the lids to +0.7 and +0.8 and the sockets to +0.8 and -0.2.

## Brows of single hairs

At whole-head scale the brows matched the photograph in height, darkness and coverage. Their fine texture did not: 3.5 where the photograph has 5.7. The head map held the photograph's brows as a blurred dark band, and the built hairs lay over it in the same colour, dark on dark.

Two changes helped. A tool lightens the band toward the surrounding skin within 1.5 to 3.5 mm of the hairs, keeping 0.35 of the darkening. On its own the brow nearly vanished, because about 107 hairs per brow was too few to carry it. The generated hairs therefore went from 24 to 200 per brow, about 280 with the traced ones. 320 measured the same as 200, because the generator places extra hairs mostly in the outer half.

Per brow, right and left:

| In flash, front view | Reference photograph | Before | After |
|---|---|---|---|
| Fine texture | 5.6 / 5.9 | 3.5 / 3.6 | 4.5 / 5.2 |
| Darkest third against the skin | 0.56 / 0.57 | 0.53 / 0.53 | 0.63 / 0.60 |
| Height, in eye widths | 0.47 / 0.53 | 0.52 / 0.60 | 0.50 / 0.55 |

![Fine texture of each brow](/images/2026-12-14-lash-line-eyes-and-brows/brow-chart.svg "Fine texture of each brow in flash, front view: the reference photograph, before and after. Both brows moved most of the way to the photograph.")

In the game the brows now show individual hairs with skin between them. They are a little darker than the photograph's, since the inner brow's upright hairs are the sparse part.

## When a count stopped fitting in a float

The new hairs move with the face's morphs, so the number of morphed vertices rose to 67,885, and the character tests failed.

> **Background: morph target storage.** A morph target is a set of per-vertex offsets from the base mesh. A pose is the weighted sum of the targets: final position is the base position plus the sum of each target's weight times its offset. Mara has 34 targets. My renderer blends the weights on the CPU into one set of offsets per object and applies them in the vertex shader.

The blended offsets sit in the same buffer as the joint palette, after the joints. The importer puts the vertices that any morph moves first, so the shader reads a record only when its vertex index is below the moved count. The shader needs two numbers per object: how many vertices are moved, and where the records start, which is the joint count. They travelled in one float, packed as `count × 256 + joints`.

> **Background: what a float holds exactly.** A 32-bit float stores a 24-bit integer exactly. Below 2^24 (16,777,216) every integer is representable. Above it the spacing between representable numbers is 2, then 4, so the lowest bits are rounded away. With the factor 256, the packed value reaches 2^24 at exactly 65,536 moved vertices. That number is also where 16-bit vertex indices run out, but here it came from the packing.

Below 65,536 moved vertices the code was exact. Past that the decoded count or joint count could be wrong. The fix carries the integer as the float's bits, not its value. The packing adds the integer to the bit pattern of 1.0f (0x3F800000) and copies the result into a float; the shader recovers it with `asuint(code) - 0x3F800000`. The float is only copied through the object data, never added or multiplied, so every bit survives.

![The morph code before and after](/images/2026-12-14-lash-line-eyes-and-brows/morph-code.svg "The count of morphed vertices times 256 stops being exact as a float value at 2^24. Carrying the integer as the float's bits, offset by 1.0f, removes that limit.")

- Adding the bits of 1.0f keeps the result a normal float. Small bit patterns are denormals, and hardware that flushes denormals to zero could read them as 0, which means no morphs.
- The limit is now 2^22 moved vertices. At the largest legal code, (2^22 - 1) × 256 + 255 = 0x3FFFFFFF, the sum is 0x7F7FFFFF, the largest finite float. One more vertex would carry into the infinity pattern.
- Past the limit the object is drawn unmorphed and never decoded wrongly. 0.0f still means no morphs.

Tests now cover exactness at 65,535, 65,536, 67,885 and 2^22 - 1, and the safe behaviour past the limit.

## Results

- **Lashes.** One continuous dark line with fine tips, without a mascara look.
- **Eye white.** The flat half is now a warm, shaded white, though a little dark: 0.60 against 0.70 for the photograph.
- **Brows.** Visible single hairs; fine texture 4.5 and 5.2 against 5.6 and 5.9.
- **Morphs.** An open-jaw, raised-brow expression renders correctly in the game, and the new hairs rise with the brows. Cost is 2.085 and 2.072 ms against 2.072 and 2.052 before, with a budget of 2.5 ms.

One fault was left untraced: in the open-jaw test the teeth read yellow-brown and gappy. They are a separate mesh that none of this touched.
