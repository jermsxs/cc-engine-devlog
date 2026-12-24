---
title: Why long strand segments cut through shoulders, and the fix
date: 2026-12-08
order: 5
summary: A straight segment between two points on a curved shoulder passes through it. Splitting long segments and cutting corners removed bars and clipping.
topics: hair
cover: /images/2026-12-08-strands-follow-the-shoulders/part-before-after.jpg
---

Compared with the reference photographs, Mara's hair showed strands over the shoulders drawn as straight bars. Separately, 120 to 200 strand segments were still inside the body in the idle poses. I measured where those segments were before changing anything, and found that the bars and the clipping were one fault: a straight segment between two points on a curved surface. Wire-like loops with sharp corners over the shoulders were the fault that remained, and I counted the corners before touching them too.

The character and its hair are described in [the character tool post](/posts/2026-12-02-character-tool/) and [the post on the settle solver](/posts/2026-12-08-hair-that-falls/). The post before this one on the same character is [the hairline and hairstyles post](/posts/2026-12-08-hairline-and-hairstyles/).

> **In short**
>
> - **Goal:** strands that lie on the shoulders instead of cutting through them, with no hairpin corners.
> - **Approach:** split long segments whose ends lie on the body and push the new points out to the surface's curve, then cut strands at any corner sharper than 40°.
> - **What worked:** segments in the body in the worst idle pose fell from 189–197 to 52.
> - **What did not:** the fix pushed the hair over its triangle budget, so about a tenth of the strands are now left out and the rest drawn wider.
> - **Result:** at most 52 segments remain inside the body in any idle pose, all through cloth on the right shoulder and the back.

![Fine hairs at the part, before and after](/images/2026-12-08-strands-follow-the-shoulders/part-before-after.jpg "The front of the part. Left: fine hairs turn up to 34 degrees their own way. Right: they turn 17 degrees at most and lie with the hair beside them.")

## Why a long segment is a bar and a hole

I draw a strand as a chain of points joined by segments, and each segment becomes a thin ribbon facing the camera. To save triangles, the builder drops points where a strand turns least, so a straight run of hair becomes one long segment of up to 4.5 cm.

A pose check counts exactly which segments pass through the body's triangles. In the worst idle pose, with the right arm raised, it gave:

- 197 segments in the body, about one per strand;
- 186 of them through cloth, not skin, at shoulder height on the back;
- a median length of 3.6 cm, with 170 of them lying on the body with both ends held to it.

The ends followed the body correctly. The straight line between them did not, because a shoulder rises through a 3.6 cm chord. A chord between two points on a convex surface always passes under the surface. The same chords show as straight bars in a close-up, where a hair lying over a rounded shoulder should curve with it.

> **Background: how a strand is kept on a moving body.** Each hair point is carried by the body's skeleton: its position is blended from the transforms of a few joints with weights, as in linear blend skinning of a mesh. Hair points can also be carried by simulated guide hairs, and the engine mixes the two with a per-point hold. The points keep their bind-pose distance from the body, so the points stay out of the surface. Nothing guarantees the line between two points does. The longer a segment, the more the surface between its ends can bulge, and a bend of the joint beneath makes it worse. The remedy is to keep segments short enough that the bulge between points is smaller than the stand-off. A 3.6 cm segment over a shoulder with a radius of a few centimetres is far longer than that.

![A straight chord under a curved shoulder and a divided strand above it](/images/2026-12-08-strands-follow-the-shoulders/chord.svg "A chord between two points on a convex surface passes through the body; dividing it and raising the new points keeps the strand outside.")

## Dividing the segments

The builder now divides long segments below the chin. A segment longer than 2 cm whose ends both lie within 8 mm of the body is split into pieces, and each new point is put out from the body to the height its place between the ends would have, so over a shoulder the strand takes the shoulder's curve. New points are never moved toward the body. Mara gained 42,917 points.

| Segments in the body (exact, by the triangles) | Bind pose | Idle | IdleGuarded | IdleShift | IdleTilt |
|---|---|---|---|---|---|
| Before | 0 | 128 to 130 | 189 to 197 | 132 to 133 | 119 to 121 |
| Strands following the body | 0 | 42 | 57 | 45 | 40 |

The engine's own count, which reads the body's distance fields, agrees: at most 48 to 65 of 493,725 segments in the idle clips, from 123 to 206 before.

![A close-up of a shoulder, before and after](/images/2026-12-08-strands-follow-the-shoulders/shoulder-before-after.jpg "A shoulder close up. Left: straight chords stand off the shoulder. Right: the strands take its curve.")

The extra points put the hair over its budget of 1,000,000 triangles, so the builder left out 2,202 of 34,023 strands (6.5 percent), spread evenly, and drew the rest wider, from 0.307 to 0.328 mm. Frame cost did not change: 2.46 ms close, 0.60 ms at 3 m and 0.47 ms at 6 m.

One bug turned up here. When strands were left out for the budget, the remaining ones were widened twice, once directly and once through the count of hairs each stands for. The braid and the strong waves from the previous hairstyle work had been drawn 0.68 mm wide where 0.54 mm was meant. That is fixed.

## Counting hairpin corners

The hairline was calmer and the shoulder strands a little smoother, but wire loops with sharp corners over the shoulders remained. I counted before changing anything. Of 461,911 strand points, the 99th percentile of the turn angle was 18.6°, which is fine. But 333 points below the chin turned more than 30° and 57 of them more than 70°, up to a hairpin of 172°, with segments only 4 mm long beside them. They sat in just 109 of 31,821 strands, so the percentile hid them.

The cause is how a strand is cleared from the body. Clearing lifts a strand's points out of the body one at a time, and by a sleeve's edge a few strands were left folded back on themselves.

Three changes followed:

- After the body is cleared, a strand ends at its first corner sharper than 40°. 67 strands were shortened. A hair ending a little early is invisible, and a hairpin is not.
- Strands follow the body from 12 mm away instead of 8 mm, which caught long chords the first pass missed.
- The bind-pose test is strict again: with strands following the body, the engine's count finds no segment in the body in the bind pose.

| Segments in the body (exact) | Bind pose | Idle | IdleGuarded | IdleShift | IdleTilt |
|---|---|---|---|---|---|
| Strands following the body | 0 | 42 | 57 | 45 | 40 |
| After the corner cut | 0 | 34 | 52 | 32 | 29 |

Of the 57 left in the worst pose before the corner cut, 11 were free-hanging tips at the lower back, 3 cm off the body. The runtime simulation moves those and this count, which carries the hair without simulation, does not. The rest lie on the right shoulder strap.

Following from 12 mm adds points, so the budget now leaves out 3,239 of 33,379 strands (10 percent) and draws 30,140 at 0.34 mm, where 0.307 mm was the width before any of this. The hair reads a touch coarser at the nape. Fewer points on the head's own skin would buy strands back, and I have not done that.

## The pale hairs at the part, and the highlights

The fine hairs grown at the hair's edge each turned up to 34° their own way and rose 8 percent of their length off the skin. At the front of the part, where hair leaves to both sides, they lay in every direction over the long hair, and each caught the light on its own. They now turn 17° at most, bend further into the neighbouring hair (80° over their length, from 60°) and rise 5 percent. The fan is smaller, but pale short hairs are still there.

The highlights looked grey-white where the photograph's are warm. I measured matching patches under the flash before changing the shader. The photograph's brightest tenth of hair pixels has a red-to-blue ratio of 1.5 to 1.8 and mine has 1.8 to 3.3, so my highlights are as warm or warmer. They are darker: 0.11 to 0.22 of the forehead's brightness against 0.33 to 0.44. I left the shader alone. The impression more likely comes from many thin separate glints where the photograph has one soft band, which depends on how strands group, not on colour.

## Results and limits

The corner cut and the divided segments together took segments in the body from as many as 197 to at most 52 in the idle poses, with none in the bind pose. The full build has 30,140 strands and 987,186 triangles, none through the body in the bind pose, and the scalp shows from above at 4.35 percent (limit 5.5). Cost is 2.45 ms close, 0.60 ms at 3 m and 0.48 ms at 6 m.

What still shows: loose tresses over the shoulders read as separate dark loops, where real hair would gather or slide to the front or back; a halo of thin single strands at the head's outline, some with small zigzags; a part that is a hard stepped line; highlights that read as stacked ribbons; and ends that are thin, splayed and paler than the lengths. Two loose-hair measures also stay past their limits: points with no neighbour at 0.083 against 0.08, and strands alone over half their length at 1.2 percent against 0.7 percent.
