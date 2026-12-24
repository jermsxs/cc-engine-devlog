---
title: Skeletal animation basics: import, posing and GPU skinning
date: 2026-10-12
order: 1
summary: Skeletons, skin weights and clips import from glTF, a pose runtime samples and blends them, and the GPU bends the mesh around the joints.
topics: gameplay
cover: /images/2026-10-12-skeletons/scene-rest-vs-posed.jpg
---

Everything in the engine had been static: walls, props, doors that swing on a fixed hinge. A character that bends at the elbow needs a hidden structure inside its mesh, and my importer threw that structure away. This post covers what that structure is, how a pose is computed from it, and how the GPU applies the pose to tens of thousands of vertices.

> **In short**
>
> - **Goal:** import an animated character and show it bending, lit and shadowed like any other object.
> - **Approach:** keep the skeleton, skin weights and clips from glTF, pose the skeleton on the CPU, and skin every vertex in the GPU's vertex shader.
> - **What worked:** a separate 16-byte vertex stream for joints and weights, so static meshes pay nothing, and a test that compares the GPU's outline with CPU skinning.
> - **What did not:** the first comparison reported 8% of pixels wrong, and the test was at fault.
> - **Result:** a bone-driven tube bends in the Model Viewer and in a lit scene, with its shadow following. The static hallway's GPU time is within 1% and its images are identical.

![A tube in the full frame, at rest and posed](/images/2026-10-12-skeletons/scene-rest-vs-posed.jpg "In the full lit frame, the tube at rest (left) and posed (right). Its shadow follows the bend.")

## How a skinned character is stored

> **Background: skeleton, bind pose and skin weights.** A skeleton is a tree of joints. Each joint has a translation, a rotation and a scale relative to its parent, so moving a hip moves the leg, the foot and the toes with it. Multiplying the local matrices down the tree gives each joint's matrix in model space. The bind pose is the pose the skeleton was in when the artist attached the skin, often a T-pose. Each joint's model-space matrix there is B, and its inverse, B^-1, takes a vertex from model space into the joint's own space. Skin weights state, for every vertex, which joints it follows and how strongly. A vertex on the elbow might be 60% forearm and 40% upper arm. Four joints per vertex is the usual limit, and the weights add up to 1.

The importer now keeps all three parts.

- **The skeleton.** Joints are stored with a parent always before its children, each with its rest translation, rotation and scale and its inverse bind matrix. A node that sits between joints without being one, such as Blender's armature object above the root bone, is folded into the joint below it.
- **The skin.** Each vertex stores up to four joints and four weights. If a file gives more, the importer keeps the strongest four and says so.
- **The clips.** Each animation is resampled to 30 frames a second, whatever rate the file used. All three of glTF's interpolation modes work: step, linear and cubic spline.

Handedness needed care. glTF is right-handed and my engine is left-handed. A static mesh only needs each vertex flipped. A skeleton needs every joint's translation, rotation and matrix mirrored consistently, or a bending arm bends the wrong way. A test checks a whole bent pose against an answer worked out by hand.

Tests should not need Blender, so a small Python script builds a skinned test asset: a 3 m tube on a three-bone chain with a "Bend" clip that uses all three interpolation modes. The Model Viewer draws the skeleton over a model as a line per bone and a cross at each joint.

![The test tube with its skeleton drawn over it](/images/2026-10-12-skeletons/viewer-bones.jpg "Three joints, one metre apart, inside the 3 m tube. The panel lists the three joints and the one-second Bend clip.")

## How skinning is computed

To pose the mesh, the runtime computes each joint's current model-space matrix M. A vertex that follows one joint j then moves like this:

```text
v_posed = v_bind * inverseBind_j * M_j
```

Read it left to right. The inverse bind matrix takes the vertex into the joint's local space, where it is a fixed offset from the joint. The current matrix M puts that offset onto the joint's new position and orientation. The product `inverseBind * M` is the joint's skinning matrix. In the bind pose M equals B, the product is the identity, and every vertex stays where it was imported. A test checks exactly that.

A vertex that follows several joints uses the weighted blend of their skinning matrices:

```text
S = w0*S_j0 + w1*S_j1 + w2*S_j2 + w3*S_j3
v_posed = v_bind * S
```

This is linear blend skinning. The diagram shows one vertex near the elbow of a two-bone chain. If it followed only bone A it would stay put, and if it followed only bone B it would swing round with it. At 50% and 50% it lands halfway between.

![Linear blend skinning with two bones and one vertex](/images/2026-10-12-skeletons/skinning.svg "One vertex near a joint: where it lands under each bone alone (hollow) and under equal weights (filled).")

Linear blending averages matrices, and the average of two rotations is not a rotation. Take two bones that differ by a twist of angle θ about their shared axis, and a vertex at distance r from the axis with weights of 50%. Its blended position is halfway between the two rotated positions, at a distance of `r * cos(θ/2)` from the axis. At a 90-degree twist the cross section has shrunk to 71% of its radius, and at 180 degrees it has collapsed to the axis. This is the candy-wrapper effect: a forearm twisted far enough pinches shut like the end of a wrapped sweet. Production rigs hide it with helper joints that share the twist along the limb, with dual quaternion skinning, which blends rotations properly, or with corrective shapes. My skinning is plain linear blending, and my test tube bends without twisting, so I have not seen the artifact yet.

## The pose runtime

Stored frames are not motion. The pose runtime turns them into a pose at any time, in plain CPU code with no GPU, which makes it easy to test.

A clip holds one track per joint, with a translation, a rotation and a scale at every frame. To pose the skeleton at time t, the runtime finds the two stored frames around t and blends them. A pose at 0.517 s uses the frames at 0.500 s and 0.533 s with the weight `(0.517 - 0.500) / (0.533 - 0.500)`. This keeps slow motion and odd playback rates smooth.

Translations and scales use linear interpolation. A rotation is a unit quaternion, and the exact blend between two is spherical interpolation (slerp), which moves along the arc at constant angular speed but needs trigonometry. The cheaper normalised lerp blends the four components linearly and renormalises. For rotations a few degrees apart, such as neighbouring frames at 30 Hz, the two are nearly identical. For rotations far apart it changes speed along the arc, which shows only in a long blend. I use normalised lerp, taking the short way round: a quaternion and its negative are the same rotation, so if the dot product of the two is negative, one is negated first.

The same blend works between two poses, which is the base for crossfades. Playback loops, or plays once and holds the last frame.

A walk clip moves the character forward by itself. The runtime measures how far the root joint moved and turned over a step, even across a loop, so the game can move the character by exactly that much or remove it from the pose and let the character walk on the spot. Height and lean stay in the pose; only ground position and heading are removed. A mesh's settings file can also mark moments in a clip, such as a footstep at 0.42 s of "walk". An event fires once each time playback passes it, in order, even when one long frame passes several.

## Skinning on the GPU

The CPU computes one skinning matrix per joint, a few dozen matrices per character. The GPU applies them, because a character has tens of thousands of vertices and each one's work is independent. Skinning on the CPU would mean moving every vertex and uploading the whole mesh every frame.

There are two common places to run it. A compute pass can skin all vertices once and write a new vertex buffer, which every later pass draws as a static mesh. That is better when many passes draw the same character, or when ray tracing needs the posed geometry. A vertex shader can skin each vertex as it is drawn, with no extra buffer or dispatch, but every pass that draws the mesh repeats the blend.

I chose the vertex shader. A skinned vertex costs four matrix fetches and a weighted sum, and my scene has a handful of characters, so repeating the blend in the depth prepass, the main pass and the shadow tiles is cheap. If I add ray tracing, or the passes multiply, pre-skinning in a compute pass is what I would change.

The design rule was that nothing static should pay for animation.

- **A separate stream.** Joint indices and weights live in a second vertex stream of 16 bytes per vertex: four 16-bit indices and four 16-bit weights. The ordinary vertex format is untouched. A test checks that the weights, packed to 16 bits, still add up to exactly one.
- **Skinned twins of the pipelines.** The opaque pass, depth prepass, glass, shadows, debug views, selection outline and preview each get a skinned twin, built the first time a skinned mesh is drawn with it.
- **A palette per object.** Skinning matrices are stored as `float3x4`, three rows per joint, because the fourth row of an affine matrix is always (0, 0, 0, 1). That is 48 bytes instead of 64.
- **Two poses.** Each object uploads this frame's palette and last frame's. The previous one gives each vertex's previous position, which temporal anti-aliasing needs to follow a moving arm.
- **Probe lighting.** A lightmap baked in one pose cannot hold a body in another, so skinned objects are lit by light probes, like doors and thrown props. A new pose also re-renders the shadow tiles that see it, so shadows follow the body.

## Checking the GPU against the CPU

The test takes the bend tube halfway through its clip, draws it with the GPU preview, then skins the same vertices on the CPU, fills the same triangles through the same camera and compares the outlines. No pixel differs by more than a pixel's width, posed or at rest.

The first run reported 8% of pixels wrong. The difference image showed why: the tube is open at its tip, the GPU skips the back faces you would see through the opening, and my test filled every triangle. With back faces skipped in the same way, the match is exact.

![The Model Viewer with the tube bent](/images/2026-10-12-skeletons/model-viewer-bend-skinned.jpg "The Model Viewer at 0.5 s of the Bend clip. The tube bends with its bones drawn over it.")

## Results

A bone-driven mesh bends in the viewer and in a lit scene, and the static hallway's GPU time stays within 1% at all six benchmark poses.

Three things are missing. The mesh's bounds still come from the bind pose, so a swinging arm could be culled while on screen. Motion vectors for skinned meshes need a check, including teleports. And nothing plays clips in a scene yet, because that is the job of an animation component.
