---
title: Light around closed doors, matte old furniture and velvet sheen
date: 2026-10-17
order: 1
summary: Three stacked causes of light around closed doors, matte finishes for old furniture, and a cloth sheen model that gives velvet a pale rim.
topics: materials, lighting
cover: /images/2026-10-17-door-gaps-cloth-sheen/armchair-flashlight.jpg
---

The wall-leak fixes had removed most of the light passing through walls, but two problems remained in the house. Light still showed along the sides of closed doors, and the furniture had a hard, glossy look under the lamps, as if it had just been lacquered. Neither belongs in a decayed house. Making the furniture matte then left the velvet armchairs looking like smooth painted cloth, which needed a different kind of fix: a model of how cloth reflects light.

> **In short**
>
> - **Goal:** closed doors that seal against light, old furniture that does not shine, and velvet that reads as velvet.
> - **Approach:** find each cause of the door light with a boosted debug view, raise lightmap sampling on thin surfaces, raise roughness, and add the glTF sheen model for cloth.
> - **What worked:** a count of faint pixels around the door as the number to reduce, and a sheen term whose lobe peaks at grazing angles.
> - **What did not:** widening the door stops and shortening the lamps' fades each removed only part of the light, and my first sheen colours washed the whole armchair pink.
> - **Result:** pixels brighter than 4/255 around the parlor door fell from 9,465 to 316, and velvet gains a faint pale rim.

![A velvet armchair under the flashlight](/images/2026-10-17-door-gaps-cloth-sheen/armchair-flashlight.jpg "The master bedroom armchair under the flashlight, with a faint pale rim along its edges and arms.")

## Three causes of light around a closed door

I switched the room off, froze the camera on its closed door and boosted the image eight times so that anything faint shows. Counting pixels above a low threshold gave a number to reduce. Around the parlor door there were 9,465 of them, and three separate causes were stacked on top of each other.

**A slot through the wall.** The frame's opening is 4 cm wider than the leaf, which leaves a 2 cm gap on each side. The stops that the closed leaf rests against were 12 mm wide, so 8 mm of clear air remained beside and above every closed door. A carpenter's stop overlaps the leaf. Mine now reach 1 cm behind the leaf's edges. The lines of light stayed, so this was not the whole explanation.

**Corridor lamps lighting the inside of the gap.** The stops sit on the corridor side, so from inside a room you still look down a 2 cm channel to the stop. The corridor lamps' light boxes ended 1 cm inside the 8 cm wall, and their 3.2 cm fade carried light 4.2 cm in, lighting the far half of the jamb and the leaf edge in the channel. The fitting tools now end a light's fade a fifth of the way into the wall, 1 to 1.6 cm here, which is before a closed door's stop at 1.75 cm. The thin lines went, but a soft glow remained on the casing beside the hinge.

**The lightmap itself.** An ambient-only view showed that the remaining glow was baked light.

> **Background: texel density and thin surfaces.** A lightmap is a texture laid over the surfaces, and its pixels are called texels. Each texel stores the light at one position, and the renderer interpolates between texels. A feature of the light can be represented only if the texels are denser than the feature, the same sampling rule that applies to any signal: at least two samples across the smallest variation you want to keep. Thin geometry such as a door lining or a moulding is narrower than a coarse texel, so it gets very few samples, and each sample can be dominated by whatever light happens to reach it.

The house's lightmaps use 10 texels per metre, so a texel is 10 cm. The inside lining of the door frame runs 8.8 cm through the wall, so its chart had two texels across: one on its corridor edge and the next 1.2 cm past its room edge. Every point on the face blended those two samples, and the corridor edge's sample carried the corridor lamps' light. That light covered the whole face and bled onto the casing next to it.

![The casing beside the hinge with the corridor circuit's baked light in red](/images/2026-10-17-door-gaps-cloth-sheen/door-casing-bake-glow.jpg "A debug view of the casing beside the hinge. The red is the corridor circuit's baked light, coming from the lining's single corridor-edge texel.")

The rule I added is that any chart axis narrower than two texels gets three samples, on its two edges and in its middle, using a per-axis density on each chart. The middle sample means the face reads light from its centre rather than from one edge. It applies to every thin face of every glTF, including trim edges, frame mouldings and stops. The house's lightmap grew about 10%, from 18.1 to 19.9 MB, and the hallway's from 348 thousand to 391 thousand texels.

With the parlor dark, the flashlight off and the image boosted eight times, pixels brighter than 4/255 around the door fell from 9,465 to 316. With every circuit off the scene has 264, so the rest is noise. The dining room's door shows zero. GPU time moved by +0.3% to +3% per benchmark pose, 0.01 to 0.04 ms.

![Light around the closed parlor door before and after](/images/2026-10-17-door-gaps-cloth-sheen/door-gap-before-after.jpg "The parlor door from inside with the room dark and the image boosted eight times. Before (left): thin lines of light along the door's edges. After (right): none.")

## Furniture that did not look old

The shine on the furniture was real. I had given the mahogany a roughness between 0.32 and 0.72, a varnished finish, and at a low angle the dining lamp drew a lacquer streak across the table top. I had checked only the walls, at 0.94.

> **Background: roughness, GGX and Fresnel.** In physically based rendering a surface's specular reflection comes from microscopic facets, and roughness describes how widely their normals scatter. My shader converts perceptual roughness to `alpha = roughness^2` and uses the GGX distribution, `D = alpha^2 / (pi * ((n.h)^2 * (alpha^2 - 1) + 1)^2)`, where `h` is the vector halfway between the view and the light. `D` peaks when `h` equals the surface normal, at `1 / (pi * alpha^2)`: about 30 at roughness 0.32 and about 0.5 at roughness 0.9. A rough surface spreads the same light over a much wider range of angles, so the highlight is wide and dim. The Fresnel term rises towards 1 at grazing angles for every material, and a low lamp, a table top and a viewer at table height are the grazing case. A moderately rough finish still produces a long bright streak there.

I made the old finishes dull, as an old house's would be: mahogany 0.72 to 0.94, velvet 0.88 to 0.96 (from 0.70 to 0.90), door wood 0.68 to 0.92 (from 0.42 to 0.75), painted trim 0.72 to 0.92, picture-frame wood 0.70 to 0.88, and cot and kitchen paint 0.78 to 0.88. The bath's enamel, the mirror and the brass stay glossy, since that is what they are. From above under the flashlight, the brightest highlight on the table top fell from 207 to 190 at the 99.5th percentile.

![The dining table with the lamp lit, before and after](/images/2026-10-17-door-gaps-cloth-sheen/table-sheen-before-after.jpg "The dining table from table height with the lamp lit. Left: a varnish sheen across the top. Right: matte.")

## Why velvet needs its own model

With the furniture matte, the velvet read as smooth painted cloth, because velvet does not behave like a varnished surface. Velvet, and to a lesser degree linen and wool, has short fibres that stand up from the weave. Looking straight at it, you see down between the fibres into shadow, so it reads dark. At edges and folds you look across the sides of the fibres, which catch the light, so it reads lighter. The result is a pale rim around the silhouette with no highlight, strongest when both light and viewer are at grazing angles.

A normal specular lobe peaks when the half vector `h` equals the normal, a mirror-like geometry. A cloth lobe must peak the other way. The glTF extension `KHR_materials_sheen` specifies the Charlie distribution from Estevez and Kulla (2017), whose shape is inverted compared with GGX:

```hlsl
D_Charlie = (2 + 1/alpha) * pow(sin(theta_h), 1/alpha) / (2*pi)   // alpha = roughness^2
```

Here `theta_h` is the angle between `h` and the normal. The term is zero when `h` equals the normal and largest when `h` lies in the surface plane, which happens when view and light are both near grazing. A smaller roughness makes the lobe narrower. A fitted visibility function replaces the usual shadowing term.

The sheen is a layer on top of the base material, so the base must give up the light the layer takes, or the cloth would reflect more than it receives. The shader scales the base by `1 - max(sheenColor) * albedo(NoV)`, where `albedo` is the fraction of light the white sheen lobe reflects from a given view angle, using a fit valid for roughness 0.2 to 1. The same albedo lets ambient light light the sheen, which keeps the rim visible on cloth in a dark room.

The inputs are two numbers from the model file, `sheenColorFactor` and `sheenRoughnessFactor`, and Blender exports the same extension. Materials without sheen skip the code, which lives in its own include because the scene shader has a 400-line budget.

My first values were too strong. Under the flashlight they washed the whole armchair pink, including the faces turned toward me. I halved the colour and narrowed the velvet's lobe from roughness 0.45 to 0.35 so that the change sits at the edges. Velvet now uses sheen colour 0.15, 0.065, 0.045 at roughness 0.35, linen 0.05 at 0.6, and wool 0.035 to 0.04 at 0.7.

A test checks the model: the fitted albedo is within 0.035 of a numerically integrated lobe at roughness 0.2 to 1 and five view angles, a white surface under a white sheen reflects at most 1.06, which is the base BRDF's own fit error, and the lobe is reciprocal and reflects more than four times as much near grazing as near head-on.

![The sheen's contribution as a difference map](/images/2026-10-17-door-gaps-cloth-sheen/sheen-difference.jpg "After minus before, boosted six times. The change is dark on faces that look at the camera and bright along the edges.")

The difference map shows the change smallest on the back facing the camera and largest along the silhouette and the arm tops. Under the flashlight the chair's mean brightness rose by 2.1/255. Under the room's own lamp it is very small, 0.07/255, because the lamp is behind and above the chair and the faces I see are lit almost head-on, where velvet barely shows sheen. The bed changes little because linen and wool are faint by design. This is a subtle effect and I am keeping it that way.

## Results and limits

The doors are sealed against light, the furniture reads as old, and the velvet has a rim.

A closed door still leaves a 2 mm gap over its threshold, so a lit corridor shows a hairline under it, which is realistic. Rect lights add no sheen, sheen textures are not read, and library materials have no sheen field yet. The hallway scene still has the old 15 cm light fades.
