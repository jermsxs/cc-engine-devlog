---
title: Simulated outfits in real time, over soft flesh
date: 2026-12-22
order: 1
summary: Four outfits are cut to Mara's body, simulated on the GPU at 120 steps a second over soft flesh, and respond to wind and rain.
topics: body, gameplay
cover: /images/2026-12-22-clothes-that-move-in-the-engine/tee-and-shorts-in-motion.jpg
---

The previous posts built the pieces: a [bench and separate clothes](/posts/2026-12-21-fabrics-and-a-cloth-test-bench/), an [exact solver](/posts/2026-12-21-an-exact-cloth-solver/) and a [small network](/posts/2026-12-21-a-neural-network-for-cloth/) that moves cloth faster than classic methods. Together they are only a research result until they run inside the game, in a frame that has to hold everything else as well.

This post is about that step: running the solver on the GPU inside the renderer, cutting garments that fit her body, moving soft tissue under the skin, and letting weather reach the cloth. Four outfits were sewn and simulated. Most limits I set were met, and several were not. The post lists both.

> **In short**
>
> - **Goal:** simulated clothes and soft flesh moving together in the engine, inside a fixed frame budget.
> - **Approach:** the trained network and the cloth physics run in a DirectX 12 compute solver at 120 steps a second. A tailor program cuts each garment from a pattern and settles it on her body. Soft tissue is a small volume under the skin.
> - **What worked:** garments that settle on her before they are drawn, a separate compute queue for the solver, and wind and rain that reach the cloth with no special cases.
> - **What did not:** one solver step per frame instead of two, which made the network fall apart, and a limit on cost, which was missed.
> - **Result:** four outfits through ten kinds of motion. The long dress walking costs 2.5 ms of cloth at a real 60 fps, against a plan of 1.5 ms.

![Eight views of Mara in a tee and shorts: standing, crouching, walking, jogging and arms raised](/images/2026-12-22-clothes-that-move-in-the-engine/tee-and-shorts-in-motion.jpg "The tee and shorts from four sides standing, and then crouching, walking, jogging and with arms raised.")

## Putting the solver in the frame

The solver is the one from the previous posts: the physics terms from the exact solver, with the network that moves each point. On the GPU it runs 120 steps a second, with 5 passes in each. The same input gives the same bits, so a replay of a motion is identical.

Cloth is simulated at a fixed rate, whatever the screen's rate. A frame at 60 fps holds two steps, or up to four for a skirt over moving legs, and a frame at 300 fps holds one at most. A fixed rate means that clothes behave the same way on a fast screen and a slow one.

![Display frames and solver steps on one time line](/images/2026-12-22-clothes-that-move-in-the-engine/steps-and-frames.svg "Solver steps are fixed at 1/120 s. Each frame at 60 fps holds two of them.")

I tried to halve the cost by running one step a frame instead of two. The network was trained at 120 steps a second and falls apart at 60. The tee walking had 0 crossings with two steps and 78,752 with one. I dropped the idea.

### A queue of its own

The solver keeps few of the card's threads busy and spends much of its time waiting between stages. On a compute queue of its own it runs while the last frame is being finished. The pictures are identical on either queue, which a rendering test confirms.

### Looking for the nearest place less often

Cloth must know where the nearest part of her body is. That place hardly moves in 8 ms, so the search runs every other step. It cut that part of the work by 20 to 40 %.

## Cutting garments to her body

A garment that is modelled on a flat model and dropped on her will not fit her body. Real clothes are cut from flat pieces and sewn, and I do the same. A tailor program takes a pattern file and cuts the garment from a form about her body, then settles it on her before it is drawn.

Real knit clothes are cut a little smaller than the body they cover, so that the cloth is stretched around her. Drafting guides cut knits 3 to 10 % narrower, depending on how far the fabric stretches. Worn, the cloth is stretched about 3 to 11 % and the waist folds in a photograph of a real outfit come from that tension. The tailor does the same, so the folds in my version come from the physics and not from a painted texture.

Besides the tee and shorts, the tailor sewed a rib top with nylon shorts, a halter top with flared trousers, a long dress and sneakers. Sneakers are rigid and need no cloth.

![The long dress from three sides, standing](/images/2026-12-22-clothes-that-move-in-the-engine/long-dress.jpg "The long dress on the same body. Front, side and back views. Small faults remain near the hem and are listed below.")

Two things come out of the physics with no special case. A hem lies over a waistband, because the contact term keeps the layers apart. And a strap rests on a shoulder.

## Soft tissue under the skin

Skin and clothes also move because the flesh under them moves. Before this work, the engine used spring joints that slide the skin over the skeleton. A spring slides skin but cannot squash or bulge it. So the soft tissue is now simulated as volumes: a cage of a few hundred points under the skin, held to the skeleton on its inner side, and the skin follows the cage. I used it for the chest, hips, thighs and abdomen. The springs remain as the fallback, and distant characters use them.

The cage's rest shape is the figure as it is already accepted, so a standing character looks as she did before and the physics adds only movement. The movement is fitted to measurements and not to taste.

| Check | Result |
|---|---|
| Swing rate of the chest, hips and abdomen | within 10 % of the measured rate |
| Volume kept | within 1.8 % (limit 2) |
| Standing hips against the accepted shape | within 0.06 mm |
| Standing chest against the accepted shape | 0.3 to 4.0 mm, against a limit of 0.5 |
| Thighs' sideways swing | 6.3 to 6.5 Hz against 8.0, outside the limit |

The thighs missed their limit, and I report it as a miss.

Clothing also holds the body. A tight garment stiffens and damps what it covers. The press itself is light. At 5 to 20 N/m of tension around a waist, the calculated pressure is only 0.3 to 1.4 mmHg. I therefore did not add a dent under straps, because the measured press gives under a millimetre, which would not show.

## Wind and wet cloth

The solver already has forces for gravity and contact, so wind is one more force, and rain adds weight. Both come from the weather system.

![The dress in a strong wind from the left](/images/2026-12-22-clothes-that-move-in-the-engine/dress-in-wind.jpg "A strong wind from the left, in front, side and back views.")

![The dress soaked](/images/2026-12-22-clothes-that-move-in-the-engine/dress-soaked.jpg "The same dress soaked by rain, in front, side and back views.")

## Measuring the result

I made a program that wears an outfit through every motion and counts faults. The table sums the crossed triangles over a whole clip at 60 fps.

| | Idle (4 clips) | Walk | Jog | Crouch |
|---|---|---|---|---|
| Tee, shorts | 0 | 0 | 19 | 10,164 |
| Rib top, shorts | 0 | 0 | 66 | 3,415 |
| Halter, flares | 0 | 43 | 43,371 | 119,359 |
| Long dress | 0 | 6,151 | 174,295 | 11,314 |

Standing and walking are close to clean for the tops. The dress and wide trousers fail in fast motion. Two further limits: the distance from the exact answer while walking was 0.8 to 2.6 mm for the tee and 7.8 to 22 mm for the dress, against a limit of 2 mm. Cloth left at rest for 60 s slid 0.005 mm for the tee and 3.6 mm for the dress, against a limit of 1 mm.

### What it costs

Measured on an RTX 4070 at 1440p, at about 300 fps, so a frame holds one step at most. These are the total frame time that she adds.

| | Close | 3 m | 6 m |
|---|---|---|---|
| Tee and shorts, standing | 2.9 ms | 1.3 | 1.2 |
| Tee and shorts, walking | 3.6 | 1.8 | 1.3 |
| Long dress, standing | 2.9 | 1.4 | 1.3 |
| Limit | 4.0 | **1.0** | |

At a real 60 fps two steps run in each frame and the cloth takes twice as long: 2.5 ms for the walking dress, against 1.5 ms planned. At 3 m she is over the limit either way. Clothes at rest cost 0.02 ms, and beyond 8 m nothing runs.

## Faults found by looking again

A systematic search of the renderer, the solver and the tailor found 18 faults, and I fixed them. Examples:

- The inside of some hems did not follow the cloth. 533 vertices, 288 of them on the dress, stayed in the pose while their neighbours moved, which drew spikes at the hem.
- Clothes stayed behind when she moved while the picture's clock stood still, such as on a long frame hitch.
- The benchmark went on reporting the last cloth time after every dressed character had left.
- The tools ignored values they could not use, and some crashed on wrong input. They now refuse bad values and say what is wrong.

## Results

- **Four outfits** are sewn, worn, simulated and drawn in the engine, with sneakers on one of them.
- **The flesh** meets its volume and swing limits, except for the thighs' sideways swing.
- **Not met:** trouser legs pass through each other below the thigh, because a leg in a stride goes by at up to 5 m/s and no contact search at this price follows that. Deep crouches pinch cloth at the knee and hip. The jogging dress shows small tears at the hem. The dress draws 38,380 triangles against a limit of 30,000. The cost at 3 m is over its limit.
- **Not run:** a 10,000-point sheet was never run in the engine, so the cost estimates come from the garments themselves.
