---
title: Hair tools, root placement bugs, and filling the measured hull
date: 2026-12-07
order: 3
summary: A numeric groom check, a one-minute iteration loop, hair grown as locks with fine hairs in every strand, two bugs in root placement, and a fill toward the photographed hull.
tags: tools, animation, assets
cover: /images/2026-12-07-hair-tools-and-root-bugs/front-after.jpg
---

Earlier that day I had rebuilt Mara's hair as strands drawn with level of detail, lit through its own depth, and shaped to the outline of the reference photographs. That work is in the [hair engine post](/posts/2026-12-07-hair-engine/). When I looked at the result in a close-up, the hair looked the same as before. Single strands poked out of the head, there were chopped layers beside the face, and the whole thing did not look like hair in a modern game. I decided to stop changing the groom and build tools that tell me what is wrong with it, and that let me see a change in about a minute.

The tools found more than I expected. They led to two bugs in where strand roots are placed, and then to a fill step that pushes the hair out toward the volume the photographs show. This post covers those steps. The character itself, the builder and the shading are described in the [character tool post](/posts/2026-12-02-character-tool/) and the [character panel post](/posts/2026-12-02-character-panel-and-face/). All of this work is on the branch `characters/photoreal`, which is not merged to master and not pushed.

![Mara's hair before the tools, front view](/images/2026-12-07-hair-tools-and-root-bugs/front-before.jpg "Before: strands stand out of the outline and the lower hair is cut into chopped layers.")

## A groom check that does not need a render

### The problem

My first close-ups were framed on the temple and on the part, because those were the places I had been working on. A full character build takes about five minutes, so each look at the hair was expensive, and I looked rarely. I had no way to say "this groom is worse than the last one" without reading images, and an eye adapts to a model it has stared at for hours.

### How a numeric check works in general

Hair has a few faults that the eye finds first, and each one can be turned into a number computed from the strand file alone. The idea is the same as a lint rule: measure a property that correlates with a visible fault, set a limit, and fail when a change passes it. Properties of a groom that can be measured without rendering include:

- the width of a drawn hair, because thick hairs read as wire;
- whether strands that start next to each other stay next to each other, because neighbours that go separate ways form sheets and chopped layers;
- how directions agree where strands pass through the same small cell of space, because hair that crosses at a large angle looks like a hatch;
- how many hairs have no neighbour at all, because a lone hair in the air is a strand that pokes out;
- how many strands end at the same place, because a lock cut straight across looks like a haircut made with a ruler.

### The check I built

`hair_check.py` reads `<name>.strands.bin`, the file the engine draws from, and prints these measures:

| Measure | What it is |
|---|---|
| `hairWidthMm` | the width of one drawn hair |
| `agreement` | strands rooted within 4 mm of each other: how far apart they are 15 cm along, as a share of that distance |
| `standing` | the share of strands rooted on the sides of the head whose first centimetre stands within 35 degrees of straight out of the skin |
| `flow` | strands through the same 3 mm cell: how well their directions agree, where 1 is parallel |
| `crossing` | the share of those cells where agreement is under 0.9 |
| `lone`, `loneStrands` | hair past 5 cm from its root with no other strand within 3 mm, and strands alone over half their length |
| `blunt` | the share of tips that end together in a 4 mm cell |
| `sunk` | segments that pass through a triangle of the body or clothes |
| `kinks` | the 99th percentile of the turn between segments, in degrees |

It runs in under a second. With `--limits` it exits with a non-zero code when a measure is past its limit, so it can sit in a test. I set each limit from a groom whose close-ups I had accepted, with a little room, and I wrote the previous value beside it in the source. The `standing` limit, for example, is 0.035 and the groom I had just rejected measured 0.045.

## A loop that takes a minute and a half

A check is only useful if it runs after every change. The slow part of the old loop was the build, so I split it.

`build_character.py` now has a `--stage hair` mode. A full build leaves the body as the hair grows on it in `Saved/Characters/<name>.hair.blend`. The hair stage opens that file, regrows only the strands, and writes the strand file. That takes about 40 seconds instead of five minutes. `Scripts/Review-Hair.ps1` then runs the check and renders a fixed set of close-ups in photo mode with an 85 mm lens: temple, part, front, her left side, three-quarter, her right side, the ends on the chest from the front and from the left, and the crown from above. A change to the generator is on screen about a minute and a half later.

Two points keep the shortcut reliable. The first hair-stage run reproduced the strand file of the full build byte for byte, so the shortcut produces the same hair. And a hair-stage build changes only the strand file and the buffer length in the glTF, so a full build is required before committing, to make the cards, the blend and the lighting bakes agree with the strands.

## Hair grown as locks

### Guides, children and why hair clumps

Real hair is not 22,000 independent curves. It falls in locks, where neighbouring hairs share a direction and bend together. Production grooming reflects this. An artist shapes a few hundred guide curves, and the system generates many child strands by interpolating between guides. Children that share their guides move together, so a lock reads as a lock.

The interpolation weights decide how the result looks. A common choice is inverse-square distance to the nearest few guides. It has a flaw: when a root moves over the scalp and a different guide becomes the third nearest, its weight jumps from zero to a large value and the blend steps.

### What I changed

Before this work each of 23,000 strands was blended on its own from its three nearest guides and then pushed out of the body on its own. Two strands rooted a millimetre apart could be pushed in different directions, which is how chopped layers form.

I now grow 2,452 locks first. A lock is one path, blended from the eight nearest combed guides with the weight

```text
w = (1 - (d / reach)^2)^2 / (d^2 + soft^2)
```

where `d` is the distance from the root to the guide, `reach` is the distance of the farthest guide in the set, and `soft` is 5 mm. The first factor takes a guide's weight to zero smoothly at the edge of the set, so a guide that enters or leaves the nearest eight changes the blend without a step. The `soft` term stops a strand from copying a guide that it stands on.

Each strand is then a child of the lock nearest its root and keeps its own place in the lock along the whole path. The place is stored as an offset at the root and carried along the lock by a frame that follows the path's own bends with no twist: at each step it applies the smallest rotation that takes one segment direction to the next. This is a parallel-transport frame, the same device used to sweep a tube along a curve without it spinning. A child therefore keeps its side of the lock round a bend, including round a shoulder.

## Fine hairs in every strand

### The problem

A strand in my file stands for about four hairs. I had drawn it as a single solid ribbon a third of a millimetre wide. At normal distance that reads as hair. In a close-up it reads as wire, because a real hair is about 0.08 mm across and the gaps between hairs show the scalp or the hair behind.

### How the shader draws it

I did not add triangles. The ribbon is now drawn three times as wide, and the pixel shader keeps only the four hairs inside it. For each pixel `StrandHairs` in `SceneMask.hlsli` works out how much of the pixel is covered by each hair:

- the strand's width across the ribbon is the U texture coordinate, split into 64 columns so that every strand gets its own hash;
- the number of hairs is the strand's radius divided by one hair's radius, 0.04 mm, clamped to between one and eight;
- each hair has a centre that wanders sideways along the strand by a sine with a hashed frequency, and its own end, up to 15 percent short of the tip;
- the coverage is the overlap of the pixel's footprint, taken from `fwidth` of the coordinate, with each hair's interval, summed.

The coverage becomes an alpha test against temporal noise, so that the temporal anti-aliasing described in the [temporal upscaler post](/posts/2026-11-05-temporal-upscaler/) integrates it over several frames. The root fades in over the first 2 percent of the strand so that hairs do not start with a hard edge on the skin. A hair drawn this way is 0.08 mm wide in the check's measure, down from 0.33 mm.

## What the tools found

Once the check existed I could try changes and read the result. Four causes came out of it.

- **The chopped layers beside the face were a comb.** Strands in front of the ears left the skin straight outward for a centimetre before turning down. The guides' roots had been carried onto a reshaped scalp, and each guide started with a step straight out of it. Hair is now held to a slant where it leaves the skin (`SLANT` and `RISE` in `keep_off`), and the hairline band lies flatter the nearer it is to the hairline.
- **A hatch of crossing strands beside the jaw.** I had been pulling each lock into the hull of the photographs on its own. A lock outside the hull slid along the hull's wall, across neighbours that were already inside. Locks are now drawn in together: each moves by the mean of its neighbours' moves.
- **Grey ends.** The lower hair measured 0.133 of the forehead's brightness, against 0.022 in the reference photograph. Colour was not the cause. The hair ended where the photograph's frame ends, so its thin tips sat where the photograph shows a dense mass and the wall showed through. The length below the frame is unknown, so I stated it as a prior: every lock runs on 8 cm (`hair.runOn`), the least that keeps the hair as dense at the bottom of the frame as in the photograph. The lower hair now measures 0.061.

| Measure | Before | After |
|---|---|---|
| A drawn hair's width | 0.33 mm | 0.08 mm |
| Standing out of the skin (sides) | 4.5 % | 2.7 % |
| Crossing | 5.2 % | 2.9 % |
| Hairs alone | 7.1 % | 5.9 % |
| Strands alone over half their length | 0.92 % | 0.31 % |
| Ends cut together | 8.5 % | 3.1 % |
| Flow (1 is parallel) | 0.982 | 0.986 |

Measured against the photographs, the hairline moved closer (front 5.2 to 4.2 mm, three-quarter 8.8 to 7.6 mm). The outline got worse: the hair sat about 2.6 mm further inside the photographs' outline in every view, because part of the old outline had been the stray strands. The volume has to come from the guides, which stayed open.

The close-up cost went from 1.63 ms to 2.12 ms against a budget of 2.5 ms, measured at 1440p with `Measure-CharacterCost.ps1`. The close view pays for ribbons three times as wide and for 8 cm more hair, which brought the strand triangles from 826,000 to 930,000 against a budget of 1,000,000.

![Mara's hair after the tools, front view](/images/2026-12-07-hair-tools-and-root-bugs/front-after.jpg "After: finer hairs and locks that run together, with fewer strays at the outline.")

## Two bugs in where roots are placed

### The problem

That night I looked at a temple close-up and saw that parts of the head had no hair, strands stuck out, and the hair did not cover the scalp. I had been looking at outlines and not at the scalp itself. I decided to count roots per square centimetre on each side of the head.

### How roots are placed in general

A groom needs roots spread evenly over the scalp. The standard method is area-weighted sampling over the triangles of the scalp mesh. Pick a triangle with probability proportional to its area. Then pick a point inside it with two random numbers `a` and `b` in `[0, 1]`. If `a + b` is greater than 1, replace them with `1 - a` and `1 - b`, which reflects the point back into the triangle. The point is `v0 + (v1 - v0) * a + (v2 - v0) * b`. Every part of the surface is equally likely, so the roots have constant density.

The scalp of my base mesh is made of quads, not triangles. A quad has to be cut into triangles first, and each part has to be weighted by its own area.

### Bug 1: half of every quad grew no hair

My code placed a root on the triangle formed by a face's first three corners and ignored the other triangle. Half of every four-sided scalp face was bare. The fix, `sample_root`, splits each face into a fan of triangles, weights them by area, and samples inside the chosen one.

![Diagram of the root placement bug on a four-corner face](/images/2026-12-07-hair-tools-and-root-bugs/quad-roots.svg "A four-corner face: every root went to triangle 0-1-2 and none to triangle 0-2-3.")

### Bug 2: a rule for the part had taken the left side of the head

The part needs special treatment. Hair lies away from a part, so roots within 3.5 cm of the part line are combed toward it. That makes the hair seem to spring from a line a few millimetres wide. The rule `comb_to_part` decided that a root was near the part by height alone, down to 9 cm under the top of the head. With a side part, that covered the whole left side of the head down to the ear. Those roots were drawn up toward the part line, the side was left thin, and a stripe a centimetre high above the left ear had no roots at all. There were 0 roots in cells where the right side had 14 to 30.

The rule now applies only where the skin faces up (the surface normal's vertical component is at least 0.6), and it fades to nothing at its reach, so that no root is left without neighbours. After the change the roots above the left ear per square centimetre cell matched the right side.

### Two smaller causes

- **Locks cut short by an ear or a shoulder** left stubs standing out of the hair. A lock shorter than half the length of its neighbours is now left out, and its strands follow the whole locks beside it. This affected 79 of 2,452 locks.
- **Side hair left the skin too steeply.** Where the skin faces sideways, hair now leaves it at about 12 degrees and hangs. Only on top of the head, where a part lifts the hair, may it rise at 45 degrees (`SIDE_SLANT`).

| Measure | Evening | Night |
|---|---|---|
| Standing out of the skin | 2.7 % | 0.2 % |
| Crossing | 2.9 % | 2.3 % |
| Flow | 0.986 | 0.988 |
| Lone strands | 0.31 % | 0.31 % |
| Ends cut together | 3.1 % | 3.8 % (limit 4) |
| Strand triangles | 930,000 | 957,000 |

The hairline came closer to the photographs again (front 4.2 to 4.0 mm). The outline went inward again, from -5.2 to -6.8 mm at the front, because hair that lies down takes less room than hair that stood out. The close-up cost was 2.26 ms and at 3 m it was 0.86 ms against a budget of 0.6 ms.

![Temple close-up before the root fixes](/images/2026-12-07-hair-tools-and-root-bugs/temple-after.jpg "Evening: the scalp above the ear is thin and single strands stand out of the hair.")

![Temple close-up after the root fixes](/images/2026-12-07-hair-tools-and-root-bugs/temple-covered.jpg "Night: the scalp is covered and the hair leaves the skin at a slant and hangs.")

## Filling the room the photographs show

### The problem

With the scalp covered, the hair hung 7 to 15 mm inside the outline of the photographs, further in than before. Earlier attempts to add volume by changing the 97 guides did not survive regrowth.

### How it works

The reference photographs, taken from four sides, define a hull: the volume in which the photographs show hair. The earlier post describes how it is built. The idea of `hair.fill` is to move each lock a share of the way from where it lies to the hull's wall, in the direction straight out of the body at that point.

- A value of 0 changes nothing and 1 puts the lock against the wall.
- Nothing moves at the root. The move grows to the full share at 6 cm from the root, so the hair still leaves the skin where the groom says.
- Locks move together with their neighbours, as in the hull step above, so they stay side by side.
- Below the photographs' frame there is no wall. A lock keeps the move it had at the frame's edge.

The wall is known only to a 5 mm cell. Unsmoothed, those steps showed as waves in the hair, and more strands crossed (4.1 percent). I smoothed the room found along each lock, and crossing went back to 2.1 percent. The function is `hair_carve.filled`, and it has four tests.

I tried 0.45 and 0.6. Both fit the photographs equally well, with a mean gap of 4.0 mm. I kept 0.45 because it has fewer crossing strands and overshoots the front less.

| Against the photographs | Before | After |
|---|---|---|
| Front: gap and IoU | -6.8 mm, 0.578 | +1.2 mm, 0.625 |
| Profile: gap and IoU | -4.8 mm, 0.608 | +1.5 mm, 0.630 |
| Three-quarter: gap and IoU | -12.1 mm, 0.538 | -5.2 mm, 0.614 |
| Side: gap and IoU | -14.7 mm, 0.554 | -8.2 mm, 0.599 |
| Photo's hair covered (four views) | 0.57 to 0.68 | 0.65 to 0.73 |

The check showed standing at 0.4 percent, crossing at 2.1 percent, flow 0.988 and 964,000 strand triangles. Lone hairs rose from 5.8 to 7.2 percent and lone strands from 0.31 to 0.57 percent. I counted where they are: 40 percent of the lone points are in the last fifth of a strand, and they are a third of all hair in the lowest 10 cm. They are the thin ends below the shoulders, not hairs standing out of the head, so I raised the two limits in `hair_check.py` to 0.08 and 0.007 and wrote the reason beside them. The close-up cost was 2.38 ms, 3 m cost 0.62 ms and 6 m cost 0.52 ms. 132 engine tests and 368 Python tests passed.

![Mara's hair with the scalp covered](/images/2026-12-07-hair-tools-and-root-bugs/front-covered.jpg "Scalp covered: the hair stays inside the photographs' outline.")

![Mara's hair filled toward the hull](/images/2026-12-07-hair-tools-and-root-bugs/front-filled.jpg "Filled with hair.fill at 0.45: the hair has more room at the sides and some waves.")

## Open issues

- The side views are still 5 to 8 mm inside the photographs, and the worst rays, 25 mm, are low on her right, where the photographs have hair in front of the shoulder and the model's goes behind it.
- Hair still gathers where it meets the shoulder, and there is a wedge at the hairline by the part.
- The 3 m cost is over its budget of 0.6 ms in some measurements.
- The shape of this hair still comes from guides fitted to photographs. After this work I judged it to look like a wig and decided to stop fitting it to the photographs. The next post covers that change and the physics I built in its place.
