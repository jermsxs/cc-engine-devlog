---
title: Choosing the join in play, and merging the foliage research
date: 2026-12-01
order: 1
summary: I walked the woods with the join on and off, found the join better, and merged the research branch to master with every prototype still behind an environment switch.
tags: renderer, foliage
cover: /images/2026-12-01-join-merged/still-off-join-before-after.jpg
---

The measurements in [the earlier entries](/posts/2026-11-29-research-program/) said that the join steadies far foliage by more than an equally soft blur would, at a cost of about 2.1 ms at 1440p. They did not say whether it looks better when I play. A flicker number counts pixels that change, and it cannot tell me whether the remaining softness bothers me while I walk. On 2026-12-01 I played it and decided.

![The far canopy with the join off, and the join before and after the cost work](/images/2026-12-01-join-merged/still-off-join-before-after.jpg "A still of the far canopy at 1.3 times. Left: join off. Middle: join before the cost work. Right: join after.")

## What I compared

I walked the woods with the join on and off, at my own graphics settings. With the join on, the far trees were steadier. The measurements allowed for a few per cent of lost fine detail, and no softness in the distant canopy bothered me. I preferred the join and asked for it on master.

This is a judgement of one person, and I describe it as that. The measurements say what changes, and the play decides whether the change is worth it, so I used both.

## A command that started the wrong game

The command I used first to try the join started the game from the repository root. The game then took that checkout as its home. It loaded four scenes instead of one, and it read its shaders from a checkout that did not have the leaf-history shader, so it looked frozen.

I replaced it with a scratch script (`Saved/LeafHistory/try-join.ps1 -Mode join|off`) that starts the game from the research build's own folder, with a copy of my settings. In both modes the game reached the woods within seconds with no errors in the log. This is the same lesson as in earlier measurements: run the game from the build folder, not from the repository root.

## What I merged

I merged the branch `render/leaf-history` into `master` as it stands. It contains every prototype from the research: visibility samples, leaf history, the join and coverage masks. They still run only behind their environment switches, so the game as I play it by default does not change.

To try the join, until it is a menu option, I set three variables and start the game from the build folder:

```
CC_LEAF_HISTORY=1
CC_VISIBILITY_SAMPLES=2
CC_LEAF_HISTORY_JOIN=2
```

I checked these points before the merge:

- **Default frames.** Of the existing files the branch changes, the frame and pipeline code runs nothing new unless a switch is set. The one exception is the timestamp marks for unused slots, which add up to 12 GPU timestamps per frame.
- **The leaf key.** The visibility command record uses what was padding for the leaf key. It is filled only when `CC_LEAF_HISTORY` is set.
- **Conflicts.** `master` had not moved since the branch started, so the merge had no conflicts.
- **After the merge.** The diary entry records a Release build and the 129-test suite for the merge but not their results, so I do not quote any here.

## What the research found

The research ran from 2026-11-25 to 2026-11-29. In short:

- **Far foliage flickers because it is undersampled.** A leaf that is narrower than a pixel is hit or missed by the one visibility sample, and the temporal resolve cannot recover coverage that no sample saw. In motion the resolve has to weight the newest frame heavily, which leaves about eight times the variance of a still picture ([the entry on measuring flicker](/posts/2026-11-10-what-flickers-measured/) and [the research program](/posts/2026-11-29-research-program/)).
- **Per-leaf history helped a little and softened the picture.** Giving each leaf a steady colour in a table removed only the shading part of the flicker. Most of it came from which leaf wins a pixel ([leaf history](/posts/2026-11-27-leaf-history/)).
- **Extra visibility samples were mostly a blur** until they were placed inside the pixel at the temporal jitter's own offsets and coloured from the leaf table. That combination is the join, which gave 22 to 37 % fewer sign flips than an equally soft blur at two samples, with 2 to 9 % loss of detail ([the join](/posts/2026-11-27-the-join/)).
- **The join's cost fell from +2.8 ms to +2.0 ms** by removing the table's update pass and visiting it once per wave, with the picture measured as unchanged. Making the table repeatable cost about 0.1 ms and brought run-to-run differences to the engine's own floor ([the cost entry](/posts/2026-11-28-join-cost/)).
- **A simulator study found a method that the engine did not need.** A union of 64-point coverage masks beat four samples in the simulator for leaves up to 1 px. In the engine the far leaves are 6 to 12 px and the colour is a neighbour mean, so the mask pass cost more, softened more and steadied less than the join.

The program also left a method lesson that I want to keep. A supersampled truth has to be finer than any grid the estimator uses, and an engine result has to be measured against an equally soft blur, since a plain flicker count rewards blur.

## Open issues

- **The join is still behind environment switches.** The next step is a graphics option, with a default chosen for each preset.
- **The cost is +2.1 ms at two samples,** and my target was +1.5 ms. Bringing it closer needs work on the two-sample prepass, the centre copy and the lit pass's depth test. I will measure the option with `Check-FrameSpikes.ps1` and the woods benchmark like any change to the default path.
- **One hypothesis is untested.** The join's leaf-table colour combined with an exact mask cover could do better than either part. It only makes sense if the mask pass becomes cheaper than its 2.65 ms vertex floor.
