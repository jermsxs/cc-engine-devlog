---
title: Matching skin to photographs by rendering, and a cached builder
date: 2026-12-11
order: 1
summary: Mara's skin is matched to the reference photographs by drawing her in the engine; her eyes, teeth and body come from published measures.
topics: faces, materials
cover: /images/2026-12-11-the-measured-human/before-after-committed.jpg
---

Mara, my character, passed every face measure I had written for her and still looked like a doll. Only her hair looked real. Her outline and landmarks were already within about a millimetre of the reference photographs, so shape was no longer the problem. Her skin, eyes and mouth were made from noise and guesses.

This post covers three changes: matching her skin to the photographs by drawing her in the engine, building her eyes, teeth, nails and body from published measurements, and rebuilding the character builder as small cached stages so that one changed setting does not cost a full rebuild.

The pictures here show the head with painted skin maps. The version matched to photographs is closer to the references than these pictures show.

> **In short**
>
> - **Goal:** make her skin and face parts measured, not guessed.
> - **Approach:** draw her under the photograph's camera and light, and correct her skin by the difference; take part sizes from published norms stored as data; split the builder into stages with cache keys.
> - **What worked:** the draw-and-compare loop, moving creases instead of painting them, and a build cache proven identical to a plain build.
> - **What did not:** moving lips and chin from a landmark detector, and fusing all photographs, which I did not apply.
> - **Result:** colour rounds converge to 0.019, 0.026 and 0.038 stops in red, green and blue, and a repeat build takes 31 s against 265 to 300 s.

![Mara before the work and the finished build after it, in the same camera](/images/2026-12-11-the-measured-human/before-after-committed.jpg "Left: the start of this work. Right: the build after it, in the same camera, with painted maps.")

## Analysis by synthesis

A photograph measures skin, but it mixes the skin's colour, the room's light, the camera's response and the surface's shine. If I paint a map directly from a photograph, that photograph's light and shadows are painted in. The skin then looks right from that direction and wrong from every other, because the engine adds its own light on top. Solving each factor separately needs a model of skin scatter, of the lids shading their own edges and of the lamp, and each model has its own error.

> **Background: analysis by synthesis.** Instead of inverting image formation with a model, I run it forward. The renderer draws the current guess under the photograph's camera and light. The difference between that picture and the photograph says what is wrong with the guess, and the guess is corrected by it. Whatever the renderer does to colour is inside the picture, so no separate model is needed. The loop repeats until the pictures agree. Its limit is that the renderer must be able to draw what the photograph shows. Where it cannot, the loop corrects the map for an error that belongs somewhere else.

The loop needs the photograph's camera and light first. I solve the camera, its position, rotation and focal length, from 478 face landmarks that a detector finds, fitted by least squares against the same points on Mara's mesh. One front photograph fixes head turn and size well and distance poorly, since a longer lens from further away draws nearly the same picture. So the distance comes from the perspective in points that have depth, with a weak prior. For the main portrait her landmarks land within 0.68 mm of the detected ones on average, worst 1.6 mm, and her outline agrees within about 1 mm on every row from cheekbones to jaw. The lamp is a known input stored with the camera.

Four things are then corrected, in this order because each reads the ones before: relief, where the photograph's fine light and dark structure becomes height in the normal map; shine, with roughness and reflection strength fitted from pictures of shine alone; the iris texture from the close photograph; and colour. Each colour round draws her, removes the shine from both pictures, and multiplies the skin colour by what is left between them, changing the logarithm of a colour by at most 1.1. The rounds converge to 0.019, 0.026 and 0.038 stops in red, green and blue, and the iris rings land within 0.2 stops.

![The matching loop](/images/2026-12-11-the-measured-human/synthesis-loop.svg "One colour round: draw her, remove the shine from both pictures, compare, and correct the skin colour by the difference.")

Matching in the photograph's own camera exposed three blind spots:

- **A crease carved twice.** Relief copied the photograph's dark creases on top of the crease the mesh already has, leaving a groove with a lit rim. Relief now stays out of marked folds.
- **Grey pixels at the outline.** The wall and grey glints of loose hair left a pale streak painted on the skin. Bright grey pixels within 12 mm of the outline are no longer trusted.
- **Nothing within 2 mm of an eye opening was painted.** The trust mask shrank the face from every edge, eye openings included. Her lower lids shine about three times as much as dry skin, 0.047 against my 0.015 cap, so moist lids beside the lashes may now shine to 3.9.

## Moving creases instead of painting them

A crease half a millimetre from the photograph's crease cannot be painted right: every correction draws a light line where her crease is and a dark line where mine is. The remedy is to move the crease. A tool cuts across each marked line every two pixels in the photograph and in the engine's picture, finds the bottom of the dark valley in each cut to a fraction of a pixel, and takes the difference as the move. A cut without a clear valley in both pictures defers to its neighbours.

| Crease | Error before | Error after |
|---|---|---|
| Mouth parting, rms | 0.25 mm | 0.07 mm |
| Left nose-wing fold | 0.20 mm | 0.07 mm |
| Right nose-wing fold | 0.12 mm | 0.06 mm |

I also tried moving lips and chin from the landmark detector's reading, which put her mouth corners 1.5 mm low and chin 1.4 mm long. After a move of about 1 mm the detector's reading changed by only 0.12 mm, while the direct valley measure of the mouth's parting went from 0.07 to 0.34 mm off. The detector was reading lip colour and shading, not shape, so I removed the tool and its moves.

## Parts from published measures

Each published measure is a row of data:

```json
{ "id": "eye.limbus_diameter", "value": 12.16, "sd": 0.35, "unit": "mm",
  "source": "https://arxiv.org/abs/1906.09149", "verified": true }
```

The same row sets a part's default size and checks the result. A row that is unverified, or is an engineering number and not a measurement, can set a default but can never fail a build. A character's spec can override a row, and the report shows the distance to the population and to the character's own target. The body report gives each measure as a percentile against ANSUR II women.

That produced a real cornea and iris maps, and a tear strip that lies on the globe and tapers into both corners. The lids ride over the cornea and are fitted to the photograph's opening, with rms error from 1.06 to 0.07 mm on one eye and 0.96 to 0.10 mm on the other. The mouth has a cavity in place of the dark bag, a tongue of real volume and crowns that touch on a smooth arch with a scalloped gum. I chose slightly uneven teeth. Nails are real plates resting on the skin. Arms, palms and chest lost a subdivision they never needed, removing 10,870 triangles and leaving 148,120, under the 150,000 budget.

## A builder that rebuilds only what changed

The builder had grown to three files of about 3,200, 3,200 and 770 lines, one function 1,519 lines long. A full build took 265 to 300 seconds, and a change to one skin setting cost all of it. It is now a package with one import rule, that a low layer may not import a high one and only the Blender folder may import Blender, and no file may pass 400 lines. A part such as an eye can be rebuilt and inspected in about a second without Blender. The skin painter is 2.1 times faster (head from 27.2 to 13.0 seconds, peak memory from 5.3 to 4.2 GB) and hair is 2.4 times faster with the same bytes.

> **Background: a build cache.** A build is a chain of stages, each reading earlier outputs. A stage's result can be reused if nothing it depends on has changed. The key must cover everything it depends on, or a stale result is reused silently. The usual faults are an undeclared dependency and a result that is not deterministic.

The build has 13 stages, from shape to assemble. Each result is kept under a key made from the spec values and the code it reads, and the log says why a stage reran. Reading a spec value without declaring it is an error. A cache is only trustworthy if proven against a plain build:

| Check | Result |
|---|---|
| Stage build against a plain build | Every texel and strand identical, morphs within 2e-7, positions within 4 microns |
| Unchanged second build | Every stage cached except the final assemble, 31 s, same output |
| One setting changed | Only head paint and assemble ran, 43 s |

The assemble stage alone takes about 28 s, so I did not reach a 30 s target for the last case. The comparison also found three faults. The saved assets were older than the saved spec. The necklace was not deterministic, because its points come from ray hits that move by under a micron and three things followed that noise, so its faces are now triangles turned outward from their own ring centre. And the compare called a flat-shaded part changed when only the vertex order differed, so it now matches such parts corner by corner.

## Combining photographs, and why I did not apply it

One photograph sees her face squarely, and six others are 0.7 to 1.6 MP. I wanted her colour from all of them. Each photograph is registered to the head by landmarks and explained as albedo times a light that is a function of the surface normal.

> **Background: nine harmonics.** For a distant light, the irradiance over a nearly Lambertian surface is almost fully described by nine coefficients, the second-order spherical harmonics of the normal (Ramamoorthi and Hanrahan, 2001, over 98% of the energy). One photograph's light becomes nine coefficients per channel and the albedo is shared. The solver alternates two linear steps, lights given albedo and albedo given lights. The weak point is that a smooth function of the normal can move between the two without changing any photograph.

Plain alternation walked along that freedom. On a test sphere its error grew from 0.12 to 0.37 in the logarithm over 80 rounds, so the albedo's change along the nine harmonics is removed after each round. In a leave-one-out test, the fused colour predicts a left-out photograph better than the painted map in 54 of 64 regions, and in every region of the three front views. The ten misses are all in angled views, where the cameras are 3 to 6 mm off. The aim was every region, so I did not apply the fusion.

## Where she still differs

She reads as the same person in the photograph's camera with her hair on, but does not pass for a photograph. Lashes are finer and more even than hers. The lip seam is half as wide, because a painted band can only add darkness and the fix needs a geometry change. Lower lids are 0.3 to 0.45 stops short in green and blue at the lash line. The inner eye corner reads as a lit pink nub in a close view, pupils render flat black where hers read dark grey, and the skin is too even, since what is missing is finer than the main photograph shows. Cost at 1440p on a shared GPU is 2.33 to 2.36 ms close up against a 2.5 ms budget, and 0.62 to 0.66 ms at 3 m against 0.6 ms. The next post, [walking around her](/posts/2026-12-12-walking-around-her/), covers what I found viewing her from every side.
