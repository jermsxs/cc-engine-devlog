---
title: Ray-traced shadows for the character, checked against a reference
date: 2026-12-09
order: 3
summary: Shadow maps are too coarse for a lid's shadow on an eye, so I traced rays against the character's mesh and scored each change against a path tracer.
topics: lighting, gpu
cover: /images/2026-12-09-ray-traced-shadows/torch-rays.jpg
---

A comparison against a path-traced reference, described in the [CUDA reference renderer post](/posts/2026-12-09-cuda-reference-renderer/), had just given me numbers for how wrong Mara's lighting was. Under a single side light, the darkest quarter of her eye pixels came out between 1.1 and 2.95 stops too bright, depending on the light. A stop is a doubling of light. The far eye under a side lamp received about a tenth of the key light in my engine, where the reference gave it about two thousandths.

Shadow maps were the cause. This post explains why a shadow map cannot draw the shadow of an eyelid, how I replaced it with ray tracing on the character only, and what the measurements changed along the way.

> **In short**
>
> - **Goal:** correct shadows on Mara's face and eyes at the scale of a lid or a nose.
> - **Approach:** a ray from each skin and eye pixel towards her two strongest lights, traced against her posed triangles with DirectX ray tracing, and combined with the shadow maps for everything else.
> - **What worked:** replacing the map's shadow of her body with the ray result, and scoring against the reference with a metric that counts black pixels.
> - **What did not:** taking the darker of the ray and the map. It counted her nose's shadow twice.
> - **Result:** the key light's eye error halves (0.878 to 0.402 stops), light leaking into her shadow falls from 1.27% to 0.12% of lit skin, at 0.04 ms.

![Mara lit by a torch 30 cm from her face, with rays](/images/2026-12-09-ray-traced-shadows/torch-rays.jpg "A torch 30 cm from her face, with rays: the nose casts a shadow on the cheek and the lids shade the eyes.")

## Why a shadow map cannot do this

> **Background: how a shadow map works.** A shadow map is a depth image of the scene drawn from the light. To shade a pixel, the renderer finds where that pixel falls in the light's view and compares its depth with the stored depth there. If the pixel is farther away, something nearer blocks the light and the pixel is in shadow. The image has a fixed number of texels, and each texel answers for a whole patch of the scene, so a texel is the smallest shadow the map can show.
>
> The real limit is worse than the texel size. The comparison needs a small depth offset, called bias, or a surface shadows itself. The map is also filtered over several texels so edges are not blocky, which spreads every edge by the filter's width.

Mara already had two mitigations: a short march in screen space for contact shadows, and for her two nearest lamps a 1024 by 1024 shadow tile fitted to her bounds. One texel of that tile is about 0.23 mm before bias and filtering.

That is not enough when the shadow is a lid's. The upper lid's shadow on the eyeball is about 1 mm wide, a few texels, and the filter and bias use most of them. The eye comes out lit where the reference has it dark, and the nose's shadow is a soft smear instead of an edge. A bigger tile helps only in proportion. A later eye-sized tile of 0.05 mm per texel halved the eyes' leak, and rays still scored better on every measure.

## How a shadow ray works

A shadow ray asks the question the map approximates. From the point being shaded it travels toward the light and reports whether any surface lies in between. It is tested against the triangles themselves, so there is no resolution to run out of.

Testing every triangle would be far too slow, so the triangles are stored in an acceleration structure, a tree of bounding boxes. A ray tests a box first and skips everything inside if it misses. DirectX 12's ray tracing uses two levels:

- A **bottom-level structure** holds the triangles of one mesh part, in the mesh's own space.
- A **top-level structure** holds instances. Each points to a bottom-level structure, carries a world transform and an 8-bit mask. A ray has its own mask and sees only instances whose bits overlap.

The driver builds and walks these trees, and on RTX cards dedicated hardware tests the boxes and triangles. My code allocates buffers, records build commands and places instances.

There are two ways to trace. One runs a separate pipeline of ray-generation, hit and miss shaders. The other, **inline ray queries**, lets any shader walk the structure itself. A shadow ray needs only whether there is a hit, not shading at the hit, so inline queries fit. They also need only shader model 6.5, which my shader compiler already targets.

```hlsl
RayQuery<RAY_FLAG_ACCEPT_FIRST_HIT_AND_END_SEARCH> query;
query.TraceRayInline(gCharacter, RAY_FLAG_NONE, instanceMask, ray);
query.Proceed();
bool lit = query.CommittedStatus() != COMMITTED_TRIANGLE_HIT;
```

The flag tells the hardware to stop at any hit, because a shadow ray does not need the nearest one. The engine checks support at start-up. My RTX 4070 reports tier 1.2, and a card below tier 1.1 shows the option as not supported.

## How I built it

The option is off by default, with a switch in the editor and one in the player's graphics menu.

**A posed copy of her mesh.** My raster passes skin her in the vertex shader, so no posed triangles exist in memory. A compute pass poses the positions with the same skinning and morph maths and writes them to a buffer. It runs only when her pose changes, which a hash of the joint palette decides. The raster passes are untouched, so turning the option off removes all the new work.

**Two bottom-level structures.** One holds body, face, mouth and clothes. The other holds the eyes as their own instance, so a ray leaving an eye skips the eyeball. The cornea is shaded as a thin film and casts no shadow. Topology never changes, so each structure is built once and then refitted, which updates the boxes in place. In a microbenchmark a full build took about 0.3 ms and a refit 0.08 ms at her face's size.

![The structures the rays are traced against](/images/2026-12-09-ray-traced-shadows/structures.svg "Two bottom-level structures under one top-level structure. Only the character is in them; the room's shadows still come from the maps.")

**The shadow pass.** After the depth prepass, one compute thread per pixel covers the screen area she occupies. For each skin or eye pixel it sends one ray to each of her two strongest lights, within 2 m of the camera and faded in from 1.8 m. Three details of the ray's start mattered:

- The depth buffer is drawn with that frame's anti-aliasing jitter. The pass removes the jitter when rebuilding the position. Without that, at her outline, where depth changes by millimetres per pixel, rays started inside her and her silhouette shadowed itself.
- The normal is the flat triangle normal, since a ray can only hit what the flat triangles are.
- The origin is pushed a little along that normal where the flat face turns from the light, so rays do not graze the surface.

Each ray aims at a random point on the light, a different one every frame. One ray per pixel makes a noisy edge for a wide light, and the temporal anti-aliasing averages the noise into a penumbra.

## Joining the rays to the shadow maps

The rays contain only her. Shadows that the world casts on her, such as a door frame, still come from the maps. My first plan took the darker of the two: `shadow = min(ray, map)`. I measured it, and it was wrong. Under the portrait's key light, the eye behind her nose went from 0.81 to 2.47 stops too dark. Both sources included her nose's shadow, and the map's version was blurred wide. The minimum counted it twice.

The fix was to remove her own body from the map on her pixels. Each traced lamp gets a second close-up shadow face, drawn without the parts the rays hold. On her pixels the light is the ray result times that face. Her body's shadow comes from the rays, and the world's, her hair, lashes and brows come from the face. Nothing is counted twice.

## Fixes the measurements forced

- **A GPU crash with the torch.** HLSL evaluates both sides of `?:`. With an unshadowed spot light the shader read shadow face −1 and the GPU reset. It is now a real `if`.
- **Veins of light on the shadowed cheek.** Her skin model lets light past the terminator, the line where a surface turns from the light, and rays that skipped turned-away surfaces left them lit. A surface turned away from the light now has visibility 0.
- **A lit line across the cheek.** Blending the map's answer back in near the terminator drew a contour the reference does not have. I dropped the blend.
- **A wide light darkened twice.** The portrait's fill light is 0.5 m across. A point on it below the surface's horizon answered 0, although the shading already accounts for how much of a wide light sinks below the horizon. Such a point now gives way to the opposite point on the light.
- **The 2 m range reached 3 m.** Distance was measured to a sphere around her whole body. It is now measured to her posed bounding box.

![The shadowed cheek after the first rays, with veins of light](/images/2026-12-09-ray-traced-shadows/key-cheek-rays-first-try-veins.jpg "The first rays, before the turned-away fix. Left: shadow maps. Right: veins of light on the far cheek.")

## A metric that ignored black pixels

The comparison reports error in stops, the base-2 logarithm of my value over the reference's. The logarithm of zero is undefined, so pixels where the reference is black were dropped.

Under one key light, 38 percent of her skin is black in the reference. Those pixels are exactly where light leaks into shadow, the failure I was fixing. The metric was blind to it. I added a floor of 1 percent of her median lit skin to both images before taking the logarithm:

```text
error = log2((mine + floor) / (reference + floor))
```

A black reference pixel now means "at most the floor", and a leak into it is an error. The script also reports the leak itself: my mean value where the reference is black, as a fraction of her median lit skin. The old metric had said the head-scale eyes on the key rig got worse, from 1.29 to 1.52, because the pixels that improved most were black in the reference. The floored metric and the close-up eye rigs agree.

## Results

Floored mean errors in stops against the reference, lower is better, shadow maps then rays:

| Rig | Skin | Eyes | Light leaking into her shadow |
|---|---|---|---|
| Key (side lamp), head | 0.613 → 0.419 | 0.878 → 0.402 | 1.27 % → 0.12 % of lit skin |
| Key, eyes close up | 0.659 → 0.460 | 0.656 → 0.320 | 1.01 % → 0.20 % |
| Three lights, head | 0.469 → 0.439 | 0.752 → 0.581 | |
| Window (rect light), head | 0.258 → 0.245 | 0.909 → 0.926 | |
| Torch 30 cm from her face | 0.189 → 0.177 | 0.807 → 0.781 | |

The torch is the clearest picture. It is a spot light with no shadow map, so before there was no nose shadow at all.

![Mara lit by a torch with shadow maps only](/images/2026-12-09-ray-traced-shadows/torch-maps.jpg "The same torch with shadow maps only: her nose and brows leave no shadow on her face.")

![Mara under a soft fill light, with maps on the left and rays on the right](/images/2026-12-09-ray-traced-shadows/fill-maps-vs-rays.jpg "The soft fill alone. Left: shadow maps. Right: rays, with a sharper nose shadow and the horizon no longer counted twice.")

Some results are worse. The window's eyes got worse by 0.01 to 0.03 because her lashes are not in the rays yet, and the full-lighting portrait's skin by 0.004. The darkest quarter of the eyes is not yet within 0.5 stops on every rig. The [next post](/posts/2026-12-09-rays-through-lashes-and-hair/) adds the lashes, brows and hair.

The cost, at 1280 by 720 close up on the RTX 4070, is 0.04 ms, of which 0.02 ms is the per-frame top-level build. The frame went from 2.17 to 2.22 ms, within run-to-run noise. Video memory grew by 14 MB. At 3 m the cost is 0 ms because the rays do not run beyond 2 m. With the option off, the key and torch rigs produce identical images to the build before this work. I have not measured the cost at 1440p in the game or on an RTX 3060, and the option stays off by default.
