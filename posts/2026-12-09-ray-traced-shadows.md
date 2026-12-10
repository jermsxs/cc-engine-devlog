---
title: Ray-traced shadows for the character, measured against the reference
date: 2026-12-09
order: 3
summary: Shadow maps are too coarse for a lid's shadow on an eyeball, so I added DXR inline ray queries against Mara's posed mesh and measured every change against the path-traced reference.
tags: renderer, shadows
cover: /images/2026-12-09-ray-traced-shadows/torch-rays.jpg
---

By the end of the previous day I had a way to measure how far Mara's lighting was from a path-traced reference. I describe that reference and the comparison in the [CUDA reference renderer post](/posts/2026-12-09-cuda-reference-renderer/). The first table it produced was clear about one thing. Under a single side light, the darkest quarter of her eye pixels came out between 1.1 and 2.95 stops too bright, depending on the light. The shadow maps were the cause. The far eye under a side light received about a tenth of the key light in my engine, where the reference gave it about two thousandths.

I started a new track for this, Track RT: ray-traced shadows for the character, used only where the shadow maps are known to fail. This post covers the first working version, the way I joined it to the shadow maps, and the measurements that changed the design. The work is on the branch `render/track-rt`, which is not merged and not pushed. The character she belongs to is described in the [character tool post](/posts/2026-12-02-character-tool/), and the earlier raster fixes for close-up shadows are in the [realism tools post](/posts/2026-12-02-realism-tools/).

## Why a shadow map cannot do this

> **Background: how a shadow map works and where it stops.** A shadow map is a depth image of the scene drawn from the light. To shade a pixel, the renderer transforms the pixel's position into the light's view and compares its depth with the stored depth at that place. If the pixel is farther from the light than the stored value, something nearer blocks the light and the pixel is in shadow. The image has a fixed number of texels. A texel covers a patch of the scene, and the answer is the same across that patch. A texel is therefore the smallest shadow the map can represent.
>
> Three effects make the real limit worse than the texel size. The comparison needs a bias, a small depth offset, because a surface compared with its own stored depth would otherwise shadow itself (acne). The map is filtered over several texels so edges are not blocky, which spreads every edge by about the filter's width. And the depth stored at a texel is that of one point, so a surface that slopes across the texel is wrong at one end of it.

For the character I already had two mitigations. A contact shadow march of 3 cm in screen space catches the nose's shadow on the cheek, as the realism tools post describes. The nearest character also gets focus shadow faces: a 1024 by 1024 tile fitted to her bounds for each of her two nearest cube-shadowed lamps. The tile covers at least 24 cm, so one texel is about 0.23 mm before bias and filtering.

That sounds fine until the shadow in question is a lid's. The upper lid's shadow on the eyeball is about 1 mm wide, which is a few texels, and the filter and bias spend most of them. The result is a lit eye where the reference has a dark one, and a nose shadow that is a soft wide smear and not an edge. The following image is the lamp alone, at her shadowed cheek. The left half is the shadow-map version, and the right half is what I ended up with. On the left, light leaks into the cheek that is in shadow. The reference is black there.

![A cheek in shadow under a side lamp, with maps on the left and rays on the right](/images/2026-12-09-ray-traced-shadows/key-cheek-maps-vs-rays.jpg "The side lamp alone. Left: the shadow maps, with light reaching the far cheek and the eye behind the nose. Right: the rays, where the far side stays dark.")

A bigger tile would help only in proportion. The plan I wrote kept a control for it, a 4096 by 4096 tile, and I later replaced that control with an eye-sized tile of 0.05 mm per texel. It halved the eyes' leak and darkened them and her skin, and the rays did better on every measure.

## How shadow rays work

A shadow ray answers the question the map approximates. From the point being shaded, it sends a ray toward the light and asks whether any surface lies between the two. There is no resolution to run out of, because the test is against the triangles themselves.

Testing a ray against every triangle would be far too slow, so the triangles are placed in an acceleration structure, a tree of bounding boxes. A ray tests a box first and skips everything inside it if it misses. Direct3D 12's ray tracing (DXR) splits the structure into two levels:

- A **bottom-level structure** (BLAS) holds the triangles of one mesh part, in the mesh's own space.
- A **top-level structure** (TLAS) holds instances. Each instance points to a BLAS and carries a world transform and an 8-bit instance mask. A ray carries its own mask and only sees instances whose bits overlap.

The driver builds and walks these trees, and on RTX cards dedicated hardware does the box and triangle tests. I wrote no tree builder. My code allocates the buffers, records the build commands and places the instances.

DXR offers two ways to trace. `DispatchRays` runs a separate pipeline of ray-generation, hit and miss shaders. The other way, **inline ray queries** (DXR 1.1), lets any shader construct a `RayQuery` object and walk the structure itself. A shadow ray needs no shading at the hit, only whether there is one, so inline queries fit. They also need only shader model 6.5, which my DXC compile already targets, and no new pipeline type. The core of my shadow ray looks like this:

```hlsl
RayQuery<RAY_FLAG_ACCEPT_FIRST_HIT_AND_END_SEARCH> query;
query.TraceRayInline(gCharacter, RAY_FLAG_NONE, instanceMask, ray);
query.Proceed();
bool lit = query.CommittedStatus() != COMMITTED_TRIANGLE_HIT;
```

`ACCEPT_FIRST_HIT_AND_END_SEARCH` tells the hardware to stop at any hit. A shadow ray does not need the nearest one. The engine asks the card what it supports at start-up. My RTX 4070 reports tier 1.2, and any card below tier 1.1 shows the option as "Not supported" and nothing changes.

## What I built

The setting is `shadow.raytracedCharacter` in a scene, off unless set, with a matching entry in the editor's Characters look group and an option for the player, "Ray-traced character shadows". The pieces are these.

**A posed copy of her mesh.** My raster passes skin her in the vertex shader, in every pass, and blend morph targets on the CPU. A ray needs the posed triangles in memory. A compute pass poses her positions with the same skinning and morph maths as the vertex shader and writes them to a buffer. It runs only when her pose changes. A hash of the joint palette decides that. Hair sway does not count, since her hair is not in the rays in this version. The raster passes are unchanged, which is what lets me say that turning the setting off removes all of the new work.

**Two bottom-level structures.** One holds her body, face, mouth and clothes. A second holds her eyes in their own instance, so rays leaving an eye can skip the eyeball. The cornea is shaded as a thin film and casts no shadow. Both structures keep their topology from frame to frame and only their positions change, so they are built once and then refitted. A refit updates the existing tree's boxes in place without rebuilding it. It costs less than a build, and the tree slowly gets worse as the pose drifts. The microbenchmark I wrote first (`RaytracingTests --bench`) measured about 0.3 ms for a full build and 0.08 ms for a refit at her face's size on the 4070.

**A top-level structure rebuilt every frame.** It has a few instances, so rebuilding is cheap. Each instance carries her world matrix, which is why the posed positions can stay in object space.

**The shadow pass.** After the depth prepass, a compute pass runs one thread per pixel over the screen rectangle that the character covers. The prepass has marked her skin and eye pixels. For each marked pixel the pass sends one ray toward each of her two strongest lights, and only within 2 m of the camera, faded in from 1.8 m. The rays have to start from the surface that was drawn. Three details of that start mattered:

- The depth buffer was drawn with this frame's TAA jitter. The pass undoes the jitter when it rebuilds the position. Without that, at her outline, where the depth changes by millimetres per pixel, the ray started inside her and her whole silhouette shadowed itself.
- The normal is the flat triangle normal, taken from the depth of the nearer neighbour in x and in y. A ray leaving the pixel can only hit what the flat triangles do.
- The origin is offset along that normal. Past the first few millimetres where the flat face turns from the light, the ray starts a little further out (the terminator fix). The smooth shading still lights skin whose flat triangles a ray would graze, and a millimetre of missed self-shadow at a grazing light does not show.

Each ray aims at a random point on the light: a point on a disc facing the pixel for a point lamp or spot, on the rectangle for a rect light, on a disc far up the sun's direction. The point changes every frame from a hash of the pixel and the frame number. One ray per pixel gives a noisy edge for a wide light, and TAA averages the noise into the penumbra. The output is one visibility value per traced light, 1 for lit.

![The structures the rays are traced against](/images/2026-12-09-ray-traced-shadows/structures.svg "Two bottom-level structures under a top-level one. The world's shadows on her still come from the maps.")

## Joining the rays to the shadow maps

The rays hold only her. The world's shadows on her, such as a door frame or the wall behind, still come from the maps. The plan I wrote took the darker of the ray and the map: `shadow = min(ray, map)`. I measured it, and it was wrong.

Under the portrait's key light, the eye behind her nose went from 0.81 stops too dark to 2.47 stops too dark. Both sources counted her nose's shadow, and the map's version was blurred wide. Taking the minimum counted that shadow twice, and the blur made it cover the eye.

The fix was to make the map's version of her shadow disappear on her own pixels. Each traced lamp gets a second close-up shadow face, drawn without her traced parts. Its cost is the same as any shadow face, and like the others it is cached and redrawn only when something in it moves. On her pixels the light is now the ray result times that face: her own body from the rays, and the world, her hair, lashes and brows from the face. The face leaves out exactly the parts the rays hold, so nothing is counted twice. When the later work moved her hair and lashes into the rays, the face's list of left-out parts grew with it.

## Fixes the measurements forced

I tried each change below against the reference on the same rigs and kept or dropped it by the numbers.

- **A GPU crash with the torch.** HLSL's `?:` evaluates both sides. With an unshadowed spot light, the shader read shadow face −1 and the GPU reset. It is now a real `if`.
- **Veins of light on the shadowed cheek.** A surface turned away from the light skipped its ray and stayed lit. Her skin model lets light past the terminator, and that showed up as veins of skin detail. A surface turned away from the light is now in its own shadow, with visibility 0.
- **A contour at the terminator.** To keep the skin model's light past the terminator, I blended the maps' answer back in near it. The reference leaves that cheek black, and the blend drew a lit line across it. I dropped the blend.
- **A wide light darkened twice.** The portrait's fill light is 0.5 m across. A point on it below the surface's horizon answered 0, but the shading already counts how much of a wide light sinks below the horizon. Such a point now gives way to the opposite point on the light, so the rays only count what other parts of her hide.
- **The 2 m range reached 3 m.** The distance was measured to a sphere about 1 m in radius around her whole posed body. It is now the distance to the nearest point of her posed bounding box.

The first of the screenshots below shows the veins before the turned-away fix.

![The shadowed cheek after the first rays, with veins of light](/images/2026-12-09-ray-traced-shadows/key-cheek-rays-first-try-veins.jpg "The first rays, before the turned-away fix. Left: the shadow maps. Right: veins of light on the far cheek, from the skin model's light past the terminator.")

## A metric that counted the black pixels

The comparison I used reports the error in stops, the base-2 logarithm of the ratio between my pixel value and the reference's. That is a good unit, since a stop is a doubling of light. It has one flaw. The logarithm of zero is undefined, so a pixel where the reference is black has to be dropped, and the comparison dropped it.

Under a single key light, 38 percent of her skin is black in the reference. Those pixels are where light leaks into shadow, which is exactly the failure I was fixing. A shadow that is too weak shows up as brightness in a pixel the metric ignored.

I wrote `Scripts/Compare-FlooredError.py`. It adds a floor of 1 percent of her median lit skin to both images before taking the logarithm:

```text
error = log2((mine + floor) / (reference + floor))
```

A black reference pixel then counts as "should be at most the floor", and a leak into it is an error in stops. The script also reports the leak itself, as my mean value where the reference is black, divided by her median lit skin. The older unfloored metric said the key rig's head-scale eyes got worse, from 1.29 to 1.52. At that scale the eyes are 623 pixels, and the ones that improved most are black in the reference, so the old metric could not count them. The floored metric and the close-up eye rigs agree with each other.

## Results

These are floored mean errors in stops against the CUDA reference, with lower better, for the shadow maps alone and for the rays.

| Rig | Skin | Eyes | Light leaking into her shadow |
|---|---|---|---|
| Key (side lamp), head | 0.613 → 0.419 | 0.878 → 0.402 | 1.27 % → 0.12 % of lit skin |
| Key, eyes close up | 0.659 → 0.460 | 0.656 → 0.320 | 1.01 % → 0.20 % |
| Fill (0.5 m soft light) | 0.280 → 0.264 | 0.551 → 0.552 | |
| Three lights, head | 0.469 → 0.439 | 0.752 → 0.581 | |
| Window (rect light), head | 0.258 → 0.245 | 0.909 → 0.926 | |
| Flash at the camera | 0.176 → 0.171 | 0.875 → 0.884 | |
| Torch 30 cm from her face | 0.189 → 0.177 | 0.807 → 0.781 | |
| Portrait, full lighting | 0.433 → 0.437 | 0.670 → 0.651 | |

The key's eyes close up have half the error, and every single-light rig's skin is better. Several results are worse and still open. The window's eyes got worse by 0.01 to 0.03, because her lashes are not in the rays yet. The flash's eyes are worse by 0.009, and the full-lighting portrait's skin by 0.004. The plan's own done-mark is not reached either. The eyes' darkest quarter is not within 0.5 stops on every rig. The [next post](/posts/2026-12-09-rays-through-lashes-and-hair/) adds the lashes, brows and hair.

The torch case is the clearest picture. It is a spot light 30 cm from her face that casts no shadow map, so before there was no nose shadow at all.

![Mara lit by a torch 30 cm from her face, with the shadow maps](/images/2026-12-09-ray-traced-shadows/torch-maps.jpg "The torch with the shadow maps only. The torch casts no map, so her nose and brows leave no shadow on her face.")

![Mara lit by a torch 30 cm from her face, with rays](/images/2026-12-09-ray-traced-shadows/torch-rays.jpg "The same view with the rays: the nose casts a shadow on the cheek and the lids shade the eyes.")

The fill light shows the horizon fix. It is a soft 0.5 m light, so its shadows are wide and the double-counted horizon had made her face too dark.

![Mara under a soft fill light, with maps on the left and rays on the right](/images/2026-12-09-ray-traced-shadows/fill-maps-vs-rays.jpg "The soft fill alone. Left: the shadow maps. Right: the rays, with a sharper nose shadow and the horizon no longer counted twice.")

The cost, measured at 1280 by 720 close up in the portrait scene on the RTX 4070:

- The rays take 0.04 ms, of which 0.02 ms is the per-frame top-level build.
- The frame went from 2.17 to 2.22 ms, which is within run-to-run noise.
- Video memory grew by 14 MB, for the structures, the posed points and the shadow target.
- At 3 m the cost is 0 ms, since the rays do not run beyond 2 m.

With the setting off, the key and torch rigs hash equal to the build before Track RT, so off is bit-identical. The plan's budget is 0.5 ms close up at 1440p, and this version is far inside it, though it holds only her skin, body and eyes.

## Open issues

The plan's done-mark needs the thin parts in the rays: lashes, brows and hair. The window rig's eye error might be the lashes' shadow, and I will know once they are traced. The setting stays off by default for now. I have not measured this version's cost at 1440p in the game, only at 720p, and I have not measured it on an RTX 3060.
