---
title: Closing the woods' edges, and editor checks for light and cost
date: 2026-10-31
order: 1
summary: I closed the woods' edges with a skirt, a bank and impostors, found it had darkened the baked light, and added bake light-change and draw-cost checks.
topics: outdoors, editor
cover: /images/2026-10-31-woods-bounds-and-checks/edge-east.jpg
---

I could walk to the edge of the woods and see past it. Invisible walls stop the player, but they hide nothing, so beyond them the ground simply ended in white haze. I wanted every side closed.

Adding the surroundings was straightforward until the baked lighting changed: it took a whole stop of light off the woods, and nothing looked wrong in the editor. I found it only in benchmark images. That led to the second half of this post, two checks that make the editor report such side effects at the moment of the edit: how far a bake moved the light, and what an edit costs to draw.

> **In short**
>
> - **Goal:** close the woods on every side, without changing how the playable area looks or costs.
> - **Approach:** a coarse ground skirt that rises into a wooded bank, a trunk line at the walls, undergrowth, and flat impostors for everything far away. Then a light-change report on every bake and a draw-cost check in the editor.
> - **What worked:** keeping the surroundings out of the lighting bake, and checking both reports by making the mistake again on purpose.
> - **What did not:** with the surroundings in the bake, a view's mean brightness fell from 21.0 to 9.6 out of 255. A higher ridge did not remove a glowing strip of sky.
> - **Result:** the woods are closed on every side. The day woods cost the same and the night woods about 0.3 ms more, about 3%.

![At the east wall, before and after](/images/2026-10-31-woods-bounds-and-checks/edge-east.jpg "East wall. Left: white haze past the edge. Right: ground, trunks and undergrowth.")

## Closing the edges of a scene

A playable area is finite, and the renderer has to draw something at its border. Games put geometry around it that can be seen but never reached, arranged so that every line of sight from inside ends on something solid: terrain that rises into a ridge, dense objects such as trunks along the boundary, and foliage over the crest so that no sky shows. Everything out there is cheap, because nobody gets close. It has no collision, it uses low levels of detail, and the farthest objects are impostors.

An impostor is a flat stand-in for a 3D object. The object is rendered once, from several directions, into a texture, and the engine draws a few textured cards that show that picture instead of the mesh. Crossing several cards at angles makes the stand-in readable from any side. A card version has a few dozen triangles where a tree's last level of detail has thousands. The picture is fixed, so lighting and parallax are wrong up close, and the switch from mesh to cards must happen far enough away that nobody sees it.

![The edge of the woods in side view](/images/2026-10-31-woods-bounds-and-checks/edge-section.svg "A side view, not to scale. The walkable ground ends at the invisible wall. Beyond it the skirt runs on, rises into a bank, and is covered by trunks.")

The woods now close on every side with four pieces:

- **The skirt.** The ground carries on 60 m past every wall, in 8 coarse tiles on a 2 m grid, about 22,000 triangles in all. Within about 25 m it rises into a bank 6 to 7 m high. It tucks 2 m under the woods' own ground tiles and sits 0.3 m lower, so no crack shows where the two grids meet.
- **The trunk line.** A row of trees and poles stands 0.6 to 2.4 m outside every wall, about 1.5 m apart.
- **The wooded bank.** About 2,400 trees climb the bank, close together at its foot, thinner up the slope and close again at the back, where broad crowns shut the view.
- **The undergrowth.** From 12 m out, about 3,400 bushes and saplings fill the gaps between the far trunks where sky had shown through. No tree stands where it would rise over the house's roof as seen from the gate, because the reference photographs show open sky there.

Each tree and pole is rendered once by Cycles onto four crossed cards, 24 triangles, and drawn from 60 m (42 m for poles) in place of the roughly 6,000 triangles its last level still has. The cards are cut to the object's outline, because the transparent parts of a card still cost depth-test work. Bank trees more than 16 m out are only impostors, and so is the undergrowth. Both stop drawing at 70 m and 50 m, since the woods hide them from deeper inside.

![The yard's far end, before and after](/images/2026-10-31-woods-bounds-and-checks/edge-yard-far.jpg "The yard's far end. The empty haze becomes a floor of leaves with trunks standing on it.")

## Why geometry in a lighting bake changes the light

The woods' bounce and sky light is baked into a grid of irradiance probes. A bake shoots rays from each probe in many directions. A ray that hits a surface sees it lit by the scene's lights, and from the second bounce on by the previous bounce's probes. A ray that escapes the scene sees the sky. The probe stores the result averaged over the hemisphere with a cosine weight:

`E = integral over the hemisphere of L(w) * cos(theta) dw`

For an unoccluded uniform sky of radiance `L` this is `pi * L`. Anything that blocks part of the sky replaces `L` in those directions with the radiance of whatever the ray hit, which is almost always darker. The more geometry the bake can see around a probe, the lower its sky term. Including or excluding a mesh from a bake is therefore a lighting decision and not only a performance one: a mesh in the bake is an occluder and a bounce surface, and a mesh left out is invisible to the light.

In the woods, rays that used to escape toward the horizon now hit the bank and its trees. With the surroundings in the bake, one bench pose fell from 21.0 to 9.6 in mean brightness out of 255, and the exposure meter fell a whole stop with it. Even the bare skirt alone, without trees, took the view to 15.2.

The geometry out there does not light the woods in the finished look. It only has to be seen. Mesh renderers now have an **In Lighting Bake** field, on by default, and the surroundings have it switched off. The woods' bake stays what it was. Two consequences follow. The bank's own probes now see open ground, since the bank cannot see itself, so their intensity is turned down to 0.4, which stands in for occlusion that the bank's bake cannot see. A per-volume choice of which geometry each bake sees would be the correct fix, and I have not built it. And the bank's trees cast real-time sun shadows onto it, because their shadows are not in the bake.

Two smaller problems showed up on the way. The renderer clamped every probe volume's half-size to 100 m, which cut short the coarse volume that covers the surroundings and left a bright band 25 to 30 m out, so the limit is 250 m now. And with the bank only 6.5 m high, a strip of sky glowed at eye level between the crest and the crowns. Raising the bank to a 16 m ridge did not help, because the band moved up with it and the higher ridge shaded the woods. The undergrowth closed it.

Inside the woods little else moved: mean brightness at the path start went from 21.0 to 20.9 by day. Poses that look out at an edge got darker, such as into the bank by day (16.2 to 13.2), because they now see trunks where they saw bright haze.

Speed was close to flat. By day the impostors on the woods' own far trees paid for the bank, and one pose went from 9.15 to 8.75 ms. The night woods went from 8.884 to 9.185 ms at 1440p, 0.30 ms or about 3% more, because poses that look toward an edge now draw the trunk line and the foot of the bank where they used to see empty sky. At the gate that is about one million more triangles and 11 to 15 million more prepass pixels. The woods were already over my budget for a GPU of RTX 3060 class, so this cost stays open.

## Every bake says how much the light moved

A bad bake does not crash or fail validation. It only makes the picture slightly different. The defence is to treat the output as a number: keep the previous result, reduce both to a statistic that captures what matters, here how much bounce light each volume holds, and flag a change past a threshold. The bake has to be deterministic, so that a change in the statistic means a change in the scene, and the report has to appear at the moment of the edit, because a side effect costs more the later it is found.

Before a bake overwrites the probe file, it reads the old one. For each probe volume it compares the mean light of the probes, old against new, as luminance `E / pi` averaged over each probe's interior texels and then over the probes. Probes inside walls do not count. In the editor the bake's status line now ends with something like "Light change: woods +2%". Past 15% the warning comes first, as a warning toast and a log line.

I checked it by making the mistake again. In the live editor I put the eight skirt tiles back into the bake as one undo step and baked. The result was "probe_volume_woods -16%, probe_volume_surroundings -23%", with the warning. I then undid the change and rebaked, which gave +19% and +29% back, and the bake files came out byte-identical to the ones before. That confirms the bake is deterministic and that nothing of the test remained in the scene.

![The warning in the editor's status bar](/images/2026-10-31-woods-bounds-and-checks/bake-warning.jpg "After putting the skirt back in the bake, the status bar leads with the warning: probe_volume_woods -16%, probe_volume_surroundings -23%.")

One result shaped the threshold. The volume's mean moved 16% where the pixels on the path moved about 28%. The mean covers shade and open ground together, so it dilutes a local change. An average can also stay under its line while one place goes dark, so the bake now cuts each volume into 8 m columns and compares each with the last bake. It reports the spot that moved most and warns past 30%. Spots darker than a quarter of the volume's mean are not judged, because their relative change is noise. In the same test the worst spot fell 47%, at the east wall where the skirt meets the woods. The average had only just crossed its line, and the spot shows where to look.

## A cost check in the editor

My budget is about 8 ms of GPU time on a 3060-class card. A budget only helps if the cost of each change is visible when it is made, because measuring the frame once at the end says that you are over and not which edit did it. The approach is a fixed set of camera views per scene, timed by the GPU's own timestamps and compared with the last accepted run. The views must settle first, since shadows, streaming and the anti-aliasing history change the cost during the first frames. The threshold must be relative and absolute, so that a change on a very cheap view does not warn. Timing must run with vsync off, or every result reads as the refresh rate.

The scene keeps its views in a file next to it, and a menu command adds the viewport camera to them. The Cost Check command flies the viewport through the views. At each it waits 40 frames to settle, then times the GPU over 90 frames with vsync off, about 1.5 s per view. A view warns when it grows by more than 5% and by more than 0.25 ms, and the passes that grew are named. The check refuses to compare when the GPU or the viewport size differs from the last check, and says so.

I gave the woods four views from the bench poses. Two checks with no change in between agreed within 0.02 ms, under 1%, which is why I tightened the line from 10% and 0.3 ms to 5% and 0.25 ms. Then I changed something on purpose. Turning screen-space reflections on for every surface added about 7% in every view, and the check named the cause as "ssr +0.31". The old line would not have warned, and the new one does.

![The Cost Check warning after turning reflections on](/images/2026-10-31-woods-bounds-and-checks/cost-warning.jpg "The status bar after turning screen-space reflections on for every surface: view 1 5.15 to 5.51 ms (+7%, ssr +0.31), view 2 4.18 to 4.45 ms (+6%).")

## Results

The woods are closed on all sides, the playable area renders as it did, and the editor now says so when a bake moves the light or an edit adds draw cost. The night woods are 0.3 ms slower for it. The probe intensity of 0.4 on the bank should become a per-volume choice of what each bake sees.
