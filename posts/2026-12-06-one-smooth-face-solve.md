---
title: Fitting a head to photographs with one smooth solve
date: 2026-12-06
order: 1
summary: One regularised least-squares solve for the head and the cameras replaces a hundred sculpt strokes, with tests that show where it can be trusted.
topics: faces
cover: /images/2026-12-06-one-smooth-face-solve/front-clay-before-after.jpg
---

Mara's face had been fitted to my reference photographs by a long series of local sculpt strokes. Each stroke fixed one measured miss: a nose width, a lip height, a jaw point. After about a hundred of them the head matched the photographs at the measured points and still looked wrong. The forehead was a bump that then receded sharply, the jaw needed more work, and the whole face was full of bumps and lines. The strokes overlapped, and where they overlapped they fought each other.

I stopped fitting stroke by stroke and fitted the whole head's shape and the photographs' cameras in one least-squares solve, in a space of shapes that cannot make lumps. This post explains how that solve works, why a quantity that no measurement touches can wreck it silently, and the tests I use to decide whether it can be trusted. It continues [the contour strokes and smoothness measures of the previous days](/posts/2026-12-05-smooth-surface-and-outline/). The reference photographs stay outside the repository; every picture here is my render.

> **In short**
>
> - **Goal:** one smooth head shape that explains all the reference photographs, in place of a hundred overlapping strokes.
> - **Approach:** solve for the shape, as a sum of the smoothest left-right symmetric patterns of the mesh, and the four cameras together, with each measurement divided by its expected error.
> - **What worked:** a chin-edge measurement that fixed a 4.5 mm error no global check had caught, and leave-one-out tests that chose the configuration.
> - **What did not:** a shading term that improved every fitted photograph and worsened the held-out ones, and a synthetic test whose own truth changed size between meshes.
> - **Result:** one stroke replaces 103, the rms bump fell from 0.100 to 0.091 mm, and the face is wider by about 4 mm at the cheeks, which two independent halves of the data both support.

![Front view of Mara's head in clay, before and after the solve](/images/2026-12-06-one-smooth-face-solve/front-clay-before-after.jpg "Left: the head after about a hundred strokes. Right: the head after the first applied solve. Lit from the front.")

## Why strokes fail and a solve does not

Each measurement says something like "the outline of the head along this ray is at this distance". A stroke satisfies one such statement locally and ignores the rest, and the next stroke can undo part of it. A solve writes every measurement as a residual, stacks them, and finds the shape that makes all of them small at once, with trade-offs set by weights and not by the order in which I worked.

Photographs alone do not decide a shape. A head has tens of thousands of vertices and the photographs give a few thousand measurements, mostly along silhouettes. Many shapes fit equally well, and most are lumpy. The remedy is regularisation.

> **Background: regularised least squares.** Least squares finds the unknowns x that minimise the summed squared residuals, |A x − b|². With too few measurements there are many solutions. A penalty on |x|², weighted by a stiffness, selects one that fits the data and keeps x small. Each measurement is first divided by its expected error, so a precise one counts for more than a rough one. The penalty is a prior in the Bayesian sense: it states what I believe about the answer before looking at the photographs. For each region the result also shows whether the data pinned it or the prior did.

![Overview of the solve](/images/2026-12-06-one-smooth-face-solve/solve-overview.svg "The photographs' measurements and the priors feed one solve for shape and cameras. The result is checked on photographs it did not use and on a face with a known answer.")

## A space of shapes without lumps

The unknowns are not vertex positions. They are coefficients of a small set of smooth displacement patterns, each moving the skin along the head's surface normal.

> **Background: manifold harmonics.** A vibrating drum has natural patterns, slow ones with one big bulge and fast ones with many small bulges. A mesh has the same thing: the eigenvectors of its Laplacian operator, the matrix that compares each vertex with its neighbours. The slowest is the flattest, and eigenvalues grow with spatial frequency. Any displacement is a sum of these patterns. If I allow only the lowest few hundred, no combination can contain a lump smaller than their shortest wavelength. Smoothness is built into the space and not checked afterwards.

I use the 600 smoothest patterns that are symmetric left to right, with wavelengths down to about 8 mm. The prior allows each a change of about 0.5 mm, less the more the pattern bends over 60 mm. Two details mattered more than I expected:

- **Rippled patterns.** My first version built the patterns by blending values from 4 mm clusters of vertices. The blend left ripple: a 50 mm pattern kept a quarter of its size as 5 to 10 mm bumps. Each pattern is now re-solved on the vertex mesh itself with the mesh's own stiffness matrix, so the prior sees its true roughness.
- **The cameras.** Camera positions are unknown, so the solve treats the four cameras as unknowns beside the shape, as in bundle adjustment. A camera fitted by hand to a wrong shape bends the shape to match it. One result: the photograph I had labelled a 90° profile solves to a 55 to 57° view.

All four photographs enter as residuals in millimetres on the head's surface: the silhouette rays, which are two-sided where skin meets the plain wall and one-sided where hair hides the edge, the jaw border over the hair in the profile photograph, and 478 facial landmarks weighted by the detector's own error at that viewing angle, which I measured on my renders.

## The chin that nothing measured

The first solve I applied passed every gate and made the chin 4.5 mm longer. Through the solve's own front camera, the chin's edge sat 5 mm below the edge in the photograph. On identical review cameras, the distance from the lip seam to the chin, as a fraction of the pupil spacing, went from 0.613 to 0.676. The photograph measures 0.564.

The cause was a missing measurement. From the front, the bottom of the chin is skin against skin over the neck, so there is no silhouette, and I had given the detector's jaw landmarks zero weight because they are outline points. Nothing in the data said where the chin ended. The profile camera's scale was also free, because a profile shows only one pupil. The scale fell by 5.6 percent and the face grew to fill the outline. This is a general failure of regularised fits: a quantity that no measurement touches moves freely wherever the prior is weak, and every global check can stay green.

The fix was a measurement. The underside of a chin darkens as it turns from the light, and the lit neck begins right at the silhouette, so a dark-to-bright step along rays from the lip seam marks the edge. On my own front render, where the true silhouette is known, it lies on it to 0.43 px rms. With this edge the chin fits to 0.81 mm, the profile scale stays within 1.1 percent and the lip seam to chin ratio is 0.629. In a synthetic test, a chin made 4 mm longer was recovered by 2.95 mm with the edge and by 2.02 mm without.

The face also came out 4 to 6 mm wider at the cheeks. Before accepting that I split the data:

| Width at cheek level (mm) | |
|---|---|
| Before the solve | 125.3 |
| Front photograph alone | 129.7 |
| The three side photographs alone | 129.3 |
| All four, applied | 131.6 |

Two independent halves of the data agree on a width about 4 mm greater than the old head, which makes the change believable.

![Profile view in clay, before and after the solve](/images/2026-12-06-one-smooth-face-solve/profile-clay-before-after.jpg "Profile view in clay, same camera. Left: before. Right: the first applied solve.")

## Testing a solve

A solve that fits its photographs proves little, because a flexible model can fit almost anything. I use two tests.

> **Background: leave-one-out validation.** Remove one photograph, solve with the others, and measure how well the result predicts the photograph that was held out. If the held-out error is no worse than with that photograph's constraints included, the model generalises. If fitted photographs improve while held-out ones get worse, it is overfitting. I use it to choose settings: each prior and contour is kept only if it helps a held-out photograph.

> **Background: a synthetic gate.** Real photographs have unknown truth, so I also test on a face whose shape I know. I add a known smooth change, such as bumps and a longer chin, to the current head, render the rays the photographs would measure with their real cameras and hair, and solve blind from the unchanged head. The gate is an error under 0.5 mm rms. It asks whether the solver recovers a shape when the answer exists.

Leave-one-out chose the configuration. From a start in which the 103 old strokes had been dissolved into one stroke that keeps only the smooth part of what they did, I compared the plain solve with a variant that pulls toward the base head where the data is weak. The plain solve predicted the held-out photographs better: front landmarks 1.46 against 1.68 mm, front chin 1.09 against 1.33 mm, and the 50° outline 0.87 against 1.29 mm. It became the default.

The held-out front photograph gets worse from every start. On synthetic data, where the photographs agree by construction, no held-out photograph gets worse, so the solver does not overfit. The real photographs disagree with each other: solved from the three side photographs, the front's brows sit 1.4 mm low and its mouth and chin 1.0 to 1.3 mm high. The disagreement belongs to the data and not to the method.

## The synthetic gate failed in its own test

After the dissolve, the synthetic recovery failed on three of six seeds, with errors from 0.42 to 0.56 mm against the 0.5 gate, and every region about 0.08 mm worse than before. The cause was in the test. Its truth bumps were centred at points in space, so on different meshes they had different sizes on the surface: the forehead bump measured 3.27 mm on one mesh and 3.63 on the other. Anchored on the surface, both starts give the same error. The gate now runs two ways. With every outline ray exact, as if the hair were tied back, all six seeds pass at 0.36 to 0.42 mm. With the hair as it is, errors are 0.42 to 0.57 mm and two seeds fail, in the forehead and the jaw corner.

The solver recovers a known face when the photographs show it. What it lacks with the real photographs is information at the hair.

## The forehead, and a shading term I left off

The hair covers the forehead in every side photograph, so the photographs give only a bound: bare skin that is visible must lie inside the head's outline. I first read the photographs as indifferent between two forehead shapes, because both solved to the same total misfit. That was wrong. A forehead taken back to the base head leaves visible skin up to 10 mm outside the head in the 50° photograph. The solve from that candidate satisfied the bound by turning the side camera, and only leave-one-out caught it: the held-out 50° photograph fits to 0.84 mm from the applied forehead and 1.16 mm from the candidate. A camera that moves to hide a shape change is a warning sign for every solve of this kind.

![Side view of the forehead, applied and rejected](/images/2026-12-06-one-smooth-face-solve/forehead-side50-applied-vs-rejected.jpg "Clay through the 50 degree camera. Left: the applied forehead that the visible skin requires. Right: the rejected forehead from the base head.")

I also tried giving the solve the photographs' shading, with the lighting refitted at every step. It improved every fitted outline and worsened the held-out ones, for example the 50° outline at 0.95 against 0.84 mm. By my rule that is overfitting, since the shading contains hair shadow, sheen and makeup, so the term stays off.

## Results

One stroke replaces 103 in the sculpt layer. The built head's rms bump fell from 0.100 to 0.091 mm and the largest from 1.06 to 0.47 mm, and the face is about 4 mm wider at the cheeks. The applied forehead still reads as a bulge at the brow and then a slope, because the photographs measure its projection only from the brow to about 60 mm above the pupils. Above that the slope continues the starting shape and is not a measurement. The forehead's top and the jaw corner need photographs with the hair tied back.
