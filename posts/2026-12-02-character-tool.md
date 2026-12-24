---
title: A character tool: one spec file to a skinned, shaded person
date: 2026-12-02
order: 1
summary: A character is one spec file that Blender builds into a skinned mesh with expression morphs, plus engine shading for skin, eyes and hair.
topics: faces, editor
cover: /images/2026-12-02-character-tool/hallway-start-view.jpg
---

The engine could render a hallway, a house and a wet forest, but nobody lived in any of them. The only skinned meshes were a test figure and an enemy. I wanted a tool that makes a believable human with a detailed face, built alongside Blender, and a first character made with it standing in the hallway. I used two reference pictures only as targets for measurements and copied nothing from them: no face, hairstyle or outfit. The character I made is original. She is called Mara, a young woman with dark-brown hair to the jaw, a charcoal tank top, dark work trousers and boots.

> **In short**
>
> - **Goal:** a tool that turns a short description of a person into a skinned, animated, believable character in the engine.
> - **Approach:** one spec file per character, a Blender builder that outputs glTF with expression morphs, and engine shading models for skin, eyes and hair.
> - **What worked:** skin with per-channel light wrap and two specular lobes, a refracting eye, and two-lobe hair.
> - **What did not:** the first hair model turned dark-brown hair near-white under the flashlight, because its highlight lobes created light instead of conserving it.
> - **Result:** Mara costs 0.16 ms of GPU time in the hallway (1.62 to 1.78 ms at 1280 by 720).

![Mara at the end of the hallway, seen from the player start](/images/2026-12-02-character-tool/hallway-start-view.jpg "Mara standing at the far end of the hallway, between the wall lamp and the window, as seen from the player start.")

## From a spec to a skinned mesh

A character is one file, `Game/Characters/<name>.character.json`. It holds the body (macro sliders such as age, weight and proportions), face shape, skin, eyes, hair, outfit and pose. Every field has a default in the builder's own code, so a character file contains only overrides. Mara's file is a name, a seed, a few skin values (freckles, moles, lip colour), the hair parting and fringe, and her iris and sclera colours.

```text
character.json  ->  Blender builder  ->  skinned glTF + textures  ->  engine shading  ->  hot reload
      ^
  editor tools edit the spec and start the build
```

Blender stays the modelling tool. The builder runs headless in about 100 seconds and produces:

- **Body and face.** The base is the MakeHuman mesh that ships with an add-on for Blender. It is CC0, like its shape targets, rig and weights. The spec shapes it, and the geometry under the clothes is cut away.
- **Expression morphs.** 34 expression units, exported as glTF morph targets with ARKit-style names such as `eyeBlinkLeft` and `jawOpen`.
- **Eyes, lashes, teeth and mouth.** The eyeball has a cornea bulge and its own bone, and the teeth, gums and mouth interior follow the jaw.
- **Hair.** Cards grown from guide strands over the scalp, in layers.
- **Clothes.** A top, trousers and boots cut from the body's own faces, so they share its skin weights.
- **Textures and animation.** Skin, eye, hair and cloth maps baked from procedural graphs, a rig with two extra eye bones, and a four-second idle clip.

I allowed only CC0 sources and downloaded nothing: the base mesh, targets and rig were installed with Blender, and my scripts made everything else. The mesh has 93,673 vertices, 144,028 triangles, 9 materials, 34 morph targets and one clip. I set the budget for a hero character at 150,000 triangles, because clothes and hair cards did not fit in the 120,000 I first planned.

The editor's automation interface has four character tools. `character_list` shows each spec and whether its mesh is stale, `character_get` returns a spec's own values, `character_set` merges values into it, and `character_build` runs Blender in the background, reports counts and warnings, and hot-reloads the mesh.

Clothes took the longest. Offsetting the body surface outward made the top ripple along its hems and the trousers form a skirt between the legs. The fix relaxed hems with Taubin smoothing, which unlike plain Laplacian smoothing does not shrink tubes, straightened the legs into tubes, tucked the top in and protected hem loops from decimation.

## Morph targets in the renderer

A face is posed by adding a weighted sum of morph offsets to the neutral vertex positions. I import them as sparse deltas over only the vertices a target touches, and blend them on the CPU into the frame's skinning palette. Skinning then bends the already morphed vertices, so a smile stays on a head that turns. Only an object with a non-zero weight pays anything. The previous frame's blended result goes to the motion vectors, so a blink does not smear under temporal anti-aliasing.

## Shading skin

> **Background: why skin needs its own model.** A standard surface assumes light bounces off the top of the material. Skin is translucent: light enters, scatters through layers beneath the surface and exits some distance away. Red scatters furthest, which is why the edge of a shadow on a face glows warm and why an ear lit from behind glows red. The result is a soft terminator, where light fades slowly from lit to dark, and low-contrast pores. Skin also has two specular layers: a thin film of oil gives a tight highlight, and the dry surface beneath gives a broader, weaker one.
>
> The accurate way to render this is to blur the lighting over the surface with a profile wider for red than for blue. A cheaper approximation, pre-integrated skin (Penner), bakes that blur into a diffuse term that wraps past the terminator, wider for the channels that scatter further.

My skin model is a wrap in the style of Penner's, in its own pipeline, so other materials pay nothing:

- **Per-channel wrap.** Each colour channel wraps its diffuse term by how far that channel scatters.
- **A softer normal for red.** Channels see a normal between the mapped one and the smooth geometric one, in proportion to their reach, so pores show in blue and blur away in red.
- **Two specular lobes.** A GGX lobe at 0.85 times the roughness with weight 0.85, and a broader one at 1.3 times with weight 0.15, both scaled by a cavity map so that pores hold the specular back.
- **Transmission.** A thickness mask (ears, nose wings, lids) lets red light through when the light is behind the surface.

The first version measured curvature per pixel with `fwidth`, and on the face it came out blocky, with blotches on the cheeks. I replaced it with one typical curvature for the face, a radius of about a quarter of a centimetre, which is constant over the areas that matter.

## Shading eyes

An eye is a white sclera with a transparent, wet dome, the cornea, bulging over the iris. The iris sits slightly behind the dome, so as the eye turns it appears to shift under the clear surface. The eye shader models this: the view ray bends into the cornea at a refractive index of 1.336, meets the iris plane to one side of where an unbent ray would, and the iris texture is sampled at that offset. The cornea has a roughness of 0.03, so lamps leave a sharp highlight.

## Shading hair

> **Background: anisotropic highlights.** A hair strand is a thin cylinder, so its highlight stretches across the strand and moves along it as the light or camera moves. Kajiya and Kay modelled it with the strand's tangent. Scheuermann's refinement uses two lobes with the tangent shifted a little in opposite directions: a white one toward the tip, and a broader one tinted by the hair colour toward the root.

My hair has two shifted lobes along the tangent, which comes from the card's V direction, and a per-strand shift hashed from the strand's column in the atlas so a card does not look like one sheet.

The first captures showed a failure. Under the held flashlight, the dark-brown hair read near-white.

![Mara's hair under the flashlight, before the fix](/images/2026-12-02-character-tool/hallway-hair-flashlight-before.jpg "Before: the dark-brown hair reads near-white under the held flashlight.")

![Mara's hair under the flashlight, after the fix](/images/2026-12-02-character-tool/hallway-hair-flashlight-after.jpg "After: the same hair is dark brown with a soft sheen.")

The texture was not the cause: its average is about 0.034 in linear light, and with the lobes off the hair was dark. A flashlight sits at the camera, so every strand across the view is at the peak of both lobes at once. Kajiya-Kay does not conserve energy, and there the lobes returned about ten times the diffuse light. The fix follows Marschner's model, where a strand reflects around its whole circumference, so toward any one direction goes at most a quarter of the lobe. I added his azimuthal term, cos(phi / 2) / 4, where phi is the angle between light and view measured across the strand, and held the lobes to what a dielectric GGX lobe of the same width would reflect.

## Putting her in the hallway

I excluded Mara from the lighting bake, since a character is not static geometry, and rebaked. Vertex occlusion needed one change: hair and lash cards had baked dark rings round the eyes, so character cut-outs are no longer occluders.

The first close-ups showed faults that I fixed one at a time. The lips looked far too big for two reasons: the comparison camera stood 0.44 m from the face, where a lens exaggerates whatever is nearest, and the held expression pushed the lips forward with `mouthClose` at 0.4. The cheeks were blotchy because of the per-pixel curvature above. Skin was too glossy, so I raised its roughness from 0.58 to 0.66, because I prefer matte surfaces in this engine.

![Mara face on, with no expression held](/images/2026-12-02-character-tool/mara-front-hallway.jpg "Mara face on at eye level in the hallway, with no expression held. The hem of the top is ragged.")

## Results

In the hallway from the player start, headless at 1280 by 720, GPU time went from 1.62 ms without Mara to 1.78 ms with her, all of it in the scene pass. I also checked that nothing else got slower. The woods draw no characters, and a frame-spike walk of the build with Mara matched the build before her within 0.1 ms on the mean (9.88 against 9.85 ms). Occasional present-wait spikes came and went with or without her.

Compared with the references the face is less refined, with thin brows and little fine detail up close. The hair is a flatter mass than layered strands, the boots are simple, and the hair cards cast hard-edged shadows on the face in a three-quarter view, because the shadow pass uses a hard cutoff.
