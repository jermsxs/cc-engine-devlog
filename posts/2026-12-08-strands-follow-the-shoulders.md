---
title: Strands that follow the shoulders and the end of hairpin corners
date: 2026-12-08
order: 5
summary: I found that long straight strand segments were both the bars seen over the shoulders and the clipping in poses, divided them to follow the body, and removed hairpin corners.
tags: assets, animation, tools
cover: /images/2026-12-08-strands-follow-the-shoulders/part-before-after.jpg
---

After the [hairline, waves and hairstyles](/posts/2026-12-08-hairline-and-hairstyles/), I had a review of the final pictures beside the reference photographs, and it listed what still gives Mara's hair away. The first two faults were strands over the shoulders that are drawn as straight bars, and pale short hairs lying in every direction at the front of the part. Separately, 120 to 200 strand segments were still inside the body in the idle poses. I measured where those segments were before changing anything, and found that the bars and the clipping were one fault. A second review later that night named wire-like loops with sharp corners over the shoulders as the main fault that remained, and I counted the corners before touching them as well.

The character, its builder and its hair are described in the [character tool post](/posts/2026-12-02-character-tool/), the [hair engine post](/posts/2026-12-07-hair-engine/) and the [post on the settle solver](/posts/2026-12-08-hair-that-falls/). The work is on the branch `characters/photoreal`, which is not merged and not pushed.

![The front of the part, before and after](/images/2026-12-08-strands-follow-the-shoulders/part-before-after.jpg "The front of the part. Left: fine hairs turn up to 34 degrees their own way. Right: they turn 17 degrees at most and lie with the hair beside them.")

## Why a long segment is a bar and a hole

### The problem

I draw a strand as a chain of points joined by segments, and each segment becomes a thin ribbon facing the camera. To save triangles, the builder drops points where a strand turns least, so a straight run of hair is one long segment. A segment can be up to 4.5 cm long.

`hair_pose_check.py` counts exactly which segments pass through the triangles of the body in a pose. In the worst idle pose, the guarded one with the right arm raised, it gave the following.

- 197 segments were in the body, about one per strand.
- 186 of them went through cloth and not skin, at shoulder height on the back.
- Their median length was 3.6 cm, and 170 were segments lying on the body with both ends held to it.

The ends followed the body correctly. The straight line between them did not, because the shoulder beneath a 3.6 cm chord rises through it. A chord between two points on a convex surface always passes under the surface. The same chords are the straight bars visible in a close-up, since a hair lying over a rounded shoulder should curve with it.

![A diagram of a straight chord under a curved shoulder and a divided strand above it](/images/2026-12-08-strands-follow-the-shoulders/chord.svg "A chord between two points on a convex surface passes through the body. Dividing it and raising the new points keeps the strand outside.")

> **Background: how a strand is kept on a moving body.** A hair is a chain of points. When the character moves, each point is carried by the body's skeleton: its position is blended from the transforms of a few joints with weights, the same linear blend skinning used for a mesh. Hair points can also be carried by the simulated guide hairs, and the engine mixes the two with a per-point hold. The points keep the distance they had from the body at bind pose, so the points stay out of the surface. Nothing guarantees the line between two points does. The longer a segment, the more the surface between its ends can bulge, and a bend of the joint under it makes it worse. The usual remedy is to keep segments short enough that the bulge between points is smaller than the stand-off. A segment 3.6 cm long over a shoulder with a radius of a few centimetres is much longer than that.

### How I implemented it

`hair_settle.follow` divides long segments below the chin. A segment longer than 2 cm whose ends both lie within 8 mm of the body is split into pieces, and each new point is put out from the body to the height that its place between the ends would have. Over a shoulder the strand takes the shoulder's curve. New points are never moved toward the body. Mara gained 42,917 points.

The count of segments through the body's triangles, in the idle clips:

| Segments in the body (exact, by the triangles) | Bind | Idle | IdleGuarded | IdleShift | IdleTilt |
|---|---|---|---|---|---|
| Before | 0 | 128 to 130 | 189 to 197 | 132 to 133 | 119 to 121 |
| With strands following the body | 0 | 42 | 57 | 45 | 40 |

The engine's own count, which reads the body's distance fields, agrees: at most 48 to 65 of 493,725 in the idle clips, from 123 to 206 before. Where the simulated hair comes to rest and is kept out where it is drawn, 57 to 236 remain, from 137 to 331. All that is left goes through cloth on the right shoulder and the back.

![A close-up of a shoulder, before and after](/images/2026-12-08-strands-follow-the-shoulders/shoulder-before-after.jpg "A shoulder close up. Left: straight chords stand off the shoulder. Right: the strands take its curve.")

### What it cost

The extra points put the hair over its triangle budget of 1,000,000. The builder left out 2,202 of 34,023 strands (6.5 percent), spread evenly, and draws the rest wider, from 0.307 to 0.328 mm. The frame cost is unchanged: 2.46 ms close, 0.60 ms at 3 m and 0.47 ms at 6 m, against budgets of 2.5 and 0.6 ms.

### A bug found on the way

When strands were left out for the budget, the remaining ones were widened twice, once directly and once through the count of hairs each stands for. The braid and the strong waves from the previous post had been drawn 0.68 mm wide where 0.54 mm was meant. I fixed it, and these are the corrected numbers for the styles:

| Style (corrected) | Strands drawn | Left out for the budget | Strand width | In the body |
|---|---|---|---|---|
| Mara's loose hair | 31,821 | 2,202 | 0.33 mm | 0 |
| Ponytail | 32,475 | 1,563 | 0.32 mm | 0 |
| Braid | 19,489 | 14,533 | 0.54 mm | 1 segment |
| Bangs | 33,945 | 82 | 0.31 mm | 0 |
| Strong waves | 18,893 | 15,125 | 0.55 mm | 0 |

![The styles drawn with the corrected strand width](/images/2026-12-08-strands-follow-the-shoulders/styles.jpg "The strong waves, the braid, the ponytail and the bangs after the width fix.")

## The pale hairs at the part

The fine hairs I grow at the hair's edge each turned up to 34 degrees their own way and rose 8 percent of their length off the skin. At the front of the part, where the hair leaves to both sides, they lay in every direction over the long hair. Each caught the light on its own, and they read as a pale fan of unrelated hairs.

I changed three values. They now turn 17 degrees at most, bend further into the hair beside them (80 degrees over their length, up from 60) and rise 5 percent. The fan in the first image is smaller and lies with the hair. Pale short hairs are still there, so this is improved and not solved.

## Measuring the highlights before changing them

The review called the highlights grey-white where the photograph's are warm. I measured matching patches under the flash instead of changing the shader. The photograph's brightest tenth of hair pixels has a red-to-blue ratio of 1.5 to 1.8, and mine has 1.8 to 3.3, so my highlights are as warm or warmer. They are darker: 0.11 to 0.22 of the forehead's brightness, against 0.33 to 0.44. I left the shader alone. The impression more likely comes from many thin separate glints where the photograph has one soft band. That is a matter of how strands group, not of colour.

## Counting the hairpin corners

### The problem

The second review compared the pictures before and after the work above. It confirmed that the hairline is calmer and the shoulder strands a little smoother, and it said that the hair is slightly coarser for the strands the budget took. The first fault it still saw was wire loops with sharp corners over the shoulders.

I counted before changing anything. Of 461,911 strand points, the 99th percentile of the turn angle was 18.6 degrees, which is fine. But 333 points below the chin turned more than 30 degrees, and 57 of them more than 70, up to a hairpin of 172 degrees, with the segments beside them 4 mm long. They sat in only 109 of 31,821 strands. The percentile hid them because they were a small share of all points.

The cause is how a strand is cleared from the body. Clearing lifts a strand's points out of the body one at a time. By a sleeve's edge, a few strands were left folded back on themselves.

### What I changed

- **`hair_settle.cut_at_corners`.** After the body is cleared, a strand ends at its first corner sharper than 40 degrees. 67 strands were shortened in Mara's build. A hair ending a little early is invisible, and a hairpin is not.
- **Strands follow the body from a little further off**, 12 mm and not 8 mm, which caught the long chords the first pass missed.
- **The bind-pose test is strict again.** With strands following the body, the engine's own count finds no segment in the body at the bind pose, so the allowance I added in the previous post is removed. The test still prints where a segment is, if one appears.

| Segments in the body (exact, by the triangles) | Bind | Idle | IdleGuarded | IdleShift | IdleTilt |
|---|---|---|---|---|---|
| That morning | 0 | 128 to 130 | 189 to 197 | 132 to 133 | 119 to 121 |
| Strands following the body | 0 | 42 | 57 | 45 | 40 |
| After the corner cut | 0 | 34 | 52 | 32 | 29 |

Of the 57 left in the worst pose before this step, 11 were free-hanging tips at the lower back, 3 cm off the body. The runtime simulation moves those, and this count, which carries the hair without simulation, does not. The rest lie on the right shoulder strap.

Following from 12 mm adds more points, so the budget now leaves out 3,239 strands of 33,379 (10 percent). 30,140 are drawn, 0.34 mm wide, where 0.307 mm was the width before any of this. The review could see that the hair reads a touch coarser at the nape. Fewer points on the head's own skin would buy strands back, and I have not done that.

## Verification

- **Engine tests:** 132 of 132 pass (`ctest -j 6`, Release), with the strict bind-pose expectation.
- **Tool tests:** 475 Python tests pass, three of them new for `cut_at_corners` and four before that for `hair_settle.follow`.
- **Mara's full build:** 30,140 strands, 987,186 triangles, none through the body. The scalp shows from above at 4.35 percent (limit 5.5) and the largest bare patch is 127 mm² (limit 300).
- **Cost:** 2.45 ms close, 0.60 ms at 3 m, 0.48 ms at 6 m.
- **Light bakes** of both scenes were redone for her mesh, and the light changed by 0 percent.
- **Styles:** after the style trials I regrew her strands from her own spec and compared them with the full build's. They are byte-identical.

## Open issues

The second review's list for the result, most important first:

- Loose tresses over the shoulders still read as separate dark loops. They follow the body and are smooth, but real hair would gather or slide off to the front or the back.
- A halo of thin single strands at the head's outline, some with small zig-zags.
- The part is a hard, stepped line, and the hairs at the hairline are still bristle-like up close.
- The highlights read as stacked ribbons with a speckled texture, where the photograph has one soft sheen.
- The ends are thin, splayed and paler than the lengths, where the photograph's are dense and tapered.
- 29 to 52 segments are still in the body in the idle poses, all through cloth on the right shoulder and the back.

The checks' limits for tied hair, the missing band at the tie, the far cards that do not follow a style, and the scalloped hairline when the hair is tied back are unchanged from the previous post. Two loose-hair measures also stay past their limits: points with no neighbour at 0.083 against 0.08, and strands alone over half their length at 1.2 percent against 0.7 percent. The next step in the hair plan is G2, a scalp description that needs no photograph's guides, and then G5, my own verdict on the hair.
