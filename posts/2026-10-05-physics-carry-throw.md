---
title: A rigid-body physics engine, with carrying and throwing props
date: 2026-10-05
order: 1
summary: A from-scratch rigid-body physics engine, a spring-driven grab for carrying props, throws as hard as the swing, and tins that roll like real ones.
topics: gameplay
cover: /images/2026-10-05-physics-carry-throw/ball-throw.jpg
---

Until now nothing in the house moved unless a door swung. A horror game needs things that fall, knock and get in the way, so I wrote a physics engine, from scratch like the rest of the engine. It went from objects falling over to picking up a chair, throwing a ball down the corridor and tins that roll away when knocked off a crate.

> **In short**
>
> - **Goal:** props that behave like real objects and that the player can push, carry and throw.
> - **Approach:** a rigid-body solver using sequential impulses with soft contacts, and a carried prop held by a capped spring in the same solver.
> - **What worked:** eight substeps per step, speculative contacts for thin walls, and a true cylinder shape for tins.
> - **What did not:** a heavy box sank into a light one, and a 16-sided prism for a tin stopped rolling after 35 cm.
> - **Result:** a 300-box heap costs about 3 ms a step on one core, bodies at rest cost nothing, and the tin now rolls about 4 m on wood.

![The ball picked up and thrown](/images/2026-10-05-physics-carry-throw/ball-throw.jpg "Grabbing the ball, carrying it (held closer, so it looks bigger) and throwing it: a few frames later it is bouncing far down the corridor.")

## Simulating a rigid body

A rigid body never deforms, such as a crate, a tin or a chair. Its state is a position and rotation, a linear velocity and an angular velocity. Its mass says how hard it is to accelerate, and its inertia tensor, a 3 by 3 matrix, says how hard it is to spin about each axis. A simulation advances this state in small fixed steps: apply forces such as gravity to the velocities, change velocities to stop bodies sinking into each other, then move each body by its velocity. Updating velocity first and then moving by it is semi-implicit Euler integration, which is more stable than moving first.

The engine steps 60 times a second with a fixed step, so the simulation is the same on a fast or slow computer, and the renderer interpolates between the last two steps. A slow frame runs at most four steps and drops the rest of the time, so the game slows down instead of spiralling. Each step is split into 8 substeps.

![One physics step](/images/2026-10-05-physics-carry-throw/step-loop.svg "One fixed step in the order the solver runs it: contacts are found once, and the stages in the dashed box repeat for each of the eight substeps.")

## Finding contacts

Testing every body against every other is quadratic, so a broad phase finds candidate pairs using only bounding boxes, held in a tree where each inner node contains its children. The player's queries use the same tree.

The narrow phase finds the exact contact for each pair. My shapes are boxes, spheres, capsules, cylinders, compounds of these, and convex hulls built from a prop's own mesh. Two convex shapes do not overlap if some line exists on which their projections do not overlap. For two boxes there are 15 candidate lines, the face normals and the cross products of edges, and the line with the smallest overlap gives the contact normal. Contact points come from clipping one box's face against the other's side planes, and for round shapes I use the GJK distance algorithm. A pair produces a normal and up to four contact points, enough to rest a box stably.

## Contacts as impulses

An impulse is a force applied for a short time, and it changes velocity at once: `dv = J / m`. Applied at a point `r` away from the centre of mass it also changes the angular velocity by `I^-1 (r x J)`. To keep two bodies from approaching at a contact, the relative velocity along the normal must be zero or positive afterwards. The impulse that does this is `-v_n / K`, where `v_n` is the approach speed and `K` is the contact's effective inverse mass, combining both masses and how the contact's offset couples into rotation.

A contact can push but never pull, so the impulse accumulated at a point stays at zero or more. Contacts are solved one at a time (sequential impulses), and because fixing one disturbs the others, the solver repeats. To start close to the answer, each contact first receives the impulses it ended the previous step with. This warm starting is what lets a stack of boxes settle and stay still.

Friction limits the sideways impulse at a point to `mu` times its normal impulse. Rolling resistance is a torque limited the same way, applied only to contacts of one or two points, such as a ball or a tin on its side. Bounce is added after the solve: a point approaching faster than 1 m/s gets a velocity of `-e` times the approach speed, and slower contacts do not bounce, which stops resting contacts from jittering.

**Soft contacts.** Overlapping bodies must be pushed apart, and a hard correction adds energy and makes them pop. I adapted the soft step method from Box2D version 3 to 3D. A contact acts as a damped spring with a stiffness of 30 Hz and a damping ratio of 10, solved implicitly, which stays stable at any step size. Each substep solves with the correction, moves the bodies, then solves again without it to remove the energy it added. Overlap up to 5 mm is tolerated, and overlaps are pushed out at no more than 3 m/s.

**Speculative contacts.** A contact is created when two shapes are within 2 cm and not only when they touch. If the gap is positive, the contact may only close it, so the allowed approach speed is `gap / h`. A fast small object stops at a thin wall and does not skip through it between steps, which I tested with a 30 m/s object against a 4 cm wall.

Bodies joined by contacts form an island. An island falls asleep when every body has moved under 0.05 m/s and spun under 0.08 rad/s for half a second, and a sleeping body costs nothing until something awake touches it.

## The player, doors and props

I authored seven props: a rubber ball, a lidded crate, a food tin, a wine bottle, a book, a mug and a carton. Each has an explicit mass, because a solid rubber ball 20 cm across would weigh 4.6 kg and a real one weighs 0.35 kg. Ten physics materials, such as wood, metal and rubber, set friction, bounce and rolling resistance.

The player and the doors are not bodies in the solver. The player's capsule moves at its own velocity and pushes bodies with an impulse capped at `force * dt`. I chose 200 N as a person's push, so a prop above about 15 kg stops the player. Doors push with at most 400 N, and if a prop does not give, the door waits, still pressing, and swings on once it can.

## Heavy on light

A 50 kg box on a 0.5 kg box sank 3.4 cm into it. A soft contact is a spring whose stiffness comes from its frequency and the lighter body's mass, so a 490 N load compressed a spring sized for 0.5 kg. Contacts now read their load from the last step's impulses and raise their frequency until the overlap would be about the 5 mm tolerance. The frequency has a stable ceiling at a quarter of the substep rate, so I raised the substeps from 4 to 8. With 4 the stack still sank 7 mm into each contact and jittered, and with 8 it settles at 5 mm and falls asleep. A 300-box heap went from 2.3 ms to 3.0 ms a step.

## Carrying with a spring

The simplest way to hold a body is to set its position to the hand's every frame. The object then has unlimited strength: it passes through walls, shoves anything aside and weighs nothing. A better way is a constraint that pulls toward a target. A spring pulls in proportion to the distance, and a damper opposes the velocity. With a damping ratio of 1 the spring is critically damped, so the body reaches the target as fast as it can without overshooting. Capping the force makes weight matter, because a hand that pulls with 160 N cannot hold a 20 kg object, which weighs 196 N.

The grab is one more constraint in the contact solver. The target is a point in front of the camera at the distance where the prop was picked up, and the target rotation turns with the player. The spring runs at 7 Hz with a damping ratio of 1, in the same implicit soft form as the contacts. It asks for a velocity that closes the error, applies that impulse and clamps it to `maxForce * h`, 160 N, and the torque to 12 N m. The target velocity is the hand's own velocity, so a walking player does not drag the prop behind.

Because the grab is only a force, a held prop still collides with walls and furniture and cannot be pushed through them. A ball follows the view at once. A 6 kg chair, which weighs 59 N, uses over a third of the hand's strength, so it sags and lags behind quick turns. Anything over about 16 kg cannot be lifted, only dragged.

![Carrying a dining chair](/images/2026-10-05-physics-carry-throw/chair-carry.jpg "A dining chair: looked at, lifted toward the hands and released, then thrown at 1.2 m/s.")

For furniture to move, a body can be a compound of several collider shapes. A chair is a seat, four legs and a back, each a box on a child entity, so a ball can roll under the seat between the legs. 

## Throwing as hard as the swing

My first throw was a fixed impulse, so the ball left at 9 m/s however I moved the mouse. A carried prop moves with the view, so moving the mouse swings it. The game now records the prop's velocity relative to the player over the last tenth of a second, and on release the prop keeps the fastest of those velocities plus 0.8 of its speed along the view, so a flick upward lobs it. The result is limited to `min(12 m/s, 7 N s / mass)`. A gentle swing tosses the ball at 1 to 2 m/s and a hard flick throws it at 12 m/s, while the impulse limit holds heavy things back: 1.2 m/s for the chair and 0.2 m/s for the table.

## Tins that roll

I measured the ball and the tin against real ones. The ball was already right: dropped from 1 m it bounced 0.61 m, and a real rubber ball bounces 0.56 to 0.72 m. The tin was wrong. Pushed on its side at 1 m/s it stopped after 35 cm.

Its collision shape was a 16-sided prism. A prism rolling over its flats loses about a tenth of its energy at every flat, because each flat hits the floor like a small impact. The engine now has a real cylinder shape, slightly smaller than the visible one, with edges rounded by up to 1 cm, so it rolls on a true circle. The same push now rolls the tin about 4 m, as a real one would on wood.

![A tin knocked off the crate rolling away](/images/2026-10-05-physics-carry-throw/tin-roll.jpg "The top tin is taken off the crate and tossed sideways, lands on its side and rolls away across the floor while the other two keep standing.")

Two more changes came from the same measurements. In an impact the softer surface takes most of the squeeze, so each material has a stiffness and the softer one decides bounce and rolling drag: the ball keeps its bounce on wood but bounces about a tenth as high off an armchair. And air drag, `0.5 * density * Cd * area * v^2`, slows light, large things in flight: a 0.35 kg ball thrown at 9 m/s loses about 2 m/s every second.

## Results

Bodies sleep until touched, so physics costs nothing while standing still, and every benchmark pose stayed within noise, about -2% to +2% at frames of 3.6 ms. A heap of 300 boxes, all awake with about 2,600 contact points, takes about 3 ms a step on one core. Tests check that a cylinder rolls 3 to 8 m where the hull stopped within 0.6 m, that a still release drops the ball and that a flick throws it down the hall.

Still to do are footsteps by surface, crouching, leaning and inspecting objects, and impact sounds, for which the engine already emits impact events.
