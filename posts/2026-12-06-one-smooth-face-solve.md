---
title: One smooth face solve in place of a hundred strokes
date: 2026-12-06
order: 1
summary: I replace stroke-by-stroke face fitting with one regularized least-squares solve for the head's shape and the photographs' cameras, and validate it by leaving photos out and by a synthetic test.
tags: tools, assets
cover: /images/2026-12-06-one-smooth-face-solve/front-clay-before-after.jpg
---

Mara's face had been fitted to my reference photographs by a long series of local sculpt strokes. Each stroke fixed one measured miss: a nose width, a lip height, a jaw point. After about a hundred of them the head matched the photographs at the measured points, and it looked wrong. I described the forehead as a big bump that then recedes sharply, the jaw as needing more work, and the whole face as full of bumps and lines instead of a smooth sculpted model. The strokes overlapped, and where they overlapped they fought each other.

I decided to stop fitting stroke by stroke. The new approach, which I called DF10, fits the whole head's shape and the cameras of the photographs together in one least-squares solve, in a space of shapes that cannot make lumps. This post covers how that solve works, how I checked it, and the checks that changed it. It continues the character work from the earlier posts on the [character tool](/posts/2026-12-02-character-tool/) and the [character panel](/posts/2026-12-02-character-panel-and-face/), and it follows the contour strokes and smoothness measures of [the previous days](/posts/2026-12-05-smooth-surface-and-outline/). The work is on the branch `characters/photoreal`. It is not merged and not pushed. The reference photographs stay in `Saved/Reference` and are never committed. Every picture here is a render of my own mesh.

![Front view of Mara's head in clay, before and after the solve](/images/2026-12-06-one-smooth-face-solve/front-clay-before-after.jpg "Left: the head before DF10, after about a hundred strokes. Right: the head after the first applied solve. Engine render, lit from the front, hair as it was that day.")

## Why strokes fail and a solve does not

Fitting a surface to measurements is an optimization problem. Each measurement says something like "the outline of the head along this ray is at this distance". A stroke satisfies one such statement locally and ignores the rest. The next stroke satisfies another and can undo part of the first. A solve states every measurement as one residual, stacks them, and finds the shape that makes all the residuals as small as possible at once, with the trade-offs decided by weights instead of by the order in which I worked.

Photographs alone do not decide a shape. A head has tens of thousands of vertices and the photographs give a few thousand measurements, most of them along silhouettes. Many shapes fit equally well, and most of them are lumpy. The standard remedy is regularization: add terms that prefer plausible shapes, so the solution is the smoothest shape that explains the data.

> **Background: regularized least squares.** Least squares finds the unknowns x that minimize the sum of squared residuals, |A x - b|². With too few measurements the problem has many solutions. Adding a penalty, |x|² weighted by a stiffness, selects one: the solution that fits the data and keeps x small. Each measurement is divided by its expected error first, so a precise measurement counts for more than a rough one. The penalty is a prior in the Bayesian sense: it states what I believe about the answer before looking at the photographs. A useful by-product is that the solution has a posterior. For each unknown, the data either pins it or leaves it to the prior, and that can be reported per region of the face.

Two choices define the solve: what the unknowns are, and what the prior says.

![Overview of the solve](/images/2026-12-06-one-smooth-face-solve/solve-overview.svg "The photographs' measurements and the priors feed one solve for shape and cameras. Its result is checked on photographs it did not use and on a face with a known answer.")

## The shapes the solve is allowed to make

The unknowns are not vertex positions. They are the coefficients of a small set of smooth displacement patterns, and each pattern moves the skin along the head's surface normal.

> **Background: manifold harmonics.** A vibrating drum has natural patterns, slow ones with one big bulge and fast ones with many small bulges. A mesh has the same thing: the eigenvectors of its Laplacian operator, the matrix that compares each vertex to its neighbours. The eigenvector with the smallest eigenvalue is the flattest pattern, and eigenvalues grow with spatial frequency. Any displacement of the mesh is a sum of these patterns. If I allow only the lowest few hundred, the solve cannot produce a lump smaller than the shortest wavelength among them, because no combination of those patterns contains one. Smoothness is built into the space instead of being checked afterwards.

I use the 600 smoothest patterns that are left-right symmetric. The patterns have wavelengths down to about 8 mm. The prior assigns each pattern an allowed size: a change of about 0.5 mm, less the more the pattern bends over 60 mm. The stiffer a pattern, the less it is allowed to move. I chose that setting by the leave-one-out test described below.

Three details mattered more than I expected:

- **Rippled patterns.** My first version built the patterns by blending values from 4 mm clusters of vertices. The blend left ripple: a pattern with a 50 mm wavelength kept a quarter of its size as 5 to 10 mm bumps. I now re-solve each pattern on the vertex mesh itself with the Rayleigh-Ritz method and the mesh's own stiffness matrix. The prior then sees each pattern's true roughness.
- **Which way the skin moves.** The displacement goes along the head's normals blurred over 8 mm (16 mm over the mouth), not along each vertex's own normal. A 12 mm move along the brow's own normals folded it into a 3 mm step, and the inside of the mouth stretched by 13 times.
- **The cameras.** The photographs were taken with unknown camera positions. The solve treats the four cameras as unknowns next to the shape, as in bundle adjustment. A camera fitted by hand to a wrong shape bends the shape to match it, so the two have to be solved together. One result came from this: the photo I had labelled as a 90 degree profile solves to a 55 to 57 degree view.

## What the solve measures

All four photographs enter as residuals in millimetres on the head's surface:

- **Outlines.** For each photograph, rays from the camera across the silhouette. The outline is two-sided where skin meets the plain wall. It is one-sided where hair hides the edge, because the visible skin must lie inside the head but the true edge is somewhere behind the hair.
- **The jaw border over the hair** in the profile photograph.
- **The front chin's lower edge**, described in the next section.
- **478 facial landmarks** from a face detector, each weighted by the detector's own error at that viewing angle, which I measured on my renders of the head.

Where the photographs decide little, the first version blended the shape toward a base head. That choice was later replaced by the plain solve, as the leave-one-out section explains.

![Profile view in clay, before and after the solve](/images/2026-12-06-one-smooth-face-solve/profile-clay-before-after.jpg "Profile view in clay, same camera. Left: before DF10. Right: the first applied solve, df10d.")

## The chin: an edge that nothing measured

The first solve I applied passed every gate and still made the chin 4.5 mm longer. Through the solve's own front camera the chin's edge sat 5 mm below the edge in the photograph. On identical review cameras the distance from the lip seam to the chin, as a fraction of the distance between the pupils, went from 0.613 to 0.676. The photograph measures 0.564.

The cause was a missing measurement. From the front, the bottom of the chin is skin on skin over the neck, so there is no silhouette, and the face detector's jaw landmarks are outline points that I had given zero weight. Nothing in the data said where the chin ended. In the profile camera the scale was free as well, because a profile shows only one pupil. The camera scale fell by 5.6 percent and the face grew to fill the outline. This is a general failure of regularized fits: a quantity that no measurement touches moves freely wherever the prior is weak, and every global gate can stay green.

The fix was a measurement. The underside of a chin darkens as it turns away from the light, and the lit neck begins right at the silhouette. `step_edges` in the solver finds that dark-to-bright step along rays from the lip seam. I tested it on my own front render, where the true silhouette is known. It lies on the mesh's silhouette to 0.43 px rms (0.79 px at most). On the photograph the samples scatter 0.10 mm. With this edge in the solve the chin fits to 0.81 mm with a mean of -0.01, the profile scale stays within 1.1 percent, and the lip seam to chin ratio is 0.629. About 5 degrees of head pitch between the photograph and my render accounts for roughly 0.03 of what remains. In a synthetic test, a chin made 4 mm longer was recovered by 2.95 mm with the new edge and by 2.02 mm without it.

The face also came out wider, by 4 to 6 mm at the cheeks. Before accepting that I split the data:

| Width at cheek level (y 30 mm) | mm |
|---|---|
| Before DF10 | 125.3 |
| Front photograph alone | 129.7 |
| The three side photographs alone | 129.3 |
| All four, plain solve | 131.5 |
| All four, applied | 131.6 |

Two independent halves of the data agree on a width about 4 mm greater than the old head, which made the change believable. I did not use the face detector's jaw width as evidence, because her hair covers the edges of her face and the detector places the oval on the visible skin.

## Checking a solve: leave-one-out and a synthetic gate

A solve that fits its photographs proves little, since a flexible model can fit almost anything. I use two tests.

> **Background: leave-one-out validation.** Remove one photograph from the data, solve with the others, then measure how well the result predicts the photograph that was held out. If the held-out error is no worse than the error with that photograph's constraints included, the model generalizes. If fitted photos improve and held-out photos get worse, the model is overfitting its data. I use this to choose settings, not only to report quality: the stiffness, the form of the prior and each contour are kept or dropped by whether they help a held-out photograph.

> **Background: a synthetic gate.** Real photographs have unknown truth, so I also test the solver on a face whose true shape I know. I take the current head, add a known smooth change, such as bumps and a longer chin, and render the rays the photographs would measure with their real cameras and their real hair visibility. I then solve blind from the unchanged head and compare the recovered shape to the known one. The gate is an error under 0.5 mm rms. It answers a different question from the leave-one-out test: not "does it predict a photograph" but "does it recover a shape when the answer exists".

With the first four-photograph solve, the synthetic recovery was 0.44, 0.45 and 0.43 mm over seeds 1 to 3. The leave-one-out results were mixed:

| Held out | Outline | Landmarks | Chin | Jaw |
|---|---|---|---|---|
| Front | none | +0.32 | +0.28 | none |
| 50 degree view | +0.20 | -0.09 | none | none |
| 33 degree view | +0.02 | +0.20 | none | none |
| Profile view | -0.15 | -1.02 | none | +0.33 |

Each cell is the held-out error of the solved shape minus the error of the shape before the solve, so a negative value is an improvement. The held-out front chin was worse because the side photographs alone cannot place it, which is what the chin edge was added for.

The smoothness gate also improved. Over the built head (`face_smoothness`, the bump measure from the previous days), the rms bump fell from 0.100 to 0.091 mm and the largest from 1.06 to 0.47 mm. The forehead went from 0.144 to 0.117 and the mouth ring from 0.134 to 0.085.

## The solve as an MCP command

The editor's MCP server got a command for this, `character_face_solve`. It runs the solver with the system Python and returns the report: for each photograph, the solved camera and the outline, contour and landmark residuals in millimetres, and for each region of the face how much the photographs decided and how much the surface stretched or bent. `hold` leaves a photograph out and reports how well the solve predicts it. `drop` leaves a contour out for comparisons. `apply` adds the result to the sculpt layer as one stroke, and `character_build` then makes the mesh. The command works on Mara only, since the solve is set up on her layer and my photographs, and every argument is validated before anything runs: the tag must be a plain name, `hold` one of the four photographs, and `drop` of the form `view:contour`.

Through the Release MCP server I checked the three refusal paths and then ran a held-out three-quarter solve in 75 s. The held-out outline was 0.98 mm with the solved shape against 0.90 mm with the current one. A solve started from the applied shape moves it by only 0.45 mm rms, so a repeat is stable.

## Dissolving the old strokes and choosing the configuration

The sculpt layer still held 103 strokes under the solve. A solve on top of strokes keeps their detail, and a solve keeps whatever it starts with. `face_solve.py dissolve` replaces them with one stroke that keeps the smooth part of everything they did and keeps their fine detail only in the eyes, lids and lips. The first attempt also discarded what an old skin-smoothing stroke had done to the base mesh's own bumps, and the built head came back at 0.103 mm rms against a gate of 0.1. The dissolve now keeps those bumps smoothed, and a test covers it.

From the dissolved start I held each photograph out in turn and compared two configurations: the plain solve and the "toward the base head" solve from before. The plain solve predicted the held-out photos better.

| Held out | Plain solve | Toward the base head |
|---|---|---|
| Front landmarks | 1.46 mm | 1.68 mm |
| Front chin | 1.09 mm | 1.33 mm |
| 50 degree outline | 0.87 mm | 1.29 mm |

The plain solve became the default, including in the MCP command. After applying it the fits were 0.79 for the 50 degree outline, 0.88 for the 33 degree outline, 1.04 for the profile, 0.81 for its jaw and 0.80 mm for the front chin, each equal to or better than the first solve.

One result needed an explanation. The held-out front photograph gets worse from every start, including the base head. On synthetic data, where the photographs agree by construction, no held-out photo gets worse (`synth --hold`), so the solver does not overfit. The real photographs disagree with each other. Solved from the three side photographs, the front's brows sit 1.4 mm low and its mouth and chin 1.0 to 1.3 mm high. Her mouth and chin also sit about 1 mm to one side in that photograph, which a left-right symmetric basis cannot follow. The disagreement belongs to the data and not to the method. The next post covers what the extra photographs changed.

I also made the midline check read true curvature. It had flagged a bend under the chin of 0.694, which was the second derivative of a curve at a steep tangent. As curvature the value is 0. What remains above 0.08 per mm is anatomy: the nasion, the nose tip, the lips and the chin.

For a blind comparison I wrote two more tools. `lineup` renders clay meshes through each photograph's solved camera, and each camera is checked against the solve to 0.08 px or better. `absheet` puts a photograph crop beside candidate renders in shuffled order, with the key in a separate file, so that I judge shape and not expectation. The sheet contains photograph pixels, so it stays in `Saved/FaceSolve/` and is not published.

![Front lineup in clay, three candidates](/images/2026-12-06-one-smooth-face-solve/lineup-front-before-now-candidate.jpg "The same front camera, clay, three candidates. Left: before DF10, 103 strokes. Middle: dissolved layer plus one solve. Right: a candidate with the forehead taken back to the base head.")

## The forehead, measured from below

The hair covers my reference's forehead in every side photograph, so the photographs give only a bound there: bare skin that is visible must lie inside the head's outline. I had first read the photographs as indifferent between two forehead shapes, because both solved to the same total misfit. That reading was wrong.

In the 50 degree photograph, bare skin reaches the hair at the temple, 17 to 60 mm above the pupils. The shape with the forehead taken back to the base head leaves visible skin up to 10 mm outside the head, which cannot be: 12 rays in that photograph and 5 in the three-quarter photograph. The solve from that candidate satisfied the bound by turning the side camera, with pitch +1.8 degrees, roll -1.3 degrees and scale +1.7 percent. That moved the exact outline of the nose bridge off by 0.6 mm. Only leave-one-out caught it. The held-out 50 degree photograph fits to 0.84 mm from the applied forehead, 1.16 from the candidate with the forehead back, and 1.36 from a narrower version. With the camera held fixed, the forehead leaves the exact rays unchanged, because those rays are all on the bridge and cheek. The forehead acts through the bound and through the camera, and a camera that moves to hide a shape change is a warning sign for every solve of this kind.

I added `face_solve.py bounds`, which lists each photograph's outline rays by height, with the error of the exact rays and the skin margin of the bound rays, and a test on a sphere covers it.

![Side view of the forehead, applied and rejected](/images/2026-12-06-one-smooth-face-solve/forehead-side50-applied-vs-rejected.jpg "Clay through the 50 degree camera. Left: the applied forehead that the visible skin requires. Right: the rejected forehead from the base head.")

The applied forehead still reads as a bulge at the brow and then a slope back. The photographs measure its projection only from the brow to about 60 mm above the pupils. Above that the slope continues the starting shape and is not a measurement. That is the part of my complaint the photographs cannot settle.

## Shading as a measurement, built and left off

I also tried to give the solve the photographs' shading in addition to their outlines (`--shading σ`). Plain skin pixels are fixed on the mesh by triangle and barycentric coordinates. For each photograph a second-order spherical-harmonic lighting is refitted by least squares at every step, so the lighting is projected out and does not count as a shape change. The normal derivatives are exact, and tests check both Jacobians against finite differences. On synthetic data a σ of 0.5 lowers the error from 0.50 to 0.43 mm on average. On the photographs it improves every fitted outline. Held out it is worse: the 50 degree outline 0.95 against 0.84, the 33 degree outline 0.95 against 0.90, and the profile jaw 0.88 against 0.85. By the rule I set, a change that improves fitted photographs and not held-out ones is overfitting, so shading stays off. The photographs' shading contains hair shadow, sheen and make-up, which are not shape.

## The synthetic gate failed, and the failure was in the test

After the dissolve, the synthetic recovery failed on three of six seeds: 0.42, 0.51, 0.56, 0.44, 0.52 and 0.44 mm against a gate of 0.5, with every region about 0.08 mm worse than the previous start. I could not find the cause that evening.

I found it that night, and it was in the test. Its truth bumps were centred at points in space, so on each mesh they had a different size on the surface: the forehead bump was 3.27 mm on one mesh and 3.63 on the other. They are now anchored on the surface, and both starts give the same error. The gate now runs in two forms:

- With every outline ray exact, as if her hair were tied back (`synth --exact-all`): all six seeds pass at 0.36 to 0.42 mm, and the cameras are recovered within 0.8 degrees.
- With her hair as it is: 0.42 to 0.57 mm, so two seeds fail. The excess is in the forehead and the jaw corner, where hair leaves only bounds.

So the solver recovers a known face when the photographs show it, and what it lacks with the real photographs is information at the hair. That distinction decided what to do next: ask for photographs with the hair tied back, which the next post covers.

## Results

- One stroke replaces 103 in the sculpt layer, and the solve defaults to the configuration that the leave-one-out test chose.
- The built head's rms bump fell from 0.100 to 0.091 mm, and the face is wider by about 4 mm at the cheeks on the evidence of two independent data halves.
- The chin edge has its own measurement, which fixed a 4.5 mm chin growth that every global gate had missed.
- The synthetic gate passes with the hair exact and fails on two of six seeds with the hair as it is, by at most 0.07 mm.

## Open issues

- The forehead's top and the jaw corner rest on bounds and priors, because the hair hides them. They need photographs with the hair tied back.
- Left-right differences in the chin and cheeks are not modelled.
- I still have to judge the faces on the blind sheet by eye.
