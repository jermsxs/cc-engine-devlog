---
title: Dry ground, stones and puddles that read as water
date: 2026-11-01
order: 3
summary: A leftover wet film had greyed the woods path. I removed it, added stones, and fixed three causes that made puddles look like pale blobs.
topics: outdoors, materials
cover: /images/2026-11-01-woods-ground-and-puddles/after-close.jpg
---

Once the walled path was in place, I compared the woods with my reference frames again and listed what still separated them. The ground came first. In the references the path is dark brown earth with mossy stones, and in my scene it was a pale grey ribbon. The puddles were the second problem. In the references water lies dark in the path and mirrors the trees. Mine were pale blobs with the leaf litter showing through.

> **In short**
>
> - **Goal:** make the path read as dark earth with stones, and the puddles as water that reflects the trees.
> - **Approach:** measure the ground against the reference, find what greyed it, then trace the puddle fault through reflection probes, screen-space reflections and specular anti-aliasing.
> - **What worked:** switching off a leftover wet film, probes that serve only standing water, and keeping water out of specular anti-aliasing.
> - **What did not:** a renderer change to sample reflections toward the reflected direction made the path only 2.5% darker, so I reverted it.
> - **Result:** a close puddle fell from a mean luma of 0.287, paler than the ground, to 0.167, darker than the earth at 0.169 around it.

![The puddle after](/images/2026-11-01-woods-ground-and-puddles/after-close.jpg "After: dark water that mirrors the trunks, with matte earth around it.")

## Why the path was grey

The brightness of the ground was close to the reference, but the colour was not. At the reference pose, with the editor's flashlight off, the reference measures a mean luma of 0.176 and a saturation of 0.354, and mine measured 0.202 and 0.315.

The cause was a setting left over from the weather work: the day woods still had rain wetness at 0.6. Water on a porous surface such as earth does two things. It fills the gaps between grains and reduces the light that scatters back out, so the colour gets darker and more saturated. It also lays a thin smooth layer on top, which reflects the environment like a weak mirror. A real-time renderer models both. The albedo is darkened, and the roughness is lowered so that the specular reflection becomes sharper and stronger. The reflection comes from the environment around the surface, in my engine from the reflection probes and the sky.

That last step is where the path went wrong. A reflection probe stores the light arriving from all directions at one point. For a rough surface the specular lookup falls back to the irradiance around the surface normal, a blurred average of everything above the surface. Over the path the normal points up, and straight up is open sky. The wet film therefore added a pale, sky-coloured sheen on top of the darkened earth, and the mud lost its own colour and read like concrete. Overall brightness hardly changed, which is why the mean luma looked fine and the image still looked wrong.

I first tried to fix this in the renderer by sampling the irradiance toward the reflected direction, with a new probe slot and a blend toward the dominant direction. It made the path 2.5% darker and no more, which is too little for the added complexity, so I reverted it. The scene was the real problem. With rain wetness at 0, the earth shows its own brown, and saturation is 0.343 against the reference's 0.354. The ground is still too bright, 0.208 mean luma against 0.176, and too even. It needs patches of sun and shade.

## Stones along the path

The references also have stones along and partly on the path. I added them as a second scatter layer with the path tool, using six rock templates from 1 m outside the path edge to 0.5 m inside it, so that some sit on the path. Density is 0.5 per square metre with at least 0.35 m between stones. Scale runs from 0.6 to 1.4, and each stone is sunk 3 cm into the ground, so it reads as part of the surface and not as an object lying on it. That placed 316 stones and cost nothing I could measure: the 1440p benchmark over 12 poses moved between -2.8% and +1.5%, within noise.

## Why the puddles looked like blobs

Standing water is a layer in the ground material. A wet decal supplies a water amount, its coverage multiplied by its opacity and shaped so that the water settles into the lowest part of the relief. That amount blends the pixel toward water: roughness goes to 0.06, the albedo toward a dark mud brown, and the normal toward the flat geometric normal, since water lies level whatever the mud under it looks like. I traced three separate causes of the pale blobs.

### The probes were somewhere else

The woods had six reflection probes, placed for the first six puddles, in boxes 3 to 4 m across. The path tool had since scattered 17 puddles, and they lay outside every box. A smooth surface outside all probes falls back to the irradiance around its normal, which over the path is open sky. That gave a uniform cream sheen, the grey I had seen.

How strongly water reflects depends on the viewing angle through the Fresnel effect. Looking straight down at water, only about 2% of the light is reflected and the rest enters the water. Looking along the surface at a grazing angle, nearly all of it is reflected. Schlick's approximation is `F = R + (1 - R) * (1 - cos(theta))^5`, where `R` is the head-on reflectance, about 0.02 for water with its refractive index of 1.33, and `theta` is the angle between the view and the normal.

The renderer must then supply what the mirror shows, and the two common sources each fail somewhere. A reflection probe is a cube map captured from one point. A lookup is cheap, but reflections of nearby objects are wrong in position unless the probe sits close to the surface. Screen-space reflections march a ray through the depth buffer in the reflected direction and use what the screen shows at the hit. They track real geometry but cannot show anything off screen or hidden, and a ray that leaves the screen has to fall back to a probe. For standing water, probes are the main source and need to be near the water.

### Screen-space reflections never traced the puddles

Screen-space reflections read the roughness stored by the depth prepass and trace only pixels below a cut-off, 0.12 in the woods. The prepass has no relief, so a decal's water there stopped at its opacity of 0.85, and the stored roughness came out about 0.2, above the cut-off. In the lit pass the relief floods the puddle and the roughness is 0.06. The pass that decided what to trace and the pass that shaded the pixel disagreed. I confirmed it with a temporary debug colour and the cut-off raised: the rays did hit, and I reverted the test.

### Specular anti-aliasing roughened the mirror

A bumpy surface can have detail finer than a pixel, and shading one sample per pixel then aliases, so highlights sparkle and crawl. The standard remedy treats the unresolved detail as roughness: where the normals vary a lot across a pixel's footprint, the shader raises the roughness, which widens the highlight and stops the flicker. That is right for rough ground and wrong for a mirror. At the water's edge the normal blends from the earth's bumpy normal to the flat water normal over a short distance. The filter read that as detail and lifted the water's roughness of 0.06 to between 0.12 and 0.3, which blurred the mirror and also put it above the cut-off.

## The fixes

- **Standing water is excluded from specular anti-aliasing.** Wet decal water and rain puddles carry a flag, and surfaces with it keep their own roughness.
- **The prepass fills the water.** In the prepass, a wet decal's water now reaches the relief's deepest point, so the reflections trace all of it. The weight in the lit pass still decides what shows.
- **Water-only probes.** Each puddle now carries a reflection probe: a box 1.8 by 3 by 1.8 m captured 0.1 m above the water, so low-angle reflections still look out at the trunks. A first attempt with 5 m boxes put a sheen on the matte earth around each puddle, about 6% brighter, and I do not want shiny ground. Only standing water takes such a probe, and the ground keeps the light of the volume it was already in. These probes are listed last, so a dry pixel loops over none of them and not all 40.
- **Silty water.** Under standing water the albedo goes 85% of the way to a dark mud brown. My first value, 0.055, was lighter than the darkened bottom it replaced and made the puddle paler. The second, 0.024, was right.

The water-only probes exposed a smaller problem in the editor. Probes are baked per entity id, and every rebuild of the path made the puddles under new ids, so one rebuild silently dropped 17 of 23 probes. The replace operation now reuses an id that it is removing in the same step, so a copy made again under its name keeps its id, and undo restores it. I also raised puddle density from 0.05 to 0.1 per square metre, set the water opacity to 0.65, and added a long puddle 5 m ahead of the reference pose.

## Results

![The puddle before](/images/2026-11-01-woods-ground-and-puddles/before-close.jpg "Before: a pale grey blob with the leaf litter showing through.")

I measured the puddle in a close view with the editor flashlight off. The puddle's luma went from 0.287 to 0.167, and the ground beside it stayed at 0.172 before and 0.169 after. The puddle is now darker than the earth around it, and the earth did not change. The reference pose has a mean luma of 0.207 against the reference's 0.176, and a saturation of 0.342 against 0.354.

![Puddles along the path, enlarged](/images/2026-11-01-woods-ground-and-puddles/after-puddles-ahead.jpg "The puddles ahead on the path, enlarged. The bright specks are sky gaps in the canopy reflected in the water.")

The 1440p benchmark over 12 poses was 0.8% to 3.8% faster than the previous run at every pose, including poses with no puddles, so I count it as noise. Nothing got slower. I did not check the night woods, which share the shader changes.

Some differences remain. The puddle outlines are still the decal's blob shape, and water in ruts or a long thin decal would match the reference better. The reflections are darker than in the reference, because my canopy closes over the path where the reference opens to pale sky. Each puddle costs a probe and 40 of 64 are used, so many more puddles would need one shared probe for each stretch of path. The stones read paler and greyer than the reference's dark mossy ones. And the ground is still too bright and too even, with no roots or fallen branches yet.
