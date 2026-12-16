---
title: Leaner cheeks, and a 40-second preview that finds a band before the build
date: 2026-12-12
order: 2
summary: A cheek change left a dark band in front of the ear that the build's gate missed. A clay preview that runs in 40 seconds now finds such bands before a full build.
tags: tools, assets
cover: /images/2026-12-12-leaner-cheeks-and-a-sculpt-preview/clay-now-cover.jpg
---

After the turnaround fixes in [the measured-human work](/posts/2026-12-02-character-tool/), I compared Mara's face with the reference photographs again. Her cheeks looked fuller than theirs. The upper cheek in front of the ear also stuck out, where the face in the photographs runs smoothly inward. I wanted the cheeks leaner without any new marks on the face: no new crease, pit or lump.

My first attempt slimmed each cheek by 2 to 4 mm. The result had a darker band in front of each ear. Finding that out took a full build and a render of every view, about 40 minutes a try. This post covers why a band like that is easy to miss, how a raking light on clay makes it visible, and the preview I wrote so that a candidate shape can be judged in 40 seconds instead. It also covers the gate check that was added so that the same fault cannot pass a build again. The work is on the branch `characters/measured-human`, which was merged to master on 2026-12-16 and is not pushed.

![Clay views of the cheek before, with the first try, and now](/images/2026-12-12-leaner-cheeks-and-a-sculpt-preview/clay-band-and-now.jpg "Clay views at 40 and 20 degrees. Columns: before any cheek change, the first try, now, and where the first try and the current shape sit deeper in a valley than before (six times amplified).")

## Why the shape of a surface is easiest to judge in clay

> **Background: reading curvature from shading.** A matte surface returns light in proportion to the cosine of the angle between its normal and the direction to the light. Where the surface curves, the normal turns, and the brightness changes. A flat region has one brightness. A bulge has a bright side facing the light and a dark side facing away. A hollow has the opposite order. The eye reads these gradients as shape, which is why a sculptor looks at a clay model under one lamp.
>
> The effect is strongest when the light comes from a low angle across the surface, a raking light. A light from the front makes every normal on a face point roughly at the lamp, so small differences in slope change the brightness very little. A light from the side makes the cosine change quickly with slope, and a slope change of a degree or two becomes visible. Raking light also casts short shadows into any hollow, which gives a second cue.
>
> Clay means one neutral colour and no texture. Colour and texture add variation of their own, and on skin they hide small shape errors. A clay render isolates the geometry.

I use clay renders for exactly this. In the picture above, each row is a view at a fixed angle (40 and 20 degrees) under a light on the camera's side and a side key. The three left columns are the shape before any change, after the first try and after the fix. The two right columns are a difference view. For each pixel it shows how much deeper that spot sits in a valley than it did before the change, amplified six times. A valley here is a place that is darker than the brightest skin within 12 mm of it, which matches how the eye picks out a hollow against its surroundings.

The first try's hollow, with a lit ridge in front of it, shows plainly in its difference column. What is left in the current shape is a soft spot about a quarter as deep.

I also made a sheet of sixteen views of the head shape under raking light, as a final check after the fix. I use that sheet for the reviews described below.

## What the band was

The head already has a slight hollow in front of the tragus, the small flap of cartilage at the ear's opening. The first try pulled the cheek inward with its centre behind the peak of the cheek's bulge. The pull deepened the existing hollow. The skin just in front of the hollow moved less, so it was left standing as a ridge.

In numbers, across the height of the cheekbone there was a dip of 0.70 mm along the side of the face, and a valley in the shading 10 to 12 mm wide. The build's gate passed it. Its bump checks look at shapes 3 to 10 mm wide, and this fault was wider than that. A check that looks at one size range cannot see a fault in another. This was the same problem I had met earlier with skin detail: every measurement has a scale, and a fault outside it is invisible to the measurement.

## How a sculpt region works, and what I changed

The face is shaped after the main mesh is built by a set of sculpt regions. A region is a set of vertices around a centre, each moved by an amount that falls off with its distance from that centre. Points near the centre move fully, points at the edge of the region do not move, and the falloff between them blends the change into the surrounding skin.

The weakness of that scheme is where the centre sits. The pull acts on the cheek like pressing a finger into a soft surface: the deepest point is under the finger. If the finger is beside the bulge and not on it, the surface bulges up on the other side of the dent. That is the ridge in front of the ear.

I made three changes to the code:

- **The regions in one place.** The sculpt regions and their falloff live in one module, `character/face/regions.py`, written with numpy only. The Blender build and the new preview run the same code, so the preview does not drift away from the build.
- **A region's centre can move.** Each region has a setting `face.sculpt.<region>.centre`, three numbers (out, forward and up in millimetres, each from -15 to 15). A pull can now sit on the shape it takes away.
- **The build records its sculpt.** The sculpt that was applied is written to `face.json` under `"sculpt"`. A finished head can then be taken back to what it was before the sculpt, which the preview needs.

## The sculpt preview

> **Background: why the loop matters more than the fix.** Shape work is a search. Each candidate is a guess that has to be judged, and the number of candidates I can look at in a day sets how good the result is. At 40 minutes a try, I can look at ten candidates in a working day, and I will stop at the first one that looks acceptable. At 4 seconds a try, a script can score forty candidates in under three minutes, and I look only at the ones that pass. The most useful tool in a loop like this is the one that shortens it. Making the check cheap is worth more than making each check cleverer.

The preview is `python -m character.check.sculpt_preview`. It takes a built head, removes the sculpt that was applied (using the record in `face.json`), puts a candidate sculpt on, and reports, all in about 40 seconds. It needs no build and no engine. Against a real build it is within 0.1 mm, with a mean of 0.01 mm over the points that moved, so I can trust it as a stand-in for the build.

It reports five things:

- the gate's shape checks;
- troughs, from exact cuts through the side of the face, compared with the build;
- clay valleys at six angles, each measured as how much darker a spot is than the brightest skin within 12 mm;
- the front outline at each height;
- the head's outline over each reference photograph, from that photograph's fitted camera.

A search script scores a candidate in about 4 seconds, using the trough and valley numbers as limits. The limits are a trough of 0.15 mm and a valley value of 0.02. The first try reads 0.70 mm and 0.066, so it fails both by a wide margin. The script tried forty-odd pulls before I built one.

## What the search found

- A pull centred behind the bulge always leaves the band, whatever its size.
- Pulling the cheekbone side and the cheek side as two regions leaves a trough between them.
- A larger pull alone does not help.
- What works is a single pull placed on the bulge: `cheekSide` at 5 mm, size 1.4, with its centre 4 mm forward. Nothing else changes.

The table gives the half-width of the face, in millimetres, at six depths under the pupils.

| mm under the pupils | 5 | 15 | 25 | 35 | 45 | 55 |
|---|---|---|---|---|---|---|
| before | 64.7 | 65.8 | 65.9 | 64.6 | 62.1 | 58.2 |
| first try (the band) | 64.2 | 63.7 | 61.9 | 60.5 | 58.9 | 57.6 |
| now | 64.5 | 65.0 | 63.3 | 60.8 | 58.7 | 57.7 |

![Half-width of the face by depth, before, the first try and now](/images/2026-12-12-leaner-cheeks-and-a-sculpt-preview/face-half-width.svg "The numbers of the table as lines. The first try takes 4 mm off the middle of the cheek, where the ear's hollow sits. The current shape leaves the upper cheek close to the original and takes the width off lower down.")

The first try takes 4 mm off at 25 mm under the pupils, the height of the ear's hollow. The current shape takes 2.6 mm there and keeps the upper cheek nearly as it was, so the pull no longer leaves a step. Against the skin outline in the front reference photograph, the face is now within about 1 mm a side from 35 to 60 mm under the pupils. Before, it was 2 to 5 mm wider. A second front photograph, taken with the hair back, says the face is now 2 to 3 mm a side too lean. That disagreement between the photographs is still open.

## The gate checks the sculpt too

A fix that depends on my remembering to run the preview is not enough. Every build now measures the grooves of its own region sculpt in the gate (`gate.sculpt_grooves`), against the same limits as the preview. On a copy of the first try's build, the gate fails eight ways, so the mistake I made by hand is now caught by the build.

## How I checked it

- **Full build.** The sculpt moved 512 points by up to 5.0 mm. After the re-join of the photo-matched maps, the standalone gate passes: shape, colour and the new sculpt checks. Sculpt grooves: trough 0.019 mm, valleys 0.004 to 0.018.
- **Two independent reviews.** I had two reviews judge the result from the meshes, the clay and raking sheets and the six photograph views. Both found the band gone and no new line, lump, pit or crease. Nothing else moved: the eyes by 0.03 mm, and the nose, mouth and chin by 0.00 mm. The jaw is untouched. The first try had also pulled the jaw by up to 1.3 mm.
- **Left open.** A soft, wide darkening at 20 degrees (valleys 0.018, under the 0.02 limit). The upper cheek at the zygomatic arch is 1 to 1.4 mm fuller than the first try had it, but within 0 to 0.7 mm of the three-quarter photograph. The build has one vertex fewer than the last (24,386 against 24,387), which breaks any comparison between builds that matches vertices by index.
- **Tests and bake.** The Python tools pass 878 tests, including new ones for the regions, the preview's measures and the centre setting. The layer rules made me split the preview into `check/grooves.py` and `check/sculpt_preview.py` and move the regions under `face/`. I rebaked the hallway for her new mesh, and the light change was 0 %.

## Other fixes from the same two days

I committed these together with the sculpt work. They are smaller than the cheek band and each had its own cause.

- **Shadow proxies.** When a lamp's shadow map is too coarse to resolve her fine triangles, the shadow pass draws a clustered copy of her opaque parts. The copy uses cells of 2, 4 or 8 mm, split by joint and by whether an expression moves the vertex, so fingers, lids and lips stay apart. Each shadow face picks the coarsest level whose cell is at most half its texel at her. A review found that on a part as small as a fingertip, a few clustered triangles turned over. At the pole of a sphere, a cap was drawn both ways: 17 % of the area at 8 mm cells. Those triangles are now dropped, and a test on a fingertip-sized sphere holds the fault at 0 %.
- **Vertex ambient occlusion.** The importer drops the far hair cards, but their triangles stayed in the mesh, and the AO and wear bakes still treated them as solid. They closed the sky over the sides of her face. The outer cheek read 0.02 open with them and 0.77 without, which is 12 L* darker under every light. Triangles that no part draws are now skipped.
- **The head scaled to the body.** Her body is 1,840 mm tall, but the head was a median woman's: 8.5 heads to her height, against the median 7.6. The finished head is scaled by 1.121 about the neck's top joint, taken from the stature over head circumference in the ANSUR II survey (`body.headScale`). Every face check judges the face at its unscaled size, so the face keeps the shape the photographs passed.
- **The photograph's relief held to the painter's.** The photo-matched normal map had 5.5 to 8 times the painted map's slope in bumps 3 to 8 mm wide. It now keeps the photograph's relief finer than 3 mm and takes the painted slope above that, per UV island. A surface low-pass took the jaw's colour step from 0.163 to 0.128 ΔE per mm.

### Hair inside the head

The scaling change caused a failure I had not expected. The C++ character tests failed with 2,856 hair strand segments running through her head. The build's own hair check runs before assembly, and the head scale happens in assembly, so nothing had checked the hair against the scaled head.

The cause was how each strand moved with the scale. A strand moved with the skin at its root. A nape strand that sweeps up into the ponytail kept the nape's share of the scale, while the crown under it took all of it, so the strand ended up inside the crown. The fix took five builds, each measured with the new gate before the next, about 3 minutes each with the earlier stages cached.

| How strands move with the scaled head | Segments in the body | Kinks (p99 turn) |
|---|---|---|
| each whole, with its root | 2,856 | 21.9° |
| each point with the skin nearest it | 27 | not measured |
| and, near the skin, exactly as the skin polygon under it | 25 | not measured |
| and the offset from that skin scaled as the skin is there | 10, all nape roots | 37.5° |
| and a segment still crossing the scaled skin lifted off it | 0 | 37.5° |
| and hair away from the body carrying the move of the point before it | 0, but 2 through the hair tie | 21.9° |
| and hair in and near the ponytail's band moving as the band | 0, tie 0 | 22.0° (committed: 22.1°) |

The last row has no segment in the body, none through the tie, and the kink measure back at its original level. The rows before it show how each fix cleared one group and exposed the next, which is why I measured after every build and did not read the hair by eye.

## Results and open items

The cheeks are leaner and the band in front of the ear is gone. The face stays within about 1 mm a side of the front photograph's outline over the lower cheek. The jaw, eyes, nose, mouth and chin are unchanged within 0.03 mm.

The more lasting result is the loop. A shape candidate is now judged in 4 to 40 seconds, and the gate checks the same grooves on every build. I expect to use the preview for the next sculpt changes.

Still open: the disagreement between the two front photographs on the face's width, the soft darkening at 20 degrees, and the changed vertex count. The next step is the skin: her colour was several shades where it should be one, as the [next post](/posts/2026-12-13-one-skin-tone/) describes.
