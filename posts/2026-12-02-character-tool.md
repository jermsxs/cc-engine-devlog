---
title: The character tool, and Mara in the hallway
date: 2026-12-02
order: 1
summary: A character is one spec file that Blender builds into a skinned mesh, with MCP tools and engine shading for skin, eyes and hair, and my character Mara stands in the hallway.
tags: assets, materials, tools
cover: /images/2026-12-02-character-tool/hallway-start-view.jpg
---

The engine could render a hallway, a house and a wet forest, but it had no person in any of them. The only skinned meshes were a test figure and the enemy. I put the character work on a track of its own, Track D, and put the camera work (Track C) on hold to start it. The goal for the first night was a tool that makes a believable human with a detailed face, built next to Blender, and a character made with it standing in the hallway.

I had two references for the quality bar: a close-up portrait of one game heroine and a full-figure shot of another. Both characters are copyrighted, so I used the pictures only as targets for the measurements and copied nothing from them: no face, hair style or outfit. The character I made is an original one called Mara. She is a young woman with dark-brown hair to the jaw, a charcoal tank top, dark work trousers and boots. The work is on the branch `characters/track-d`. It is not merged to master and not pushed.

![Mara at the end of the hallway, seen from the player start](/images/2026-12-02-character-tool/hallway-start-view.jpg "Mara standing at the far end of the hallway, between the wall lamp and the window, in the view from the player start.")

## The pipeline

A character is one file, `Game/Characters/<name>.character.json`. It holds the body (the macro sliders of the MakeHuman model, such as age, weight and proportions), the face shape (named shape targets with weights), skin, eyes, hair, outfit and pose. Every field has a default in `Tools/AssetAuthoring/character_spec.py`, so a character file contains only the overrides. Mara's file is a name, a seed, a few skin values (freckles, moles, lip colour), the hair parting and fringe, and her iris and sclera colours.

```text
character.json  ->  Blender builder  ->  skinned glTF + textures  ->  engine shading  ->  hot reload
      ^                                                                    
  MCP tools / editor panel edit the spec and start the build
```

Blender stays the modelling tool. `build_character.py` runs headless, in about 100 seconds, and produces:

- **The body and face.** The base is the MakeHuman mesh that ships with the MPFB add-on in Blender. It is CC0, as are its shape targets, rig and weights. The spec shapes it, the head is subdivided once, and the geometry under the clothes is cut away.
- **Expression morphs.** MPFB has 34 expression units. The builder exports them as glTF morph targets under ARKit-style names such as `eyeBlinkLeft`, `jawOpen` and `mouthPress`. The next post covers how they are used.
- **Eyes, lashes, teeth and mouth.** The eyeball has a cornea bulge, sits on its own bone, and the teeth, gums and mouth interior follow the jaw.
- **Hair.** Cards grown from guide strands over the scalp, in layers.
- **Clothes.** A tank top, trousers and boots cut from the body's own faces, so they share its skin weights.
- **Textures.** Skin (a 4K head map and 2K body map), eyes, hair, lashes, teeth and cloth, all baked from procedural graphs.
- **A rig and a clip.** MPFB's game-engine skeleton with two extra eye bones, and a four-second Idle clip with the weight on one leg, relaxed arms and two slow breaths.

The output is a glTF with its buffer and textures, plus a `.blend` file for hand edits. A later build does not keep hand edits, so the `.blend` is for one-off fixes. I allowed only CC0 sources and downloaded nothing. The base mesh, targets and rig were already installed with Blender, and my scripts made everything else. Mara's buffer is 22 MB and her maps about 25 MB, so the character buffers and textures go through Git LFS. A rebuild would otherwise add about 47 MB to the repository history each time.

The mesh has 93,673 vertices and 144,028 triangles, 9 materials, 34 morph targets and one clip. I set the hero budget at 150k triangles, because the clothes and hair cards did not fit in the 120k I first planned.

### Fitting the clothes

Clothes took the longest. If I simply offset the body surface outwards, the tank top rippled along its hems and the trousers formed a skirt between the legs. I fixed it in these steps:

- the hems are relaxed with Taubin smoothing, because plain Laplacian smoothing shrinks the tubes and the bridge between the legs stayed in place;
- the legs are straightened into tubes from crotch to ankle;
- the top is tucked in;
- the straps are left out of the armhole test;
- the hem loops are protected from decimation.

### The MCP tools

The same pipeline is available to tools. The MCP server I built for the editor (so that scenes can be edited without the UI, by me or by an agent) now has four character tools:

| Tool | What it does |
|---|---|
| `character_list` | lists the specs, whether each is built, and whether the spec is newer than its mesh |
| `character_get` | returns a spec's own values |
| `character_set` | merges values into a spec; `null` removes a key and `create` makes a new character |
| `character_build` | runs Blender in the background, reports triangle, material and morph counts and warnings, and hot-reloads the mesh |

Every look-development round that night was a headless Release session: build, `render_screenshot` from a chosen camera, then `look_compare` against a reference.

## Morph targets in the renderer

A morph target is a stored set of vertex offsets from the neutral mesh. glTF writes them as `targets`. A face is posed by adding a weighted sum of these offsets to the base positions. I import them as sparse deltas over only the vertices a target touches, and keep them in the mesh cache. The renderer blends them on the CPU into the frame's skinning palette. Skinning then bends the already morphed vertices, so a smile stays on a head that turns. Only an object with a non-zero weight pays anything. The previous frame's blended result goes to the motion vectors, so a blink does not smear under TAA (I explained TAA in the earlier [temporal upscaler post](/posts/2026-11-05-temporal-upscaler/)).

CPU blending of the face range is cheap for one character. If I ever want a crowd of faces I will move it to a compute shader, but I did not build that.

## Shading skin

> **Background: why skin needs its own model.** A standard lit surface assumes light bounces off the top of the material. Skin is translucent. Light enters, scatters through the layers beneath the surface, and exits some distance away. This is subsurface scattering. Red light scatters furthest, which is why the edge of a shadow on a face has a warm red glow and why an ear lit from behind glows red. The visible result is a soft terminator, where light fades slowly from lit to dark, and low-contrast pores.
>
> The accurate way to render it is to blur the lighting over the surface with a profile that is wider for red than for blue. Screen-space versions (Jimenez) do this after lighting, with separable blurs. A cheaper approximation is pre-integrated skin rendering (Penner), which bakes the blur of a lit sphere into a function of the angle to the light and the surface curvature. At run time it acts as a diffuse term that wraps past the terminator. The wrap is wider for the channels that scatter further.
>
> Skin also has two layers of specular reflection. A thin film of oil gives a tight highlight, and the dry surface beneath gives a broader, weaker one. The pores and creases hold less specular light than open skin does.

My skin model is a wrap in the style of Penner's pre-integration, inside a pipeline of its own (`ScenePSSkin`). The other materials' shaders do not change, and they pay nothing. The pieces:

- **Per-channel wrap.** Each colour channel wraps its diffuse term by how far that channel scatters. The scatter amounts and radius come from the material.
- **A softer normal for red.** The channels see a normal that sits between the mapped normal and the smooth geometric normal, in proportion to their reach. The pores in the normal map therefore show in blue and are blurred away in red.
- **A red shadow edge.** Each channel's shadow opens by its reach, which gives the red glow at the edge of a shadow.
- **Two specular lobes.** A GGX lobe with 0.85 times the material's roughness and weight 0.85, plus a broader one with 1.3 times the roughness and weight 0.15, both scaled by a cavity map so that pores hold the specular back.
- **Transmission.** A thickness mask in the packed map (ears, the wings of the nose, the lids) lets red light through when the light is behind the surface.

The first version measured curvature per pixel with `fwidth`. On the face it came out blocky, with blotches on the cheeks. I replaced it with one typical curvature for the face, a radius of about a quarter of a centimetre, which is constant over the areas that matter. I did not build screen-space scattering. It remains an option if a close-up still reads hard.

## Shading eyes

> **Background: what makes an eye look wet and deep.** An eye is a sclera (the white) with a transparent dome, the cornea, bulging out over the iris. The cornea is wet, so it reflects light in a very sharp highlight, the catchlight. The iris sits slightly behind the dome, so when the eye turns, the iris appears to shift under the clear surface. The edge of the iris, the limbus, is darker and softer than the middle.

The eye pipeline (`ScenePSEye`) models these parts:

- **Refracted iris.** The iris lies a fixed depth under the apex of the cornea, and the dome thins to nothing at its rim. The view ray is bent into the cornea (refractive index 1.336, the value for the eye's fluids) and meets the iris plane to one side of where an unbent ray would. I sample the iris texture at that offset. The iris shifts behind the dome as the eye turns, and the limbus darkens at grazing angles.
- **Soft sclera.** The sclera and iris get a slight wrap, 0.15, since they scatter a little.
- **Wet specular.** The cornea has a roughness of 0.03 and an f0 of 0.025, so lamps and the flashlight produce a sharp highlight.

## Shading hair

> **Background: anisotropic highlights.** A hair strand is a thin cylinder. Light reflecting from a cylinder forms a highlight that stretches across the strand, not a round spot, and that moves along the strand when the light or the camera moves. Kajiya and Kay modelled this with the strand's tangent: the specular term depends on the sine of the angle between the tangent and the half vector. Scheuermann's refinement uses two lobes, with the tangent shifted a little in different directions. One lobe is a white highlight that sits toward the tip. The other is broader, tinted by the hair colour, and sits toward the root, standing for light that went through the strand and came back.
>
> Game hair is usually a set of flat cards textured with strand images and cut out with alpha. The shading cannot rely on geometry for each strand, so the strand direction comes from the card's texture coordinates.

My hair model has the two shifted lobes along the strand tangent, which comes from the card's V direction. A per-strand shift, hashed from the strand's column in the atlas, breaks up the highlight so that a card does not look like one sheet. The base diffuse is a wrapped term, because hair lets light through.

The first captures showed a problem. Under the held flashlight, the dark-brown hair read near-white. The next two images are from the entry that fixed it, shown here because it is the clearest picture of why hair needs an energy limit.

![Mara's hair under the flashlight, before the fix](/images/2026-12-02-character-tool/hallway-hair-flashlight-before.jpg "Before: the dark-brown hair reads near-white under the held flashlight.")

![Mara's hair under the flashlight, after the fix](/images/2026-12-02-character-tool/hallway-hair-flashlight-after.jpg "After: the same hair is dark brown with a soft sheen.")

The texture was not the cause. Its average is about 0.034 in linear light. With the two lobes turned off the hair was dark, so the lobes were responsible. A flashlight sits at the camera, so every strand that crosses the view is at the peak of the lobes at the same time. Kajiya-Kay is not energy conserving, and there the lobes returned about ten times the diffuse light.

The fix follows Marschner's model, in which a strand reflects around its whole circumference. Toward any one direction goes at most a quarter of the lobe, and most of that goes straight back. I added Marschner's azimuthal term, cos(phi / 2) / 4, where phi is the angle between the light and the view direction measured across the strand. I also hold the lobes to what a dielectric GGX lobe of the same width would reflect. The hair under the flashlight is now dark brown with a soft sheen.

## Mara in the hallway

I placed Mara at the far end of the hallway and set her out of the lighting bake (`inLightingBake: false`), because a character is not static geometry. The probe, reflection and lightmap keys still digest every object, including ones excluded from the bake, so placing her marked the hallway's bake stale. I rebaked. The light change was 0 percent and the worst spot was 0 percent.

Vertex occlusion needed one change. Hair and lash cards had baked dark rings round the eyes and shadowed the shoulders, so character cut-outs are no longer occluders.

The first close-ups showed several faults, which I fixed one at a time:

- **Lips far too big.** There were two causes. The comparison camera stood 0.44 m from the face and below it, and at that range a lens exaggerates whatever is nearest, so the comparison now stands at portrait distance. The held expression also had `mouthClose` at 0.4 with the jaw shut, which pushes the lips forward, so I dropped it.
- **Blotchy cheeks.** The per-pixel curvature described above.
- **Dark eye rings.** The vertex occlusion from the lashes.
- **Skin too glossy.** I raised the skin roughness from 0.58 to 0.66. I prefer matte surfaces in this engine, and skin is no exception.

![Mara face on, with no expression held](/images/2026-12-02-character-tool/mara-front-hallway.jpg "Mara face on at eye level in the hallway, with no expression held. The hem of the top is ragged.")

![Blender's preview portrait of Mara](/images/2026-12-02-character-tool/blender-preview-front.jpg "The builder's own Eevee preview portrait, for a quick look before the engine render.")

## Results

I compared renders with the two reference pictures by luma on display values. The hallway is darker and warmer than the references by design, so the numbers only show the distance and do not need to match.

| View | Luma median (mine / reference) | p95 | Saturation |
|---|---|---|---|
| Close-up portrait | 0.102 / 0.178 | 0.392 / 0.439 | 0.407 / 0.257 |
| Full figure | 0.061 / 0.219 | 0.454 / 0.789 | 0.403 / 0.334 |

In the hallway from the player start, headless in Release at 1280 by 720 over 60 frames, the GPU time went from 1.62 ms without Mara to 1.78 ms with her, which is 0.16 ms, all in the scene pass. The CPU time went from 1.62 ms to 1.77 ms.

New `CharacterTests` cover Mara's import (34 morphs, both blink sides, the shading models), the blend and its packing, the cache round trip, the face, and the spec tools. The first full Release run passed 128 of 130 tests. Both failures came from Mara. `EnemyTests` expected exactly 16 animators and the hallway now has two of its own. The diagnostics test held her to the 50k prop budget. I gave the `Meshes/Characters/` folder the 150k hero budget in the validation, and both pass.

I also checked that nothing else got slower. The woods hold no characters, but the frame-spike walk failed twice on a worst frame, 17.3 ms with 1 spike and then 19.4 ms with 4 spikes, all waits on present. To find out whether Track D caused them I built the commit before it in a separate checkout and walked both builds in turn.

| Build | Woods mean | Worst frame | Spikes |
|---|---|---|---|
| Before Track D | 9.85 ms | 15.4 ms | 2 |
| Track D, walk 1 | 9.88 ms | 17.3 ms | 1 |
| Track D, walk 2 | 9.93 ms | 19.4 ms | 4 |
| Track D, walk 3 | 9.91 ms | 11.1 ms | 0 |

The means match within 0.1 ms. The present-wait spikes come and go from run to run with or without Track D, and the old build also failed the 15 ms limit that night. The full validation also passed after one failure: the editor smoke test hit its 60 s limit once because the Debug editor compressed Mara's three 4K maps and 2K maps with an empty texture cache. That took 68.5 s cold and 10.8 s once cached.

## Open issues

- Compared with the references the face is less refined: the brows are thin and there is little fine detail up close.
- The hair is a flatter mass than layered strands.
- The boots are simple.
- Hair-card shadows leave a hard-edged lighter patch on the face in a three-quarter view, because the shadow pass uses a hard cutoff.

The next post covers the editor panel, the C# face API and a look-development scene for comparing the character with references.
