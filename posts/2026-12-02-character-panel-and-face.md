---
title: An editor panel, a C# face API and a lookdev scene for Mara
date: 2026-12-02
order: 2
summary: An editor panel for building characters and posing faces, a C# face API with eased expressions, and a neutral scene for comparing a character.
topics: faces, editor
cover: /images/2026-12-02-character-panel-and-face/hallway-mara-startled.jpg
---

The first version of my character, Mara, was a finished mesh in a hallway, but two parts of the tool around her did not exist. Nothing in the editor let me build a character or pose her face, and a script could not change her expression. The model also still fell short of the reference pictures, with gaps in the face and hair. This post closes the first two gaps and adds a scene for judging the third fairly.

> **In short**
>
> - **Goal:** make faces something a designer can edit and a script can drive, and judge them in controlled light.
> - **Approach:** pose a face as a weighted sum of 34 morph targets, expose it to C# with eased changes and random blinks, add an editor panel with sliders and a build button, and compare in a neutral lookdev scene.
> - **What worked:** a script chooses an expression and C++ blends and draws it, so the face costs nothing while it stands still.
> - **What did not:** the hallway's warm, dark light made my comparison numbers measure the hallway, not the face.
> - **Result:** building Mara from the running editor took 107 seconds while the editor stayed at 145 fps, and the luma median against the reference portrait came to 0.166 against 0.178.

![Mara startled in the hallway](/images/2026-12-02-character-panel-and-face/hallway-mara-startled.jpg "In the running hallway game, a script has switched Mara to the Startled expression because the player looks straight at her from close.")

## Faces as weighted morph targets

A morph target is a stored set of vertex offsets from the neutral mesh. A face pose is the neutral face plus a weighted sum of those offsets. Mara has 34 of them, named in the ARKit style: `eyeBlinkLeft`, `eyeWideLeft`, `browInnerUpLeft`, `jawOpen`, `mouthPress` and so on. An expression is a list of names and weights. Startled, for example, is wide eyes, raised brows and a slightly open jaw:

```text
eyeWideLeft=0.7, eyeWideRight=0.7, browInnerUpLeft=0.8, browInnerUpRight=0.8,
browOuterUpLeft=0.5, browOuterUpRight=0.5, jawOpen=0.12, neckTense=0.4
```

The Animator component holds this text as its `expression`, with weights clamped to the range -1 to 1, and a `blink` flag. In the game, a blink happens at a random interval of 2 to 6 seconds. It takes 75 ms to close, stays shut for 40 ms and takes 170 ms to open. The random seed comes from the entity, so two faces do not blink in step. The blink is layered over the held expression as `e + (1 - e) * b`, where `e` is the held weight of the lid morph and `b` the blink amount. A lid that the expression already half closed can still close fully, and an expression that ignores the lids does not disturb them.

## A C# face API

Scripts reach the face through `Entity.Face`:

- `SetExpression(text, seconds)` eases to an expression given in the same text form;
- `SetMorph(name, weight, seconds)` changes one morph and keeps the rest;
- `Relax`, `Blinking`, `Expression` and `Exists` read or reset the state.

A change is eased from the face as it is to the new one with a smoothstep curve. A morph that one side leaves out counts as 0, so an expression that does not mention the jaw closes it. Blinks carry on throughout.

The first gameplay use is a script that keeps Mara calm while the player is far away. Within 2.5 m her face turns uneasy over a second. If the player then looks straight at her face from close (the view direction within 12 degrees of the line to her head), she is startled for 1.4 seconds and then settles to uneasy. She calms again once the player is a metre beyond the near distance. The face changes only when the mood changes, so a character standing still costs nothing. The core of the script is one method:

```csharp
void Become(Mood mood, float seconds)
{
    m_mood = mood;
    string expression = mood switch { Mood.Uneasy => Uneasy, Mood.Startled => Startled, _ => m_calm };
    Self.Face.SetExpression(expression, seconds);
}
```

The engine keeps the system that blends and draws the face in C++, and C# only chooses the expression. That follows the rule I set at the start: C# is for gameplay and C++ is for engine systems. In the hallway the scripts take 0.09 ms per frame in total, with 16 running.

## The Character panel

The editor panel has two parts. The first edits the character's spec file. Sections for Body, Skin, Eyes, Hair, Outfit and Face shape show every field with its default underneath. The defaults come from running the spec's own Python code on a worker thread, so they exist in one place and are not copied into C++.

Build saves the spec and runs Blender on a worker thread, through the same function the editor's tool server uses. A progress bar counts seconds and the editor keeps running. When Blender finishes, the mesh hot-reloads and a toast reports it. Building Mara this way reported "Built Mara in 107 s; reloaded 1 asset(s)", and the editor held 145 fps throughout.

The second part is the Expression section for the selected entity. It has one slider per morph the mesh has (34 for Mara, read from the mesh) and five presets: Neutral, Calm, Uneasy, Startled and Smile. Each drag is one undo step and the face in the viewport changes at once. The editor preview shows the held expression but not blinks.

![The Character panel in the editor](/images/2026-12-02-character-panel-and-face/character-panel-startled.jpg "The Character panel with the Startled preset applied to Mara in the lookdev scene.")

## A neutral scene for judging a face

> **Background: lookdev.** Look development means judging an asset under controlled conditions. A character is hard to judge in a game level, because the level's light changes with her position. Studios put the asset on a neutral stage with a plain background, known lights and a fixed exposure, so that a change to the asset is the only thing that differs between two images.

My first comparisons were made in the hallway, whose light is dark and warm by design, so the numbers showed the hallway more than the face. I built a lookdev scene entirely through the editor's tools: a grey backdrop, a warm key light from the side, a weak cool fill and a rim light, at an exposure of -1.5 EV. I compare from a three-quarter view with the editor's preview flashlight off, because the flashlight brightens everything and distorts the numbers.

## Moving toward the reference

I checked each change against the portrait with a comparison of luma (brightness), the 95th percentile of luma and saturation. The table shows my render first, then the reference.

| Step | Luma median | p95 | Saturation |
|---|---|---|---|
| Start (exposure -1, frontal key) | 0.239 / 0.178 | 0.513 / 0.439 | 0.197 / 0.257 |
| Fuller hair, thicker brows, warmer skin, neckline fixed | 0.260 / 0.178 | 0.543 / 0.439 | 0.192 / 0.257 |
| Lid and socket shading, brown irises, deeper lips; side key, -1.5 EV | 0.163 / 0.178 | 0.470 / 0.439 | 0.233 / 0.257 |
| The hair's azimuthal term | 0.166 / 0.178 | 0.485 / 0.439 | 0.237 / 0.257 |

The changes that moved the image:

- **Hair.** Three layers of cards that taper toward the tips, 95 strands in the atlas instead of 70, and a cut-out that dithers around its cutoff under temporal anti-aliasing, so card ends resolve as soft strands instead of hard spikes. A dither band of 0.8 left a visible stipple, so the band is 0.35.
- **Skin and eyes.** A warmer tone, shading in the lid sockets and along the lash line, browner irises and a deeper lip colour. Without the socket shading the eyes stared out of a flat mask.
- **The neckline.** Stair-steps along the neckline were holes in the skin beside the relaxed hem. They stayed with shadows off, so they were not shadows. Five rings of skin now stay under each hem instead of two.

![Mara in the lookdev scene before the pass](/images/2026-12-02-character-panel-and-face/lookdev-before-pass.jpg "Before: thinner hair, thinner brows and paler skin.")

![Mara in the lookdev scene after the pass](/images/2026-12-02-character-panel-and-face/lookdev-after-pass.jpg "After: fuller hair with soft ends, thicker brows, warmer skin and heavier lids.")

## Results

A script can now set a face and a designer can edit one, and a face change costs nothing unless it changes. The face script was tested on Mara's real mesh: halfway through a one-second change the jaw is half open (0.2 of 0.4), and at the end the face holds the expression exactly. The woods, which draw no characters, were unchanged in a frame-spike walk, and in the hallway the GPU time averages 3.7 ms at 1600 by 900 with Mara in view.

Limits remain. The face reads smoother and simpler than the references, with pores but no fine wrinkles. The edges of the top at the armhole and strap are ragged at a 2 to 3 mm scale, and twelve rings of skin under the hem changed no pixel of the close-up, so the edge belongs to the cloth. The shadow pass uses a hard cutoff, so hair cards cast hard-edged shadows on the face. Eye look-at is not built, and tools cannot yet set individual morph weights, only the Animator's expression text.
