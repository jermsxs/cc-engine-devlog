---
title: Block-compressed textures, Toksvig roughness and a look meter
date: 2026-09-29
order: 1
summary: Textures cut to a sixth of their memory by my own BC encoders, distant bumps tamed with Toksvig roughness, and image statistics that measure the look.
topics: materials, performance
cover: /images/2026-09-29-compression-and-reference/bench-after-look.jpg
---

The renderer now had shadows, ambient occlusion, reflections, anti-aliasing, fog and a full camera chain, all inside its time budget. Two problems were left. Texture memory was heavy, and I could not say whether the hallway looked like Resident Evil 7 except by judging it by eye. This post covers block-compressed textures, a fix for distant bumpy surfaces that keep glints they should not have, and tools that turn "does it look right" into numbers.

> **In short**
>
> - **Goal:** less texture memory and bandwidth, no flickering glints in the distance, and a measurable way to compare the picture with the visual reference.
> - **Approach:** my own BC1, BC3, BC4 and BC5 encoders, roughness that widens in each mip level according to the bumps it hides, and a library that reports brightness and colour statistics of any frame.
> - **What worked:** a sixth of the texture memory for under 12 of 255 levels of difference anywhere, and a regraded look whose median, dark end and saturation sit on the reference.
> - **What did not:** my own colour grade from the day before had made the darks green and nearly black, and BC1's four colours per block band on smooth dark plaster.
> - **Result:** material textures fell from 134.0 MB to 22.6 MB, and the scene pass got up to 9% faster.

![The six benchmark poses after the look pass](/images/2026-09-29-compression-and-reference/bench-after-look.jpg "The six benchmark poses after the look pass: warm olive plaster and brightness in the reference's range, with the lamps still pooling light.")

## How block compression works

Every material texture was stored on the GPU as 8-bit RGBA, four bytes per pixel. A 2048 × 2048 map with its mip levels, the chain of half-size copies used for distant surfaces, takes about 21 MB, and the demo loaded 134 MB of them. A smaller texture also means less memory bandwidth, because every frame the GPU reads those bytes.

A general codec such as PNG does not help, because the GPU must read any texel at any time without decoding a whole image. The BC family (block compression, also called DXT or S3TC) solves that with a fixed layout. The image is cut into 4 × 4 blocks, and every block takes the same number of bytes, 8 or 16. To read a texel the hardware finds the block by dividing the coordinates by four, decodes only that block and returns the colour.

BC1 stores opaque colour in 8 bytes per block, which is 4 bits per pixel against 32. The block holds two *endpoint* colours, each a 16-bit value with 5 bits for red, 6 for green and 5 for blue. The hardware builds a four-colour palette on the line between them: the two endpoints, one third of the way along and two thirds. Each of the 16 pixels stores a 2-bit index into that palette.

![A 4 by 4 block, its palette on a line through colour space, and the sixteen indices](/images/2026-09-29-compression-and-reference/bc1-block.svg "BC1 in one block: two stored endpoints, two interpolated palette colours and sixteen 2-bit indices.")

This works for surfaces because the pixels of a small patch of plaster or wood usually lie near a line in colour space, from a darker to a lighter shade of one colour. It fails when a block holds two unrelated colours, such as a red edge beside a green one. Its endpoints are also coarse, which matters for dark, smooth gradients.

The other formats follow the same idea. BC4 stores one channel with two 8-bit endpoints and a 3-bit index per pixel, 8 bytes per block. BC5 is two BC4 blocks that store the x and y of a normal map independently, and the shader rebuilds `z = sqrt(1 − x² − y²)` because a normal has length one. BC3 adds a BC4 alpha block to a BC1 colour block.

## Writing the encoders

The hardware defines how a block is decoded. How an encoder chooses endpoints and indices is up to the author, and that choice decides the quality. I wrote all four encoders from scratch and run them on every CPU core.

For BC1 the encoder works through each block like this:

1. If all 16 pixels are identical, a table gives the best pair of 5-6-5 endpoints for each 8-bit value, so flat areas decode almost exactly.
2. Otherwise it finds the *principal axis*, the direction in which the block's colours vary most, from the mean and covariance by eight rounds of power iteration, and projects every pixel onto it. The extreme projections give a first guess for the endpoints.
3. It assigns each pixel to the nearest of the four palette colours. For those indices the best endpoints are the solution of a small least-squares problem, so it solves for them and keeps the new pair if the error after rounding is lower. This repeats up to two times.

BC4 cannot afford a search of all 65,536 endpoint pairs per block, so the encoder tries 25 pairs around the block's minimum and maximum in the eight-value mode and 9 in the six-value mode, and keeps the lowest error.

The cooking step chooses the format from what a texture is for: colour is BC1, or BC3 with transparency; normal maps are BC5; glTF roughness-and-metal maps are BC5, or BC4 when they are a single grey channel, as the wood and plaster roughness maps are; occlusion is BC4. Mip levels are built before compression, with colour averaged in linear light and normals averaged as vectors and renormalised.

Quality is peak signal-to-noise ratio; 40 dB is an RMS error of about 2.5 levels out of 255, invisible in these textures.

| Demo map | Format | Quality |
|---|---|---|
| Plaster roughness | BC4 | 51.8 dB |
| Wood normals | BC5 | 46.8 dB |
| Wood colour | BC1 | 43.8 dB |
| Plaster colour | BC1 | 40.5 dB |

| | Before | After |
|---|---|---|
| Material textures | 134.0 MB | 22.6 MB |
| Process video memory | 472 MB | 360 MB |
| GPU scene pass | 1.39–1.62 ms | 1.39–1.56 ms |

Texture memory fell to a sixth, and the scene pass is up to 9% faster because the same texels are a sixth of the bytes to fetch. Against the same build with compression off, frames differ by an average of 0.04 to 0.17 levels out of 255, and no pixel by more than 12.

![The wood floor's highlights at 3 times zoom, uncompressed and compressed](/images/2026-09-29-compression-and-reference/floor-rgba-vs-bc.jpg "The largest difference anywhere: the floor's highlights at 3x zoom. Left: uncompressed. Right: compressed. The same streaks, with a few speckles moved.")

The plaster colour at 40.5 dB was the weak spot. BC1 gives a block only four colours, so a dark, smooth surface such as the house's plaster shows visible bands. A BC7 encoder added afterwards, with 16 bytes per block and 16 levels per pixel in its mode 6, took the plaster from 40.5 dB to 51.4 dB at twice the colour memory.

## Distant bumps and Toksvig roughness

A surface far from the camera uses a small mip, where one texel stands for many texels of the full-size map. For colour, averaging is right. For normals it is not. A normal map is a field of tiny bumps whose normals point in different directions, and their average is one nearly flat normal, as if the patch were smooth. The bumps still exist at their true size, only too small to resolve.

That matters for specular light. A glossy surface with many tiny bumps scatters a highlight over a wide range of angles, while a smooth one keeps it narrow and bright. If the mip averages the bumps away and the roughness stays the same, the distant floor reflects like a mirror and shows small bright glints that flicker as the camera moves.

The length of the averaged normal measures how much the normals disagreed. If they all point one way, the average of unit vectors still has length 1. If they scatter, it is shorter. Toksvig's method uses that shrinkage to raise the roughness of the mip, so the variation the averaging removed returns as a wider highlight. I use the form of Neubelt and Pettineo (2013), which treats the normals under a texel as a von Mises–Fisher distribution, the spherical analogue of a Gaussian. With `r` the length of the average normal, the concentration is approximately `κ = (3r − r³) / (1 − r²)`, and the highlight lobe widens by the spread of the normals:

```
alpha'² = alpha² + 2 / κ        (alpha = roughness²)
```

For a base roughness of 0.3, an average length of 0.999 gives 0.32, 0.99 gives 0.41, 0.95 gives 0.57 and 0.9 gives 0.67. Toksvig changes one scalar per mip texel in the roughness map and leaves the shader alone, which is enough for this floor and plaster.

The cook reads a material's normal map together with its roughness map, averages the unit normals in 2 × 2 groups down the chain without renormalising, and widens each roughness mip by the formula. Mip 0 is unchanged and roughness only ever widens.

![Plaster at a grazing angle near a lamp, without and with Toksvig](/images/2026-09-29-compression-and-reference/plaster-toksvig.jpg "Toksvig at 3x zoom. Left: without it, bright single-texel glints. Right: with it, the glints become a soft sheen and the colour detail is unchanged.")

## Measuring the look

I have a reference frame: a narrow hallway lit by one warm sconce, mostly dark, with lit yellow-olive plaster, a light-grey door frame and a warm brown wood floor. To compare against it with numbers, I wrote a small library that reports, for any image:

- **Brightness:** the mean, the median, the 5th and 95th percentiles and a 32-bin histogram, on luma, `0.2126 R + 0.7152 G + 0.0722 B` of display values.
- **Colour:** the mean saturation and, for the ceiling, middle and floor thirds of the frame, brightness, saturation and average hue.

The reference is a very dark frame. Half its pixels are below about 5% brightness (median 0.052), and the 95th percentile of 0.433 is where the lamp-lit plaster sits. It is muted, with a saturation of 0.29, and warm: a hue of about 59 degrees at the top, 52 in the middle and 42 at the floor.

An editor tool renders the current view and puts it beside the reference with both sets of statistics and their differences. The 56 render settings that shape the image can be saved as a preset, and the Look panel groups them by purpose, with a snapshot to flip between before and after.

The first comparison showed large gaps. In the mid-tones the hallway was about three times too dark and twice as saturated as the reference, and the floor was green, with a hue of 96 to 138 degrees where the reference has 42. Swapping in the neutral colour table alone moved every third of the frame to between 36 and 54 degrees and doubled the median brightness. The cause was the `re7_hallway` grade I had built the day before, which added fixed colour offsets such as subtracting 0.02 from red in the shadows. The hallway's typical display values are about 0.03, so that removed two thirds of the red. A fixed offset is large against dark values and small against bright ones, so in a scene this dark it turned the darks green and pushed them to black.

I reworked the grade to desaturate more, keeping 40% of the colour in shadows and 60% in highlights, to use a multiplicative olive lean that scales with brightness, and to send only the bottom 0.4% to black. Exposure compensation moved from −3.3 to −2.5 EV, the older tint from 0.52 to 0.25, and bloom from 0.38 to 0.5, because the reference's bulb has a larger glow.

| | Median | 5th pct | 95th pct | Saturation | Floor hue |
|---|---|---|---|---|---|
| Reference | 0.052 | 0.008 | 0.433 | 0.29 | 42° |
| Before | 0.009–0.019 | 0.000–0.002 | 0.11–0.27 | 0.54–0.63 | 96–138° |
| After | 0.046–0.063 | 0.007–0.012 | 0.22–0.45 | 0.30–0.33 | 48–56° |

The ranges cover the six benchmark poses.

![The six benchmark poses before the look pass](/images/2026-09-29-compression-and-reference/bench-before-look.jpg "Before: dark, and green in the shadows.")

## Results

Median, dark end, saturation and hue now sit on the reference. The bright end is still lower at most poses, because the reference is filled by a lit wall, a pale door frame and a lit floor while most of my views are a long dark corridor. That is a content gap and not a camera-setting one. Lighter plaster, broader pools of light and furniture would close it, and exposure cannot.

Over the whole graphics block the GPU frame fell by about a third, from 2.75–3.45 ms at the first 1440p benchmark to 1.83–1.94 ms, in a Debug build on an RTX 4070. Scaling each pass to a card with roughly 45% of that shader throughput and 70% of that memory bandwidth, the budget target, gives an estimated 4 to 4.5 ms against an 11 ms budget.
