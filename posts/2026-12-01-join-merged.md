---
title: Choosing the foliage join as a graphics setting, by playing it
date: 2026-12-01
order: 1
summary: Flicker counts said the join steadies far foliage; walking the woods settled that it is worth shipping as a graphics setting, at about 2.1 ms.
topics: outdoors, image
cover: /images/2026-12-01-join-merged/still-off-join-before-after.jpg
---

A week of foliage research ended with a technique I called the join and a set of measurements for it. Measurements say what changes. They do not say whether the change is worth having when someone plays, and that decides whether a technique becomes a setting in the graphics menu or stays an experiment. A flicker count cannot tell me whether the softness that remains bothers me while I walk. So I played it, with the join on and off.

> **In short**
>
> - **Goal:** decide whether the join should become a player-facing graphics setting.
> - **Approach:** measure flicker, detail and cost, then walk the woods with it on and off at my own settings.
> - **What worked:** the join steadies far trees by more than an equally soft blur would, and no softness in the distant canopy bothered me in play.
> - **What did not:** simpler alternatives, per-leaf history alone, extra samples alone and coverage masks, each gave less for the cost.
> - **Result:** I chose the join. It costs about 2.1 ms at 1440p against a target of 1.5 ms, and it still runs behind switches until the menu option exists.

![The far canopy with the join off, and the join before and after the cost work](/images/2026-12-01-join-merged/still-off-join-before-after.jpg "A still of the far canopy at 1.3 times. Left: join off. Middle: join before its cost was reduced. Right: join after.")

## What the join fixes

Far foliage flickers because it is undersampled. A leaf narrower than a pixel is hit or missed by the pixel's single visibility sample, so one frame shows the leaf and the next shows the sky behind it. The temporal resolve blends frames to smooth this out, but it cannot recover coverage that no sample ever saw. While the camera moves it has to weight the newest frame heavily, which leaves about eight times the noise of a still picture ([how I measured flicker](/posts/2026-11-10-what-flickers-measured/)).

Two cheaper ideas each fell short:

- **A steady colour per leaf, stored in a table.** This removed only the shading part of the flicker. Most of it came from which leaf wins the pixel.
- **More visibility samples.** Without care they act as a blur.

The join combines them. It takes two samples inside each pixel, placed at the offsets the temporal jitter already uses, and colours each sample from the steady table entry of the leaf it hits ([how the join works](/posts/2026-11-27-the-join/)). A leaf that one sample misses is often caught by the other, and its colour does not change from frame to frame.

![One sample per pixel against two samples at the jitter offsets](/images/2026-12-01-join-merged/samples-per-pixel.svg "With one sample the pixel flips between leaf and sky. With two samples placed at the jitter offsets, one of them usually hits.")

## Measuring it fairly

A plain count of pixels that flip sign rewards blur, because a blurred picture flickers less. To remove that, I compare the join against a blur with the same loss of detail. At two samples the join gave 22 to 37 % fewer sign flips than the equally soft blur, with 2 to 9 % loss of fine detail.

Cost fell too. The join first cost +2.8 ms, and removing the table's update pass and visiting it once per wave brought it to +2.0 ms with the picture measured as unchanged. Making the table repeatable, so that two runs of the same build agree, added about 0.1 ms ([the cost work](/posts/2026-11-28-join-cost/)).

A simulator study then proposed a rival, a union of coverage masks, which beat four samples on leaves up to 1 px. In the engine the far leaves are 6 to 12 px and the colour is a neighbour mean, so that method cost more, softened more and steadied less than the join. It is dropped, and I kept a method lesson from it: judge any flicker reduction against an equally soft blur.

## Playing it

I walked the woods with the join on and off, at my own graphics settings. With it on, the far trees were steadier. The measurements allowed for a few per cent of lost detail, and I could not see softness in the distant canopy that bothered me. I preferred the join.

That is the judgement of one person, and I record it as one. The measurements say what changes, and playing decides whether the trade is worth making, so a setting needs both.

## Making it a setting

The join is not yet in the menu. For now it is turned on by three engine switches, which enable the leaf table, set two visibility samples and select the join mode. Every other prototype from the research still runs only behind its own switch, so a default session is unchanged.

Three pieces of work stand between the join and a menu entry:

- **The option itself,** with a default chosen for each graphics preset.
- **A lower cost.** My target is +1.5 ms. Closing the gap needs work on the two-sample prepass, the copy of the centre sample and the depth test in the lit pass.
- **The same checks as any default-path change,** meaning a per-frame walk test for spikes and the woods benchmark.

One idea is untested. The join's leaf-table colour could be combined with the exact coverage that the mask method computes, in place of two point samples. It only makes sense if the mask pass becomes cheaper than its 2.65 ms vertex floor.

## Results

The join is the foliage technique I chose to offer. It reduces far-foliage flicker by more than a blur would, loses 2 to 9 % of fine detail and costs about 2.1 ms at 1440p in the woods at two samples. Its remaining limits are that cost, which is above the 1.5 ms I want, and that it is not yet a setting a player can choose.
