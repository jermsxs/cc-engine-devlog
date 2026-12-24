---
title: Making moving meshes safe to render, and an Animator component
date: 2026-10-13
order: 1
summary: Skinned meshes get bounds that follow the pose and motion vectors for TAA, then an Animator component with crossfades and root motion.
topics: gameplay
cover: /images/2026-10-13-the-animator/play-sequence.jpg
---

A mesh could bend on the GPU, but nothing in a scene could tell it to, and two of the renderer's shortcuts silently assumed that a mesh never moves. A moving character would have been culled while still on screen and smeared by temporal anti-aliasing. I fixed those assumptions first, then built the component that plays clips in a scene, and then gave it editor tools and a script interface. The enemy I am going to build needs all of it.

> **In short**
>
> - **Goal:** play skeletal clips on entities in a scene, with correct culling, anti-aliasing and collision.
> - **Approach:** bounds built from per-joint boxes, motion vectors from two skinning palettes, and an Animator component that crossfades clips and applies root motion through the player's character controller.
> - **What worked:** conservative joined bounds that cost a few dozen matrix multiplications, and tests that compare against held-still renders.
> - **What did not:** the Model Viewer's camera sized its clip distances from the rest pose and sliced off part of a bending tube.
> - **Result:** clips play in a scene, in the viewer and from scripts. The static hallway's GPU time stayed within 0.4% at every position, with identical images.

![Three animated tubes a second apart](/images/2026-10-13-the-animator/play-sequence.jpg "Three frames a second apart: the idle tube nods, the bend tube bends and the walker heads off down the hall.")

## Bounds and culling for a moving mesh

Before drawing an object, the renderer tests a box around it, its bounds, against the camera's view volume. If the box is entirely outside, the object is skipped. The test is cheap, so it runs for every object, but it is only correct if the box contains the whole object. A skinned mesh's box had been the box of its rest pose, so an arm swinging out past it could be culled while still on screen.

The exact box of a posed mesh would need a pass over every vertex each frame. Instead, each joint remembers the box around the vertices it moves, in the joint's own space. Each frame those boxes are transformed by the joints' skinning matrices and joined into one. A posed vertex is a weighted blend of its joints' transforms, so it always lies within the joined box. The result is a little larger than necessary and costs a few dozen matrix multiplications per object. A test scales the tube up and views it from above with only its bent tip on screen. Bent, it is drawn. In its rest pose it is correctly skipped, which is what the old box would have done to the bent tube.

## Motion vectors for skinned meshes

> **Background: how TAA uses motion vectors.** Temporal anti-aliasing (TAA) gets extra samples per pixel by spreading them over time. Each frame the projection is shifted by a sub-pixel jitter, and the renderer blends the new frame with an accumulated history. That blend is only valid if the history pixel shows the same surface point as the new pixel. If something moved, the point at pixel p was at a different pixel last frame. The motion vector is that difference, and TAA reads its history at the shifted position. With wrong vectors, such as zero for a moving object, the history is blended in the wrong place and the object leaves ghost trails.

A motion vector comes from transforming the same vertex twice, with this frame's transforms and last frame's, and subtracting the two clip-space positions. For a skinned mesh, last frame's transform includes last frame's pose, which is why each skinned object uploads two joint palettes, the current and the previous. The depth prepass writes `(current - previous) * (0.5, -0.5)` to a two-channel motion target, with this frame's jitter removed so the jitter is not mistaken for motion.

The case that must not use history is a teleport. When an object respawns or cuts to a different clip, last frame's position is meaningless, and blending across the jump smears the old picture into the new one. An object now restarts its motion when the game asks, or by itself when it moves more than 2 m in one frame. That applies to every moving object, not only skinned ones.

To test it I rendered a bending tube for 24 frames and compared the last frame with the same pose held still until TAA settled. With skinned motion vectors, 0.14% of pixels differ. If every frame restarted its motion, which is what wrong vectors would amount to, 0.63% differ. In the debug view, only a pose change shows motion, and a reset or a 3 m teleport looks like standing still.

![Motion vectors and TAA over a sequence](/images/2026-10-13-the-animator/motion-vectors-and-taa-sequence.jpg "Top: the motion-vector view with the pose held, changed, reset and teleported. Only a changed pose shows motion. Bottom: TAA while the tube bends, at frames 5, 11, 17 and 23.")

While testing, part of the tube disappeared as I orbited it in the Model Viewer. The viewer's camera draws only what lies between a near and a far distance, and it sized them from the straight rest pose. The Bend clip also stretches the tube, so its arm reaches 3 m from the centre, past the 2.3 m the rest pose allowed. The viewer now sizes both distances from the posed bounds. Compared with a CPU drawing that has no near or far limit across 80 views, up to 51% of the tube was missing in the worst view before the fix, and at most 0.16% differs after it, which is edge smoothing.

![Before and after the clip-plane fix](/images/2026-10-13-the-animator/preview-clip-before-after.jpg "The worst view, close in above the half bend. Left: the arm toward the camera is cut away into an open cup. Right: whole.")

## The Animator component

An Animator belongs to an entity that has a skinned mesh. Its fields are the clip (empty means the mesh's first), a speed from 0 to 4, whether it loops, whether it plays on start, a crossfade time, and whether root motion is on. It saves with the scene and undoes like any other edit. The Inspector lists the mesh's clips and warns when the mesh has none or the chosen clip is unknown, and the validation panel lists every animator that cannot play and says why. In edit mode the mesh shows the clip's first frame, so what I place is what starts playing.

![The Inspector on the walking tube](/images/2026-10-13-the-animator/editor-inspector.jpg "The Animator component on the walker: clip Walk, root motion on, and a capsule collider.")

In the game, an animation system runs each step after scripts. It advances every playing clip, collects the events the clip passed, blends between clips and builds the skinning palette for each entity.

**Crossfades.** Cutting from idle to walk makes a character pop because the pose changes in one frame. During a crossfade the system samples the clip being left and the clip being entered, each at its own time, and blends the two poses with a weight that rises from 0 to 1 over the fade time. It uses the same per-joint blend as sampling: linear for translation and scale, normalised lerp on the short arc for rotation. A fade of 0 is a cut, and a cut also restarts the motion vectors.

**State machines.** A character needs rules for which clip plays when: idle until a target is seen, then walk, then attack. That is an animation state machine, and the Animator is deliberately not one. It is the layer under one. It plays a clip, crossfades when told to, and reports events, while the decision logic lives in a C# script. I have not built a graph editor for state machines.

**Root motion.** A walk clip moves the character forward. With root motion on, the clip plays in place and its forward movement and turning are applied to the entity's transform, scaled with it. If the entity has a capsule collider, the movement goes through the same character controller the player uses, so an animated character stops at walls and stays on the floor. In a test, walking at a wall 1.9 m away stops 1.6 m out, the wall minus the capsule's radius. In the hallway, the walker set off down the corridor and stopped at the end wall, 7.9 m on, and stopping Play put it back where it started. glTF's Z axis is mirrored into my left-handed space, so a character that walks toward +Z in Blender walks toward -Z in the engine at rotation 0.

## Preparing clips in the Model Viewer

The Model Viewer is where clips are inspected before a character goes into a scene. It has a clip list, a timeline with scrubbing, and events shown as diamonds that I add by double-clicking and move by dragging with a snap to 30 Hz frames. A crossfade preview runs one clip for half a second and fades into another. A root-motion trail draws the path on the floor, and clicking a joint shows its parent, children and the number of vertices it moves.

The skin-weight view colours each vertex by how much it follows the selected joint, from blue for none through green and yellow to red for fully. It is one more branch in the preview shader. A test selects the tip of the bend tube, and the top fifth comes out red and the foot blue; with the root selected, it flips.

![Crossfade preview and root-motion trail](/images/2026-10-13-the-animator/crossfade-and-trail.jpg "Left three: the Walk clip fading into another clip at weights 0, 0.5 and 1. Right: the root-motion trail with its event dots.")

![The skin-weight view in the editor](/images/2026-10-13-the-animator/editor-skin-weights.jpg "The walker in the skin-weight view with the Mid joint selected. The heat map shows which vertices that joint moves.")

## Editor automation and C# hooks

The editor's automation interface gained six tools with the same reach as the viewer, so a mesh can be imported, its clips checked and a clip played in a scene without clicking. `asset_info` reports a mesh's counts, bounds, skeleton, clip lengths and root travel. `asset_import_set` rewrites an asset's settings with validation, and the mesh re-cooks at once. `viewer_capture` renders a mesh through the preview renderer, even headless, with any clip at any time and any view mode. `viewer_open`, `animation_list` and `animator_play` open the viewer, list clips or animators, and play a clip live or as one undo step.

Gameplay code gets the same control. An entity's `Animator` exposes `Clip`, `IsPlaying`, `Time`, `Speed` and `Loop`, and has `Play(name)`, `CrossFade(name, seconds)`, `Restart()`, `Pause()` and `Resume()`. Setting `Time` is a cut: any blend ends, no events fire and the root does not move. A script receives `OnAnimationEvent(name)` when its entity's clip passes a marked event, right after the clip advances, so it can change clips in response:

```csharp
public override void OnAnimationEvent(string name)
{
    if (name == "step_left")
        Self.Animator.CrossFade("Turn", 0.2f);
}
```

The native side refuses entities without a playable animator, unknown clips and non-finite numbers, and the C# side returns neutral values, so a bad call cannot crash the engine. In the editor, a walker with a script that shows each event printed `p17_walker: step_left (Walk)` during Play.

## Results

Clips now play in a scene, in the viewer, and from scripts and editor tools, and moving meshes are culled and anti-aliased correctly.

Gaps remain. Events do not fire for the clip that is fading out. Editor picking still uses the rest-pose box. Edits to an asset's settings cannot be undone. An entity carries one script, so that script handles all its events. The test tube is a stand-in for a real character.
