---
title: Profile norms, and measuring each surface feature of the face
date: 2026-12-04
order: 2
summary: A profile check against published soft-tissue norms, and how the lashes, lips, brows, lids and nose tip were each measured against the reference instead of judged by eye.
tags: tools, materials, assets
cover: /images/2026-12-04-profile-norms-and-surface/late-face-before-after.jpg
---

After the structure tools described in the [previous post](/posts/2026-12-04-face-structure-tools/), the front outlines of Mara's face matched the reference photograph to about a millimetre. She still did not read as the same person. What remained fell into two groups. One was depth: how far the lips and chin stand forward, which a front photograph cannot show. The other was surface: lashes, lip paint, brows, the shade round the eyes, the tip of the nose. This post covers one tool for each group, and then the way I worked through the surface features.

The rule for all of it was the same. A feature was changed only after it had been measured in the reference and in my render by the same method, and the change was kept or reverted by the number. The work is on `characters/photoreal`, which is not merged and not pushed. The reference photographs are kept out of the repository and out of this post; every picture here is my render.

## Depth from norms: the profile check

One front photograph has no depth. Whether the lower lip sits forward or back, or the chin is retruded, cannot be read from it. I had no profile photograph at that point, so I used a different source of information: published measurements of the adult face in profile.

> **Background: anthropometric norms.** Orthodontists and plastic surgeons describe the profile with a few landmarks on the midline and the angles and distances between them, and they publish the mean and standard deviation of each for adult populations. Legan and Burstone (1980) is the standard soft-tissue analysis. It defines, for example, the facial convexity (the angle at the subnasale between the line to the glabella and the line to the soft-tissue pogonion), the nasolabial angle, the position of each lip relative to the line from the subnasale to the pogonion, and the depth of the mentolabial fold. Ricketts' E-line, from the nose tip to the chin, gives a second measure of the lips' position. A measurement is judged by its distance from the mean in standard deviations. Beyond two standard deviations a value is unusual, though a face can still be correct, because the norms describe a population and not one person.

A norm is a check and not a target. A face can sit well outside every mean and still be a real person. What a norm gives me is a warning when a sculpt produces a profile that is anatomically odd, in the direction that a front view cannot show.

### Cutting the head by a plane

`face_profile.py` computes the profile as the exact intersection of the head's triangles with the plane x = 0. My first version sampled thin bands at fixed heights and took the front-most point in each band. It missed the steep bridge of the nose and the lips, because on a steep surface a thin height band contains a long run of points, and it put some landmarks at the back of the head. The version I kept cuts each triangle against the plane to produce a line segment, then intersects those segments with each height. The result is a continuous polyline of the real surface.

Landmarks are the extremes of that section near the builder's own landmarks: the nose tip, the subnasale, the lips, the pogonion. The measures include the Legan and Burstone angles and ratios, the lips relative to the Sn to Pog' line, the mentolabial fold, the vertical thirds, the lip to chin ratio and Ricketts' E-line. The face stage prints each with its distance from the norm, and writes a `"profile"` block into the face JSON.

### Where the landmarks come from matters

The norms are defined at specific landmarks, so the check is only as good as its landmark definitions. A related error had caused the short nose I described in the previous post.

![A stylised midline profile of a nose with two marked points, the visible lower edge and the subnasale](/images/2026-12-04-profile-norms-and-surface/nose-base.svg "Two different landmarks, drawn on a stylised midline profile. The visible lower edge is what a front view shows; the subnasale lies behind and under it.")

The subnasale is where the columella, the strip of tissue between the nostrils, meets the upper lip. From the front, the nose appears to end at its visible lower edge, the rim of the nostrils and tip, which lies in front of and above the subnasale. On Mara the two differ by about 6 mm. An earlier fit had put the subnasale at the place the photograph showed the nose ending, which shortened the nose and also made the profile measures that are anchored on the subnasale meaningless. The fix was to keep two separate landmarks and to measure the visible edge on its own (`noseBottom`).

The same care applied to the menton, the bottom of the chin. In the profile it was first taken from the per-height front profile, which below the chin is the neck. It sat 57 mm behind the chin. It is now the lowest point of the section under the chin. That correction also changed two older measures, which I deal with in the post on fitting by measurement.

### What it found, and the change it drove

For Mara the check flagged one thing. Her lower lip lay 0.6 mm behind the Sn to Pog' line, where the norm is 2 mm in front with a standard deviation of 1 mm. That is 2.6 standard deviations. Her upper lip overhung the lower by 2.6 mm at the seam. In profile this reads as a pout.

I brought the lower lip forward with one grab on the sculpt layer. My first attempt, centred on the lip, made the lip lean forward up to the seam. That moved the builder's lower-lip landmark 3 mm up, and the lip's painted height with it (from 9.45 to 6.29 mm), so I reverted it. A grab centred lower, at 2.0 mm, rounded the crest of the lip instead. The lower lip moved forward by 2.18 mm, the mentolabial fold deepened from 2.2 to 3.5 mm, every profile measure came within two standard deviations, and the landmarks, the paint and the front contours did not change.

![Mara's mouth in profile clay before and after the lower lip came forward](/images/2026-12-04-profile-norms-and-surface/profile-lower-lip-before-after.jpg "Profile clay before (left) and after (right). The lower lip comes forward to just behind the upper, and a fold appears under it.")

The same session tested the width of the face against two new contours of the cheeks and jaw outline. Per height, the reference and Mara agreed within about 3 mm, with a mean of 1 mm. So the fuller lower face I had sensed was not a difference of width.

## The lid fold, measured as a brightness dip

The other gap in that session was at the eye. In the reference the upper lid has a visible crease, and Mara's did not. I measured the brightness down a column above each pupil. The reference's crease is about 22 percent darker than the lid beside it over about a millimetre, and sits 4.8 to 5.6 mm above the lid's edge, where the builder already placed it. Mara's profile did not dip at all.

Widening the groove in the normal map made things worse. A wider groove has a gentler slope, so it darkens less: `lidFold` 1.5 gave a 5 percent dip. The reason is physical. A real fold is skin over skin, and the fold shades its own line because light cannot reach the bottom of the crease. A normal map only changes the shading angle; it does not hide the bottom of the groove from the light. So I added an occlusion factor to `Creases.add`, which darkens the crease's centre directly. The lid fold uses 5.5 (`LID_FOLD_OCCLUSION`), about 45 percent in linear colour at its centre, and with `lidFold` 0.8 the crease now dips 18 and 20 percent. A geometric fold is not possible on the sculpt layer, because its edges around the eye average 1.8 mm.

![The upper lids before (top) and with the lid fold (bottom)](/images/2026-12-04-profile-norms-and-surface/lid-fold-before-after.jpg "The upper lid before (top) and with the occlusion-shaded fold (bottom).")

## Surface features, each against its own measure

The following night I worked down the list of surface differences. In each case the first step was to find a measurement that can be taken the same way in the reference and in my render, and the second was to change the cause, not the symptom.

### Lashes

From the front, the reference's upper lashes read as one dark band about 2.5 mm tall on the lid. Mara's lashes rose steeply and drew a lighter brown fringe up to 4.5 mm above the lid. I changed the curl so that the lashes come forward more and rise less: lift 0.85 to 0.55, forward 0.35 to 0.7, length 8.5 to 7.5 mm. The lid 4 to 5.5 mm above the pupil now reads 139 to 165 in 8-bit values against the reference's 126 to 151. It was 110 to 136, darkened by the fringe.

### The lower lip's paint

A chroma map, red minus green, of the mouth showed two wings of lip colour about 5 mm below the lower lip's border at the corners. It made the lower lip a flat-bottomed trapezoid. The fitted outline was correct. The paint for the inside of the mouth was not: below the outer third of the lower lip, the chin's skin lies more than 5 mm behind the front of the lips, and the lips' coarse weights still reached it, so it counted as inside the mouth. That paint now stops at the lower lip's border, and the colour follows the reference's contour all the way round.

The upper lip's colour measured lighter and greyer than the reference: (201, 137, 123) against (183, 107, 96). A cut-off constant (`UPPER_LIP_CUT`, 0.35 to 0.05) gave it nearly the lower lip's share of the colour, and it now reads (189, 104, 95).

### The lips' gloss

> **Background: why a smooth lip mirrors the light.** A glossy surface with very small roughness reflects a light source as a sharp image of that source. In my lookdev scene the key light is a soft box, so a smooth lip shows a hard-edged rectangle. A real lip has fine vertical furrows, about 0.1 mm deep and 1 to 2 mm apart, that break the reflection into streaks. At portrait distance these furrows are smaller than a pixel and disappear in the texture's lower mip levels, so a normal map alone does not bring them back.

I added a baked field called `furrows`: vertical grooves about 2 mm apart, with about 0.25 mm of relief (`LIP_FURROW_DEPTH`) and a roughness variation of plus or minus 0.12 (`LIP_FURROW_ROUGHNESS`) around `lipRoughness`, which I raised from 0.16 to 0.28. At 0.1 mm of relief the change was barely visible, which is why the depth is larger than the real furrow's. The reflection now breaks into vertical glints.

![Mara's mouth before and after: the paint follows the lower lip's round border and the gloss breaks into streaks](/images/2026-12-04-profile-norms-and-surface/late-lips-before-after.jpg "Before (left) and after (right). The lower lip's paint follows its border, the upper lip carries the colour, and the gloss breaks into streaks.")

### Brows

`browColor` had no effect when lighter than the hair, because the brows used the hair's atlas multiplied by `browColor` divided by the hair colour, capped at 1. Mara's brows therefore stayed as dark as her hair. Brows now have their own atlas painted in `browColor`, with the tips a quarter lighter, and a new `skin.lashColor` keeps the lashes as they were. I measured the band of the brow with statistics over the area between the reference's brow contours. The mean luma on the right and left sides went from 123 and 119 to 146 and 141, with the reference at 132 and 141. The darkest tenth of pixels went from 58 and 37 to 84 and 62, against 73 and 74.

### Under the eyes and the lid colour

The reference is darkest 8 to 12 mm below the pupil, at about 30 percent of the cheek in linear values. Mara's was as bright as the cheek. I moved the centre of the shade from 13 mm to 10 mm under the eye and raised `underEye` from 0.15 to 1.6. At 8 to 12 mm below the pupil the luma went from 180 to 184 down to 170 to 174, against 145 to 153 in the reference, so this was only partly closed.

The lit lid read orange. At 4 mm under the brow, its green over red ratio was 0.68 against the reference's 0.74, while the cheek and forehead matched to 0.01. Three tints took more green than red: the socket's, the makeup's lid shade and the crease shade. I made them neutral or slightly cool. The lid's albedo now measures 0.74, as the reference's lit lid does. The lit lid still measures 0.70, which means lighting adds red there. I do not yet know which term is responsible, scatter or the lid's transmission.

### The nose tip

The reference's tip is a ball about 60 percent as wide as the nose's alae. Mara's was a narrow V. Three strokes on the sculpt layer inflated the domes by 1.5 mm, filled the dip between them by 0.6 mm and smoothed the result. The nose-base contour error went from 0.005 to 0.002 pupil spacings, and the profile norms stayed within two standard deviations.

![The face before and after the surface pass](/images/2026-12-04-profile-norms-and-surface/late-face-before-after.jpg "Before (left) and after (right) the surface pass: soft brown brows, a flatter lash line, a little shade under the eyes, paint that follows the lower lip's border.")

![Mara's nose before and after: a rounder, wider tip](/images/2026-12-04-profile-norms-and-surface/late-nose-before-after.jpg "Before (left) and after (right). The tip is rounder and wider.")

## Measuring the jaw and the strength of the eyes

My review of the renders against the reference was direct: the reference's jawline is defined and mine reads smaller and contracted, and the reference's eyes are a softer shape than mine. I also decided to stop guessing and to measure. I wrote `face_measure.py`, which works entirely in the pupils' frame and prints the reference and the render side by side. It measures:

- the shape of the eye opening: its height, the arch of each lid, the fill (the opening's area over its bounding box, about 0.6 for an almond and 0.75 for a box), the corner angles and the tilt;
- the lash line's contrast, dark-band width and edge softness at five places on each lid;
- the white of the eye against the cheek;
- the visible edge of the face by height, how sharply the side of the face turns into shadow, and the dark line under the jaw.

For the mesh it takes the same measures without lighting, by rays cast from the front.

### Lighting first

The first finding was that the shading was not comparable. In the reference, the nose shades the cheek on one side: the luma ratio right to left beside the nose is 0.76, 0.67 and 0.74 at 20, 30 and 40 mm below the pupils. My key light sat near the camera's axis and gave 0.92, 0.92 and 1.08. Comparing jaw and cheek shading under different light measures the light. I tried four positions and moved the key from (-0.12, 0.93, -1.6) to (0.3, 1.0, -1.5), which gave 0.72, 0.67 and 0.72. The shadow under the jaw on that side appeared, with a depth of 0.66 against 0.42 before and 0.84 in the reference.

### The head's size

Forehead, cheekbone and mid-face widths were already within 2 to 3 mm. The sense of a small, contracted head came from the lower face: the outline of mine kept narrowing below 70 mm under the pupils, where the reference's turns a corner at the jaw's angle, about 45.6 mm from the middle at 75 mm. One stroke on the sculpt layer moved the angle out 2 mm and down 3 mm over an 18 mm reach, then smoothed it. The mesh outline at 72, 75 and 78 mm went from 43.5, 42.5 and 42 mm to 45, 44.5 and 44, unchanged above 70 mm. A first try, 4 mm out at 75 mm, bulged at mouth level and was reverted.

### The eyes' strength

Mara's eyes measured boxy: a fill of 0.736 and 0.713 against 0.657 and 0.585, and corner angles of 64 and 65 degrees against 45 and 39. Raising the eye height target from 0.18 to 0.45 lifted the middle of the lid, and a lid warp from the contour check then closed the corners. A warp on its own shortened the opening from 8.67 to 8.55 mm and was reverted.

The strength came from the painted line. `eyeMakeup` drives the mascara lashes, a darker painted line and a lid shade. Setting it from 0.6 to 0 lowered the upper lash line's contrast from 0.85 and 0.82 to 0.68 and 0.65, against the reference's 0.61 and 0.62. `scleraColor` was raised by 1.2 times, which lifted the white against the cheek from 0.86 to 0.95 on one side. The dark band's width did not change, at 4.7 to 4.8 mm against 1.6 to 2.1 mm, so the curled lash fringe was still too dense to about 3 mm above the lid. That became the next measure, described in the post on fitting by measurement.

![Mara before and after the measured changes: the jaw's angle, softer and more open eyes](/images/2026-12-04-profile-norms-and-surface/measured-face-before-after.jpg "Before (left) and after (right) the measured changes: the angle of the jaw, softer and more open eyes.")

The key light changed between the before and after images of some pairs, so the shading in them differs. The numbers above compare like with like.

## Results

- Python tool tests: four new tests cover the profile section and its landmarks, measures and flags (149 passing at that point). The surface pass left 150 passing, and `face_measure.py` added eight more (158 passing).
- `ctest` passes 130 of 130 after each rebuild, and every rebake reported no light change, apart from the lookdev rebake after the key moved, at plus 1.8 percent bounce with no warning.
- The profile numbers printed by the face stage match those read from the built glTF.

## Open issues

- The jaw's definition. The reference's under-jaw line is 6 to 9 mm wide at a depth of 0.8 to 0.87. Mine is 20 to 27 mm wide at 0.6 to 0.66. The surface turns away from the camera over about 20 mm, and the sculpt base has facets of about 3 mm at the jaw.
- The lash band and the lid crease's own shadow line.
- `character_build` reported success once when the glTF export had failed. The tool should fail when the exporter fails.
- A lit lid that stays redder than its albedo.
