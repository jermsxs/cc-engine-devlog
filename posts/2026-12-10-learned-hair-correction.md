---
title: A small neural network, trained in my own CUDA code, that corrects the hair's light
date: 2026-12-10
order: 3
summary: A 433-number network trained against my CUDA path tracer scales the hair's light per pixel and per lamp. It passed a held-out pose test and costs 0.08 ms close up, but stays off by default.
tags: lighting, tools, renderer
cover: /images/2026-12-10-learned-hair-correction/cu9-cover.jpg
---

Track CU is the part of my engine that uses CUDA as a tool. Its first steps built a path tracer that renders Mara, my character, with physically based skin and hair, and a compare that puts the engine's picture next to the path tracer's in the same camera and light. The [reference renderer post](/posts/2026-12-09-cuda-reference-renderer/) describes both. The compare's table showed one structured error larger than the rest: the hair. Under a key light from the front it was close to the path tracer. Under lights from above, behind and below, its dark parts were 4 to 7 stops too bright.

The last step of the track, CU9, is a small neural network that learns that error and corrects it. I trained it in my own CUDA code, without a machine-learning framework, against the path tracer's pictures. It passed the test I set for it, which is a pose it was never trained on. It costs 0.08 ms close up. It is still off by default, in the scene setting `post.hairCorrection`. This post covers what the network is, what it reads, how it was trained, how I checked that it learned something real, and why I left it off. The earlier posts on this character are the [character tool post](/posts/2026-12-02-character-tool/), the [hair engine post](/posts/2026-12-07-hair-engine/) and the [post on letting hair fall](/posts/2026-12-08-hair-that-falls/). The work is on the branch `render/track-rt`, which is not merged and not pushed.

## Why a constant cannot fix the hair

The engine draws Mara's hair as cards, thin textured ribbons that stand for clumps of strands. Each pixel's light comes from a fibre model (the [hair engine post](/posts/2026-12-07-hair-engine/) describes it) multiplied by a baked number for how much other hair lies between the pixel and the light. That bake is cheap and fixed. A real groom is a volume of tens of thousands of fibres. Light that reaches the inside of it is scattered from fibre to fibre, and the amount depends on three things:

- the angle between the light and the strands, because a fibre scatters most of its light in a cone around the plane that is perpendicular to its axis;
- how deep the pixel sits in the groom, because deep hair is shaded by the hair in front of it;
- how large the light is, because a large light reaches around a strand and a point light does not.

The cards model the first of these and bake an average of the second. The result is a hair whose error changes sign with the light. A single multiplier set to fix the dark parts under a light from behind would make the hair too dark under the key. That is what I mean by a structured error: it follows from known inputs, and it can be learned if the inputs are given to the learner.

> **Background: what a small neural network is.** A neural network here is a function with a fixed shape and a list of adjustable numbers. It takes a vector of inputs and produces one or more outputs. The network I use has three layers of arithmetic.
>
> The first layer has 16 units. Each unit takes the 8 inputs, multiplies each by its own weight, adds the products and a bias, and passes the sum through a function called tanh. Tanh is a smooth S-shaped curve that maps any number to a value between -1 and 1. The nonlinearity matters: without it, stacking layers would still produce a straight-line function of the inputs.
>
> The second layer has 16 units and takes the first layer's 16 outputs in the same way. The last layer is one unit that adds up the second layer's outputs with weights, a bias and a tanh, and the result is scaled to a fixed range. The weights and biases are the network's parameters. For 8 inputs, two layers of 16 and one output, there are 8·16 + 16 + 16·16 + 16 + 16 + 1 = 433 of them.
>
> Training means choosing those 433 numbers. I define a loss, a number that is zero when the network's answers match the targets and grows as they differ. Gradient descent computes how the loss changes when each parameter changes, and moves every parameter a small step in the direction that lowers it. Backpropagation is the rule that computes all 433 slopes in one backward pass using the chain rule. Adam is a common version of the step: it keeps a running average of each slope and of its square, and scales each parameter's step by them, so parameters with steep and noisy slopes move less. All of this is a few hundred lines of arithmetic. Nothing needs a framework.

## What the network reads

For every hair pixel and every lamp that lights it, the shader builds eight numbers in a function called `HairFeatureVector`:

- the angle of the light to the strand (the sine of the angle to the strand's axis);
- the angle of the view to the strand;
- the angle between the light and the view, measured around the strand, which is the term that tells the fibre model how far the pixel is from the cone of the strongest scattering;
- the groom's baked depth toward the light;
- the light's size, as the angle it covers at the pixel, widened by the fibre lobes;
- the shadow from the shadow maps and rays;
- N·L, the angle between the surface normal and the light;
- the groom's mean visibility.

Each is scaled to order 1, so the first layer's weights start from similar ranges. These are values the shader already computes for the fibre model, so the network adds almost no new work to gather them.

I wanted to see the inputs and not only trust them, so I added three debug views, 22 to 24, that draw them for the strongest light on each groom pixel. They run through their own shader variant, so a normal frame pays nothing for them. The same switch in the reference compare saves the inputs beside the engine picture in the same state, which is how the training data was captured.

![The eight inputs drawn as colour on the hair, in three views](/images/2026-12-10-learned-hair-correction/cu9-features.jpg "The inputs for the key light on the tilted pose, drawn as colour. Left: the three angles. Middle: groom depth, light size and shadow. Right: N·L, mean visibility and coverage.")

## What it outputs

The network returns one number g per pixel and per lamp, in stops, held within ±3 by a scaled tanh. A stop is a factor of two in light. The shader multiplies that lamp's light on that hair pixel by 2^g:

```hlsl
float3 hair = (fibre + multiple) * shadow * through;
hair *= exp2(HairCorrectionStops(fa, fb));
```

![The network as a diagram: eight inputs, two layers of sixteen units with tanh, one output g that scales the light by 2 to the power g](/images/2026-12-10-learned-hair-correction/network.svg "The whole correction: 433 numbers, evaluated per hair pixel and per lamp as plain arithmetic in the pixel shader.")

Three design decisions follow from keeping the output small and multiplicative.

- The network corrects the cards' light and does not replace it. If it is wrong, it is wrong by at most 8 times in either direction, and the fibre model's structure (highlight position, colour, shadows) is still there.
- It is applied per lamp, before the lights are summed. Two lamps with different angles to the same strand get different corrections, which a single multiplier on the hair could not give.
- The weights are written into a generated include, `HairCorrectionWeights.hlsli`, so the shader evaluates the network as plain arithmetic with no texture or buffer to bind. The evaluation is 8·16 + 16·16 + 16 multiply-adds plus 33 tanh calls per pixel and lamp.

## Training it in my own CUDA code

### The data

The targets come from the path tracer. For each rig, which is one light, one camera and one pose, I rendered the engine's picture and the path tracer's picture of the hair and compared them pixel by pixel in stops. The training set is eleven single-light rigs: the five lookdev rigs I already had, plus six new ones that move the key light to the side, above, behind, below, the right and a three-quarter view. That gave about 600,000 hair pixels with their eight inputs and the stops the engine was off by.

Where the path tracer's hair is black, the picture has no information about how dark it should be, only that it is below a floor. Those pixels count as "at most the floor" in the loss: the network is not penalised for going darker than the floor, only for staying above it.

### The trainer

The trainer is `Tools/GpuWorker/HairMlp.cu`, the worker's `hair_mlp_train` job. It runs Adam over the whole set at once, in float64. I made it deterministic: it uses no atomic additions, and every sum is taken in a fixed order, so a run with the same inputs gives the same bits. That mattered for testing. The CUDA trainer agrees with a numpy trainer, `hair_mlp.py`, to 1e-9. The numpy version took over ten minutes on this data. The CUDA version takes about 10 s on the RTX 4070, so I could try each change to the loss and measure it.

## Getting it to generalize

The first network beat everything on the lights it trained on. When I left one light out of training and tested on it, it failed: the fill and the flash came out 2.6 and 1.5 stops too dark on average. A network with 433 parameters trained on eleven lights can memorise them. I changed the training until leaving a light out stopped breaking it. I measured each step by leaving every light out in turn.

- **A robust loss.** A squared error is dominated by the largest errors. A few blocks of hair many stops off, hair the path tracer leaves black, were deciding the fit for all the rest. I used the pseudo-Huber loss with a width of 1 stop. It behaves like a squared error for errors under a stop and like an absolute error beyond, so an outlier pulls with a bounded force.
- **A whole-rig term.** The loss also checks each light's total hair light. Without it, a new light's overall level drifted while the network reshaped the blocks.
- **Weight decay of 0.01 and 400 steps instead of 1,500.** Weight decay pulls every weight a little toward zero on each step, which keeps the function smooth. Fewer steps also limit how far the weights can move from their start.
- **The inputs clamped to the training range.** The fill light was much larger than any light the network trained on, and the network extrapolated. The shader now clamps every input to the range between the 1st and 99th percentile of the training data. A light outside the range gets the answer for the nearest light the network knows.
- **Fewer inputs did not help.** Dropping the light's size and the shadow did not change how many lights improved, so they stayed.

### The baseline it has to beat

A network could improve a picture only because any correction at all helps. To check that, I fitted a null curve to the same loss: two numbers per rig, a gain and a slope on the pixel's brightness against that rig's median, solved by Gauss–Newton. It uses each rig's median, which the game cannot know for a new light, so it could not ship. It shows how much of the gain comes from nothing more than knowing the level of the light. The network has to beat it.

## How I checked it

### The gate: a pose it never saw

I captured six rigs on a pose, IdleTilt, that is not in the training set, and the network must improve the hair there, in two measures: the mean absolute error in stops, and the darkest quarter's error, which is where the hair was worst. The table gives the mean |error| with the darkest quarter in brackets.

| Rig | Before | Network | Null curve |
|---|---|---|---|
| key | 0.78 | 0.65 | 1.01 |
| fill | 1.82 (+3.46) | 1.20 (+1.50) | 1.50 (+2.41) |
| flash | 0.81 (+1.37) | 0.82 (+0.24) | 1.20 (+0.47) |
| torch | 2.10 (+4.81) | 1.33 (+2.90) | 1.66 (+3.65) |
| from behind | 5.22 (+7.77) | 3.70 (+4.86) | 4.42 (+6.95) |
| three-quarter | 0.68 (+0.83) | 0.66 (+0.38) | 1.29 (−0.25) |

The darkest quarter improved on all six rigs and the mean |error| on five, with the flash level. The network beat the null curve's mean |error| on all six. The gate passed.

![Three rigs with the correction off, on, and the CUDA path tracer](/images/2026-12-10-learned-hair-correction/cu9-before-after.jpg "The fill, the torch and a light from behind, on the pose the network never saw. Left: correction off. Middle: on. Right: my CUDA path tracer. The hair's dark parts come down toward the path tracer. The strands' sparkle from behind stays beyond what the cards can show.")

### Leaving each light out

The pose test checks a new pose under known lights. The harder question is a new light. I trained eleven networks, each without one rig, and tested each on its missing rig. The darkest quarter is better on 10 of the 11. The mean |error| is worse on five: the fill (1.40 to 1.62), the flash, the side, the right and the three-quarter.

I checked why. Only the flash, when left out, falls outside the other rigs' inputs: 76 % of its hair is below their light sizes and 71 % is above their strand angles, so the clamp holds it at the edge. The fill is 11 % outside in light size. Every other left-out light is inside the range. The flash's loss is extrapolation, and the others are interpolation between too few lights. Both point to the same fix, which is more training lights, with varied sizes, positions and colours, and rigs with two lights at once. I have not built that yet.

### The engine agrees with Python

The network is trained in one place and evaluated in another, so I measured the shader against the trainer. On the six held-out rigs, the mean gain per rig in the engine is within 0.03 to 0.15 stops of the Python prediction, and the median pixel is within 0.15 stops. Where the gain saturates at the ±3 limit the median is within 0.013 stops. The engine's own compare, correction off against on, gives these hair errors: fill 1.83 to 1.16 (darkest quarter 3.44 to 1.10), torch 2.22 to 1.43 (5.49 to 3.47), from behind 6.06 to 4.36 (11.25 to 8.30).

### A bug in my own check

A review of the code found one fault in the light-out test. It computed the input clamp once, over all the training rigs, so each left-out light helped shape its own clamp range and the numbers were optimistic. I changed it so each fold clamps to its own training rigs' range, as the shader would for a new light, and added a test. The corrected numbers are within a few hundredths of the first ones (the fill's 1.67 became 1.62). The shipped network was never affected, because its clamp always came from the training rigs only.

## Cost, tests and why it stays off

The cost is measured on the RTX 4070 at 1440p with the character cost tool:

| Distance | Cost |
|---|---|
| close up | 0.08 ms (0.10 on quiet frames), all in the opaque pass |
| 3 m | 0.01 to 0.02 ms |
| 6 m | 0 |

The hair is a small part of the screen at a distance, so the cost falls with it.

The tests cover the parts that could silently go wrong:

- gradients against finite differences, for the squared, the robust and the whole-rig losses;
- the GPU trainer against the CPU trainer, including subsets whose rig numbers have gaps;
- the HLSL layout evaluating to the same numbers as the Python forward pass;
- the exported clamp;
- the leave-one-out folds clamped to their own range.

The C++ and CUDA tests for light selection, shader compilation, ray tracing, descriptor layout, graphics settings, the options menu, the entity scene (the setting round-trips), shader reload, the reference compare, the GPU worker, the editor session and the character all pass.

I left `post.hairCorrection` off for three reasons.

1. The gain is real on the held-out pose but it is not complete. From behind the hair is still 3.7 stops off on average, and the dark hair there is still 4.86 stops too bright in its darkest quarter. The sparkle of single strands is a limit of cards that no per-pixel scale can add.
2. It is weaker for a light the network has not been trained near. With eleven training lights, five of the eleven left-out tests were worse on average. A correction that sometimes makes a new light's hair worse should not be on by default.
3. Whether the hair reads closer to the reference is a question about the look, and that is my decision to make by looking at the scenes. The setting is in the Characters group of the look presets, so I can turn it on for Mara's scenes when I decide it is better.

## Open issues

- The training set needs more lights: varied sizes and colours, and rigs with two lights, for the light-out case.
- Rect lights are not corrected. They take another path in `Scene.hlsl`.
- The order resumes with the right-side photograph in the face solve, then a rerun of the photograph-fitting step, CU4.
