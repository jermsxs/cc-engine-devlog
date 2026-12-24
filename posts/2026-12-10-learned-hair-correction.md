---
title: A 433-number network, trained in CUDA, to correct hair light
date: 2026-12-10
order: 3
summary: A tiny network trained against my CUDA path tracer scales the hair's light per pixel and lamp. It passed a held-out test at 0.08 ms but stays off.
topics: gpu, hair
cover: /images/2026-12-10-learned-hair-correction/cu9-cover.jpg
---

Mara's hair is drawn as cards, thin textured ribbons that stand for clumps of strands. When I compared the engine's picture with my CUDA path tracer's, which the [reference renderer post](/posts/2026-12-09-cuda-reference-renderer/) describes, the hair held the largest structured error. Under a key light from the front it was close. Under lights from above, behind and below, its dark parts were 4 to 7 stops too bright.

I trained a small neural network, in my own CUDA code and without a machine-learning framework, to learn that error and correct it. This post covers what the network reads, how it was trained, how I checked that it learned something real, and why I left it off.

> **In short**
>
> - **Goal:** bring the hair's light closer to the path tracer's under any lamp, at a cost of well under a millisecond.
> - **Approach:** a network of 433 numbers that reads eight values per hair pixel and lamp and returns a correction in stops.
> - **What worked:** a robust loss, a whole-rig term, weight decay and clamped inputs, which made it generalise to a pose it never saw.
> - **What did not:** the first network failed when I left a light out of training, and five of eleven left-out tests are still worse on average.
> - **Result:** the darkest quarter of the hair improved on all six held-out rigs at 0.08 ms close up, but the correction stays off by default.

![Hair with the correction on, against the path tracer](/images/2026-12-10-learned-hair-correction/cu9-cover.jpg "Mara's hair with the correction on.")

## Why a constant cannot fix the hair

Each hair pixel's light comes from a fibre model multiplied by a baked number for how much other hair lies between the pixel and the light. That bake is cheap and fixed. A real groom is a volume of tens of thousands of fibres, and light that reaches inside it scatters from fibre to fibre. The amount depends on three things:

- the angle between the light and the strands, since a fibre scatters most light in a cone around the plane perpendicular to its axis;
- how deep the pixel sits in the groom, because deep hair is shaded by the hair in front;
- how large the light is, since a large light reaches around a strand and a point light does not.

The cards model the first and bake an average of the second, so the error changes sign with the light. A multiplier set to fix the dark parts under a light from behind would make the hair too dark under the key. That is a structured error: it follows from known inputs, so a learner given those inputs can learn it.

> **Background: what a small neural network is.** Here, a network is a function of fixed shape with adjustable numbers. The first layer has 16 units. Each multiplies the 8 inputs by its own weights, adds them and a bias, and passes the sum through tanh, a smooth S-curve that maps any number into −1 to 1. The nonlinearity matters, since stacked straight-line functions are still a straight line. The second layer has 16 units fed by the first. A last unit sums the second layer with weights, a bias and a tanh, and the result is scaled to a fixed range. That makes 8·16 + 16 + 16·16 + 16 + 16 + 1 = 433 parameters.
>
> Training chooses those numbers. A loss is zero when the answers match the targets and grows as they differ. Gradient descent moves each parameter a small step in the direction that lowers it, and backpropagation computes all 433 slopes in one backward pass. Adam is a common step rule that scales each parameter's step by running averages of its slope. It is a few hundred lines of arithmetic.

## What the network reads and returns

For each hair pixel and each lamp lighting it, the shader builds eight values it mostly already computes for the fibre model: the sine of the light's angle to the strand, the same for the view, the angle between light and view around the strand, the groom's baked depth toward the light, the light's size as seen from the pixel, the shadow, N·L (the angle between the surface normal and the light), and the groom's mean visibility. Each is scaled to order 1.

I added three debug views that draw the inputs, so I could see them and not only trust them. The same switch in the reference compare saves them beside the engine's picture, which is how the training data was captured.

![The eight inputs drawn as colour on the hair, in three views](/images/2026-12-10-learned-hair-correction/cu9-features.jpg "The inputs for the key light on the tilted pose. Left: the three angles. Middle: groom depth, light size and shadow. Right: N·L, mean visibility and coverage.")

The network returns one number g per pixel and lamp, held within ±3 stops. The shader multiplies that lamp's light on that pixel by 2^g, before the lamps are summed:

```hlsl
float3 hair = (fibre + multiple) * shadow * through;
hair *= exp2(HairCorrectionStops(fa, fb));
```

![The network as a diagram: eight inputs, two layers of sixteen units with tanh, one output g](/images/2026-12-10-learned-hair-correction/network.svg "The whole correction is 433 numbers, evaluated per hair pixel and per lamp as plain arithmetic in the pixel shader.")

Keeping the output small and multiplicative has three consequences. The network corrects the cards' light and does not replace it, so the highlight position and colour remain, and a wrong answer is wrong by at most 8 times. Applying it per lamp lets two lamps at different angles to one strand get different corrections. And the weights are written into a generated shader include, so evaluation needs no texture or buffer.

## Training it in CUDA

The targets come from the path tracer. For each rig, one light plus one camera and pose, I compared the engine's hair with the path tracer's pixel by pixel in stops. The training set is eleven single-light rigs, which gave about 600,000 hair pixels. Where the path tracer's hair is black the picture only says "below a floor", so those pixels are penalised only for staying above it.

The trainer runs Adam over the whole set at once, in float64. I made it deterministic, with no atomic additions and every sum in a fixed order, so the same inputs give the same bits. It agrees with a numpy trainer to 1e-9. The numpy version took over ten minutes on this data and the CUDA version takes about 10 s on the RTX 4070, so I could measure each change to the loss.

## Getting it to generalise

The first network beat everything on the lights it trained on. Left out of training, the fill and the flash came out 2.6 and 1.5 stops too dark. A network of 433 numbers trained on eleven lights can memorise them. I changed training until leaving a light out stopped breaking it, measuring each step by leaving every light out in turn:

- **A robust loss.** A squared error is dominated by the largest errors, and a few blocks of hair many stops off were deciding the fit for the rest. Pseudo-Huber with a width of 1 stop acts like a squared error under a stop and like an absolute error beyond.
- **A whole-rig term** on each light's total hair light, so a new light's overall level does not drift.
- **Weight decay of 0.01 and 400 steps instead of 1,500**, to keep the function smooth and limit how far the weights move.
- **Inputs clamped to the training range**, between the 1st and 99th percentile. The fill light was larger than any trained light and the network extrapolated.
- Dropping the light's size and the shadow as inputs changed nothing, so they stayed.

## How I checked it

A correction can improve a picture just because any correction helps. As a baseline I fitted a null curve, a gain and a slope per rig using each rig's median brightness. A game cannot know that for a new light, so it could not ship, but it shows how much comes from knowing the light's level alone.

**A pose it never saw.** I captured six rigs on a pose not in the training set. The table gives mean absolute error in stops, with the darkest quarter's error in brackets.

| Rig | Before | Network | Null curve |
|---|---|---|---|
| key | 0.78 | 0.65 | 1.01 |
| fill | 1.82 (+3.46) | 1.20 (+1.50) | 1.50 (+2.41) |
| flash | 0.81 (+1.37) | 0.82 (+0.24) | 1.20 (+0.47) |
| torch | 2.10 (+4.81) | 1.33 (+2.90) | 1.66 (+3.65) |
| from behind | 5.22 (+7.77) | 3.70 (+4.86) | 4.42 (+6.95) |
| three-quarter | 0.68 (+0.83) | 0.66 (+0.38) | 1.29 (−0.25) |

The darkest quarter improved on all six rigs and the mean error on five, with the flash level. The network beat the null curve's mean error on all six.

![Three rigs with the correction off, on, and the CUDA path tracer](/images/2026-12-10-learned-hair-correction/cu9-before-after.jpg "The fill, the torch and a light from behind. Left: correction off. Middle: on. Right: the path tracer. The dark parts come down toward the reference; the sparkle of single strands from behind stays beyond what cards can show.")

**A new light.** I trained eleven networks, each without one rig, and tested each on its missing rig. The darkest quarter is better on 10 of 11. The mean error is worse on five: the fill (1.40 to 1.62), the flash, the side, the right and the three-quarter. Only the flash, when left out, falls outside the other rigs' inputs, with 76% of its hair below their light sizes. The fill is 11% outside in light size. The other left-out lights are inside the range, so those losses are interpolation between too few lights. More training lights, with varied sizes, positions and colours and two lights at once, is the fix, and I have not built it.

**The engine against Python.** The shader's mean gain per rig is within 0.03 to 0.15 stops of the trainer's prediction on the six held-out rigs.

My light-out test had a flaw. It computed the input clamp over all rigs, so each left-out light helped shape its own range and the numbers were optimistic. Each fold now clamps to its own training rigs. The corrected numbers moved by a few hundredths, such as the fill's 1.67 becoming 1.62. The shipped network was never affected.

## Cost, and why it stays off

On the RTX 4070 at 1440p, the correction costs 0.08 ms close up (0.10 on quiet frames), 0.01 to 0.02 ms at 3 m and nothing at 6 m, since the hair is a small part of the screen there.

I left it off for three reasons. The gain is real but incomplete: from behind the hair is still 3.7 stops off on average, and its darkest quarter is 4.86 stops too bright. A correction that sometimes makes a new light's hair worse should not be the default. And whether the hair reads closer to the reference is a decision about the look, so the setting sits in the Characters look group where I can enable it per scene. Rect lights are not corrected, since they take another shader path.
