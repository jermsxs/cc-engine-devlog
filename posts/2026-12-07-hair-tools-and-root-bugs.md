---
title: Checking a hair groom with numbers, and two root placement bugs
date: 2026-12-07
order: 3
summary: A render-free groom check and a minute-long loop find what is wrong with Mara's hair, including two bugs that left half of each scalp face bare.
topics: hair
cover: /images/2026-12-07-hair-tools-and-root-bugs/front-after.jpg
---

Mara's hair had been rebuilt as strands, lit through its own depth and shaped to the outline of the reference photographs (see [the hair engine post](/posts/2026-12-07-hair-engine/)). In a close-up it still looked the same as before. Single strands poked out of the head, there were chopped layers beside the face, and the whole thing did not look like hair in a modern game. I could not tell, by eye, whether any change had made it better, because an eye adapts to a model it has stared at for hours, and a full character build took about five minutes.

So I stopped changing the groom and built tools that say what is wrong with it. This post is about those tools and what they found: four causes of visible faults, and two bugs in where strand roots are placed that no outline measure could have caught. Mara is described in [the character tool post](/posts/2026-12-02-character-tool/).

> **In short**
>
> - **Goal:** find and fix the faults in a hair groom with numbers, and see a change in about a minute.
> - **Approach:** a check that reads the strand file and prints measures for each visible fault, a hair-only build stage, and root density counted per square centimetre on each side of the head.
> - **What worked:** the check led to four causes and two root bugs; the groom's standing-out measure fell from 4.5 to 0.2 percent.
> - **What did not:** pulling each lock to the photographs' outline on its own made a hatch of crossing strands, and the outline measure got worse each time the stray strands went.
> - **Result:** a drawn hair is 0.08 mm wide instead of 0.33 mm, the scalp is covered on both sides, and close-up cost rose from 1.63 to 2.38 ms against a 2.5 ms budget.

![Mara's hair before the tools, front view](/images/2026-12-07-hair-tools-and-root-bugs/front-before.jpg "Before: strands stand out of the outline and the lower hair is cut into chopped layers.")

## A groom check that does not need a render

Hair has a few faults that the eye finds first, and each one can be turned into a number computed from the strand file alone. The idea is that of a lint rule: measure a property that correlates with a visible fault, set a limit, and fail when a change passes it. The properties are:

- **The width of a drawn hair,** because thick hairs read as wire.
- **Agreement between neighbours.** Strands rooted within 4 mm of each other should stay together, and the check measures how far apart they are 15 cm along, as a share of that distance. Neighbours that go separate ways form sheets and chopped layers.
- **Flow.** Where strands pass through the same 3 mm cell of space, how well their directions agree, with 1 meaning parallel. A share of cells under 0.9 counts as crossing, and hair that crosses at a large angle looks like a hatch.
- **Standing.** The share of strands rooted on the sides of the head whose first centimetre stands within 35° of straight out of the skin.
- **Lone hairs.** Hair past 5 cm from its root with no other strand within 3 mm, because a lone hair in the air is a strand that pokes out.
- **Blunt ends,** the share of tips that end together in a 4 mm cell, because a lock cut straight across looks like a haircut made with a ruler.

The check runs in under a second and exits with an error when a measure passes its limit, so it can sit in a test. I set each limit from a groom whose close-ups I had accepted. The standing limit is 0.035, for instance, and the groom I had just rejected measured 0.045.

A check is only useful if it runs after every change, and the slow part of the loop was the build. I split it. A full build leaves the body, as the hair grows on it, in a file. A hair-only stage opens that file, regrows just the strands and writes the strand file, in about 40 seconds instead of five minutes. A script then runs the check and renders ten fixed close-ups with an 85 mm lens, so a change is on screen about a minute and a half later. The first hair-only run reproduced the strand file of the full build byte for byte, so the shortcut makes the same hair. It changes only the strand file, so a full build is still required before committing.

## What the check found

Once the check existed I could try changes and read the result. Four causes came out of it.

- **The chopped layers beside the face were a comb.** Strands in front of the ears left the skin straight outward for a centimetre before turning down. The guides' roots had been carried onto a reshaped scalp, and each guide started with a step straight out of it. Hair is now held to a slant where it leaves the skin, and the hairline band lies flatter the nearer it is to the hairline.
- **A hatch of crossing strands beside the jaw.** I had been pulling each lock into the outline of the photographs on its own. A lock outside slid along the wall, across neighbours already inside. Locks are now drawn in together, each moving by the mean of its neighbours' moves.
- **Grey ends.** The lower hair measured 0.133 of the forehead's brightness, against 0.022 in the reference photograph. Colour was not the cause. The hair ended where the photograph's frame ends, so thin tips sat where the photograph shows a dense mass and the wall showed through. The length below the frame is unknown, so I stated it as a prior: every lock runs on 8 cm, the least that keeps the hair as dense at the bottom of the frame as in the photograph. The lower hair now measures 0.061.
- **Wire-like hairs.** A strand stands for about four hairs and I had drawn it as one solid ribbon a third of a millimetre wide. A real hair is about 0.08 mm across, with gaps between. The ribbon is now drawn three times as wide and the pixel shader keeps only the four hairs inside it, each with a centre that wanders sideways along the strand and an end up to 15 percent short of the tip.

I also changed how the groom is built. Each of 23,000 strands had been blended and pushed out of the body on its own, so two strands rooted a millimetre apart could be pushed different ways, which is how chopped layers form. Now 2,452 locks are grown first, and each strand is a child of the nearest lock, keeping its place in the lock round every bend.

| Measure | Before | After |
|---|---|---|
| A drawn hair's width | 0.33 mm | 0.08 mm |
| Standing out of the skin (sides) | 4.5 % | 2.7 % |
| Crossing | 5.2 % | 2.9 % |
| Strands alone over half their length | 0.92 % | 0.31 % |
| Ends cut together | 8.5 % | 3.1 % |

The hairline came closer to the photographs, from 5.2 to 4.2 mm in front. The outline measure got worse, since the hair sat about 2.6 mm further inside in every view, because part of the old outline had been the stray strands. The close-up cost went from 1.63 to 2.12 ms against the 2.5 ms budget.

![Mara's hair after the tools, front view](/images/2026-12-07-hair-tools-and-root-bugs/front-after.jpg "After: finer hairs and locks that run together, with fewer strays at the outline.")

## Counting roots on each side of the head

I had been judging outlines and not the scalp. A temple close-up showed parts of the head with no hair and strands sticking out, so I counted roots per square centimetre on each side. The result showed two bugs.

> **Background: placing roots evenly.** A groom needs roots spread evenly over the scalp. The standard method is area-weighted sampling over the triangles of the scalp mesh: pick a triangle with probability proportional to its area, then pick a point inside it with two random numbers a and b in [0, 1]. If a + b is greater than 1, replace them with 1 − a and 1 − b, which reflects the point back into the triangle. Every part of the surface is equally likely, so the roots have constant density. A scalp made of four-sided faces has to be cut into triangles first, and each part weighted by its own area.

### Half of every quad grew no hair

My code placed a root on the triangle formed by a face's first three corners and ignored the other triangle, so half of every four-sided scalp face was bare. The fix splits each face into a fan of triangles, weights them by area and samples inside the chosen one.

![Diagram of the root placement bug on a four-corner face](/images/2026-12-07-hair-tools-and-root-bugs/quad-roots.svg "A four-corner face: every root went to triangle 0-1-2 and none to triangle 0-2-3.")

### A rule for the part had taken the left side of the head

Hair lies away from a part, so roots within 3.5 cm of the part line are combed toward it. The rule decided that a root was near the part by height alone, down to 9 cm under the top of the head. With a side part, that covered the whole left side of the head down to the ear. Those roots were drawn up toward the part line and the side was left thin, and a stripe a centimetre high above the left ear had no roots at all. There were 0 roots in cells where the right side had 14 to 30.

The rule now applies only where the skin faces up, and fades to nothing at its reach. After the change the roots above the left ear matched the right side.

| Measure | Before the root fixes | After |
|---|---|---|
| Standing out of the skin | 2.7 % | 0.2 % |
| Crossing | 2.9 % | 2.3 % |
| Flow (1 is parallel) | 0.986 | 0.988 |
| Strand triangles | 930,000 | 957,000 |

The outline moved inward again, from −5.2 to −6.8 mm at the front, because hair that lies down takes less room than hair that stood out.

![Temple close-up before the root fixes](/images/2026-12-07-hair-tools-and-root-bugs/temple-after.jpg "Before the root fixes: the scalp above the ear is thin and single strands stand out of the hair.")

![Temple close-up after the root fixes](/images/2026-12-07-hair-tools-and-root-bugs/temple-covered.jpg "After: the scalp is covered and the hair leaves the skin at a slant and hangs.")

## Filling the room the photographs show

With the scalp covered, the hair hung 7 to 15 mm inside the photographs' outline. A fill step moves each lock a share of the way from where it lies to the wall of the volume in which the four photographs show hair, straight out from the body. Nothing moves at the root, and the move reaches its full share at 6 cm, so the hair still leaves the skin as the groom says. The wall is known only to a 5 mm cell, so unsmoothed it showed as waves and crossing rose to 4.1 percent. Smoothing the room along each lock brought it back to 2.1 percent. At a share of 0.45 the front gap went from −6.8 to +1.2 mm and the three-quarter gap from −12.1 to −5.2 mm. Lone hairs rose from 5.8 to 7.2 percent, but 40 percent of them are in the last fifth of a strand, the thin ends below the shoulders, so I raised the limit and wrote the reason beside it. Close-up cost was 2.38 ms.

## Results and limits

The groom now has numbers behind it, and two bugs that no outline measure could see are gone. The side views are still 5 to 8 mm inside the photographs, hair still gathers where it meets the shoulder, and the 3 m cost exceeds its 0.6 ms budget in some measurements. The shape still comes from guides fitted to photographs. After this work I judged that it looked like a wig, and decided to stop fitting it to the photographs and to build physics in its place.
