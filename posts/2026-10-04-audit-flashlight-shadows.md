---
title: Faster frames, and a flashlight shadow that stops looking solid
date: 2026-10-04
order: 1
summary: Measuring the frame cut house frame time 12 to 20 percent. Lamp globes follow their lamps, and the flashlight shadow no longer reads as geometry.
topics: performance, lighting
cover: /images/2026-10-04-audit-flashlight-shadows/shadow-origin.jpg
---

In four days I had added parallax mapping, lightmaps, clustered lighting and switchable lamps. Before building anything else on top, I checked that work for bugs, measured where the frame time actually goes, and closed two problems left open by the lighting work: lamp globes that kept glowing after their lamp went out, and reflections that kept its light. A separate visual problem turned up in play: the flashlight cast a shadow that looked like part of the furniture.

> **In short**
>
> - **Goal:** a leaner frame, correct behaviour for switched-off lamps, and a flashlight shadow that reads as a shadow.
> - **Approach:** time each pass, switch shader features off one at a time to rank their cost, and place the flashlight's shadow origin by geometry.
> - **What worked:** fewer registers in the shadow loops, reading the light clusters in the fog and contact shadows, and drawing the depth prepass front to back.
> - **What did not:** cutting shadow taps saved nothing, because the cost was never the number of reads.
> - **Result:** the house frame is 12 to 20 percent faster and the hallway 2.5 to 8 percent. The flashlight's shadow no longer sticks out beside objects, at no measurable cost.

![The shadow origin at the hand, at 0.35 of the way and at the eye](/images/2026-10-04-audit-flashlight-shadows/shadow-origin.jpg "Looking down at a chair. Left: shadows from the hand, with a dark fin beside the chair. Middle: from 0.35 of the way, the one I kept. Right: from the eye, with no visible shadow.")

## Bugs found by checking the new code

I read the lighting bakers, the shaders, the renderer's C++ and the code that connects them, and I made the Debug build able to run with the D3D12 debug layer's GPU-based validation. The ordinary debug layer checks the calls the CPU makes, but it cannot see what a shader reads while it runs. GPU-based validation instruments the shaders so they report out-of-range reads and descriptors that point at the wrong kind of resource. It is far too slow for play, but suitable for tests. It found one real problem: the light-cookie texture was in the wrong state when the fog's compute pass read it.

About 20 bugs were fixed in all. Three show the kinds of fault that appear when many systems share a GPU:

- **Uploads freed too early.** A texture or mesh is copied to the GPU from a staging buffer, which the CPU may free only after the GPU finishes the copy. After the renderer waited for the GPU in the middle of a frame, the next frame could free staging buffers while a copy was still reading them.
- **Bake descriptors rewritten while in use.** A descriptor is a small record that tells the GPU where a texture is. A new bake rewrote the descriptors for probes, lightmaps and reflections while the previous frame, still running on the GPU, was reading them. The result was a one-frame flash.
- **Bad numbers entering from scripts.** A script could pass infinity or NaN ("not a number", the result of 0/0) to a light or a transform. Any arithmetic that touches a NaN gives a NaN, temporal anti-aliasing blends it back in every frame, and bloom spreads it over a patch, so one bad intensity could leave a permanent dark patch. Values are now cleaned where they enter the engine, which is far cheaper than tracing a black patch back to its source.

## Finding where the frame time goes

I added GPU timers that split the 3 to 4 ms scene pass into the depth prepass, the light clusters and the opaque shading, and a CPU timer for recording the frame. A profiler says which pass is slow but not which part of a large shader. So I measured by ablation: switch one feature off at a time with a shader constant and see how far the pass time falls. It is crude, because removing one part changes the cost of the others, but it ranks the parts. Direct lighting came out at about 60 percent of the opaque shader, shadow-map lookups alone at 27 to 41 percent and reflection probes at 8 to 15 percent.

**Shadow loops.** Using fewer shadow taps saved nothing, so the number of reads was not the cost. The cost was registers, the effect I had found in the rectangle-light shader. The unrolled 12-tap filter kept every tap's coordinates alive at once, using 42 registers, and fewer registers per pixel lets the GPU keep more pixels in flight. With the loops rolled, the filter needs 31. The image is identical and the opaque pass is 3 to 5.5 percent faster.

**Fog and contact shadows.** Both looped over every light in the scene, 26 in the house, for each fog cell or pixel, although the per-cluster lists built earlier in the frame already say which lights matter. Using the lists made the fog 38 percent faster in the house, and the contact shadows 2 times faster in the hallway and 4 times faster in the house.

**A front-to-back depth prepass.** Before shading anything the renderer draws all geometry once and writes only depth. The main pass then shades a pixel only where its surface matches the stored depth, so each pixel is shaded once however many surfaces overlap it. The prepass is cheaper than shading but not free, because its pixel shader still reads material textures for cut-out edges, and the GPU can skip that work for a pixel whose depth already fails the test. That depends on order: a far wall drawn first is processed and then replaced, while one drawn after a near wall is rejected early. My prepass drew objects in scene order, so far rooms were drawn and then covered. Sorting by distance to each object's nearest point made the house prepass 52 percent faster.

Benchmark repeatability needed one change. Temporal anti-aliasing and the fog keep history from earlier frames, so a pose's result depended on the poses before it. Each pose now starts its histories over, and I checked each speed change with anti-aliasing off, where two runs agree exactly.

| | Before (summed over poses) | After | Per pose |
|---|---|---|---|
| House, frame | 37.9 ms | 31.1 ms | -0.46 to -0.89 ms (-12% to -20%) |
| House, slowest pose (landing) | 4.63 ms | 3.74 ms | |
| Hallway, frame | 21.8 ms | 20.8 ms | -0.10 to -0.32 ms (-2.5% to -8%) |

The benchmark ran in Release at 1440p on an RTX 4070. On a GPU 1.7 times slower, the house's slowest pose would take about 6.4 ms, well inside the 16.6 ms budget for 60 frames per second. The CPU spends 0.4 to 0.9 ms recording a frame.

## Lamp globes and reflections that follow their lamp

A lamp's glass globe is a separate mesh with an emissive material, so it glowed at full strength while the lamp's light guttered or was off. Meshes under a lamp entity now glow in proportion to their light: the game scales their emissive value by the light's current intensity divided by its authored intensity. This works for every lamp.

![The wall lamp's globe before and after, as the lamp gutters](/images/2026-10-04-audit-flashlight-shadows/bulb-glow.jpg "The closet scare makes two lamps gutter. Before (left), their globes stay fully lit. After (right), the globes dim with their light.")

The baked reflection cubes are small environment maps captured at points in the house, and glossy surfaces read them. They had been captured with every lamp lit, so a lamp that was off still appeared in them. The bake now records, for each cube, how much of its light comes from each switchable lamp, using small extra captures with only that lamp on. At run time the cube's brightness is multiplied by `1 + share * (scale - 1)`, where `scale` is the lamp's current brightness relative to its baked brightness. A lamp that supplies 70 percent of a cube's light, switched off, leaves the cube at 30 percent. The multiplier is applied when the cube's weight is computed, so it costs nothing on the GPU.

![The reflection probes beside a lamp, on and off](/images/2026-10-04-audit-flashlight-shadows/reflections-lamp-off.jpg "The reflection probes alone beside a lamp, with the lamp on (left) and off (right): mean brightness falls from 27.7 to 8.1, and the other lamps' reflections remain.")

This dims the whole cube and not only the region the lamp lights. A separate cube per lamp would be exact, at up to four times the memory.

## The flashlight shadow that looked like part of the chair

Behind a dining chair, a dark slab stuck out above and to the left of the chair's back, as if the chair were larger than it is. Debug views located it: it appeared in the lighting-only view, so it was direct light, it vanished with the flashlight off, and holding the flashlight at the eye hid it behind the chair. So it was the flashlight's own shadow.

It was geometrically correct, which is why it looked wrong. I hold the torch at the hip, 26 cm right of the eye and 28 cm below it, on purpose, because a light at the eye hides every shadow behind its caster. From the hip every shadow falls up and to the left of its caster. The torch was also nearly a point, a fixed 3 cm source, so the shadow was a hard, almost black outline, the same tone as the dark wood it touched.

**First pass.** I held the torch at the shoulder, 18 cm right and 14 cm below the eye, and made the lens size a setting, 8 cm. With contact-hardening shadows the shadow stays sharp where it meets the chair and softens with distance, and a larger lens widens the penumbra. The flashlight also gets twice the soft-shadow limit that lamps have, because raising the limit for everything would soften every lamp's shadow. The shader tells the flashlight apart because it has a single shadow face where lamps use six.

![The chair's shadow before and after the first change](/images/2026-10-04-audit-flashlight-shadows/chair-shadow-before-after.jpg "Before (left): a hard slab above the chair back. After (right): a soft shadow close behind it.")

**Second pass.** A closer view, looking down at a chair, still showed a fin of shadow beside the chair back. This follows from holding a light away from the eye.

![Why a torch held below the eye shows a shadow beside the object](/images/2026-10-04-audit-flashlight-shadows/shadow-geometry.svg "A top view: the eye cannot see the wall behind the object, and the torch's shadow falls beside that hidden strip, so all of it is visible.")

The eye sees the wall except for the strip the object hides, and that strip is exactly where a light at the eye would cast its shadow. A light elsewhere casts its shadow elsewhere, and any part outside the hidden strip is visible, as a band along one side of the object's outline about as wide as the torch is far from the eye. Softening the edge does not remove the band.

The fix is one that games use. The light still comes from the hand, but the shadow map is rendered from a point 35 percent of the way from the eye to the torch. In the diagram's geometry that leaves about half the shadow visible as a thin rim, enough to show that a shadow exists. At 0 the shadows hide entirely and the scene looks flat, and at 1 the fin is back. The cost is nothing, since two benchmarks were within 0.01 ms per pose. The trade-off is that the shadow is slightly wrong, since it is not the shadow of the light as placed, and I judged that better than a shadow that reads as geometry.

## Results and open issues

The shoulder torch with the larger lens costs 0.04 to 0.09 ms a frame (1 to 2 percent), because more pixels fall in a soft edge and run the full shadow filter, where before they stopped early as fully lit. The earlier speed work saved 0.5 to 0.9 ms per pose, so the frame stays well ahead.

Issues I did not fix:

- The lightmap bake is not exactly repeatable, because of thread timing.
- Every switchable layer re-traces the probes' primary rays and reloads the meshes, which adds to the bake time.
- Glass picks up the occlusion and probe light of the surface behind it.
- With more than 127 lights, which lamps get shadow maps becomes ambiguous.
- The CPU shadow pass re-tests every caster against every face each frame, even when everything is cached. At 0.4 to 0.9 ms for the whole frame it is acceptable, but it needs fixing before scenes grow.
