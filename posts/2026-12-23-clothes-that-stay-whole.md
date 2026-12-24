---
title: Clothes that stay whole: fixing tears and halving the cost
date: 2026-12-23
order: 1
summary: Why simulated garments passed through themselves and the body, how I fixed it, and how cuts from real garment measurements cut the cloth cost.
topics: body, performance
cover: /images/2026-12-23-clothes-that-stay-whole/hem-before.jpg
---

The simulated outfits from the [previous post](/posts/2026-12-22-clothes-that-move-in-the-engine/) held together standing and walking and failed in fast motion. The long dress showed jagged breaks at the hem in a jog, the straps looked like strips cut from a sheet, and the cloth under the arms broke up when she raised her arms. A garment in a game has to hold together in every movement and every style, so each of these counted as a defect.

A break like this is cloth passing through cloth. The triangles of the garment cross each other, and the drawn surface shows a jagged edge or a patch of the layer beneath. I wanted a measured fix, so I also counted crossings in every clip of every outfit at several frame rates.

> **In short**
>
> - **Goal:** no tearing or clipping in any movement or style, and a lower cost in a 60 fps frame.
> - **Approach:** remove the solver rule that caused hem breaks, make the body that cloth lies on match the drawn skin, carry loose cloth along with the body, and cut garments from measurements of real ones. Then profile the solver stage by stage.
> - **What worked:** removing a special rule of the solver's own. The hem breaks began at the seam where it fired.
> - **What did not:** fewer steps or fewer passes. Both made cloth worse or saved too little, and I dropped them.
> - **Result:** in 200 runs, four outfits through ten clips at five frame rates, cloth passed through cloth in one. The cloth cost fell from 6.3 to 2.4 ms for the tee and shorts, and from 6.6 to 3.7 ms for the long dress.

![The dress hem in a jog and walk, and at the straps, before the fix](/images/2026-12-23-clothes-that-stay-whole/hem-before.jpg "Before: four moments of the dress hem in a jog show jagged breaks and loose pieces around the foot.")

## What a break looks like to a solver

A cloth solver keeps two surfaces apart with contact forces, and it prevents a move that would carry one surface through another. If both work, nothing crosses. When something crosses anyway, the contact force pushes the surfaces the wrong way and the fold becomes a knot.

I looked for what let cloth cross, and found four causes.

### A rule of my own

The solver had a rule of its own for skirts: a skirt's front and back that had swapped sides were allowed through each other. The rule also fired when a side seam was only pushed in and folded, and it let good cloth through itself there. Every knot began at that seam. I removed the rule.

### Skin through cloth

Cloth lies on a copy of her skin that the solver uses. That copy did not take the same corrective shapes as the drawn skin. A corrective shape is an adjustment that fixes how skin looks at a bent joint. The drawn skin flattened where a calf met a thigh, and the solver's body did not, so they disagreed. The solver's body now takes the same corrective shapes, and both flatten alike.

I measured it from eight sides as the area of skin that shows through cloth, in cm² a frame: 0.00 in the dress and the flares, at most 0.03 in the tee and the rib top, and 0.4 in the tee with her arms up.

### Cloth left behind

A fast limb can move through cloth between two steps. A coarse grid now carries loose cloth along with her body, neighbouring points stay on their own sides, and anything that still crosses is worked back out.

### Clock and hitch

A standing clock or a hitch in the frame used to drag clothes sideways. They come along with her now.

## Garments cut from real measurements

I rebuilt the straps and the cuts, because the garments themselves were part of the problem.

- **Straps are bands.** They have a thickness and rounded edges and are no longer strips of the sheet.
- **Cuts follow measured garments.** Each pattern is checked against the measurements of a real garment. A tailoring check prints the target against the garment as made, and fails when one is missed.

![The dress, walking and jogging, after the fix](/images/2026-12-23-clothes-that-stay-whole/dress-after.jpg "The dress after the fix, walking and jogging. The hem and the straps stay whole.")

![Halter top and flared trousers, walking and jogging](/images/2026-12-23-clothes-that-stay-whole/halter-flares-after.jpg "The halter top and flares in the same clips.")

## Halving the cost

The cloth had to fit its budget at a real 60 fps, not at 300 fps, where each frame holds one solver step. At 60 fps each frame holds two to four.

![Cloth cost while walking, before and after](/images/2026-12-23-clothes-that-stay-whole/cloth-cost.svg "Cloth alone in a 60 fps frame, walking, on an RTX 4070 at 1440p.")

I profiled the solver stage by stage and removed waste:

- One stage worked out the same distances six times a step. It now does it once, and the stage fell from 2.6 to 0.7 ms.
- The spatial grid was wiped whole each step. Only the cells that were used are wiped now, which cut the stage from 0.64 to 0.33 ms.
- The search for crossings skips groups an edge is not near: 0.48 to 0.22 ms.
- Steps are now chosen by need. Tops, shorts and trousers use 120 a second. The skirt uses 120 standing, 180 walking and 240 running.

For the whole character at 60 fps, with the cloth in the frame's own work list:

| | Close | 3 m | 6 m |
|---|---|---|---|
| Tee, standing / walking | 3.7 / 5.5 ms | 2.3 / 3.0 | 2.1 / 2.6 |
| Dress, standing / walking | 3.8 / 6.6 | 2.7 / 3.9 | 2.4 / 3.7 |
| Limit | 4.0 | **1.0** | |

That table is for everything: cloth, skin, hair and shadows. Cloth alone, walking, is 2.4 ms for the tee and shorts, 2.1 for the rib top and shorts, 2.6 for the halter and flares and 3.7 for the dress.

## What I found and what did not work

- **At half the steps the dress and flares trembled** as she stood, up to 1.2 mm a frame. A knit's friction, where what would hardly move does not move, kept them calmer at the full rate.
- **A hidden source of difference between two runs.** A point with more neighbours than its list holds kept whichever neighbours came first, so one run in three differed. It now goes without its list for one step.
- **Fewer steps or fewer passes** did not work. At 60 steps a second the flares and the dress fall apart. Two passes instead of three save 10 to 15 % and make the dress hang softer. I dropped both.
- **A network trained for two passes** lost to the network in use.

## Results

The checks were run on four outfits.

| Check | Limit | Tee | Rib top | Flares | Dress |
|---|---|---|---|---|---|
| Off the exact answer, idle / walk | 2 mm | **2.2 / 2.1** | **2.8** / 1.2 | **5.4 / 5.8** | **20 / 19** |
| Trembles after 60 s of standing, per frame | 0.05 mm | 0.003 | 0.001 | 0.016 | 0.003 |
| Slides in those 60 s | 1 mm | 0.5 | **1.7** | **7.0** | **4.6** |
| Same input twice | same bits | yes | yes | yes | yes |

Bold marks a miss. The flares and the dress are still well off the exact answer, and the flares slide when they are left standing.

Several limits remain:

- The cost at 3 m is two to four times its limit, and the dress close up while she moves is over too.
- The jeans' inner seam caught itself once in 45 jogs, walks and stops, and did not come free.
- Trouser legs pass each other on purpose below the thigh. The shorts' seam is pinned between her legs, out of sight. A dot of skin shows at the heels of the sneakers in a jog.
- The dress draws 42,880 triangles against a limit of 30,000, and heels for it are not made.
