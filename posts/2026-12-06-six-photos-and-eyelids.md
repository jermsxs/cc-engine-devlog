---
title: Six photographs, stated priors and the cause of the cheek line
date: 2026-12-06
order: 2
summary: Two photographs with the hair tied back join the face solve, and I add stated priors for the brow and forehead, fit the eyelids to the eye opening, and find why the cheek had a step.
tags: tools, assets
cover: /images/2026-12-06-six-photos-and-eyelids/cheek-fill-engine-side.jpg
---

The face solve from the [previous post](/posts/2026-12-06-one-smooth-face-solve/) recovered a known face when every photograph's outline was exact, and it failed two of six synthetic seeds when the hair hid the outline in the real photographs. The missing information was at the hair: the top of the forehead, the temples and the jaw corner. I asked for photographs with the hair tied back, and I received two, a front view and a three-quarter view. This post covers what those photographs changed, three priors that I stated where no photograph measures the shape, a test of left-right differences, the eyelids, and the cause of a step on Mara's cheek that took four failed fixes to find. Mara is the character from the [character tool post](/posts/2026-12-02-character-tool/). The work is on the branch `characters/photoreal`, not merged and not pushed, and the reference photographs stay in `Saved/Reference`. Every image here is a render of my mesh.

![Mara from the side in the engine](/images/2026-12-06-six-photos-and-eyelids/cheek-fill-engine-side.jpg "Mara in the engine from the side, after the cheek strip was filled. The hair covers the strip, and nothing pokes through it.")

## Why more views constrain a solve

A camera sees a head as a flat picture. From one view, the depth of a surface point along the viewing direction is unknown, except where the surface turns edge-on and forms the outline. From the front, the outline fixes the width of the head. From the side, the outline fixes the depth profile of the nose, brow and chin. A three-quarter view sees a mix of both and fixes the cheek's front. Each region of the face is therefore pinned only by views in which it forms an outline or carries a recognizable landmark, and the other regions are decided by the prior.

> **Background: what a prior fills in.** In a regularized solve each unknown moves only as far as the data pushes it against the prior's resistance. For a region that no outline touches, the data do not push at all, and the result is the prior's preferred shape: smooth, and as close as possible to the starting head. That is acceptable when it is stated, and unsafe when the starting head carries leftovers that nobody measured. The solve reports per region how much the photographs decided, so I can see which parts of the face are measurement and which are assumption.

The first four photographs had the hair down, so the outlines of the forehead and jaw corner were one-sided bounds: the visible skin must lie inside the head, and the head's true edge is hidden. Two photographs with the hair tied back add exact outlines in those places.

## Six photographs

The new photographs are called `front_hb` (hair back, solved at 1 degree of yaw) and `tq_hb` (solved at 24 degrees). The three-quarter view gives the near cheek down to the chin as an exact outline with 81 rays. The front view shows the temples and the sides of the cheeks. The solve takes both for `hold` in the editor command `character_face_solve`.

What counts as an outline in these photographs was decided by leave-one-out. In `front_hb` the ears stand out past the face's outline, and in `tq_hb` the far eye's lashes show beyond the cheek. Both are excluded. The cheek edge in `front_hb` is ragged and on one side only. As an exact outline it made the held-out profile worse (1.04 to 1.21 mm) and drifted its camera by 3.4 degrees, so I use it only as a lower bound: the visible skin must lie inside the head.

Two traps appeared, and I found both by measuring:

- **The ears.** My first run matched the bounds against the head without its ears. The box I used to remove the ears also removed the side of the head beside the ear, which is the real outline at brow height. The solve pushed the temples out by 6.5 mm to meet the bounds. Matched against the whole head, the largest move is 1.9 mm. A lower bound compared with a wider outline can only become weaker and cannot be wrong.
- **The mouth.** These photographs come from another session, and the mouth is posed differently: 1.1 mm wider, the lower lip 1.3 mm fuller and the chin 1.0 mm lower. The landmark detector's frontal noise is about 0.5 mm. One rest face cannot fit both sessions. With the new photographs' lip landmarks counted, the held-out profile got worse at the lips (1.05 to 1.20 mm), and with them left out (`LANDMARKS_LEFT_OUT`) it was 1.09. I left them out.

I dissolved the layer's strokes into one and added the six-photograph solve as the second. The shape moved by 0.60 mm rms and 1.9 mm at most, with the temples fuller and the jaw border and lips slightly in.

![Clay renders through three photograph cameras, four photographs against six](/images/2026-12-06-six-photos-and-eyelids/six-photos-before-now.jpg "Clay through the hair-back front, hair-back three-quarter and profile cameras. Left column: solved from four photographs. Right column: solved from six.")

With four photographs every held-out photograph got worse. With six, only the profile outline does, by 0.04 mm. Each cell shows the error on the current shape and then on the shape solved from the other five photographs.

| Held out | Six photographs | Four photographs |
|---|---|---|
| Front landmarks | 1.17 to 1.17 | 1.35 |
| Front chin | 0.80 to 0.77 | 0.85 |
| 50 degree view | 0.79 to 0.78 | 0.84 |
| 33 degree view | 0.88 to 0.58 | 0.90 |
| Profile outline | 1.05 to 1.09 | 1.04 |
| Profile jaw | 0.79 to 0.80 | 0.85 |
| `front_hb` chin | 0.94 to 0.93 | none |
| `tq_hb` outline | 1.40 to 1.30 | none |

The synthetic gate, run with her hair as it is, now passes on every seed: 0.42, 0.45, 0.47, 0.45, 0.45 and 0.38 mm against 0.5. With four photographs the range was 0.42 to 0.57. The forehead is still the weakest region at 0.7 to 1.1 mm, since a front view and a 24 degree view cannot see its projection.

## The brow between the eyes: a stated prior

After the six-photograph solve I looked at the head again and described three problems. The first was a bump between the eyebrows instead of a smooth forehead. The second was that the cheeks looked too full for a thin face. The third was a jaw line with inconsistencies in place of one good line.

No photograph measures the brow. In the side photographs the hair makes the forehead a bound, and the front photographs see it face-on. Its shape was what the old strokes had left. I measured it on the applied shape. The glabella stood 13.6 mm proud of the nasion, and the midline stood 1.6 to 4.8 mm ahead of the brow 10 mm to each side. A forehead of about 90 mm radius has about 0.5 mm.

The sound way to handle a region that nothing measures is to state the assumption as an explicit prior. I added `solve --midline-keel` (`midline_keel`). Between the eyes, whatever the midline stands proud of the brow 12 mm to each side, beyond a natural 0.8 mm, is taken back. A Gaussian with σ of 8 mm spreads the change across. Near the nose, the brow is never taken back behind the nasion, and the target profile is smoothed along the height with σ of 2.5 mm. The solve that follows is the usual one, with the cameras held near their fit by `--camera-sigma 0.25,0.003`. The leave-one-out chose that by a small margin.

Getting the prior right took four attempts, and a measure caught each:

1. The Gaussian also moves the points it compares against, so a third of the ridge stayed. A unit test showed it. The move is now divided by (1 - g), where g is the Gaussian's weight.
2. Carried down to the nose, the prior mistook the nose's root for a ridge and cut a 2.7 mm notch below the nasion. Hence the cap at the nasion.
3. A bare cap creased the nasion's top: a 1.06 mm pit, and the built head measured 0.104 mm rms, over the 0.1 gate.
4. Smoothing the move after the cap spilled 1.3 mm past it. Smoothing the capped target cannot spill, since an average of depths no deeper than the nasion is no deeper.

![Brow before and after the keel prior](/images/2026-12-06-six-photos-and-eyelids/brow-keel-before-now.jpg "Clay, profile and front under raking light. Left pair: before, the six-photograph solve. Right pair: with the brow prior.")

The glabella now stands 8.2 mm proud of the nasion (it was 13.6), and the midline is 0.06 to 0.42 mm ahead of the brow 10 mm to each side. In the leave-one-out the prior costs no held-out photograph more than 0.04 mm (the largest change was side 50 degrees, 0.73 to 0.77 mm), and the synthetic gate still passes on all six seeds at 0.38 to 0.47 mm. The photographs neither support nor contradict it, which is what a stated prior should look like.

The forehead's middle then needed the same treatment. After the keel it was a flat strip about 12 mm wide with the old ridge's flanks 12 to 16 mm out, as two soft creases. A second prior, `--forehead-smooth 8,4,44,-62,-16`, keeps the forehead's depth offset from the base head at low frequency: sampled on a 2 mm grid, blurred 8 mm across and 4 mm down, and applied inside 44 mm of the midline between 62 and 16 mm above the pupils, with fades at the edges. The old ridges become the base head's own arc, about a 45 mm radius, plus a smooth offset. The solve that follows fits the measured edges again.

I tried an alternative first, an arc joined to the sculpt at 24 mm from the midline with matching depth and slope. It made the middle one curve and left a crease at the join, with a cross-section curvature of 0.08 to 0.10 per mm² at 21 mm out against 0.02 to 0.03 inside. Every variant, a longer fade, joins at 28 to 38 mm, and a sextic that matched curvature too, moved the crease without removing it, and the built head's forehead got worse (0.147 to 0.156 mm rms). I removed it. With the smoothing prior the largest cross-section curvature across the forehead falls from 0.066 to 0.052 per mm² per row on average.

![Forehead before and after the smoothing prior](/images/2026-12-06-six-photos-and-eyelids/forehead-smooth-before-now.jpg "Clay under raking light. Top row: keel prior only. Bottom row: keel and smoothed forehead, in front, three-quarter and side views.")

I also measured the cheeks and the jaw without changing them. The only photograph that measures the face's side width is the hair-back front, on her right cheek against the wall's shadow, with 18 clean rays at 40 to 80 mm down. There the head is 2 to 5 mm wider than her cheek. As an exact edge it made the held-out photographs worse (front chin 0.75 to 0.84, 33 degree 0.53 to 0.56, profile 1.07 to 1.09 mm), and the other five photographs do not predict it at all (3.13 to 3.14). A symmetric face cannot narrow one side, so either her face is asymmetric there or that session differs. I did not apply it. A new jaw contour, the border over the neck in the hair-back three-quarter, failed the leave-one-out in the same way (held-out profile jaw 0.72 to 0.95 mm), and I removed it.

## Testing left-right differences

The held-out front chin got worse on every solve, and the solve's basis is left-right symmetric. I tested whether that symmetry was the reason. `solve --asymmetry K,FACTOR` adds K antisymmetric displacement fields next to the symmetric basis. They are fields weighted by x, made odd by the mirror map, and then refined by Rayleigh-Ritz like the others. Their prior amplitude is FACTOR times the symmetric one's, so they are expensive to use.

In the leave-one-out the result was split:

- Better: the held-out front chin went from 0.74 to 0.47-0.63 mm, the `front_hb` chin from 0.91 to 0.68-0.80, and both fronts' landmarks improved.
- Worse: the held-out profile outline went from 1.06 to 1.22-1.24 mm. That one is real, since the chin moves 0.5 mm at 80 to 110 mm down.

The hair-back front's narrow right cheek was still not predicted (3.25 to 3.24 mm). The photographs disagree about the sides of the chin, so the test did not support using asymmetry. It stays as a tested option, off by default. The cheek needs a different photograph, not a different basis.

## The eyelids

The next problem I could see was the eyes. I described the eyelids as not matching a symmetric eye shape and as looking chopped. The solve's 600 modes are smooth to 8 mm, so they cannot shape a lid's edge, and the lids kept the old strokes' shape: a peaked upper lid and a lower lid up to 3 mm off.

I fitted them in a separate step before the solve (`solve --lid-fit`):

- **The target.** The two front photographs give three eye openings in all, measured by `eye_fit.measure_eyes`. I mirror them onto one side and average. One smooth curve per lid, a degree-6 Chebyshev fit through the corners, is the target. The upper lid is raised by the lash band, 0.34 mm, measured from the landmarks' upper eye contour. The outer corner is 12.7 mm from the pupil and 0.8 mm above it, the inner corner 10.2 mm and 2.2 mm above, and the opening at the pupil is 9.0 mm.
- **The head's own opening.** `eye_rims` reads it the same way on both eyes, with rays from the front where the skin lies behind the front of the eyeball.
- **The move.** Each lid's edge goes to the target column by column, along the face's height only, smoothed over 1 mm, falling off above and below the edge, and fading toward the inner corner (where the caruncle sits) and into the socket.

One target for both eyes means the two openings are the same shape. Against the photographs' opening, the upper lid went from 1.48 to 0.17 mm rms (largest 2.32 to 0.69) and the lower from 1.74 to 0.39-0.42 mm. The left eye against the right went from 0.13 to 0.05 mm for the upper lid. The opening at the pupil went from 9.6 to 9.2 mm against the photographs' 9.0.

![Eyelids in clay, before and after](/images/2026-12-06-six-photos-and-eyelids/lids-clay-before-now.jpg "Clay, straight on. Top: before, with a peaked upper lid. Bottom: after the lid fit.")

![Eyelids in the engine, before and after](/images/2026-12-06-six-photos-and-eyelids/lids-engine-before-now.jpg "Engine render at 200 mm, straight on. Top: before. Bottom: after. The two crops are framed slightly differently.")

In the engine both openings are now even almonds. One small fold remains at her left eye's outer corner, visible in clay and faint in the engine, and I have not explained it.

## The cheek line: four fixes that could not work

After the lid fit I looked at the sheet again and pointed to a line on the cheek that comes up from the jaw, saying that the jaw should connect cleanly to the base of the ear. I read the head as a radius about a vertical axis through it. The cheek's front, 37 to 56 degrees round from the nose, stands 8 to 9.6 mm outside the CC0 base head, and the three-quarter photographs' outlines pin it there. The strip in front of the ear, 69 to 89 degrees round, lies 0 to 1.5 mm inside the base head, and no outline measures it. The step between them is about 16 mm wide.

It was not a shadow read from a photograph, because the solve uses outlines, landmarks and the chin edge only. The hollow was in the starting sculpt, left by the old strokes, and the base head has none. I tried four fixes and none helped:

- a prior that pushed the jaw's back edge out, which made a ridge along the jaw and a groove above it;
- the strip's offset from the base head, blurred on a grid, which made artifacts by the ear and mostly pulled the measured cheek inwards;
- fairing the strip, which softened it under raking light but only moved the hollow back;
- filling horizontal sections to their convex hull, which moved things by 1.7 mm at most.

After I confirmed that the step in front of the ear was the line I meant, I asked what each fix could move. All four were weighted by the same fade, and the fade was the cause. The solve moves the head only as far back as a fade that runs 40 to 75 mm behind the pupils (`BACK_FADE`). The cheek's front, ahead of the fade, was free to move out to the photographs' outlines. The strip behind it was held still, more strongly the further back it lay, so the surface stepped down inside the fade. Through the side photographs' cameras it reads as the cheek ending early at a soft line from the chin up to the ear, with a dark band between that line and the real jaw. Any fix that used the same fade as a weight could not move the strip.

## Filling the strip with a stated prior

The strip is a region no photograph measures, so I treated it like the brow: a stated prior, `solve --side-fill 90,10,86,10,0.3`. Read as a radius about the vertical axis, the offset from the base head falls off smoothly in each height row:

- it starts at the row's crest, the cheek's largest offset, which the photographs pin;
- it holds for the first 30 percent of the way and then follows a smoothstep to the strip's own offset at 90 degrees, in front of the ear;
- the skin is filled out to that curve and never taken in;
- it never passes the head's widest point as the front photographs see it, so the front outline does not move.

It applies to rows from 10 to 86 mm under the pupils, faded over 10 mm at each end, and it stops above the jaw's border, which the profile photograph measures. It moves every skin vertex in the strip, including those the solve's fade holds still. The largest move is 4.9 mm, and 402 vertices move more than 0.1 mm. I compared three hold strengths in clay through the photographs' cameras before choosing: 0, 0.15 and 0.3. The strength of 0.3 is the one whose hollow matches the base head's.

![Cheek and jaw in clay through the side cameras, before and now](/images/2026-12-06-six-photos-and-eyelids/cheek-fill-clay-before-now.jpg "Clay through the side photographs' cameras. Top row: before. Bottom row: with the strip filled. Left column is the 50 degree camera, right column the profile camera.")

![Strip offset against angle](/images/2026-12-06-six-photos-and-eyelids/cheek-strip-offset.svg "The strip's offset from the base head at 46 mm under the pupils, before and with the fill.")

The offsets at 46 mm under the pupils, by angle round from the nose:

| Angle | 58 | 62 | 66 | 70 | 74 | 78 | 82 |
|---|---|---|---|---|---|---|---|
| Before (mm) | +7.8 | +5.7 | +3.3 | +1.3 | +0.1 | -0.6 | -0.8 |
| With the fill (mm) | +8.1 | +6.9 | +5.7 | +4.7 | +4.1 | +3.0 | +1.5 |

In horizontal sections the most concave curvature across the strip went from -0.035 to -0.016 per mm (the base head reads -0.014), and the concave area from 34 to 6 percent (base head 19). The front outline did not change in any way that matters: 156 of 363,829 silhouette pixels differ in the front lineup render, 0.04 percent. The fits equal the previous solve's within 0.02 mm, and so does the leave-one-out on every held-out outline. The synthetic gate passes on all six seeds at 0.40 to 0.47 mm, and the built head's bump measure is 0.095 mm rms against the gate of 0.1.

## Smaller changes and results

- The midline is unchanged below the brow, and the largest bend is the lower lip's 0.368 per mm.
- Every change goes through a full `character_build` of about 300 s, followed by a rebake of the hallway and the lookdev window, which showed a 0 percent light change each time.
- The lineup cameras check against the solve to 0.03 px or better.
- The unit tests for the solver grew from 25 to 38 over the day. New ones cover lower-only bounds, the keel prior on a sheet, the smoothed forehead, the antisymmetric basis, the eye rims on a plate with two openings, and the strip fill on a tube with a stepped cheek.

Two lessons came from the lids and the cheek. First, I labelled every panel of a comparison image after I misread an unlabelled "before" row as the new jaw and judged a rejected jaw prior clean until the profile lineup showed it worse. Second, I wrote comparison images to new file names, because a file overwritten and read in the same step showed me the old picture. For the cheek, the useful habit was to check which vertices a fix can move before asking why it did nothing.

## Open issues

- The strip fill is a stated assumption and not a measurement. A hair-back photograph from 60 to 70 degrees round, with the ear and jaw corner clear, would measure it.
- The cheeks' width needs a second hair-back front photograph with a relaxed mouth and both cheeks against a plain background.
- The top of the forehead needs a hair-back side view.
- The small fold at the left eye's outer corner is unexplained.

