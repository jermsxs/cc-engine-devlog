---
title: Teeth that follow the jaw, built from published measurements
date: 2026-12-14
order: 4
summary: Mara's open mouth showed teeth through the cheek and no upper teeth. The lower arch now follows the jaw and the teeth are built from dental data.
topics: faces, gameplay
cover: /images/2026-12-14-teeth-and-the-open-mouth/jaw-offsets.svg
---

Mara, the character I build with my [character tool](/posts/2026-12-02-character-tool/), had a mouth that worked only when it was closed. Her jaw opens through an expression morph, and the teeth, gums and a mouth cavity were meant to follow it. With the jaw open to 0.5, a flap of lower gum and back teeth came out through the cheek beside each mouth corner. No upper teeth showed at all. The enamel was yellow-green and the lower incisors were uneven.

This post follows the fixes in the order I made them: the lower arch following the jaw, the teeth rebuilt from published dental measurements, their shading, and the inside of the mouth.

> **In short**
>
> - **Goal:** an open mouth with teeth that stay inside the head, visible upper teeth, believable enamel and a cavity that does not show black voids.
> - **Approach:** move the lower arch with smooth fields that follow the cheek, build every crown from published measures, and shade enamel over dentine.
> - **What worked:** counting teeth and mouth points outside the head at four jaw openings, and building the crowns from published widths and angles.
> - **What did not:** scaling the arch's sides by a guessed factor pushed gum out under the jaw, and a per-point "follow the nearest skin" step tore the teeth.
> - **Result:** points outside the head at jaw openings 0.25, 0.5 and 1 went from 4, 26 and 69 to 0, and the dental measures land inside the published ranges.

## How a jaw opening moves the teeth

A character's expressions are morph targets: stored offsets from the neutral mesh, added to the base positions with a weight. The face has a jaw-open target that drops the chin and lower lip and pulls the cheeks. The teeth are separate meshes. The lower teeth and gum must move with the jaw, and the upper ones must not move, because the skull does not. The simplest approach gives the lower arch the average offset of the jaw's vertices as one rigid shift. That works only while the skin moves rigidly with the jaw, and it does not.

> **Background: the cheek is not part of the jaw.** In a real mouth the cheeks hang from the cheekbone and the jaw moves inside them. When the mouth opens, the lips and muscles pull the soft tissue at the corners back and down. A sculpted morph target imitates this by moving those vertices more than the jaw moves. A rigid arch cannot know about it, so at full opening the cheek wall and the arch end up in different places.

At full opening the jaw's mean offset is 0 mm inward, 15.9 mm back and 19.2 mm down. The wall of the cheek beside the mouth corners moves 3.3 mm inward, 21.5 mm back and 21.9 mm down.

![The jaw's offset against the cheek wall's offset at full jaw opening](/images/2026-12-14-teeth-and-the-open-mouth/jaw-offsets.svg "Offsets at full jaw opening in millimetres. The cheek wall beside the mouth corners moves further than the jaw, so a rigidly moved lower arch ends up in front of it.")

The lowest edge of the lower gum has a second problem. It sits just behind the lining of the lower lip, which drops 25 mm and pulls back 26 mm, against the jaw's 19 and 17. Both effects put geometry outside the skin. My builder's keep-inside clamp could not fix this, because it only shrinks a vertex's offset toward its rest position, and once the skin has moved away the rest position is itself exposed.

I replaced the rigid shift with two smooth fields:

- **The lower arch.** Past the incisors, where the arch is between 16 and 26 mm to either side of the midline, its sides come in by up to 8 mm at full opening and move back 1.3 times as far as the jaw. A smoothstep blends this in with distance from the midline, so the front teeth stay with the jaw and the back teeth follow the cheek. The inward shift scales with how far the expression drops the jaw.
- **The gum.** Gum points within 2.5 to 4.5 mm of the skin, in the lowest 5 to 7 mm of the gum, take the offsets of the nearest skin point. That edge is attached to the inside of the lip, so it should move with the lip. The gum line at the teeth stays with the teeth.

I did not judge this by eye. The check shoots three rays outward from every tooth and mouth point and counts the points outside the head. At jaw openings 0, 0.25, 0.5 and 1 the counts were 0, 4, 26 and 69 before and 0, 0, 0 and 0 after. The worst crossing fell from 3.4 mm to 0.

Two smaller faults had the same family of cause: a dark slit in each cheek past an opening of 0.9, from the skin's own corner pocket dropping 23.7 mm against 19.1 mm for the skin around it, and ragged tops on the central lower incisors, from the cavity's front cap stretching across them. Both are fixed.

## Building the teeth from published measures

The old teeth were rounded blocks. Every incisor had the same outline and flat sides, nothing was tipped or inclined, and a symmetric gum scallop left black triangles between the lower incisors. I wanted measured teeth, so I did the research before writing geometry. Every number is tagged by whether it is published or my own design value, and I ship only the numbers and the geometry my generator makes. No scan data or third-party character assets are used.

> **Background: what defines a tooth in a mouth.** A crown is described by its width across the mouth, its depth front to back, and its height from the gum margin to the edge. Neighbouring crowns touch at small contact areas, and above the contact is a gap called an embrasure that widens toward the edge. The embrasures are why a row of incisors reads as separate teeth, not a strip. Each tooth is tilted along the arch (tip) and leans in or out (torque), with average angles for each tooth given in Andrews' tables. The upper front teeth overlap the lower ones: the overjet is the horizontal distance between the edges and the overbite the vertical overlap.

The sources gave crown width and depth for every tooth of adult women with standard deviations (a study of 257 women), neck-to-crown ratios with the length and position of each contact, Andrews' tables, an upper intercanine width of about 33 mm, an overjet of 2.0 mm and an overbite of 2.3 mm, the papilla height of about 4 mm, and enamel's colour and translucency. Heights are textbook values plus the six front teeth as measured.

Each crown is built from its own numbers: a neck ratio, contact positions, incisal embrasures that widen from the midline to the canine, rounded corners, a real edge thickness, labial lobes and a hollow lingual fossa between two marginal ridges. The canine gets a ridge and a pointed cusp, and back teeth an occlusal table with cusps by tooth type. The arch tips and inclines each crown from Andrews' table and levels it on the occlusal curve, with the lower levels derived so that the back cusps meet. Each tooth's gum margin comes from the necks on its side, covers the neck by the sulcus depth, and has papillae up to the contacts.

The builder had made the teeth at the character's body scale and then scaled the head, so they came out 12 percent too big. They are now built at the teeth scale divided by the head scale, and the overjet and overbite are solved from the incisal edges after the head is assembled. The finished head's numbers against the published ones:

| | Built | Research |
|---|---|---|
| Upper central width / height | 8.63 / 10.5 mm | 8.63 (SD 0.53) / 10.5 |
| Upper lateral width / height | 6.76 / 9.0 mm | 6.76 / 9.0 |
| Upper canine width / height | 7.68 / 10.48 mm | 7.68 / 10.2 to 10.5 |
| Lateral step above the central | 0.57 mm | 0.5 to 1.5 |
| Upper intercanine | 31.7 mm | 33.3 (SD 2.7) |
| Overjet / overbite | 2.0 / 2.3 mm | 2.0 (SD 0.5) / 2.3 (SD 0.9) |

The widths match because the crowns are built from them. The values I did not set directly, the lateral step, intercanine width, overjet and overbite, land inside the published ranges.

The missing upper teeth had a simple cause. The upper incisors' edge sat at the lower edge of the upper lip, an exposure of -0.1 mm against 1.5 to 3 mm in real faces, and the jaw opening does not move the upper arch. The edge now sits about 1.4 mm below the lip.

![Front teeth in section with the lip, overjet and overbite](/images/2026-12-14-teeth-and-the-open-mouth/incisor-section.svg "The upper edge sits 1.4 mm below the lip's lower edge. The lower incisor is 2.0 mm behind the upper one and 2.3 mm higher at its edge.")

The same build exposed black slots between the lower incisors, because half of the central incisors' contact hung past the crown's edge, and gum poking through the lower lip by up to 0.64 mm. Keeping the contact on the crown and moving only the gum's margin ring fixed both; the worst poke is now 0.15 mm.

## Enamel over dentine

A crown is a core of dentine, yellower and more opaque, under a shell of translucent, nearly colourless enamel. Enamel is thick at the edge and thin at the neck, so near the neck the dentine shows through. At the very edge of an incisor nothing lies behind the enamel, so it shows the dark mouth as a faint bluish-grey rim.

I model this in a 2048 by 2048 tooth atlas as a grade by thirds along the tooth, with a bluish incisal rim and the fine ridges of the enamel's surface. Lateral incisors are a little darker and back teeth warmer. The study values plus a yellowing I had added put the enamel at a b\* of 17 to 28 with a green cast, so I replaced them with a\* 0, b\* 12 and a canine b\* of 17. Two properties are missing because the renderer lacks them: a per-material reflectance (enamel's is about 0.056) and translucency from a thickness map.

## The inside of the mouth

Opening the jaw wider showed what was behind the teeth: black voids beside a tall slab of tongue, with flat pink strips at its sides.

The tongue weighted its jaw-open motion by height. Its top stayed pressed under the palate while its underside dropped, so it stretched into a slab. It now drops whole with the jaw: all of the offset at the tip and 0.8 of it at the root.

The voids were geometry. The cavity was one narrow loft, 8 mm half-wide behind the incisors. With the jaw open, a ray through a mouth corner passed beside the teeth and met the loft from outside, where in a real mouth it meets the inner wall of the cheek. Painting the cavity green showed the voids were the cavity, and they stayed black under a flash at the camera, so colour and baked occlusion were not the cause. The cavity's sides now reach the cheeks at bite level: the widest tooth at that station plus 2.5 mm of vestibule, fading out behind the last molar. The top of the palate, the middle of the floor and the throat stay in place.

## Results

No tooth or cavity point is outside the head at jaw openings 0, 0.5, 0.75 or 1, and no tooth pokes through the skin in any expression. The lower gum's worst poke is 0.14 mm. I checked the result in the game at openings of 0.6 and 1.0 from the front, from below and from 28 degrees.

Still open: the character is 12k triangles over its 150k budget, with the largest parts the hair cards (35.6k), the head (32.5k) and the body (29.9k). Thin dark lines show between the upper and lower back teeth at the corners, which are the cheek's inner wall in deep shade, as in a real mouth, and I have not decided whether they read well. Enamel's reflectance and a thickness map remain to be added. The next post describes how I stopped judging the eyes by eye: [a likeness report and the shape of the eye opening](/posts/2026-12-14-a-likeness-report-and-the-eye-shape/).
