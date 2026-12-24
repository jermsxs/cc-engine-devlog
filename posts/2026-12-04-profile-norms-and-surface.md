---
title: Checking a face's profile against published norms
date: 2026-12-04
order: 2
summary: Getting depth from anatomical norms when no profile photograph exists, and fixing the lips, lid fold and nose tip each by its own measurement.
topics: faces
cover: /images/2026-12-04-profile-norms-and-surface/late-face-before-after.jpg
---

A front photograph fixes width and height well and says nothing about depth. It cannot tell me whether the lower lip stands forward or the chin is set back, and that is exactly what a viewer reads first when a character turns her head. After the front outlines of Mara's face matched the reference to about a millimetre (see [the previous post on contours and head pose](/posts/2026-12-04-face-structure-tools/)), depth was the least measured part of her face, and I had no profile photograph.

I used another source of information: published measurements of the adult face in profile. This post covers that check, what it found, and three surface fixes from the same work, in each of which a feature was changed only after the reference and my render had been measured the same way. The reference photographs stay outside the repository and this post; every picture is my render.

> **In short**
>
> - **Goal:** check the depth of Mara's profile without a profile photograph, and correct the surface features that read wrong.
> - **Approach:** cut the head by its midline plane, measure the profile against published soft-tissue norms, and change one feature at a time against its own measure.
> - **What worked:** the norm check found one real fault, a lower lip 2.6 standard deviations behind its norm, and a grab on the sculpt layer corrected it. An occlusion term fixed a lid fold that a normal map could not.
> - **What did not:** a first lower-lip grab that moved the lip's landmark and paint, and a wider groove for the lid fold, which made it fainter.
> - **Result:** every profile measure is within two standard deviations, the lower lip moved forward 2.18 mm, and the lid crease dips 18 and 20 percent against about 22 in the reference.

![The face before (left) and after (right) the surface work](/images/2026-12-04-profile-norms-and-surface/late-face-before-after.jpg "Before (left) and after (right): soft brown brows, a flatter lash line, a little shade under the eyes and lip paint that follows the lower lip's border.")

## Depth from norms

> **Background: anthropometric norms.** Orthodontists and plastic surgeons describe the profile with a few landmarks on the midline and the angles and distances between them, and they publish the mean and standard deviation of each for adult populations. Legan and Burstone's soft-tissue analysis is the standard one. It defines, for example, the facial convexity, the angle at the subnasale between the lines to the glabella and to the chin's most forward point, and the position of each lip relative to the line from the subnasale to that chin point. A measurement is judged by its distance from the mean in standard deviations. Beyond two the value is unusual, though a face can still be correct, because the norms describe a population and not one person.

A norm is a warning and not a target. It tells me when a sculpt produces a profile that is anatomically odd, in the direction a front view cannot show.

### Cutting the head by a plane

The tool computes the profile as the exact intersection of the head's triangles with the midline plane. My first version sampled thin bands at fixed heights and took the front-most point in each. It missed the steep bridge of the nose and the lips, because on a steep surface a thin height band contains a long run of points, and it put some landmarks at the back of the head. The version I kept cuts each triangle against the plane to produce a line segment, then intersects those segments with each height. The result is a continuous polyline of the real surface. The landmarks are its extremes: nose tip, subnasale, lips, chin. The face stage prints each norm with its distance from the mean.

### The landmark has to mean what the norm means

A norm is only as good as the landmark definition under it. The subnasale is where the columella, the strip of tissue between the nostrils, meets the upper lip. From the front the nose appears to end at its visible lower edge, which lies in front of and above the subnasale. On Mara the two differ by about 6 mm.

![A stylised midline profile of a nose with two marked points, the visible lower edge and the subnasale](/images/2026-12-04-profile-norms-and-surface/nose-base.svg "Two different landmarks on a stylised midline profile. The visible lower edge is what a front view shows; the subnasale lies behind and under it.")

An earlier fit had put the subnasale where the photograph showed the nose ending. That shortened the nose and made every measure anchored on the subnasale meaningless. I now keep two landmarks and measure the visible edge on its own.

The same care applied to the chin's lowest point. It had been taken from the front profile per height, which below the chin is the neck, and it sat 57 mm behind the chin. It is now the lowest point of the section under the chin.

### What it found

For Mara the check flagged one thing. Her lower lip lay 0.6 mm behind the line from the subnasale to the chin, where the norm is 2 mm in front with a standard deviation of 1 mm. That is 2.6 standard deviations. Her upper lip overhung the lower by 2.6 mm at the seam, which reads in profile as a pout.

I brought the lower lip forward with one grab on the sculpt layer. My first attempt, centred on the lip, made the lip lean forward up to the seam. That moved the builder's lower-lip landmark 3 mm up, and the painted height of the lip with it, from 9.45 to 6.29 mm, so I reverted it. A grab centred lower, at 2.0 mm, rounded the crest of the lip instead. The lower lip moved forward 2.18 mm and the fold under it deepened from 2.2 to 3.5 mm. Every profile measure came within two standard deviations, and the landmarks, the paint and the front contours did not change.

![Mara's mouth in profile clay before and after the lower lip came forward](/images/2026-12-04-profile-norms-and-surface/profile-lower-lip-before-after.jpg "Profile clay before (left) and after (right). The lower lip comes forward to just behind the upper, and a fold appears under it.")

A width check followed. Against contours of the cheeks and jaw outline, Mara and the reference agreed within about 3 mm per height, with a mean of 1 mm. The fuller lower face I had sensed was not a difference of width.

## The lid fold: a shading problem, not a shape problem

In the reference the upper lid has a visible crease and Mara's did not. I measured brightness down a column above each pupil. The reference's crease is about 22 percent darker than the lid beside it over about a millimetre, and sits 4.8 to 5.6 mm above the lid's edge, where the builder already placed it. Mara's profile did not dip at all.

Widening the groove in the normal map made it worse. A wider groove has a gentler slope and darkens less: a width of 1.5 gave a 5 percent dip. The reason is physical. A real fold shades its own line because light cannot reach the bottom of a crease, and a normal map only changes the angle used for shading. It cannot hide the bottom of the groove from the light. So I added an occlusion factor that darkens the crease's centre directly, by about 45 percent in linear colour. With a narrower groove the crease now dips 18 and 20 percent. A geometric fold is not possible on the sculpt layer, because the edges around the eye average 1.8 mm.

![The upper lids before (top) and with the lid fold (bottom)](/images/2026-12-04-profile-norms-and-surface/lid-fold-before-after.jpg "The upper lid before (top) and with the occlusion-shaded fold (bottom).")

## Lips: paint that follows the border, gloss that breaks up

A map of lip colour, red minus green, showed two wings of lip colour about 5 mm below the lower lip's border at the corners, which made the lower lip a flat-bottomed trapezoid. The fitted outline was correct. The paint for the inside of the mouth was not. Below the outer third of the lower lip, the chin's skin lies more than 5 mm behind the front of the lips, but the coarse lip weights still reached it, so it counted as inside the mouth. That paint now stops at the lower lip's border. The upper lip had measured lighter and greyer than the reference, (201, 137, 123) against (183, 107, 96). After I corrected how much of the colour it receives, it reads (189, 104, 95).

> **Background: why a smooth lip mirrors the light.** A glossy surface with very small roughness reflects a light source as a sharp image of it. In my lookdev scene the key light is a soft box, so a smooth lip shows a hard-edged rectangle. A real lip has fine vertical furrows, about 0.1 mm deep and 1 to 2 mm apart, that break the reflection into streaks. At portrait distance they are smaller than a pixel and vanish in the lower mip levels of a texture, so a normal map alone does not bring them back.

I baked a field of vertical grooves about 2 mm apart, with 0.25 mm of relief and a roughness variation of plus or minus 0.12, and raised the base roughness from 0.16 to 0.28. At the real 0.1 mm depth the change was barely visible, which is why the baked depth is larger. The reflection now breaks into vertical glints.

![Mara's mouth before and after: the paint follows the lower lip's border and the gloss breaks into streaks](/images/2026-12-04-profile-norms-and-surface/late-lips-before-after.jpg "Before (left) and after (right). The lower lip's paint follows its border, the upper lip carries the colour, and the gloss breaks into streaks.")

## The nose tip

The reference's nose tip is a ball about 60 percent as wide as the nose's wings. Mara's was a narrow V. Three strokes on the sculpt layer inflated the two domes of the tip by 1.5 mm, filled the dip between them by 0.6 mm and smoothed the result. The nose-base contour error went from 0.005 to 0.002 pupil spacings, and the profile norms stayed within two standard deviations.

![Mara's nose before and after: a rounder, wider tip](/images/2026-12-04-profile-norms-and-surface/late-nose-before-after.jpg "Before (left) and after (right). The tip is rounder and wider.")

## Other surface fixes in the same pass

Each of these followed the same rule of a number from both pictures. The lashes came forward and rose less, because the reference's lash line reads as one dark band about 2.5 mm tall where Mara's rose in a lighter fringe up to 4.5 mm. The brows got their own colour, because the brow colour setting had no effect when lighter than the hair, and the mean brightness of the brow band went from 123 and 119 to 146 and 141, against 132 and 141 in the reference. A shade under the eyes and cooler lid tints followed. The shade is only partly closed: 8 to 12 mm below the pupil the brightness went from about 182 to 172, against 149 in the reference.

## Results and limits

The profile of Mara's face now sits within two standard deviations of the published norms on every measure, with the lower lip moved forward by 2.18 mm and the contours of the front view unchanged. The lid crease, the lips and the nose tip each reached their measured targets, though the lit lid still reads redder than its texture, and I do not yet know whether scatter or the lid's transmission adds the red. The jaw is the largest open difference. The reference's line under the jaw is 6 to 9 mm wide, and mine is 20 to 27 mm, partly because the base mesh has facets of about 3 mm there.
