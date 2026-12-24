---
title: Real-time hair: strands, baked self-shadowing and guide physics
date: 2026-12-07
order: 1
summary: Mara's hair as 23,431 strands lit by a baked density grid, moved by 256 simulated guides and thinned by distance, for 1.94 ms at close range.
topics: hair
cover: /images/2026-12-07-hair-engine/hallway-flashlight-strands.jpg
---

Mara's face had been fitted by measurement for several days (see [the face solve](/posts/2026-12-06-one-smooth-face-solve/)), and it held up in close-ups. Her hair did not. It had a fibre shader and had been turned from cards into strands, and it still looked like a helmet: one flat brightness, a hard hairline, and a rigid shape that passed through the shoulders when the head turned.

Before building anything I wrote a research report on strand rendering, hair physics and published production systems. Its main finding was that my fibre shading and my triangle budget already matched shipped games. A published talk on *Indiana Jones and the Great Circle* describes about 65,000 strands per head in 1.6 to 2.4 ms on consoles, and mine drew 11,500 strands in 459,000 triangles. What I lacked was everything around the fibre, and this post covers the three pieces that mattered most: light inside the hair, hair that moves, and strands that are drawn at every distance.

> **In short**
>
> - **Goal:** hair that is lit through its own depth, moves with the head, and stays within a close-up budget of 2.5 ms.
> - **Approach:** bake how much light reaches each strand vertex, simulate 256 guide strands and bind the rest to them, and draw a thinned prefix of the strands by distance.
> - **What worked:** baked visibility instead of a per-light shadow pass, and storing strands as curves so the engine can bake, simulate and thin them.
> - **What did not:** a rasteriser for strands was dropped because measured flicker was already low, and a first pass at holding points near their neighbours slid strands off the shoulders.
> - **Result:** 23,431 strands at every distance, 1.94 ms close up, 0.57 ms at 3 m and 0.47 ms at 6 m, with the simulation costing 0.49 ms while the hair moves.

![Mara in the hallway with the strand groom](/images/2026-12-07-hair-engine/hallway-flashlight-strands.jpg "Mara in the hallway with the flashlight: the groom is drawn as strands, with locks that part and a hairline in front of the forehead.")

## Strands as curves

The builder used to write strands as ribbons inside the glTF file. A simulation, a bake and a level-of-detail scheme all need the curves themselves, so the builder now writes them to a separate strand file and the engine builds the ribbons at import: a pair of vertices per point, at the strand's radius, tapering by 0.6 toward the tip. Mara's files fell from 119 MB to 25 MB plus 7 MB while the strand count doubled, from 11,500 to 23,431.

The blotchy brush strokes on the side of the head came from the hair cards and not from the strands, so I removed the cards. Strands alone looked thin, which was arithmetic: a head has about 100,000 hairs, I draw 23,431, and each strand was one hair wide. Each strand is now as wide as the hairs it stands for, 4.27 hairs here, as the coverage scale in Unreal does for thinned grooms.

![Three-quarter close-up, before and after strands](/images/2026-12-07-hair-engine/three-quarter-close-before-after.jpg "Three-quarter close-up. Left: the groom at the start of the day. Right: strands with baked self-shadowing.")

## Light inside the hair

> **Background: why hair needs self-shadowing.** A hair fibre is a transparent cylinder with a scaly surface. Light reflects from the outside, passes through, and reflects from the back. A head of hair is a volume of thousands of these fibres, and light entering it is absorbed and scattered by each one it meets. The outer locks are bright, the layers beneath are darker, and a lock under another lock is almost black. Without this, every strand is lit as if it were alone in space and the groom looks like a flat mass.
>
> There are three usual real-time answers. Deep opacity maps render the hair from the light and store how much hair lies in front of several depth layers, which costs a raster pass for every light. A density volume voxelises the hair and marches a ray through it toward each light, which works for any light but needs a large grid for detail. Baked visibility computes offline the light that reaches each hair vertex from each direction and stores it with the vertex, so at runtime any number of lights cost one line of shader.

The *Indiana Jones* talk compared these and shipped the third, and I made the same choice. Mara is one character whose hair is at rest most of the time, and the flashlight is the main light in the game. A bake at import suits her, and the flashlight needs no extra pass.

### How the bake works

At import the engine builds a density grid of the groom in cells of 4 mm. The extinction of a cloud of thin fibres is

```text
extinction per metre = (pi / 4) * L * d / V
```

where L is the total fibre length in the volume V and d is the fibre diameter. L times d is the area of the strand ribbons, which the engine builds at the width of the hairs they stand for, so it reads the area straight from the mesh. The body enters the grid as solid cells.

For every cell that holds hair, or touches one that does, the bake marches rays out of the grid in 48 directions spread over a sphere. Each ray adds up the extinction of the cells it crosses up to a cap, and a ray that enters a solid cell ends at the cap. That gives an optical depth for every direction, which the bake fits with a mean and a lean:

```text
depth(w) = mean + dot(lean, w)
light let through = exp(-max(0, depth(w)))
```

This is a first-order spherical harmonic: one number for the average and three for the tilt toward a direction. It is exact enough for a smooth head of hair. A fifth number, the ambient term, is the average of exp(−depth) over all directions. I store it separately because the exponential of the average depth would understate the light from all around.

Each hair vertex takes the values of its cell, packed into two floats of vertex colour. In the shader, the light let through for a light in direction l is the single line above, for the flashlight, the lamps and the probes alike.

![Diagram of the baked visibility](/images/2026-12-07-hair-engine/baked-visibility.svg "A hair vertex sees the sky through paths of different length. The bake keeps the optical depth per direction as a mean and a lean.")

The baked light replaces two stand-ins, a baked depth colour and the shadow maps' self-shadow. Shadow maps would count the hair and head a second time, so for a groom the shadow lookup is moved 0.4 m nearer the light, past the character. Strands still cast into the shadow maps, so the hair puts a soft shadow on the forehead and shoulders.

Multiple scattering, light bouncing between fibres, is what makes dark hair look soft and gives it colour in the shade. I follow Karis's approach from SIGGRAPH 2016, a wrapped diffuse term tinted by the hair colour, with one change. Karis uses the square root of the colour as the albedo, which lit my dark-brown hair (0.032) at six times its colour and made it a flat grey-brown that hid the highlights. I treat the albedo as a series of bounces that each keep 0.8 of the colour, which sums to c divided by (1 − 0.8c).

## Hair that moves

The hair had been bound to the head bone, so it turned as a solid shape. Games solve this by simulating a small set of guide strands and letting the rest follow them, and I do the same.

At import the engine picks 256 guide strands, farthest first: each new guide is the strand least like those already picked, judged by where a strand starts and, with a quarter of the weight, where it ends. The guides cover the scalp and the directions hair leaves it in. Each is resampled to 12 points at even steps. Every other vertex is bound to the two most similar guides, and follows them through the skinning the renderer already does, since each guide point is one more matrix in the skinning palette. With the simulation off, each entry is the matrix of its joint and the picture is the rigid groom, so the renderer needed no new path.

The solver is the kind games ship for guides, written from published methods. It runs on the CPU in explicit steps of up to 120 per second on points and not on triangles:

- **No stretch.** A point is kept at its rest distance from the one before it, a method known as Follow the Leader.
- **A spring to the groom.** Each point is pulled toward its groomed place, with a spring of 40 rad/s at the root and 5 rad/s at the tip, so the groom holds its style and the tip swings.
- **Gravity as a change.** The groom is taken as the shape that already balances gravity. Only the change in which way is down, as the head tilts, pulls on it, so the hair does not sag at the start.
- **The body as distance fields.** The head and the shoulders are signed distance fields in 1 cm cells. A point inside is pushed out along the gradient, and a small contact friction stops hair resting on a shoulder from sliding.
- **Hair against hair.** A grid of 3 cm cells averages the velocity of the points in each cell, so neighbouring locks move together.

A 40° head turn swings the hair up to 16.7 cm from the groom, strands stretch by less than 0.001 percent, and a 6 m/s gust moves it 106 mm in 20 frames before it settles. The solver cost 0.65 ms a frame while the hair moved, and 0.49 ms with the guides split over two threads. At rest it sleeps and costs nothing.

About 1,900 of the 23,431 strands had a segment 4 to 19 cm long, where a path crossed the neck or a shoulder and neighbouring points were pushed to opposite sides. One guide lay on such a strand and never came to rest. A grown path now ends at its first jump. Holding each point within a step of the last was tried first, and those strands slid out sideways over the shoulders.

## One level of detail, near and far

The cards had taken over at 3 m, and their shape did not match the strands: a bump at the crown and wider sides. Strands are now drawn at every distance. They are stored in the order in which they thin out, so a prefix of the index buffer is always an even sample of the head, and each pass draws only the first share of the buffer. Before, thinned strands were collapsed in the vertex shader but still processed, which saved nothing. The share falls with the square of the distance down to one strand in 64, and each kept strand widens to cover those dropped. A shadow face draws at most half the camera's share.

![Hair at 4.8 m, cards and strands](/images/2026-12-07-hair-engine/far-5m-cards-then-strands.jpg "Mara at 4.8 m through a long lens. Left: the old cards. Right: the strands themselves.")

Strands thinner than a pixel can shimmer in motion, so I counted the share of pixels whose change reverses from frame to frame over 12 frames at 1440p. Standing still close up it was 0.07 percent, moving in at 0.3 m/s close up it was 0.46 percent at most, and at 0.5 m/s from 6 m it was 0.02 percent. These numbers are small, so I did not build a rasteriser for strands, which newer games use. Nothing here shows that ribbons are the limit.

## Cost

I measured the character as the median GPU difference with and without Mara at 1440p:

| View | Start (11,500 strands, cards past 3 m) | Now (23,431 strands everywhere) | Budget |
|---|---|---|---|
| Close | 1.82 ms | 1.94 ms | 2.5 ms |
| 3 m | 0.76 ms | 0.57 ms | 0.6 ms |
| 6 m | 0.52 ms | 0.47 ms | 0.6 ms |

Drawing twice the strands without the prefix draw cost 2.57 ms close up and 0.56 ms at 3 m, so the prefix draw is what keeps the close view under budget.

![Mara at 3 m in the hallway](/images/2026-12-07-hair-engine/hallway-3m.jpg "At 3 m in the hallway with the flashlight: the groom drawn as thinned strands, plus the cards that were still in the build at that point.")

## Limits

The hair is now lit through its own depth, moves with the head and costs less at 3 m than before, but its shape is still a matter of grooming. The side outlines are 9 to 11 mm narrower than the reference photographs, the scalp shows at the part as a stepped edge, and the hairline sits 5 to 9 mm above the photographs'. [The next post](/posts/2026-12-07-hair-tools-and-root-bugs/) is about the tools I built to find what was wrong with the groom itself.
