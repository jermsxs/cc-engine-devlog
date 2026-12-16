---
title: Lash line, the white of the eye, and brows made of single hairs
date: 2026-12-14
order: 3
summary: A continuous lash line, a warm shaded sclera, a colour fault traced to the map, and 200 brow hairs that forced a fix to how morph targets are addressed.
tags: materials, renderer, assets
cover: /images/2026-12-14-lash-line-eyes-and-brows/morph-code.svg
---

The second half of 2026-12-14's skin audit was about the eyes. The pores, freckles, creases and colour by region are in [the previous post](/posts/2026-12-14-pores-freckles-and-creases/). This one covers the lashes (F7), the white of the eye (F8), a check of the eyes and of the shadows on the face (F10 and F11), and the brows (F12). The last step changed how a character's morph targets are addressed in the engine, because Mara's mesh passed 65,536 moved vertices.

The work is on `characters/measured-human`, merged to master on 2026-12-16 and not pushed. The character tool and the morph system are described in [the character tool](/posts/2026-12-02-character-tool/) and [the character panel and face](/posts/2026-12-02-character-panel-and-face/).

## A continuous dark lash line (F7)

### The problem

Next to a close crop of the reference photograph's eye, my lashes read as stuck on. They were thin black spikes with pale pink lid showing between their roots. There was no dark band along the upper lid, where the reference's roots, packed side by side, make one. The reference's lashes also carry small wet glints.

> **Background: what the lash line is.** At the distance of a portrait they do not read as hairs at the root. They read as one dark line along the lid's edge, and the individual lashes appear only toward their tips. The roots are close enough to hide the skin between them. A model that draws each lash as a thin separate tube, and leaves the lid pale, shows the gaps. The fix is partly in the geometry (thicker roots) and partly in the colour (a dark band painted into the skin under the roots).

### What I changed

A new tool, `character.photo.lashline`, does both.

- **The line.** The tool reads where each of the 268 lashes is rooted from the built mesh. Each lash is a three-sided tube, and the glTF export flips its uv v, so the root ring is at v = 1. Round the roots it darkens the local head colour map in a soft band: to 0.2 along the upper lids and 0.75 along the lower, over ±0.6 mm counted from 0.5 mm off the root (the root ring stands on the lid's edge). Neighbouring roots are about 0.4 mm apart, so the band joins into one line. It turns toward a dark brown and not black.
- **The lashes.** Each lash's rings are widened about their own centre, in place: ×1.9 at the root, falling to ×1 at 60 % of the length. The roots merge into a dark mass and the tips stay fine. The vertex count is the same, because the tool moves existing vertices and adds none. That matters, because the blink morph targets are stored per vertex index. A change in vertex count or order would break them. Widening the rings in place keeps every morph valid.
- **The glints.** Lash roughness goes from 0.35 to 0.25, so the lashes catch a little more of the light, as a wet surface does.

The map is marked, the original is kept, and the glTF is marked `lashesThickened`. The step runs after a re-join, in a fixed order with the others: wet, pores, freckles, lash line, detail mask, occlusion.

### Result

I checked eye close-ups, headless, in soft light and flash, and a close-up in the lookdev scene in the game: a continuous dark lash line, thick roots and small wet glints, with no mascara look at head distance.

Not done: 76 upper lashes per eye is fewer than a real lid has, which needs a rebuild of the mesh, and the reference's outward sweep and curl is not matched.

## The game was checking an old Mara

The in-game temporal check after F7 matched the one after F4 to the last digit, and its frame matched F4's to the pixel. That cannot happen when the face has changed.

The cause was the way the game finds its files. It reads `build/Release`'s copies of `Game/Assets`, `Demo` and the shaders. The build refreshes those copies only when the `CCHorror` executable relinks, and the last relink was F3's C++ change. So the in-game temporal and cost checks for F4, F5 and F6 had run against the old maps. The headless views, which read the source tree, were correct throughout.

I added `Scripts/Sync-BuildAssets.ps1`, which copies what differs, as the build does, and the temporal, cost, spike, clarity, camera-trace and ray-tracing scripts now call it first. I then redid the in-game checks with F4 to F7 all in:

- the temporal check passes, unchanged: flashes on moving pixels are 0.024 % and 0.007 % in the two sway cases and 0.218 % in the walk;
- the cost close up is 2.072 and 2.052 ms against 2.05 before F4, with a budget of 2.5, and the occlusion map now loads with no new warnings.


## The white of the eye (F8)

### The problem

The local eye map had two faults.

- **A flat half.** The nose-side half of each eye's white was flat white, with no veins or shading, and ended in a sharp edge in the map.
- **A seam.** A dark line ran from the pupil to the rim.

Against the reference photograph in flash, the white beside each iris read redness 4.3 and yellowness 3.6 on the nose side, where the photograph has 10.4 and 10.2. The temple side matched.

### Why the white went flat

> **Background: clipping and why detail goes with it.** A texture stores brightness in a fixed range. When a calculation pushes the value of a texel above the top of that range, the texel is clamped to the ceiling, and a run of texels that were different becomes a run of identical ones. The detail they carried, here the veins and the soft shading of the white, is gone, and the edge where clamping starts is a sharp line.
>
> A frequency split avoids the loss: the texture is divided into its blur, which carries the overall brightness and tint, and the detail left over (taken as a ratio to the blur), which carries veins and grain. The two can be corrected separately and put back together.

The photo match fits the white's brightness to the photograph as one smooth bend along the opening of the eye (`match.py`, `_eye_change`). On the nose side that bend ran to its limit of +0.6 stop, and the map's 0.92 ceiling flattened it. The bright half was clamped, and a seam is the sharp edge where the clamp starts.

The seam has a separate cause. The photograph's iris is unrolled round its pupil, so the two edges of the unrolled image meet along one line, and a dark row remains where they do not agree.

### What I changed

A new tool, `character.photo.sclera`, rebuilds the white from a frequency split.

- The local map's own brightness and tint stay at coarse scale. Its fit to the photograph was right there, and the white is bright to both corners.
- The painted map's detail finer than 10 texels (veins, shading) is put back over it as a ratio to its own blur.
- Bright texels ease toward the old ceiling instead of clipping at it.
- The nose side takes a warm tint, (1, 0.72, 0.62) normalised to keep luminance, with the hue kept under the ceiling. I first added warmth in L\*a\*b\*, but it had no headroom this near the top of the range and clipped back to grey.
- The seam's row is found and filled from the rows either side.
- The iris and the back of the globe are left as they were. The back once came out black, because the masked blur has nothing to read past the white; I fixed that before applying the tool.

The output is marked and the original is kept.

### Result

Measured in flash, beside the iris, against the reference photograph:

| | Reference photograph | Before | After |
|---|---|---|---|
| Nose side: L against the cheek | 0.70 | 0.65 | 0.60 |
| Nose side: redness / yellowness | 10.4 / 10.2 | 4.3 / 3.6 | 7.7 / 7.9 |
| Nose side: colour error (ΔE) | not applicable | 9.6 | 7.7 |
| Temple side: L against the cheek | 0.77 | 0.78 | 0.76 |
| Temple side: redness / yellowness | 5.5 / 4.9 | 6.5 / 5.4 | 6.5 / 5.5 |

In the game the map is cooked fresh with no warnings, and the flat white on the nose side is now a warm, shaded white. All 43 `test_photo_*` tests pass. The nose side stays a little dark (0.60 against 0.70) and a little less warm than the photograph. The plan's warm bleed from the lids is left to the lid shadow already in place.

## Eyes checked, and shadows traced to the colour map (F10 and F11)

### F10: no change needed

I measured the catchlights and the shade of the upper lid on the iris against the reference photograph, in flash, both eyes.

The upper lid's shade, the top of the iris against its bottom, was 0.54 and 0.55 in the photograph and 0.51 and 0.58 in the render. The catchlight core was 0.11 of the iris radius in both, and its edge about one pixel in both.

In the game the catchlight is a clean white spot. The lookdev scene's key light sits high, so its catchlight lands at the lid line and the lid cuts it flat. That comes from the light's placement, so I changed nothing.

### F11: the planned fix would have gone the wrong way

The plan called for a warm lift in the shadows. Before building it, I binned the face's skin by lightness and measured the colour of each bin in all three reference photographs and in my renders.

- In the photographs, darker skin is less saturated at about the same hue: chroma 26, then 20, then 15, at a hue of 48–54 degrees.
- In my renders, darker skin was more saturated and redder: chroma 27, then 29, then 22, with the hue going from 49 to 40 degrees.

A warm lift would have added to a fault that was already in that direction. I looked for the cause by switching off each suspect in turn.

Switching off the skin scatter, the per-channel softened normals and the ambient occlusion changed nothing (the occlusion by 0.1 to 0.4), and the tonemap already keeps the colour's channel ratios. One flat colour for the whole map behaved like the photographs: chroma 22 to 13 into shadow, hue −4 to −10 degrees, which is the scatter's red reach.

The shading was sound. The excess was in the colour map, because the darker places of the face are its saturated places, and shading them down kept the saturation. Region patches named two places: the upper lids at +5.3 redness and +3.2 yellowness against the photograph, and the inner sockets at +6.4 and +3.3. Both are an orange eyeshadow look that the photograph does not have.

I added a lid field to `character.photo.hue`: −8 redness and −4.5 yellowness over the upper lids and the inner sockets, placed from the pupils and the inner eye corners. After it the lid patches are +0.7 and +0.8, and the sockets +0.8 and −0.2. The other regions are unchanged. In the game the lids lose the orange look, with no warnings. The plan's side light through thin parts is already in place as shadow-map thickness through measured skin transmittance and as ray-traced thickness, so I added nothing for it. The cost is unchanged.

## Brows of single hairs (F12)

### The problem

At whole-head scale the brows matched the reference photograph (flash, front) in height, darkness and coverage. Their fine texture did not: 3.5 where the photograph's is 5.7. The photograph has individual hairs, and mine was a smooth smudge. The local head map holds the photograph's brows as a blurred dark band, and the built hairs lay over it in the same colour, dark on dark.

### What I changed

- **The brow band.** A new tool, `character.photo.brow_band`, lightens the band toward the skin round it. It works within 1.5–3.5 mm of the brow hairs' geometry and keeps 0.35 of the darkening. On its own the brow nearly vanished, because about 107 hairs a brow (83 traced from the photograph and 24 generated) were too few to carry it.
- **More hairs.** `brows.count` went from 24 to 200 generated hairs over the band, about 280 a brow. 320 measured the same as 200, because the generator places the extra hairs mostly in the outer half.
- **The rebuild.** Every painted map came out byte-identical, so the local maps stay valid. The new glTF lost three patches (crease occlusion, detail mask and lash roots), which I applied again.

![Fine texture of each brow](/images/2026-12-14-lash-line-eyes-and-brows/brow-chart.svg "Fine texture of each brow in flash, front view, for the reference photograph, before the change and after it. Both brows moved most of the way to the photograph.")

Per brow, right and left:

| | Reference photograph | Before | After |
|---|---|---|---|
| Fine texture | 5.6 / 5.9 | 3.5 / 3.6 | 4.5 / 5.2 |
| Darkest third against the skin | 0.56 / 0.57 | 0.53 / 0.53 | 0.63 / 0.60 |
| Height, in eye widths | 0.47 / 0.53 | 0.52 / 0.60 | 0.50 / 0.55 |

In soft light the texture went from 3.2 and 2.1 to 4.0 and 2.8. In the game the brows show individual hairs with skin between them.

### The morph code

The new hairs move with the face's morphs, so the number of morphed vertices rose to 67,885. `CharacterTests` then failed. Finding why needs a description of how the engine stores morph targets.

> **Background: morph target storage.** A morph target is a set of per-vertex offsets from the base mesh, with a matching change of normal. A pose is the weighted sum of the targets: the final position is the base position plus the sum of each target's weight times its offset. In a glTF file each target is a vertex attribute accessor with one entry per vertex it affects. Mara has 34 targets. A renderer can evaluate the sum in several places. Mine blends the weights on the CPU into one set of offsets for the object and applies them in the vertex shader.

My implementation keeps the blended offsets in the same structured buffer as the joint palette, appended after the joints. A palette entry is a 3×4 float matrix, 12 floats, and the morph code reuses that shape. One record holds two vertices, each with a position offset and a normal offset (3 + 3 floats). A second run of records holds the strains the morph produces at each vertex, four vertices to a record (3 floats each), negative where the skin is pressed together. The importer places the vertices that any morph moves first, so the vertex shader reads a record only when `vertexId` is below the moved count, and the vertices past it read nothing.

The shader needs two numbers for each object: how many vertices are moved, and where in the palette the records start, which is the joint count. They travel in one float in the object data, once for this frame and once for the last frame. The code was `count × 256 + joints`.

### The limit, and why it is 65,536

> **Background: what a float can hold exactly.** A 32-bit float has one sign bit, eight exponent bits and 23 stored mantissa bits, and the leading 1 is implied, so it holds a 24-bit integer exactly. Below 2^24 (16,777,216) every integer is representable. Above it the spacing between representable numbers is 2, then 4 above 2^25, and so on, so the lowest bits of an integer are rounded away.
>
> The number 65,536 is also the point at which 16-bit vertex indices run out, which is why it is a familiar threshold in graphics. In this case it came from somewhere else. The packed code was `count × 256 + joints`, so with the factor 256 the value reaches 2^24 at exactly 65,536 vertices.

The code had been written as the float's *value*. Below 65,536 moved vertices it was exact. Past that the lowest bits of the packed integer could no longer be stored, so the decoded count or joint count could be wrong. `CharacterTests` caught it.

The fix carries the integer as the float's *bits*. `PackMorphCode` adds the integer to the bit pattern of 1.0f (0x3F800000) and copies the result into a float, and the shader recovers it with `asuint(code) - 0x3F800000`. A float is only copied through the object data, never added or multiplied, so every bit survives.

- The offset by the bits of 1.0f keeps the result a normal float. Small bit patterns are denormals, and a CPU or GPU that flushes denormals to zero could read them as 0, which means no morphs.
- The limit is now 2^22 moved vertices. At the largest legal code, (2^22 − 1) × 256 + 255 = 0x3FFFFFFF, the sum is 0x7F7FFFFF, the largest finite float. One more vertex would carry into the infinity pattern.
- Past that limit the object is drawn unmorphed, and never decoded wrongly. 0.0f still means none.

`CharacterTests` gained cases for exactness at 65,535, 65,536, 67,885 and 2^22 − 1, and for the safe behaviour past the limit. Two independent reviews, of the encode and decode and of every consumer of the code, found no defect beyond a stale line in `Docs/DeveloperAPI.md`, which I fixed.

![The morph code before and after](/images/2026-12-14-lash-line-eyes-and-brows/morph-code.svg "The count of morphed vertices times 256 stops being exact as a float value at 2^24. Carrying the integer as the float's bits, offset by 1.0f, removes that limit.")

### Verification

- Release build: `CharacterTests` and the other character, asset and animation tests pass, and all 47 `test_photo_*` tests pass.
- An open-jaw, raised-brow expression renders correctly in the game: the morphs decode on the GPU and the new hairs rise with the brows.
- Flashes on moving pixels are 0.030 % in the native sway case (0.024 % before), 0.013 % in the sway_67 case (0.007 %) and 0.219 % in the native walk (0.218 %). Cost is 2.085 and 2.072 ms against 2.072 and 2.052 before, with a budget of 2.5 ms.

## Open issues

- The brows are a little lighter than the photograph's, at 0.60–0.63 for the darkest third where the photograph has 0.56. The inner brow's upright hairs are the sparse part.
- In the open-jaw test the teeth read yellow-brown and gappy. They are a separate mesh that this step did not touch, and I had not traced the cause when I wrote the entry.
