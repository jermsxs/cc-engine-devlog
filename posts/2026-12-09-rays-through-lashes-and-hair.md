---
title: Hair and lashes in ray-traced shadows with a strand proxy
date: 2026-12-09
order: 4
summary: Lashes and brows are alpha-tested inside ray queries, and 29,220 hair strands are replaced by a fitted proxy that passes a share of the light.
topics: lighting, hair
cover: /images/2026-12-09-rays-through-lashes-and-hair/hair-in-rays-cover.jpg
---

The [first ray-traced shadows](/posts/2026-12-09-ray-traced-shadows/) covered Mara's skin, clothes and eyes. Everything thin was still left to the shadow maps: lashes, brows, hair cards and 29,220 hair strands. A shadow map smears one hair's shadow into blotches on the cheek and leaks light into the dark under her hair. Both are visible close up.

Thin objects need two techniques that a plain ray tracer does not have. Cut-out shapes need a texture test inside the ray. Hair, which is thinner than a pixel, needs a stand-in that returns a share of the light and not a yes or no. I scored both against the path-traced reference from the [CUDA reference renderer post](/posts/2026-12-09-cuda-reference-renderer/).

> **In short**
>
> - **Goal:** put lashes, brows and hair into the shadow rays without breaking the cost budget of 0.5 ms.
> - **Approach:** run the cut-out texture test inside inline ray queries, and trace a thinned, widened proxy of the hair that multiplies a share of light per ribbon.
> - **What worked:** a product of shares instead of a random stop, with the share fitted against the reference.
> - **What did not:** tracing the full groom (983,000 triangles, about 4.4 ms to build) and a random stop per ribbon, which left speckle.
> - **Result:** shadow under the hair on the neck and chest improves on most rigs; the ray pass costs 0.51 ms on average at 1440p.

![Mara with hair, lashes and brows in the shadow rays](/images/2026-12-09-rays-through-lashes-and-hair/hair-in-rays-cover.jpg "Hair, lashes and brows now take part in the shadow rays.")

## Cut-outs inside a ray

> **Background: alpha testing.** A thin object such as a lash or a leaf is often drawn as a flat card with a texture. The texture's alpha channel says which texels are solid. The pixel shader compares the alpha with a cutoff and discards pixels below it. The card is two triangles, and the texture draws the shape. The shadow-map pass does the same test, so the shadow has the card's outline.

A ray tracer must do the same test. The acceleration structure holds only triangles and knows nothing about textures, so a ray meeting the card would count a hit where the texture is empty.

In DirectX ray tracing, geometry can be flagged **opaque**. The hardware then treats any triangle hit as final and never calls a shader. That is the fastest path, and I kept her skin, clothes and eyes opaque. Geometry that is not opaque makes the hardware stop at each triangle and ask whether the hit counts. With an inline ray query the question comes back to my own shader code:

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

If the candidate is a real hit, it becomes the hit. If not, the loop continues and the ray passes through the card. To decide, the shader reads the triangle's three texture coordinates from the mesh's vertex buffer, interpolates them with the hit's barycentric coordinates, samples the base colour texture at the finest mip and compares its alpha with the part's threshold. The finest mip matters, because a blurrier one would soften a lash that is a fraction of a pixel wide. The reference also reads mip 0.

The cut-outs, 272 triangles of lashes and 3,960 of brows, form their own instance with their own mask bit, so a ray from skin or from an eye picks what it sees. The geometry also carries the flag that stops the hardware reporting the same non-opaque triangle twice to one ray. For cut-outs a repeat changes nothing, but for hair it would darken it twice.

## Why not trace every strand

The groom is 29,220 strands, drawn as ribbons of triangles, 983,000 in total. A structure of that size takes about 4.4 ms to build and 1.3 ms to refit on the RTX 4070. The budget for all of the ray work is 0.5 ms, so the full groom is out by a factor of ten. It is also the wrong thing to trace.

> **Background: transmittance.** A strand is about 0.04 mm in radius, far thinner than a pixel. A ray towards a light does not meet one hair or miss it. Across the width of a pixel it passes through a layer of hair and meets several strands. If each blocks a fraction *a* of the light, and they block independently, the share that gets through *n* of them is (1 − *a*)^n. This is the same shape as Beer–Lambert absorption, where light through a uniform medium falls off exponentially with distance. The result is a smooth value between 0 and 1, which is why hair casts a soft, dense shadow and not separate lines.

A tracer that blocks at the first strand returns 0 or 1 per ray. The average over many rays is right, but with one ray per pixel per frame each pixel gets a single sample of a very uneven quantity, which is noise.

## The strand proxy

I built a stand-in whose job is to return the right transmittance:

- **An eighth of her strands.** The proxy keeps 8 of the 64 strand classes and thins the rest evenly.
- **Ribbons 16 times wider.** One strand in eight at true width would be mostly gaps. Widening each ribbon makes the thinned set cover about what the full groom covers.
- **A second, crossed ribbon.** Each strand gets another ribbon at 90 degrees to the first, 0.7 of its width. A ribbon is flat, so a ray travelling along its plane would miss it. The second ribbon guarantees that a ray from any side meets a strand.
- **A share, not a hit.** Each ribbon a ray crosses holds back 0.3 of the light and passes 0.7. The ray multiplies the shares and does not stop at the first strand.

![Light along a shadow ray through three ribbons](/images/2026-12-09-rays-through-lashes-and-hair/transmittance.svg "Three ribbons each pass 0.7, so a ray through all three keeps 0.343 of the light.")

In the shader, a candidate in the strand instance is never accepted as a hit. It multiplies a running value by the share the ribbon passes, and the walk ends early once less than 1/64 of the light is left. The ribbons arrive in no particular order, which does not matter for a product.

The proxy is posed by the same compute pass as her body, from the hair's moving guide strands, so it follows the hair's sway. I refit it every second time she is posed, since a hair shadow one frame late is not visible. The body must be refitted every time: with a body one frame late, her face and chest showed black patches where the old position shadowed itself. Her hair, lashes and brows no longer cast from the shadow maps on her pixels, so no hair shadow is counted twice.

## What the measurements decided

**A random stop left speckle.** My first proxy stopped the ray at a ribbon with a probability, so that the average over frames equalled the transmittance. At one ray per pixel it left a salt-and-pepper pattern on the neck that temporal anti-aliasing could not settle. Multiplying shares gives a smooth answer, so there is no noise to keep.

![The shadow maps and the first strand proxy on Mara's face and neck](/images/2026-12-09-rays-through-lashes-and-hair/strand-proxy-binary-speckle.jpg "Left: the shadow maps. Right: the first proxy, where each ribbon was either seen or not at one ray per pixel, leaving speckle on the neck.")

**Fully opaque ribbons were too dark.** At full opacity the key rig's head skin was 0.67 stops too dark and her chest 0.70 too dark, where the reference chest is lit.

**The share is fitted, not chosen.** I fitted it on four rigs. For the key rig's skin within 12 pixels of hair, the error in stops was:

| Share held back | Error | Mean |
|---|---|---|
| 1.0 | 0.91 | −0.63 |
| 0.5 | 1.03 | −0.93 |
| 0.4 | 0.79 | −0.62 |
| **0.3** | **0.55** | **−0.19** |
| 0.22 | 0.57 | +0.26 |
| 0.15 | 0.86 | +0.73 |

A share of 0.3 was best or near best on all four. Twice the strands at half the width scored a little better, 0.47, but cost 0.83 ms against 0.55 ms, so I did not take it.

**The window's eyes did not need lashes.** I had expected the window rig's eye error to improve once lashes were traced. It stayed at 0.969 against 0.972. Split by eye, it is a pattern across the iris and the catchlight with a mean of −0.07, so it is an eye shading problem and not a shadow.

## Results

Floored mean errors in stops against the reference, lower is better. In each pair the first number is the earlier rays and the second includes lashes, brows, cards and hair.

| Rig | Head skin | Neck, chest, arms | Hair on skin | Eyes |
|---|---|---|---|---|
| Key (side lamp) | 0.419 → 0.464 | 0.461 → **0.371** | 0.646 → **0.554** | 0.402 → **0.341** |
| Fill (0.5 m soft light) | 0.264 → 0.252 | 0.309 → **0.253** | 0.499 → **0.372** | 0.552 → 0.554 |
| Three lights | 0.439 → 0.431 | 0.494 → **0.378** | 0.937 → **0.706** | 0.581 → 0.583 |
| Portrait, full lighting | 0.437 → 0.427 | 0.507 → **0.410** | 0.908 → **0.747** | 0.651 → 0.722 |
| Key, eyes close up | 0.460 → 0.446 | | 1.294 → 1.301 | 0.320 → **0.247** |

Shadow under her hair on the neck and chest is better on the lit rigs, and the key's eyes close up improved from 0.32 to 0.25. Light leaking into her shadow fell on nearly every rig, on the three-light rig from 0.279 to 0.099 of her lit skin.

![The hair's shadow on Mara's face, shadow maps against the strand proxy](/images/2026-12-09-rays-through-lashes-and-hair/hair-shadow-maps-vs-strand-proxy.jpg "Under the portrait lighting. Left: shadow maps, with blurred blotches. Right: the strand proxy, with separate locks.")

![Three lights on Mara, the first rays against the proxy](/images/2026-12-09-rays-through-lashes-and-hair/three-lights-rt7-vs-rt2.jpg "Three lights. Left: the first rays, with light under her hair. Right: with the proxy, that light is gone.")

Some results are worse. The window's close-up eyes went from 0.30 to 0.45 near hair, too dark by 0.28 on average, and the key's head skin from 0.42 to 0.46. One opacity does not suit every light direction, because a ray at a grazing angle crosses more ribbons than one straight on.

The cost on the RTX 4070 at 2560 by 1440 in the game, Mara close up:

| | Ray pass, mean | Build part, mean |
|---|---|---|
| Lashes and brows only | 0.25 ms | 0.20 ms |
| With the strand proxy | 0.51 ms (95th percentile 0.87) | 0.30 ms |

Posing and refitting the proxy every frame had cost 0.71 ms. The frame grows by 0.2 to 0.4 ms against rays off. Video memory grows by 54 MB for the proxy, and the structures hold 67 MB in all. At 3 m the cost is 0 ms. The mean is at the budget and the frames that refit the proxy are over it. With the option off, images are still identical to the build before the ray work.

Grain remains on the neck and chest. One ray per pixel through semi-transparent ribbons is undersampled, and the temporal clamp keeps the grain, which is why the option stays off by default. DXR 1.2's opacity micromaps could speed up the cut-outs, but need a newer SDK than the engine uses, so I did not take them.
