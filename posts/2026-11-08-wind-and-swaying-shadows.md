---
title: Foliage wind that survives walking, with shadows that sway too
date: 2026-11-08
order: 4
summary: The speck clamp erased small foliage motion while walking, and the shadow pass ignored the wind. Both fixed, with the shadow cost measured.
topics: outdoors, lighting
cover: /images/2026-11-08-wind-and-swaying-shadows/flecks-two-moments.jpg
---

Standing still in the woods, I could see the leaves and grass move in the wind. While walking, I could not, and the foliage still looked pixelated in motion. Instead of adjusting single settings I inspected the renderer pass by pass. It found two faults. The temporal resolve was hiding small foliage motion while the camera moved, and the shadow pass never applied the wind at all, so a leaf could swing while its shadow stayed at rest.

> **In short**
>
> - **Goal:** make the wind visible while walking, and make shadows move with the leaves that cast them.
> - **Approach:** compare each pose with the wind on and off to measure the wind the picture actually shows, change one suspect at a time, and run the same vertex wind in the shadow pass.
> - **What worked:** limiting the speck clamp to holes, counting output pixels in the wind's visibility rule, and redrawing only the shadow cascades where the sway covers several texels.
> - **What did not:** nothing in the resolve itself was hiding the wind. Several other suspects changed nothing.
> - **Result:** at Performance, 46 to 48% more wind shows. Swaying shadows cost 2.06 ms at native in the day woods with two cascades swaying, or 0.79 ms with one.

## How vertex wind animation works

> **Background: wind in the vertex shader.** A plant in a game is a static mesh. To move it, the vertex shader adds an offset to each vertex before projecting it to the screen. The offset depends on time, on where the vertex is, and on data stored in the vertex. Nothing is simulated, and the mesh in memory never changes. It is cheap and standard for foliage.
>
> Real plants move at several scales, so the wind function adds several motions:
>
> - **Sway.** The whole plant bends. The offset is scaled by the square of the height up the plant, so a trunk base stays put and the crown moves.
> - **Branch flutter.** Branches move sideways with a phase painted per vertex.
> - **Leaf flutter.** Leaves move along their surface normal, quickly and by a small amount.
>
> A gust term makes the strength swell and fall over seconds, using two sine waves of unrelated frequency so the beat does not repeat obviously.

In my engine the maximum sway is 8 cm, branch flutter 3 cm and leaf flutter 1.5 cm, each scaled by the scene's wind strength and the gust. The per-vertex data lives in the vertex colour channels, and each object gets its own phase from where it stands, so a wood does not move as one.

Two details matter below. The vertex shader evaluates the wind twice, at this frame's time and at last frame's, so motion vectors follow the leaf. And motion smaller than a pixel is faded out, because a leaf that flutters by a fraction of a pixel cannot be seen to move. It only changes which pixels its edge covers and makes the canopy shimmer. A motion shows nothing below 1 pixel of swing and everything from 3 pixels.

## Where the wind went while walking

I rendered each pose twice, with the wind on and off, using the same jitter and clock. The difference between the two images is the wind the picture shows. Walking and standing gave the same amount at the resolve: 5.3 against 5.0 at Quality, 3.7 against 3.9 at Performance. The wind was in the image, and something later was removing small things from it.

I changed each suspect on its own and measured three ways: walking frames against standing frames of the same pose, a real walk with wind and head bob, and a replay used to catch flashes.

### The speck clamp

The temporal resolve has a speck clamp: while the camera moves, a dot of one or two pixels that is brighter than all but one of its eight neighbours is held to the neighbouring values. It stops sky seen through a one-pixel gap in the canopy from flashing white. But grass seed heads, leaf tips and glints on wet surfaces are also small bright dots, and they are the details that make a flutter visible. While walking, each was pulled into its surroundings.

The clamp now acts only where the dot is a hole, meaning deeper than the pixels around it. Sky through a gap is a hole. A seed head in front of the ground is not.

![Standing still, walking before the fix, and walking after the fix](/images/2026-11-08-wind-and-swaying-shadows/still-vs-walking.jpg "Left to right: standing still, walking before, walking after. The top two rows are native, the bottom two Performance. Grass seed heads show when still, vanish when walking before the fix, and stay after it.")

### The upscaler brought the holes back

The upscaler adds a bicubic share while moving to keep detail, and that share was clamped to the range of all samples around the pixel, sky included. It brought back the sky pinholes the speck clamp had removed. Over a hole, the upscaler now gathers the frame again without the hole's samples, so the bicubic stays inside the remaining range. Clamping the gathered colour as the native path does missed a gap two samples wide.

I tested this with a dark wall 4 m away, a sky pinhole one render pixel wide, a gap two pixels wide, and a glowing dot 10 cm in front of the wall. Each is measured as the light it keeps while the camera slides sideways, as a share of standing still.

| | Pinhole | Gap two wide | Glowing dot |
|---|---|---|---|
| Native, before | 0 | 0 | 0 (erased) |
| Native, after | 0 | 0 | 1.21 |
| 50%, before | 1.33 (sky through) | 1.08 | 1.65 |
| 50%, after | 0.20 | 0.19 | 1.85 |

The glowing dot survives at both resolutions and the sky holes are suppressed at both.

![The speck test at native and at 50%](/images/2026-11-08-wind-and-swaying-shadows/speck-test.jpg "The speck test. Top row native, bottom row 50%. Columns: standing still, walking before, walking after.")

### Lower presets hid more wind

The rule that hides sub-pixel motion counted render pixels. At 50% a render pixel covers twice the screen distance, so a flutter had to swing twice as far to show. It now counts output pixels, which is what the viewer sees.

### Measured

| Walking, detail against still (1.0 = as sharp) | Before | After |
|---|---|---|
| Native | 0.79 | 0.88 |
| Quality (77%) | 0.79 | 0.80 |
| Balanced (67%) | 0.71 | 0.72 |
| Performance (50%) | 0.56 | 0.57 |

Wind shown while walking, in units of 1/1000, rose from 3.67 to 5.42 at Performance and from 5.29 to 5.95 at Quality. Standing, Performance rose from 3.88 to 5.66. In the replay, strong single-frame flashes went from 2 to 0 at native and from 1 to 0 at Quality. The woods walk cost the same: at native 10.04 ms before and 10.06 ms after.

Other suspects changed nothing or made it worse: the cut-out dither, static per-frame noise, the shadow filter's rotation, ambient occlusion and contact shadows. My own saved settings also mattered, with motion blur on and sharpness at High. The blur smears small motion while walking.

## Shadows that sway with the wind

The scene passes displace the vertices. The shadow pass drew plants at rest. A leaf could swing 6 cm while its shadow on the ground stayed put, and the sun flecks under the canopy were still while the leaves above them moved.

> **Background: what a shadow map holds.** A shadow map is a depth image rendered from the light's point of view, storing the distance to the nearest surface the light sees. When the camera shades a pixel, it moves that pixel into the light's view and compares depths. If the pixel is farther than the stored value, something is in front of it, and it is in shadow. If the casters are drawn in a different place than the camera sees them, the shadow attaches to the wrong place. With wind, both renderings must run the same displacement with the same inputs.

The shadow pass now runs the shared wind code with the same inputs as the scene passes: the clock, each object's phase and bounds, and each material's sway.

### The cache problem

Shadow maps are expensive, so cascaded sun shadow maps are cached: each depth range has a tile that is redrawn only when something in it changes ([how the cascades are spread over frames](/posts/2026-10-28-cascade-spread-and-track-v-close/)). Wind breaks that. A caster that moves every frame invalidates every tile containing it. So I redraw a tile only where the sway can be seen in it.

The rule compares the widest swing any caster can make with the size of a texel in the tile. That swing is 66 mm in the day woods and 220 mm in the night storm. A cascade sways only when the swing covers at least 4 of its texels. In the day woods the four cascades have texels of 4, 9, 40 and 125 mm. A 66 mm swing covers 16 texels of cascade 0 and 7 of cascade 1, but only 1.7 of cascade 2, which cannot show it, so cascades 2 and 3 stay cached. A swaying face is drawn every frame and cached again once the wind stops. Lightning never triggers swaying: the storm's swing would draw cascades 0 to 2 every frame for the length of a flash, with 17 M triangles and a 14.5 ms frame.

### Results

I measured a walk of 1,880 frames along the woods path with five quick turns, uncapped, at 2560 by 1440 on an RTX 4070. Each variant was walked twice in mirrored order.

| | Frame | Shadow pass |
|---|---|---|
| Native, before | 10.04 ms | 0.11 ms |
| cascades 0 and 1 sway | 12.10 ms (+2.06) | 2.44 ms |
| cascade 0 only | 10.83 ms (+0.79) | 0.95 ms |
| wind off | 10.07 ms (+0.03) | 0.12 ms |
| Performance, before | 6.06 ms | 0.06 ms |
| cascades 0 and 1 sway | 6.65 ms (+0.59) | 0.71 ms |
| cascade 0 only | 6.24 ms (+0.18) | 0.30 ms |

The wind arithmetic is nearly free: with every face forced to redraw, the shadow pass took 6.98 ms without the wind and 7.00 ms with it. The cost is drawing the near cascades every frame. At native the frame waits on the GPU, so the extra shadow time shows almost in full. [The next post](/posts/2026-11-09-merge-and-swaying-shadow-cost/) is about reducing that cost.

For the look, I compared what changed in 2 seconds at one spot, averaging four frames at each time to thin the film grain. Pixels that changed by more than 4 levels are red.

![What changed in 2 seconds on the ground, before and with swaying shadows](/images/2026-11-08-wind-and-swaying-shadows/what-moved-ground.jpg "Left: before, only the grass blades change. Right: with swaying shadows, the shade patch on the ground also changes.")

Across the picture, 16.0% of pixels changed before and 19.8% with swaying shadows. With the wind off, the picture matches the earlier build.

![The same pose at 8 s and 10 s, before and with swaying shadows](/images/2026-11-08-wind-and-swaying-shadows/flecks-two-moments.jpg "Top: before, the dappled shade beside the grass is the same at both moments. Bottom: with swaying shadows, its outline and flecks have moved.")

Flecks beyond about 11 m stand still, because cascades 2 and 3 and the far face are cached. Making cascade 2 sway would add another 1.3 ms at native for a swing of 1.7 texels.
