---
title: Finding lumps in a surface: curvature, patches and clay
date: 2026-12-19
order: 1
summary: How I measure a lump or a flat spot on a character mesh, what caused the lumps I found, and how real muscle shapes smoothed the shoulders and back.
topics: body
cover: /images/2026-12-19-finding-lumps-in-a-surface/upper-back-before-after.jpg
---

After the [anatomy rebuild](/posts/2026-12-18-muscles-and-bones-from-medical-data/) the sizes of the body were right, but the surface still looked wrong in places. Bumps and dents appeared that had no counterpart in a real body: a ridge where one muscle ended, a pit behind the knee, a flat spot on the shoulder. I could see them in some lights and not in others, which is a poor basis for fixing anything.

I needed a way to find these faults reliably, to give each one a number with a limit, and to trace each to the part underneath that caused it.

> **In short**
>
> - **Goal:** find every lump and flat spot on the body, say how large each is, and remove the ones that real anatomy does not explain.
> - **Approach:** look at the body as neutral clay under side light, then measure how far each skin point stands over or sinks under a smooth surface fitted to its neighbours.
> - **What worked:** a patch-fitting lump check with stated limits, tracing each lump to a missing or badly joined solid, and real muscle shapes for the shoulder and back.
> - **What did not:** several softer joins removed a lump but made the arm slide on its bone, so I took them back. My first table of results also used the wrong scale for one body.
> - **Result:** the knee pit and the shoulder ridges are gone, the upper back is far smoother, and four lumps remain on the bare body, each with a named cause.

![The upper back of the clay figure, before and after, in side light and as a curvature map](/images/2026-12-19-finding-lumps-in-a-surface/upper-back-before-after.jpg "The upper back from behind. Left: before. Right: after the real muscle shapes. Top: side light on neutral clay. Bottom: curvature map, red ridges and blue dents.")

## Judging form in neutral clay

The eye judges form from shading, and shading is easy to fool. Skin colour, texture and clothing all add brightness changes that have nothing to do with shape. A model shown as uniform grey clay removes them, so every tonal change left is a change of surface angle.

Light direction matters as much. A light behind the viewer flattens the form. A light from the side, grazing the surface, puts a lit side and a shadowed side on every swelling, and makes shallow dents show.

I drew the body in a plain grey base layer under raking light, with each fault marked by a numbered circle. I added contour lines every 5 mm of height as well. On an even form the lines are smooth and evenly spaced, and a lump bends them. Contours showed an unevenness between left and right that the shaded views had not.

Pictures find problems, but they do not give a limit. For that the faults needed numbers.

## Measuring a lump

There are two ways to turn "this looks lumpy" into a number.

**Curvature.** The curvature of a surface says how fast it turns. A smooth body has curvature that changes slowly. I computed it at each point of the mesh and removed the broad, smooth part, so what is left is the fine structure: ridges where the surface turns sharply outward and dents where it turns inward. I checked the calculation on a test sphere and a test cylinder, where the correct answer is known, and it matched. The result is a list of numbered dents and ridges by region.

**Patch fitting.** For each skin point, I fit a smooth quadratic patch, a gently curved sheet, to the skin around it. I did this at two sizes, 4 cm and 7 cm across. I then measured how far the point stands over the patch or sinks under it. A point that stands 3 mm over a smooth fit of its surroundings is a bump, whatever the lighting.

![A skin cross-section with a bump over a dashed smooth patch](/images/2026-12-19-finding-lumps-in-a-surface/profile.svg "The check measures the gap between the skin and the smooth patch fitted to its surroundings.")

The limits are stated: bumps over 1.5 mm at the small size or 2.5 mm at the large size, and hollows over 2 or 3 mm. A real body has real folds, so the check treats those separately. The armpit, the furrow down the spine and the kneecap are named forms with a wider limit of 4 mm and 6 mm. Forms that the character's own design draws on purpose, such as a skin stroke over a tendon, are allowed the height they were drawn with.

The check exposed a fault in itself. I used an approximate nearest-neighbour search at first, which moved the same skin's lumps by up to 2.6 mm from one run to the next. A measurement that changes with the run cannot judge a 1.5 mm limit, so the search is now exact.

A second gate measures creases rather than lumps. For each region it records the fold angle between neighbouring triangles. I calibrated it on spheres: with edges of 5 mm and 11 mm a sphere folds 2.9 and 5.7 degrees, and passes, while a creased surface fails. The gate therefore measures creases, not how dense the mesh is.

## What caused the lumps

Each lump pointed to a solid beneath the skin, so most fixes added or reshaped a solid rather than smoothing the skin.

- **The chest wall.** A slab of padding on the chest wall ended in a ridge, an arm's skin weights cut across the area, and the laying step left the skin 5 to 6 mm off its surface. I replaced the slab with a single mound that fades out behind, and put the skin exactly on its surface.
- **A distance bug.** A solid's distance estimate could read far too near when the point was off the solid's bounding box, and the field jumped 9 mm. The estimate is now bounded by the box.
- **The knee.** The inner back of the knee had a pit 10 to 24 mm deep between three muscles. The broadest part of the thigh bone behind it, the medial condyle, was missing from the skeleton. I added it, and the knee is now 1 mm wider.
- **The wrist.** The forearm bones stopped flat at the joint and stood 4 to 5 mm proud of the skin. They now run on and end rounded.
- **The shoulder.** The middle and back heads of the deltoid, the shoulder blade and its spine met abruptly, so I softened their joins by 18 to 24 mm. The fat over the shoulder tip is no longer thinned.

![The backs of both legs, before and after the knee fix](/images/2026-12-19-finding-lumps-in-a-surface/knee-pit-before-after.jpg "Curvature map of the legs from behind. Left: the dark blue pit behind the knee. Right: after the missing bone was added.")

## What I took back

Some fixes removed a lump and broke something else, which the motion tests showed.

- Softer joins on the inside of the arm, plus an extra muscle and a pad of fat in the armpit, made the hanging arm meet the chest sooner. Its corrective shapes grew from 3 to 10 mm and the skin slid on the bone.
- Softer joins on the latissimus and the lower pectoral made a girth of the chest grow by 8 mm.
- Softer joins on the collar bone and the upper trapezius changed nothing that I could measure.

I reverted all three. A smooth surface that fails in motion is not an improvement.

## Real shapes for the shoulder and back

The back and shoulder faults had a different cause. The dataset's first part had no trapezius, erector or deltoid shapes, so those muscles were table rows, simple modelled forms sized to measurements. Their ends and joins did not resemble the real muscles. A second part of the same anatomical dataset, 142.7 MB, holds them as real shapes, and its points match those of the first part.

- **Trapezius.** All three parts now come from the shapes. The lower part is sized to published CT areas at two vertebral levels, the only part that crosses them. The upper and middle parts are set at the source's volume less 40 percent, as the rhomboids are. The upper part now rises to the base of the skull, as the real one does.
- **Erectors.** The muscles along the spine come from the shapes and are sized level by level to CT. The set has no multifidus, so at the lowest lumbar level the shapes hold about a third of the CT area, and the sizing grows those rows outward over where the muscle lies.
- **Deltoid.** The three heads are cut square to the arm bone, in the bone's own axes, so that the source's hanging arm and the character's held-out arm agree. They are sized to the volume of young women, 390 mL, and measured on the finished solids instead of the mesh, because the mesh ovals came out 12 percent bigger. The heads share the volume as the source's do. I found no published split by head for women.

| Measure | Before | After |
|---|---|---|
| Upper back: noise score | 11.5 | 6.2 |
| Upper back: dents / ridges | 11.8 % / 12.2 % | 3.6 % / 3.3 % |
| Shoulder-top fault pair, curvature | 215 / -193 | 71 / -123 |
| Deltoid volume (range 352 to 429 mL) | 344 mL, under | 389 mL, in range |

## A check that used the wrong scale

My first results table for the lump check was wrong. It reported the bare body going from 15 lumps to 4, but the 15 came from the approximate search and from a half-changed body, and the list of named real forms had grown in between. The finished skin's figures were also off, because the finished body is 0.943 of the bare body's size and the check looked up its regions without that scale, by up to 90 mm. When the regions mapped correctly, the build I had been calling better failed the fold gate on the trunk and had 10 lumps on the finished skin.

I corrected the table and the mapping. For any comparison, both builds now go through the same check on the same version of the data.

## Results

- **The knee pit is gone.** Its depth was 9.9 mm before.
- **The shoulder tip** on the finished skin fell from 5.0 to 3.8 mm.
- **The upper back** is much smoother, as the table shows, and the shoulder-top ridge and dent pair is smaller.
- **The bare body has four lumps left,** each with a cause: a fold at the lower chest of 6.4 mm against a limit of 6, a hollow above the shoulder blade's spine, the shoulder tip at 3.6 mm, and a bump at the front of the shoulder.

The finished skin has more, mostly around the armpit, where the inner joins have to stay firm for motion. Both motion tests also still failed at this point, and their worst points were on the sports top's armholes rather than on the skin. That is the garment's fit, which the [next post](/posts/2026-12-21-whole-body-under-separate-clothes/) covers.
