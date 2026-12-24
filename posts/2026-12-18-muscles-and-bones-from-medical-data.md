---
title: Bones and muscles from medical data, sized to real women
date: 2026-12-18
order: 3
summary: Fitting a character's skeleton and muscles from an anatomical dataset, sizing them to published CT and MRI data, then evening the skin's polygons.
topics: body
cover: /images/2026-12-18-muscles-and-bones-from-medical-data/ecorche-before-after.jpg
---

A character's surface is only as believable as what lies under it. My character's legs had been built from anatomical data and fitted models, and they held up. The trunk, the shoulders and the arms had not: their muscles were sized by eye, and the surface above them was inconsistent from one region to the next. Eye-sized muscles also cannot be checked, because there is nothing to check them against.

This post covers how I rebuilt those regions the way the legs were built, with real shapes, published sizes and a measurement for each result.

> **In short**
>
> - **Goal:** build the trunk, shoulders and arms from data, so that every bone and muscle has a source and a size that can be checked.
> - **Approach:** carry bone and muscle shapes from an open anatomical dataset onto my figure, then scale each muscle level by level to published CT and MRI measurements of women.
> - **What worked:** a measurement report for each region before any change, one fitting tool for every region, and a hand pose built on a separate bending axis per finger joint.
> - **What did not:** muscles sized to MRI volumes made the upper arm bulge in motion, and the first arm and hand fixes each broke something else.
> - **Result:** every trunk muscle sits inside its published range at the levels where a source exists, the arm measurements fall within about one standard deviation of survey means, and the fingers lie together.

![Before and after: bones and muscles of the character, seen from five angles](/images/2026-12-18-muscles-and-bones-from-medical-data/ecorche-before-after.jpg "An écorché (the body with the skin removed). Top: trunk muscles set by eye, 5 of 24 in their measured range. Bottom: bones and muscles from the dataset, sized to women.")

## What lies under the skin

The skin surface is computed rather than modelled directly. The solver lays it over a set of solids: bones, muscles and pads of fat. Where a muscle is too big the skin bulges, and where a bone is missing the skin sinks into a pit. The skin can therefore be no better than its solids, and fixing a bump on the surface means finding which solid caused it.

This also suggests the order of work. I first needed a way to say what was wrong, then better solids, and only then to look at the surface again.

## Measuring before changing anything

I wrote two checks that report on each region of the trunk and limbs.

- **A numeric audit.** It measures the shape of the triangles (a sliver is a long, thin triangle that shades and deforms badly), how widely the edge lengths vary, how much fat lies over the anatomy, fine bumps, and left-right symmetry. It also compares the fat thickness at eight sites with ultrasound measurements of lean young women.
- **A picture sheet.** It draws the same quantities as heat maps on the dressed figure, with an extra row for anything that moved since the last build.

The first run showed the actual faults. There were slivers in several regions, the forearm carried twice the fat that lean women carry, and every trunk muscle was off its published size: 5 of 24 were in range.

## One fitter for every region

The legs had been fitted with a tool that adjusts a muscle mesh until it fills its place between bone and skin. I generalised that tool so that it works on any region. Fitting the legs again through the general version produced files identical to the earlier ones, which showed that the generalisation had not changed what it did.

## Bones from a real body scan

BodyParts3D is an open anatomical dataset from a Japanese research centre, released under a CC BY 4.0 licence. It holds 1,258 separate parts, taken from one real body scan. I carried its rib cage, shoulder blade, the spine of the blade and the collar bone onto my reference figure by matching joints.

There was a risk that the dataset's coordinate frame would need guessing. It did not: the frame turned out to be the builder's own axes in millimetres, so the transfer needed no calibration.

The dataset describes one body, so the shapes needed sizing. I scaled the rib cage to a lean woman's: 258 mm wide, 169 mm deep and 345 mm tall, against means of 275, 178 and 334 mm for 494 women, with the lower ribs narrowed as a woman's are.

## Muscles sized level by level

The muscles of the trunk come from the same body: the pectoralis in three heads, the serratus anterior, the external oblique, the rhomboids and several smaller ones. A few stay as simple modelled shapes, but each is sized.

> **Background: why cross-sections.** A medical CT scan slices the body at a chosen level, for example at a given vertebra, and each muscle's area in the slice can be measured. Published studies list those areas for groups of people. If my muscle's area at that level matches the published area, the muscle has the right bulk there, and the surface above it has the right size. MRI studies give whole-muscle volumes in the same way.

Each muscle follows one of two sources: CT cross-sections from a large study of women aged 40 to 49, carried to a height of 1.75 m, or MRI volumes from a shoulder study. A small table tool judges every muscle against its source and reports in or out of range.

![Pipeline from the dataset to a checked muscle](/images/2026-12-18-muscles-and-bones-from-medical-data/pipeline.svg "The dataset supplies each shape. Published measurements supply each size.")

## Arms and hands

The arm and hand were measured against ANSUR, a survey of body measurements, using women of the same stature.

> **Background: z-score.** A z-score says how far a value lies from the survey mean, in standard deviations. A value near zero is typical, and one beyond two is unusual.

The upper arm was a plain tube. It had no brachialis, the muscle that lies under the biceps, and the forearm was widest at the elbow instead of a little below it. I added the brachialis in two heads and reshaped the forearm muscles so that they are fuller a fifth to two fifths of the way down and slimmer toward the wrist.

| Girth | Before (mm) | After (mm) | z-score now |
|---|---|---|---|
| Upper arm at the armpit | 250 | 253.5 | -1.5 |
| Biceps | not measured | 256.0 | -0.8 |
| Elbow | not measured | 246.6 | +1.0 |
| Forearm | not measured | 246.6 | -0.4 |
| Wrist | 137 | 151.6 | -0.5 |

A first attempt used more muscle and more fat (settings of 0.95 and 0.6 instead of 0.85 and 0.5). It looked bulky, and in the walk the arm pressed into the side of the chest. I went back to the smaller values.

The relaxed hand looked like a claw. In the measurement the fingers fanned 18, 13 and 11 degrees apart as they curled, and the thumb lay 37 mm from the index finger. The cause was that every finger bent about one shared axis. Fingers that fan out at rest then swing farther apart as they curl.

Each joint now bends about its own axis, square to its finger and to the palm. The base joints turn the fingers toward the middle, and the thumb comes in beside the index. In the idle pose the finger spread is 2.6, 1.8 and 2.9 degrees, and the thumb is 12.5 mm from the index.

This fix exposed a second fault. In a leaning idle pose a curled fingertip went 4.7 mm into the thigh. The step that keeps limbs clear of the body had followed only the points near the body, on the idea that turning an arm outward can only take it away. That is false when the hips lean outward, so the clearance is now measured again after every turn. In that pose it took 6.75 degrees, and then 0.81 degrees more.

## What failed in motion

The first full build failed the motion test. In the walk, the arm's underside went 9.5 mm into the side of the chest, where 8 mm is allowed, and the upper arm's skin bulged 4.5 mm, where 3.5 mm is allowed. I found the causes one at a time over eight builds.

- Arm muscles sized up to the MRI volumes made the upper arm bulge in motion. I kept the smaller arm muscles. They sit 20 to 30 percent under the MRI figures, which come from older women. How far those figures carry to young women is uncertain, so I did not trust the larger size.
- The dataset's serratus was one flat oval that leaned outward and stood off the ribs into the hanging arm. It is now two sheets along the side wall of the rib cage, still at the CT area.
- The pectoral heads, teres major, subscapularis and infraspinatus ran right up to the arm bone. They now end where their tendons begin, as they do in a body.

## Evening the polygons

Laying skin over anatomy spoils some triangles. I added a step that mends them: each point slides along the skin toward where its neighbours held it in the original mesh. It works only on the trunk, only where triangle quality fell, and it is mirrored exactly so that left and right stay equal. It is also kept off skin that the arm or collar bone moves, because a point that slides there carries its weights into the armpit's fold.

The upper back went from 0.6 percent slivers to none, and the worst trunk region fell from 6.3 to 3.4 percent, below the 4.4 percent of the original mesh. Bumps stay under 0.5 mm everywhere. The step does not touch the legs, which is why the shins still show slivers in the map below.

![Triangle quality and change since the previous build on the lower legs](/images/2026-12-18-muscles-and-bones-from-medical-data/legs-polygons.jpg "Lower legs. Top: triangle quality, red marks slivers. Bottom: change since the previous build, green means almost none; the legs were left as they were.")

## Results

- **Sizes.** Every CT level is in range for the pectoral, latissimus, trapezius, erectors, rectus, oblique and serratus. The latissimus is 3.5 percent under its MRI volume with both CT levels near the top of their range.
- **Fat.** 7 of 8 ultrasound sites are in range, and the forearm's fat fell from 5.3 to 3.6 mm.
- **Motion.** The armpit in the walk is 7.7 and 7.9 mm against 8 allowed, and no limb skin stretches. Points that pass through the skin in extreme poses roughly halved: standing from 135 to 76, arms forward from 10 to 2, palms in from 26 to 4.
- **Cost.** At 3 m the character costs 0.51 ms of GPU time, and 1.69 ms close up.

![The clothed character from eight angles](/images/2026-12-18-muscles-and-bones-from-medical-data/clothed-turntable.jpg "The clothed character in the engine's photo studio, from eight angles.")

Some limits remain. The arm muscles' volume against the MRI source is still uncertain, because no study of young women's arm volumes was found. The outer thigh carries 5.8 mm of fat against 17 to 45 mm in lean women, left as it was when the legs were accepted. The deltoid, biceps, triceps, latissimus, trapezius and erector muscles are still table rows sized to data rather than shapes from the dataset, because I had taken only the smaller part of the dataset so far.
