---
title: Graphics settings and presets, the RE way
date: 2026-11-05
order: 2
summary: One setting per rendering system, four presets that give up the cheapest effects first, and an in-game options menu, built so a lower preset saves time without a blurry picture.
tags: renderer, performance
cover: /images/2026-11-05-graphics-settings/presets-woods.jpg
---

After the temporal upscaler worked, I measured what it does to the far woods at its lower settings. The average brightness of distant trees did not change, but fine local contrast dropped by 8 % at 75 % render scale and by 19 % at 50 %. Lost detail reads as haze, and haze is the wrong look for this engine. A single resolution slider is too blunt a tool.

Capcom's RE Engine games handle this differently. They expose one setting per rendering system, and their presets give up the effects that are cheap to lose before they touch resolution. Resolution drops only as far as the screen can carry: the lowest preset renders at half size only on a 4K output. I built the same structure, as Track Q, before continuing with the upscaler. This post explains what each setting controls in rendering terms, and why the presets are arranged the way they are.

## What each setting does

Every setting maps to one system in the renderer and changes its cost in a different way. The table lists them with what each one changes.

| Setting | Options | What it changes |
|---|---|---|
| Upscaling | Native, Quality (0.77), Balanced (0.67), Performance (0.5) | Render scale for the temporal upscaler |
| Sharpness | Off, Low, Normal, High | Multiplies the scene's sharpen (0, 0.5, 1, 1.5) |
| Texture quality | High, Medium, Low | Texture streaming asks for 1, 1/2 or 1/4 of the pixels per metre |
| Mesh quality | Max, High, Medium, Low | Leaf and detail distances times 1.5, 1, 0.75, 0.5 |
| Shadow quality | High, Medium, Low | Sun cascade tile size, soft shadow filtering |
| Contact shadows | On, Off | Screen-space contact shadows |
| Ambient occlusion | High, Medium, Off | Ground-truth AO with or without its indirect bounce |
| Reflections | On, Off | Screen-space reflections (reflection probes stay) |
| Volumetric lighting | High, Low | Fog grid resolution and sun shaft steps |
| Bloom, film grain, chromatic aberration, lens distortion | On, Off | Camera effects |

### Resolution and the cost that follows pixels

Upscaling is the setting with the largest effect, because lighting, volumetrics, AO and post-processing all cost in proportion to pixel count. The previous post covers how the upscaler works.

### Textures and meshes: memory and triangles

Texture quality does not change shading cost. It changes how much texture memory is streamed in, and so how much memory the GPU holds. Texture streaming asks for the mip level that matches how many texels a surface needs per screen pixel. The quality setting scales the pixels per metre that streaming asks for to a half at Medium and a quarter at Low, which is one or two mip levels lower. In this first version the full drop takes effect on the next start.

Mesh quality changes the distances at which foliage and small detail meshes switch to cheaper versions or thin out. This matters most in the woods, where the visibility prepass is limited by triangle count. It also does not shrink with resolution, which is why mesh quality is a separate setting and not part of upscaling.

### Shadows, contact shadows and AO

> **Background: why these three are cheap to lose.** Shadow maps, contact shadows and ambient occlusion each add detail at a different scale. A shadow map gives the large, hard shapes of cast shadows. Contact shadows are a short ray march in screen space that adds small shadows where objects touch, which a shadow map's resolution cannot resolve. Ambient occlusion darkens creases and corners where indirect light is blocked. They are subtle cues. With them removed, a scene is flatter but still reads correctly, whereas a lower resolution blurs everything.

For shadow quality, Medium uses sun cascades on 1024-pixel tiles, and Low also switches off contact-hardening soft shadows (PCSS). For ambient occlusion, High is GTAO with a screen-space indirect bounce, Medium is GTAO only, and Off removes it.

### Reflections and volumetric lighting

Screen-space reflections are used mainly for wet and glossy surfaces. Switching them off keeps the pre-baked reflection probes. Volumetric lighting has two costs: the froxel grid that holds fog density and lighting, and the number of steps for the sun shafts. High uses a 160 x 90 x 64 grid and up to 24 shaft steps, and Low uses 80 x 45 x 32 and up to 12.

### Camera effects

Sharpness, bloom, grain, chromatic aberration and lens distortion are matters of taste more than performance. The presets leave them alone, as in RE Village. A player's choice to switch off film grain should survive a change of preset.

## How the settings are applied

Settings only lower the scene's own look. They are applied to a fresh copy of the scene's settings every time the render view is built. This has two consequences.

- Switching between settings loses nothing. Going from Low back to High returns exactly to the authored look.
- A scene that was authored with lower settings is never raised.

The default settings leave the scene exactly as authored, so benches and captures are unchanged unless I pass `--graphics`.

## Why the presets are structured this way

There are four presets: Max, Prioritize graphics, Balanced and Prioritize performance. If I change any row by hand, the preset shows as Custom.

| | Max | Prioritize graphics | Balanced | Prioritize performance |
|---|---|---|---|---|
| Upscaling (up to 1080p / 1440p / 4K) | Native | Native / Native / Quality | Native / Quality / Balanced | Quality / Balanced / Performance |
| Textures | High | High | High | Medium |
| Meshes | Max | High | High | Medium |
| Shadows | High | High | Medium | Low |
| Contact shadows | On | On | On | Off |
| Ambient occlusion | High | High | High | Medium |
| Reflections | On | On | On | Off |
| Volumetric lighting | High | High | High | Low |

Three rules sit behind the table.

1. **Upscaling follows the output height.** A fixed render scale gives very different quality at different screens. Half of 4K is 1080p, which is plenty of detail. Half of 1440p is 720p, which is not. So Prioritize performance renders at 0.67 at 1440p, not 0.5, and gives up the other settings first.
2. **The cheapest effects go first.** Contact shadows, reflections and the indirect AO bounce are lost first because they are the least visible. Resolution and texture detail go last.
3. **Taste is not a preset.** Camera effects stay as the player set them.

Max is the one preset above the authored look: it only lengthens the leaf and detail distances by 1.5 times. That costs 0.7 ms in the woods and nothing indoors.

## The options menu

Escape opens the options over the paused game. The game stays visible but dimmed, so each change can be judged at once. Each row has a line of text on what it does and what it costs. A live line shows the render size, the screen size and the GPU time. Keyboard (arrows, Enter, Escape) and mouse (hover, click either arrow) both work. Settings are saved to `Saved/Settings/Graphics.json` next to the game.

![The options menu over the woods](/images/2026-11-05-graphics-settings/options-menu.jpg "The options menu over the woods with Prioritize performance at 900p. The live line reads: renders 1232 x 693, upscaled to 1600 x 900, GPU 3.9 ms.")

The menu at 900p shows the rule above. Prioritize performance at an output of 900p, which is under 1080p, selects Quality (77 %), not a lower scale.

## Results

GPU time, mean over each bench's poses, on the RTX 4070 at 2560 x 1421. The woods use the 12-pose bench.

| Scene | Max | Prioritize graphics (defaults) | Balanced | Prioritize performance |
|---|---|---|---|---|
| Woods | 10.34 ms | 9.63 | 7.17 | 4.88 |
| Hallway | 4.09 | 4.09 | 2.95 | 2.11 |
| House | 3.91 | 3.86 | 2.84 | 1.92 |
| Kitchen | 3.36 | 3.35 | 2.50 | 1.73 |

- In the woods, Prioritize performance is cheaper than the plain 50 % upscale from the previous post: 4.88 ms against 5.05 ms. It also renders more pixels, 1716 x 953 against 1280 x 711. Fine detail against Max is 83 %, where the plain 50 % kept 81 % against native. Balanced keeps 90 %.
- The defaults cost what master did, 9.63 ms in the woods, against 9.53 and 9.92 in two master runs.
- The woods walk check at 1440p gave a mean of 9.95 ms and a worst frame of 12.96 ms with one spike for the defaults, and 5.75 ms mean, worst 10.13 ms and no spikes for Prioritize performance.
- New tests are `GraphicsSettingsTests` and `OptionsMenuTests`. The full `ctest` run passes, 124 of 124.

![Four presets in the woods, cropped](/images/2026-11-05-graphics-settings/presets-woods.jpg "The long stretch of the woods path at each preset: Max 10.3 ms (top left), Prioritize graphics 9.6 ms (top right), Balanced 7.2 ms (bottom left), Prioritize performance 4.9 ms (bottom right). These are crops.")

## A measurement note

The house bench's nursery pose came out a stop darker at some presets, the same way every time. It is not the renderer. A script flickers a lamp in that room on the real clock, and each bench configuration reaches the pose at a different moment, so it catches a dark or a bright phase. With a fixed time step the pose is bright every time. With the pose left out, Balanced differs from Max by 0.6 out of 255.

## Open issues

- The editor's preferences have no graphics settings yet. The viewport stays as authored.
- Benches should hold flicker scripts still.
- Texture quality only fully drops on the next start.
- The upscaler's thin-feature handling and dynamic resolution are still to come, and are covered next.
