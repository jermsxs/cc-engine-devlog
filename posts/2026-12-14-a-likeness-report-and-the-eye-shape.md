---
title: Measuring a face against photographs to fix the eye shape
date: 2026-12-14
order: 5
summary: Matched test lights and a report with pass bands showed that Mara's eye problems were corners, lashes and lid tone, not the lid curves I suspected.
topics: faces
cover: /images/2026-12-14-a-likeness-report-and-the-eye-shape/eye-clay.jpg
---

The eyes were the part of Mara's face that still read wrong. In the reference photographs the eye opening is a clean almond. In my render it had small kinks and a step at the inner corner, and a black band ran along the upper lid. I wrote that the eye "staggers", and decided to stop judging it by looking.

My earlier way of working had a flaw. I looked at a render and a photograph, decided what was off, changed something and looked again. Two things hid the answers. A photograph is lit differently from my render, so some differences are light and not shape or paint. And my judgement of a small difference between two pictures is not repeatable. This post covers the measuring first, then what it found in the eye. The reference photographs stay on my PC and none appears here.

> **In short**
>
> - **Goal:** find out why the eye looked wrong and fix it with measurements, not by eye.
> - **Approach:** light the render as each photograph was lit, then compare both with a report that gives every gap a pass band. Lid shape is compared by true edges, not by face landmarks.
> - **What worked:** a green eyeball trick for the true opening, and a cut through the head that reports the lids in millimetres.
> - **What did not:** I had assumed the lid curves were wrong, and they were not.
> - **Result:** the report went from 13 of 27 rows inside their bands to 16 of 28, and the black band along the lid is much reduced.

![A close-up of the eye in clay: the lid rim, the mound at the inner corner and the lower lid's double line](/images/2026-12-14-a-likeness-report-and-the-eye-shape/eye-clay.jpg "Clay close-up of the left eye before the corner work: the lid rim, the mound at the inner corner and the lower lid's double line.")

## Lighting the render like the photograph

A photograph records the light that fell on the person as much as the person. To compare skin in a photograph with skin in a render, the render has to be lit as the photograph was. Otherwise I repaint skin to correct what is really a lighting difference.

> **Background: why lightness comparisons need the same light.** A pixel's value is the product of the surface's albedo (how much light it reflects, per colour channel) and the light that reaches it, plus specular reflection. If a patch is 10 units brighter in the photograph, either the skin is lighter or the light is stronger there. With a known light, the second explanation is removed and what is left is the paint. I compare in CIELAB, where L* is lightness and a* and b* are the red-green and yellow-blue axes. A difference of 1 in L* is small but visible.

I added two lights to my character views tool. One is the flash that lit one reference photograph. Under it, my skin median lightness was 62.5 and the photograph's 62.1. The other is the soft daylight of the other photographs. I did not know its direction, so I fitted it, searching over the key light's direction, the fill and the ambient level, and scoring each candidate on eleven skin patches.

The search showed that the soft light is broad and nearly frontal, and that the key's angle barely matters within 45 degrees of the front. Differences that remain between a photograph and a render in that light are shape and paint, not light. Under it my skin median was 66.0 against 64.4, and the cheek lightness 71.7 against 70.7, both inside their bands. The cheek's a* was 15.6 against 19.0, a gap in the paint: the skin is short of red.

## A report with pass bands

With the lights matched I wanted one report that lists every gap and says whether it passes. It takes a photograph and a render of the same view and reads 478 face landmarks, using a face-landmark model, on both. Each row is compared with a band, the largest difference I accept. For example the eye opening's height over width may differ by 0.02, lid lightness by 2.0 L*, and the cheek colour by 2.5. The rows cover each eye's opening, the colour of lids, under-eyes, brows, lips and nose tip relative to the same picture's cheek (so exposure drops out), and the amount of highlight on the skin.

### Landmarks cannot judge a lid's shape

The landmark model is the wrong instrument for the shape of an eye. Its points on the lids follow a template, so its upper-lid peak is always the same landmark and cannot tell two shapes apart. It also reads a render's opening 0.025 more open than the eyeball that actually shows, which I measured against the eye's own pixels. Most of an earlier reading of 0.37 for height over width was this bias.

For lid shape the report therefore uses true edges. On the photograph these are the lids traced along their visible edge. On the render I set the eyeball's albedo to pure green and render again. The showing part of the eyeball is then exactly the green pixels, and its outline is the true opening. The two outlines are laid corner to corner, and the report compares height over width, where the upper lid peaks, where the lower lid is lowest, and the distance between the two curves.

### The first result

For a frontal view under the flash the report has 27 rows, and my render passed 13. Inside the band were the lid curves (rms 0.011 and 0.012 eye widths), the skin median lightness, the cheek's lightness and b*, the lips and the nose tip. Outside were the opening's height over width (0.325 and 0.337 against 0.302 and 0.310), its width over the pupils' distance, lids too dark and grey (dL -11.7 against -4.7), the under-eye too light, the brows too light, and the highlight tail.

## Where the opening goes wrong

I had assumed the lid curves were the cause. Checking the geometry in layers showed otherwise.

- **The hole in the skin.** The opening the skin leaves for each eye has a height over width of 0.315 against the photograph's 0.310.
- **The lid curves.** The rim of the showing eyeball, in the green render, sits on the traced lids to within about 0.3 mm rms, with the peak and low point within 0.05 of the width.
- **The corners.** At the inner corner the caruncle (the pink mound) and the tear strip cut a step into the opening, with a separate sliver of eyeball beside it. The outer end is blunt where the photograph's ends in a point.

The corners cost width. The showing eye was 3 to 4 percent too narrow for her pupil distance, so its height over width came out at 0.33 where the photograph has 0.31: a rounder, more open eye. The "stagger" was three things at once: the step at the inner corner, the blunt outer corner and the black band along the upper lid. I had planned to rebuild the lid curves as splines. The measurement showed they were not the problem, so I skipped that step.

### Corners

The inner caruncle patch was 2.5 mm long, with a pinch where the eyeball ran past it. At 3.5 mm long its pink covers the inner 0.135 of the opening's width, where the photographs have 0.11 to 0.13, and the pinch is gone. At the outer corner, the lid fit now sends skin that shows inside the lids' lines to just behind the eyeball. That skin had been the lining of the lower lid, a pale wedge. The tip is a little longer and narrower, though still blunter than the photograph's: heights at 95 and 98 percent of the width went from 0.12 and 0.068 to 0.109 and 0.056, against 0.06 and 0.03.

While doing this I found a bug. The fit cleared the skin to 0.3 mm behind the eyeball, but the outline counted skin within 0.4 mm as hiding it, so the measured lid edge, and the lashes placed from it, sat inside the lines. Both now use one shared constant, and a test checks that the outline's edge lies on the lines.

### The black band

I rendered the lid in layers: albedo, lighting alone, no lashes, no lash-line map. The paint was not the main cause. Without the lashes the band was -24 L*, and without the lash-line map it did not change. The lashes were the cause: too many of them, with widened roots that shaded the lid margin.

> **Background: why the roots darken a lid.** A real lid margin looks dark where the hairs' roots cluster and where the skin is in the lashes' shade, but that shadow is about a millimetre wide. Each lash in a render is a thin strip of geometry. If its root is widened to stay visible, the strips overlap near the lid and form a band wider and darker than the real shadow.

I changed three numbers. The fill lashes added between the measured ones went from 60 and 26 per eye to 24 and 14, the root widening from 1.9 times to 1.3, and the painted line on the upper lid from 0.75 to 0.5. The band's darkest point went from -34 L* to -29 and its width from 0.9 mm to 0.7, against -26 L* and about 1 mm in the photograph. The report passed 14 of 27 rows.

## Measuring the lid in millimetres

The lids remained: the margin, the fold above the lashes and the double line under the eye. A new tool cuts the head mesh through each eye with a plane and reports the lids in millimetres.

![Section through the right eye's lids: skin in black, eyeball in blue, 2 mm grid](/images/2026-12-14-a-likeness-report-and-the-eye-shape/lid_cut.jpg "The lid cut through the right eye as a side view, viewer to the right: skin in black, the eyeball in blue, and a 2 mm grid.")

The upper margin is 1.57 mm thick, the fold is 1.4 to 1.5 mm deep and sits 3.75 to 4.25 mm above the lash tip, and the lower lid's waterline shelf slopes up and back at about 40 degrees as a band 0.67 mm wide. The margin and fold are inside a real lid's range, so the differences from the photograph were in tone, not shape, and I left the mesh alone. Without the cut I would probably have started to push vertices.

### Tone

Under the white of the eye the render had a dark grey line where the photograph has a light, wet one. It was not geometry. The eye shader darkens the sclera near the lids, and the tear strip, which shares the eye's material, was drawn under that band too. I made the strip skip it, and against the cheek it went from -15 to +6 L*. The caruncle needs some of the band: with none it turned pale, so it keeps 65 percent.

The skin between the lashes and the brow was 5 to 15 L* darker than in the photograph. The lighting there is 6 units brighter than on the cheek, so the colour map was 12 to 14 units too dark. A new step lightens the map by height above the measured lid margin, using a table of the photograph's L* per millimetre. The first try lit a pale streak over the inner corner, so the change is now bounded by the roots of the upper lashes and fades smoothly.

![Upper lid lightness by height above the lid edge: before, after and the reference photograph](/images/2026-12-14-a-likeness-report-and-the-eye-shape/lid-lightness.svg "Upper lid L* under flash at five heights above the lid edge. After the change every height is within 1.5 L* of the reference photograph.")

At 2.9, 3.9, 4.9, 6.4 and 7.4 mm above the edge, the values before were 40, 34, 36, 42 and 51. After, they are 49, 48, 41, 49 and 53, and the photograph's are 49, 48.5, 42, 51 and 54.

The report's lid region had also sat 12 to 13 mm up, under the brow, so it never saw the lid. It now sits a quarter of the way from the upper lid to the brow, and the old patch stays as a separate "under-brow" row. The lids' dL went from -25.1 to -18.98, the photograph's value.

## Results

The report went from 13 of 27 rows inside their bands to 14 after the corners and 16 of 28 after the lids. The black band is thinner and lighter, and the lids sit at the photograph's tone.

Open items:

- The waterline shelf still shows a cool, bluish band 0.6 to 1.1 mm under the strip.
- The skin under the brow, above 8 mm, is still 7 L* darker than the photograph's.
- The caruncle stands a little proud of the corner, the inner end is slightly too tall at 8 percent of the width, and the outer tip still ends in a short upright edge.
- The visible eye is about 7 percent narrow for the pupil distance.

I use the report for the rest of the face. The teeth followed a similar idea, with published measurements as the target: [teeth that follow the jaw](/posts/2026-12-14-teeth-and-the-open-mouth/).
