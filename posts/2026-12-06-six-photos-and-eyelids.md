---
title: Where no photograph measures the face, state the prior
date: 2026-12-06
order: 2
summary: Hair-back photographs join the face solve, and where nothing is measured, in the brow, forehead and cheek, the assumption becomes an explicit prior.
topics: faces
cover: /images/2026-12-06-six-photos-and-eyelids/cheek-fill-engine-side.jpg
---

The face solve in [the previous post](/posts/2026-12-06-one-smooth-face-solve/) recovered a known face when every photograph's outline was exact, and it failed two of six synthetic tests when hair hid the outline in the real photographs. The missing information was at the hair: the top of the forehead, the temples and the jaw corner. Two new photographs, a front view and a three-quarter view, show her with the hair tied back.

They added measurements, but some regions of a face are measured by no photograph at all. This post is about what to do there. The answer I settled on is to write the assumption down as an explicit prior, check that it costs the measured photographs nothing, and keep it separate from the data. It was tested on a bump between the eyebrows, a creased forehead and a step on the cheek whose cause took four failed fixes to find. The reference photographs stay outside the repository; every picture here is my render.

> **In short**
>
> - **Goal:** remove a brow bump, a forehead crease and a cheek step that no photograph measures.
> - **Approach:** add two hair-back photographs, then state a separate, tested prior for each region the photographs do not decide.
> - **What worked:** a brow prior, a forehead-smoothing prior and a cheek fill, each shown to cost no held-out photograph more than a few hundredths of a millimetre.
> - **What did not:** four cheek fixes that all used the solve's own fade as a weight, a forehead arc that left a crease at its join, and a symmetry-breaking basis.
> - **Result:** the glabella stands 8.2 mm proud of the nasion instead of 13.6, and the cheek's concave area fell from 34 to 6 percent against 19 for the base head.

![Mara from the side in the engine](/images/2026-12-06-six-photos-and-eyelids/cheek-fill-engine-side.jpg "Mara in the engine from the side, after the cheek strip was filled. The hair covers the strip.")

## What more views decide, and what a prior fills in

A camera sees a head as a flat picture. From one view, a surface point's depth is unknown except where the surface turns edge-on and forms the outline. The front outline fixes the head's width, the side outline fixes the depth profile of nose, brow and chin, and a three-quarter view fixes the front of the cheek. Each region is pinned only by views in which it forms an outline or carries a landmark, and the prior decides the rest.

> **Background: what a prior fills in.** In a regularised solve each unknown moves only as far as the data push it against the prior's resistance. For a region that no outline touches, the data do not push at all, and the result is the prior's preferred shape: smooth, and as close as possible to the starting head. That is acceptable when it is stated, and unsafe when the starting head carries leftovers that nobody measured.

The new photographs give exact outlines at the forehead and jaw corner where the hair had hidden them. Two traps appeared, and I found both by measuring.

- **The ears.** My first run compared the bounds with the head without its ears. The box that removed the ears also removed the side of the head beside the ear, which is the real outline at brow height, and the solve pushed the temples out by 6.5 mm to meet the bounds. Compared with the whole head, the largest move is 1.9 mm.
- **The mouth.** These photographs come from another session, and the mouth is posed differently: 1.1 mm wider, the lower lip 1.3 mm fuller and the chin 1.0 mm lower. One rest face cannot fit both. With the new lip landmarks counted, the held-out profile got worse at the lips, from 1.05 to 1.20 mm, so I left them out.

With four photographs every held-out photograph got worse. With six, only the profile outline does, by 0.04 mm. The synthetic gate, run with her hair as it is, now passes on every seed, at 0.38 to 0.47 mm against 0.5. The forehead is still the weakest region at 0.7 to 1.1 mm, since a front view and a 24° view cannot see its projection.

![Clay renders through three photograph cameras, four photographs against six](/images/2026-12-06-six-photos-and-eyelids/six-photos-before-now.jpg "Clay through the hair-back front, hair-back three-quarter and profile cameras. Left column: solved from four photographs. Right column: solved from six.")

## The brow: a stated prior

Looking at the head again I saw a bump between the eyebrows where a smooth forehead belongs. No photograph measures the brow. In the side photographs hair turns the forehead into a bound, and the front photographs see it face-on, so its shape was whatever the old strokes had left. On the applied shape the glabella stood 13.6 mm proud of the nasion, and the midline stood 1.6 to 4.8 mm ahead of the brow 10 mm to each side. A forehead of about 90 mm radius has about 0.5 mm.

I added a prior I call the keel. Between the eyes, whatever the midline stands proud of the brow 12 mm to each side, beyond a natural 0.8 mm, is taken back, spread by a Gaussian of 8 mm. Near the nose the brow is never taken back behind the nasion, and the target is smoothed along the height. Getting it right took four attempts, and a measurement caught each failure:

1. The Gaussian also moves the points it compares against, so a third of the ridge stayed. A unit test showed it, and the move is now divided by one minus the Gaussian's weight.
2. Carried down to the nose, the prior mistook the nose's root for a ridge and cut a 2.7 mm notch below the nasion, so the nasion became a cap.
3. A bare cap creased the nasion's top, a 1.06 mm pit, and the built head measured 0.104 mm rms, over my 0.1 gate.
4. Smoothing the move after the cap spilled 1.3 mm past it. Smoothing the capped target cannot spill.

The glabella now stands 8.2 mm proud of the nasion, and the midline is 0.06 to 0.42 mm ahead of the brow 10 mm to each side. In leave-one-out the prior costs no held-out photograph more than 0.04 mm, and the synthetic gate still passes on all six seeds. The photographs neither support nor contradict it, which is how a stated prior should look.

![Brow before and after the keel prior](/images/2026-12-06-six-photos-and-eyelids/brow-keel-before-now.jpg "Clay, profile and front under raking light. Left pair: before. Right pair: with the brow prior.")

## The forehead: a smoothing prior

After the keel the forehead's middle was a flat strip about 12 mm wide with the old ridge's flanks 12 to 16 mm out as two soft creases. A second prior keeps the forehead's depth offset from the base head at low frequency: it samples the offset on a 2 mm grid, blurs it 8 mm across and 4 mm down, and applies it within 44 mm of the midline, 62 to 16 mm above the pupils, with faded edges. The old ridges become the base head's own arc plus a smooth offset, and the solve that follows fits the measured edges again.

I tried an arc first, joined to the sculpt 24 mm from the midline with matching depth and slope. It made the middle one curve and left a crease at the join. Every variant, a longer fade, joins at 28 to 38 mm and a higher-order arc, moved the crease without removing it, and the built forehead got worse, from 0.147 to 0.156 mm rms. I removed it. With the smoothing prior the largest cross-section curvature across the forehead falls from 0.066 to 0.052 per mm² on average.

![Forehead before and after the smoothing prior](/images/2026-12-06-six-photos-and-eyelids/forehead-smooth-before-now.jpg "Clay under raking light. Top row: brow prior only. Bottom row: brow prior and smoothed forehead, in front, three-quarter and side views.")

## The cheek line: four fixes that could not work

I then pointed to a line on the cheek that rises from the jaw and said the jaw should connect cleanly to the base of the ear. I read the head as a radius about a vertical axis. The cheek's front, 37 to 56° round from the nose, stands 8 to 9.6 mm outside the base head, and the three-quarter outlines pin it there. The strip in front of the ear, 69 to 89° round, lies 0 to 1.5 mm inside the base head, and no outline measures it. The step between them is about 16 mm wide. It was not a shadow read from a photograph, since the solve uses outlines, landmarks and the chin edge only. The hollow was in the starting sculpt, left by the old strokes.

I tried four fixes and none helped: a prior that pushed the jaw's back edge out, which made a ridge along the jaw and a groove above it; the strip's offset from the base head blurred on a grid, which made artifacts by the ear; fairing the strip, which softened it under raking light but only moved the hollow back; and filling horizontal sections to their convex hull, which moved things by 1.7 mm at most.

What found the cause was checking what each fix could actually move. All four were weighted by the same fade, and the fade was the cause. The solve moves the head only as far back as a fade that runs 40 to 75 mm behind the pupils. The cheek's front, ahead of the fade, was free to follow the photographs' outlines, while the strip behind it was held still, more strongly the further back it lay. The surface stepped down inside the fade. Through the side cameras it reads as the cheek ending early at a soft line from the chin to the ear. A fix that uses the same fade as its weight cannot move the strip.

## Filling the strip with a stated prior

The strip is a region no photograph measures, so I treated it like the brow. Read as a radius about the vertical axis, the offset from the base head falls off smoothly in each height row. It starts at the row's crest, the cheek's largest offset, which the photographs pin. It holds for the first 30 percent of the way, then follows a smoothstep to the strip's own offset at 90°, in front of the ear. The skin is filled out to that curve and never taken in, and the fill never passes the head's widest point as the front photographs see it, so the front outline does not move. It acts on rows 10 to 86 mm under the pupils, stops above the jaw's border, which the profile measures, and moves every skin vertex in the strip, including those the fade holds still. The largest move is 4.9 mm.

![Cheek and jaw in clay through the side cameras, before and now](/images/2026-12-06-six-photos-and-eyelids/cheek-fill-clay-before-now.jpg "Clay through the side photographs' cameras. Top row: before. Bottom row: with the strip filled. Left column is the 50 degree camera, right column the profile camera.")

![The strip's offset from the base head against angle round from the nose, before and with the fill](/images/2026-12-06-six-photos-and-eyelids/cheek-strip-offset.svg "The strip's offset from the base head at 46 mm under the pupils, before and with the fill.")

Offsets at 46 mm under the pupils, by angle round from the nose:

| Angle (degrees) | 58 | 66 | 74 | 82 |
|---|---|---|---|---|
| Before (mm) | +7.8 | +3.3 | +0.1 | −0.8 |
| With the fill (mm) | +8.1 | +5.7 | +4.1 | +1.5 |

The most concave curvature across the strip went from −0.035 to −0.016 per mm, against −0.014 for the base head, and the concave area from 34 to 6 percent, against 19. The front outline did not change in any way that matters: 156 of 363,829 silhouette pixels differ, 0.04 percent. The fits equal the previous solve's within 0.02 mm, so the fill costs the measured photographs nothing.

## Symmetry, tested and left off

The held-out front chin got worse on every solve, and the solve's basis is left-right symmetric, so I tested whether that was the reason by adding antisymmetric fields at an expensive prior. The result was split. The held-out front chin improved from 0.74 to 0.47–0.63 mm, but the held-out profile outline worsened from 1.06 to 1.22–1.24 mm, because the chin moves 0.5 mm at 80 to 110 mm down. The photographs disagree about the sides of the chin, so the test did not support asymmetry. It stays as an option, off. The cheek's width needs a different photograph, not a different basis. The one photograph that measures it, the hair-back front against the wall's shadow, shows her head 2 to 5 mm wider than her cheek on one side, and as an exact edge it made the held-out photographs worse.

## Results and limits

I also fitted the eyelids to the eye opening measured in the two front photographs, which brought the upper lid from 1.48 to 0.17 mm rms against that measurement. The three priors above are each stated and each tested, and the cheek step's cause is known. The strip fill is an assumption and not a measurement. A hair-back photograph from 60 to 70° round, with the ear and jaw corner clear, would measure it. The top of the forehead needs a hair-back side view, and the cheeks' width needs a front photograph with a relaxed mouth and a plain background.
