---
title: A review kit, a hue-preserving tone curve, a sculpt layer and a hair groom
date: 2026-12-03
order: 1
summary: I start the photoreal phase for Mara with a fixed review kit, a tone curve that keeps hue, a sculpt layer that survives rebuilds, and a hair groom, and I undo one sculpt that went wrong.
tags: tools, materials, assets
cover: /images/2026-12-03-review-kit-and-tone-curve/front-5-strokes-fitted-cards.jpg
---

Mara, the character I built the day before (see [the character tool](/posts/2026-12-02-character-tool/) and [the Character panel](/posts/2026-12-02-character-panel-and-face/)), stood in the hallway and read as a game character. The second phase of Track D aims at something harder: a portrait that could pass for a photograph. The target is a front-on portrait photograph, lit softly, that I have permission to use. It stays in a folder that is never committed, and I refer to it here as the reference portrait. The plan is in `Docs/TrackD-Photoreal-Plan.md` and has 20 steps, DP0 to DP19.

I set the rule for myself that I would judge every change against the reference with numbers and not by eye alone. This post covers the first day of that work: the tooling that makes the comparison repeatable, a change to the tone curve, a way of sculpting that survives rebuilds, and a hair groom. It also covers a sculpt that measured well and looked wrong, and a second round of fixes late the same day. The work is on the branch `characters/photoreal`, which is not merged to master and not pushed.

## The review kit

When I look at a face in an editor viewport, I change the angle, the light and the zoom between two looks. After an hour I cannot say whether a change helped or whether I was looking at something else. A review kit removes those variables. For character look development it is a fixed set of cameras, lights and captures, rendered the same way every time, with the output compared against a reference.

Mine renders one shot list from the Release build with the clock frozen, so that skin, hair and grain are identical from run to run:

- the front at 85 mm in a soft-window rig, and the same shot in a clay view;
- a three-quarter view in a portrait rig;
- a profile;
- an eye at 100 mm;
- the crown of the head;
- the full figure.

The soft-window rig is a scene, `lookdev_window`, at a fixed exposure value of 1.2. Later in the day I made its key smaller and higher so that it leaves a catchlight in the eye. Blinks are switched off during captures, because a half-closed eye in a comparison shot is noise.

### Region measures

A comparison of whole images mixes wall colour, shirt, hair and background. I compare regions instead: cheek, forehead, nose, lips, eye and hair, marked once on the reference and once on my render. For each region, `look_compare` reports:

- luma and saturation;
- hue in degrees;
- a detail spectrum, which is the image energy in bands of 1, 2, 4 and 8 pixels;
- the number and width of separate highlight glints.

The detail spectrum is the most useful of these for realism. A computer-generated face typically has too little energy at 1 to 2 pixels on skin, because real skin has pores, fine hair and small colour changes, and too much regularity in hair. The reference crops never leave `Saved/`.

### The clay view

The clay view is a debug view (view 20 in the renderer) that draws every surface as one matte grey and hides the hair. It removes colour, textures and specular, so that what remains is shading from form alone. A chin that is too heavy or a cheekbone that is missing is plain to see in clay and easy to hide under a skin texture.

## A tone curve that keeps hue

The first change the kit pointed to was colour. Skin in my renders measured a few degrees more orange than the reference.

### Why a per-channel curve shifts hue

A tone curve compresses scene-referred light, which has no upper limit, into the 0 to 1 range of a display. The ACES curve I use is an S-shape: it lifts contrast in the middle and flattens toward white. The usual implementation applies the curve to the red, green and blue channels separately.

That is the source of the problem. The curve is not linear, so it does not scale the three channels by the same factor. Take an orange skin tone, where red is greater than green, which is greater than blue. Red sits higher on the curve than green, so it is compressed more. The ratio of red to green falls, and the colour moves toward yellow. In the darks, the steep part of the curve separates the channels further and saturation rises. Over a large area of skin, this reads as a warmer, more orange face. Film and the newer display transforms (AgX, ACES 2) treat this as a known defect and keep the colour's hue separate from its brightness.

### How a hue-preserving curve works

The idea is to let the curve decide brightness only. Compute the curve's result per channel as before, and take only its luma from that. Then scale the original colour so that its luma matches, and keep the ratios between its channels.

```hlsl
float y     = dot(ToneMap(color, whitePoint), lumaWeights);   // brightness from the curve
float3 ratio  = color / max(color.r, max(color.g, color.b));  // the colour's own proportions
float3 shaped = ratio * (y / dot(ratio, lumaWeights));        // those proportions at that brightness
```

There is one case that needs care. If the brightest channel of `shaped` would be over 1, the colour cannot be shown at that brightness without clipping. Clipping one channel would shift the hue again. The function instead scales the colour down until its brightest channel is 1, and then blends toward white by the amount of luma it is still missing. The colour reaches white by a path that keeps its brightness.

![The per-channel curve and the luma-only curve](/images/2026-12-03-review-kit-and-tone-curve/tone-curve.svg "The per-channel curve changes the ratios between channels. The luma-only curve keeps them, and rolls to white only where the brightest channel would clip.")

The function is `ToneMapHuePreserving` in `Tonemap.hlsli`. Equal channel ratios mean an equal hue in the sense of a colour wheel, not of perceived hue, so very saturated colours can still look different from a film emulation. For skin and other muted colours it behaves well.

### What I did with it

I made it a per-scene option, `post.preserveHue`, and turned it on only in `lookdev_window`. The hallway keeps the curve it was graded with, and its look is unchanged. In the window rig, skin hue moved 2.5 to 5.6 degrees nearer the reference.

## A sculpt layer that survives rebuilds

Mara is rebuilt from a spec by a Blender script, and a rebuild regenerates the mesh, so any hand edit to the face is lost. A sculpt layer solves this: a set of per-vertex offsets stored apart from the built mesh and re-applied on top of it every time.

### How the layer is stored and applied

The layer is the difference between a sculpted copy and the basis, in the head's local axes. It lives in `Art/Characters/<name>/<name>.sculpt.blend` as a shape key called `Sculpt` on an object over its `Basis`. The builder applies it at a fixed point in the build: after the spec's shape targets and region sculpt, and before the expressions. It also adds the layer to the basis and to every expression shape, so that Mara's 34 face morphs keep their shapes with the layer in place. Without that step, a smile would add its offsets to the old face and the sculpted jaw would snap back when the mouth moved.

Two checks guard it. The vertex count has to match, because if the head's topology changes, old offsets belong to the wrong vertices. No offset may exceed 3 cm, which catches a slip of a brush.

### Sculpting from a script

I sculpted through Blender's MCP, so the brushes are functions. Each one moves the vertices near a centre by a smooth falloff and returns the offset it made, so a pass can be logged, mirrored across the face's midline, measured and undone:

- grab moves a region by a vector;
- inflate pushes along the surface normal;
- smooth relaxes the region toward its neighbours.

I measured each stroke against the reference through the engine camera's projection, with Mara's eyes mapped onto the reference's eyes.

### Forty-seven strokes that looked wrong

After 47 strokes the numbers were close. The outline of the face from mouth to chin was within 5 mm of the reference. But the face looked wrong:

- the chin was a lump with a crease under it;
- the lower face was swollen;
- the lips sat on a pad.

![The outline measured right and the face looked wrong](/images/2026-12-03-review-kit-and-tone-curve/front-47-strokes.jpg "Mara after 47 strokes. The silhouette was within 5 mm of the reference in the lower face, but the chin is a lump and the lips sit on a pad.")

Many small strokes in the same place, eleven of them on the chin alone with radii of 1 to 2 cm, had stacked into a shape that no single stroke had made. A silhouette comparison does not see that, because it measures where the edge is and not how the surface between the edges turns.

I reset the layer and compared the clean basis with the reference. It was already close. I redid the layer in five broad strokes, each with a radius of 2.8 cm or more:

- three narrowings of the cheeks and jaw that the measurements had shown: the cheekbone width was 5 mm per side over the reference and the mouth level 10 mm per side;
- an oval chin;
- the chin 2 mm forward.

![The same view after the redone sculpt and fitted hair cards](/images/2026-12-03-review-kit-and-tone-curve/front-5-strokes-fitted-cards.jpg "Mara after the five-stroke sculpt, in the soft-window rig at 85 mm, with the hair cards fitted to strands.")

The lesson I took is to judge a sculpt by its shading in the clay view as well as by its outline, and to prefer a few broad strokes to many small ones.

One measure had also misled me. The upper vermilion read 14.6 mm against about 9 mm in the reference, and no lip target moved it. Two of the 47 strokes had pushed the upper lip back. With them gone it measures 9.3 mm and the lower lip 9.8 mm.

## A groom for the hair

The hair was the largest visible gap. It was a set of cards, flat textured strips that stand in for locks, grown by rules from a spec. It looked like a wig: the part was soft and the locks did not agree with each other.

### Guides, children and clumps

Hair tools in film and games work with a small set of guide curves and a much larger set of interpolated children. An artist combs the guides. A child takes its shape from nearby guides, so moving a few guides moves thousands of strands. A clump is the tendency of neighbouring hairs to converge toward a shared lock. Without clumping, hair looks like a field of independent threads.

### How I built it

The groom (step DP4) has three parts.

- **A spec.** `hair.groom.sections` gives the fringe, sides, back and crown their own length, curl and lock size.
- **Guides that survive builds.** The builder grows 97 guide curves from the spec and writes them to `Art/Characters/<name>/<name>.groom.blend`. Guides edited there are read back by every build and used as they are. `--stage groom-base` writes them the first time and `--regrow` replaces them.
- **Combing tools.** `groom_live` combs and relaxes guides through Blender's MCP. Every stroke is logged and undoable, as with the sculpt.

Every card and strand is then a child of its three nearest guides on its side of the part, weighted by inverse squared distance. Its points are the weighted mean of those guides' shapes, carried to the child's own root, and then drawn toward its lock's guide by a clumping factor that grows along the strand as `t^0.8`. The factor is zero at the root, so the roots stay spread over the scalp, and larger toward the tip, where locks form.

The first version only made children within a lock's radius of a guide, which left the scalp bare between locks: roughly 250 of 400 cm² were covered. Using the three nearest guides regardless of distance fixed that.

Seven combing strokes gave a deep part, hair swept over one temple and in front of one shoulder, and the other side behind the ear and shoulder.

### Cards fitted to strands

The cards were still grown separately from the strands, so in profile they crossed the strands at other angles and showed as blotches and chevrons. In step DP5 I reversed the order. The strands are grown first, and each mid and outer card is fitted to the 10 strands rooted nearest a seed strand (`groom.fit_card`):

- the card runs down the mean of those strands, row by row;
- it lies across their main spread, found with a power iteration on the offsets from the mean, kept turning the same way from row to row so that it does not flip;
- it is four standard deviations wide, which covers about 95 % of the strands, clamped to between 0.35 and 1.6 times the layer's width.

The cap cards stay grown, because they are the dark underlayer that keeps the scalp from showing through. Card faces went from 18,098 to 15,732.

![Before: cards grown on their own, seen in profile](/images/2026-12-03-review-kit-and-tone-curve/profile-grown-cards.jpg "Profile view before fitting: blotches and chevrons where the cards cross the strands at their own angles.")

![After: cards fitted to the strands](/images/2026-12-03-review-kit-and-tone-curve/profile-fitted-cards.jpg "The same view with each card fitted to the 10 strands nearest its seed. The blotches are reduced, and the broad pale streaks remain.")

The profile is not good yet. It still shows broad grey streaks, because the card atlas is still the shared strand atlas and not one baked from Mara's own strands.

### Where she stood

Region measures from the front in the window rig, render against reference:

| Region | Start | 47 strokes | After fitting | Reference |
|---|---|---|---|---|
| Cheek luma | 0.522 | 0.559 | 0.549 | 0.607 |
| Cheek hue (°) | 22.0 | 17.3 | 16.7 | 16.5 |
| Forehead hue (°) | 31.0 | 25.1 | 24.6 | 20.1 |
| Lips saturation | 0.363 | 0.363 | 0.388 | 0.444 |
| Hair luma | 0.128 | 0.117 | 0.136 | 0.169 |
| Image median luma | 0.593 | 0.580 | 0.594 | 0.582 |

The cheek's detail at 1 pixel was still 2.7 times the reference's (0.038 against 0.014). ctest passed 130 of 130 and the asset tools 73 of 73, including new tests for `fit_card`. The hallway was rebaked with 0 % light change.

## The same day, later: working down the list

The second round worked down the open list, each change checked against the reference. Four of them are worth explaining.

### Face proportions relative to the eyes

I measure features relative to the distance between the pupils, which removes absolute scale. Mara's nose was 0.47 of that distance and the reference's is about 0.37. The nose target took it from 29.5 mm to 24.7 mm, which is 0.39. In clay, the face also had no cheekbones, so I set the cheekbone region to 3.5 mm forward, 2 mm out and 2 mm up, with the cheek below it 1.5 mm back, and added a cupid's bow at 0.4.

### Hair over the ear: a grab brush

In the reference portrait, the hair on one side falls straight down beside the cheek and covers the ear. Mara's ear showed. The guides in front of the ear hung at about 0.104 m from the midline, outside the ear, because the rule that frames the face pushes hair outward below the temple.

The comb could not fix it. The comb weights each point by how far along its guide it is, and the ear sits only 15 to 35 % down the guides, where the weight is small. Two combs moved the guides less than a millimetre there.

I added a grab brush, `groom.grab`, that moves hair where it is:

- each point inside the brush moves by its falloff;
- the rest of the strand keeps the largest weight met so far, so it is carried along and does not spring back;
- each segment keeps its length.

Two grabs brought the guides in to between 0.083 and 0.095 m, and the ear is covered.

### A coherent sheen on the hair

Each strand is tilted slightly, so that a highlight breaks into strands instead of forming one flat band. The size of that random tilt decides the result. The main specular lobe of a hair fibre is narrow, about 3 degrees wide in my model. With a tilt of plus or minus 0.08 radians, about 4.6 degrees, neighbouring strands put their highlights in different places, and the key light's highlight scattered into grey scratches over the crown. At plus or minus 0.03 radians, about 1.7 degrees, neighbouring strands keep their highlights close enough to join. The result is a coherent sheen. The 95th percentile luma in the three-quarter view rose from 0.375 to 0.395, and the median did not change.

### The red line on the lower lid

Every close-up at 100 mm showed a saturated red line along the lower eyelid.

![Before: the red line along the lower lid](/images/2026-12-03-review-kit-and-tone-curve/eye-red-lid-margin.jpg "A 100 mm close-up of the eye with a saturated red line along the lower lid margin.")

Skin shading includes a transmission term: light that enters the skin on one side and leaves on the other, tinted deep red by blood. I had set the lids to pass 0.25 of the skin's transmission. At the lid's margin the surface normals turn in toward the eyeball. For a light in front of the face, those normals face away from it, so the shader treated the front key as a light behind the surface and applied the transmission term to it. The result was a red line lit from the wrong side. I lowered the lids' transmission to 0.08 and the line is gone.

![After: transmission 0.08](/images/2026-12-03-review-kit-and-tone-curve/eye-lid-transmission-cut.jpg "The same close-up with the lids passing 0.08 of the skin's transmission. The red line is gone.")

### Smaller fixes

- The eye occlusion rings, which keep light off the eyeball under the lids, went from 1.5 and 3.5 mm to 2 and 5 mm.
- The iris is grey-green and not yellow-green, and the sclera is darker. Eye region luma went from 0.506 to 0.493, against 0.418 in the reference.
- Skin tone moved to [0.47, 0.28, 0.215]. Cheek saturation went from 0.344 to 0.392 against 0.355.
- The brows at thickness 1.0 were 15 mm tall at the inner end, like a brush. They are now at 0.7, darker.

## Results and open issues

The review kit works: I can say with numbers whether a change moved Mara toward the reference or away from it. The hue-preserving curve, the sculpt layer and the groom rebuild cleanly. The sculpt that looked wrong is undone.

Mara does not yet look like a photograph. Still open:

1. **Hair colour.** It reads grey-brown under the hard key and is less glossy than the reference in the front (luma 0.123 against 0.169).
2. **Strand outlines.** Hair crumples where it passes over the ear, and 2 cm strand segments show as zigzags in the eye close-up.
3. **Lips.** They have no lip lines or small glints, and the reference has both.
4. **The iris.** It needs finer fibres.

The next post covers the end of the plan.
