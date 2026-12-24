---
title: Building a body from the skeleton out, then fitting it to data
date: 2026-12-17
order: 1
summary: A character body built from bones, muscles and fat, with the skin laid over them, and fitted to measured anatomy so that it can be checked.
topics: body, gameplay
cover: /images/2026-12-17-body-from-the-skeleton-out/anatomy-body.jpg
---

After the character's face was finished, she needed a body that moves and reads as a body from every side. My first attempt matched a list of tape measurements and still looked wrong. It was too wide at the chest and hips, the legs looked like columns, and the seat was too shallow when seen from the side. A shape can match every number on the list and still be built from nothing that explains it.

This post is about replacing that body with one built the way a body is built: bones first, muscles fixed to them, fat over the muscles, and skin on the outside. It is also about checking the result against real anatomical data, because a body built this way has parts that can be compared with a real body.

> **In short**
>
> - **Goal:** a believable body, narrow seen from the front and deep seen from the side, that can be judged by measurement instead of by eye.
> - **Approach:** model the bones, 39 muscles per side and a fat thickness map as solids, and lay the skin on them. Fit those solids to published anatomy.
> - **What worked:** a set of 19 outline checks run before shaping anything, and a real woman's bone and muscle scans used as a reference.
> - **What did not:** the first body, made by solving for tape measurements, missed 10 of the 19 checks, and shaping it further by eye did not change that.
> - **Result:** the new body passes all 19 checks with no folded skin, and her face is unchanged to the bit.

![The first body, seen from eight sides](/images/2026-12-17-body-from-the-skeleton-out/first-body.jpg "The first body, front, three-quarter, side and back-three-quarter. It matched its tape measurements but was too wide at the chest, hips and thighs.")

## Why tape measurements are not enough

The first body started from a base mesh that comes with sliders, called shape targets. A solver turned those sliders until virtual tape measures read the sizes I had written down. Those sizes came from a survey of 1,986 women (ANSUR II), taken at the lean and full-figured ends of the range that the design asked for. She stood 1.75 m tall. Bones, muscles and the hollows between them were then added as brush strokes on the surface.

The method has a limit. A tape measure reads one circumference at one height. Many different shapes share the same set of circumferences, and the solver has no reason to prefer the one a real body would have. The surface also carries no information about what is beneath it, so a later change, such as a broader rib cage, has no meaning: only a slider moves.

To see how far off the first body was, I built the checks before changing anything. They need no modelling program. They report the outline of the body at every height from the front and the side, they cut sections across it at any height, and they test 19 measures against ranges, each with a stated reason. Examples are the waist against the hips, the knees against the hips, the depth of the seat seen from the side, and the gap between arm and body. The first body failed 10 of the 19.

## A body built in layers

The new body is built in the order a real one is.

- **Bones** are solids: the rib cage, pelvis, spine, long bones and kneecaps.
- **Muscles** are 39 solids per side. Each one is fixed to the bones at the places an anatomy text puts its ends.
- **Fat** is a map of thickness over the body, with extra pads at the seat, the hips and the chest.
- **Skin** is the mesh that is solved last.

> **Background: a smooth union of solids.** A solid can be described by a function that gives, for any point in space, the distance to its surface, negative inside. Combining solids with a plain minimum gives a sharp crease where two meet. A smooth minimum blends the distances near the seam, so a muscle runs into the next one the way tissue does. The skin is then placed at the fat's thickness outside that combined surface.

The skin mesh is moved onto that surface in under two seconds. Because of this, a size is no longer a mesh slider. It is an anatomy number: a broader rib cage, a deeper seat muscle, more fat over the hips. There are 26 of them, 9 for bone, 10 for muscle and 7 for fat.

![The bone and muscle solids](/images/2026-12-17-body-from-the-skeleton-out/muscles-and-bones.jpg "The solids the skin is laid on: bones in cream, muscles in red. The body is shown from the front, the side and the back.")

The figure follows from the anatomy. The waist comes from the rib cage tapering into the abdominal wall. The hips come from the pelvis and the seat muscles behind it, not from material pushed out to the sides. In the front view the width came off the rib cage, the hips and the outside of the legs, and the depth stayed in the chest, the seat and the thighs. She stands with her weight on one leg. In the clothed measures the knees came to 71.2 % of the hip width against a limit of 71 %, and a slightly narrower stance brought them to 70.8 %.

![The anatomy-built body, seen from four sides](/images/2026-12-17-body-from-the-skeleton-out/anatomy-body.jpg "The same four views of the anatomy-built body. The outline is narrower from the front and keeps its depth from the side.")

The result was a body that passes all 19 measures with and without clothing. The waist is 228 mm against hips of 354 mm, which is 64.5 %. The seat is 270 mm deep and the knees are 70.8 % of the hips. A full build takes 2 minutes 8 seconds, and the join to the head and the finishing take another 37 seconds.

Two things in this stage were worth knowing. A repainted body did not appear in the game, because the join to the head matches the body's colour to the neck and rewrites the map, so a repaint now runs the join again. The fine anatomy in the skin maps also became cheaper to produce: each texel of the body map asks the muscles how deep the fat fills the furrow beneath it. The grooves between muscles are therefore where the muscles are, and no sculpting step was needed.

## Fitting it to a real body

A body built from anatomy raises the question of whether its anatomy is correct. I had access to the Visible Human Female, a set of smoothed 3D models of a real woman's bones and muscles, measured from a cadaver at the University of Denver and published under CC BY 4.0 (Andreassen and colleagues, *Scientific Data*, 2023). I use it only as a check. It is never shipped.

Comparing the legs and seat against it found several faults.

- **The joints were in the wrong places.** The base rig's hip pivot sat about 40 mm too high, 14 mm too far back and 9 mm too far out, and the knee was 21 mm too far forward. The rig now takes only the hip's sideways correction, because moving the pivot down alone widened the hips by 9 mm.
- **Muscle volumes.** The thigh, calf and seat muscles take the shape of her sections at the volumes that MRI studies report for young women.
- **Fat depth.** Over the bones a hand can feel, fat was fitted to depths measured by ultrasound in lean women. The kneecap had 1.5 mm over it, where 3 to 10 mm is normal. It now has 3.7 mm.
- **A fold at the seat.** 116 points of the skin had walked across the midline. Every point now stays on its own side.

A new smoothness measure found a subtler fault. It cuts the leg's outline every 5 mm and measures how sharply the outline turns from one step to the next. It showed the kneecap standing alone, with a notch above and below it. The cadaver's muscle meshes end at the bellies, so the quadriceps tendon and the patellar ligament, which join muscle to kneecap and kneecap to shin, were missing from my model too. With them added, the outline bends 0.224 mm per step against 0.248 before, and its front edge 0.33 against 0.41.

![Legs without and with the tendons](/images/2026-12-17-body-from-the-skeleton-out/knees-tendons.jpg "Neutral clay legs from four sides, from the knees down. Top: without the tendons, the kneecap stands alone. Bottom: with them, the knee flows into the thigh and shin.")

## What the fitted body measures

The installed body is 362.9 mm across the hips at a height of 920 mm and has a seat 266.5 mm deep. The seat's depth is 73 % of the hips' width, the thighs are 340.7 mm and the knees are 70.2 % of the hips. Bone depths under the skin are within range, except the inner ankle bone, which stands out 6.6 mm because the foot is not yet shaped. The head is identical to the previous version, with every face map the same and every head point at 0.0 mm.

![Layers of a limb in section](/images/2026-12-17-body-from-the-skeleton-out/layers-section.svg "A schematic section of a limb. The skin is placed outside the combined bone and muscle solids by the fat thickness at that point.")

## Results and limits

- **The failed checks are gone.** The first body missed 10 of 19 outline measures. The anatomy-built body passes all 19, with and without clothes, and its build reports no folded skin.
- **Edits mean something.** A rib cage that is broader, or a seat muscle that is deeper, changes the shape in the way the anatomy says it should.
- **The fit is partial.** Only the legs and seat are fitted to the cadaver. The trunk and arms are not. The MRI volumes assume a stature of 1.64 m, and one hip number is about one standard deviation narrow against the data (81 mm against 88).
- **A known fault in the wrap.** When the knee setting passes −20.5, the wrap slides some points along the inner thigh by up to 18 mm. The shape does not jump, but fine skin detail would slide with it.

The next two posts cover how this body bends, [without collapse](/posts/2026-12-17-bends-without-collapse/), and how its soft tissue moves, in [soft tissue in motion](/posts/2026-12-17-soft-tissue-in-motion/).
