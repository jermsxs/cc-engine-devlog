---
title: Moving skin maps between two heads, false normal slopes and a neck shadow limit
date: 2026-12-13
order: 2
summary: I moved the best skin maps onto Mara's current head through a shared UV layout, removed false normal-map slopes at UV borders, kept pore colour through scattering and traced a neck streak to a shadow limit.
tags: materials, shadows, tools
cover: /images/2026-12-13-good-skin-back/cover.jpg
---

By 2026-12-13, my character Mara had a rebuilt head with an even skin tone and a better sculpt, but it looked flatter than the render of 2026-12-11. That render had a patchy sheen, freckles, a flush on the cheeks, dark brows and pink lips. The [earlier posts](/posts/2026-12-02-character-tool/) describe the character tool and how skin is shaded.

I decided to keep the new head and bring the good look back onto it, and to fix the faults that the better skin showed. This post covers four things: how I moved maps from one head to another, a band of false slopes along the borders of the skin's normal maps, a change that keeps pore colour from being blurred away by skin scattering, and a pale neck streak that I traced to a limit in the shadow code. A list of smaller fixes follows. All of it is on the branch `characters/measured-human`. The pictures use the painted maps of the committed build. The maps made from the reference photographs stay on my PC, and no picture here uses them.

## Moving maps between two heads

### The problem

The old render's maps were made for the old head. The new head had moved: the cheekbones, the jaw and the overall scale were different. I could not copy the texture files over, because a texel that lay on the old cheekbone could now lie beside the new one.

### How it works in general

> **Background: UV layouts.** A UV map flattens a 3D mesh onto a 2D image. Each vertex has a (u, v) coordinate, and each texel of a texture belongs to one point on the surface. Two meshes unwrapped to the same layout have the same (u, v) at the same place, such as the left nostril, even after their shapes differ.
>
> A shared layout does not make a transfer exact. If a cheek moved 3 mm, the freckle at the old cheek's (u, v) belongs at the new cheek's (u, v), but the shading baked around it, and any detail baked into a normal map, was made for the old surface.

A transfer needs two things: which old texel corresponds to each new texel, and where the old texel can be trusted at all.

### How I implemented it

The tool is `character.photo.restore`. It has four steps.

1. **Fit the heads.** The vertices with the same (u, v) on both heads are pairs. I fit one scale and offset that takes the old head onto the new one, by least squares:

   ```text
   s = sum(Qc . Pc) / sum(Qc . Qc)        offset = mean(P) - s * mean(Q)
   ```

   `P` are the new head's points, `Q` the old head's, and `Pc` and `Qc` the same points with their means removed. The fit recovers the head scale of 1.121 that I had applied earlier exactly.
2. **Match by surface.** For each texel of the new map I take its point on the new head from the baked positions, and find the nearest point on the old head after the fit. That point's texel in the old map is the match. The match is by nearest surface and not by the same (u, v), because the shape moved while the layout stayed.
3. **Decide where the old map is trusted.** The old maps came from a photograph that saw the skin from one side. I trust a texel only where that photograph saw the skin squarely, the two heads agree within 2 mm, and the warp neither folds nor stretches. Islands of trust under 150 mm² are dropped, and trust is cleared 2.3 mm round warp folds. Without that, a ring was left at the outer eye corner.
4. **Blend by band, in CIELAB**, where equal steps look about equally different. Features larger than about 4 mm keep the new head's even tone. Smaller ones, the freckles, mottle and pores, come from the old map. The old flush comes as colour only, at 12 mm and capped at 3 units. The old darker brows and lash line come over in the eye zone. For the sheen, I take the old roughness shifted 0.18 rougher and its shine at 0.4 of the excess. The lips keep 0.6 of their roughness, about 0.30, so they stay glossy. The normal map's slopes under 0.6 mm are taken at 0.5 and those from 0.6 to 3 mm at 0.35, because the old photograph's light had read as bumps under a raking light.

![A four-step diagram from a texel of the new map to a texel of the old map](/images/2026-12-13-good-skin-back/uv-transfer.svg "The restore finds each new texel's source by nearest surface, then trusts it only where the heads agree.")

The tool writes the maps in place and marks them, and it refuses a map it has already written, so its bands never stack. The first restore smeared a second, paler brow above her own, with a red-brown underline. The dark band now strengthens only the new map's own features, found where lightness is at least 1.5 under the surround. Its colour is scaled down with the darkening, so a darkened brow does not turn red.

![Six views of Mara under a soft key, the earlier build above and the new build below](/images/2026-12-13-good-skin-back/turnaround-soft.jpg "Six views under a soft key, painted maps only. Top row: the build from earlier that day. Bottom row: after the restore, the brow darkening and the hair edge changes.")

## False slopes along UV borders

### The problem

Under a low key light, a thin pale line ran along Mara's neck, where the head mesh meets the body. I ruled out causes one at a time in copies of the asset folder: flat normal maps, flat wrinkle and detail maps, no cavity map, and marker colours on the neck strip and the body. The positions and vertex normals along the join agreed exactly. Two causes were left. One was in the restore, which had taken the old roughness down to the join, 0.76 against the body's 0.90. Its changes now fade out within 4 to 16 mm of the head mesh's open edge, and the stored values at the join are 230 against 230. The other needs some background.

### How a normal map is made from a baked height

> **Background: a normal map from a height field.** A normal map stores the surface direction at each texel. When fine relief exists as a height field in metres, such as pores, the slope in each direction is the height difference between neighbouring texels divided by the distance between them on the surface. The normal is `(-du, -dv, 1)`, normalised and stored as colour.
>
> A texture has islands, the parts of the UV map where the mesh has surface. Outside them the image is empty, and around each island a margin is filled by copying the nearest surface values outward so that filtering does not pull in empty colour. Margin texels carry copied positions, so neighbours in the margin are spaced about zero apart.

My normal maps are made from the baked positions: the height difference is divided by the difference of the baked positions. At an island's border one neighbour is in the margin or in the empty map, and the spacing is wrong, so the slope is wrong. The result was a band of false slopes along the border of every skin normal map. It was one of the two causes of the neck line, and it was also present, more faintly, in the painted maps of the earlier build.

### The fix

A neighbour now counts only when its spacing to the centre texel is like the local texel size, between one third and three times it. Where only one side counts, the slope is the one-sided difference toward it. Where neither counts, the slope is 0. Inside the islands the result is the same as before, and a test checks it against numpy's central difference. It costs 4.8 s on a 4096 map. The body normal's edge row, measured as a deviation from flat, went from 24 against a noise of 5 to 2.

The photo-matched head normal had its own rim, 23 against 10 inside, because its island ends about 5 texels before the painted map's. The restore now pulls the last 4 texels of either map's island toward the painted normal, and the rim is 10.

![The neck join at 2.5 times zoom, before and after](/images/2026-12-13-good-skin-back/neck-join.jpg "The neck under a soft key at 2.5x, painted maps. Left: the build from earlier that day. Right: after the border fix and the edge fade. The streak is fainter.")

A faint streak was still left. Its last cause is in the shadow section below.

## Keeping pore colour through the skin scatter

### The problem

Later that day I measured a close cheek view of Mara against the close reference portrait. Her skin's detail between 0.1 and 0.25 mm was half of the photograph's, pores deeper than 6 % were missing, and there were no freckles. Part of the cause was in the engine.

### Why scattering removes colour detail

The skin scatter pass, which I described [earlier](/posts/2026-12-02-realism-tools/), blurs the diffuse light across the skin with a profile that is wider for red. Light really does scatter under skin, but pigment does not. A freckle is melanin near the surface and stays sharp. The blur spreads the diffuse light with the albedo already multiplied in, so it blurs the colour detail with the light. With the blur off, the 0.1 to 0.25 mm band in the cheek's luma nearly doubled, from 0.0086 to 0.0158, and pores deeper than 6 % went from 0 to 6.6 per cm².

The exact cure is to blur the light and multiply by the albedo afterwards. My forward pass has no albedo target, so I put the fine detail back instead.

### How I did it

The scatter pass has a horizontal and a vertical part. The horizontal pass reads the scene colour. For each skin pixel it measures the pixel's diffuse luminance against its mean over 0.3 mm, on the same skin and at the same depth, as a ratio limited to plus or minus 0.3, and stores the ratio in its alpha channel. The vertical pass cannot read the scene colour, because that is its own render target. It reads the ratio and scales the blurred light by `1 + gain * ratio`. The gain differed per channel, 0.5, 0.7 and 0.8 from red to blue, so red got the least detail back.

Two conditions keep this from costing anything where it does nothing. Where 0.3 mm is under a pixel, the pass returns 0, so at a distance there is no work and no change. Where the blur reaches under four times 0.3 mm, the effect fades out, because there the blur took little detail away and restoring it sharpened the skin. A review found that the first version read the scene colour while it was the render target, and I fixed it before the commit.

## Smaller fixes of the day

- **Freckles lost in the restore.** The new pore specks, grown by 6 mm, made every texel count as a feature of the new map, so none of the old fine colour came over. Marks narrower than 2 mm no longer count, and the mid band's darkening comes over whole.
- **A crepe micro tile.** The skin's tiled micro-normal was soft noise. It is now a net of fine furrows, 1.4 mm cells and 0.1 mm lines, with about 35 pores per cm². It shows inside highlights and breaks up the flash's blob pattern on the forehead.
- **Lip colour.** The lip albedo gets a measured shift in CIELAB, +2.5 L*, -7.5 a* and -3.5 b*. Lips against the cheek under the flash went from dL -18.1, da +13.1, db -0.8 to -15.3, +5.6, -4.8, against the reference portrait's -15.3, +5.3, -4.5. A first try, a* -10, overshot to +2.9. The second matched the numbers but left a pale halo round the mouth, because the mask's soft edge runs onto skin. Each texel now takes the shift by how lip-red it is, measured against skin just outside the mask.
- **Hairline.** The spec's hairline covered only 49 mm either side of the middle, and past that the builder used the scalp edge, which sits higher than her temples. I measured the hairline on two hair-back photographs out to 84 degrees, joined them, and mirrored the left temple to the right, a stated symmetry prior. Roots now walk up the skin from the line in a feathered band, and edge hairs are one hair wide. A clump of strands that hung 17 to 25 mm down the face at the temple came from edge hairs laid along fringe roots combed forward. Strands hanging more than 8 mm went from 28 to 1.
- **Two map faults the hairline exposed.** A pale halo in front of the ears, with a gate colour step of 0.376 ΔE per mm against the painter's 0.099, is 0.071 now, after I left the painter's dark marks out of the band the re-join flattens. Frosted patches on the cheeks under a flashlight came from taking the old map's flash glints and 5 to 10 mm blots whole. The restore now takes the old sheen only above 12 mm.

![The front of the head before and after the hairline change](/images/2026-12-13-good-skin-back/hairline-front.jpg "Painted maps. Left: the square temple corner and hard brush. Right: the measured, feathered hairline.")

![Three-quarter views, before and after each](/images/2026-12-13-good-skin-back/hairline-threequarter.jpg "Painted maps. In each pair the old hairline is on the left and the new one on the right.")

The freckles and the scatter's colour show only on the maps made from the photographs. The picture below shows what the painted maps show of the build changes: the crepe tile, the lashes and the brows. On the cheek, the 0.1 to 0.25 mm band went from 0.0086 to 0.0169 against the photograph's 0.0185, and pores deeper than 3 % per cm² from 10 to 27 against 21.

![A close-up of an eye and cheek, before and after, under a flash and a raking light](/images/2026-12-13-good-skin-back/detail-closeup.jpg "Painted maps, build changes only. Top: flash. Bottom: raking light. Left: before. Right: the crepe tile, thicker lashes and finer brow hairs.")

## The neck streak and the shadow's soft-edge limit

### The problem

With every normal map flattened, a thin bright line was still on the neck. The shadow-visibility debug view showed a hard, stepped edge in exactly that place. Shadow strength 0, or turning off the close-up shadow faces, removed it. The jaw throws its shadow on the neck through the lamp's close-up shadow face, and the soft edge of that shadow was wrong.

### How soft shadow edges work

> **Background: contact-hardening shadows.** A shadow's edge is soft because the light has a size. A point in the penumbra sees only part of it. By similar triangles, the penumbra width is
>
> `penumbra = lightRadius * (receiver - blocker) / blocker`
>
> where `blocker` is the distance from the light to the object casting the shadow and `receiver` the distance to the surface receiving it. A shadow near its caster is sharp and one far from it is wide. In a shadow map this is called PCSS. A blocker search samples the map around the point and averages the depth of the texels in front of it, which gives `blocker`. The formula gives the penumbra in world units, and dividing by the world size of a texel gives it in texels, which becomes the filter radius.
>
> The result is clamped to a limit in texels, and the same limit sizes the blocker search. A shadow whose real penumbra is wider than the limit comes out too sharp. A blocker farther away than the search reaches is never found, and the point is called lit.

### What was wrong

For close-ups, the engine fits an extra shadow face to the head. Its texels are about 0.1 mm. The jaw's shadow on the neck from the 0.4 m key should have a penumbra of about 2 cm, which is 200 of those texels. The limit grew with the texel count only up to 3 times its base, so the penumbra was held to a few millimetres. The blocker search, with the same limit, was too short to reach the jaw. It found no blocker and called the skin beside the shadow lit. The result was a hard stepped edge with a pale line along it.

The limit now grows to 12 times, in `Shadows.hlsli`. The tap count is the same, so I expected the cost to be the same. I could not measure it that day, because a game was using the GPU and the benchmark read 55 % over a quiet run. Pushing the close-up face's far plane back changed nothing, and I reverted it. The jaw's shadow on the neck is softer and the ear bowl a little lighter. The head, eyes and nose barely change.

## Results

The skin gate and the tone gate pass. The full build has 149,916 triangles against a budget of 150,000, and all 139 C++ tests and 46 Python test modules pass. Close-up cost at 1440p is 2.05 ms against a budget of 2.5 ms. At 3 m it is about 0.62 ms in quiet frames, 0.02 ms over a 0.6 ms budget, and both runs shared the GPU. A review of the day's code confirmed five faults, all fixed: a dead relief test in the restore, albedo faded twice at the edge, an edge fade that filled holes with 1, the hair check reading the wrong file name, and the skin's coarse diffuse normal ignoring the normal-map switch.

Mara's look at every angle with no faults is not reached. A faint pale streak remains under the jaw under a soft key seen from below, and it is gone under a raking light. An orange 1 to 3 mm mottle remains in the trusted region, which is the old photograph's grain. Beside the 2026-12-11 render, the front view still lacks some of its skin texture. The next post, on [the skin's glints and wet patches](/posts/2026-12-14-skin-glints-and-wet-patches/), takes that up.
