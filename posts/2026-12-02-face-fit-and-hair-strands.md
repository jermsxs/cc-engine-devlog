---
title: Fitting a face to measured norms, and hair as fibres and strands
date: 2026-12-02
order: 4
summary: Fitting Mara's face to measured norms, fixing a lens clamp that distorted portraits, and shading hair as Marschner fibres and real strands.
topics: faces, hair
cover: /images/2026-12-02-face-fit-and-hair-strands/face-fitted-engine.jpg
---

After the shading and authoring tools, Mara was still short of the reference portrait, and the faults were no longer matters of a few values. Some were geometry that no shading could hide: the face had drifted away from any human proportions. Others were limits of the renderer, since hair was drawn as flat cards and a camera lens did not do what its label said. This post covers a face fitted by measurement, the lens fault that distorted every portrait, and a hair renderer built on fibres and strands.

> **In short**
>
> - **Goal:** move Mara's face and hair from hand-tuned values to measured, physically based ones.
> - **Approach:** measure the face against published norms and solve for the controls that fix it, correct the camera, shade hair as Marschner fibres, and draw real strands with a level of detail.
> - **What worked:** the fit moved the face width from 155.5 to 143.3 mm and the lip wrap from 23.9 to 35.4 degrees, and the strands removed the sheet-like look of cards.
> - **What did not:** the fit alone could not set the lip wrap, because no available shape target moves it.
> - **Result:** four face measures remain outside one spread of the norm, and the strands cost +0.48 ms from the start position, which is over my plan at close range.

![Mara's fitted face in the lookdev scene](/images/2026-12-02-face-fit-and-hair-strands/face-fitted-engine.jpg "Mara after the face fit: a narrower face, larger eyes and a wider mouth than before.")

## A face measured against norms

> **Background: facial anthropometry.** Anthropometry is the measurement of the body. For faces there are standard landmarks (nose tip, base of the nose, mouth corners, chin point) and published statistics for the distances between them, from surveys of real people. A norm is a mean and a spread, so a measurement can be reported as a z score: how many spreads it lies from the mean. Norms do not define a good face. They give a plausibility check that stops a character drifting away from human proportions.

I had built Mara's face by eye until it drifted. Three numbers showed it: the red of her upper lip was 13 mm tall where people average about 8, her mouth was 39 mm wide against about 50, and her face was 155 mm across the cheekbones against about 130.

A tool finds the landmarks on the built head and reports each distance against approximate norms for young adult women, with a z score. I used the norms only as a plausibility check, not to match anyone's likeness. Getting the measurement reliable took three corrections:

- **Front profile only.** The deepest midline point over all skin was the upper lip's inner lining, which the search took for the base of the nose.
- **Eye openings by rays.** The skin is closed over the sockets, so I cast rays from inside each eyeball. The open patch straight ahead is the opening.
- **Lips against the chin.** The first fit pushed the mouth into a pout that passed the lip-projection norm, because Mara's chin sits back. Facial convexity (forehead, base of the nose, chin) now catches that.

The fit works in four steps. Each control (head width, cheeks, chin, eye size, mouth width, lip heights, nose width) is nudged both ways and the change in every measure recorded. A measure that responds very differently in the two directions is a landmark jumping, and is left out for that control. A bounded, damped least-squares solve then asks only for the measures outside half a spread of the norm. Finally the proposal is built and measured again, so the result is checked and not assumed. I rejected one proposal by eye because it produced a pout.

| Measure (mm) | Norm | Before | Fitted |
|---|---|---|---|
| Face width (zy-zy) | 130 ± 7 | 155.5 | 143.3 |
| Jaw width | 95 ± 7 | 97.4 | 93.2 |
| Eye width | 30.5 ± 2 | 24.9 | 27.3 |
| Between the eyes | 31.5 ± 3 | 39.5 | 33.5 |
| Mouth width | 50 ± 4.5 | 38.6 | 43.4 |
| Lower face (sto-gn) | 47 ± 5 | 42.0 | 46.1 |

Measures off the norm fell from 12 (6 far off) to 8, with one far off. The fitted face is narrower and reads as an adult where the old one read wide and childlike.

## The lens that was never longer than 33 mm

A portrait at 85 mm from 1.3 m looked wrong: the nose and lips looked swollen. The cause was in the renderer. Photo mode offers lenses from 12 to 200 mm, but the renderer clamped the vertical field of view to at least 30 degrees, which is about a 33 mm lens on Super 35. Every longer lens gave the same view, so my "85 mm" portraits were wide shots from close up, and a wide lens close to a face enlarges whatever is nearest. The floor is now 5 degrees, and a 200 mm lens is about 5.3 degrees.

## Lips that wrap round the teeth

Seen from above, real lips wrap round the teeth. The angle between the line from a mouth corner to the front of the upper lip and the line across the corners is 35.5 ± 3.5 degrees in women (transverse upper lip prominence, from a photogrammetry study by Menéndez López-Mateos and others, 2019). Mara measured 23.9 degrees. No shape target moves it: with two corner controls added, the fit reached 25 degrees and shrank the mouth to 40 mm to get there.

So the builder sculpts it. It measures how much deeper the corners must sit, then sets the mouth region back by that amount times (|x| / the corner's x)², fading over an ellipse around the lips' seam. The move applies to the base mesh and every expression shape, so smiles and blinks keep their forms. Mara went from 23.9 to 35.4 degrees, with the corners 6.1 mm back. Measuring this exposed three more faults: the mouth corner was the cheek, the mouth read 15 percent too narrow (it is 51.3 mm, not 43.4), and the lip paint stopped at two thirds of the mouth.

The lids and brows needed the same treatment. Lashes stood on a lit band of skin because I had found the lid margin with rays cast outward from inside the eye, which land 1 to 2 mm behind the visible edge. The edge is now what a camera sees: parallel rays from the front, where a ray is open if it reaches the eyeball with no skin before it. Brow tufts of 0.6 mm each read as black spikes at 85 mm, since a brow hair is about 0.1 mm wide, so they are now 0.3 mm and twice as many.

![The face before the lip wrap, the lid fix and the finer brows](/images/2026-12-02-face-fit-and-hair-strands/face-before-wrap.jpg "Before: the lips are a flat slab, a band of bare skin sits under the lashes, and the brows are black spikes (85 mm).")

![The face after the lip wrap, the lid fix and the finer brows](/images/2026-12-02-face-fit-and-hair-strands/face-after-lashes-brows.jpg "After: the lips wrap round the mouth, the lashes root on the lids' edge, and the brows are finer.")

## Hair as fibres

> **Background: the Marschner hair model.** Kajiya and Kay treated a strand as a line. Real hair is a translucent cylinder with a tilted scale surface, the cuticle. Marschner and others (2003) split the reflection into three lobes by light path: **R**, reflection from the outer surface, a white highlight; **TT**, light that passes through the fibre, visible when the light is behind the hair; and **TRT**, light that reflects off the inside of the back surface and leaves through the front, a second, coloured highlight shifted along the strand. Each lobe is a Gaussian along the strand, shifted by the cuticle's tilt. The hair's colour acts as absorption inside the fibre, so TT and TRT take its colour while R stays white.

![A schematic cross-section of a hair fibre with the R, TT and TRT paths](/images/2026-12-02-face-fit-and-hair-strands/fibre-paths.svg "A hair fibre in cross-section. R reflects off the outer surface, TT passes through the fibre, and TRT reflects off the back surface and leaves through the front.")

My earlier hair had two Kajiya-Kay lobes. They were not energy-normalised, so to keep dark hair from turning white under the flashlight I had held them down to about a fifteenth of a highlight, and dark hair then showed no sheen at all. The new shader is the Marschner form as games fit it: R, TT and TRT as normalised Gaussians around a 2 degree cuticle tilt, an azimuthal term, Fresnel at an index of 1.55, absorption by the hair colour, and terms for the light carried on through the hair, each bounce keeping 0.8 times the colour.

The first capture showed the key light's R highlight lying over the crown as one pale sheet. On real hair the tangents scatter a few degrees round the groom's flow, which breaks a highlight into glints. Each strand now tilts by its atlas column, with a small wave along it. A tilt of ±0.12 rad read as grey frizz, so I use ±0.08 rad with a 0.02 rad wave. The crown's median luma went from 0.279 to 0.170.

![The crown's highlight as one pale sheet](/images/2026-12-02-face-fit-and-hair-strands/hair-crown-sheet.jpg "Before the strand scatter: the key light's highlight lies over the crown as one pale sheet.")

![The crown's highlight broken into glints](/images/2026-12-02-face-fit-and-hair-strands/bust-crown-glints.jpg "After: each strand tilts slightly, and the highlight breaks into glints.")

## Hair as real strands

> **Background: cards and strands.** A hair card is a flat strip, two triangles per strip, with a texture of many strands and an alpha cut-out. It has no real depth, so it reads as a sheet. A strand is a ribbon a fraction of a millimetre wide, far thinner than a pixel, so at its true width it would flicker, covering a pixel in some frames and missing it in others. The standard fix is to widen the strand to one pixel and keep only the fraction of the pixel it really covers, as a coverage value, so that dithering and temporal anti-aliasing average the frames to its true partial coverage. Cost grows with the strand count, so far away fewer strands are drawn and each covers more.

Current games are moving from cards to strands, and I based mine on that practice. The builder grows 20,000 strands from the scalp (radius 0.04 mm), clumps them onto the cards' guide curves, tapers them and adds a few strays. On screen, the vertex shader turns each ribbon to face the camera and widens it to one pixel, and the pixel shader keeps the true coverage as a dither. In shadows strands widen to 0.3 mm. Past 1.5 m only (1.5 / distance)² of the strands are drawn, with a minimum of 15 percent, and the kept strands take over the coverage of the dropped ones, as the woods do with leaves. Strands have a budget of 500,000 triangles and Mara has 404,000.

## Results

Against the first reference portrait, in true 85 mm renders from 1.3 m with the flashlight off, the luma median is 0.186 against 0.178 and the saturation 0.278 against 0.257. On the norms, four face measures remain outside one spread: face width (143.3 mm, z 1.9), eye width (27.2 mm, z −1.6), upper lip projection (1.3 mm, z −1.5) and jaw to face ratio (0.65, z −1.2). The lip wrap is 35.4 degrees against a norm of 35.5.

The strands cost +0.48 ms from the player start in the hallway at 720p, against +0.60 ms before the level of detail, and +1.0 ms at 1.2 m. Forcing 15 percent of the strands at that distance saves 0.23 ms, so the strands' pixels are about a quarter of the cost. My plan allowed 0.8 ms for hair, so close range is over it, and I still need to measure at 1440p.

Open problems: the face still reads as computer-generated beside the reference, with smooth full lips and a soft mid-face in three-quarter view. The hair reads as a helmet of cards at the part, and it needs self-shadowing with deep opacity maps. The eye fissure search reports a leak on both eyes, as it did before, and it does not affect the eye measures.
