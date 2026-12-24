---
title: Replacing float hashes with an integer hash in every shader
date: 2026-10-30
order: 2
summary: Random-looking values in my shaders now come from an integer hash, so a stain or a raindrop lands in the same place on every compiler and GPU.
topics: gpu
cover: /images/2026-10-30-integer-hash/hallway-before-after.jpg
---

Much of what makes the engine's surfaces look used comes from noise that has no source texture. The wear and grime layers place stains and scuffs on walls. The wet world decides which patch of ground is wet, where a ripple lands and which leaf a raindrop strikes. The sky has the moon's face, and post-processing adds film grain and a dither.

All of it depends on a hash, and when I moved the shaders to a new compiler I found that two compilers disagreed about it: the wall stains appeared in different places. I had pinned the compiler's behaviour then. This post is about removing the cause, a hash built on floating-point arithmetic, at the price of moving every pattern once.

> **In short**
>
> - **Goal:** make every random-looking shader value identical on every compiler and GPU.
> - **Approach:** replace the sine-based float hashes with an integer hash, PCG3D, kept in a header that C++ and HLSL share.
> - **What worked:** integer arithmetic wraps the same way everywhere. A lighter hash for the wear noise, which runs on every wall pixel, removed the extra cost.
> - **What did not:** the full PCG3D in the wear noise made the interior opaque pass 1.5 to 4.5 percent slower.
> - **Result:** every stain, scuff, ripple and leaf strike is re-rolled once, with the same amount of each. Brightness and fine detail barely move, and frame times are within noise.

![The hallway before and after](/images/2026-10-30-integer-hash/hallway-before-after.jpg "The hallway before (left) and after (right). Under each image, the ceiling's wear texture is enlarged.")

## Why shaders need a hash

A shader cannot call a random number generator the way a CPU program does. A generator keeps state between calls, and thousands of GPU threads would have to share it. Shaders use a hash instead: a function that maps a key to a value that looks random. The key identifies the place, such as a grid cell on a wall, a pixel and a frame, or a raindrop's column. The same key always gives the same value, which is what is needed, because a stain must stay where it is from one frame to the next and between two runs.

A hash for this job has to be deterministic, uniform (a threshold of 0.3 selects 30 percent of the cells), uncorrelated between neighbouring keys, and cheap, since some of these hashes run for every pixel of every wall.

## Where the classic float hash fails

The hash most shader code starts from looks like this:

```hlsl
float h = frac(sin(dot(p, float2(12.9898, 78.233))) * 43758.5453);
```

It takes the sine of a dot product, multiplies by a large number and keeps the fractional part. The multiplication is meant to amplify tiny differences in the sine so that neighbouring inputs land far apart. That amplification is also its weakness.

- **It uses the low bits of a float.** A 32-bit float has 24 bits of precision. Multiplying a value near 1 by 43,758 uses about 15 of them for the integer part. Near 40,000 a float steps by about 0.004, so the hash can return only about 256 distinct values, and its last bits come from the last bits of `sin`.
- **The last bits of `sin` are not specified exactly.** For large arguments the function must first reduce the angle, and hardware sine units trade accuracy for speed. Two GPUs or two drivers can return slightly different values, and the multiplication turns a last-bit difference into a visible one.
- **Compilers reorder arithmetic.** A float result depends on the order of operations. The wear hash multiplied four numbers whose product reached about 250,000, where a float steps by about 0.02. FXC and DXC multiplied in different orders, and the ceiling's water stains covered different spots.

I did not measure the structure that a sine-based hash can show, since the sine is periodic and the dot product linear. The reason for the change is the three points above. I had already pinned the multiplication order, but an AMD or Intel GPU, or a future driver, could still have moved my stains.

## How an integer hash works

On unsigned integers, addition, multiplication and shifts wrap around modulo 2 to the power 32 in both HLSL and C++, as the language rules define them, so a key gives the same bits on every compiler and GPU. A float's value depends on how it was computed. An integer's does not.

A good integer hash makes every output bit depend on every input bit, so that flipping one input bit flips about half of the output bits. This is called avalanche. Two building blocks achieve it. Multiplication by a large odd constant spreads each input bit upward into the higher bits and does nothing for the low ones. A shift and XOR (`x ^= x >> 16`) folds the high bits back down. Alternating the two a few times gives a hash. A linear congruential generator, `x * a + c`, uses multiplication alone, and its low bits repeat with a short period, so its output is not used directly.

I chose PCG3D, from "Hash Functions for GPU Rendering" by Jarzynski and Olano (2020), a paper that compares such hashes for shaders and recommends it. It takes three 32-bit words and returns three:

```hlsl
x = x * 1664525u + 1013904223u;   // the same for y and z: a linear congruential step
x += y * z; y += z * x; z += x * y;   // mix the three words into each other
x ^= x >> 16u; y ^= y >> 16u; z ^= z >> 16u;   // fold the high bits down
x += y * z; y += z * x; z += x * y;   // mix again
```

The first line gives each word a good spread in its high bits. The two mixing lines make each word depend on the other two, and the shift between them fixes the low bits. To get a number in [0, 1), I take the top 24 bits of a word and divide by 2 to the power 24. A float holds 24 bits exactly, so the result is exact and uniform over 16,777,216 values.

The key must be an integer too. A grid cell comes from `floor()`, which is already a whole number, so converting it is exact for the cell numbers I use. None of the keys comes out of a float computation.

![The path from a whole-number key to a float](/images/2026-10-30-integer-hash/hash-pipeline.svg "A whole-number key goes through PCG3D, and the top 24 bits of a word become a float in the range 0 to 1.")

## What I changed

The hash lives in one header that C++ and HLSL both include (the mechanism from [the shared-layout post](/posts/2026-10-29-shared-headers-and-bindings/)). The CPU copy of the rain strikes on leaves, which the foliage tests check, runs the same code. The clouds and the rain each had their own copy of PCG3D, and they now share this one with the same results.

The rivulets' keys were built from a float multiply-add and are now whole numbers: column, cell and which value. Film grain and both dither values come from one hash per pixel per frame, where before they came from three sine hashes.

The wear noise hashes eight grid corners for every pixel of every wall. With the full PCG3D there, the interiors' opaque pass was 0.04 to 0.06 ms slower, 1.5 to 4.5 percent, in every run. That noise now uses a lighter hash. It mixes the three coordinates with multiplications by large odd constants and XORs, then applies the finaliser of MurmurHash3. It needs 5 multiplications where PCG3D needs 7, and the cost is back inside the benchmark's noise. Rain, beads, the moon and grain stay on PCG3D because they hash far less often.

## What it looks like

Every stain, scuff, wet patch, ripple, rivulet, bead and leaf strike, as well as the moon's detail and the grain, is rolled again. They fall in new places, and how much of each there is stays the same. The old hash was already even, with a mean of 0.498 and a standard deviation of 0.289 against 0.5 and 0.289 for a perfectly even spread. Mean brightness and fine detail barely move:

| Scene | Mean brightness | Fine detail (deviation) | Pixel difference (mean / 255) |
|---|---|---|---|
| Hallway | 37.37 to 37.39 | 9.11 to 8.99 | 1.99 |
| Kitchen | 29.97 to 30.02 | 14.24 to 14.24 | 1.43 |
| Woods | 10.07 to 10.10 | 13.28 to 13.28 | 0.73 |
| Night woods | 13.20 to 13.14 | 13.41 to 13.44 | 1.83 |

Part of every difference is the new grain and dither pattern, a step up or down on each pixel. In the hallway's first pose, the dark streaks low on the left wall moved elsewhere, so that view is slightly cleaner.

![The kitchen before and after](/images/2026-10-30-integer-hash/kitchen-before-after.jpg "The kitchen before (left) and after (right). The enlarged region under each image is the sink basin, where the grime pattern differs.")

![The night woods before and after](/images/2026-10-30-integer-hash/woods_night-before-after.jpg "The night woods before (left) and after (right). The enlarged region under each image is wet ground with rain streaks.")

## A test that measured its own noise

The leaf pop test failed at 30 m and 40 m after the change, although nothing about the leaves had changed. The test decides which pixels are plants by comparing them with the background colour, and it took that colour from one pixel. That pixel carries the output's dither, and its one-step random difference moved the threshold for the whole image.

I confirmed this by putting the old dither back for one run, and the test passed again. The background is now each channel's median along the top row of the image. Measured that way, the old float-hash build fails the test too: the 30 m coverage gap is really 5 percent, not the 0.4 percent its limit had been tuned to. I measured the 30 m and 40 m coverage limits again (0.053 and 0.105, with limits of 0.071 and 0.131) and left a comment saying why.

## Results

Mean GPU milliseconds with temporal anti-aliasing on, before and after the integer hash: hallway 3.894 to 3.936, woods 8.350 to 8.341, night woods 8.832 to 8.884. All five scenes, with it on or off, are within noise, since a single run moves by 1 to 2 percent. The frame-spike walk had no spikes, with a 99th-percentile frame time of 10.39 ms in the woods and 11.77 ms in the night woods.

Every random-looking value in the shaders is now exact integer arithmetic, so a stain, a ripple or a raindrop lands in the same place on every compiler, and in principle on every GPU. All measurements come from one GPU, an RTX 4070, so that last guarantee rests on the arithmetic and not on tests with other hardware. The flashlight's flicker, computed on the CPU once a frame, still uses a sine hash. It runs on one machine, so it cannot disagree with itself.
