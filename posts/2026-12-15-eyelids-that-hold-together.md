---
title: Eyelids that keep their texture when the eye shuts
date: 2026-12-15
order: 1
summary: Fixing the skin tone round Mara's eyes, rebuilding the lower lid and pink corner, and making a blink slide the lid down whole.
topics: faces
cover: /images/2026-12-15-eyelids-that-hold-together/cover.svg
---

Mara's face had been fitted and accepted in its overall shape (see [the six-photograph solve and the eyelid fit](/posts/2026-12-06-six-photos-and-eyelids/)). What remained were the small parts that decide whether a close-up reads as a face, and the eyes came first. Three faults were left. The skin round the eyes had the wrong light and dark. The lower lid looked as if the skin was peeling off, and the pink tissue at the eye's inner edge looked torn. With the eyes shut, a brown patch covered a third of the upper lid.

All three come from one structure, the eyelid, so I describe it first. Each fix only makes sense against it.

> **In short**
>
> - **Goal:** an eye that holds together open, half shut and shut, and has the right tone round it.
> - **Approach:** correct the skin tone with one smooth surface instead of per-pixel differences, rebuild the lower lid and corner on the eyeball's surface, and change how the blink spreads the skin's stretch.
> - **What worked:** a lid that moves as a stiff plate, with the extra skin taken from the crease above it.
> - **What did not:** six earlier tone corrections that copied the photograph's detail into the colour map.
> - **Result:** the dark band at the lashes of a shut lid is at most 2.6 mm high in most of the lid, where it was up to 8.8 mm; the likeness report passes 19 of 28 rows against 16 before.

![A lid closing over the eyeball, and the dark band at the lashes before and after the fix](/images/2026-12-15-eyelids-that-hold-together/cover.svg "Left: the lid's edge travels along the eyeball, and a straight line between its two positions cuts into it. Right: the height of the dark band at the lashes' roots.")

## What an eyelid is made of

An eye seen from the side is a sphere, the eyeball, with a transparent bulge, the cornea, at the front. The lids are two thin flaps of skin that lie against that sphere. The edge of each lid rests on the eyeball's surface as a rounded rim that carries the lashes and a wet line of tears. Behind the edge the lid turns inward and becomes a lining that touches the eyeball. In front of the edge the skin continues up to a crease, where the upper lid folds, and then to the brow.

Three details matter for a renderer:

- **The edge is a thick, rounded lip.** Its wet surface catches light as a thin bright line. If the lip is missing or has a hard edge, the eye looks cut out.
- **The upper lid is stiff near its edge and loose above it.** When the eye shuts, the part near the edge moves as one plate. The extra skin that has to cover the closed eye comes from the loose skin above the plate, which folds in at the crease.
- **At the inner corner there is a small pink mound, the caruncle.** It sits on the eyeball between the two lids, and the lids slide over it.

My character is built from a specification by a Blender builder, with morphs, the stored shapes that blend in for blinks and squints (see [the character tool post](/posts/2026-12-02-character-tool/)). The three faults came from places where my mesh and textures did not follow this anatomy.

## The tone round the eyes

The skin round an eye has a typical pattern. It is darker in the hollow under the brow, darker and slightly bluer under the eye, and lighter on the lid than on the cheek. Mine was too dark under the brow and too light and warm under the eye.

The tone lives in the colour map, the texture that holds the surface's base colour. If I compare my render with the reference photograph and correct each texel by the difference at that pixel, I copy the photograph's details into the map: its pores, its reflections, its stray hairs. They belong to that light and that pose and are wrong in every other view. A correction has to carry only the broad tone, which stays the same under any light. Six earlier attempts used per-pixel differences. Some gained three rows in my likeness report, and all looked wrong: edges like goggles, a grey smudge, a red patch under the inner corner.

The new method renders her front under the lighting of the reference photograph with the skin's shine turned off, so the render holds only diffuse colour. It lays the photograph over the render using 478 face landmarks, smooths both, and compares them. The difference goes onto the colour map as one smooth, stiff surface, shared by both eyes. A stiff surface has too few degrees of freedom to form a blot. I ran three rounds of render and correct.

I left the redness alone. In the flash photograph the lids are 6.6 a* less red than the cheek, and in the soft one only 0.9 less. The a* value is the red-to-green axis of the Lab colour space. Following the flash photograph made her lids green.

| Row | Photograph | Before | After |
|---|---|---|---|
| Flash, under-brow lightness | −4.7 | −11.6 | −5.8 |
| Flash, under-eye lightness | −10.4 | −4.9 | −7.2 |
| Flash, lids lightness | −19.0 | −19.0 | −17.1 |
| Soft, under-eye lightness | −9.1 | −5.6 | −7.7 |

The same step cleaned a stain. A bluish band along the lower lid's edge was not anatomy: when the photograph was laid onto the head, its eye white had been printed on the lid. I cleaned that back to the lid's own pink and kept the painted lash line. My first cleaning also erased about 430 dark texels of the lower lash line, and its test could not see them.

## The lower lid and the pink corner

The lower lid had three separate faults.

1. **A strip on the lid.** I had added a solid band to show the line of tears. Its own edges read as loose skin. I removed it, and the rim carries the glint itself.
2. **A wall in front of the eyeball.** The rim should be one rounded lip. The inner third of mine stood 1.5 to 2 mm in front of the eyeball. A new build step lays the skin under the edge on one smooth curve from the eyeball to the cheek, without adding a fold.
3. **A rim that shone too much.** It was brighter than anything else round the eye, so a separate step calms it.

The pink corner was a flat slab level with the lids, with a hard end 1.5 mm before the eyeball, so it read as a patch that stretched and tore. It now lies on the eyeball, fades into that eye's own white and darkens into the lids. In a blink it used to be dragged along and roll over, which showed as dark specks. Now only the quarter nearest the corner moves with the lids.

One measuring fault sat under all of this. The check that reads the rim against the eyeball took the eyeball's radius from a file written before the head was scaled: 14.37 mm instead of 16.11, with the centre 2.6 mm too deep. Every earlier reading of the rim was off by that much. I fixed the check before trusting any measurement.

I now try each build step on the builder's own saved inputs, which takes seconds where a full build takes 7 minutes. A quick copy of the mesh had hidden a flap on the right eye, because the builder checks folds on quads and the copy did not.

I checked both eyes from the front and at 40 degrees, half shut, shut and smiling, under flash and soft light, and saw no flap, gap or speck. The likeness against the flash photograph went from 17 to 19 of 28 rows. One step helped one number and cost another: under-eye lightness moved from −7.2 to −8.3 (photograph −10.4), while its blue-yellow value moved from −3.0 to −2.3 (photograph −5.4).

## Why a shut lid stretched its texture

A colour map is attached to a mesh by UV coordinates: each vertex stores a position on the texture, and the renderer interpolates it across each triangle. If the mesh deforms after the UVs are set, the texture travels with the vertices. Where two neighbouring vertices move apart, the texels between them are spread over a longer surface and the painted detail grows with them.

The upper lid has a dark band along the lash roots, the shade of the skin where the lashes grow. On my colour map that band is about 1.4 mm high. The base mesh shut the eye by stretching the first few millimetres of skin beside the lashes two to three times over, while the skin above stayed still. In the middle of the lid the band grew to as much as 8.8 mm. The paint was correct. The surface under it had been pulled out. A squint did the same, less.

A blend shape stores for each vertex an offset from the neutral pose, and in between it moves each vertex on the straight line from its open to its shut position. That is cheap, and it is what the engine runs. The lid's edge rests on the eyeball, so its true path is an arc along the sphere (the left of the diagram), and the straight line passes inside the sphere. Here, though, the end pose was the problem: the shut lid had the wrong distribution of stretch. I checked half blinks by eye, from the front and at 40 degrees, and did not measure the edge's path against an arc.

## A lid that slides down whole

A real lid is a stiff plate at its edge. It slides down as one piece, and the extra skin comes from above the crease. The new blink step gives my lid that behaviour.

![Where the skin's length goes when the lid shuts, before and after](/images/2026-12-15-eyelids-that-hold-together/stretch.svg "A schematic of the skin counted up from the lid edge. Before, the first four millimetres stretch and the skin above stays. After, the plate keeps its length and the stretch lies higher, over the crease.")

The step treats the lid as a grid of columns, each running up from the edge. In every column the points are laid along the shut surface so that the first 2.4 to 3.6 mm keep nearly their own length (the plate may stretch by 8 %). The remaining stretch is spread over the 13 mm above the edge and fades to nothing at the top, where the blink is as it was. The change is then smoothed across neighbouring columns, so no point jumps from its neighbours, and fades in toward the two corners so the edge still meets the lower lid. The shut lid's surface and edge stay where they were, so the lids still meet and the lashes lie where they did. Only the skin between them is redistributed.

Two details came from measurement. The lid is read from 35 degrees below, because from the front the ledge under the lashes was missed and a dark peak stayed in the middle of the lid. And only skin near the front surface slides: the layer behind fades out, so the lining does not drag along.

## Results

With the eye shut, the dark band is now 1.1 to 2.6 mm high in every column but the outermost, where the crease is as dark as the band and the two cannot be told apart. It was up to 8.8 mm. Open eyes are unchanged.

Moving skin can make a mesh cross itself, so I counted folds. None were added in a blink or a squint. Crossings with the eye fully shut went from 113 to 115 on the left and from 105 to 106 on the right, and they lie where the lids press together. I measured no timing, since the change is shape only.

Limits remain:

- The under-eye is still lighter than the flash photograph, and cheek redness is 2.5 a* short under flash.
- In a half blink seen from the nose side, a sliver under the lid can still show.
- From the side, a few outer lashes of her left eye stand off the lid when it shuts, as they did before. The [next post](/posts/2026-12-15-brows-and-lashes-hair-by-hair/) covers the brows and lashes.
