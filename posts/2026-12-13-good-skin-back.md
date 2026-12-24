---
title: Moving skin maps between two heads, and tracing a neck streak
date: 2026-12-13
order: 2
summary: Skin maps moved onto a rebuilt head through a shared UV layout, then a thin pale line on the neck traced to false slopes and a shadow-softness limit.
topics: faces, materials
cover: /images/2026-12-13-good-skin-back/cover.jpg
---

Mara's rebuilt head had an even skin tone and a better sculpt, but it looked flatter than the render of two days earlier. That render had a patchy sheen, freckles, a flush on the cheeks, dark brows and pink lips. I kept the new head and brought the old look back onto it. That meant moving texture maps between two heads whose shapes differed, and it exposed faults that the better skin made visible. The most stubborn was a thin pale line along the neck, which had three separate causes. The [earlier posts](/posts/2026-12-02-character-tool/) describe the character tool and how skin is shaded.

The pictures here use the painted version of her skin.

> **In short**
>
> - **Goal:** put the old head's skin detail, sheen, brows and lips onto the new head, and remove the faults that appeared.
> - **Approach:** match texels between the two heads by nearest surface, trust the old map only where the heads agree, and blend by feature size in a perceptual colour space.
> - **What worked:** the transfer, a border-aware slope calculation for normal maps, and a wider soft-shadow limit.
> - **What did not:** removing one suspected cause at a time did not clear the neck line, because there were three.
> - **Result:** the neck streak is much fainter and the pore colour survives skin scattering. A faint streak remains seen from below under a soft key light.

![Six views of the head under a soft key, before and after](/images/2026-12-13-good-skin-back/turnaround-soft.jpg "Six views under a soft key light, with painted maps, before (top) and after (bottom).")

![A four-step diagram from a texel of the new map to a texel of the old map](/images/2026-12-13-good-skin-back/uv-transfer.svg "The restore finds each new texel's source by nearest surface, then trusts it only where the heads agree.")

## Moving maps between two heads

The old maps were made for the old head. Since then the cheekbones, the jaw and the overall scale had moved, so I could not copy the files: a texel on the old cheekbone could now lie beside the new one.

> **Background: UV layouts.** A UV map flattens a 3D mesh onto a 2D image. Each vertex has a (u, v) coordinate, and each texel of a texture belongs to a point on the surface. Two meshes unwrapped to the same layout have the same (u, v) at the same place, such as the left nostril, even when their shapes differ. That does not make a transfer exact. If a cheek moved 3 mm, a freckle at the old cheek's (u, v) belongs at the new cheek's (u, v), but the shading baked around it, and any detail baked into a normal map, was made for the old surface.

A transfer needs to know which old texel matches each new one, and where the old texel can be trusted at all. My tool does it in four steps.

1. **Fit the heads.** Vertices with the same (u, v) on both heads form pairs. One scale and offset, found by least squares, takes the old head onto the new one:

   ```text
   s = sum(Qc . Pc) / sum(Qc . Qc)        offset = mean(P) - s * mean(Q)
   ```

   `P` are the new head's points, `Q` the old head's, and `Pc` and `Qc` the same points with their means removed. The fit recovers the head scale of 1.121 that I had applied earlier.
2. **Match by surface.** For each new texel I take its point on the new head and find the nearest point on the old head after the fit. That point's texel in the old map is the match. The match is by nearest surface, not by the same (u, v), because the shape moved while the layout stayed.
3. **Decide where the old map is trusted.** The old maps came from photographs that saw the skin from one side. I trust a texel only where the photograph saw the skin squarely, the two heads agree within 2 mm, and the warp neither folds nor stretches. Islands of trust under 150 mm² are dropped, and trust is cleared 2.3 mm round warp folds, which removed a ring at the outer eye corner.
4. **Blend by feature size, in CIELAB**, a colour space where equal steps look about equally different. Features larger than about 4 mm keep the new head's even tone. Smaller ones, the freckles, mottle and pores, come from the old map. The old flush comes as colour only, at 12 mm and capped at 3 units. For sheen I take the old roughness shifted 0.18 rougher, and the lips keep 0.6 of their roughness so that they stay glossy.

The tool marks the maps it writes and refuses to process one twice, so its bands never stack. The first restore did stack a second, paler brow above her own. The darkening now strengthens only features of the new map, found where lightness is at least 1.5 below the surround, and its colour is scaled down with it so that a darkened brow does not turn red.

## False slopes along UV borders

Under a low key light, a pale line ran along Mara's neck where the head meets the body. I ruled out causes one at a time in copies of the asset folder: flat normal maps, flat wrinkle and detail maps, no cavity map, and marker colours on the neck strip and the body. Positions and vertex normals along the join agreed exactly. Two causes were left.

The first was in the restore. It had taken the old roughness down to the join: 0.76 against the body's 0.90. Its changes now fade out within 4 to 16 mm of the head mesh's open edge, and the stored values at the join are 230 against 230.

The second was in the normal maps.

> **Background: a normal map from a height field.** A normal map stores the surface direction at each texel. When fine relief exists as a height field, such as pores, the slope in each direction is the height difference between neighbouring texels divided by the distance between them on the surface. The normal is `(-du, -dv, 1)`, normalised and stored as colour. A texture has islands, the parts of the UV map where the mesh has surface. Around each island a margin is filled by copying the nearest surface values outward, so that filtering does not pull in empty colour. Margin texels carry copied positions, so neighbours in the margin are about zero apart.

My normal maps divide the height difference by the difference of the baked positions. At an island's border one neighbour is in the margin or in the empty map, so the spacing is wrong and the slope is wrong. The result was a band of false slopes along the border of every skin normal map, and fainter ones in earlier builds.

A neighbour now counts only if its spacing to the centre texel is like the local texel size, between one third and three times it. Where only one side counts, the slope is the one-sided difference toward it. Where neither counts, the slope is 0. Inside the islands the result is the same as before, which a test checks against numpy's central difference. The body normal's edge row, measured as deviation from flat, went from 24 against a noise of 5 to 2.

The photograph-based head normal had its own rim, 23 against 10 inside, because its island ends about 5 texels before the painted map's. The restore now pulls the last 4 texels of either island toward the painted normal, and the rim is 10.

A faint streak was still there, and the last cause lay in the shadows.

## The shadow's soft-edge limit

![The neck join at 2.5 times zoom, before and after](/images/2026-12-13-good-skin-back/neck-join.jpg "The neck under a soft key at 2.5 times zoom, before (left) and after (right). The streak along the join is fainter.")

With every normal map flattened, a thin bright line remained. The shadow debug view showed a hard, stepped edge in exactly that place, and setting shadow strength to 0, or turning off the close-up shadow faces, removed it. The jaw throws its shadow on the neck through the lamp's close-up shadow face, and the soft edge of that shadow was wrong.

> **Background: contact-hardening shadows.** A shadow's edge is soft because the light has a size, so a point in the penumbra sees only part of it. By similar triangles,
>
> `penumbra = lightRadius * (receiver - blocker) / blocker`
>
> where `blocker` is the distance from the light to the object casting the shadow and `receiver` the distance to the surface receiving it. A shadow near its caster is sharp, and one far from it is wide. In a shadow map a blocker search averages the depth of nearby texels in front of the point to find `blocker`, and the penumbra in texels becomes the filter radius. That radius is clamped to a limit, and the same limit sizes the blocker search. A shadow whose real penumbra is wider than the limit comes out too sharp, and a blocker beyond the search is never found, so the point is called lit.

For close-ups the engine fits an extra shadow face to the head, with texels of about 0.1 mm. The jaw's shadow on the neck from the 0.4 m key should have a penumbra of about 2 cm, which is 200 of those texels. The limit grew with the texel count only up to 3 times its base, so the penumbra was held to a few millimetres. The blocker search, sharing the limit, was too short to reach the jaw, found no blocker, and called the skin beside the shadow lit. That gave a hard stepped edge with a pale line along it.

The limit now grows to 12 times with the same tap count, so I expected the cost to be unchanged. I could not measure it that day, because another program was using the GPU. The jaw's shadow on the neck is softer, the ear bowl a little lighter, and the head, eyes and nose barely change.

## Pore colour through skin scattering

One more fault came from measuring a close cheek view against the close reference portrait. Her detail between 0.1 and 0.25 mm was half of the photograph's, and pores deeper than 6 % were missing. Part of the cause was the engine's skin scatter pass, which blurs diffuse light with a profile wider for red. Light does scatter under skin, but pigment does not: a freckle is melanin near the surface and stays sharp. The pass blurs the light with the albedo already multiplied in, so it blurs the colour detail too. With the blur off, that band of the cheek's luma nearly doubled, from 0.0086 to 0.0158, and pores deeper than 6 % went from 0 to 6.6 per cm².

The exact cure is to blur the light and multiply by the albedo afterwards. My forward pass has no albedo target, so I put the detail back instead. The horizontal pass measures each skin pixel's diffuse luminance against its mean over 0.3 mm, as a ratio limited to plus or minus 0.3, and stores it in its alpha channel. The vertical pass scales the blurred light by `1 + gain * ratio`, with gains of 0.5, 0.7 and 0.8 from red to blue so that red gets the least detail back. Where 0.3 mm is under a pixel the pass does nothing, so there is no work at a distance, and where the blur reaches under four times 0.3 mm it fades out, because restoring detail there sharpened the skin.

## Results

The skin and tone gates pass. The full build has 149,916 triangles against a budget of 150,000. Close-up cost at 1440p is 2.05 ms against a budget of 2.5 ms. At 3 m it is about 0.62 ms in quiet frames, 0.02 ms over a 0.6 ms budget; both runs shared the GPU.

On the painted maps the cheek's 0.1 to 0.25 mm band went from 0.0086 to 0.0169 against the photograph's 0.0185, and pores deeper than 3 % per cm² from 10 to 27 against 21. I also added a measured shift to the lip colour, a hairline measured on two photographs, and a finer micro-normal of furrows 1.4 mm across.

Mara's look from every angle is not reached. A faint pale streak remains under the jaw, seen from below under a soft key, and it is gone under a raking light. An orange mottle 1 to 3 mm wide remains in the trusted region, which is the old photograph's grain. The next post, on [the skin's glints and wet patches](/posts/2026-12-14-skin-glints-and-wet-patches/), takes up the missing texture.
