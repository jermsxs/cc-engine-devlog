---
title: A likeness report, and finding where the eye opening goes wrong
date: 2026-12-14
order: 5
summary: I fitted test lights to the reference photographs, wrote a report with pass bands for every gap, and used it to fix the eye's corners, the dark lash band and the lids.
tags: tools, materials, assets
cover: /images/2026-12-14-a-likeness-report-and-the-eye-shape/eye-clay.jpg
---

The eyes were the part of Mara's face that still read wrong. In the reference photographs the eye opening is a clean almond. In my render it had small kinks and a step at the inner corner, and a black band ran along the upper lid. I wrote that the eye "staggers", and I decided to put the eyes first in a finishing plan for the face, Track DZ, and to stop judging them by looking.

The previous way of working had a flaw. I looked at a render and a photograph, decided what was off, changed something, and looked again. Two things hid the answers. A photograph is lit differently from my render, so some differences are light and not shape or paint. And my judgement of a small difference between two pictures is not repeatable. So this post is about the measuring first, in two parts, and then about what the measuring found in the eye. The work is on the branch `characters/measured-human`, which was merged to master on 2026-12-16 and is not pushed. I describe the reference photographs only as that; they stay on my PC and none appears here.

## Fitting test lights to a photograph

A photograph records the light that fell on the person as much as the person. To compare skin in a photograph with skin in a render, the render has to be lit as the photograph was, or I will repaint skin to correct what is really a lighting difference.

> **Background: why lightness comparisons need the same light.** A surface's pixel value is the product of its albedo (how much light it reflects, per colour channel) and the light that reaches it, plus specular reflection. If a skin patch is 10 units brighter in the photograph, either the skin is lighter or the light is stronger there. With a known light the second explanation is removed, and what is left is the paint. I compare in CIELAB, where L* is lightness and a* and b* are the red-green and yellow-blue axes. A difference of 1 in L* is small but visible, and the colour numbers I report in this post are all in this space.

I added two lights to my character views tool, `character.check.views`:

- **`photoflash`** is the flash that lit one reference photograph, the same lamp as my existing `flash` light. Under it, my skin median lightness was 62.5 and the photograph's 62.1.
- **`photosoft`** is the soft daylight of the other photographs. I did not know its direction, so I fitted it. The fit searches over the key light's direction, the fill and the ambient level, and scores every candidate on eleven skin patches. The level is then matched to the photographs.

The search showed that the soft light is broad and nearly frontal, and that the key's angle barely matters within 45 degrees of the front. That is useful on its own. It says that the differences that remain between a photograph and a render in soft light are shape and paint, not light. Under `photosoft` my skin median was 66.0 against 64.4 and the cheek lightness 71.7 against 70.7, both inside their bands. The cheek's a* was 15.6 against 19.0. That gap is a difference in paint: the skin colour is short of red, and it belongs to a later step.

## A report with pass bands

With the lights matched I wanted one report that lists every gap and says whether it passes. The script is `python -m character.check.likeness`. It takes a photograph and a render of the same view and reads 478 face landmarks from MediaPipe, a face-landmark model, on both. Each row of my plan's gap table is measured and compared with a band, the largest difference I accept. The bands are in a table in the script. For example, the eye opening's height over width may differ by 0.02, the eye width over the pupils' distance by 0.01, lid lightness by 2.0 L*, the cheek colour by 2.5 and the tail of the highlights by 1.5.

The rows are:

- **Eyes.** Each eye's opening, measured in a frame that starts at the inner corner and runs along the line to the outer corner, so that a tilted or turned head compares fairly.
- **Regions.** The Lab colour of the lids, under-eyes, brows, lips and nose tip, each relative to the same picture's cheek, so that exposure drops out, plus the cheek's own colour.
- **Sheen.** The facial skin's median lightness, its 99th percentile minus the median, and the share of pixels more than 20 L* above the median. This measures how much highlight the skin has.

### Landmarks cannot judge a lid's shape

I found early that the landmark model is the wrong instrument for the shape of an eye. MediaPipe's points on the lids follow a template. Its upper-lid peak was always the same landmark, so it cannot tell two different shapes apart. It also reads a render's opening 0.025 more open than the eyeball that actually shows, which I measured against the eye's own pixels. Most of an earlier reading of "0.37" for the height over width was this bias.

So for lid shape the report uses only true edges. On the photograph these are the lids traced along their visible edge. On the render I set the eyeball's albedo to pure green and render the view again. The showing part of the eyeball is then exactly the pixels that are green, and its outline is the true opening. The two outlines are laid corner to corner, and the report compares height over width, where the upper lid peaks and where the lower lid is lowest, and the distance between the two curves.

### The first result

The report has 27 rows for a frontal view under the flash light. My render passed 13 of them.

- **Inside the band:** the lid curves (rms 0.011 and 0.012 eye widths), the skin median lightness (62.5 against 62.1), the cheek's lightness and b*, the lips and the nose tip.
- **Outside:** the opening's height over width (0.325 and 0.337 against 0.302 and 0.310), its width over the pupils' distance (0.419 and 0.433 against 0.438 and 0.448), lids too dark and grey (dL -11.7 against -4.7, a* -1.1 against -6.9), the under-eye too light (-4.6 against -10.4), the brows too light (-9.3 against -18.1), the cheek's a* (17.7 against 20.2) and the highlight tail (99th percentile 13.4 against 17.0).

I have not yet stated how much a row moves between two runs of the report on identical input. That noise is one of the things I still owe the report.

## Where the opening goes wrong

The report let me check the eye's geometry in layers, and the result was the opposite of what I expected. I had assumed the lid curves were the cause.

- **The hole in the skin.** The opening that the head's skin leaves for each eye has a height over width of 0.315 against the photograph's 0.310, and its width is the photograph's width times my head scale.
- **The lid curves.** The rim of the showing eyeball, in the green render, sits on the traced lids of the photograph to within about 0.3 mm rms, with the peak and the low point within 0.05 of the width.
- **The corners.** At the inner corner the caruncle (the pink mound) and the tear strip cut a step into the opening. The green close-up shows a separate sliver of eyeball there. The outer end is blunt where the photograph's ends in a point.

![A close-up of the eye in clay: the lid rim, the mound at the inner corner and the lower lid's double line](/images/2026-12-14-a-likeness-report-and-the-eye-shape/eye-clay.jpg "Clay close-up of the left eye before the corner work: the lid rim, the mound at the inner corner and the lower lid's double line.")

The corners cost width. The showing eye was 3 to 4 percent too narrow for her pupil distance, so its height over width came out at 0.33 where the photograph has 0.31. That is a rounder, more open eye, and the "stagger" was three things at once: the step at the inner corner, the blunt outer corner and the black band along the upper lid, which was darker and thicker toward the outer corner than the photograph's shadow at the lash roots. I had planned to rebuild the lid curves as splines. The measurement showed they were not the problem, so I skipped that step.

## The corners and the dark band

### Inner corner

The inner corner had a caruncle patch 2.5 mm long and a pinch where the eyeball ran past it. I made the patch 3.5 mm long. Its pink now covers the inner 0.135 of the opening's width, where the photographs have 0.11 to 0.13, and the pinch is gone.

### Outer corner

The lid fit now sends skin that shows inside the lids' lines, in front of the eyeball, to just behind it. At the outer corner this skin was the lining of the lower lid, a pale wedge. The tip is a little longer and narrower, but still blunter than in the photograph. Heights at 95 and 98 percent of the width went from 0.12 and 0.068 to 0.109 and 0.056, against 0.06 and 0.03 in the photograph.

A review of this change found a real bug before it shipped. The fit cleared the skin to 0.3 mm behind the eyeball, but the outline counted skin within 0.4 mm as hiding it. The measured lid edge, and the lashes placed from it, therefore sat inside the lines. I moved both to one shared constant, `COVERS`, and the test now checks that the outline's edge lies on the lines.

### The black band

The black band along the upper lid was the part I wanted most to understand before I changed anything. I rendered the lid in layers: the albedo, the lighting alone, no lashes and no lash-line map. The paint was not the main cause. Without the lashes the band was -24 L*, and without the lash-line map it did not change. The lashes were: there were too many of them, and their widened roots shaded the lid margin.

> **Background: why the roots darken a lid.** Real lashes are fine. A lid margin looks dark where the hairs' roots cluster and where the skin there is in the shade of the lashes, but that shadow is about a millimetre wide. Each lash in a render is a thin strip of geometry. If its root is widened to stay visible, the strips overlap near the lid and form a dark band that is wider and darker than the real shadow.

I changed three numbers. The fill lashes, which are added between the measured ones, went from 60 and 26 per eye to 24 and 14. The root widening went from 1.9 times to 1.3. The painted line on the upper lid went from 0.75 to 0.5. The darkest point of the band went from -34 L* to -29 and its width from 0.9 mm to 0.7, against -26 L* and about 1 mm in the photograph. The report passed 14 of 27 rows.

## Measuring the lid in millimetres

The corners were done and the lids remained: the margin, the fold above the lashes and the double line under the eye. I started with a new tool, `check.lid_profile`. It cuts the head mesh through each eye with a plane and reports the lids in millimetres.

![Section through the right eye's lids: skin in black, eyeball in blue, 2 mm grid](/images/2026-12-14-a-likeness-report-and-the-eye-shape/lid_cut.jpg "The lid cut through the right eye as a side view, viewer to the right: skin in black, the eyeball in blue, and a 2 mm grid.")

The cut gave these figures:

- The upper margin is 1.57 mm thick.
- The fold is 1.4 to 1.5 mm deep and sits 3.75 to 4.25 mm above the lash tip.
- The lower lid's waterline shelf slopes up and back at about 40 degrees and shows as a band 0.67 mm wide.

Both the margin and the fold are inside a real lid's range. So the differences from the photograph were differences in tone, not in shape, and I left the mesh alone. Without the cut I would probably have started to push vertices.

### The lower lid's dark line

Under the white of the eye, the render had a dark grey line where the photograph has a light, wet line. It was not geometry. The eye shader draws a lid shadow band on the eyeball, so that the sclera darkens as it nears the lids. The tear strip, which shares the eye's material, was drawn under that band too. I made the strip skip the band. Against the cheek it went from -15 to +6 L*. The caruncle needs some of the band. With no band at all it turned pale, so it keeps 65 percent of it, and its lightness went from 41 to 50 against the photographs' 45 to 52.

### The upper lid's tone

The skin between the lashes and the brow was 5 to 15 L* darker than in the photograph. I split that into light and paint: the lighting there is 6 units brighter than on the cheek, so the colour map was 12 to 14 units too dark.

The new post-processing step, `photo.lid_tone`, lightens the map by height above the measured lid margin, using a table of the photograph's L* per millimetre. It took two measured passes to put the crease at the photograph's height and depth. The first try lit a pale streak over the inner corner, so the change is now bounded by the roots of the upper lashes and fades smoothly. The chart shows the result under flash.

![Upper lid lightness by height above the lid edge: before, after and the reference photograph](/images/2026-12-14-a-likeness-report-and-the-eye-shape/lid-lightness.svg "Upper lid L* under flash at five heights above the lid edge. After the change every height is within 1.5 L* of the reference photograph, and the crease reads 41 at 4.9 mm where the photograph has 42.")

At 2.9, 3.9, 4.9, 6.4 and 7.4 mm above the edge, the values before the change were 40, 34, 36, 42 and 51. After it they are 49, 48, 41, 49 and 53, and the photograph's are 49, 48.5, 42, 51 and 54.

I also fixed the report. Its lid region sat 12 to 13 mm up, under the brow, so it never saw the lid. It now sits a quarter of the way from the upper lid to the brow, and the old patch stays as a separate row called "under-brow". The lids' dL went from -25.1 to -18.98, the photograph's value, and 16 of 28 rows passed. A review of the shader change, the profile tool and the tone step found nothing.

I applied the change by editing the head colour map in place, keeping the original, and synced the shader and the maps into the game's build folder. I did not rebuild the character.

## Results and open items

Over the day the report went from 13 of 27 rows inside their bands to 14 after the corners, and to 16 of 28 after the lids, with the new row. The tests for the likeness report's true-edge shapes, the eye opening, the lashline, the hue step and the lid tone pass, and so does the shader compile test.

These are still open:

- The waterline shelf still shows a cool, bluish band 0.6 to 1.1 mm under the strip.
- The skin under the brow, above 8 mm, is still 7 L* darker than the photograph's.
- The caruncle stands a little proud of the corner as a knob, and the inner end is now slightly too tall at 8 percent of the width. The outer tip still ends in a short upright edge.
- The visible eye is about 7 percent narrow for the pupil distance.

The report is what I use for the rest of the face. The teeth in the same period follow a similar idea, with published measurements as the target: [teeth that follow the jaw](/posts/2026-12-14-teeth-and-the-open-mouth/). The character tool itself is described in the [first post on Mara](/posts/2026-12-02-character-tool/).
