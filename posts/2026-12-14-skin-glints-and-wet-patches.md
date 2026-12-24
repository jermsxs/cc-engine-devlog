---
title: Skin glints, wet patches, and a capture bug that voided checks
date: 2026-12-14
order: 1
summary: Mara's smooth skin sheen became a field of small glints with wet patches, and a timing bug that made the temporal checks meaningless was fixed.
topics: faces, materials
cover: /images/2026-12-14-skin-glints-and-wet-patches/glint-facets.svg
---

I had stopped working on the shape of Mara's face. It had been fitted, refitted and measured many times, and what separated her from the reference photographs was now fine detail. I went through the skin's micro-detail, its response to light, the eyes, the fine colour and the renderer's gaps, and ranked what to do. The fault that made her look like a doll most often was a smooth sheen where a photographed face has sparkles.

This post covers the first three fixes: a sheen made of glints, wet patches that break up an even gloss, and a mask that stops the skin's tiled detail from crazing the lids and brows. It also covers a bug in the capture code that had made my temporal checks meaningless. The skin before this work is described in [moving skin maps between two heads](/posts/2026-12-13-good-skin-back/), and the skin shading in [the character tool post](/posts/2026-12-02-character-tool/).

> **In short**
>
> - **Goal:** replace a smooth satin sheen on the skin with the sparkles and uneven wetness of a photographed face.
> - **Approach:** tilt the oil-film highlight by the slope of a bumpy height field, add wet patches from noise masked to the zones where oil collects, and mask the tiled detail on thin skin.
> - **What worked:** taking the slope of a height field, which gives dots; using the noise value itself drew tinsel.
> - **What did not:** a capture change had spaced frames half a second apart, so every temporal number in between was void.
> - **Result:** under a raking light the cheek's fine-detail band rose from 0.0113 to 0.0237 against 0.0178 in the reference portrait, at no measurable cost.

![A rough profile with a few flat facets marked, a light ray hitting one and reflecting to the viewer](/images/2026-12-14-skin-glints-and-wet-patches/glint-facets.svg "Only the facets whose normal equals the half vector (dashed) send light to the viewer. Each one is a glint.")

## Why skin sparkles

On Mara's cheek a light caught a smooth satin band. In the reference portrait a lit cheek is a field of tiny sparkles. At zoom 4 the luma band for detail between 0.1 and 0.25 mm was 0.006 under the flash against 0.018 in the reference, and the highlight's peak over the cheek's median was +9 L against +20 to +23.

> **Background: microfacets, roughness and slope variance.** A rough surface reflects light as if made of very small mirrors called microfacets, each facing its own direction. For a given light and viewer, a facet reflects toward the viewer only if its normal equals the half vector, the direction halfway between the light and the viewer. The share of such facets is given by a normal distribution function; mine is GGX, whose width is set by a roughness value, in effect the spread of the facets' slopes.
>
> A renderer rarely has the facets. A normal map holds one normal per texel, and facets finer than a texel are represented only by roughness. That is right when a pixel covers many facets, because the average is smooth. It is wrong when the camera is close enough that single facets are larger than a pixel: a real face then shows individual sparkles, called glints, each from one facet that faces the half vector. The same idea gives the rule for fading detail out. Bumps too small to draw still spread the light, so their slope variance is added to the roughness: `alpha' = sqrt(alpha² + variance)`.

My head map has a texel of about 0.1 mm, and the microstructure that makes glints, the furrows and plateaus between pores, is finer than that. No map I keep resolves it, so the glints have to be synthesised.

## Building the glints

My skin already had two specular lobes: a broad one at the skin's roughness, and a tight one for the oil and sweat film, held back in pores and creases by the cavity map. I changed three things.

- **The film lobe reads its own normal**, tilted by the slope of a bumpy height field: value noise in the map's UV, in two octaves, with bumps of about 0.14 mm and 0.35 mm, elongated by 1.5 along u because the film pools along fine lines. Diffuse light and the broad lobe keep the mapped normal.
- **The film gets 40 % of the specular energy**, up from 20 %, and the broad lobe the rest, so the total is unchanged. At 20 % the glints were too faint to see.
- **Distance.** The glints are at full strength up to 0.58 noise cells per pixel and fade to zero at 1.25. As they fade, a tenth of their slope variance is added to the film lobe's width, following the rule above. At a share of 0.4 the whole-head view lost the dewy forehead and nose sheen of the reference. At 0 the skin read oily.

My first version tilted the normal by the noise value itself. It drew the glints along the noise's contour lines as long white squiggles, like tinsel. A highlight appears wherever the tilt matches what the light needs, and in a smooth noise field the set of points where a value equals a given number is a curve. Taking the slope of a height field gives at most one small glint per bump, on the flank facing the light. Those are dots, which is what the photograph shows.

There are no new textures or passes. The cost is four hashes per octave, on skin pixels only.

![A bar chart of the cheek detail band before and after the glints, against the reference portrait](/images/2026-12-14-skin-glints-and-wet-patches/glint-band.svg "The luma band for detail from 0.1 to 0.25 mm on the cheek. The raking light now matches the reference portrait; the flash is still far below it.")

At zoom 4 under a raking light the band went from 0.0113 to 0.0237 and the peak over the median from +10.6 to +19.6 L, against 0.0178 and +20 in the reference. Under the front flash the band went from 0.0062 to 0.0078, still far below 0.018. Under soft light nothing changed, which is correct: a large source washes glints out. The cheek's mean brightness is unchanged in every light. Close-up cost at 1440p was 2.09 and 2.05 ms without the glints and 2.04 and 2.06 ms with them, against a budget of 2.5 ms.

## Temporal checks that compared frames half a second apart

While checking the glints in motion, my temporal check failed all three cases, with or without the change. A check of Mara's sway kept 0.63 of the raw flashes against 0.006 four days earlier. Her raw frames showed a figure-8 of about ±13 px at the head with a period of 8 frames, a 7.5 Hz shake, plainly visible against the door frame behind her.

I suspected her pose first. I sampled it in Python from the glTF and logged the engine's own joint palette at every step. The head moved a smooth 1 to 2 mm a step, and stopped, she stood still. The log held the clue: a run told to stop after 275 frames said it was exiting after 958 frames.

> **Background: why capture timing matters for temporal checks.** A temporal check measures how much a pixel changes from one frame to the next and how much of that is flicker. It assumes consecutive frames are one frame time apart. If a capture is slower than the frame, frames are skipped and animation is sampled more coarsely than it plays. A smooth motion sampled too coarsely looks like a jump or an oscillation, which is aliasing, and the resolve's history is compared across a gap that is not one frame.

A change four days earlier had moved PNG writing to a worker thread. A capture sequence asks for its next frame only when the last one is written, and a 2560 by 1440 PNG takes about 30 frames, so frames were about half a second apart. Her idle clip lasts 4 s, so it was sampled 8 times per period. Played at 60 frames per second, 8 frames last 0.133 s: the 7.5 Hz shake. The resolve's history was compared across the gaps and reported as flicker.

A sequence now writes its frames inside the frame again, and a single screenshot still writes on a worker. The same 24-frame capture exits at 275 frames, and her head drifts from 100 to 107 px smoothly. The temporal check passes all three cases: the sway has 0.025 % flashes at native resolution and 0.008 % at 67 % resolution with no lag, and the slow walk up to her 0.217 %, against 0.239 % before the capture change. With and without the glints the numbers match. Every temporal or flicker number taken in between is void.

## Wet patches

In the reference the sheen sits in uneven patches: the cheek apples beside the nose, the bridge and tip of the nose, the middle of the forehead, the philtrum and the chin, each with a ragged edge and drier skin between. Mine came from smooth shapes, so a lit cheek read as one even satin band.

> **Background: wetness and roughness.** Skin carries a thin film of sweat and sebum that is not uniform. Where the film is thicker, the surface is smoother at the scale of light, so roughness drops and the specular peak gets higher and narrower. Wet skin is also a little darker in diffuse colour. A real face therefore has a map of wetness, not one roughness.

A tool runs last on the finished head map, which holds cavity, roughness, shine and scatter in its four channels. It builds zones from the face landmarks and cuts noise at about 7 mm and 2.5 mm with a soft threshold to make patches: mostly wet in the middle of a zone with dry islands, and scattered patches at its edge. Ears and the sides of the jaw are left out. Where it is wet, roughness drops by up to 0.2 times the strength and shine rises by up to 70 %. Mara uses a strength of 1.6, which touches 1.7 % of the map. The lips are left alone. The tool marks its output and refuses a marked map, so patches never stack, and it changes only a texture, so it has no GPU cost. Under flash and raking light the cheek apples and the nose's bridge now catch light in irregular patches; in soft light the change is small, as in the photograph.

## A mask for the tiled detail

The skin has a tiled crepe relief, a net of furrows 1 to 2 mm across with pores where they meet. It suits the cheeks and forehead, but under a raking light it turned the skin of the brows and lids into a cracked grey glaze. In photographs that skin is thin and smooth.

> **Background: detail normals.** A base normal map has limited resolution, so surfaces get a second, small normal map that tiles many times, its slopes added to the base normal. That gives fine close-up detail for one more texture read, but the tile is equally strong everywhere. Where the real surface has less relief, such as thin eyelid skin, a mask map over the base UV scales the tile per texel.

Skin materials now carry a one-channel mask, stored as BC4 at 10 KiB, that scales the tile's slope. With no mask the fallback is white, so other materials are unaffected. Mara's mask is written from the landmarks: lids keep 0.25 in an ellipse round each eye, taller above, and brows keep 0.4 in a band above each eye, with 4 mm edges. 2.8 % of the map is lowered. With the mask, the brow skin matches a render with no tile at all, and the forehead keeps its texture: the fine-relief deviation is 10.39 with and without the mask. The cost is about +0.01 ms for one BC4 read per skin pixel.

## Results

- **Glints** match the reference under a raking light and are still too weak under the flash, where the band is 0.0078 against 0.018.
- **Wet patches** break up the satin band; the whole-head change is small, 1.0 of 255 under front flash and 1.7 under soft light.
- **Lids and brows** are smooth again while the forehead keeps its crepe.
- **Temporal checks** are valid again, and they pass.

The wet step works on a local map that stays on my PC, so after a re-join or a restore I have to run it again.
