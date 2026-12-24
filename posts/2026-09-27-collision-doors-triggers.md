---
title: A capsule player controller, interaction rays, triggers and doors
date: 2026-09-27
order: 3
summary: Collision written from scratch: a capsule player that slides along walls and climbs steps, then ray interaction, trigger volumes and hinged doors.
topics: gameplay
cover: /images/2026-09-27-collision-doors-triggers/closet-door.jpg
---

Until 27 September the player was only a camera. Its position was clamped to hard-coded corridor bounds, so walls and doors did not stop it, and the hallway could not contain anything the player was unable to walk through. I replaced that with a physical player. It is a capsule that collides with the scene, interaction uses a ray from the eyes, trigger volumes report when the player enters and leaves them, and doors swing on hinges or rattle when locked.

I wrote all of it without a physics library, in line with the project's rule of using no third-party code. The need was small: a static world made of boxes and one moving capsule. A general rigid-body engine would add a large dependency for features that nothing uses yet.

> **In short**
>
> - **Goal:** a player that cannot walk through walls, can interact with what it looks at, and can open doors.
> - **Approach:** a world of box colliders, a capsule player moved with collide-and-slide in small sub-steps, a ray for interaction, and doors as small state machines.
> - **What worked:** the capsule shape, which slides past door frames, and a step-up routine that climbs ledges up to 28 cm.
> - **Result:** the player stops at walls, slides along them, climbs low steps and opens the closet door. Walk tests with real key presses in the running game gave the expected log messages.

## The collision world

The world is a list of colliders. Each is a box or a capsule, with a flag that marks it as a trigger and an ID for the entity that owns it. A box is an oriented bounding box: a centre, three orthogonal axes and three half-extents. Because it can rotate, it also works for angled walls and swinging door leaves. A bridge turns the scene's collider components into this world when the scene loads, using each entity's world transform.

The world answers three questions: which collider a ray hits first, which colliders a capsule overlaps, and how far a capsule can move before it touches something. There is no spatial acceleration structure. Each query compares its bounding box with the stored box of every collider and runs the exact test only on those that pass. The hallway has tens of colliders, so a broadphase structure would cost more than it saves.

## Why the player is a capsule

A capsule is a line segment with a radius, the shape left when a sphere is swept along the segment. The player's is 1.85 m tall with a radius of 0.3 m. It has no corners, so it slides past the edge of a door frame where a box-shaped player would catch. The test between a capsule and another shape reduces to the distance from a segment, which is cheap.

### Detecting an overlap

The core test is capsule against box. I run it in the box's local space, where the box is axis-aligned, and ask how close the capsule's core segment comes to the box. The squared distance from a point on the segment to a convex box is a convex function of the position along the segment, so it has one minimum. A golden-section search finds it: each step narrows the interval by the golden ratio and reuses one of its two evaluations. I run 40 steps.

With the closest distance `d` and the capsule radius `r`, the shapes are apart if `d >= r`. Otherwise they overlap by `r - d`, and the capsule is pushed out in the direction from the closest box point to the closest segment point. If the core segment is inside the box, `d` is zero and there is no such direction, so the push goes out through the nearest face. The result is a normal and a depth, and moving the capsule by `normal * depth` separates it from the box.

## Collide and slide

If the controller stopped at the first wall it touched, pushing diagonally into a wall would stop the player dead. The movement that feels right is to slide: remove the part of the motion that goes into the wall and keep the part along it.

> **Background: collide and slide**
>
> For a wall with unit normal `n` and a desired move `v`, the part of `v` that goes into the wall is `dot(v, n)`, which is negative when the move points against the normal. The slide move is `v - n * dot(v, n)`, the move projected onto the wall's plane. In a corner two walls remove two components and the player stops, which is correct.
>
> Two problems appear in practice. Tunnelling: a capsule that steps farther than a wall is thick can end up on the other side without ever overlapping it, so each step must be small compared with the thinnest collider. And accumulated error: after a step the capsule may overlap a surface by a small amount, and its position has to be repaired.

![Top view: a capsule pushes diagonally into a wall; the component into the wall is removed and the component along it is kept](/images/2026-09-27-collision-doors-triggers/capsule-slide.svg "The slide response: only the part of the move that points into the wall is removed.")

Each call to the controller's move function, with the frame time capped at 50 ms by the main loop, does the following.

1. **Sub-steps.** The horizontal move is divided into steps of at most half the capsule radius, 0.15 m, so the capsule cannot skip through a thin collider.
2. **Move, then depenetrate.** After each sub-step the capsule is tested for overlaps. While it overlaps something, it is pushed out along the normal of the deepest contact, up to six times. A skin of 2 mm keeps it from resting exactly on a surface.
3. **Remove the motion into the wall.** For each wall contact, the remaining horizontal motion loses its component along the horizontal normal.
4. **Walls push horizontally only.** A wall or the lip of a step pushes the capsule back and not up, otherwise bumping a ledge would lift the player off the floor.

### Steps, gravity and the ground

- **Step-up.** When a grounded player is blocked, the controller raises the capsule by the step height of 0.28 m, or less if a ceiling is in the way, repeats the slide and drops the capsule back onto whatever is below. The result is accepted only if the player made more horizontal progress and landed on walkable ground higher than the start. A ledge of up to 28 cm is climbed without a jump.
- **Gravity.** Vertical speed accumulates at -9.81 m/s² up to a terminal speed of 20 m/s.
- **Walkable ground.** A surface is ground when its normal's `y` component is at least the cosine of the maximum slope, 50 degrees or 0.64. Steeper surfaces behave as walls. A capsule resting on a box edge reports a tilted normal even over flat ground, so an edge contact is also accepted if a short ray just past it finds walkable floor.
- **Ground snap.** If the player was grounded in the previous frame and is not now, the controller probes 0.12 m down and snaps to the floor. This keeps the player on the ground over small drops such as stair edges.

## Interaction with a ray from the eyes

Interaction used to ignore walls, so an object could be used through one. It now casts a ray from the eye along the view direction, with a reach of 2.65 m, against the solid colliders. The nearest solid hit decides what is in front of the player. If its collider belongs to an entity with an interactable component, or to a child of one, that entity is focused; the code walks up the parent chain, up to 16 levels, to find it. If the nearest hit is anything else, such as a wall, its distance becomes the limit for the rest of the search, so a wall hides what is behind it. Interactables without a collider use a small focus sphere. The focused entity's prompt appears on screen, and E activates it.

## Trigger volumes

A trigger is a collider that does not block movement but reports when something overlaps it. Triggers are the hook for events caused by where the player is, such as a sound when entering a room or a scripted scare. The player capsule is tested against the triggers once per frame, and the report is a comparison of two sets: the triggers overlapped now and those overlapped in the previous frame. A trigger only in the new set produces an enter event, and one only in the old set produces an exit event. Each set is a sorted vector of IDs, so the comparison is a binary search per element. The runtime logs the events and honours a one-shot flag. It does not yet run scripts, because the scripting layer is not built.

## Doors

I authored a four-panel stained-wood door leaf with brass knobs and a painted frame with a Python script, the same way as the wall sconce. The level builder cuts real doorways into the hallway walls and puts a small room behind each door. The hallway has a bedroom door, which is locked, and a closet door, which opens.

A door system runs each door as a small state machine with an open amount between 0 and 1 and a target. Activating a door flips the target between 0 and 1, and the amount moves toward it at a rate set by the swing time, 1.8 s by default. The door's yaw is its closed yaw plus the open angle times a smoothstep of the amount:

```cpp
degrees = openAngleDegrees * SmoothStep(amount);   // t*t*(3 - 2*t)
```

The smoothstep has a slope of zero at both ends, so the door starts and stops gently. The entity's origin is the hinge, so changing the yaw swings the leaf around it, and the door's collider is updated each frame: a closed door blocks the player and an open one lets them through.

A locked door does not open. Activating it starts a rattle lasting 0.75 s, during which the yaw gets an offset of the absolute value of a 7 Hz sine wave, scaled by a factor that falls linearly to zero. The result is a few knocks against the latch that die away, always toward the opening side, since the door cannot move through its frame.

![The closet door after pressing E, with the leaf swung open and the prompt letter E on screen](/images/2026-09-27-collision-doors-triggers/closet-door-open.jpg "After pressing E the leaf has swung about its hinge, and the player can walk into the doorway.")

## Seeing the colliders in the editor

Invisible geometry is hard to debug, so the inspector has a Collider section with undo, and the viewport can outline colliders: solid ones in amber and triggers in green. It shows at a glance where a collider is a centimetre too thick.

![The editor viewport with amber wireframe boxes around walls and door openings and a green outline for a trigger volume](/images/2026-09-27-collision-doors-triggers/editor-collider-wireframes.jpg "All colliders in the scene: solid ones in amber, triggers in green.")

## Results

The player stops at walls, slides along them and into corners, climbs ledges up to 28 cm and opens and closes the closet door, while the locked door rattles. I checked these with new unit tests and with walk tests that pressed real keys in the running game.

Three limits remain. There is no door creak, because there is no audio system. Nothing in the world moves under physics: the controller handles a moving player against a static world, and doors move by script. And the trigger events are only logged until scripting exists.
