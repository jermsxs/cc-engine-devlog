---
title: An exact cloth solver, to measure faster ones against
date: 2026-12-21
order: 4
summary: A slow CPU solver that finds the exact answer for cloth and soft flesh, checked against hand-worked physics, as truth for faster methods.
topics: body, gpu
cover: /images/2026-12-21-an-exact-cloth-solver/seven-fabrics-on-a-ball.jpg
---

A fast cloth solver makes many approximations, and the only way to know how much they cost is to compare them with something that makes none. I wrote that reference first: a solver on the CPU that is slow on purpose and works each step out to a thousandth of a millimetre. It moves cloth and soft flesh together, nothing passes through anything, and the same start gives the same result bit for bit.

This post explains how cloth is simulated physically, which is the part every later solver shares, and how I checked that the slow one is right. The test scenes and fabrics it uses come from the [previous post](/posts/2026-12-21-fabrics-and-a-cloth-test-bench/).

> **In short**
>
> - **Goal:** a solver whose answer can be trusted, to serve as the truth for faster ones.
> - **Approach:** write each time step as one minimisation: find the positions with the lowest total cost of inertia, stretch, bending, contact, friction and damping. Solve it with Newton's method.
> - **What worked:** comparing against answers worked out by hand, which exposed three errors that a plain "it looks like cloth" test would have missed.
> - **What did not:** the usual bending formula, a mesh pattern that let points kink for free, and floppy cloth edges.
> - **Result:** agreement with hand-worked values to about 1 %, no crossings in any test, and a measured error for each cheaper method: 4 passes are 1.3 mm off, 64 are 0.45 mm.

![Seven fabrics dropped on a ball and solved exactly](/images/2026-12-21-an-exact-cloth-solver/seven-fabrics-on-a-ball.jpg "Heather jersey, cotton rib, nylon double knit, dress jersey, denim, fleece and coated nylon on a ball. Each ended with no crossings.")

## Cloth as points, triangles and one sum

The cloth is a mesh of points joined into triangles. Each point has a position and a velocity. Gravity pulls on the points, and the fabric pulls them back toward its rest shape.

The fabric's resistance comes from a few separate effects, each of which can be written as a cost that grows as the shape departs from rest:

- **Stretch.** A triangle that is longer or wider than its rest shape costs energy. Knits resist differently across and along the fabric, so each triangle has two stiffnesses. They also stiffen as they stretch, so each fabric has one figure for slack cloth and one for stretched cloth.
- **Shear.** Skewing a triangle sideways costs energy.
- **Bending.** Folding across an edge costs energy. Rib bends differently from jersey.
- **Flesh squash.** Soft flesh is a mesh of tetrahedra, small solid pyramids. Squeezing one costs energy, and so does changing its volume.
- **Contact.** Two surfaces closer than a contact radius of 3.5 mm push apart, and the push grows without limit as they close.
- **Friction and damping.** Friction resists sliding, and damping resists speed.

## Why the time step is a minimisation

The simplest way to advance cloth is to compute the forces now and move every point a little in their direction. That is explicit integration. With stiff fabric it only works when the step is tiny, because a point that is pushed too far overshoots and the error grows.

The alternative is implicit integration. Instead of asking where the forces point now, it asks where the points should be at the end of the step so that the forces there are consistent with the movement. This can be written as a minimisation. The solver looks for the positions that make one sum as small as possible. The sum has one term for how far each point is from where its mass was carrying it, which is inertia, plus all the costs above. A point that stays still pays nothing for inertia and everything for gravity. A point that moves far pays for stretch. The lowest total is the answer, and it stays stable at any stiffness.

I implemented two ways of reaching that answer over the same sum.

- **Exact** uses Newton's method. It repeatedly approximates the sum by a quadratic shape, jumps to the lowest point of that shape, and repeats until the next move would be under a micrometre. This is slow. A 40 cm cloth takes 0.2 to 0.4 s a step.
- **Passes** does a fixed number of cheap passes. In each pass every point moves by its own forces alone, and the move is then cut back so that no surface is carried through another. This is the classic solver used in published work, such as the Neural Deformable Optimizer, and it is the method a game can afford.

![One step of the exact solver](/images/2026-12-21-an-exact-cloth-solver/one-step.svg "Both ways minimise the same sum. Exact repeats until it has converged; Passes stops after a set number of passes.")

## Checked against answers worked out by hand

A solver cannot be checked by looking at it. I picked situations where physics gives a closed-form answer and compared.

| Test | Solver | Worked out by hand |
|---|---|---|
| A metre of heather jersey stretching under its own weight | 13.63 mm | 13.64 mm |
| Cloth rolled on a cylinder, all seven fabrics | within 1 % | |
| A rib strip drooping over an edge | 42.2 degrees, nearer with a finer mesh | 41.5 degrees |
| Cloth sliding down a 40 degree slope | 2.92 m/s² | 2.92 m/s² |
| A slab of soft flesh swinging | 6.2 Hz | 6.5 Hz |
| Flesh pressed locally | volume 1.8 % less, bulges at the sides | |
| A cloth band pulled over flesh | pulls down with 0.170 N | held up with 0.170 N |

Several of these failed at first, and each failure was a real error.

- **Bending was 3 times too stiff.** The common bending formula compares the angle between two triangles that share an edge. It gave cloth that was 3 times too stiff on a square grid and wrong by a different amount on any other mesh. I replaced it with a curvature fitted over each triangle and its neighbours, which does not depend on how the mesh is cut.
- **The sheet kinked for nothing.** My bench sheet was squares cut by diagonals. On such a mesh every other point can kink without any cost, so the sheet was a quarter too soft. It now has even triangles in staggered rows, which is also how a garment is built.
- **Edges and friction.** Cloth edges were too floppy, friction could flip between two answers for ever, and the passes method could not accept a moving body. All three were fixed.

## Nothing goes through anything

Contact is the part of cloth that is hardest to get right, because cloth is very thin. A surface that moves a few millimetres in one step can end on the other side of another surface, and from there the contact force pushes it the wrong way. The solver therefore does two things. The contact term pushes surfaces apart from the contact radius inward. And no move is allowed to carry a surface through another. Passes also stops 0.1 mm short of contact, because single-precision numbers cannot reliably tell which side of a surface a point is on when the gap is smaller than that.

I tried three situations that should break it: seven fabrics dropped on a ball over 420 steps, a cloth thrown at another cloth at 20 m/s, and a ball driven into a hanging cloth at 3 m/s. There were no crossings in either method, and the same start gave the same bits.

## The number to beat

The exact solver produces the figure every later method is judged by. Take one step of cloth falling on a ball and compare the passes method with the exact answer:

| Passes | Average distance from the exact answer |
|---|---|
| 4 | 1.3 mm |
| 16 | 0.9 mm |
| 64 | 0.45 mm |

The error falls slowly because each pass lets a point look only at its own forces. A pull on one side of a knit is handed to a neighbour once per pass, so it takes many passes to cross a garment. That is the weakness a learned method can attack, and the [next post](/posts/2026-12-21-a-neural-network-for-cloth/) is about it.

## Results

- **A trusted truth.** The exact solver agrees with hand-worked values to about 1 %, and the passes method has a measured error against it.
- **No crossings** in any of the tests, in either method, and repeatable results.
- **Known limits.** It is slow, as meant. It has no seams yet, so a piece of cloth is one flat shape. Sewing pieces together came with the first garment.
