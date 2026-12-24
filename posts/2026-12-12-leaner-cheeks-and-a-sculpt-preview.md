---
title: Finding a shading band on a face in 40 seconds, not 40 minutes
date: 2026-12-12
order: 2
summary: Slimming a cheek left a dark band in front of the ear that the build's checks missed. A clay preview now finds such faults in 40 seconds.
topics: faces
cover: /images/2026-12-12-leaner-cheeks-and-a-sculpt-preview/clay-now-cover.jpg
---

After the turnaround fixes in [the measured-human work](/posts/2026-12-02-character-tool/), I compared Mara's face with the reference photographs again. Her cheeks looked fuller than theirs, and the upper cheek in front of the ear stuck out where the face in the photographs runs smoothly inward. I wanted leaner cheeks without any new mark on the face: no crease, pit or lump.

My first attempt slimmed each cheek by 2 to 4 mm. It left a darker band in front of each ear. I only found that out after a full build and a render of every view, which took about 40 minutes per try. This post explains why such a band is easy to miss, how a raking light on clay makes it visible, and the preview that lets me judge a candidate shape in 40 seconds.

> **In short**
>
> - **Goal:** slim the cheeks without adding any dip, ridge or crease.
> - **Approach:** move the centre of the sculpt pull onto the bulge it removes, and judge candidates with a fast clay preview before any full build.
> - **What worked:** a single pull placed on the cheek's bulge, found by a script that scored about forty candidates in seconds each.
> - **What did not:** a pull centred behind the bulge always left a ridge, whatever its size. The build's own checks did not notice it.
> - **Result:** the band is gone. The face is within about 1 mm a side of the front photograph's outline over the lower cheek, and every build now checks for this fault.

![Clay views of the cheek before, with the first try, and now](/images/2026-12-12-leaner-cheeks-and-a-sculpt-preview/clay-band-and-now.jpg "Clay views at 40 and 20 degrees: before any change, the first try, the current shape, and two difference views that mark where a valley became deeper.")

## Why clay shows shape best

> **Background: reading shape from shading.** A matte surface returns light in proportion to the cosine of the angle between its normal (the direction it faces) and the direction to the light. Where the surface curves, the normal turns and the brightness changes. A bulge has a bright side toward the light and a dark side away from it; a hollow has the opposite order. The eye reads these gradients as shape, which is why a sculptor judges a clay model under one lamp.
>
> A raking light, one that comes from a low angle across the surface, makes this strongest. With light from the front, every normal on a face points roughly at the lamp and small slope differences barely change the brightness. With light from the side, a slope change of a degree or two becomes visible, and any hollow also casts a short shadow.

Clay here means one neutral colour and no texture. Colour and texture add variation of their own and hide small shape errors on skin, so a clay render isolates the geometry.

In the picture each row is a view at a fixed angle, 40 and 20 degrees, under a light on the camera's side and a side key light. The three left columns are the shape before the change, after the first try, and after the fix. The two right columns are a difference view. For each pixel it shows how much deeper that spot sits in a valley than before, amplified six times. A valley is a place darker than the brightest skin within 12 mm of it, which is how the eye picks a hollow out from its surroundings. The first try's hollow, with a lit ridge in front of it, shows plainly. What remains in the current shape is a soft spot about a quarter as deep.

## What the band was

The head already has a slight hollow in front of the tragus, the small flap of cartilage at the ear's opening. The first try pulled the cheek inward with its centre behind the peak of the cheek's bulge. That deepened the hollow, and the skin just in front of it moved less, so it was left standing as a ridge.

In numbers, there was a dip of 0.70 mm along the side of the face across the height of the cheekbone, and a valley in the shading 10 to 12 mm wide. The build's checks passed it. Its bump checks look at shapes 3 to 10 mm wide, and this fault was wider. Every measurement has a scale, and a fault outside that scale is invisible to it. I had met the same limit earlier with skin detail.

## How a sculpt region works

After the main mesh is built, the face is shaped by sculpt regions. A region is a set of vertices around a centre, each moved by an amount that falls off with its distance from that centre. Points near the centre move fully, points at the edge do not move, and the falloff blends the change into the skin around it.

The weakness is where the centre sits. A pull acts like a finger pressed into a soft surface, and the deepest point is under the finger. If the finger is beside the bulge and not on it, the surface rises on the far side of the dent. That is the ridge in front of the ear.

I made three changes:

- **One module for the regions.** The regions and their falloff live in a single module that uses only numpy. The Blender build and the preview run the same code, so the preview cannot drift away from the build.
- **A movable centre.** Each region has a setting for its centre, three numbers (out, forward and up in millimetres, each from -15 to 15), so a pull can sit on the shape it removes.
- **A record of the sculpt.** The build writes the applied sculpt into the head's data file, so a finished head can be taken back to its state before the sculpt.

## The sculpt preview

> **Background: why the loop matters more than the fix.** Shape work is a search. Each candidate is a guess that has to be judged, and the number of candidates I can look at in a day sets the quality of the result. At 40 minutes a try I can see about ten candidates and will stop at the first acceptable one. At 4 seconds a try a script can score forty candidates in under three minutes, and I look only at those that pass. Making the check cheap is worth more than making each check cleverer.

The preview takes a built head, removes the sculpt recorded in its data file, puts a candidate sculpt on, and reports, all in about 40 seconds without a build or the engine. Against a real build it is within 0.1 mm, with a mean of 0.01 mm over the points that moved. It reports the build's shape checks, troughs measured on exact cuts through the side of the face, clay valleys at six angles, the front outline at each height, and the head's outline over each reference photograph.

A search script scores one candidate in about 4 seconds, using two limits: a trough of 0.15 mm and a valley value of 0.02. The first try reads 0.70 mm and 0.066, so it fails both by a wide margin. The script tried forty-odd pulls before I built one.

## What the search found

- A pull centred behind the bulge always leaves the band, whatever its size.
- Pulling the cheekbone side and the cheek side as two regions leaves a trough between them.
- A larger pull alone does not help.
- What works is one pull placed on the bulge: the cheek-side region at 5 mm, size 1.4, with its centre 4 mm forward. Nothing else changes.

The table gives the half-width of the face, in millimetres, at six depths under the pupils.

| mm under the pupils | 5 | 15 | 25 | 35 | 45 | 55 |
|---|---|---|---|---|---|---|
| before | 64.7 | 65.8 | 65.9 | 64.6 | 62.1 | 58.2 |
| first try (the band) | 64.2 | 63.7 | 61.9 | 60.5 | 58.9 | 57.6 |
| now | 64.5 | 65.0 | 63.3 | 60.8 | 58.7 | 57.7 |

![Half-width of the face by depth, before, the first try and now](/images/2026-12-12-leaner-cheeks-and-a-sculpt-preview/face-half-width.svg "The first try takes 4 mm off at the height of the ear's hollow; the current shape keeps the upper cheek close to the original and takes the width off lower down.")

The first try removes 4 mm at 25 mm under the pupils, the height of the ear's hollow. The current shape removes 2.6 mm there and leaves the upper cheek nearly as it was, so the pull no longer leaves a step. Against the front photograph's skin outline, the face is now within about 1 mm a side from 35 to 60 mm under the pupils; before, it was 2 to 5 mm wider. A second front photograph, taken with the hair back, says the face is now 2 to 3 mm a side too lean. That disagreement between the photographs is still open.

## The build checks it too

A fix that depends on my remembering to run the preview is not enough. Every build now measures the grooves of its own sculpt against the same limits. On a copy of the first try's build, this check fails eight ways, so the mistake I made is now caught by the build.

The full build moved 512 points by up to 5.0 mm. Its grooves measure a trough of 0.019 mm and valleys of 0.004 to 0.018. Nothing else moved: the eyes by 0.03 mm, the nose, mouth and chin by 0.00 mm. The jaw is untouched, where the first try had pulled it by up to 1.3 mm.

## A side effect: hair inside the head

In the same stretch I scaled the head to the body. Her body is 1,840 mm tall, but the head was a median woman's, giving 8.5 heads to her height against the median of 7.6. The finished head is now scaled by 1.121 about the top of the neck, a factor taken from the ratio of stature to head circumference in the ANSUR II survey.

That exposed a fault I had not expected: the character tests found 2,856 hair segments running through her head. The hair check runs before assembly, and the scaling happens in assembly, so nothing had checked the hair against the scaled head. A nape strand that sweeps up into the ponytail kept the nape's share of the scale while the crown under it took all of it, so the strand ended up inside the crown.

It took several rounds, each measured before the next, because each fix cleared one group of segments and exposed another.

| How strands move with the scaled head | Segments in the body | Kinks (p99 turn) |
|---|---|---|
| each whole, with its root | 2,856 | 21.9° |
| each point with the skin nearest it | 27 | not measured |
| and a segment still crossing the scaled skin lifted off it | 0 | 37.5° |
| and hair away from the body carrying the move of the point before it | 0, but 2 through the hair tie | 21.9° |
| and hair near the ponytail's band moving as the band | 0, none through the tie | 22.0° |

The last row has no segment in the body, none through the tie, and the kink measure back at its original level.

## Results

The cheeks are leaner and the band in front of the ear is gone. The jaw, eyes, nose, mouth and chin are unchanged within 0.03 mm. The lasting result is the loop: a shape candidate is judged in 4 to 40 seconds, and every build checks the same grooves.

Three things remain open: the two front photographs disagree on the face's width, a soft wide darkening remains at 20 degrees (valleys of 0.018, under the 0.02 limit), and the build has one vertex fewer than before, which breaks any comparison between builds that matches vertices by index. The next problem was the skin: her colour varied by several shades where it should be one, as [the next post](/posts/2026-12-13-one-skin-tone/) describes.
