---
title: Drawing hair strands as curves, one lone strand as one hair, and hair from the spec alone
date: 2026-12-08
order: 6
summary: I changed how Mara's strands choose their drawn points, so the line stays within a distance of a smooth curve, narrowed lone strands to one hair, and grew hair with no photograph behind it.
tags: assets, animation, tools
cover: /images/2026-12-08-strands-as-curves/front-now.jpg
---

By the late evening of 2026-12-08 the hair on Mara had a settle solver, a body distance field and a runtime solver that no longer held a pose (see [the post on letting hair fall](/posts/2026-12-08-hair-that-falls/)). A review of the render pictures was still finding the same fault first: corners along the strands where they run over the shoulders. I also wanted to be able to pick out single hairs, to have no hair in the body from any side, and to be able to ask for other volumes and styles. The plan's step G2, hair grown from a scalp description with no photograph behind it, was still open.

Earlier posts on this character are the [character tool post](/posts/2026-12-02-character-tool/) and the [hair engine post](/posts/2026-12-07-hair-engine/). All of the work here is on the branch `characters/photoreal`, which is not merged and not pushed.

I measured before I changed anything, and three of my own guesses were dropped because the numbers did not support them. That is why this post starts with what the measurements showed.

![The front view of Mara after the day's changes](/images/2026-12-08-strands-as-curves/front-now.jpg "The front view at the end of the work (one panel of the before and after pair, cropped). The hair is drawn as curves, with single hairs at the outline.")

## What the measurements showed

Mara's hair is about 29,000 strands, each a list of points that the engine draws as a thin ribbon facing the camera. The number of points a strand keeps decides two things: how many triangles it costs, and how well the drawn line follows the shape the strand has. The budget is one million strand triangles for the head.

The builder had been choosing which points to keep by the angle at each point. A point stayed wherever the strand turned 10 to 14 degrees. Three problems followed from that.

1. **Every kept point was a corner.** A strand kept points about 17 mm apart, each with a turn of about 10 degrees. The drawn line was up to 1.09 mm off the strand's real curve, measured as the worst 1 percent of points. In a portrait close-up that is three pixels.
2. **The corners lined up.** All the strands of a tress are made from one path, so all of them turned at the same heights. In a close-up the tress showed a crease across it, and the stray hairs showed bars.
3. **The check moved with the drawing.** `hair_check` counted a strand only in the cells where its drawn points fell. The same hair drawn with fewer points read as lonelier and less crossed than it was.

Bounding the angle at a point does not bound the error. Ten degrees between two 4 cm segments leaves the polyline about 0.9 mm from a smooth curve. The error depends on the segment length as well as on the angle, so an angle limit is the wrong quantity to hold.

### The guesses that were wrong

I had three ideas for saving points, and I measured each one before building it.

- Longer swings of a strand about its lock saved no points.
- Smoothing the fallen locks saved 5 percent.
- Leaving out strands that other strands hide would save 5 to 10 percent. Only that much of the hair's length is covered from every side.

What the points go on is Mara's own wave, `hair.wave`, which the spec asks for. A point is spent where the hair bends, so the way to save points is to put them only where the curve needs them.

## How a curve is drawn with straight segments

> **Background: how many points a bend needs.** A renderer draws a smooth curve as a chain of straight segments. Each segment is a chord of the curve, and a chord lies inside the curve's bend. The largest gap between a chord and the curve is called the sagitta. For a circular bend of radius R, a chord of length c has a sagitta of about c^2 / (8 R). Turning that around, a chord that may be at most e away from the curve can be sqrt(8 R e) long.
>
> A tight bend (small R) takes short chords and a gentle bend takes long ones. A straight run takes none: the chord and the curve are the same line. A drawing with a fixed spacing wastes points on straight runs and starves the bends. A drawing held to a distance e puts the points where the curve bends, and the same number of points draws a line that is much closer to the curve.
>
> Two standard tools are relevant. Ramer, Douglas and Peucker's algorithm keeps the point furthest from the chord between a stretch's ends, splits there, and repeats. It leaves out every point whose removal keeps the line within a tolerance. The second tool is subdivision. Lane and Riesenfeld's scheme rounds corners by repeatedly inserting the midpoint of each segment and moving each old point towards the average of its neighbours. A few rounds of it approach a cubic B-spline.

![A smooth curve with five drawn points joined by dashed chords](/images/2026-12-08-strands-as-curves/drawn-points.svg "Chords of a curve. The gap e is largest at the middle of each chord. A bend of radius R takes one point every sqrt(8 R e).")

## How I implemented it

The new module is `strand_curve.py`, plain numpy with no Blender and 22 tests. Strands are passed in flat arrays, the way the strand file stores them, so every operation works on all 29,000 strands at once.

### Keeping the strand as a dense curve

The builder now keeps each fallen strand as a dense, smooth curve, rounded with `smooth` (Lane–Riesenfeld subdivision, the ends fixed). What is written to the file is a selection of points from that curve, chosen so that the drawn line stays within a distance of it.

### Two ways to choose the points

`importance` runs the Ramer–Douglas–Peucker splits for every strand in one vectorized pass and records, for each point, how far the line would be off without it. A point's importance is that distance, capped by the importance of the point whose split opened its stretch. One pass then serves every tolerance, because the points kept at tolerance t are the ones whose importance is above t. `fit` bisects over t to find the smallest tolerance, between 0.05 and 0.6 mm, whose ribbons fit the triangle budget.

Held to a tolerance alone, the points still land on the crests of a wave, because the crests are the points furthest from their chords. Every strand in a tress turns at the same height, which is the crease from the measurements. `spread` avoids that. It uses the formula from the background box:

```
need(point) = sqrt( turn * reach / 8 )          # metres^0.5
points drawn along a strand = sum(need) / sqrt(e)
```

`turn` is the angle between the two segments at the point and `reach` is the mean length of the two segments. A running total of `need / sqrt(e)` goes along the strand, and a point is drawn each time the total passes a whole number. The total starts from a phase of its own for each strand, between 0 and 1. A strand then draws its points at the same density as its neighbours, but at different places, and together the strands read as the curve instead of as one repeated polyline. `within` then adds points until no point that was left out is further than the tolerance from the drawn line. What `spread` leaves to chance, such as a bend that was counted late, is closed by it.

Short hairs are drawn nearer their curve than long ones.

### Clearing the body before choosing the points

Hair that passes through the body has to be moved out of it. If this is done on the sparse drawn points, a point that is lifted out of the skin stands out as a spike, because its neighbours are far away. I changed the order. The body is cleared on the dense curves first, on lines with a point every 1.2 cm, and the drawn points are chosen afterwards. Where a drawn chord then crosses something the dense line went around, the dense line's points come back. On the body below the chin a point stays every 2 cm regardless.

The effect on posed hair is that the counts of segments in the body fell for a reason other than the drawing itself. With points on evenly spaced lines and one every 2 cm on the body, no long chord is left for a moving shoulder to rise through.

## One strand standing for several hairs

A strand in my engine stands for about five hairs. The shader draws it as that many hairs side by side across the ribbon, and that is correct where hair is thick. In the middle of a tress the five fill the space between neighbours. At the edge of a tress, or where one strand runs out of the hair, five parallel hairs show as a flat band, which looked wrong in the review pictures.

I changed what a strand carries. Each point now has a share of the strand's width that is drawn there. The strand file had a spare byte at each point, which older files leave at 0, and 0 reads as the whole width. The builder fills it by counting how many other strands pass within 2 mm of the point. Where none do, the strand is one hair and the share is small. The engine's strand importer (`AppendHairStrands`, importer version 13) narrows the ribbon by the share. No shader changed: the number of hairs the shader draws follows from the width.

![Stray strands before and after](/images/2026-12-08-strands-as-curves/strays-before-after.jpg "Left before, right after. Top: strands straight down Mara's left shoulder from 10 cm away. Bottom: the ends on her chest. The bars along the strands are gone and the lone hairs are thin.")

`hair_check` had to follow. It now walks every strand a millimetre at a time instead of reading its drawn points, so its cell measures no longer depend on how the points are spaced. It has two new measures: `loneBand`, the share of lone hair that is still drawn as a band, and `facetMm` with its 99th percentile `facet99Mm`, which is how far the drawn lines are off a smooth curve through their points. I set its limits again from the previous day's accepted hair, measured the new way.

![A tress beside the jaw and the same from the side, before and after](/images/2026-12-08-strands-as-curves/tress-before-after.jpg "Left before, right after. The crease across the tress is gone and the hairs read as separate fibres.")

## Hair from the spec alone

Until now the strands followed 97 guide hairs that I had fitted to the reference photographs. Step G2 of the plan replaces them with guides grown from the scalp description. Setting `"hair": {"guides": "spec"}` in the character spec grows the guides along the scalp's flow and follows them the same way combed guides are followed. `"sweep": 1` combs the front from the part to the sides and back, in place of leaving a short fringe. With no hull and no fill, nothing of a photograph is behind the hair.

Mara's own long hair from the spec alone passes every limit. Crossing reads 0.06 percent, lone hair reads 1.7 percent, and nothing is in the body. It builds in the same 160 seconds as the photograph-guided hair. Before the guides were followed, every strand was a lock of its own, which meant four times the locks to settle and a build of 490 seconds.

![Mara's hair grown from the spec alone, six views](/images/2026-12-08-strands-as-curves/grown-from-spec.jpg "Hair grown from the spec with no photograph behind it. Top row: front, three-quarter and side. Bottom row: from behind, from behind at an angle, and from above.")

I wrote `Scripts/Try-HairStyle.ps1` to try a style on a scratch copy of the spec. It builds, measures, renders six views and puts the character's own files back. Six styles were grown that way.

| Style (from the spec alone) | Strands | Crossing | Lone | In the body | Past a limit |
|---|---|---|---|---|---|
| Long, parted | 29,048 | 0.06 % | 1.7 % | 0 | none |
| Shoulder-length cut | 33,729 | 0.02 % | 1.4 % | 0 | none |
| The same with bangs | 33,672 | 0.02 % | 1.5 % | 0 | none |
| Strong waves | 20,044 | 26 % | 5.2 % | 0 | flow, crossing, lone |
| Ponytail | 31,464 | 6.8 % | 0.9 % | 0 | agreement, flow, crossing |
| Braid | 19,328 | 37 % | 0.1 % | 0 | flow, crossing, kinks |

The limits in `hair_check` were set from loose straight hair. Waves, a tie and a plait cross by design, so those three rows show a blind spot in the check, not a fault in the styles. The braid spends its points on the plait, so the budget leaves it 19,328 wider strands.

![Six styles grown from the spec alone](/images/2026-12-08-strands-as-curves/styles-from-spec.jpg "Six styles from the spec alone, three-quarter view above and from behind below: long, shoulder-length, with bangs, strong waves, ponytail and braid.")

## Results

The measures for Mara's hair, taken the new way before and after:

| Measure | Before | Now | Limit |
|---|---|---|---|
| Drawn line off its curve, worst 1 % (`facet99Mm`) | 1.09 mm | 0.72 mm | 0.9 |
| The same, median | 0.275 mm | 0.217 mm | |
| Cells where strands cross | 0.37 % | 0.13 % | 0.6 % |
| Sharpest 1 % of turns (`kinks`) | 18.6° | 19.0° | 20° |
| Hair by itself, of the length past 5 cm (`lone`) | 1.7 % | 2.3 % | 3 % |
| The same drawn as a band (`loneBand`) | 1.7 % | 1.1 % | 1.2 % |
| Segments in the body, bind pose | 0 | 0 | 0 |
| Strands drawn | 30,140 | 29,825 | |
| Scalp showing from above (`hair_cover` top) | 4.35 % | 4.16 % | 5.5 % |

The count of segments in the body in four idle poses, measured exactly against the triangles, fell as well.

| Pose | Idle | IdleGuarded | IdleShift | IdleTilt |
|---|---|---|---|---|
| Before | 34 | 52 | 32 | 29 |
| Now | 1 | 16 | 1 | 1 |

Verification:

- 498 Python tests pass, including 22 for the new module.
- 132 of 132 engine tests pass. After one fix: two new Python test classes had lost their skip for a Python without numpy, and `AssetToolTests` failed on the first run. `HairGroomTests` gained a strand with shares.
- Mara built in full in 370 seconds, both scenes rebaked, and the hair reviewed from all 18 views.
- The character's cost is 2.43 ms at a close-up, 0.59 ms at 3 m and 0.47 ms at 6 m, against budgets of 2.5 ms and 0.6 ms. Before the change the figures were 2.44, 0.60 and 0.48.

A code review of the new code found no correctness fault that the builder can reach and three small things. The budget was met only on average after whole strands were left out, a helper failed on an empty strand, and the check walked the strands twice. I fixed all three.

### What a picture review found

I had 13 of the 18 views compared before and after against a photograph of real hair of this kind, and the six style sheets looked at as well.

Better:

- The crease across the tresses is gone at the side and the nape.
- The outline of the crown was a jagged line and is now a smooth fringe.
- The hairline has less pale fuzz.
- Strays over the shoulders are thin lines, no longer four or five parallel hairs.
- The hair reads finer, with single hairs visible in the outer layers.
- No hair in the skin, ears or clothes in any view that was opened, and no bare scalp at the part, hairline, crown or nape.

Not solved:

- At 10 cm the loops over the shoulders still show straight facets and two hooks.
- A few lone hairs at the outline in the front view still show corners.
- A stray lock still crosses the forehead from the part as one thin straight line.
- Skin shows between tresses beside the jaw.

What still reads as computer-made, most visible first: the mass is banded, with even vertical stripes of light and dark and a dotted speckle on them, most in the views from behind under the camera's lamp; the waves share one length and phase over the whole head; the hair hangs as a flat curtain on each side with no lift at the roots along the part; the ends and flyaways are of one thickness and too straight; and the lower lengths read grey-silver against near-black roots.

## Open issues

- Corners at 10 cm. The drawn line is 0.2 to 0.6 mm off its curve, which is several pixels at that range. Past this point the fix belongs in the engine, rounding a strand where it is drawn, and not in more points in the file.
- The stray lock across the forehead from the front of the part.
- `hair_check` limits for waved and tied styles.
- A band at a tie, a cut line that is not ruler-straight, fuller bangs, and the nape's edge in tied styles.
- The braid and the strong waves fit only 19,000 to 20,000 strands in the budget.
- The banding and speckle from behind, waves that vary from tress to tress, and lift at the roots are the next fixes, and they are the subject of [the next post](/posts/2026-12-08-waves-curls-and-the-body-field/).
