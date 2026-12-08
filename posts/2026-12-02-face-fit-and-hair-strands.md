---
title: Garment weights, a face measured against norms, and hair as fibres and strands
date: 2026-12-02
order: 4
summary: I rebind Mara's clothes by where they lie, measure and fit her face against human proportions, wrap her lips, fix a lens clamp, and render hair as Marschner fibres and real strands.
tags: assets, materials, tools
cover: /images/2026-12-02-face-fit-and-hair-strands/face-fitted-engine.jpg
---

The previous post covered the shading and authoring tools I added during the day. In the evening I reviewed the result again and judged that it was still short of the reference portrait. Two kinds of fault were left, and neither was a matter of values on Mara. Some were geometry faults that no shading could hide: the strap's shadow was a row of teeth, and the face had drifted from any human proportions. Others were limits in the renderer: hair drawn as cards, a camera lens that did not do what its label said.

This post covers three sessions that ran into the night: the evening, the night and the late night. I explain four techniques: skin weights for garments, face proportions as measurements, the Marschner hair model, and strand rendering with a level of detail. Smaller fixes are listed after them. The work is on the branch `characters/track-d`, which is not merged to master and not pushed. Earlier posts: [the character tool](/posts/2026-12-02-character-tool/), [the Character panel](/posts/2026-12-02-character-panel-and-face/) and [the realism tools](/posts/2026-12-02-realism-tools/).

![Mara's fitted face in the lookdev scene](/images/2026-12-02-face-fit-and-hair-strands/face-fitted-engine.jpg "Mara after the face fit, in the engine's lookdev scene: a narrower face, larger eyes and a wider mouth than before the fit.")

## Garments weighted where they lie

> **Background: skin weights.** A skinned mesh is deformed by bones. Each vertex stores up to four bone indices and weights that sum to 1, and its posed position is the weighted blend of where each bone would move it (linear blend skinning). The weights decide how the surface follows the skeleton. Neighbouring vertices need similar weights, because the blend changes smoothly across a surface only if the weights do. If neighbours carry very different weights, the surface zigzags in a pose even though it was smooth in the rest pose.

A garment in my builder is cut from the body, face by face, and its hems are then relaxed into clean curves. Each hem vertex kept the bone weights of the body vertex it came from. Along a hem, consecutive vertices came from alternate rows of body faces, so their weights differed. In the Idle pose (arms 10 degrees down) the hem that was clean at rest zigzagged by up to 2 mm. A grazing light drew that as the teeth on the shoulder.

The fix has two steps, in `rebind_weights` and `garment_fit.smooth_weights`:

1. The weights come from the body at the nearest skin point to each garment vertex, so each vertex takes the weights of the surface it lies against.
2. The weights are smoothed over the garment's own edges, so neighbours along a hem end up with close weights.

I also made the failure visible. The build log now measures every cloth rim's wobble, at rest and posed (`rim_wobble`, from `garment_fit.chain_wobble`). For the strap, the posed hem wobble went from 0.54 to 0.72 mm before the change to 0.16 to 0.21 mm after it. `GarmentFitTests` cover the smoothing. After the rebind the strap's shadow on the shoulder is no longer toothed.

![The strap's shadow before and after the rebind](/images/2026-12-02-face-fit-and-hair-strands/strap-rebind.jpg "Left: the strap's shadow on the shoulder is a row of teeth. Right: after the garment is rebound, the shadow is a smooth line.")

## A face measured against human proportions

> **Background: facial anthropometry.** Anthropometry is the measurement of the human body. For faces, there are standard landmarks (the nose tip, the base of the nose, the mouth corners, the chin point) and published statistics for the distances between them, from surveys of real people: Farkas's measurements, the 3D Facial Norms database, and clinical measures such as lip projection (Burstone) and facial convexity (Legan). A norm is a mean and a spread, so a measurement can be reported as a z score: how many spreads it lies from the mean. These norms do not define a good face. They give a plausibility check that stops a character drifting away from human proportions.

I built Mara's face by eye until it drifted from any human face. Three numbers showed it: the red of her upper lip was 13 mm tall where people average about 8, her mouth was 39 mm wide where people average about 50, and her face was 155 mm across the cheekbones where people average about 130.

### Measuring

`face_metrics.py` finds the landmarks on the built head and reports each distance against approximate norms for young adult women, with a z score. It runs as `build_character --stage face` and writes `<name>.face.json`. The norms are for plausibility. I did not use them to match anyone's likeness.

Making the measurement reliable took three corrections:

- **Front profile only.** A search for the deepest midline point over all midline skin found the upper lip's inner lining and took it for the base of the nose. Now only skin with no more than 0.8 mm in front of it counts, and the nose's base is the profile's deepest point behind the line from the nose tip to the lips' seam.
- **Eye openings by rays.** MakeHuman's skin is closed over the sockets, so the opening is found by casting rays from inside each eyeball. The open patch straight ahead is the opening. The lid margins are the skin that the neighbouring rays hit, kept only near the eyeball.
- **Lips judged against the chin.** The first fit pushed the mouth forward into a pout that passed the lip-projection norm, because Mara's chin sits back. I added facial convexity (forehead, base of the nose, chin) to catch this.

### Fitting

`face_fit.py` turns the measurements into a solve. The face stage takes about 15 seconds, and the fit runs it about 40 times, six at a time, in two minutes:

1. Each control (MakeHuman target pairs for head width, cheeks, chin, eye size and opening, mouth width and height, lip heights and volumes, nose width) is nudged both ways, and the change in every measure is recorded.
2. A measure that responds very differently in the two directions is a landmark jumping, and is left out for that control.
3. A bounded, damped least-squares solve asks only for the measures outside half a spread of the norm.
4. The proposal is built and measured again, so the result is checked, not assumed.

The tool proposes and does not edit the spec. I applied the proposal through `character_set`. The first proposal pinned controls at plus or minus 1 for tiny gains, so I raised the damping from 0.15 to 1.0 and added the half-spread band. I also rejected one proposal by eye: it gave a pout, so mouth forward and mouth depth are left out of the fit.

| Measure (mm) | Norm | Before | Fitted |
|---|---|---|---|
| Face width (zy-zy) | 130 ± 7 | 155.5 | 143.3 |
| Jaw width | 95 ± 7 | 97.4 | 93.2 |
| Eye width | 30.5 ± 2 | 24.9 | 27.3 |
| Between the eyes | 31.5 ± 3 | 39.5 | 33.5 |
| Mouth width | 50 ± 4.5 | 38.6 | 43.4 |
| Lower face (sto-gn) | 47 ± 5 | 42.0 | 46.1 |

The number of measures off the norm went from 12 (6 of them far off) to 8, with one far off, the lip balance. The fitted face is narrower and reads as an adult where the old one read wide and childlike.

## Lips, lids and lens

The night's review put an 85 mm portrait of Mara next to the reference portrait and showed four faults. Each traced back to a tool.

**The lens.** Photo mode offers lenses from 12 to 200 mm, but the renderer clamped the vertical field of view to at least 30 degrees. That is about a 33 mm lens on Super 35, so every longer lens gave the same 30-degree view. My "85 mm" portraits were wide shots from close up. A wide lens close to a face enlarges whatever is nearest, which is why the nose and lips looked swollen. The floor is now 5 degrees (a 200 mm lens is about 5.3 degrees). From then on, every compare is a true 85 mm portrait from 1.3 m.

**The lips.** Seen from above, real lips wrap round the teeth. The angle between the line from a mouth corner to the upper lip's front and the line across the corners is 35.5 ± 3.5 degrees in women (transverse upper lip prominence, from a 3D photogrammetry study, Menéndez López-Mateos and others, *BMC Oral Health*, 2019). I added it as a face measure. Mara measured 23.9 degrees. No MakeHuman target moves it: with two mouth-corner controls added, the fit reached only 25 degrees and shrank the mouth to 40 mm to get there.

The builder now sculpts it (`wrap_mouth`). It measures how much deeper the corners must sit, then sets the mouth region back by that amount times (|x| / the corner's x)². The move fades out over an ellipse round the seam and 25 to 45 mm behind it. It is applied to the base mesh and to every expression shape, so smiles and blinks keep their shapes. Mara went from 23.9 to 35.4 degrees, with the corners set back 6.1 mm.

Measuring this exposed three more faults:

1. The mouth corner was the cheek: the widest weighted lip vertex lay 7 mm past the corner. The corner is now where the mouth's slit ends.
2. The mouth was measured 15 percent too narrow, because only vertices within 8 mm of the front counted. Mara's mouth is 51.3 mm wide, not 43.4. The norm is 50.
3. The lip paint stopped at two thirds of the mouth. Both its gates now follow the lips' measured arch.

**The lids.** The lashes stood on the lid with a lit band of skin under them. The lid margin had been found by rays cast outward from inside the eye. The rays beside the opening graze the lids' inner lining and land 1 to 2 mm behind the visible edge, so the lashes were rooted in the wrong place. The edge is now what a camera sees: parallel rays every 0.2 mm from the front of each eye, where a ray is open if it reaches the eyeball with no skin before it. The skin hit by the closed rays bordering the open patch is the edge. The lashes root on it, and the lash line follows it, sampled every 0.1 mm.

**The brows.** Each brow card was a 0.6 mm tuft of several strands, 143 per side, and each read as a black spike at 85 mm. A brow hair is about 0.1 mm wide. The tufts are now 0.3 mm and twice as many (286 a side).

![The face before the lip wrap, the lid fix and the finer brows](/images/2026-12-02-face-fit-and-hair-strands/face-before-wrap.jpg "Before: the lips are a flat slab, a band of bare skin sits under the lashes, and the brows are black spikes (engine, 85 mm).")

![The face after the lip wrap, the lid fix and the finer brows](/images/2026-12-02-face-fit-and-hair-strands/face-after-lashes-brows.jpg "After: the lips wrap round the mouth and are painted to its corners, the lashes root on the lids' edge, and the brows are finer.")

## Hair as fibres

> **Background: the Marschner hair model.** Earlier hair shading (Kajiya and Kay) treated a strand as a line and drew a highlight where the light direction was nearly perpendicular to it. Real hair is a translucent cylinder with a tilted scale surface, the cuticle. Marschner and others (2003) described the light paths through that cylinder and split the reflection into three lobes:
>
> - **R**: reflection from the outer surface, a white highlight.
> - **TT**: light that enters, passes through the fibre and leaves on the far side, which is visible when the light is behind the hair.
> - **TRT**: light that enters, reflects off the inside of the back surface and leaves through the front, a second, coloured highlight shifted along the strand.
>
> Each lobe is a Gaussian along the strand direction. The cuticle's tilt shifts each lobe, by +α, −α/2 and −3α/2 in the paper, where α is a few degrees. An azimuthal term, which depends on how the light and the view sit round the fibre's circumference, and a Fresnel term for the entry and exit set the strength. The hair's colour acts as absorption inside the fibre, so TT and TRT take the hair's colour while R stays white. Games fit the model to a cheap form, as Karis did for Unreal in 2016.

![A schematic cross-section of a hair fibre with the R, TT and TRT paths](/images/2026-12-02-face-fit-and-hair-strands/fibre-paths.svg "A hair fibre in cross-section. R reflects off the outer surface. TT passes through the fibre. TRT reflects off the inside of the back surface and leaves through the front.")

In the earlier post I had two Kajiya-Kay lobes and a Marschner-style azimuthal limit to stop dark hair turning white under the flashlight. The two lobes were not energy-normalised, and to keep the flashlight case sane I had held them down to about a fifteenth of a highlight. Dark hair then showed no sheen at all.

`HairFiberBsdf` is now the Marschner form as games fit it:

- R, TT and TRT, each a normalised Gaussian along the strand, round the cuticle's 2 degree tilt;
- an azimuthal term, Fresnel at an index of 1.55, and absorption by the hair colour;
- `HairMultipleScatter` for the light carried on through the hair, with bounces that each keep 0.8 times the colour;
- `HairAmbient`, the light from all around through the same fibre.

The first capture showed the key light's R highlight lying over the smooth crown cards as one pale sheet. On real hair the tangents scatter a few degrees round the groom's flow, which breaks a highlight into glints. Each strand now tilts by its atlas column, with a small wave along it. A tilt of plus or minus 0.12 rad read as grey frizz in a close-up, so I use plus or minus 0.08 rad with a 0.02 rad wave. The crown's median luma went from 0.279 to 0.170.

![The crown's highlight as one pale sheet](/images/2026-12-02-face-fit-and-hair-strands/hair-crown-sheet.jpg "Before the strand scatter: the key light's highlight lies over the crown as one pale sheet.")

![The crown's highlight broken into glints](/images/2026-12-02-face-fit-and-hair-strands/bust-crown-glints.jpg "After: each strand tilts slightly, and the highlight breaks into glints.")

## Hair as real strands

The late night began with a third reference portrait. I decided to base the hair on how current games do it, with researched tools, and not on another round of small tweaks. The research gave a consistent picture. Hair in games is moving from cards to strands. MachineGames showed strand hair at SIGGRAPH 2025 and Frostbite ships a strand renderer. Both draw strands about one pixel wide and let temporal anti-aliasing resolve their real coverage. Tools that convert strands back into cards exist (Strands2Cards, DiffHairCard, and the card generator in Unreal's Dataflow), because cards remain the cheap level of detail. For self-shadowing, the standard is deep opacity maps (Yuksel and Keyser).

> **Background: cards and strands.** A hair card is a flat strip with a texture of many strands and an alpha cut-out. It costs two triangles per strip and has no real depth, so it reads as a sheet, and its edge shows as a hard line unless the cut-out is dithered. A strand is a very thin ribbon of triangles, a fraction of a millimetre wide. A strand is much thinner than a pixel, so drawn at its true width it would flicker, because it covers a pixel in some frames and misses it in others. The standard fix is to draw the strand widened to one pixel and to keep only the fraction of the pixel it really covers, as a coverage value. With a dither and TAA, the frames average to the strand's real, partial coverage. The cost grows with the number of strands, so a level of detail is needed: far from the camera, draw fewer strands and make each cover more.

In the spec, `hair.strands` sets the count (20,000 for Mara) and `hair.strandRadius` the radius (0.04 mm). The builder grows the strands from the scalp, clumps them onto the cards' guide curves, tapers them, and adds a few strays. Each strand is a ribbon at its true radius, with its side and radius stored in `COLOR_0`.

How they are drawn:

- **On screen.** The vertex shader turns the ribbon to face the camera and widens it to one pixel. The pixel shader keeps only the share of that pixel that the strand really covers, as a dither that TAA averages.
- **In shadows.** Strands widen to 0.3 mm in their own plane and keep their coverage the same way.
- **Level of detail.** Past 1.5 m, only (1.5 / distance)² of the strands are drawn, with a minimum of 15 percent. The kept strands take over the coverage of the dropped ones, the same technique the woods use to thin their leaves.
- **Budget.** Strands have their own triangle budget of 500,000. Mara has 404,000 strand triangles, and her mesh has 145,000 triangles against a budget of 150,000.

On the way I found a bug: every character's `COLOR_0` had been exported as white. Blender's render colour index was unset, so the hair's depth shading, with its darker inner layers, had never reached the engine. The same white values had also collapsed the first strands into one thick black streak. The builder now checks the finished glTF, with its materials' settings, because it used to check the file before those were written, which hid the strand budget.

The cost, in the hallway at 720p with Mara removed against present, is +0.48 ms from the player start, against +0.60 ms before the strand level of detail. At 1.2 m it is +1.0 ms. Forcing 15 percent of the strands at that distance saves 0.23 ms, so the strands' pixels are about a quarter of that cost. The plan allowed 0.8 ms for hair, so this is over it, and I want to measure it at 1440p.

## A face sculpt tool

A blend of morph targets alone does not reach the secondary forms of a face: the cheekbones and the area round the mouth. I added `face.sculpt` and a "Face sculpt" section in the Character panel. Seven regions are placed from the face's measured landmarks: cheekbone, cheek, jaw, temple, brow, muzzle and chin. Each is moved out, forward or up by up to 15 mm with a smooth falloff, applied to the base mesh and every expression shape after the lip wrap, and then measured again. Mara's values are small: cheekbones out 1.5 mm, forward 2 mm and up 1.5 mm, cheeks back 3 mm, the muzzle forward 3 mm, temples in 1 mm and the jaw out 1 mm.

## Results

Against the first reference portrait, in true 85 mm renders from 1.3 m with the flashlight off, the luma median was 0.186 against 0.178, the p95 0.428 against 0.439 (it was 0.511 before the lighting change), and the saturation 0.278 against 0.257. I also lit the lookdev like a portrait, with the lit cheek to the shaded cheek at about 2 to 1, as in the reference, and not 7 to 1.

For the third reference I added a second lookdev scene, `lookdev_portrait`, with a hard key:

| Measure | 2:1 lookdev | Portrait rig (final) | Reference |
|---|---|---|---|
| Image p95 | 0.297 | 0.415 | 0.583 |
| Image median | 0.182 | 0.182 | 0.131 |
| Side hair median | 0.111 | 0.092 | 0.124 (top hair) |
| Lit skin median | 0.299 | 0.417 | 0.572 |

The face measures against the norms: only four remain outside one spread, which are the face width (143.3 mm, z 1.9), the eye width (27.2 mm, z −1.6), the upper lip projection (1.3 mm, z −1.5) and the jaw to face ratio (0.65, z −1.2). The lip balance is back inside, and the lip wrap is 35.4 degrees against the norm of 35.5.

The Release suite passed 130 of 130, and the asset-authoring tests passed 51 of 51 by the end. The frame-spike walk draws no characters, so I did not rerun it for the night's work. The hallway rebaked each time with 0 percent light change.

## Open issues

- The face still reads as computer-generated beside the reference. The lips are full and smooth, and the mid-face is soft in three-quarter view. The sculpt tool can shape it, but the values need to be judged on the render.
- The hair still reads as a helmet of cards at the part, where the crown's cards show a jagged edge. The side hair is darker than the reference (0.092 against 0.124).
- Hair needs self-shadowing with deep opacity maps, and the cards should be generated from the strands, so the groom is authored once.
- The close-up cost of +1.0 ms at 1.2 m is over the plan.
- The inside-the-eye fissure search reports a leak on both eyes. This was already so before; the eye width and height measures are unaffected.
- A photo capture sometimes lands in the middle of a blink, so `photo_capture` needs a way to hold blinks.
- The top's waist hem and the trousers' twill are unchanged.
