---
title: A cloth test bench, separate clothes and four knitted fabrics
date: 2026-12-21
order: 3
summary: Before any cloth moved I built a test bench, made clothes assets of their own, and drew four knits stitch by stitch so each looks like its fabric.
topics: body, materials
cover: /images/2026-12-21-fabrics-and-a-cloth-test-bench/fabric-swatches.jpg
---

My character Mara wore a tank top, jeans and boots that were cut out of her body mesh and exported in the same file. That is fine for a still figure. It is a dead end for clothes that move. She could not change clothes without rebuilding her body, a lifted hem would show an unfinished surface underneath, and there was no way to judge a simulated garment, because nothing measured what "correct" cloth does.

Before writing any cloth physics I therefore built three things: a test bench that judges cloth, a structure that makes clothes separate assets, and a generator that draws knitted fabrics. This post covers those three. The solver that uses them is in the [next post](/posts/2026-12-21-an-exact-cloth-solver/).

> **In short**
>
> - **Goal:** make everything that cloth simulation needs, before any cloth is simulated: a way to judge it, clothes as separate assets, and fabrics that read as real.
> - **Approach:** a bench with fixed scenes and an exact count of surfaces passing through each other; outfits as lists of garments over one whole body; a stitch generator that draws each knit at true size.
> - **What worked:** a body that is always whole with garments on top of it, and fabrics built from stitch charts rather than from photographs.
> - **What did not:** the first separate-body attempt showed unpainted skin where clothes had always hidden it, and a full rebuild of the body would have moved her fitted joints.
> - **Result:** an outfit is now a name that can be changed from the editor, a script or an automation tool. The fibre layer costs 0.004 ms a frame.

![Four knitted fabrics at 30 cm, 1 m and 3 m, flat and over a ball, in studio light and by flashlight](/images/2026-12-21-fabrics-and-a-cloth-test-bench/fabric-swatches.jpg "Heather jersey, charcoal rib, nylon double knit and dress jersey at 30 cm, 1 m and 3 m, in studio light and under the flashlight.")

## A bench that judges cloth

A cloth solver can look plausible and still be wrong, so I wanted measurements first. The bench contains:

- the stretch, weight and bending stiffness of each fabric, taken from published measurements of real knits;
- a sheet hanging from two points and a sheet dropped on a ball, which are the two classic ways to compare cloth;
- six body motions that are hard on clothes: a sudden stop, a sharp turn, arms overhead, a crouch, a hop and landing, and a teleport;
- an exact count of places where cloth passes through cloth, or through the body.

The last item matters most. A person can look at a picture and decide that a fold is believable, but a crossed triangle is a fact. A garment is judged over a whole movement clip, and the number of crossed triangles is summed over every frame. Zero is the aim.

## Clothes as assets of their own

The structure is simple to state. The body is one asset and is always whole: all of her skin, finished everywhere, with a plain fitted base layer that is worn whenever an outfit does not cover it. A garment is its own asset. It holds a mesh, a fabric, a fit, and a list of the skin it covers. An outfit is a list of garments.

![Garments feed an outfit; the body stays whole; the drawing skips only covered skin](/images/2026-12-21-fabrics-and-a-cloth-test-bench/outfit-assembly.svg "Garments are listed in an outfit. The body is never cut. Only skin well inside a garment is skipped when drawing.")

Two rules govern it.

- **Skin is hidden per outfit, never deleted.** Skin that lies well inside a garment is skipped when drawing. That saves work and stops skin poking through the cloth. Near necklines, cuffs and hems the skin stays drawn, with a margin as wide as the hem was seen to lift in the motion tests. A cropped top just hides less.
- **Changing clothes is changing a name.** An entity's mesh is set to another outfit. That can be done in the editor, through the automation interface, or from a C# script.

The old tank, jeans and boots became the first three garments and had to look exactly the same as before. I checked that: between the old build and the new one, no pixel of the everyday outfit differs by more than 1 level out of 255.

![The everyday outfit, now three garments over the whole body](/images/2026-12-21-fabrics-and-a-cloth-test-bench/everyday-outfit.jpg "The tank, jeans and boots are separate garments now, and the picture is the same as before.")

### What went wrong on the way

The first try showed patches of unpainted skin on areas that clothes had always covered. Her skin texture had no room for skin that was never visible, so it had never been finished. Those areas now have a texture map of their own.

I also did not rebuild the whole body to fix this. A full rebuild moved her fitted joints slightly, and her body had been accepted as it was. Only the new maps for the covered skin went into the accepted body.

A dressed character may now have 180,000 triangles, 30,000 more than before. That extra budget is for garments.

## What makes a fabric look like itself

Cloth that moves correctly still looks wrong if the surface is a flat colour. I built a generator that draws a knit from a small stitch chart at true size and produces a height map, a normal map, groove shading and a colour for the fibres. Four fabrics came out of it, each for a different reason.

| Fabric | Thickness | What a viewer reads |
|---|---|---|
| Heather jersey | about 0.75 mm | Columns of V-shaped stitches about 0.45 mm wide, with short soft flecks. Dyed and undyed fibres are mixed before spinning, so the colour varies along each yarn. At 1 to 3 m it reads as an uneven grey, never one flat tone. |
| Charcoal rib | about 1.3 mm | Raised columns with dark grooves between. At a distance the vertical lines spread over curved parts and close where the cloth is pulled in. |
| Nylon double knit | 0.3 to 0.6 mm | Very smooth, tiny even stitches and almost no relief. Clean, even colour and crisp seams. |
| Dress jersey | about 0.5 mm (an estimate) | Smooth and fine. The colour is even, so the folds carry the look. |

The thicknesses and weights come from published measurements of similar fabrics. The rib's column width was measured from reference photographs, and I never used a photograph as a texture. Every texture is made by the generator.

### Colour as well as bumps

My existing fine-detail layer could only bend the light, through normals. A heather fleck is a difference in colour, and a rib groove is darker as well as lower. I added a fibre map that gives the yarns their own tone, such as the grey flecks in heather, and the shade between yarns.

Its cost is 0.004 ms with cloth covering most of a 1440p view.

### Stitches smaller than a pixel

At 1440p one pixel covers about 0.8 mm at a distance of 1 m. A stitch is smaller than that, so drawing each stitch would produce shimmer as the camera moves, because the pixel catches a different part of the pattern each frame. The stitches therefore fade into roughness and sheen with distance. Two measurements checked it. Standing still at 3 m, the swatches change no more than the wall next to them, which is film grain. Walking, the fibre map adds at most 1 level out of 255.

Edges and seams matter more than the weave at normal distance, so the generator also draws folded hems with visible thickness and double stitching. The swatch board shows the hem along the bottom of each sample.

All four fabrics are matte. Real nylon and polyester jersey can be a little shiny, but gloss on clothes is easy to overdo, so any gloss is a decision to make separately.

## Results

- **The bench exists** and gives a number, crossed triangles over a clip, for every later change.
- **Outfits are data.** A new outfit needs a list, not a rebuild, and the body is complete under every outfit.
- **Four fabrics** read as themselves at 30 cm, 1 m and 3 m, in studio light and by flashlight.
- **Cost is flat.** Mara's GPU time close up, at 3 m and at 6 m is 1.70, 0.52 and 0.35 ms, against 1.71, 0.52 and 0.35 ms before.

Some limits remain. The "stretched" swatch only spaces its stitches wider, because real stretch needs the solver. The plain base layer used for testing has a jagged waistband seam at the back. The Model Viewer, the tool that inspects a single asset, does not draw the fibre map yet, while the editor viewport and the game do.
