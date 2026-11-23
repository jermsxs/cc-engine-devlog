---
title: Merging the side branches and cutting the cost of swaying shadows
date: 2026-11-09
order: 1
summary: I merge three branches and check them against the old master, then cut the swaying shadows from 2.15 ms to about 0.35 ms by taking turns, measuring hidden plants and limiting the sway to one cascade.
tags: shadows, performance, foliage
cover: /images/2026-11-09-merge-and-swaying-shadow-cost/one-cascade.jpg
---

Three lines of work had piled up in separate branches: the renderer inspection and the walking-clarity changes, the streaming fix from [the previous post](/posts/2026-11-08-streaming-stall/), and the [swaying shadows](/posts/2026-11-08-wind-and-swaying-shadows/). I merged all three into master and then checked that the result ran no worse than before, apart from the cost I had accepted for the swaying shadows. That cost was 2.15 ms a frame in the day woods at native resolution. I then spent the rest of the day getting most of it back without changing the look. This post covers the merge check and three optimisations: cascades taking turns, a measurement of hidden plants that ended with an idea I dropped, and swaying only the nearest cascade.

## The merge and the check against the old master

I merged the three branches: `render/foliage-upscale` (the work on far canopy, walking and the renderer inspection), the streaming branch, and the swaying shadows branch. Five files conflicted: the diary volume and its index, the roadmap, the developer API document and the frame-log columns in `Automation.cpp`. I kept both sides in all five. The frame log now ends with `record_ui_ms, shadow_faces_swaying`. For the swaying shadows I kept cascades 0 and 1 as the default. The shadow session had measured +2.06 ms at native for that setting, and I chose it knowing the price.

To judge the result, I needed the old master as it was (commit `74857a0`) so that both builds could be walked back to back. I copied its game, shaders and demo folder to a scratch folder and shared the textures and caches. The checks were:

- a full Release build and all 125 tests;
- `Scripts/Validate-Engine.ps1`, which runs the scene checks, the game and editor runs, the editor smoothness check (0 hitches) and the MCP smoke test, all of which passed;
- the frame-spike walk in the day and night woods, at native and at Performance, with each build walked twice per preset in mirrored order: old, new, new, old;
- the same walk captured from both builds, 60 frames, with the wind and head bob live and the same fixed clock so the poses match;
- standing still at the path start, to see what changes in 2 seconds.

The mirrored order matters. Machine temperature, clocks and background load drift over a session. If the old build always ran first, any drift would be charged to one build. With old, new, new, old, drift cancels to first order.

### Frame times

Mean of two walks, 1,880 frames each, at 2560 by 1440 on the RTX 4070. The p99 column is the frame time that 99 % of frames come in under.

| | Frame before | after | p99 before | after | GPU before | after | Shadow pass before | after |
|---|---|---|---|---|---|---|---|---|
| Day woods, native | 9.97 | **12.12** | 11.22 | 13.15 | 9.71 | 11.84 | 0.11 | 2.45 |
| Day woods, Performance | 5.78 | 6.02 | 6.98 | 7.00 | 4.47 | 5.29 | 0.06 | 0.70 |
| Night woods, native | 9.27 | 9.31 | 11.01 | 11.11 | 9.01 | 9.06 | 0.41 | 0.43 |
| Night woods, Performance | 5.25 | 5.26 | 6.25 | 6.32 | 4.52 | 4.70 | 0.33 | 0.34 |

The day woods at native pay for the swaying shadows: 2.15 ms a frame, nearly all of it in the shadow pass, which went from 0.11 to 2.45 ms. At Performance the frame grows by 0.24 ms. The GPU does 0.8 ms more, but most of that is hidden because the frame waits on the CPU there. The night woods are unchanged, since the torch's shadow face was already drawn every frame. With the budget for a 1440p, 60 fps target on an RTX 3060-class card at about 8 ms, 12.1 ms on the 4070 was too high, which is why the rest of the day went on this cost.

### Slow frames

The old master had one frame over 13 ms in 8 walks, at Performance. The merged build at native had three waits in present of about 10 ms, giving frames of 16 to 18 ms, in two of its four native walks. The GPU's own frames were steady around them. The old master had none in its four native walks. The branch builds had some before the merge too, so I cannot attribute them to the merge, and I have not explained them. Two native walks failed the spike check because of them, with worst frames of 17.5 and 18.1 ms against a limit of 15 ms.

At Performance, one of four merged walks had two frames of 14.5 and 14.9 ms. Recording the shadow pass took 10 to 11 ms instead of 2 ms for the same two faces and the same casters, and no texture arrived. That was a stall inside recording and not more drawing. In every slow frame, streaming took under 0.04 ms.

### Walking

I captured the same 60 walking frames from each build. Moving contrast is the detail kept while walking. Flicker is the share of pixels that reverse from one frame to the next.

| | Moving contrast before | after | Flicker before | after |
|---|---|---|---|---|
| Max | 3.58 | **4.01** | 14.6 % | 15.5 % |
| Performance | 2.33 | **2.48** | 11.4 % | 13.2 % |

The merged build keeps 12 % more detail at Max and 6 % more at Performance. Flicker rose because more of the picture moves while walking: the grass tips and seed heads now stay, the near shade patches move with the wind, and the clarity work chose sharpness over blur in motion. The walking-against-standing detail from the frozen-time dolly is Max 0.884 and Performance 0.573, the same as on the branch, so the merge kept the inspection's numbers.

![The same walking frame from both builds](/images/2026-11-09-merge-and-swaying-shadow-cost/walking-before-after.jpg "The same walking frame from the old master (left) and the merged build (right). Top two rows: Max, as the whole frame and an enlarged crop of the grass. Bottom two rows: Performance.")

At Performance the old master smears the grass blades and the ferns into haze while walking. The merged build keeps the blades, their seed heads and the fern fronds. Its blade edges step at the render pixels, which is the 50 % resolution itself.

Standing still at the path start, I compared the mean of four frames at 8 s with the mean of four at 10 s on the fixed clock. On the old master 14.5 % of the picture changed, and 19.4 % of the lower half. On the merged build it is 17.7 % and 24.8 %. The shade patches on the ground now move with the leaves. In the distance fewer pixels change than before, because the far canopy holds still.

![What changed in 2 seconds standing still](/images/2026-11-09-merge-and-swaying-shadow-cost/standing-what-moved.jpg "What changed in 2 seconds standing still, in red over the darkened picture. Top: the old master, where only the plants move. Bottom: the merged build, where the shade patches on the ground move as well.")

## Swaying shadows at half the cost

### Where the cost was

I measured before changing anything. These are shadow-pass GPU times over the woods walk at native, with the number of triangles and pixels the pass shaded in a frame.

| What was drawn | Shadow GPU | Triangles a frame | Pixels shaded a frame |
|---|---|---|---|
| Swaying shadows off | 0.01 ms | 0.5 M | 3.5 M |
| Cascade 0 only | 0.88 ms | 2.6 M | 58 M |
| Cascades 0 and 1 (the default) | 2.46 ms | 7.8 M | 127 M |

The pixel count is the figure that explains the cost.

> **Background: why foliage is expensive in a shadow map.** A shadow map draws depth only, so the pixel shader does very little. For a solid object that is cheap. A leaf is different. Leaves are drawn as flat quads with an alpha-tested texture, so the shadow pass must run a shader that samples the texture and discards the transparent texels. A depth test cannot reject the hidden layers early, because the shader may still discard a texel and let the layer behind it show through. Every leaf layer over a texel is therefore shaded, and a crown holds many layers. The cost scales with the number of leaf layers per texel and with the number of texels drawn, and not only with the triangle count.

Two tiles of 2048 by 2048 texels are 8.4 M texels. Shading 127 M pixels into them is about 15 alpha-tested leaf layers per texel, and the wind also moves 7.8 M triangles in the vertex shader. Trunks, rocks and the ground make up 27 % of the triangles but almost none of the pixels. Drawing only the swaying casters every frame saved 0.2 ms, so I did not build a separate cache for the still casters.

### The cascades take turns

The two swaying cascades are each redrawn every frame. I changed that so each is redrawn every other frame, staggered so that one cascade is redrawn per frame. This halves both the triangles and the pixels.

![Cascade 0 and cascade 1 alternating over six frames](/images/2026-11-09-merge-and-swaying-shadow-cost/turns.svg "Each swaying cascade is redrawn every other frame, staggered, so one is redrawn on each frame. A resting cascade keeps the sway it was drawn with.")

Taking turns is acceptable because of how small the motion is. A leaf moves a millimetre or two per frame, which is under one texel of the nearest cascade (4 mm). A shadow that is one frame old is at most one texel behind its leaf. Before the swaying shadows existed, shadows did not move at all, and they were a whole swing (66 mm) away from the leaves.

The rules for resting are strict. A resting cascade keeps its tile only if that tile was drawn swaying from the same face and with the same casters. A cascade that has to move, or one where a caster came or went, is redrawn at once. A resting cascade also keeps its face, through a hold mask in the move picker, and moves on its own turn. The torch is still redrawn every frame. It is close to the player and was never the cost. A test, `SwayingCascadesTakeTurns`, covers the turns and the hold mask, and `--shadow-wind-every-frame` brings back the old behaviour for comparison.

Woods walk, 1,880 frames at native, in mirrored order:

| | Every frame (before) | Turns (after) |
|---|---|---|
| Day woods, native: frame | 12.19 / 12.14 ms | **11.07 / 11.06 ms** |
| shadow pass (GPU) | 2.44 / 2.40 ms | **1.23 / 1.19 ms** |
| slow frames (spike check) | 1 + 1, both walks failed | 0 + 0, both passed |
| Day woods, Performance: frame | 5.95 / 5.85 ms | 5.90 / 5.91 ms |
| GPU | 5.31 / 5.31 ms | **4.95 / 4.95 ms** |

At native the swaying shadows now cost about 1.0 ms instead of 2.15 ms. At Performance the GPU does 0.36 ms less a frame, but the frame waits on the CPU and stays at 5.9 ms. That is headroom for a slower GPU.

![The same frame with turns and with every-frame redraw](/images/2026-11-09-merge-and-swaying-shadow-cost/turns-vs-every-frame.jpg "The same frozen-camera frame with the swaying cascades taking turns (left) and redrawn every frame (right). The leaf shadows and the sun patches on the path look the same.")

To check the look I captured the same dolly frame in both modes and compared them side by side. The shadows match in detail, and only the moment of the wind differs. The wind runs on the real clock, so no two runs give the same pixels: the same mode run twice differs as much as turns against every frame. There are no seams or doubled shadows where cascade 0 hands over to cascade 1.

### Tried and dropped: leaving cascade 0's area out of cascade 1

The shader reads cascade 0 wherever its tile covers a receiver, so cascade 1 never shows the casters in that area. Leaving them out of cascade 1 looked like a saving that cost nothing. I built it exactly: cascade 0's far plane reached the scene's deepest receiver, and cascade 1 was redrawn whenever cascade 0 moved. It saved nothing: 11.15 and 11.32 ms with it, 11.25 and 11.26 ms without. A tree's crown is too large to fit inside cascade 0's square and clear of its blend band, so almost nothing was left out, and the deeper far plane added casters to cascade 0. I took it out again.

## Why some views are faster, and hidden plants

I noticed that the frame rate changes with where I stand and which way I look. To see why, I benchmarked the 12 woods poses at native and toggled one feature at a time.

| Pose | Frame | Prepass | Opaque | Prepass triangles |
|---|---|---|---|---|
| path start | 11.9 ms | 3.65 ms | 4.25 ms | 13.0 M |
| long stretch | 12.2 ms | 3.43 ms | 4.48 ms | 11.5 M |
| looking back | 9.6 ms | 1.93 ms | 3.24 ms | 5.8 M |
| up at the canopy | 9.5 ms | 2.58 ms | 2.85 ms | 6.1 M |
| gate, close | 8.8 ms | 2.09 ms | 3.07 ms | 4.7 M |

The prepass is the depth and visibility pass for plants that [I split out earlier](/posts/2026-11-03-leaf-prepass/). It costs about 0.21 ms per million triangles, and the triangle count follows how much of the woods is in front of me. At the path start, 13 M triangles are drawn for a screen of 3.7 M pixels, and only 0.3 M of those triangles win a pixel. The opaque pass costs per pixel, and every view shades about one screen of pixels, so it varies less. Looking up shows sky, which is cheap, so that view is faster. The remaining costs are fixed: shadows 1 ms, volumetrics 0.9 ms and ambient occlusion 0.55 ms.

### Counting what is hidden

The plant compaction already knows which plant instances won a pixel. I now read its counts back two frames later, and the bench report's `passCounts` has three new fields: `hiddenInstances`, `hiddenTriangles` and `visibleTriangles`. At the path start, 5,100 of 6,800 plant draws won nothing. They cost the prepass 4.7 M of its 13 M triangles. That looked like a large saving, if those plants could be skipped without anything popping into view.

### Occlusion culling, built and dropped

> **Background: occlusion culling with a depth pyramid.** Occlusion culling skips drawing an object when something nearer already hides all of it. A common GPU method builds a hierarchical depth buffer from the depth of the nearer geometry: a pyramid of images, each level holding the farthest depth of a block of texels in the level below. An object's bounding box is projected onto the screen, the pyramid level whose texel size matches the box is chosen, and the box's nearest depth is compared with the farthest stored depth. If the box is entirely behind, the object cannot be seen and is skipped. A compute shader can do this for thousands of objects and write indirect draw arguments for the survivors.
>
> The test is conservative. It can only prove that a whole bounding box is hidden. An object partly hidden by a surface full of holes, such as a leaf canopy, is never proven hidden.

I built the whole thing. A plant that was hidden in the last read-back frame waited. The prepass drew everything else first. A farthest-depth pyramid was built from that depth, and a compute pass tested each waiting plant's bounds against it. The plants that passed were drawn with indirect draws. Nothing could pop, because the test reads only the current frame's depth.

It culled about 950 plants at the path start, which took the prepass from 13.0 to 11.3 M triangles, and it lost overall. Splitting the prepass, building the pyramid mid-frame and issuing the indirect draws cost about 0.15 ms and saved only about 0.1 ms. Looking back it culled 3 plants and still paid the 0.15 ms. The hidden triangles are mostly inside and behind tree crowns. Leaves are full of holes, so they hide plants pixel by pixel but never block a whole bounding box. I removed it.

### What stayed: a slim vertex shader for the prepass

The plants' visibility prepass draws more triangles than any other pass. It ran the full scene vertex shader: last frame's wind for motion vectors, the tangent frame, wear and occlusion, about 30 outputs per vertex. It then threw nearly all of that away. A new `VSVisibility` works out only where the vertex is now, plus its uv. I split the wind code so that both shaders share one function for the current position (`WindDisplacement` and `ApplyWindCurrent`), and both mark the position `precise`.

The attribute and lit passes test depth against this depth with an EQUAL comparison, as explained in the entry on the prepass split. EQUAL is safe only when every pass computes exactly the same value for the same triangle, and an earlier variant once lost leaves by changing a single bit. The compaction check in `LeafPopTests` still finds 2 changed pixels in 100,000 and a coverage gap of 0.00002, as before.

I benched the 12 woods poses at native, 200 frames each, in mirrored order:

| | Before | After |
|---|---|---|
| Prepass, average over the poses | 2.81 / 2.82 ms | **2.68 / 2.73 ms** |
| Frame, average | 10.65 / 10.77 ms | 10.61 / 10.76 ms |

The prepass is faster on every pose in both pairs, by 0.05 to 0.2 ms. The frame moves by the same amount, which is inside the run-to-run noise. A first attempt at this bench was spoilt because another program used the GPU halfway through and every pose took twice as long. I ran it again on an idle GPU.

![The woods at the path start with the slim visibility shader](/images/2026-11-09-merge-and-swaying-shadow-cost/path-start-slim-vs.jpg "A woods frame at the path start, drawn with the slim visibility shader. There are no specks of sky in the canopy.")

## Only the nearest shadows sway

After turns and the slim shader, the swaying shadows still cost about 1 ms, nearly all of it cascade 1 (9 mm texels, the ground from about 5 to 11 m). I decided to sway only the nearest cascade. Cascade 0 covers the ground within about 5 m, where a leaf's shadow is easiest to see moving. With only one cascade swaying, it is redrawn every other frame, so its own cost halves as well. This is `SwayingSunCascades` = 1, and `--shadow-wind-cascades=N` lets more cascades sway for comparison.

Woods walk at native, 1,880 frames, mirrored order:

| | Two cascades (before) | One cascade (after) | No swaying |
|---|---|---|---|
| Frame | 11.00 / 11.03 ms | **10.36 / 10.40 ms** | 10.02 ms |
| Shadow pass (GPU) | 1.27 / 1.29 ms | **0.54 / 0.53 ms** | 0.13 ms |
| Slow frames (spike check) | 0 + 0 | 1 + 0, both passed | 0 |

The swaying shadows now cost about 0.35 ms, against 1.0 ms before this change and 2.1 ms at the start of the day. One more one-cascade walk was flagged as run on a busy machine, because another program took 28 % of the CPU for a second and present waits reached 23.7 ms. I ran it again and left that walk's mean of 10.56 ms out.

![The path start with one cascade swaying](/images/2026-11-09-merge-and-swaying-shadow-cost/one-cascade.jpg "The path start looking down at the ground, with only cascade 0 swaying. The leaf shadows and sun flecks match a capture with two cascades swaying. There is no seam where the swaying shadows hand over to the still ones.")

I captured the same still frame with one cascade and with two and compared them. The leaf shadows on the path and the sun flecks match, and only the wind's moment differs. I found no seam and no doubled shadow where the swaying near shadows hand over to the still ones further out.

## Results

- The merged build passes all 125 tests, `Validate-Engine.ps1` and the walks. The day woods at native are 12.12 ms against 9.97 ms before the merge, with the extra cost in the swaying shadows. The night woods and the Performance preset are within 0.3 ms.
- Swaying shadows now cost about 0.35 ms at native instead of 2.15 ms, through turns and sway limited to cascade 0.
- The slim visibility shader saves 0.05 to 0.2 ms in the prepass. Occlusion culling saved less than it cost and is not in the engine.

## Open issues

- A graphics-menu switch for swaying shadows (off, near, near and middle) would let the lower presets drop them. Today they are on at every preset unless the command line turns them off.
- The waits in present of about 10 ms at native and the shadow-recording stall of 10 to 11 ms at Performance are not explained.
- The remaining per-view cost is leaf layers. Most triangles in a visible tree win nothing, and only finer culling inside a crown, in clusters, could skip them.
- The fixed costs are next to check: volumetrics at 0.9 ms while the woods fog is meant to be nearly invisible, and ambient occlusion at High at 0.55 ms.
- Leaf detail still switches without hysteresis, and drops to coarser mips are still made on the render thread.
