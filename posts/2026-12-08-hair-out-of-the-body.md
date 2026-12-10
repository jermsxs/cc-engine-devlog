---
title: Keeping Mara's hair out of her body, in the bind pose and in motion
date: 2026-12-08
order: 2
summary: Exact segment-against-triangle detection and clearing for hair, root cover measured by view, contact skinning for posed shoulders, and a shadow-pass bug that stained her cheek.
tags: assets, animation, tools
cover: /images/2026-12-08-hair-out-of-the-body/clear-threequarter.jpg
---

The hair engine from [the previous post](/posts/2026-12-08-hair-that-falls/) made Mara's hair hang and rest on her shoulders, but three faults were still visible when I looked at the renders from other sides. Hair at the bottom clipped into her body. The roots looked like bald spots at the part and the hairline. Some strands stuck out of the head in a curve. I wanted a detection that would stop the builder from ever writing hair that passes through the model, not a visual check after the fact. I also wanted the same to hold when she stands in an animation pose, and I wanted the character build in the editor to stop freezing.

This post covers exact detection and clearing, root cover, contact skinning for posed shoulders, a shadow-pass bug, and the editor freeze. The earlier posts on this character are the [character tool post](/posts/2026-12-02-character-tool/), the [hair engine post](/posts/2026-12-07-hair-engine/) and the [hair tools post](/posts/2026-12-07-hair-tools-and-root-bugs/). The work is on the branch `characters/photoreal`, which is not merged and not pushed.

## Counting hair in the body

I wanted a number before changing anything. The body distance field from the previous post answers "is this point inside" to within a cell, which is 4 mm. A hair is less than a tenth of a millimetre thick and a strap of cloth is thinner than the cell, so the field is the wrong instrument for a measure that has to say zero.

### How an exact test works

A strand is a chain of straight segments. The question is whether any segment passes through any triangle of the body or the clothes. The standard answer is a segment–triangle intersection test. The Möller–Trumbore form solves, for a segment from `a` to `b` and a triangle with corner `v0` and edges `e1` and `e2`:

```
a + t (b - a) = v0 + u e1 + v e2
```

for `t`, `u` and `v`. The segment hits the triangle when `t` is between 0 and 1, and `u` and `v` are both at least 0 and sum to at most 1. It is cheap per pair; the cost is in the number of pairs. A character has about 410,000 strand segments and 150,000 triangles, so testing every pair is out of the question. The usual answer is a uniform grid: put each triangle in the cells its bounding box touches, put each segment in the cells its bounding box touches, and test only the pairs that share a cell.

`body_field.crossings` does this, and `hair_check` reports the count as `sunk`, with a limit of zero. The builder raises an error when the count is not zero, so it cannot write hair that passes through anything.

### What the count found

Before any fix, 4,382 segments passed through a triangle of the body or the clothes. Nearly all of them were at the shoulder straps. Three causes stacked:

| Cause | Detail |
|---|---|
| Only the lock paths were kept off the clothes | The strands made around each lock were not |
| The 4 mm distance field is wrong by up to 3 mm at thin cloth | Cloth is thinner than the cell |
| A pocket between skin and strap | The field read it as outside, so hair lay under the strap |

The pocket is the one that a distance field cannot express. Between the skin and a strap lying on it there is a gap of air that is enclosed on most sides. For hair that rides on top of the strap, that gap is not a place hair can be. `body_field.lain_on` handles this by leaving out the skin that has cloth over it and the cloth faces that look at skin, so the pocket counts as inside.

### How clearing works

Detection says where the hair is wrong. `hair_settle.clear` makes it right, in this order:

1. Every point near the body is put 2 mm off the nearest triangle that hair may lie on, on that triangle's outer side. The question is asked of the triangles themselves (`body_field.nearest_on`), because the field is only good to about a cell. The field's job is only to say which points are near enough to ask.
2. The moves are shared along the strand. Moving each point on its own makes a strand zigzag, because the surface is rough at the scale of hair's room, at a strap's rim or a fold. Shared moves keep it smooth.
3. Every segment is then tested against all the triangles. Where one still passes through, its middle is made a point and that stretch is held a little further off. This is the case in the diagram: both end points are clear of the surface, and the segment between them cuts through a ridge.
4. Leftover sharp corners are rounded where that stays clear.
5. What nothing clears is cut at that point. None of Mara's strands needed a cut.

![A segment whose end points are both outside a ridge, with the line between them passing through it](/images/2026-12-08-hair-out-of-the-body/segment-through-ridge.svg "A point test misses this case. A segment test finds it, and a middle point over the ridge fixes it.")

Strands also had a second defect in how they were built. A strand beside a lock was placed with a fixed offset from it, measured in the lock's turning frame. At the root, "up the scalp" in that frame is a direction along the head. Once the lock hung down, the same offset pointed out from the head, so those strands curved away from the others. A strand is now a blend of up to three locks around its root that run the same way, with no rigid offset to swing out.

Results of this step:

| Measure | Before | After |
|---|---|---|
| Segments through body or clothes (`sunk`) | 4,382 | 0 |
| Strands crossing neighbours | 0.9 % | 0.65 % |
| Kinks, 99th percentile turn (limit 20°) | 14° | 21.7° |
| Lone strands (limit 0.7 %) | 0.6 % | 0.9 % |
| Free hair off straight down, `hangDeg` | 3.1° | 3.0° |
| Strand triangles (budget 1,000,000) | 773k | 796k |

Kinks and lone strands moved past their limits. Both come from the new strand blend and from where strands land on the shoulders, and I left them for the break-up step.

![Mara in three-quarter view with hair hanging clear of the face and shoulders](/images/2026-12-08-hair-out-of-the-body/clear-threequarter.jpg "After clearing: the hair hangs on her left side and over the shoulder with no segment passing through the body.")

![The ends of the hair on a shoulder strap, seen from her left](/images/2026-12-08-hair-out-of-the-body/clear-ends-left.jpg "The ends at the shoulder strap, a place where 4,382 segments had passed through cloth or skin.")

## Roots that cover the scalp

The second fault was bald-looking roots. Root density was even over the scalp, and the skin under the hair had been darkened where the old hair cards had been, not where the strands grow. At the part and the hairline, pale skin showed. The first fix darkens the scalp from the strand roots, within 6 mm of a root.

### Measuring cover

A bald spot is a view-dependent property. A part is covered from above and may show skin from the front. `hair_cover.py` samples the hair-bearing skin every millimetre, looks at it from a set of directions, and counts the samples that no strand covers from that direction. It reports the bare share and the largest bare patch for each view.

With that measure the roots were placed evenly over the scalp instead of along the old locks. Short cover hairs sit under the long ones at the part and the hairline. A sharp corner where a strand leaves the head is rounded into two gentler turns.

| View | Bare share | Largest bare patch | Limit |
|---|---|---|---|
| Top (the part and crown) | 4.30 % | 243 mm² | 5.5 % and 300 mm² |
| Front (the hairline) | 1.88 % | 14 mm² | 5.5 % and 300 mm² |

![The part from above, with strands covering the scalp](/images/2026-12-08-hair-out-of-the-body/pipeline-part.jpg "The part and the hairline after the cover pass: strands reach the scalp and the forehead.")

![The part and the hairline at the first pass](/images/2026-12-08-hair-out-of-the-body/clear-part.jpg "The first pass at the part: the cover is darkened from the strand roots. The front end of the part still reads as painted cover more than as hair, and a thin lock crosses the forehead.")

## Hair in the body while she stands in a pose

The build leaves nothing in the body in the pose it is built in. In the game Mara stands in the first frame of a clip, and in that pose her shoulders drop and her arms turn. The hair was carried by the head alone, so it passed through the shoulders. I added a measure first. `hair_pose_check.py` in Python and `CountHairCrossings` in the engine skin the body at a clip's time and count the strand segments that pass through a triangle. `character_build` returns the count as `hairInBody`.

At the start of each clip the count was 32,553 of 411,996 segments, from 12,165 strands, in Idle alone.

### How skinning carries hair

In linear blend skinning every vertex is bound to a few joints with weights, and its posed position is the weighted sum of what each joint's matrix does to the bind-pose position. Hair vertices follow the guide points they are bound to through the same table, as described in [the hair engine post](/posts/2026-12-07-hair-engine/). A vertex that is bound to a head joint moves with the head. When a shoulder rises, nothing in that binding knows that a shoulder is underneath.

### Contact skinning

The fix is in `Engine/Assets/HairContact.cpp`. A hair vertex that lies near the skin takes part of its motion from the nearest place on that skin. Within 6 mm of the skin it takes all of it. Past 40 mm it takes none. In between the share falls off along a straight line. Hair that lies on a shoulder therefore stays on that shoulder, and hair that hangs more than 4 cm away is carried by the head as before.

Two details keep this from doing damage:

- Only skin that moves differently from the vertex's own joint counts. Hair on the head is carried by the head joint, and the scalp and face do not move under it, so a hold to them would keep that hair away from its guides. The share is scaled by how much of the nearby skin moves with other joints than the vertex's own. That is none of it on the head, all of it on a shoulder, and part of it on the neck.
- The hold is spread along each strand, so a strand does not bend sharply at the point where the hold ends.

The weights are computed once when the groom is bound (`BindHairContact`), and the vertex shader applies the same weights through the same palette, so a frame costs nothing extra.

| Measure | Before | After |
|---|---|---|
| Segments through the body, built pose | 0 | 0 |
| Segments through the body, start of each clip | 32,553 of 411,996 (Idle) | 170 to 290, 183 in Idle (under 0.1 %) |
| Sharpest bends in a posed strand, 99th percentile | 49 to 64° with a per-row hold | 36 to 50° |
| The same in the built pose | 16° | 16° |

I tried three other ways and dropped each by its measure: handing the hold on past its reach, blending skin across rows, and looking for the nearest skin that moves differently. They gave fanned strands, more crossings and jagged strands at the side of the hair.

The 36 to 50° bends at the shoulders in a posed strand are not gone. They need the strands to collide with the body while they move, which is the runtime physics, covered in [the next post](/posts/2026-12-08-hair-physics-and-shadow/).

## A dark stain on the cheek that was a shadow bug

Renders showed a dark streak on her cheek that moved when she blinked. It was not hair on the face.

### How a shadow pass and a skinned vertex shader meet

A shadow map is a depth image rendered from the light. For a skinned object the shadow pass runs the same vertex shader as the camera pass, so that the caster in the shadow map has the same pose as the one the camera sees. Any value the vertex shader needs for skinning has to be passed in both passes.

My skinning table holds the joints, then a set of face-shape records for the morph targets, then the hair's guide points. A number I call the morph code tells the vertex shader how many face-shape records sit in front of the guide points, so that it can find them. The camera pass wrote that number. The shadow pass did not.

Without it, in every shadow map of a blinking character the shader skinned the hair by the wrong rows. Some hair was pulled toward the origin, and those strands cast long streaks across her face. The camera pass was correct, which is why the hair looked right in the picture and only its shadow was wrong.
The fix has two parts. The shadow pass writes the same morph code as the camera pass (`DX12Renderer.Shadow.cpp`). The cached shadow faces now re-render when the face's shape changes (`DX12Renderer.Skinning.cpp`), because a blink changes what the hair's shadow should be.

![Mara with a dark streak across her cheek and under her eye](/images/2026-12-08-hair-out-of-the-body/stain-before.jpg "Before: dark streaks across the cheek and on the chest. The camera pass drew the hair correctly. Its shadow was skinned by the wrong rows.")

![Mara's face after the shadow fix, with no marks on the cheeks](/images/2026-12-08-hair-out-of-the-body/front-after.jpg "After the shadow fix: the cheeks are free of marks.")

The groom's own baked light was also changed. It is now traced from where the hair is in each 4 mm cell, not from the cell's middle, because cells under the skin had made black blotches a millimetre wide. The result is finer, but some speckle remains.

## Why the editor froze

Separate from the hair itself, pressing Build in the editor froze it. The Blender run was already on a worker thread. The freeze came after it, on the editor's own thread, and I measured the causes: compressing 17 new textures to BC7 and BC5 took 16.4 s, baking the groom's light per vertex when the mesh loaded took 10 to 32 s, and the file watcher reloaded files Blender had only half written. A build asked for over MCP also ran on the editor's thread with a 120 s limit, and the progress bar assumed every build takes 105 s.

The changes:

- The slow work is done ahead on the build's worker. After Blender finishes, the worker compresses the textures and cooks the mesh into the caches (`Renderer::WarmAssetCaches`), so the editor's thread only reads finished caches.
- The reload is in two steps: files are read and prepared on a worker (`BeginAssetReload`), and the editor swaps them in between frames (`PumpAssetReload`).
- Blender writes to a staging folder and the files move into the game's folders together at the end. If the build fails or is cancelled, the old files are untouched.
- The Character panel has a Cancel button and shows the current stage. Closing the editor cancels a build at once.

The longest stop of the editor's thread around a build went from 29 s to 0.1 to 0.7 s. A full build through the running editor finished in 572 s.

The two heaviest steps of the hair stage, the nearest place on the body and the segment-against-triangle test, were numpy. They are now a small C++ library, `CCHairKernels.dll` (`Tools/HairKernels`), loaded from Python. numpy still answers when the library is not built, and a test holds both to the same answers.

| Step (430,000 points, 85,000 triangles) | numpy | C++ |
|---|---|---|
| Nearest place on the body | 47 s | 0.35 s |
| Segments through triangles | 13 to 19 s | 0.05 s |
| Hair stage in all | 248 s | 75 to 100 s |

I did not need CUDA for these: each query is already under half a second on the CPU cores.

## Two reviews

I had two reviews done without giving them my conclusions. The code review confirmed that the shadow fix covers every skinned shadow path, and it found three faults that are now fixed: a grid that could ask for too much memory on a bad mesh, a cancel that could land in the middle of the final move of files, and a build that could start after the editor began to close.

The render review found no clear clipping and no bare scalp. Still apart from the reference portrait: angular tips at the shoulders in a pose, a slab-like outline with a blunt hem, dark speckle on the side away from the key light, a grey highlight where the reference has deep brown with a warm gloss band, a part that reads as a step, loops at the crown, two long strands across the forehead, and little clumping or colour change between locks.

## Results

The count of strand segments through the body or clothes went from 4,382 to 0 in the built pose, and from 32,553 to 170 to 290 in the first frame of each clip. Scalp cover is 4.30 % bare from the top and 1.88 % from the front. The groom has 30,301 strands and 823,992 triangles against a budget of 1,000,000, and character cost is 2.19 ms close up (budget 2.5), 0.58 ms at 3 m (budget 0.6) and 0.47 ms at 6 m. 132 engine tests and 428 Python tests pass.

## Open issues

- Strands do not yet collide with the body while they move. The 36 to 50° bends at the shoulders need that.
- Three groom measures are past their limits: lone hairs 9.0 % (limit 8), lone strands 1.45 % (limit 0.7) and ends cut together 7.5 % (limit 4).
- The render review's list above is open, starting with the highlight colour, the speckle and the part.
- The body mesh is 150,130 triangles, 130 over its warning line.
- No test presses Cancel during the final move of files on a real build.
