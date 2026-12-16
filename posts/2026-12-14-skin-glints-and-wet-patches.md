---
title: Skin glints from a bumpy height field, wet patches and a detail mask for the lids
date: 2026-12-14
order: 1
summary: The skin's sheen became a field of small glints, wet patches broke up its uniform gloss, a detail mask stopped the lids and brows crazing, and a capture bug that voided the temporal checks was fixed.
tags: materials, renderer, tools
cover: /images/2026-12-14-skin-glints-and-wet-patches/glint-facets.svg
---

On 2026-12-14 I decided to stop working on the shape of Mara's face. The shape had been fitted, refitted and measured many times, and what separated her from the reference photographs was now fine detail. I wanted photographic skin detail and renderer upgrades, compared with the reference at each step. I went through five areas of the renderer and the asset tools: the skin's micro-detail, its response to light, the eyes, the fine colour and the renderer's gaps. The audit ranked twelve items, F1 to F12. The sign that made her look like a doll most often was a smooth sheen where a photographed face has sparkles.

This post covers the first three items and a bug I found on the way. F1 turns the skin's sheen into glints. F2 adds wet patches. F3 adds a mask so that the skin's tiled detail does not craze the lids and brows. The bug was in the capture code, and it had made the temporal checks meaningless. The earlier post on [moving skin maps between two heads](/posts/2026-12-13-good-skin-back/) describes the state of the skin the day before. The character tool and the skin shading are in [the first post of this track](/posts/2026-12-02-character-tool/). All of the work is on the branch `characters/measured-human`.

## The sheen breaks into glints

### The problem

On Mara's cheek, a light caught a smooth satin band. In the reference portrait, a lit cheek is a field of tiny sparkles. I measured both at zoom 4. The luma band for detail between 0.1 and 0.25 mm was 0.006 under the flash against 0.018 in the reference. The highlight's peak over the cheek's median was +9 L against +20 to +23. Three of the five audits named this as the biggest sign that the skin was artificial.

### How specular reflection from rough skin works

> **Background: microfacets, roughness and slope variance.** A rough surface reflects light as if it were made of very small mirrors, called microfacets, each facing its own direction. For a given light and viewer, a facet reflects toward the viewer only if its normal equals the half vector `h`, the direction halfway between the light and the viewer. The share of facets with that normal is given by a normal distribution function. The one my engine uses is GGX. Its width is set by a roughness value `alpha`, which is in effect the spread of the facets' slopes: a low alpha means almost all facets face the same way, and a high alpha spreads them.
>
> A renderer rarely has the facets. A texture's normal map holds one normal per texel, and the shader evaluates the distribution for that normal. The facets finer than a texel are represented only by `alpha`. That is correct when a pixel covers many facets, because the pixel's average is smooth. It is wrong when the camera is close enough that single facets are larger than a pixel. A real face then shows individual sparkles, called glints, each from one facet that happens to face `h`.
>
> The same idea gives the rule for fading detail out. When bumps become smaller than a pixel they cannot be drawn, but their slopes still spread the reflected light. Their slope variance should be added to the roughness: `alpha' = sqrt(alpha² + variance)`. Dropping them without this makes a surface that is too smooth and that shimmers as the detail comes in and out.

Skin gives a texel of about 0.1 mm on my head map, and the microstructure that makes glints is finer than that: the furrows and plateaus between pores. No map I keep resolves it.

![A rough profile with a few flat facets marked, a light ray hitting one and reflecting to the viewer](/images/2026-12-14-skin-glints-and-wet-patches/glint-facets.svg "Only the facets whose normal equals the half vector (dashed) send light to the viewer. Each one is a glint.")

### How I implemented it

My skin already had two specular lobes: a broad one at the skin's roughness, and a tight lobe for the oil and sweat film on top of it. The film lobe is held back in pores and creases by the cavity map. I changed three things in `Skin.hlsli` and `Character.hlsli`.

- **The film lobe reads its own normal.** Its normal is tilted by the slope of a bumpy height field. The height field is value noise in the map's UV, in two octaves, with bumps of about 0.14 mm and 0.35 mm. The bumps are elongated by 1.5 along the map's u, because the film pools along fine lines. The cavity map holds the tilt to the plateaus. Diffuse light and the broad lobe keep the mapped normal, so the soft diffuse that I had set the day before is not touched.
- **The film has 40 % of the specular energy.** It had 20 %. The broad lobe has the rest, so the total is unchanged. At 20 % the glints were too faint to see.
- **Distance.** The glints are drawn at full strength up to 0.58 noise cells per pixel and fade to zero at 1.25. As they fade, a tenth of their slope variance is added to the film lobe's width, following the rule above. At a share of 0.4 the whole-head view lost the dewy forehead and nose sheen of the reference. At 0 the skin read oily.

The first form tilted the normal by the noise value itself. It drew the glints along the noise's contour lines, as long white squiggles, like tinsel. The reason is that a highlight appears wherever the tilt matches what the light needs, and in a smooth noise field the set of points where a value equals a given number is a curve. Taking the slope of a height field instead gives at most one small glint per bump, on the flank that faces the light. These are dots, which is what the photograph shows.

There are no new textures and no new passes. The cost is four hashes per octave, on skin pixels only.

### Results

I measured the cheek at zoom 4 with the views tool, in a soft light, a flash and a raking light.

- Under the raking light, the 0.1 to 0.25 mm band went from 0.0113 to 0.0237, and the peak over the median from +10.6 to +19.6 L. The reference portrait has 0.0178 and +20.
- Under the front flash the band went from 0.0062 to 0.0078.
- Under the soft light nothing changed. A large source washes the glints out, which is correct.
- The cheek's mean brightness is unchanged in every light, and on 18 whole-head views the mean change is under 0.3 of 255.

![A bar chart of the cheek detail band before and after the glints, against the reference portrait](/images/2026-12-14-skin-glints-and-wet-patches/glint-band.svg "The luma band for detail from 0.1 to 0.25 mm on the cheek, in a raking light and a flash. The raking light now matches the reference portrait. The flash is still far below it.")

The flash is still far from the reference, which I note in the open items. The close-up cost at 1440p was 2.09 and 2.05 ms without the glints and 2.04 and 2.06 ms with them, in two pairs on a quiet GPU. That is nothing measurable, against a budget of 2.5 ms.

## The temporal checks compared frames half a second apart

While I checked the glints in motion, my temporal check script failed all three of its cases, with or without the change. A check of Mara's sway kept 0.63 of the raw flashes, against 0.006 on 2026-12-10. Her raw frames showed a figure-8 of about ±13 px at the head, with a period of 8 frames, which is a 7.5 Hz shake. It was plainly visible against the door frame behind her.

I first suspected her pose. I sampled it in Python from the glTF and logged the engine's own palette at every step. The head moved a smooth 1 to 2 mm a step. Stopped, or playing at speed 0, she stood still. The log held the clue: a run told to stop after 275 frames said it was exiting after 958 frames.

> **Background: why capture timing matters for temporal checks.** A temporal check measures how much a pixel changes from one rendered frame to the next, and how much of that change is flicker. It assumes consecutive frames are one frame time apart. If a capture is slower than the frame, frames are skipped, and any animation is sampled more coarsely than it plays. A smooth motion sampled too coarsely looks like a jump or an oscillation, which is aliasing. The resolve's history is then compared across a gap that is not one frame.

The cause was in a change from 2026-12-10, after the last passing check. Automation captures write their PNG on a worker thread. A capture sequence asks for its next frame only when the last one is written, and a 2560 by 1440 PNG takes about 30 frames. The frames of a sequence were therefore about half a second apart. Her idle clip lasts 4 s, so sampled every 0.5 s it gives 8 samples per period. Shown at 60 frames per second, 8 frames last 0.133 s, which is the 7.5 Hz shake. The resolve's history was compared across the gaps and reported as flicker.

A sequence now writes its frames inside the frame, as before. A single screenshot still writes on a worker. The same 24-frame capture exits at 275 frames, and her head drifts from 100 to 107 px smoothly. The temporal check passes all three cases:

- the sway has 0.025 % flashes at native resolution and 0.008 % at 67 % resolution, with a lag of 0;
- the slow walk up to her has 0.217 %, against 0.239 % on 2026-12-10.

With and without the glints, the numbers are the same: 0.025 % against 0.025 % for the sway at native resolution, and 0.216 % against 0.217 % for the walk. Every temporal, flicker or motion number taken with `--capture-count` between 2026-12-10 16:38 and this fix is void.

## Wet patches on the skin (F2)

### The problem

In the reference, the sheen sits in uneven patches: on the cheek apples beside the nose, the bridge and tip of the nose, the middle of the forehead, the philtrum and the chin. Each patch has a ragged edge and drier skin between. Mine came from smooth shapes, so a lit cheek read as one even satin band.

### How it works in general

> **Background: wetness and roughness.** Skin is covered by a thin film of sweat and sebum that is not uniform. Where the film is thicker, the surface is smoother at the scale of light: there are fewer microfacets facing away from the mean, so the roughness drops and the specular peak is higher and narrower. The diffuse colour of wet skin is a little darker as well. A real face therefore has a map of wetness over it, not one roughness. A renderer can store that map in the roughness and a specular intensity channel, and author it from noise masked by the zones where oil collects.

### How I implemented it

A new tool, `character.photo.wet`, runs last on the finished head map. That map holds the cavity, roughness, shine and scatter in its four channels. The tool reads where each texel sits on the head mesh and the face report's landmarks, and builds zones for the cheek apples, the nose, the forehead's middle, the philtrum and the chin. Inside the zones, noise at about 7 mm and 2.5 mm, cut by a soft threshold, makes the patches. The middle of a zone is mostly wet with dry islands. Its edge has a few scattered patches. Sides that do not face forward, such as the ears and the sides of the jaw, are left out.

Where it is wet, roughness drops by up to 0.2 times the strength, and the shine channel rises by up to 70 %. The lips are glossy already and are left alone. Mara uses a strength of 1.6, which touches 1.7 % of the map with a mean wetness of 0.45. The tool marks its output and refuses to run on a marked map, so patches never stack. The map it started from is kept, and I rerun the tool from that file when I need to. It changes only the texture, so it has no GPU cost.

I compared strengths of 0, 1.0 and 1.6 from the front, against the reference. Under the flash and the raking light, the cheek apples and the nose's bridge now catch light in irregular patches. In soft light the change is small, as it is in the photograph. The whole-head change is small as well: front flash p99 1.0 of 255 and soft light 1.7 of 255. `tests/test_photo_wet.py` passes: wet skin gets smoother and shinier, the lips and the dry skin are untouched, and the noise is repeatable.

## A mask for the tiled skin detail (F3)

### The problem

The skin has a tiled crepe relief, a net of furrows 1 to 2 mm across with pores where they meet. It suits the cheeks and the forehead. Under a raking light it turned the skin of the brows, and of the lids, into a cracked grey glaze. In photographs that skin is thin and smooth.

### How a detail normal works

> **Background: detail normals.** A base normal map has a limited resolution, so surfaces get a second, small normal map that tiles many times over the surface, and its slopes are added to the base normal. This gives close-up detail that is much finer than the base texels at the cost of one more texture read. The tile has the same strength everywhere, because it comes from one texture. Where the real surface has less fine relief, such as thin eyelid skin, the tile is wrong. The standard answer is a mask map over the base UV that scales the tile's contribution per texel.

### How I implemented it

Skin materials now carry a one-channel detail mask over the base UV. It holds the share of the tiled detail that each texel keeps.

- **Storage.** In glTF it is the material extra `detailMask`, which the importer reads and the mesh cache stores. Skin has no material layers in the engine, so its first-layer height slot holds the mask, as its first-layer normal slot already holds the wrinkle map. Maps that stay on my PC can override it.
- **Use.** `SurfaceSample.hlsli` scales the tile's slope by the mask:

  ```hlsl
  taps.normal = underFilm + (taps.normal - underFilm) * mask;
  ```

  With no mask the fallback is white, so nothing changes for other materials.
- **Authoring.** `character.photo.detail_mask` writes Mara's mask from the face report's landmarks. The lids keep 0.25, in an ellipse round each eye that is taller above. The brows keep 0.4, in a band above each eye. The edges are 4 mm wide. 2.8 % of the map is lowered. The mask is built from geometry and not from photographs, so it is committed with the asset.

I rendered the brow and lid at zoom 3 under a raking light and a flash, and compared three versions: before, with the mask and with no tile at all. With the mask, the brow skin matches the render with no tile, and the forehead keeps its texture: the fine-relief standard deviation is 10.39 with and without the mask. In the game, at 1440p in the hallway, the mask loads as BC4 at 10 KiB with no warnings. The tests that cover the importer, the mesh cache, the shaders, the character and the asset validation pass.

The cost, close up with two pairs on a quiet GPU, is 2.054 and 2.052 ms before and 2.056 and 2.062 ms after: about +0.01 ms for one BC4 read per skin pixel, against a budget of 2.5 ms.

## Open items

- The glints match the reference under a raking light but not under the flash, where the band is 0.0078 against 0.018.
- F4 is the pore layout and colour, with jitter, clusters and funnels and less orange, and removing the 2 to 6 mm mottle.
- F5 is a freckle constellation. After those come the eyes (the lashes, the sclera and the catchlights) and a warm lift in the shadows.
- The wet pass works on a local map that is not committed, so after a re-join or a restore I have to run it again.
