---
title: Shaping a body by dragging on it, with an instant preview
date: 2026-12-18
order: 1
summary: Drag on the body's skin and a solver turns the move into anatomy numbers, with an instant preview and an exact result when the hand rests.
topics: body, editor
cover: /images/2026-12-18-shaping-a-body-by-dragging/drag-slices.jpg
---

The body's shape is controlled by 26 anatomy numbers: 9 for bone, 10 for muscle and 7 for fat. A slider panel exposes them, but a panel of 26 sliders is a poor way to say "make this place a little fuller". The person doing it has to know which number changes which place, and has to try them one at a time.

This post describes the replacement: press on the skin, drag, and the place moves. It needed two things to work. The edit had to show at once, and a drag had to be turned into the right anatomy numbers.

> **In short**
>
> - **Goal:** shape the body by pushing on it directly, with a result that appears in the same frame as the mouse move.
> - **Approach:** precompute the body at the extremes of every number as morph targets for a live preview, and solve each drag for the few numbers that move that place, by damped least squares.
> - **What worked:** a preview from 120 stored morph targets, and a solver that touches 1.2 numbers per drag on average.
> - **What did not:** one preview target on each side of the default guessed the waist 50 mm wrong at its limit, and the first version took 175 s to build.
> - **Result:** a press costs about 5 ms and a move 0.5 ms, and the place ends within 0.63 mm of what the drag promised.

![The Anatomy section of the character panel](/images/2026-12-18-shaping-a-body-by-dragging/anatomy-panel.jpg "The Anatomy section in the editor: bone, muscle and fat numbers as sliders, and buttons to show the skin, muscle, bone or fat-pad layer.")

## The sliders came first, and were too slow

The Anatomy section lists the 26 numbers. Four buttons show a layer of the body (skin, muscles, bones and fat pads) in the model viewer, on the character's own skeleton, playing her own clips. There are also brushes that fill, push, flatten or smooth a named muscle or fat pad, on both sides alike. Brush edits are stored with the character's description and run again on every build, so a rebuild never loses them.

The slider's weak point was time. The skin is solved from the anatomy, and after a slider stopped, its result appeared 3.5 seconds later. A change that takes that long to appear cannot be explored by trial.

## Why a preview needs morph targets

A morph target is a stored set of offsets, one for each vertex of a mesh. Showing it at weight 0.5 moves every vertex half-way along its offset. The GPU can blend several of them in the time of one frame, because it only adds scaled offsets.

If the skin were a linear function of the 26 numbers, one offset set per number would be enough. It is not, so the preview needs more samples of each number's range. I lay the exact skin half-way to each number's limits and at the limits. That is 120 morph targets on one preview mesh. While a slider moves, the viewer shows that mesh with the right weights in the same frame. When the hand rests, the exact skin replaces it.

One target on each side of the default was not enough. From a quarter step, the waist's width was guessed 50 mm wrong at its limit. Two targets on each side, with hat-shaped weights between them, fixed it.

> **Background: hat-shaped weights.** A hat, or tent, weight is 1 at one sample and falls in a straight line to 0 at the next. Giving every sample such a weight blends each pair of neighbouring targets linearly, so the preview follows a curve through the samples instead of a single straight line.

### Making the targets cheap

My first version took 175 seconds and 160 MB. Most of the time was the clothing pass for the preview, 1.3 seconds per target, run one target after another. I moved it into the worker processes and limited it to the points that a garment moves. That brought it from 1.26 to 0.21 seconds per target, with output identical to the bit. The targets are also stored sparse, with only the points each moves. Now it takes 35 seconds and 18 MB, and the exact skin takes 2.7 seconds instead of 3.5.

Accuracy was checked against the exact skin for 12 random changes. For one or two numbers changed, the preview stays within 0.85 mm of the exact surface at the 95th percentile. For ten at once it is 1.0 mm.

## From a drag to anatomy numbers

A drag gives a place on the skin and a distance, such as "push this point out by 8 mm". The anatomy numbers must be found that make it so.

**Picking.** The place under the mouse is found on the body's outline, with a cover test so that the pick does not snap to a nearer surface. The drag has a radius from 10 to 150 mm.

**The wanted move.** Each mouse move asks the skin at the place to go that far along its normal, with the amount fading to zero over the radius. Samples of the body far from the place, and the place's mirror image on the other side of the body, are held where they are in the solve.

**The solve.** For each number, the morph targets say how far the place would move if that number changed by one unit. Those values form a matrix: one row for each sample, one column for each number. Finding the numbers that give the wanted move is a least squares problem. A plain solution can ask for huge changes in numbers that barely affect the place, so I use damped least squares, which adds a penalty on the size of the change. The result is also kept within each number's limits. A number that moves the whole body, such as the overall fat, is never taken, because a local drag must not change everything.

![The steps of a drag](/images/2026-12-18-shaping-a-body-by-dragging/drag-flow.svg "A drag goes from a press, through a requested move and a solve, to a preview in the same frame and the exact skin when the hand is released.")

A press costs about 5 ms and each move about 0.5 ms. They came down from 18 ms by making a map from each place to the slots that move it, and then a prepared cache. The whole drag is one undo step.

## What the drag reaches

Each drag in the table was laid exactly afterwards and measured, to see how far the place really moved.

| Drag | Numbers chosen | Reached (mm) |
|---|---|---|
| Hip out 10 mm | fat.hips to 2.5 (its limit) | 4.1 |
| Waist in 8 mm | pelvis width 0.897, belly 0.238 | 7.4 |
| Chest out 8 mm | fat.bust to 1.327 | 6.2 |
| Seat out 8 mm | glutes 1.402, seat 1.8 | 5.2 |
| Calf out 4 mm | calves 1.124 | 3.1 |
| Thigh front out 5 mm | quads 1.005 | 4.2 |

![Level slices through the body at each dragged place](/images/2026-12-18-shaping-a-body-by-dragging/drag-slices.jpg "A level slice through the body at each place, before (grey) and after (red), seen from above. The cross marks the place that was dragged.")

On average a drag reaches 0.74 of what was asked and changes 1.2 numbers. The gap has a cause that the table shows. The first row asks for 10 mm and reaches 4.1, because the number it uses has reached its limit. A drag cannot go beyond what the anatomy numbers allow.

## How the result is checked

Three checks run without the user interface and one with it.

- **The outline checks.** The body is judged by its outline at every height from the front and the side, by sections cut across it, and by 19 measures against ranges, each with a stated reason. The build also reports faults: measures out of range and skin folded back on itself. A drag is a way to change the numbers, so the same checks apply to its output.
- **A drag check.** A script lays each drag exactly and measures the real move of the place. It is within 0.63 mm of what the solver promised.
- **A live editor check.** The editor can drive itself with injected mouse input. It drags the seat, then checks that a seat number grew and that undo and redo work. The result was "12.8 of 80.0 mm" with the glutes number rising from 0.975 to 1.6.
- **The automation interface.** The same solve is available to a script without any mouse. It takes the name of the character, a place, a distance in millimetres and a radius, and returns the numbers changed, how far the place should go, and the values to apply.

The editor check uses injected input and not a real hand, so it proves the path from mouse to numbers but not the feel of the interaction.

## Results and limits

- **Edits appear in the frame they are made.** A preview from stored targets replaced a 3.5 s wait.
- **Reach is partial where a number is at its limit**, as in the hip.
- **A number's own shape spills where it is wide.** The chest fat number moves the outer side of the chest by about 21 mm, and the seat's outer edge moves 16 mm. A drag at one place can change another place a little.
- **The preview targets age.** They are laid on one build of the skin, so they must be laid again after the next build.

How the shaped body moves is a separate problem, covered in [limbs that stay rigid](/posts/2026-12-18-limbs-that-stay-rigid/).
