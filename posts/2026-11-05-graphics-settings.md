---
title: Graphics presets that save time without a blurry picture
date: 2026-11-05
order: 2
summary: One setting per rendering system, four presets that give up the cheapest effects first, and an in-game options menu, so lower presets stay sharp.
topics: performance, image
cover: /images/2026-11-05-graphics-settings/presets-woods.jpg
---

My own temporal upscaler, described in [the previous post](/posts/2026-11-05-temporal-upscaler/), renders fewer pixels and rebuilds the rest from earlier frames. I measured what it does to the far woods at its lower settings. The average brightness of distant trees did not change, but fine local contrast dropped by 8 % at 75 % render scale and by 19 % at 50 %. Lost detail reads as haze, and haze is the wrong look for this engine. A single resolution slider is too blunt a tool.

Capcom's RE Engine games handle this differently. They expose one setting per rendering system, and their presets give up the effects that are cheap to lose before they touch resolution. Resolution drops only as far as the screen can carry it: the lowest preset renders at half size only on a 4K output. I built the same structure.

> **In short**
>
> - **Goal:** let a player trade picture quality for frame time in small, predictable steps.
> - **Approach:** one setting per renderer system, applied to a copy of the scene's own settings, and four presets that lower resolution last.
> - **What worked:** making the upscaling scale depend on the output height, and giving up contact shadows, reflections and the indirect occlusion bounce first.
> - **Result:** in the woods at 2560 by 1421, the presets run at 10.34, 9.63, 7.17 and 4.88 ms, and the lowest preset keeps 83 % of the fine detail of the highest.

![Four presets in the woods, cropped](/images/2026-11-05-graphics-settings/presets-woods.jpg "The long stretch of the woods path at each preset: Max 10.3 ms (top left), Prioritize graphics 9.6 ms (top right), Balanced 7.2 ms (bottom left), Prioritize performance 4.9 ms (bottom right). These are crops.")

## What each setting controls

Every setting maps to one system in the renderer and lowers its cost in its own way.

| Setting | Options | What it changes |
|---|---|---|
| Upscaling | Native, Quality (0.77), Balanced (0.67), Performance (0.5) | Render scale for the temporal upscaler |
| Sharpness | Off, Low, Normal, High | Multiplies the scene's sharpening (0, 0.5, 1, 1.5) |
| Texture quality | High, Medium, Low | Texture streaming asks for 1, 1/2 or 1/4 of the pixels per metre |
| Mesh quality | Max, High, Medium, Low | Leaf and detail distances times 1.5, 1, 0.75, 0.5 |
| Shadow quality | High, Medium, Low | Sun cascade tile size, soft shadow filtering |
| Contact shadows | On, Off | Screen-space contact shadows |
| Ambient occlusion | High, Medium, Off | Ground-truth occlusion with or without its indirect bounce |
| Reflections | On, Off | Screen-space reflections (reflection probes stay) |
| Volumetric lighting | High, Low | Fog grid resolution and sun shaft steps |
| Bloom, grain, chromatic aberration, lens distortion | On, Off | Camera effects |

**Upscaling** has the largest effect, because lighting, volumetrics, occlusion and post-processing all cost in proportion to the pixel count.

**Textures and meshes** change memory and triangles, not shading cost. Texture streaming asks for the mip level, the version of a texture at a given size, that matches how many texels a surface needs per screen pixel. The quality setting asks for half or a quarter of that density, which is one or two levels lower. Mesh quality changes the distances at which foliage and small detail meshes switch to cheaper versions or thin out. That matters most in the woods, where the visibility prepass is limited by triangle count. It does not shrink with resolution, which is why it is a separate setting.

> **Background: why shadows, contact shadows and occlusion are cheap to lose.** Each adds detail at a different scale. A shadow map gives the large shapes of cast shadows. Contact shadows are a short ray march in screen space that adds small shadows where objects touch, which a shadow map's resolution cannot resolve. Ambient occlusion darkens creases and corners where indirect light is blocked. They are subtle cues. Without them a scene is flatter but still reads correctly, whereas a lower resolution blurs everything.

Medium shadows use sun cascades on 1024-pixel tiles, and Low also switches off contact-hardening soft shadows. For occlusion, High adds a screen-space indirect bounce to the base technique, Medium is the base technique only, and Off removes it. Switching off reflections keeps the pre-baked probes. Volumetric lighting costs the grid that holds fog density and lighting, and the steps of the sun shafts: High uses 160 x 90 x 64 and up to 24 steps, Low uses 80 x 45 x 32 and up to 12.

Camera effects are taste, not performance, so the presets leave them alone, as in RE Village. A player who switches off film grain keeps that choice when changing preset.

## Settings only lower the authored look

Settings are applied to a fresh copy of the scene's own settings every time the render view is built. Going from Low back to High returns exactly to the authored look, and a scene authored with lower values is never raised. The default settings leave the scene exactly as authored, so benchmarks and captures do not change unless I ask for a preset.

## Why the presets are built this way

There are four presets: Max, Prioritize graphics, Balanced and Prioritize performance. Changing any row by hand shows the preset as Custom.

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

1. **Upscaling follows the output height.** A fixed render scale gives very different quality on different screens. Half of 4K is 1080p, which has plenty of detail. Half of 1440p is 720p, which does not. So Prioritize performance renders at 0.67 at 1440p, not 0.5, and gives up other settings first.
2. **The cheapest effects go first.** Contact shadows, reflections and the indirect occlusion bounce are the least visible, so they go first. Resolution and texture detail go last.
3. **Taste is not a preset.** Camera effects stay as the player set them.

Max is the only preset above the authored look. It lengthens the leaf and detail distances by 1.5 times, which costs 0.7 ms in the woods and nothing indoors.

## The options menu

Escape opens the options over the paused game. The game stays visible but dimmed, so each change can be judged at once. Each row has a line of text on what it does and what it costs, and a live line shows the render size, the screen size and the GPU time. Keyboard and mouse both work. Settings are saved to a file next to the game.

![The options menu over the woods](/images/2026-11-05-graphics-settings/options-menu.jpg "The options menu over the woods with Prioritize performance at 900p. The live line reads: renders 1232 x 693, upscaled to 1600 x 900, GPU 3.9 ms.")

The menu shows the first rule at work. At an output of 900p, below 1080p, Prioritize performance selects Quality (77 %), not a lower scale.

## Results

GPU time, mean over each benchmark's poses, on the RTX 4070 at 2560 x 1421. The woods use 12 poses.

| Scene | Max | Prioritize graphics (defaults) | Balanced | Prioritize performance |
|---|---|---|---|---|
| Woods | 10.34 ms | 9.63 | 7.17 | 4.88 |
| Hallway | 4.09 | 4.09 | 2.95 | 2.11 |
| House | 3.91 | 3.86 | 2.84 | 1.92 |
| Kitchen | 3.36 | 3.35 | 2.50 | 1.73 |

- In the woods, Prioritize performance is cheaper than a plain 50 % upscale, 4.88 ms against 5.05 ms, and it renders more pixels, 1716 x 953 against 1280 x 711. Fine detail against Max is 83 %, where the plain 50 % kept 81 % against native. Balanced keeps 90 %.
- The defaults cost what the build before the presets did: 9.63 ms in the woods, against 9.53 and 9.92 in two earlier runs.
- A walk through the woods at 1440p gave a mean of 9.95 ms with one spike for the defaults, and 5.75 ms with no spikes for Prioritize performance.

One measurement trap is worth knowing. The house benchmark's nursery pose came out a stop darker at some presets, every time. It was not the renderer. A script flickers a lamp in that room on the real clock, and each configuration reaches the pose at a different moment, so it catches a dark or a bright phase. With a fixed time step the pose is bright every time, and Balanced differs from Max by 0.6 out of 255.

Two limits remain. The editor's preferences do not yet include these settings, and the texture setting takes its full effect on the next start.
