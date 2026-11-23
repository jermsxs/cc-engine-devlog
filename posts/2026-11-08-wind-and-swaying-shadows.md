---
title: Why walking hid the wind, and shadows that sway with it
date: 2026-11-08
order: 4
summary: A renderer inspection finds that the speck clamp hid small foliage motion while walking, and the shadow pass learns the same wind so leaves and their shadows move together.
tags: renderer, shadows, foliage
cover: /images/2026-11-08-wind-and-swaying-shadows/flecks-two-moments.jpg
---

After the motion-clarity work on walking, one thing still looked wrong to me. Standing still in the woods, I could see the leaves and grass move in the wind. While walking, I could not. The foliage also still looked pixelated in motion. I decided to stop adjusting single settings and inspect the renderer pass by pass. That inspection found that the renderer was hiding the wind, and it also found a second problem that the inspection listed as a follow-up: the shadow pass never applied the wind at all. This entry covers both. First, how vertex wind animation works in my engine, since both fixes depend on it.

## How vertex wind animation works

> **Background: wind in the vertex shader.** A plant in a game is a static mesh. To make it move, the vertex shader adds an offset to each vertex position before the position is projected to the screen. The offset is a function of time, of where the vertex is, and of data stored in the vertex itself. Nothing is simulated. The mesh in memory never changes, and the movement exists only in the shader's output. This is cheap, because the vertex shader already runs for every vertex, and it is the standard way to animate foliage.
>
> Real plants move at several scales, so a good wind function adds several motions of different size and speed:
>
> - **Sway.** The whole plant bends with the wind. The bend grows towards the top, so the offset is scaled by the square of the height up the plant (0 at the base, 1 at the top). A trunk base stays put and the crown moves.
> - **Branch flutter.** Branches move sideways with a phase that is painted per vertex.
> - **Leaf flutter.** Leaves move along their surface normal, quickly and by a small amount.
>
> The strength of the wind is not constant either. A gust term, `1 + gust * (0.6 * sin(t * 0.43 + phase) + 0.4 * sin(t * 1.17 + 2 * phase))`, makes it swell and fall over seconds. Two sine waves with unrelated frequencies avoid an obvious repeating beat.

In my engine the maximum sway is 8 cm, branch flutter 3 cm and leaf flutter 1.5 cm, each multiplied by the scene's wind strength and the gust. The per-vertex data lives in the vertex colour channels: the red channel holds a branch phase, green a leaf weight and blue a branch weight. Each object also gets a phase of its own from where it stands, so a whole wood does not move as one.

Two further details matter for what follows.

- **Motion vectors.** The temporal anti-aliasing and upscaling passes need to know where each pixel was in the previous frame. The vertex shader therefore evaluates the wind twice, at this frame's time and at last frame's time, so the motion vectors follow the leaf.
- **Hiding motion smaller than a pixel.** A leaf that flutters by a fraction of a pixel cannot be seen to move. It only changes which pixels its edge covers from frame to frame, and the canopy shimmers. `WindDetail` fades each motion in with a smoothstep. A motion shows nothing below 1 pixel of swing and all of it from 3 pixels. Near the camera everything plays in full. Far away, only what can move visibly does.

## The inspection

The first question was whether walking hides the wind in the picture at all. I rendered each pose twice, once with the wind on and once with it off, using the same jitter and the same clock. The difference between the two images is the wind that the picture shows. I did this walking and standing, with the temporal resolve and with the raw frame.

The answer was that the resolve shows as much wind walking as standing. At Quality the figures are 5.3 walking against 5.0 standing, and at Performance 3.7 against 3.9. The wind was in the image. Something else was removing small things from it.

I then changed each suspect on its own, running shader variants from a scratch folder. The suspects were the speck clamp, the cut-out dither, the per-frame noise, the shadow filter's rotation, the cut-out's mip level, the wind's detail rule, ambient occlusion, contact shadows and the sharpening. Each change was measured in three ways: walking frames against standing-still frames of the same pose, a real walk with wind and head bob running, and the walk-flash replay from [the entry on finding flashes](/posts/2026-11-03-walk-flashes/). I also read through every pass a moving leaf goes through.

### The speck clamp erased the small details

On 3 November I added a speck clamp to the temporal anti-aliasing. A dot of one or two pixels that is brighter than all but one of its eight neighbours is held to the neighbouring values as soon as the camera moves. It is there to stop sky seen through a one-pixel gap in the canopy from flashing white. The clamp cannot tell that case apart from other small bright dots. The seed heads on the grass blades, the tips of leaves and grass, and glints on wet surfaces are all small bright dots, and they are the details that make a flutter visible. While walking, every one of them was pulled into the pixels around it.

The clamp now acts only where the dot is a hole, meaning that it is deeper than the pixels around it. Sky through a canopy gap is a hole. A seed head in front of the ground is not.

![Standing still, walking before the fix, and walking after the fix](/images/2026-11-08-wind-and-swaying-shadows/still-vs-walking.jpg "Left to right: standing still, walking before, walking after. The top two rows are native resolution, the bottom two rows are Performance (50 %). The seed heads on the grass blades are visible standing still, erased while walking before the fix, and kept after it.")

At Performance the thinnest blades still show the render pixels as dots while walking, before and after. That is the lower resolution itself and not a bug.

### Lower presets hid more of the wind

The rule that hides motion smaller than a pixel counted render pixels. At the Performance preset the picture is rendered at 50 % resolution, so a render pixel covers twice the screen distance. A flutter had to swing twice as far to be shown. The rule now counts output pixels, which are what the viewer sees. At Performance, 46 to 48 % more of the wind shows, walking and standing alike.

### The new test for specks

The inspection also found a problem that was already there. The upscaler adds a bicubic share while moving to keep detail, and that share was clamped to the range of all samples around the pixel, sky included. While walking it brought back the sky pinholes that the speck clamp had just removed. While the camera moves over a hole, the upscaler now gathers the frame again without the hole's samples, so the bicubic stays inside the remaining range. Clamping the gathered colour as the native path does missed a gap two samples wide, because the pixel beside it has both gap samples in its neighbourhood.

I wrote a test for this in `UpscaleRenderTests`. It renders a dark wall 4 m away with a sky pinhole one render pixel wide, a gap two pixels wide, and a glowing dot of the same size 10 cm in front of the wall. Each is measured as the light it keeps while the camera slides sideways, as a share of standing still.

| | Pinhole | Gap two wide | Glowing dot |
|---|---|---|---|
| Native, before | 0 | 0 | 0 (erased) |
| Native, after | 0 | 0 | 1.21 |
| 50 %, before | 1.33 (sky through) | 1.08 | 1.65 |
| 50 %, after | 0.20 | 0.19 | 1.85 |

The glowing dot is kept at both resolutions, and the sky holes are suppressed at both.

![The speck test at native and at 50 %](/images/2026-11-08-wind-and-swaying-shadows/speck-test.jpg "The speck test. Top row native, bottom row 50 %. Columns: standing still, walking before, walking after. Left: the sky pinhole and the two-pixel gap below it. Right: the glowing dot.")

Two smaller errors were fixed in the same pass. The leaf cut-out test did not use the upscaler's sharper mip, although every colour tap did, so below native resolution leaf edges were a mip blurrier than their colour. Under dynamic resolution, the moving-clarity logic read texels stretched towards the bottom right. It now reads the drawn corner, as every other pass does.

### Measured

Walking against standing-still frames of the same pose, detail 1.0 means as sharp as standing still:

| | Detail before | after | Error before | after |
|---|---|---|---|---|
| Native (Max) | 0.79 | **0.88** | 8.16 | 7.58 |
| Quality (77 %) | 0.79 | 0.80 | 9.31 | 9.25 |
| Balanced (67 %) | 0.71 | 0.72 | 10.52 | 10.41 |
| Performance (50 %) | 0.56 | 0.57 | 12.64 | 12.48 |

The error against the still picture drops at every setting. Native gains most because there every pixel is its own sample. Below native the upscaler's mixing already does part of the clamp's job.

Wind shown, wind on against wind off at the same poses, in units of 1/1000:

| | Walking before | after | Standing before | after |
|---|---|---|---|---|
| Quality | 5.29 | 5.95 | 5.02 | 5.55 |
| Performance | 3.67 | **5.42** | 3.88 | **5.66** |

In a real walk, the share of pixels that reverse from frame to frame went from 14.6 % to 15.5 % at native, because more small detail now moves. Strong single-frame flashes over the 198-frame replay went from 2 to 0 at native and from 1 to 0 at Quality. At Performance one pixel in one frame was strong, and it was a seed-head dot on a blade, not sky. The woods walk is unchanged in cost: at native 10.04 ms before and 10.06 ms after, and at Performance 5.76 and 5.77 ms.

I checked several other suspects and left them alone. The cut-out dither made no difference. Making the per-frame noise static was worse everywhere, and making the shadow filter's rotation static changed nothing. Ambient occlusion off was noisier while walking, and contact shadows off changed nothing.

My own saved graphics settings also contributed. Motion blur was on, saved when the option first appeared, and it smears small motion while walking, flutter included. Sharpness was set to High, which adds about 10 % walking noise at native. I left the file as it was and tried walking with motion blur off.

## Shadows that sway with the wind

The inspection's first follow-up was that shadows did not move with the wind. The scene passes displace the vertices. The shadow pass drew the plants at their resting position. A leaf could therefore swing 6 cm while its shadow on the ground stayed where the leaf rests. The sun flecks under the canopy were still while the leaves above them moved.

### Why the shadow pass must use the same displacement

> **Background: what a shadow map holds.** A shadow map is a depth image rendered from the light's point of view. For each texel it stores the distance to the nearest surface the light can see. When the camera renders a pixel, it transforms that pixel's position into the light's view and compares its depth with the stored value. If the pixel is farther than the stored depth, something is in front of it, and it is in shadow.
>
> The stored depths come from a separate rendering of the casters. If that rendering places a leaf somewhere different from where the camera sees the leaf, the shadow is attached to the wrong place. With wind the two renderings must run the same vertex displacement from the same inputs, or the shadow lags behind the leaf by the full swing.

`ShadowDepth.hlsl` now runs the wind from `Wind.hlsli` with the same inputs as the scene passes: the clock, each object's phase and bounds, and each material's sway and flutter. The shadow pass binds the frame constants and the material of every caster for this. Before, only cut-out casters had their material bound.

### What caching static shadow maps means for moving foliage

Shadow maps are expensive, so my engine caches them. The sun's cascaded shadow maps ([explained in the entry on cascade spreading](/posts/2026-10-28-cascade-spread-and-track-v-close/)) split the view into depth ranges, and each range has its own tile of the shadow map. Each tile is drawn again only when something in it changes, such as the camera moving far enough or a caster moving. In a static scene a cached tile costs nothing after the frame it was drawn.

Wind breaks the assumption behind the cache. A caster that moves every frame makes every tile that contains it out of date every frame, and the engine has to draw those tiles again each frame. The cost of that is the number of triangles and the pixels the leaf layers shade, which I cover in [the next entry on the cost](/posts/2026-11-09-merge-and-swaying-shadow-cost/). So the engine should redraw a tile only where the sway can be seen in it.

The decision rule compares the swing with the size of a texel in the tile. The engine works out the widest swing any caster can make from the scene's wind: strength, gusts and rain. That is 66 mm in the day woods and 220 mm in the night storm. A sun cascade sways only when that swing covers at least 4 of its texels. In the day woods the four cascades have texels of 4, 9, 40 and 125 mm. A 66 mm swing covers 16 texels of cascade 0 and 7 of cascade 1. It covers 1.7 texels of cascade 2, which cannot show it, so cascades 2 and 3 and the far face stay cached. The torch's face sways whenever anything sways. Lamp faces do not, because no lamp lights foliage.

Other parts of the change:

- **Drawn every frame while swaying, cached again when the wind stops.** A swaying face that holds a caster with a windy material is drawn every frame. Its cache signature is marked while it sways, so the first frame without wind draws it once at rest, and after that it is cached as before. A swaying face with no windy caster in it stays cached.
- **Swaying cascades follow the camera at once.** They are drawn every frame anyway, so they take each new camera position immediately and skip the staged move over several frames.
- **Less constant writing.** The shadow pass used to write the constants of every shadow caster whenever it drew anything. It now writes only those of the casters in the faces it draws.
- **Lightning never sways.** The night storm's 220 mm swing covers cascades 0 to 2. The first night walk showed a lightning flash drawing them every frame for 20 frames, with 17 M triangles, a 4 ms shadow pass and 14.5 ms frames. A flash lasts a few tenths of a second, so the sun no longer sways during one, nor in the second before a scheduled one.
- **Controls.** `--no-shadow-wind` turns the feature off and `--shadow-wind-texels=N` sets the threshold. The Renderer panel shows how many faces sway, and the frame log has a `shadow_faces_swaying` column.

### Results

I measured with the frame-spike walk in the woods: 1,880 frames along the path with five quick turns, uncapped, at 2560 by 1440 on an RTX 4070. Each variant was walked twice in mirrored order, and the table gives the mean.

| | Frame | Shadow pass | Recording |
|---|---|---|---|
| **Native**, before | 10.04 ms | 0.11 ms | 6.22 ms |
| cascades 0 and 1 sway | **12.10 ms** (+2.06) | 2.44 ms | 6.97 ms |
| cascade 0 only | 10.83 ms (+0.79) | 0.95 ms | 6.47 ms |
| wind off | 10.07 ms (+0.03) | 0.12 ms | 6.20 ms |
| **Performance**, before | 6.06 ms | 0.06 ms | 5.42 ms |
| cascades 0 and 1 sway | **6.65 ms** (+0.59) | 0.71 ms | 5.73 ms |
| cascade 0 only | 6.24 ms (+0.18) | 0.30 ms | 5.47 ms |
| wind off | 6.12 ms (+0.06) | 0.06 ms | 5.48 ms |

At native the frame waits on the GPU, so the shadow pass's extra 2.3 ms shows almost in full. At Performance the frame mostly waits on the CPU and the cost is smaller. The wind arithmetic itself costs almost nothing: with every face forced to redraw, the shadow pass took 6.98 ms without the wind and 7.00 ms with it. The cost is drawing the near cascades every frame. In the night woods the frame went from 9.32 ms to 9.34 ms, because the torch's face follows the camera and is drawn every frame while walking anyway.

For the look, I compared what changed in 2 seconds at the same spot. Each half takes the mean of four frames at 8 s and the mean of four at 10 s, on the same fixed clock, and the averaging thins the film grain. Pixels that changed by more than 4 levels are red.

![What changed in 2 seconds on the ground, before and with swaying shadows](/images/2026-11-08-wind-and-swaying-shadows/what-moved-ground.jpg "Left: before, only the grass blades change. Right: with swaying shadows, the shade patch on the ground also changes.")

Over the whole picture, 16.0 % of the pixels changed before and 19.8 % with swaying shadows. At the path start the figures are 12.4 % and 15.9 %. With the wind off, the result matches the earlier build exactly.

![The same pose at 8 s and 10 s, before and with swaying shadows](/images/2026-11-08-wind-and-swaying-shadows/flecks-two-moments.jpg "Top: before, the dappled shade beside the grass is the same at both moments. Bottom: with swaying shadows, its outline and flecks have moved.")

![What changed in 2 seconds at the path start](/images/2026-11-08-wind-and-swaying-shadows/what-moved-path.jpg "The path start. Shade patches near the camera move. Further away, past the second cascade, they stay put.")

## Verification

- The full Release build passes all 125 tests, including the new `SwayingCascadesMoveAtOnce` and `ShadowSwingFollowsTheWind` in `ShadowLightsTests`, and a check in `ShaderCompileTests` that the shadow root signature's frame constants are a constant buffer.
- `Scripts/Validate-Engine.ps1` passes: scene checks, game and editor runs, the editor smoothness check with 0 hitches, and the MCP smoke test.
- With the wind off, the picture matches the earlier build to within run-to-run noise: 1.5 % of pixels differ by at most 4/255. Two runs of the unchanged build differ by 2.0 %, at most 7/255.
- For the inspection, the speck and wind changes alone leave native still frames bit-identical.

## Open issues

- At native, the swaying shadows cost 2.06 ms in the day woods. I decided to keep cascades 0 and 1 as the default for now and to reduce the cost afterwards, which is the subject of the next entry.
- Flecks beyond about 11 m stand still, because cascades 2 and 3 and the far face are cached. Making cascade 2 sway would add another 1.3 ms at native for a swing of 1.7 texels.
- Leaves switch level of detail with no hysteresis, so walking back and forth across a switch can pop.
- A stall appeared in some native walks while textures stream in. I fixed it the same day, as described in [the next post](/posts/2026-11-08-streaming-stall/).
