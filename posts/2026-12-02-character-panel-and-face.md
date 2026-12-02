---
title: The Character panel, a C# face API and a lookdev scene
date: 2026-12-02
order: 2
summary: I add an editor panel for building characters and posing faces, a C# face API, a lookdev scene for comparing characters, and a pass that brings Mara closer to the references.
tags: tools, scripting, animation
cover: /images/2026-12-02-character-panel-and-face/hallway-mara-startled.jpg
---

The first pass of the night produced a character, but I checked it against the goal and it fell short in two ways. The model did not yet match the references, with gaps in the face and hair and numbers far from the targets. And two parts of the tool I had planned did not exist: an editor panel and a face API for scripts. This entry closes both and adds a scene made for comparing characters. The work is on the branch `characters/track-d`, which is not merged to master and not pushed.

![Mara startled in the hallway](/images/2026-12-02-character-panel-and-face/hallway-mara-startled.jpg "In the running hallway game, Mara's CharacterMood script has switched her to the Startled expression because the player looks straight at her from close.")

## Morph targets and blinks

The previous post explained that a morph target is a stored set of vertex offsets, and that a face pose is a weighted sum of them. Mara has 34 of them. They are the units of the facial action coding system, named in the ARKit style: `eyeBlinkLeft`, `eyeWideLeft`, `browInnerUpLeft`, `jawOpen`, `mouthPress`, `mouthFrown` and so on. A pose is a list of name and weight pairs, and an expression is such a list. Startled, for example, is wide eyes, raised inner and outer brows and a slightly open jaw:

```text
eyeWideLeft=0.7, eyeWideRight=0.7, browInnerUpLeft=0.8, browInnerUpRight=0.8,
browOuterUpLeft=0.5, browOuterUpRight=0.5, jawOpen=0.12, neckTense=0.4
```

The Animator component holds an `expression` string in this form, with weights clamped to the range -1 to 1, and a `blink` flag. In the game, blinking closes `eyeBlinkLeft` and `eyeBlinkRight` at a random interval between 2 and 6 seconds. A blink takes 75 ms to close, stays shut for 40 ms and takes 170 ms to open. The random seed comes from the entity, so two faces do not blink together. The blink is layered over the held expression with `e + (1 - e) * b`, where `e` is the held weight and `b` the blink amount. The lids can close fully even when the expression has already half closed them, and an expression that has no effect on the lids is not disturbed.

The editor preview shows the held expression and not the blinks.

## The C# face API

Scripts get the face through `Entity.Face`, in native API version 9. The members are:

- `SetExpression(text, seconds)`, which eases to an expression given as the same text;
- `SetMorph(name, weight, seconds)`, which changes one morph and keeps the rest;
- `Relax`, `Blinking`, `Expression` and `Exists`.

A change is not an instant swap. The animation system eases from the face as it is to the new one with a smoothstep curve. A morph that one side leaves out counts as 0, so an expression that does not mention the jaw closes it. The blinks carry on during the change.

I wrote `Game/Scripts/CharacterMood.cs` on top of it, as the first gameplay use. The script keeps Mara calm when the player is far away. Within 2.5 m her face turns uneasy over a second. If the player then looks straight at her face from close (the view direction within 12 degrees of the line to her head), she is startled for 1.4 seconds and then settles to uneasy. She calms again once the player is a metre beyond the near distance. The face only changes when the mood changes, so a character standing still costs nothing. The core of the script is one method:

```csharp
void Become(Mood mood, float seconds)
{
    m_mood = mood;
    string expression = mood switch { Mood.Uneasy => Uneasy, Mood.Startled => Startled, _ => m_calm };
    Self.Face.SetExpression(expression, seconds);
}
```

The engine keeps the system that blends and draws the face in C++, and C# only chooses the expression. This follows the rule I set at the start of the project: C# is for gameplay and C++ is for engine systems.

Mara in the hallway runs this script. The game log lists "CharacterMood on Mara" among 16 running scripts, and the scripts take 0.09 ms per frame in total. The capture camera looks straight at her from 2 m, so she plays Startled, as in the image at the top. Her resting expression in the hallway named `mouthSmileLeft`, a morph her mesh does not have, so I changed it to `mouthPress`.

## The Character panel

The editor panel is under Window, Show Panel, Character (`Panels/CharacterPanel.cpp`). It has two parts.

The first part edits the spec. Pick a character, and the Body, Skin, Eyes, Hair, Outfit and Face shape sections edit the values in the spec file. Save writes them. The panel shows every field with its default underneath, and the defaults come from running `character_spec.py` with Blender's own Python on a worker thread. They are not copied into C++, so the defaults exist in one place.

Build saves the spec and runs Blender on a worker thread. It is the same `BuildCharacter` function that the `character_build` MCP tool uses, which I moved out of the tool. A progress bar counts the seconds and the editor keeps running. When Blender finishes, the mesh hot-reloads and a toast reports the result. Building Mara from the running editor reported "Built Mara in 107 s; reloaded 1 asset(s)", and the editor stayed at 145 fps throughout.

The second part is the Expression section for the selected entity. It has one slider for every morph the mesh has (34 for Mara, read from the mesh) and five presets: Neutral, Calm, Uneasy, Startled and Smile. The sliders write the Animator's `expression`. Each drag is one undo step, and the viewport face changes at once.

![The Character panel in the editor](/images/2026-12-02-character-panel-and-face/character-panel-startled.jpg "The Character panel with the Startled preset applied to Mara in the lookdev scene: wide eyes, raised brows and a slightly open mouth.")

## The lookdev scene

> **Background: what a lookdev scene is.** Look development means judging an asset under controlled conditions. A character is hard to judge in a game level, because the level's light changes with her position. Film and games studios put the asset in a neutral stage, with a plain background, a known set of lights and a fixed exposure, so that a change to the asset or its materials is the only thing that changes between two images. A comparison with a reference is only meaningful if the lighting is similar and stays the same from one test to the next.

My first compares were made in the hallway, whose light is dark and warm by design, so the numbers showed the hallway more than the face. I made `Demo/Lookdev/lookdev.entity_scene.json`, entirely through the MCP tools. A new tool, `scene_new`, is File > New for tools. It starts an untitled scene with a floor, a light and a player start. I then added a grey backdrop, a warm key light from the side, a weak cool fill and a rim light, and set the exposure to -1.5 EV. Mara stands in it with a slightly heavy-lidded expression. The compare against the portrait reference is now made from a three-quarter view with the preview flashlight off. I turn the flashlight off because the editor's preview flashlight brightens everything and distorts the numbers.

## Closer to the references

Each change was checked with `look_compare` against the portrait. The table gives my render first, then the reference.

| Step | Luma median | p95 | Saturation |
|---|---|---|---|
| Start of the pass (exposure -1, frontal key) | 0.239 / 0.178 | 0.513 / 0.439 | 0.197 / 0.257 |
| Fuller hair, thicker brows, warmer skin, neckline fixed | 0.260 / 0.178 | 0.543 / 0.439 | 0.192 / 0.257 |
| Lid and socket shading, brown irises, deeper lips; side key, -1.5 EV, heavier lids | 0.163 / 0.178 | 0.470 / 0.439 | 0.233 / 0.257 |
| The hair's azimuthal term | 0.166 / 0.178 | 0.485 / 0.439 | 0.237 / 0.257 |

The luma median ends at 0.166 against 0.178, and the saturation at 0.237 against 0.257. The changes that moved the image were:

- **Hair.** Three layers of cards (cap, mid, outer) that taper toward the tips, and a strand atlas with 95 strands instead of 70 and a denser alpha. The cut-out now dithers round its cutoff under TAA, as the foliage does, so the card ends resolve as soft strands and not hard spikes. A wider dither band of 0.8 left a visible stipple after TAA's clamp, so the band is 0.35.
- **Brows.** Thicker at the inner end, with denser strokes.
- **Skin.** A warmer tone. I eased the redness tint because it read as sunburn, and I shaded the socket and the lash line. Without that shading the eyes stared out of a flat mask.
- **Eyes and lips.** Darker, browner irises and a less white sclera, and a deeper, more saturated lip colour.
- **The neckline.** The stair-steps on the neckline were holes in the skin beside the relaxed hem. They stayed with shadows turned off, so they were not shadows. Five rings of skin now stay under each hem, not two.

![Mara in the lookdev scene before the pass](/images/2026-12-02-character-panel-and-face/lookdev-before-pass.jpg "Before the pass: thinner hair, thinner brows and paler skin.")

![Mara in the lookdev scene after the pass](/images/2026-12-02-character-panel-and-face/lookdev-after-pass.jpg "After the pass: fuller hair with soft ends, thicker brows, warmer skin and heavier lids.")

## Verification

- A new `TestFaceScript` in `ScriptingTests` runs on Mara's real mesh. Half way through a one-second change the jaw is half open (0.2 of 0.4). At the end the face holds the expression exactly. `SetMorph` adds one morph and keeps the rest, and a neutral face draws the mesh as built.
- `CharacterTests` cover the blend, `SetMorphWeight` and the text round trip.
- `EditorWorkspaceTests` check that older saved layouts gain the new panel in its default dock.
- I drove the panel in the running Release editor with real clicks on Startled and on Build.
- The full Release suite passed, 130 of 130, and the asset-authoring tests 24 of 24. The engine validation passed, including the editor smoothness check with 0 hitches in 1,500 frames.
- The frame-spike walk passed on both woods scenes: mean 10.26 ms, worst 11.87 ms and 0 spikes by day, and mean 9.20 ms, worst 11.89 ms and 0 spikes at night. The woods draw no character pipelines, so the 3 percent difference in the means is run-to-run noise.
- In the hallway game, the GPU time averages 3.7 ms at 1600 by 900 with Mara in view.

One mistake cost me two captures. The game reads its shaders from `build/<config>/Engine/Renderer/Shaders`, which the build refreshes. An edit to the shader in the source tree reaches the game only after a build or a copy. The shader cache key in the log (`ScenePSHair [fa818c...]`) was unchanged, which showed it.

## Open issues

- **Face detail.** The face still reads smoother and simpler than the references. It has pores, but no fine wrinkles and no skin-detail normal maps beyond them. The hair has no flyaways.
- **Ragged hems.** The edges of the top, at the armhole and the strap, are ragged on a 2 to 3 mm scale. Keeping twelve rings of skin under the hem changed no pixel of the close-up, and lifting the hem 1.8 mm off the skin or relaxing it 200 times smoothed it only a little. The edge belongs to the cloth. My next suspects are the Solidify rim and the decimation next to the protected hem rings.
- **Look-at.** Eye saccades and look-at, which would use the two eye bones, are not built.
- **Hair shadows.** The shadow pass uses a hard cutoff, so the hair cards cast hard-edged shadows on the face. They need soft edges.
- **Morph weights from tools.** The MCP tool `morph_set` does not exist yet, so tools can only change the Animator's `expression` text.

![The armhole's ragged edge](/images/2026-12-02-character-panel-and-face/armhole-before-lift.jpg "A close-up of the top's armhole in the lookdev scene: the cloth's edge is ragged at a 2 to 3 mm scale.")

Of the steps I planned for Track D, the character tool, the morph and face system, the three shading models and the hallway are done. Look-at and the open items above are next.
