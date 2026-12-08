---
title: A hair engine, measured, lit from inside, simulated and drawn as strands
date: 2026-12-07
order: 1
summary: I plan and build Mara's hair as real strands that are fitted to the reference photographs by measurement, lit through their own depth, moved by guide hairs and thinned by distance.
tags: assets, animation, materials
cover: /images/2026-12-07-hair-engine/hallway-flashlight-strands.jpg
---

Mara's face had been fitted by measurement for several days (see [the face solve](/posts/2026-12-06-one-smooth-face-solve/)), and the face now held up in close-ups. The hair did not. I had a hair shader with Marschner fibre lobes that I described in [the first character post](/posts/2026-12-02-character-tool/), and a later pass had turned the cards into strands (see [the post on strands and cards](/posts/2026-12-02-face-fit-and-hair-strands/)). The result still looked like a helmet. I set two goals for the day: a hair engine that is detailed and moves well, and a face that looks lifelike. This post covers the hair. The face is in the next post.

The work is on the branch `characters/photoreal`. It is not merged to master and not pushed.

I built nothing in the first part of the day. I wrote a research report and two plans, so that I would know which part of the hair was wrong before tuning it.

## What the research changed

The research report covers strand rendering, hair physics, grooming, and published production systems. Its main finding was that the fibre shading and the triangle budget I already had are the same as in shipped games. A published talk on *Indiana Jones and the Great Circle* (Kulikov, SIGGRAPH 2025) describes about 65,000 strands per head in 1.6 to 2.4 ms on consoles. Mine drew 11,500 strands in 459,000 triangles. What I lacked was everything around the fibre:

| Gap | What it looked like |
|---|---|
| No real self-shadowing; a baked depth colour stood in for it | A flat mass, with no dark interior and no lit outer locks |
| One clump scale, few strands, no strays | A helmet with a hard hairline |
| No movement; the hair was bound rigidly to the head bone | Hair passed through the shoulders when the head turned |
| Strands existed only as ribbons baked into the glTF | Nothing could simulate, re-light or thin them |
| Strands stopped at 3 m and cards took over | A change of look at 3 m, because the cards did not match |
| The shape was fitted by eye | The crown was 14 to 22 mm low and an ear lobe was in front of the hair |

The plan has steps H0 to H9. Each has a number that must move, and I judge each one with a render through the same camera as a reference photograph. Every hair-from-photo tool I found is non-commercial, needs a commercial licence, or has no stated licence, so I build the methods from papers and talks, with no code copied.

![Mara in the hallway with the strand groom](/images/2026-12-07-hair-engine/hallway-flashlight-strands.jpg "The result of the day in the hallway with the flashlight: the groom is drawn as strands, with locks that part and the hairline in front of the forehead.")

## Measuring hair against the reference photographs

Hair is difficult to judge by eye because every picture of it looks plausible. For the face I had already solved a camera for each reference photograph, so a render of my model could be made through exactly the same view as the photograph. `hair_measure.py` uses that. It draws the built hair through each photograph's camera, with the body as a depth buffer so that hair behind a shoulder is hidden, and compares the two images on hair pixels only. It reports:

- **Outline gap.** From the midpoint between the pupils, a ray goes out every 2 degrees. I find where the photograph's hair ends along the ray and where my hair ends, and report the difference in millimetres. A positive value means my hair reaches further out. The mean shows whether the head is too narrow or too wide, and the RMS shows how uneven the outline is.
- **Cover and spill.** Cover is the share of the photograph's hair pixels that my hair also covers. Spill is the share of my hair pixels where the photograph has no hair.
- **Flow.** The direction the hair runs in each pixel, found with a bank of oriented filters and compared in degrees. A pixel counts only when one orientation clearly dominates; noise does not.
- **Hairline.** Two of the reference photographs show the hair pulled back, so I measure how far my strands' roots sit above or below the photograph's hairline.

The camera solve and the measures were built before any change to the hair, so every later step had a baseline. At the start of the run the front hairline was 12.0 mm above the photograph's and the three-quarter view's was 17.1 mm above. Spill was 0.16 to 0.29 across four views.

### The room the photographs leave for the hair

The outline measure also suggested a constraint. A photograph taken from the front shows where there is no hair, and that is information as useful as where there is. If a pixel in front of the body shows skin or wall, then no hair can occupy any point on that pixel's ray, in front of the body.

`hair_carve.py` applies this in three dimensions. It builds a grid of 5 mm cells around the head. A cell is refused when any hair-down photograph shows it in front of the body with no hair there, or when it lies inside the body. The cells that remain are the photographs' visual hull of the hair. The builder draws each grown strand into the hull: a path that leaves the allowed cells is drawn back in, with its length kept. Hair that had fallen down the front of a shoulder now goes behind it, where every photograph shows it.

![Front view, before and after the hull](/images/2026-12-07-hair-engine/hull-front-before-after.jpg "Front view. Left: the groom from the morning. Right: after the hull, with spill reduced and the hair colour fitted.")

Results of the hull and the colour fit, from the morning build to the final one:

| Measure | Before | After |
|---|---|---|
| Spill, front / profile / 50° side / three-quarter | 0.15 / 0.22 / 0.20 / 0.19 | 0.06 / 0.11 / 0.07 / 0.06 |
| Outline gap mean, front / profile | −3.4 / −4.0 mm | −2.4 / −1.3 mm |
| Outline gap mean, 50° side / three-quarter | −13.9 / −9.9 mm | −11.3 / −8.6 mm |

Spill fell by half or more in every view. The hull removed hair that was in the wrong place. It cannot add hair where there is too little, and the side outlines are still 9 to 11 mm narrower than the photographs. Moving the 97 hand guides into the hull changed nothing measurable, because the grown strands and not the guides were outside it, so I left that out.

The hair's colour was fitted the same way. It was darker than the photograph, and I first suspected that the baked light was too dark. Letting all light through raised the brightness only from 0.107 to 0.113, so the baked light was not the cause. A least-squares fit over four regions of the front photograph gave 2.5 times the old colour value. A fit over two small regions gave 3.5 times, and it made the whole head grey-brown, so I dropped it.

## Light inside the hair

> **Background: why hair needs self-shadowing.** A hair fibre is a transparent cylinder with a scaly surface. Light reflects from the outside, passes through, and reflects from the back. A head of hair is a volume of many thousands of these fibres. Light entering it is absorbed and scattered by each fibre it meets, so the outer locks are bright, the layers beneath are darker, and a lock underneath another one is almost black. Without this, every strand is lit as if it were alone in space, and a groom looks like a flat mass of the same brightness everywhere.
>
> The usual ways to get it in real time are:
>
> - **Deep opacity maps.** The hair is rendered from the light, and for each pixel the engine stores how much hair lies in front of several depth layers. At shading time a strand looks up how many layers of hair are above it. This needs a raster pass for every light that casts hair shadows.
> - **A density volume.** The hair is voxelised into a grid, and a shader marches a ray through it toward each light. This works for any light but needs a large grid to keep detail.
> - **Baked visibility.** The light that reaches each hair vertex from each direction is computed offline and stored with the vertex. At runtime the shader evaluates it for any number of lights at the cost of one line.

The *Indiana Jones* talk compared these and shipped the third. Deep opacity maps cost a pass per light, and a ray march through a volume lost detail and was slow. I took the same choice for Mara. She is one character, and her hair is at rest most of the time, so a bake at import suits her. The flashlight is the main light in the game and it needs no extra pass.

### How the bake works

At import the engine builds a density grid of the groom, in cells of 4 mm. The extinction of a cloud of thin fibres is given by:

```text
extinction per metre = (pi / 4) * L * d / V
```

where L is the total length of the fibres in the volume V and d is their diameter. L times d is the area of the strand ribbons, which the engine builds at the width of the hairs they stand for, so it reads the area straight from the mesh. The body is added to the grid as solid cells.

For every cell that holds hair, or touches one that does, the bake marches rays out of the grid in 48 directions spread over a sphere (a Fibonacci spiral). Each ray adds up the extinction of the cells it crosses, up to a cap, and a ray that enters a solid cell ends at the cap. That gives an optical depth for each direction. The bake fits it with a mean and a lean:

```text
depth(w) = mean + dot(lean, w)
light let through = exp(-max(0, depth(w)))
```

This is an L1 spherical harmonic: one number for the average and three for the tilt toward a direction. It is exact enough for a smooth head of hair. A fifth number, the ambient term, is the average of exp(-depth) over all directions. I store it separately because exp of the average depth would understate the light from all around.

Each hair vertex takes the values of its cell, and they are packed into two floats in the vertex colour (12 bits each for mean and ambient, 8 bits for each component of the lean). In the shader the light let through for a light in direction l is the single line above. It works for the flashlight, the lamps and the probes without further cost.

![Diagram of the baked visibility](/images/2026-12-07-hair-engine/baked-visibility.svg "A hair vertex sees the sky through paths of different length. The bake keeps the optical depth per direction as a mean and a lean.")

The baked light replaces two stand-ins: the baked "depth" colour and the shadow maps' self-shadow. The shadow maps would count the hair and head a second time, so for a groom the shadow lookup is moved 0.4 m nearer to the light, past the character. Only objects further off still shade the hair. Strands still cast into the shadow maps, so the hair casts a soft shadow onto the forehead and the shoulders.

### Multiple scattering

The baked term says how much light arrives. Multiple scattering says what dark hair does with it. Light that bounces between fibres makes dark hair look soft and gives it colour in the shade. I follow the approach of Karis (SIGGRAPH 2016): a wrapped diffuse term around the strand, tinted by the hair colour, more deeply the more hair the light has crossed. I changed one thing. Karis uses the square root of the colour as the albedo, which lit my dark-brown hair (0.032) at six times its colour and made it a flat grey-brown that hid the highlights. I treat the albedo as a series of bounces that each keep 0.8 of the colour, which sums to c divided by (1 − 0.8c).

## Hair that moves

The hair was bound to the head bone. When the head turned, the hair turned with it as a solid shape, and it passed through the shoulders. Games solve this by simulating a small set of guide strands and letting the rest follow them. I do the same.

### Guides and interpolation

At import the engine picks 256 guide strands from the groom. The pick is farthest-first: each new guide is the strand least like the ones already picked, where unlikeness is measured by where a strand starts and, with a quarter of the weight, where it ends. The guides therefore cover the scalp and the directions hair leaves it in. Each guide is resampled to 12 points at even steps.

Every other hair vertex is bound to the two guides most like its strand. Each row of the strand takes the matching points on those guides, with weights. The bound vertices follow the guide points through the skinning that the renderer already does: each guide point is one more matrix in the object's skinning palette. With the simulation off, each entry is the matrix of its joint, so the picture is the rigid groom again. The renderer needed no new path for this.

### The solver

The solver is the one games ship for guides, written from the published methods. It runs on the CPU in explicit steps of up to 120 per second and works on points, not on the strands' triangles:

- **No stretch.** A point is kept at its rest distance from the one before it (Follow the Leader, Müller and others, 2012), with the velocity correction that method needs.
- **A spring to the groom.** Each point is pulled toward its groomed place, with a spring of 40 rad/s at the root and 5 rad/s at the tip. The groom holds its style and the tip swings.
- **Gravity as a change.** The groom is taken as the shape that already balances gravity. Only the change in which way is down, as the head tilts, pulls on it, so the hair does not sag when the simulation starts.
- **The body as distance fields.** The head, and the shoulders and body, are stored as signed distance fields in 1 cm cells, kept within 6 cm of the surface. A point inside a field is pushed out along its gradient, and a small contact friction stops hair that presses on a shoulder from sliding.
- **Hair against hair.** A grid of 3 cm cells averages the velocity of the points in each cell, and each point takes a share of it, so neighbouring locks move together.
- **Air.** A drag of 2 per second moves hair toward the air's speed, and wind comes in through the same term, with each guide meeting a gust slightly differently.
- **Rest.** When every point is within 8 mm per second of its goal for 30 frames, the solver sleeps and costs nothing. A root that moves more than 0.5 m in a frame, such as a camera cut, resets the groom.

A 40 degree head turn swings the hair up to 16.7 cm from the groom, strands stretch by less than 0.001 percent, and a 6 m/s gust moves it 106 mm in 20 frames before it settles again. The solver cost 0.65 ms a frame while the hair moved. Splitting the guides over two threads (each guide's steps touch only its own points) brought that to 0.49 ms, which meets the 0.5 ms mark in the plan.

Short hairs at the hairline do not take part: that fix is covered in the next post.

## Strands drawn from a curve file

The builder used to write strands as ribbons inside the glTF. A simulation, a bake and a level-of-detail scheme all need the curves, so the builder now writes them to `mara.strands.bin` and the engine builds the ribbons at import: a pair of vertices per point, at the strand's radius, tapering by 0.6 toward the tip. Mara's files fell from 119 MB to 25 MB plus 7 MB, while the strand count doubled from 11,500 to 23,431.

Two findings from the first renders:

- The blotchy "brush strokes" on the side of the head came from the hair cards and not from the strands. That is why I removed the cards altogether.
- Strands alone looked thin. The cause is arithmetic. A head has about 100,000 hairs, I draw 23,431, and each strand was one hair wide. Each strand is now as wide as the hairs it stands for, 4.27 hairs here, as Unreal's coverage scale does for thinned grooms.

![Three-quarter close-up, before and after strands](/images/2026-12-07-hair-engine/three-quarter-close-before-after.jpg "Three-quarter close-up. Left: the groom at the start of the day. Right: strands with baked self-shadowing.")

### One level of detail, near and far

The cards took over at 3 m, and their shape did not match the strands: a bump at the crown and wider sides. I removed them. The strands are now drawn at every distance.

The strands are stored in the order they thin out, so a prefix of the index buffer is always an even sample of the head. Each pass draws only the first share of the buffer. Before, thinned strands were collapsed in the vertex shader but were still processed, which saved nothing. The share falls with the square of the distance down to one class in 64, and each kept strand widens to cover the ones dropped. A shadow face draws at most half the camera's share, less with distance, because the groom's own shading is baked and its shadow map only carries the soft shadow on the face and body.

![Hair at 4.8 m, cards and strands](/images/2026-12-07-hair-engine/far-5m-cards-then-strands.jpg "Mara at 4.8 m through a long lens. Left: the old cards. Right: the strands themselves.")

I also checked for flicker, because strands thinner than a pixel can shimmer in motion. `Measure-Flicker.ps1` counts the share of pixels whose change reverses from frame to frame over 12 frames at 1440p.

| Shot | Flicker, middle / bottom third |
|---|---|
| Still camera, close | 0.07 % / 0.02 % |
| Moving in at 0.3 m/s, close | 0.46 % / 0.28 % |
| Moving in at 0.5 m/s, 6 m | 0.02 % / 0.02 % |

These numbers are small, so I decided against building a compute rasterizer for strands. Newer games draw strands with their own rasterizer, and it is the largest item on my list, but nothing here shows that ribbons are the limit. The decision is recorded in the plan as a gate that I can reopen.

## Smaller fixes

- **White brows.** Under the rim light the brows went white, because brow and lash hairs took light from behind the skin they grow on. They now take no light from below their surface's horizon.
- **Strands that jumped through the body.** About 1,900 of the 23,431 strands had one segment 4 to 19 cm long, where a path crossed the neck or a shoulder and neighbouring points were pushed to opposite sides. One of the guides lay on such a strand and never came to rest. A grown path now ends at its first jump (1,400 paths). Holding each point within a step of the last was tried first, and those strands slid out sideways over the shoulders. The `asset_info` tool now reports how deep guide points lie under the skin; it read 52 mm for that neck strand and reads 2.4 mm now.
- **Hair controls.** The Animator has four hair fields (`hairMoves`, `hairStiffness`, `hairDrag`, `hairFriction`), and scripts get `Entity.Hair` with `Gust`, `Stiffness`, `Moves`, `Reset` and `AtRest`.

## Cost

I measure the character with `Measure-CharacterCost.ps1` as the median GPU difference with and without Mara at 1440p.

| View | Start of day (11,500 strands, cards past 3 m) | Now (23,431 strands everywhere) | Budget |
|---|---|---|---|
| Close | 1.82 ms | 1.94 ms | 2.5 ms |
| 3 m | 0.76 ms | 0.57 ms | 0.6 ms |
| 6 m | 0.52 ms | 0.47 ms | 0.6 ms |

Drawing twice the strands without the prefix draw cost 2.57 ms close and 0.56 ms at 3 m, so the prefix draw is what keeps the close view under budget. The simulation costs nothing at rest. All 132 engine tests and 332 Python tool tests pass in Release.

![Mara at 3 m in the hallway](/images/2026-12-07-hair-engine/hallway-3m.jpg "At 3 m in the hallway with the flashlight, the groom drawn as thinned strands plus the cards that were still in the build at that point.")

## Open issues

- The side outlines are 9 to 11 mm narrower than the reference photographs, and the model covers 60 to 70 percent of the photographs' hair. The hull removes hair that is wrong but adds none where it is missing, such as the far side's forward sweep.
- The scalp shows at the part as a stepped edge, and the hairline is still 5 to 9 mm above the photographs'.

Later the same day I added more hair tools and fixed two bugs in where roots are placed (see [the post on hair tools and root bugs](/posts/2026-12-07-hair-tools-and-root-bugs/)).
