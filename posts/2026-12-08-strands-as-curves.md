---
title: Drawing hair strands as curves: where the points go
date: 2026-12-08
order: 6
summary: Drawn strand points are chosen by distance from a smooth curve, not turn angle, so close-ups show curves. Lone hairs are thin; hair grows from a spec.
topics: hair
cover: /images/2026-12-08-strands-as-curves/front-now.jpg
---

Looking at Mara's renders, the same fault came first every time: corners along the strands where they run over the shoulders. Hair is a smooth curve in reality, and my drawn strands were polylines with visible bends. Fixing it meant deciding which points of each strand to keep, and I measured before I changed anything, because three of my first guesses turned out to be wrong.

Earlier posts on this character are [the character tool post](/posts/2026-12-02-character-tool/) and [the hair engine post](/posts/2026-12-07-hair-engine/).

> **In short**
>
> - **Goal:** strands that read as smooth curves in a close-up, single hairs that read as single hairs, and hair grown without any photograph behind it.
> - **Approach:** hold the drawn line within a set distance of a smooth curve, place each strand's points at its own offsets along that curve, and make a lone strand narrow.
> - **What worked:** the worst 1 percent of the drawn line's distance from its curve fell from 1.09 to 0.72 mm, and the crease across each tress disappeared.
> - **What did not:** three ideas for saving points saved nothing or little, and a limit on turn angle does not bound the error.
> - **Result:** hair from the character's spec alone passes every limit, with 0.06 percent crossing and none in the body.

![The front view of Mara after the changes](/images/2026-12-08-strands-as-curves/front-now.jpg "The front view at the end of the work (one panel of a before and after pair, cropped). The hair is drawn as curves, with single hairs at the outline.")

## What the measurements showed

Mara's hair is about 29,000 strands, each a list of points that the engine draws as a thin ribbon facing the camera. The number of points a strand keeps decides how many triangles it costs and how well the line follows the strand's shape. The budget is one million strand triangles for the head.

The builder chose points by angle: a point stayed wherever the strand turned 10 to 14°. Three problems followed.

1. **Every kept point was a corner.** Points were about 17 mm apart, each with a turn of about 10°. The drawn line was up to 1.09 mm off the strand's real curve, measured as the worst 1 percent of points. In a portrait close-up that is three pixels.
2. **The corners lined up.** All strands of a tress are made from one path, so they all turned at the same heights. A close-up showed a crease across the tress.
3. **The check moved with the drawing.** The hair check counted a strand only in the cells where its drawn points fell, so the same hair drawn with fewer points read as lonelier and less crossed than it was.

Bounding the angle at a point does not bound the error. Ten degrees between two 4 cm segments leaves the polyline about 0.9 mm from a smooth curve, because the error depends on segment length as well as angle.

My three guesses for saving points failed against the numbers. Longer swings of a strand about its lock saved no points. Smoothing the fallen locks saved 5 percent. Leaving out strands that other strands hide would save 5 to 10 percent, because only that much of the hair's length is covered from every side. The points go on Mara's own waves, which the spec asks for, so the way to save them is to put them only where the curve needs them.

## How many points a bend needs

> **Background: the sagitta.** A renderer draws a smooth curve as a chain of straight segments. Each segment is a chord, and the largest gap between a chord and the curve is called the sagitta. For a circular bend of radius R, a chord of length c has a sagitta of about c² / (8R). Turned around, a chord that may be at most e from the curve can be √(8Re) long. A tight bend takes short chords and a gentle bend long ones, and a straight run takes none. Fixed spacing wastes points on straight runs and starves bends; a drawing held to a distance e puts points where the curve bends.

![A smooth curve with five drawn points joined by dashed chords](/images/2026-12-08-strands-as-curves/drawn-points.svg "Chords of a curve. The gap e is largest at the middle of each chord, and a bend of radius R takes one point every square root of 8 R e.")

Two standard tools apply. The Ramer–Douglas–Peucker algorithm keeps the point furthest from the chord between a stretch's ends, splits there, and repeats, leaving out every point whose removal keeps the line within a tolerance. Lane–Riesenfeld subdivision rounds corners by repeatedly inserting each segment's midpoint and moving old points toward the average of their neighbours; a few rounds approach a cubic B-spline.

## How I choose the points

The builder now keeps each fallen strand as a dense, smooth curve rounded by subdivision, and writes to the file a selection of points from it, chosen so the drawn line stays within a distance of the curve. The code is plain numpy, written to work on all 29,000 strands at once.

The first tool records for each point how far the line would be off without it. One pass serves every tolerance, because the points kept at tolerance t are those whose importance is above t. A bisection finds the smallest tolerance, between 0.05 and 0.6 mm, whose ribbons fit the triangle budget.

A tolerance alone still puts points on the crests of a wave, since crests are furthest from their chords, and every strand in a tress turns at the same height. So I spread them using the formula from the box:

```
need(point) = sqrt( turn * reach / 8 )
points drawn along a strand = sum(need) / sqrt(e)
```

`turn` is the angle between the two segments at the point and `reach` is their mean length. A running total of `need / sqrt(e)` goes along the strand, and a point is drawn each time it passes a whole number. The total starts from a phase of its own for each strand, between 0 and 1. Strands then draw points at the same density as their neighbours but at different places, and together read as the curve rather than one repeated polyline. A final step adds points until none left out is further than the tolerance from the drawn line.

Clearing hair from the body used to run on the sparse drawn points, so a point lifted out of the skin stood out as a spike. I now clear the body on the dense curves first, with a point every 1.2 cm, and choose the drawn points afterwards. Where a drawn chord crosses something the dense line went around, the dense points come back, and below the chin a point stays every 2 cm regardless. No long chord is left for a moving shoulder to rise through.

![A tress beside the jaw before and after](/images/2026-12-08-strands-as-curves/tress-before-after.jpg "Left before, right after. The crease across the tress is gone and the hairs read as separate fibres.")

## One strand standing for several hairs

A strand in my engine stands for about five hairs, and the shader draws it as that many side by side across the ribbon. That is right in the middle of a tress, where the five fill the space between neighbours. At the edge of a tress, or where a strand runs out of the hair, five parallel hairs show as a flat band.

Each point now carries a share of the strand's width that is drawn there, kept in a byte the strand file already had spare; older files leave it at 0, which reads as the whole width. The builder fills it by counting how many other strands pass within 2 mm of the point. Where none do, the strand is one hair and its share is small. The importer narrows the ribbon by the share, and the shader's number of hairs follows from the width.

The hair check had to follow. It now walks every strand a millimetre at a time instead of reading its drawn points, so its measures no longer depend on how points are spaced. It also reports the share of lone hair still drawn as a band, and how far drawn lines are off a smooth curve through their points.

![Stray strands before and after](/images/2026-12-08-strands-as-curves/strays-before-after.jpg "Left before, right after. Top: strands down Mara's left shoulder from 10 cm away. Bottom: the ends on her chest. The bars along the strands are gone and the lone hairs are thin.")

## Hair from the spec alone

Until then the strands followed 97 guide hairs that I had fitted to the reference photographs. Setting the spec's guide mode to "spec" now grows the guides along the scalp's flow, and they are followed the same way combed guides were. With no hull and no fill, nothing of a photograph is behind the hair. Mara's long hair grown this way passes every limit: crossing reads 0.06 percent, lone hair 1.7 percent, and nothing is in the body. It builds in the same 160 seconds as photograph-guided hair, where before every strand had been a lock of its own, with four times the locks to settle and a build of 490 seconds.

I wrote a script that tries a style on a scratch copy of the spec, builds, measures, renders six views and puts the character's own files back. Six styles were grown that way.

| Style (from the spec alone) | Strands | Crossing | Lone | In the body | Past a limit |
|---|---|---|---|---|---|
| Long, parted | 29,048 | 0.06 % | 1.7 % | 0 | none |
| Shoulder-length cut | 33,729 | 0.02 % | 1.4 % | 0 | none |
| The same with bangs | 33,672 | 0.02 % | 1.5 % | 0 | none |
| Strong waves | 20,044 | 26 % | 5.2 % | 0 | flow, crossing, lone |
| Ponytail | 31,464 | 6.8 % | 0.9 % | 0 | agreement, flow, crossing |
| Braid | 19,328 | 37 % | 0.1 % | 0 | flow, crossing, kinks |

The limits were set from loose straight hair. Waves, a tie and a plait cross by design, so those rows show a blind spot in the check, not a fault in the styles.

![Six styles grown from the spec alone](/images/2026-12-08-strands-as-curves/styles-from-spec.jpg "Six styles from the spec alone, three-quarter view above and from behind below: long, shoulder-length, with bangs, strong waves, ponytail and braid.")

## Results and limits

| Measure | Before | Now | Limit |
|---|---|---|---|
| Drawn line off its curve, worst 1 % | 1.09 mm | 0.72 mm | 0.9 |
| The same, median | 0.275 mm | 0.217 mm | |
| Cells where strands cross | 0.37 % | 0.13 % | 0.6 % |
| Hair by itself, of the length past 5 cm | 1.7 % | 2.3 % | 3 % |
| The same drawn as a band | 1.7 % | 1.1 % | 1.2 % |
| Segments in the body, bind pose | 0 | 0 | 0 |

Segments in the body in the four idle poses, counted exactly against the triangles, fell from 34, 52, 32 and 29 to 1, 16, 1 and 1. Character cost is 2.43 ms close up, 0.59 ms at 3 m and 0.47 ms at 6 m.

Looking at the pictures afterwards, I found the crease across the tresses gone, a smooth crown outline instead of a jagged one, thin strays over the shoulders instead of four or five parallel hairs, and no hair in the skin or clothes in any view opened. Straight facets and two hooks at 10 cm over the shoulders, where the drawn line is 0.2 to 0.6 mm off its curve, which is several pixels at that range. Past this point the fix belongs in the engine, rounding a strand where it is drawn, not in more points in the file. I also saw a banded mass with a dotted speckle from behind, waves of one length and phase over the whole head, no lift at the roots along the part, and a stray lock crossing the forehead as one straight line. The speckle and the waves are the subject of [the next post](/posts/2026-12-08-waves-curls-and-the-body-field/).
