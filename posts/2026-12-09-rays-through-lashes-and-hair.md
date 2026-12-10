---
title: Lashes, brows and hair in the shadow rays
date: 2026-12-09
order: 4
summary: Alpha-tested cut-outs are tested inside inline ray queries, and Mara's 29,220 hair strands are stood in for by a fitted proxy that passes a share of the light instead of blocking it.
tags: renderer, shadows
cover: /images/2026-12-09-rays-through-lashes-and-hair/hair-in-rays-cover.jpg
---

The [first ray-traced shadows](/posts/2026-12-09-ray-traced-shadows/) covered Mara's own skin, clothes and eyes. Everything thin was still handled by the shadow maps: the lashes, the brows, the hair cards and the 29,220 hair strands. A shadow map blurs a single hair's shadow on the cheek into blotches, and it leaks light into the dark under her hair. Both are visible close up. I added these parts to the rays the same evening. This post is about the two techniques that made that possible, alpha-tested geometry inside a ray query and a proxy for the hair that returns a share of the light, and about the measurements that fixed the proxy's parameters. As before, the work is on the branch `render/track-rt`, which is not merged and not pushed. The reference I measured against is the path tracer described in the [CUDA reference renderer post](/posts/2026-12-09-cuda-reference-renderer/). The hair's own history is in the [hair engine post](/posts/2026-12-07-hair-engine/), and the character is in the [character tool post](/posts/2026-12-02-character-tool/).

## Cut-outs inside a ray

> **Background: alpha testing.** A thin object such as a lash or a leaf is often drawn as a flat card with a texture. The texture's alpha channel says which texels are solid. The pixel shader compares the alpha at each pixel with a cutoff, and a pixel below the cutoff is discarded. The card is two triangles, and the texture draws the shape. The shadow-map pass does the same test, so the shadow has the card's outline.

A ray tracer has to do the same test, because a ray that meets the card's two triangles must not count a hit where the texture is empty. The structure itself holds only triangles. It knows nothing about textures.

In DXR, geometry can be flagged **opaque**. The hardware then counts any triangle hit as final and never calls a shader. This is the fastest path, and I kept everything opaque where I could: her skin, clothes and eyes. Geometry that is not flagged opaque makes the hardware stop at each triangle it finds and ask the shader whether the hit counts. With a full ray-tracing pipeline that question goes to an any-hit shader. With an inline ray query, the same question comes back to my code:

```hlsl
while (query.Proceed())
{
    if (query.CandidateType() == CANDIDATE_NON_OPAQUE_TRIANGLE
        && CutoutBlocks(query.CandidateGeometryIndex(),
                        query.CandidatePrimitiveIndex(),
                        query.CandidateTriangleBarycentrics()))
        query.CommitNonOpaqueTriangleHit();
}
```

`Proceed` returns each candidate in turn. If the candidate is a real hit, `CommitNonOpaqueTriangleHit` makes it the committed hit. If not, the loop moves on and the ray continues through the card.

For a shadow ray, the work inside `CutoutBlocks` is this:

1. Find the three indices of the triangle from its primitive index, in the index buffer of her mesh.
2. Read the three vertices' texture coordinates from the mesh's own vertex buffer. They sit at byte 24 of each 64-byte vertex.
3. Interpolate them with the barycentric coordinates the query reports for the hit point.
4. Sample the part's base colour texture at that point, at mip 0, and compare its alpha with the part's threshold, which is the cutoff divided by the alpha factor. This is the same test the drawing and the reference make.

Two details matter. The first is the choice of mip. The reference reads the finest mip, so the ray does as well, and a blurrier mip would soften a lash that is a fraction of a pixel wide. The second is the texture selection. The part number picks one of four bound textures, and in HLSL a `?:` on four sampled values samples all four. The code uses a `[branch]` chain, one branch per part.

I put the cut-outs in their own instance in the top-level structure, with a bit of the instance mask of their own, and the flag for non-opaque geometry. The lashes are 272 triangles and the brows 3,960. The mask matters because the two kinds of ray differ. A ray leaving her skin sees the cut-outs. A ray leaving an eye sees them too, and skips the eyeball, as before. Each ray picks its mask, and the hardware ignores the instances it excludes. The geometry also carries the flag that tells DXR not to invoke the any-hit test twice for the same triangle (`NO_DUPLICATE_ANYHIT_INVOCATION`). A review found that without it DXR may report a non-opaque triangle twice to the same ray. For cut-outs a second report changes nothing, but for the hair it would have darkened it twice.

DXR 1.2 has a hardware feature for this problem, opacity micromaps, which store the cut-out pattern in the structure so the hardware can decide most hits itself. It needs a newer SDK and compiler than the engine uses, and it only speeds up alpha-tested geometry. The plan lists it as optional, to be added only if measurement shows it pays, and I did not take it.

## Why not trace every strand

The groom is 29,220 strands, and each is drawn as a ribbon of triangles. The full set is 983,000 triangles. The microbenchmark I wrote for the first ray work measured what a structure of that size costs:

| Operation on the full groom | Time on the RTX 4070 |
|---|---|
| Full build | about 4.4 ms |
| Refit | about 1.3 ms |

The plan's budget for all of Track RT is 0.5 ms. These numbers rule the full groom out by a factor of ten. There is also a deeper reason that the full groom is the wrong thing to trace.

> **Background: transmittance.** A strand is about 0.04 mm in radius, far thinner than a pixel. A ray leaving the skin toward a light does not meet a hair or miss one. Over the width of a pixel it passes through the volume of a hair layer, and on its way meets a number of strands. If each strand blocks a fraction *a* of the light, and the strands block independently, the share that gets through *n* of them is (1 − *a*)^n. This is the same shape as Beer–Lambert absorption, in which light through a uniform medium falls off exponentially with the distance travelled. The result is not a yes or a no. It is a smooth value between 0 and 1, which is why a head of hair casts a soft, dense shadow and not a pattern of separate lines.

A ray tracer that blocks the ray at the first strand it finds returns either 0 or 1 for each ray. The average over many rays still converges to the right value, since the share of rays that find a strand equals the share of light blocked. But with one ray per pixel per frame, a pixel gets one sample of a very uneven quantity, and the result is noise.

## The strand proxy

I built a proxy instead. It stands in for the hair in the rays, and its job is to return the right transmittance. These are its parts:

- **An eighth of her strands.** The strands belong to 64 key classes. The proxy keeps the first 8 of them, and the rest of the groom is thinned evenly.
- **Ribbons 16 times wider.** One strand in eight, at true width, would be mostly gaps. Widening each ribbon makes the thinned set cover about what the full groom covers.
- **A second, crossed ribbon.** Each strand also gets a second ribbon at 90 degrees to the first, 0.7 of its width, running along the way out of the head. A ribbon is flat, so a ray that travels along its plane would miss it. The second ribbon is there so a ray from any side meets a strand.
- **A share of the light, not a hit.** Each ribbon a ray crosses holds back 0.3 of the light and passes 0.7. The ray multiplies the shares and does not stop at the first strand.

![Light along a shadow ray through three ribbons](/images/2026-12-09-rays-through-lashes-and-hair/transmittance.svg "Three ribbons each pass 0.7, so a ray through all three keeps 0.343 of the light.")

In the shader this is the cut-out loop's second branch. A candidate in the strand instance does not commit. It multiplies a running value by one minus the presence, and the walk ends early once less than 1/64 of the light is left, as an opaque hit would end it. The walk visits ribbons in no particular order, which is fine for a product.

The proxy is posed by the same compute pass as her body. A strand vertex is posed twice in that pass, once for each ribbon, from the hair's moving guides, and then pushed out of her body as the drawn hair is, so the proxy follows the hair's sway. I refit it every second time she is posed. Its pose and refit were half of the build, and a hair shadow trailing the hair by one frame is not visible. The body is refitted every time. When I tried a one-frame-late body, her face and chest showed black patches where the body's old position shadowed itself.

The bodyless close-up face from the first post now leaves out exactly what the rays hold. Her hair, lashes and brows no longer cast from the shadow maps on her pixels, so a hair's shadow is not counted once from the ray and again from the map.

## What the measurements decided

**Seen or not speckled.** My first proxy stopped the ray at a ribbon with a probability, so that a pixel's average over many frames would equal the transmittance. That is the standard stochastic approach, and it is what the plan said. At one ray per pixel it left a salt-and-pepper pattern on the neck, which TAA's neighbourhood clamp would not settle. The change from a random stop to a product of shares is the fix. The ray's answer is smooth, so there is no noise for TAA to keep.

![The shadow maps and the first strand proxy on Mara's face and neck](/images/2026-12-09-rays-through-lashes-and-hair/strand-proxy-binary-speckle.jpg "Left: the shadow maps. Right: the first proxy, where each ribbon was seen or not seen at one ray per pixel, leaving speckle across the neck.")

**Fully opaque ribbons made her too dark.** With 8 classes 16 times wide at full opacity, the key rig's head skin was 0.67 stops too dark and her chest 0.70 stops too dark, where the reference chest is lit.

**The opacity is fitted, not chosen.** I fitted the share on four rigs: the key, the three-light rig, the portrait and the key's eyes close up. For the key rig's pixels of skin near hair, the floored error in stops was:

| Share held back | Error | Mean |
|---|---|---|
| 1.0 | 0.91 | −0.63 |
| 0.5 | 1.03 | −0.93 |
| 0.4 | 0.79 | −0.62 |
| **0.3** | **0.55** | **−0.19** |
| 0.22 | 0.57 | +0.26 |
| 0.15 | 0.86 | +0.73 |

A share of 0.3 was best, or near the best, on all four rigs. I also tried twice the strands at half the width (16 classes, each 8 times wide). It measured a little better, 0.47 on the key's pixels of skin near hair, but cost 0.83 ms against 0.55 ms. I did not take it.

For these numbers I added a region to `Scripts/Compare-FlooredError.py`, **near hair**: her skin within 12 pixels of any hair, where the hair's shadow falls. It makes the proxy's fit visible without the large areas of skin far from the hair swamping it.

**The window rig's eyes did not need the lashes.** The first post expected the window rig's eyes to improve once her lashes were traced. They did not, and the measured error stayed at 0.969 against 0.972. Split by eye, the error is a pattern across the iris and the catchlight, with a mean of −0.07 and a mean absolute error of 0.96. It is not a shadow. That belongs to the eye shading, outside Track RT.

## Results

These are floored mean errors in stops against the reference. The first number in each pair is the first rays, and the second is with the lashes, brows, cards and hair.

| Rig | Head skin | Neck, chest, arms | Hair on skin | Eyes |
|---|---|---|---|---|
| Key (side lamp) | 0.419 → 0.464 | 0.461 → **0.371** | 0.646 → **0.554** | 0.402 → **0.341** |
| Fill (0.5 m soft light) | 0.264 → 0.252 | 0.309 → **0.253** | 0.499 → **0.372** | 0.552 → 0.554 |
| Three lights | 0.439 → 0.431 | 0.494 → **0.378** | 0.937 → **0.706** | 0.581 → 0.583 |
| Window | 0.245 → 0.242 | 0.173 → 0.161 | 0.321 → 0.292 | 0.926 → 0.928 |
| Portrait, full lighting | 0.437 → 0.427 | 0.507 → **0.410** | 0.908 → **0.747** | 0.651 → 0.722 |
| Key, eyes close up | 0.460 → 0.446 | | 1.294 → 1.301 | 0.320 → **0.247** |

The shadow under her hair on the neck and chest is better on the lit rigs, and the key's eyes close up improved from 0.32 to 0.25 (0.66 with the maps alone). The light that leaks into her shadow fell on nearly every rig: on the three-light rig from 0.279 to 0.099 of her lit skin, and on the window rig from 0.086 to 0.032.

Some results got worse. The window's eyes close up, hair on skin, went from 0.30 to 0.45 with a mean of −0.28, so too dark. The flash and window-full rigs' hair on skin are worse, the key's head skin went from 0.42 to 0.46, and the portrait's eyes from 0.65 to 0.72. One opacity does not suit every light direction. A ray at a grazing angle crosses more ribbons than a ray straight on. The next measurement, a comparison against an exact visibility, shows per pixel where the proxy is wrong.

The first image below is the hair's shadow close up under the portrait lighting. Left is the shadow maps, with blurred blotches across the cheek. Right is the strand proxy, with separate locks and fine grain on the neck, which is still open.

![The hair's shadow on Mara's face, shadow maps against the strand proxy](/images/2026-12-09-rays-through-lashes-and-hair/hair-shadow-maps-vs-strand-proxy.jpg "Under the portrait lighting. Left: the shadow maps. Right: the strand proxy, with locks separated and grain on the neck.")

The second shows the light that leaked under her hair onto her neck. On the left the first rays leave the neck lit under the hair, and on the right, with the proxy, the shadow is there.

![Three lights on Mara, the first rays against the proxy](/images/2026-12-09-rays-through-lashes-and-hair/three-lights-rt7-vs-rt2.jpg "Three lights, engine only. Left: the first rays. Right: with the lashes, brows, cards and hair, the light under her hair is gone.")

The cost, on the RTX 4070 at 2560 by 1440 in the game with Mara close up, frames 150 to 420:

| | Ray pass, mean | Build part, mean |
|---|---|---|
| Lashes and brows only | 0.25 ms | 0.20 ms |
| With the strand proxy | 0.51 ms (95th percentile 0.87) | 0.30 ms |

Before I posed and refitted the proxy every second time, it took 0.71 ms. The frame grew by about 0.2 to 0.4 ms against rays off, because the shadow maps skip what the rays hold. Video memory grew by 54 MB for the proxy, and the structures in all hold 67 MB. At 3 m the cost is 0 ms. The plan's budget is 0.5 ms. The mean is at it, and the frames that refit the proxy are over.

With the setting off, the key and torch eye rigs hash equal to the build before Track RT. Off is still bit-identical.

Two tools came with this step. `CC_RT_STRANDS="classes,widen,presence,cross"` overrides the proxy's four values, so a candidate can be fitted without a rebuild. The game's frame log gained two columns, `gpu_raytrace_ms` and `gpu_raytrace_build_ms`, so the cost is read at 1440p in the game itself.

## Review fixes

A review of the code found two faults, and I fixed both:

- DXR may report a non-opaque triangle twice to the same ray, which would have darkened the hair twice. The geometry is now built with the no-duplicate flag.
- A mesh with strands placed before its other vertices would have had its ribbons overwritten by the posing pass. My importer never produces that layout, but such a mesh now gets no proxy.

## Open issues

- **Grain on the neck and chest.** One ray per pixel through semi-transparent ribbons is undersampled, and TAA's clamp keeps the grain. It is visible close up, which is why the rays stay off by default. A denoiser or a second ray where the hair's shadow falls is the next step.
- **The body's refit.** The body is refitted every frame she moves, which is 0.17 ms of the build at 1440p. A better refit rhythm should cut it.
- **The window rig's eyes** are an iris and catchlight problem and are not a shadow.
