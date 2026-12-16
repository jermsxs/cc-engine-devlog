---
title: Matching Mara's skin to a photograph through the engine and measuring the rest
date: 2026-12-11
order: 1
summary: I match Mara's skin to the reference photographs by drawing her in the engine, build eyes, teeth, nails and body from published measures, and split the builder into tested, cached stages.
tags: tools, assets, materials
cover: /images/2026-12-11-the-measured-human/before-after-committed.jpg
---

By 2026-12-10 Mara, my character, passed every face measure I had written for her and still looked like a doll. Only her hair looked real. The [character tool](/posts/2026-12-02-character-tool/) had given me a spec, a Blender builder and a skin painter, and the [fitting by measurement](/posts/2026-12-04-fitting-by-measurement/) and the [smooth face solve](/posts/2026-12-06-one-smooth-face-solve/) had put her outline and landmarks within about a millimetre of the reference photographs. My conclusion was that her skin, eyes and mouth were made from noise and guesses, and that the shape was no longer the problem.

I wrote a plan for a measured human (steps DM0 to DM13) and carried it out in one day on the branch `characters/measured-human`. The plan has three parts: her skin colour and surface are taken from the photographs through the engine's own renderer, her eyes, teeth, nails and body are built from published measurements, and the builder is rebuilt as a package of small tested files so that the next character needs no code change. The branch was merged to master on 2026-12-16; nothing is pushed.

One decision about pictures shapes this post. The skin, shine and iris maps made from the reference photographs stay on my PC. They are saved beside her assets as local files that git ignores and the engine prefers when they exist. No picture rendered with them is published. The pictures here show the committed build, which uses the painted maps. With the local maps she is much closer to the photographs than these pictures show.

![Mara before the work and the committed build after it, in the same camera](/images/2026-12-11-the-measured-human/before-after-committed.jpg "Left: the start of this work. Right: the committed build in the same camera, with the painted maps and without the photo-matched maps.")

## Analysis by synthesis

### The problem

A photograph is a measurement of skin, but it mixes several things: the skin's colour, the light in the room, the camera's response, and the shine of the surface. If I paint a skin map from the photograph directly, the light and the shadows of that photograph are painted into it. The skin then looks right from the photograph's direction and wrong from any other, because the engine adds its own light on top.

I could solve for each factor separately, but every estimate needs a model of how the skin scatters light, how the lids shade their own edges and how the lamp behaves, and each model has its own error.

### How analysis by synthesis works

> **Background: analysis by synthesis.** Instead of inverting the image formation process with a model, I run it forward. The renderer draws a picture of the current guess under the photograph's camera and light. The difference between that picture and the photograph says what is wrong with the guess, and the guess is corrected by that difference. Whatever the renderer does to the colour is inside the picture it draws, so no separate model of it is needed. The loop repeats until the pictures agree. Its limit is that the renderer must draw the thing the photograph shows. Where it cannot, the loop corrects the map for an error that belongs somewhere else.

The loop needs two inputs before it can start: the photograph's camera and its light.

### Solving the camera and the light

The photograph's camera has a position, a rotation and a focal length in pixels. I solve them from face landmarks, 478 points that a detector finds in the photograph, against the same points on Mara's mesh. The solve is a least-squares fit of the projected mesh points to the detected ones.

One front photograph fixes the head's turn and size well and its distance poorly, because a longer lens from further away draws nearly the same picture. So `photo/camera.py` takes the distance from the perspective in the points that have depth, holds it with a weak prior, and reports how sure it is. For the main reference portrait, which I call photograph A, her 478 landmarks land within 0.68 mm of the detected ones on average, and the worst is 1.6 mm. Her outline agrees with the photograph within about 1 mm on every row from the cheekbones to the jaw.

The photograph's lamp is a known input, stored with the camera in a marks file. With both known, the engine draws her head in the same view and under the same light as the photograph.

### The rounds

`photo_match.py` corrects four things, in this order, because each step reads the ones before it:

1. **Relief.** The photograph's fine light and dark structure becomes height in the head's normal map.
2. **Shine.** Roughness and strength of the skin's reflection are fitted from pictures of shine alone, with the relief in place.3. **Iris.** The eye's texture comes from the close photograph.
4. **Colour.** Each round draws her, takes the shine off both pictures, and multiplies the skin colour by what is left between them. A round may change the logarithm of a colour by at most 1.1.

![The matching loop](/images/2026-12-11-the-measured-human/synthesis-loop.svg "One colour round: draw her, remove the shine from both pictures, compare, and correct the skin colour by the difference.")

The colour rounds converge to typical differences of 0.019, 0.026 and 0.038 stops in red, green and blue. The iris rings are within 0.2 stops.

### Three blind spots the loop had

Matching in the photograph's own camera showed three places the loop could not see:

- **A crease carved twice.** The relief step copied the photograph's dark creases into the normal map on top of the crease the mesh already has, which left a groove with a lit rim. Relief now stays out of the marked folds.
- **Grey pixels at the outline.** The wall, and grey glints of loose hair over her right ear, left a pale streak painted onto the skin. Bright grey pixels within 12 mm of the face's outline are no longer trusted.
- **Nothing within 2 mm of an eye opening was ever painted.** The trust mask was the face shrunk from every edge, and that included the eye openings. When I reached the lids, their colour was right and their shine was short. Her lower lids shine about three times as much as dry skin, 0.047 against my 0.015 at the dry cap. The moist lids beside the lashes may now shine to 3.9. Under the lower lids I now read minus 0.19 and 0.00 stops in green, where they were minus 0.33 and minus 0.13.

## Creases moved instead of painted

A crease that lies half a millimetre beside the photograph's crease cannot be painted right. Every correction draws a light line where her crease is and a dark line where mine is. The remedy is to move the crease.

`photo_creases.py` cuts across each marked line every two pixels, in the photograph and in the engine's picture, and finds the bottom of the dark valley in each cut to a fraction of a pixel. The difference between the two valley positions is how far the skin must go. A cut without a clear valley in both pictures says nothing, and its neighbours speak for it. The moves are saved in her measured file (`mara.measured.json`), which holds only numbers, and the build carries them into the skin and the shape keys.

| Crease | Error before | Error after |
|---|---|---|
| Mouth parting, rms | 0.25 mm | 0.07 mm |
| Left nose-wing fold | 0.20 mm | 0.07 mm |
| Right nose-wing fold | 0.12 mm | 0.06 mm |

I also tried moving the lips and chin from the landmark detector's reading, which put her mouth corners 1.5 mm low and her chin 1.4 mm long. After a move of about 1 mm the detector's reading changed by only 0.12 mm, while the direct valley measure of the mouth's parting went from 0.07 to 0.34 mm off. The detector was reading lip colour and shading, not shape, so I removed the tool and its moves.

## Eyes, teeth, nails and body from published measures

### Norms as data

The other half of the plan replaces guessed sizes with measured ones. Each published measure is a row of data:

```json
{ "id": "eye.limbus_diameter", "value": 12.16, "sd": 0.35, "unit": "mm",
  "source": "https://arxiv.org/abs/1906.09149", "verified": true }
```

The same row sets a part's default size and checks the result. A row that is unverified, or that is an engineering number and not a measurement, can set a default but can never fail a build. A character's spec can override a row, and the report then shows the distance to the population and to the character's own target. The body report gives every measure against ANSUR II women as a percentile with a verdict.

### What the measures built

- **Eyes.** A real cornea and iris maps, and a tear strip that lies on the globe and tapers into both corners. The lids ride over the cornea and are fitted to the photograph's opening, with rms error from 1.06 to 0.07 mm on one eye and from 0.96 to 0.10 mm on the other. Lashes and brow hairs are traced off the photograph one at a time.
- **Mouth.** A cavity in place of the dark bag, a tongue of real volume, lip mucosa, and crowns that touch on a smooth arch with a scalloped gum. I chose slightly uneven teeth. The front crowns are 8 rings of 16 points, the smallest grid that keeps them touching.
- **Nails.** Real plates that rest on the skin.
- **Body.** Area tones, and the arms, palms and chest lose a subdivision they never needed. That removes 10,870 triangles and leaves her at 148,120, under the 150,000 budget.

On the engine side the character shader file was split into skin, eye, hair, contact and traced files, and all 106 shader fingerprints, hashes of the compiled DXIL, match before and after the move. The pupils follow the light on her face, and a wet film hides the skin's micro detail on the lids' edges and on the lips.

## A builder that builds only what changed

### The problem

The builder had grown to three files of about 3,200, 3,200 and 770 lines, with one function 1,519 lines long. A full build took 265 to 300 seconds, and a change to a single skin setting cost all of it.
### The package

`Tools/AssetAuthoring/character/` is now a package with one rule on imports: a low layer may not import a high one, and only the Blender folder may import Blender. A test fails if either rule is broken, and no file may pass 400 lines. Everything outside the Blender folder runs and is tested without Blender, so a part such as an eye can be rebuilt and looked at in about a second. The skin painter is now one small file per layer with a timer on each, and it is 2.1 times faster: the head went from 27.2 to 13.0 seconds, and peak memory from 5.3 to 4.2 GB. The hair stage runs 2.4 times faster with the same bytes.

### Stages with cache keys

> **Background: a build cache.** A build is a chain of stages, each reading the outputs of earlier ones. A stage's result can be kept and reused if nothing it depends on has changed. The key must cover everything it depends on, or a stale result is reused silently. The usual faults are a dependency nobody declared and a result that is not deterministic.

The build runs 13 stages: shape, face parts, garments, guides, hair, finish, fields, head paint, body paint, details, cloth, atlases and assemble. Each stage's result is kept under a key made from the spec values and the code it reads, and the log says why a stage runs again, for example that a code file changed. A spec value that is read without being declared raises an error, so a stale result cannot be kept by accident.

### The proof

A cache is only trustworthy if it is proven against a plain build. I ran each build from a fresh checkout of the same commit:

| Check | Result |
|---|---|
| Stage build against a plain build | Every texel and strand identical, morphs within 2e-7, positions within 4 microns |
| Unchanged second build | Every stage cached except the final assemble, 31 s against 265 to 300 s for a full build, same output |
| One setting changed (`skin.underEye`) | Only head paint and assemble ran, 43 s |

I had asked for 30 s or less for the last case. The assemble stage alone takes about 28 s.

### What the proof found

The comparison tool, `character/golden/compare.py`, matches two builds file by file within stated tolerances. For a glTF it checks every primitive and every stream. It found three things in the first runs:

- **The committed assets were older than the committed spec.** A fresh plain build differed from them exactly as the stage build did, because the last spec edits (the under-eye shade and the hair colour) had come after the build that was committed.
- **The necklace was not deterministic.** Its points come from ray hits, which move by under a micron between builds, and three things followed that noise: the exporter's diagonal through its near-square quads, the face-normal guess for each 0.25 mm ring, and Blender's default corner UVs. Its faces are now triangles turned outward from their own ring centre, with UVs along the chain.
- **The compare called a flat-shaded part changed when it was not.** Such a part has one vertex per corner, written in the order of Blender's join, so the same surface came out with other indices. The compare now matches a flat part corner by corner: each triangle's partner within 0.1 mm and with the same winding. A turned triangle still counts as a difference, and the tests check both cases.

A nameless test spec, kept only on my PC, builds with no code change. Its foot and nail sizes fail their norms, and the build reports that without stopping.

## Combining every photograph, and why I did not apply it

Photograph A alone sees her face squarely, and the other six are 0.7 to 1.6 MP. I wanted her colour from all of them. `character/photo/fusion.py` registers each photograph to the built head by its landmarks, then explains each as albedo times a light that is a function of the surface normal.

> **Background: nine harmonics.** For a distant light, the irradiance over a nearly Lambertian surface is almost fully described by nine numbers, the coefficients of the second-order spherical harmonics of the surface normal (Ramamoorthi and Hanrahan, 2001, more than 98 % of the energy). So one photograph's light becomes a nine-coefficient lighting per colour channel, and the skin's albedo is shared by all photographs. The solver alternates two linear steps: the lights given the albedo, and the albedo given the lights. The weak point is that a smooth function of the normal can move between the two without changing any photograph.

The plain alternation walked along that freedom. On a test sphere its error grew from 0.12 to 0.37 in the logarithm over 80 rounds. So the albedo's change along the nine harmonics is removed after each round, and photograph A's engine-matched colour keeps those components.

The plan's test is leave-one-out against the painted map. The fused colour predicts a left-out photograph better than the painted map in 54 of 64 photograph-regions, and in every region of the three front views. The ten misses are all in the angled views, where the cameras are 3 to 6 mm off and a detailed map pays for the misalignment that the smooth painted map hides. The plan asks for every region, so I did not apply the fusion. Registering the angled photographs by their outline, or taking new ones with her hair back, would close it.

## Where she still differs

She reads as the same person as the photograph in its camera, with her hair on. She does not pass for a photograph. A review of the pictures alone scored likeness 7 out of 10 and photorealism 6 out of 10 for the full face, and 4 out of 10 close up. It added three points to my list: her chin reads narrower than hers (the outline measures within 1 mm per row, so the difference is shading), the skin is too uniform, and the lip seam is a hard line.

Two of those points I could measure. A front photograph with her hair back shows both ears face-on, and a new tool, `character.photo.ears`, measures how far each ear reaches past the outline in millimetres, using a 63 mm pupil distance. Hers reach 10.8 and 12.8 mm and Mara's reached 13.4 mm, so a weight of 0.14 on a MakeHuman ear target brought her to 11.7 mm. The lash pixels were about 1.7 times too dark in linear light once I blurred my render to the photograph's sharpness, and two rounds moved their colour from (0.16, 0.09, 0.07) to (0.34, 0.155, 0.14).

What remains:

- **Lashes** are finer and more even than hers.
- **The mouth:** the parting is crisper than hers, and the lip seam is half as wide because a painted band can only add darkness. It needs a geometry change.
- **Lower lids** are 0.3 to 0.45 stops short in green and blue at the lash line, which is shine beyond what the packed map holds.
- **The inner eye corner** reads as a lit pink nub with a dark notch in a close view.
- **Pupils** render flat black, where hers read dark grey because the cornea reflects a room that the studio scene does not provide.
- **The skin** is too even. What is missing is finer than photograph A shows.

## Checks and cost

- 768 tool tests pass after the stages merge.
- A full build gives 148,146 triangles.
- 138 of 139 engine tests passed on the first full run, and 139 of 139 after a hair fix: a hair point pushed out of the body landed 0.2 to 2.5 mm off the skin against a 4 mm target, so it is now pushed again from where it lands, up to three times. Segments in the body with the head tilted fell from 26 to 15 against a limit of 20.
- The hallway bake keys on Mara's mesh, so I rebaked it. The light changed by 0 %.
- Cost at 1440p on a shared GPU: 2.33 to 2.36 ms close up against a 2.5 ms budget, and 0.62 to 0.66 ms at 3 m against 0.6 ms, which is at the edge.

The next post, [Walking around her](/posts/2026-12-12-walking-around-her/), covers what I found when I viewed her from every side.
