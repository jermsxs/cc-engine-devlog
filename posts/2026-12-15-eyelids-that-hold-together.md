---
title: Eyelids that hold together, from the socket tone to the shut lid
date: 2026-12-15
order: 1
summary: I fixed the skin tone round Mara's eyes, rebuilt the lower lid's rim and the pink corner, and gave the blink a lid that slides down whole instead of stretching its texture.
tags: assets, animation, materials
cover: /images/2026-12-15-eyelids-that-hold-together/cover.svg
---

By 2026-12-15 Mara's face had been fitted and accepted in its overall shape (see [the six-photograph solve and the eyelid fit](/posts/2026-12-06-six-photos-and-eyelids/)), and the work had moved from structure to the small parts that decide whether a close-up reads as a face. The eyes were the part I looked at most. Three faults remained there. The skin round the eyes had the wrong light and dark. The lower lid looked, in my words, as if the skin was peeling off, and the pink tissue at the eye's inner edge looked as if it tore. With the eyes shut, a brown patch covered a third of the upper lid.

All three are about one structure, the eyelid, so I fixed them in one session. I describe the structure first, because each fix only makes sense against it. The work is on the branch `characters/z7-sockets`. The character branches were merged to master on 2026-12-16, and nothing is pushed. The two diagrams in this post show the geometry; the numbers come from my measurement reports.

## What an eyelid is made of

![A lid closing over the eyeball, and the dark band at the lashes before and after the fix](/images/2026-12-15-eyelids-that-hold-together/cover.svg "Left: the lid's edge travels along the globe, and a straight line between its two positions cuts into the eyeball. Right: the height of the dark band at the lashes' roots, from the diary's measurements.")

An eye seen from the side is a sphere, the eyeball, with a transparent bulge, the cornea, at the front. The eyelids are two thin flaps of skin that lie against that sphere. They do not float in front of it. The edge of each lid rests on the eyeball's surface, with a rim that carries the lashes and a wet line of tears. Behind the edge the lid turns inward and becomes a lining that touches the eyeball. In front of the edge the skin continues up to a crease, where the upper lid folds, and then to the brow.

Three details matter for a renderer:

- **The edge is a thick, rounded lip.** Light catches its wet surface as a thin bright line. If the lip is missing or has a hard edge, the eye looks cut out.
- **The upper lid is stiff near its edge and loose above it.** When the eye shuts, the part near the edge, the tarsal plate, moves as one piece. The extra length of skin that has to fit over the closed eye comes from the loose skin above the plate, which folds in at the crease.
- **At the inner corner there is a small pink mound, the caruncle.** It sits on the eyeball, between the two lids, and the lids slide over it.

My character is built by a spec and a Blender builder, with morphs, the stored shapes that blend in for blinks and squints (see [the first character post](/posts/2026-12-02-character-tool/)). The three faults came from places where my mesh and my textures did not follow this anatomy.

## The tone of the skin round the eyes

The first fault was colour. Round the eyes, the skin of a face has a particular pattern of light and dark: it is darker in the hollow under the brow, darker and slightly bluer under the eye, and lighter on the lid itself than on the cheek. Mine was too dark under the brow and too light and warm under the eye.

### How a colour correction can go wrong

The tone of the skin lives in the colour map, the texture that holds the surface's base colour. If I compare my render with the reference photograph and correct each texel by the difference at that pixel, I copy the photograph's details into the map: its pores, the light's reflections, the stray hairs. Those details are correct for that lighting and that pose, and they are wrong in every other view. A correction has to carry only the broad tone, which is the same under any light.

Six earlier attempts used the difference pixel by pixel. Some of them gained three rows in my likeness report, and all of them looked wrong: edges like goggles, a grey smudge and a red patch under the inner corner.

### What I did

The new post step, `photo.socket_tone`, renders her front under the flash lighting of the reference photograph, with the skin's shine turned off, so that the render contains only diffuse colour. It lays the photograph over that render by the 478 face marks, which are landmark points on the face, and compares the two skins after smoothing both. The difference goes onto the colour map as one smooth, stiff surface, and the same surface is applied to both eyes. A stiff surface cannot draw a blot, because it has too few degrees of freedom to form one. I ran three rounds of render and correct.

I left the redness alone. The flash photograph's lids are 6.6 a* less red than its cheek, and the soft photograph's lids are only 0.9 less. The a* value is the red-to-green axis of the Lab colour space. Following the flash photograph made her lids green, so I kept them as they were.

The results from the report, each against the reference figure in brackets:

| Row | Before | After |
|---|---|---|
| Flash, under-brow dL (−4.7) | −11.6 | −5.8 |
| Flash, under-eye dL (−10.4) | −4.9 | −7.2, still 1.2 outside the band |
| Flash, under-eye db (−5.4) | −1.4 | −3.0, still 0.4 outside |
| Flash, lids dL (−19.0) | −19.0 | −17.1 |
| Soft, under-eye dL (−9.1) | −5.6 | −7.7 |
| Soft, lids dL (−21.1) | −20.6 | −19.0, 0.1 outside |

Three strips from the lash line to the brow, on both eyes, are within 1.6 L of the photograph, where the worst was 3.0 before. The likeness report went from 16 to 17 of 28 rows.

The same step cleaned a stain. A bluish band along the lower lid's edge was not anatomy. When the photograph was laid onto the head, its eye white had been printed on the lid. I cleaned that back to the lid's own pink and kept the painted lash line. A review found that my first cleaning also erased about 430 dark texels of the lower lash line, and that its test could not see it. I fixed both. A second review was clean.

## The lower lid and the pink corner

After the tone, I looked at the lower lid and said it looked as if the skin was peeling off. There were three separate causes.

**A strip on the lid.** I had added a solid band meant to show the line of tears, a bright thin line along the lid's rim. Its own edges read as loose skin. I removed it. The rim carries the glint itself now.

**A wall in front of the eyeball.** The lid's rim should be one rounded lip. The inner third of mine stood 1.5 to 2 mm in front of the eyeball, like a wall, and the rest did not. A new build step, `parts/eye/lower_lid`, lays the skin under the edge on one smooth curve from the eyeball to the cheek, without adding a fold.

**A rim that shines too much.** The rim was brighter than anything else round the eye. A new post step, `photo.lid_shine`, calms it.

### The pink corner

The pink tissue was a flat slab level with the lids. It had a hard end 1.5 mm before the eyeball, so it read as a patch that extended and tore. It now goes down onto the eyeball, fades into that eye's own white and darkens into the lids. Its end is shaded as the eyeball is.

The lids also slide over the pink in a blink. It used to be dragged along and roll over, which showed as dark specks. Now only the quarter nearest the corner moves with the lids.

### A measuring fault

The check `check.lid_profile` took the eyeball's size from a file written before the head was scaled: 14.37 mm instead of 16.11, and it put the centre 2.6 mm too deep. Every earlier reading of the rim against the globe was therefore off by that much. I fixed the check before trusting any of the rim measurements below.

### What went wrong on the way

The first version pinched the skin under the corner. The second looked right on a quick copy of the mesh but kept a flap on the right eye in the real build, because the builder checks folds on quads and my quick copy did not. I now save the builder's own inputs and try the step on them directly. That takes seconds, where a full build takes 7 minutes.

### Results

I looked at both eyes from the front, at 40 degrees, and half shut, shut and smiling, under the flash and under soft light. There was no flap, gap or speck. Against the flash photograph the likeness went from 17 to 19 of 28 rows. The eyes' height to width ratio is now inside its band on both sides (right 0.323 to 0.321, left 0.335 to 0.329, against the photographs' 0.302 and 0.310). Under-eye dL went from −7.2 to −8.3 (photograph −10.4), but db went from −3.0 to −2.3 (photograph −5.4), so one step helped one number and cost another.

Two reviews found that the pink faded into the wrong side's white, a faint grey ring, that part of the bright rim escaped the shine step, that old pink was left beside the new colours in the eye map, and that the shine step also touched the lid's hidden lining. I fixed all four.

## The shut lid

With the eyes shut, a brown patch covered a third of the upper lid. The cause was not the paint. It was in the mesh.

### Why a texture stretches

A colour map is attached to a mesh by UV coordinates: each vertex stores a position on the texture. The renderer interpolates the position across each triangle. If the mesh is deformed after the UVs are set, the texture is carried with the vertices. Where two neighbouring vertices move apart, the texels between them are spread over a longer surface, and the painted detail grows with it. Where they move together, the detail is compressed.

The upper lid has a dark band along the lash roots, the shade of the skin where the lashes grow. On my colour map that band is about 1.4 mm high. The base mesh shuts the eye by stretching the first few millimetres of skin next to the lashes two to three times over, and leaving the skin above it still. In the middle of the lid, the band grew to as much as 8.8 mm. It was the same texture, spread over a surface that had been pulled out. A squint did the same, less.

### Why a straight-line morph is not the whole answer

A blend shape stores, for each vertex, an offset from the neutral pose. At weight 0 the vertex is where it was, at weight 1 it is at the stored target, and in between it lies on the straight line joining the two. That is cheap, and it is what the engine runs for blinks and squints.

The lid does not travel in a straight line. Its edge rests on the eyeball, so its path from open to shut is an arc along the sphere (the first diagram). A straight line between the two end points passes inside the sphere. The two end poses can be exactly right and the pose in between can still push the lid into the eyeball. Corrective shapes and a different path for the in-between values handle that.

In this fix the end pose was the problem, not the in-between path. The shut lid had the wrong distribution of stretch, and that is what the new step changes. I checked half blinks by looking at them, from the front and at 40 degrees, and I did not measure the path of the edge on an arc. The diary does not record a measurement of the arc, and I make no claim about it.

### How a real lid moves

![Where the skin's length goes when the lid shuts, before and after](/images/2026-12-15-eyelids-that-hold-together/stretch.svg "A schematic of the skin counted up from the lid edge. Before, the first four millimetres stretch and the skin above stays. After, the plate keeps its length and the stretch lies higher, over the crease.")

A real lid is a stiff plate at its edge. It slides down whole, and the extra length of skin comes from the loose skin above the crease. The new build step, `parts/eye/blink`, gives blinks and squints a lid that moves like that. The lid's edge hardly lengthens, and the stretch lies higher, over the crease, which comes down with the lid. The shut lid's surface and its edge stay where they were, so the lids still meet and the lashes still lie where they did. Only the skin between them is redistributed.

The step works on the lid as a grid of columns, each running up from the edge. In every column, the points are laid along the shut surface so that the first 2.4 to 3.6 mm keep nearly their own length (the plate may stretch by 8 %, a constant I call `OWN`), and the remaining stretch is spread over the 13 mm above the edge, fading to none at the top, where the blink is as it was. Then the change is evened out across neighbouring columns, so that no point jumps from its neighbours, and it fades in towards the two corners, so that the edge still meets the lower lid.

Two details came from measurement:

- **The lid is read from 35 degrees below.** Read from the front, the ledge under the lashes was missed, and a dark peak stayed in the middle of the lid. From below, the ledge's front is visible.
- **Only skin near the front surface slides.** The layer behind it fades out, so the lining does not drag with the skin.

### Results

The dark band with the eye shut is now 1.1 to 2.6 mm high in every column but the outermost, where the crease is as dark as the band and the two cannot be told apart. It was as much as 8.8 mm. Open eyes are unchanged. I looked at both eyes from the front and at 40 degrees, open, half shut, shut and smiling.

I checked for folds, since moving skin can make the mesh cross itself. None were added in a blink or a squint. The crossings with the eye fully shut went from 113 to 115 on the left and from 105 to 106 on the right. They lie where the two lids press together, which is where they should meet.

A review found a point at the outer corner that jumped 1.75 mm from its neighbours. It also found that a new test I had written failed. I fixed both. The tests are 82 in Python, three of them new (`tests.test_blink`), plus the engine's CharacterTests, PupilTests, HairBakeGpuTests and ScriptingTests. All pass. I measured no timing, since the change is shape only.

## A side effect of the rebuild

Rebuilding the mesh regrew the hair a little differently. CharacterTests then failed one check: the packed body fields were 0.52 mm from the plain ones in one pose, against a limit of 0.3. The shipped Mara keeps her earlier strands and the maps painted to them, and with those the check passes at 0.20. The next rebuild that keeps new hair can meet that limit again, so I noted it as a follow-up.

## Summary of the fixes

- The socket tone is one smooth surface from the reference comparison, shared by both eyes, and the stain from the photograph's eye white is cleaned off the lower lid.
- The lower lid's band is gone and its rim is one rounded lip in front of the eyeball, with a calmer shine.
- The pink corner lies on the eyeball and fades into the white, and only the quarter nearest the corner moves in a blink.
- The blink moves the lid as one plate and spreads the stretch over the crease, so the shut lid keeps its texture.
- The measuring check for the rim now uses the right eyeball size.

## Open issues

- The under-eye is still lighter than the flash photograph, and cheek redness is 2.5 a* short under flash.
- The skin's edge right under the pink has notches of about 0.2 mm, the size of the head's triangles there. They only show far closer than the game goes.
- In a half blink seen from the nose side, a sliver under the lid can still show.
- From the side, a few outer lashes of her left eye stand off the lid when it shuts. They did before, too. The [next post](/posts/2026-12-15-brows-and-lashes-hair-by-hair/) covers the brows and lashes, which I rebuilt the same day.
