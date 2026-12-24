---
title: Building a two-storey house to test the editor's automation tools
date: 2026-10-01
order: 2
summary: A house built entirely through the editor's tool server exposed gaps, fixed with batch undo, one-call fixtures, exact floats and probe volumes.
topics: scenes, editor
cover: /images/2026-10-01-building-a-house/corridor-to-foyer.jpg
---

Every scene I had made so far was one loop of corridor around a solid block. That proved the renderer could draw a hallway. It did not prove that the editor could build anything larger, or that its automation interface was complete enough to build with.

The editor has a tool server that speaks the Model Context Protocol (MCP), so external programs can operate it. As a test I designed a house the way a level designer would, with six rooms and a stairwell on the ground floor and four rooms and a landing above, and built all of it through that interface, driven by a build script. Whenever a tool got in the way, I noted it. The house was the test case, and the gaps it exposed are what this post is about.

> **In short**
>
> - **Goal:** find out whether the editor's tools are complete enough to build a multi-room, two-storey level without touching the UI.
> - **Approach:** write a build script that uses only those tools, and fix each gap in the tool that caused it.
> - **What worked:** batches that fold many edits into one undo step, compound fixtures such as doorways and stairs, and writing floats in their shortest exact form.
> - **What did not:** the first build needed 727 calls for 314 entities, and the scene writer lost float precision.
> - **Result:** a full rebuild takes 28 calls in 5.5 seconds, every edit is undoable, and the scene validates with 0 errors.

![The corridor looking through a new doorway into the foyer](/images/2026-10-01-building-a-house/corridor-to-foyer.jpg "The new opening in the corridor's inner wall: a lamp in the foyer, the storage door at the back and the gallery rail above.")

> **Background: the editor's tool server.** It exposes editor operations such as `entity_create`, `field_set`, `render_screenshot` and `scene_validate` as named operations with typed arguments. With the editor running, calls travel over a named pipe to the live editor and every edit lands on its undo stack. Without it, the same tools work on a headless copy of the scene with offscreen rendering.

## The house and two engine changes

The ground floor keeps the original corridor loop. The solid block in the middle became a foyer, a parlor, a study, a dining room, a kitchen and a storage room. A straight run of 19 steps climbs the foyer's east side into a double-height stairwell. Upstairs, a gallery landing leads to a master bedroom, a bathroom, a nursery and a locked attic door.

Two engine changes were needed before the rooms could behave. First, a lamp lights every surface in range unless a shadow map blocks it, and only the four lamps nearest the camera have shadow maps, so an upstairs lamp would light the room below through the floor slab. A light can now carry a box and fades out past it, and every lamp in the house is clipped to its room. With the boxes off the leak measured under one grey level, but the boxes are cheap and also stop fog glowing through walls. Second, a scene with more than 63 lights used to lose lights silently. The renderer now keeps the 63 nearest the camera and warns, with the number dropped.

## What the first build showed

The first version of the script made 727 calls, created 314 entities and took about ten seconds. The editor handled that easily. The weakness was in the shape of the interface. A tool set where a wall lamp takes seven calls and a door four or five is not complete, because the caller must know how a lamp is assembled. The list from that run:

- There was no batch operation, so every entity was one call.
- There were no whole fixtures.
- There was no spatial query, so trimming the decals that crossed a new doorway meant reading the scene file by eye.
- The scene writer lost float precision.

## Batches: one call, one undo step

> **Background: how an editor undoes things.** Most editors use the command pattern: each edit pushes a record onto a stack with enough information to reverse it, and undo pops it and applies the reverse. That works when one gesture is one edit. A script that makes 600 edits would leave 600 entries, and a failure halfway through would leave half a lamp in the scene. A transaction fixes both. It groups edits into one undo entry and, if any edit fails, reverses the ones already made.

My transaction lets the edits inside it go through the normal path, so each records its own step. When the batch body finishes, I take those steps back off the history and fold them into one. For each entity the batch touched, that step stores its state before the first change and after the last. Storing net states instead of a list of operations has three consequences:

- An entity created and deleted inside the batch leaves no trace.
- An entity that ends up unchanged is dropped from the step.
- Undo restores every entity to its earlier state, and redo brings back the same entity ids, so later references stay valid.

If any edit fails, the steps already recorded are reversed in reverse order, nothing enters the history and the error names the failing operation.

A batch tool sends a list of operations in one call. An operation can name what it creates (`"ref": "light"`), and later operations refer to it as `"$light"`, as an entity, a parent or a field value, so a lamp's component can point at the light created two operations earlier. A separate query tool finds entities by world-space box, component, tag or name, which replaced my manual search for doorway decals.

![The editor after one batch call](/images/2026-10-01-building-a-house/editor-batch.jpg "One batch call created a crate and duplicated it five times, each copy offset from the last. The status bar shows it as a single step, 'MCP: six crates'.")

| | Calls | Undo steps | Edit time in the live editor | Resulting scene |
|---|---|---|---|---|
| One call per edit | 727 | 685 | 5.1 s across the passes | |
| One batch per pass | 48 | 7 | 0.56 s across the passes | byte-identical |

Batching changes how edits are submitted and recorded, not what they produce.

## Compounds: whole fixtures in one call

Even with batches, the caller still has to know how a doorway is built. I moved that knowledge into the editor as compounds, so a caller states intent and the editor produces the geometry.

- **Doorway.** Given a point on the floor inside a wall and the side the door opens into, the editor splits the wall into left, right and header pieces that keep its material and collider. It cuts the baseboard and chair rail so they stop at the casing, shortens grime bands that crossed the opening, removes stains inside it, and adds the frame and, if requested, a leaf with a lock and a message.
- **Stairs.** Given the foot, the direction and the total height, the editor chooses a riser count and height the player can climb, and refuses a flight with risers that are too tall: five risers of 0.52 m are rejected. It adds colliders, handrails, newels and balusters.
- **Light boxes fitted to the room.** The editor casts rays from the light toward the nearest wall, floor and ceiling and sizes the box from the hits. Stair steps, door headers and furniture do not count as walls, and door leaves do, because doors start closed.

The light fitting had a flaw that the house showed at once. Two corridor lamps sat in line with the new dining room and kitchen doors, so a single ray per direction passed through the open doorway and their boxes swallowed the rooms behind. Each direction now casts nine parallel rays 0.6 m apart and takes the nearest wall.

A full rebuild is now 28 calls in 5.5 seconds, and the doorways trim their own decals.

![A doorway cut into the corridor wall by one compound](/images/2026-10-01-building-a-house/corridor-doorway.jpg "The foyer doorway cut into the corridor's inner wall by one doorway compound. The baseboard and chair rail stop at the casing, and the grime band ends at the opening.")

## Writing floats exactly

> **Background: how many digits a float holds.** A 32-bit float has about 7.2 significant decimal digits. Near 1.0 neighbouring floats are about 1.2e-7 apart, so a decimal printed with six places can land between two floats and name a different one. The shortest decimal that reads back as exactly the same float is well defined, and `std::to_chars` produces it.

My scene writer printed every number with six fixed decimals, which looks tidy but discards bits. The editor fitted a light box at `-0.9949999` and the writer saved `-0.995000`, a different float. Lighting bakes carry a fingerprint, a hash of the scene values they depend on. The editor hashed the floats in memory, the game hashed the values it read back from the file, and the two never matched, so the game reported the editor's fresh bake as stale.

The writer now emits the shortest exact form, in one place, so every float it writes is covered. Round values got shorter and computed values kept the digits they need, which shrank the house file from 640 KB to 577 KB. A test writes 200,000 floats sampled across the whole range, reads each back and compares bit for bit. The old writer fails it and the new one passes.

## Walking the house

Walking through the finished house turned up three more problems, and I fixed each in the tool that caused it.

**Stairs away from the wall.** The stairs were built at the width given, which in the foyer left a 26 cm strip of floor between the step ends and the wall. A side with no rail now looks for a wall within 45 cm. If it finds one, the steps run to the wall's face and a painted skirt board climbs the wall along the nosings, and the wall's trim stops where the skirt reaches it.

![The flight meeting its wall under a skirt board](/images/2026-10-01-building-a-house/stairs-wall-after.jpg "After the change: the steps meet the wall under a painted skirt board that climbs with them.")

**A black slot under the doors.** A doorway cut the wall down to its base, and the rooms' floors stop at the wall faces, so each opening showed an 8 cm black slot. The doorway now keeps the wall below floor level and lays a dark threshold board across the opening, lapping onto both floors.

![A threshold board across the doorway](/images/2026-10-01-building-a-house/threshold-after.jpg "After: a threshold board laps onto both floors where each opening used to show an 8 cm black slot.")

**The view shook on the stairs.** The camera followed the feet with an exponential catch-up, which moves the view by a fixed fraction of its remaining error each frame. When the target jumps, the view's vertical speed jumps from zero to its maximum in one frame. Each riser lifts the feet 19 cm at once, and one arrives every 0.16 s at walking pace, so the eye jumped and settled about six times a second.

A critically damped spring removes the discontinuity. Its acceleration is `-w² · offset - 2 · w · velocity`, with `offset` the distance from the view to the feet and `w` the natural frequency, 8 per second. That damping returns to the target as fast as possible without overshooting. Because velocity is part of the state it can only change gradually, so a step in the target becomes a glide. Over the middle of the flight, the largest frame-to-frame change in vertical speed fell from 0.56 to 0.04 m/s going up and from 0.34 to 0.09 m/s going down.

## Probe volumes

The house's bounce light came from one probe grid over both storeys at 0.6 m spacing, and some probes sat inside the slab between the floors. A scene can now hold up to 8 probe volumes, each baked on its own grid. Where they overlap, the smallest box wins and fades out one spacing past its edge. The house has three: the ground floor, the upper floor above the slab, and a 0.45 m grid over the stairwell. That is 10,299 probes instead of 12,288, none straddling the slab.

## Results and open issues

The house builds in under ten seconds through the editor's tools, every edit is undoable, and the scene validates with 0 errors. In the hallway no pixel moves by more than 6/255. The house costs 0.04 to 0.06 ms more GPU time than before the stairs and probe changes, with every pose at 1.2 to 1.6 ms.

The interface is not complete yet. Reusable entity sets authored in the editor would extend the four built-in compounds, and the Create menu does not offer the compounds, which exist only through the tools. Probe volumes blend only by box size, and a volume per room with blending stopped by walls would need portals. The skirt board is a plain painted box and should be an authored moulding like the baseboards, and the rooms are still empty of furniture.
