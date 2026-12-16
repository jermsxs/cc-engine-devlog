---
title: Teeth that follow the jaw, built from published measurements
date: 2026-12-14
order: 4
summary: Mara's open mouth showed teeth through the cheek and no upper teeth. I made the lower arch follow the jaw, rebuilt the teeth from published dental measures, and shaded enamel in layers.
tags: assets, animation, materials
cover: /images/2026-12-14-teeth-and-the-open-mouth/jaw-offsets.svg
---

Mara, the character I build with my [character tool](/posts/2026-12-02-character-tool/), had a mouth that worked only when it was closed. Her jaw opens through an expression morph, and the teeth, gums and a mouth cavity were meant to follow it. In an earlier pass I had checked a morph fix with the jaw open and found three faults at once. At a jaw opening of 0.5 a flap of lower gum and back teeth came out through the cheek beside each mouth corner. No upper teeth showed at all. The enamel was yellow-green and the lower incisors were uneven.

This post follows the next day of work in the order I did it: the jaw first, then the teeth rebuilt from published dental measurements, their shading, and the inside of the mouth. All of it is on the branch `characters/measured-human`, which was merged to master on 2026-12-16 and is not pushed.

## How a jaw opening moves the teeth

A character's expressions are morph targets: stored offsets from the neutral mesh, added to the base positions with a weight. I covered the basics in the [first character post](/posts/2026-12-02-character-tool/). The face skin has a `jawOpen` target that comes with the MakeHuman base mesh. At weight 1 it drops the chin and lower lip and pulls the cheeks.

The teeth are separate meshes. The lower teeth and gum must move with the jaw, and the upper ones must not move at all, because the skull does not move. The simplest approach is to give the lower arch the average offset of the jaw's vertices as one rigid shift and leave the upper arch in place. That works only while the skin moves rigidly with the jaw. It does not.

> **Background: the cheek is not part of the jaw.** In a real mouth the cheeks hang from the cheekbone and the jaw bone moves inside them. When the mouth opens, the lips and muscles pull the soft tissue at the corners back and down. A sculpted morph target imitates this by moving those vertices more than the jaw moves. A rigid arch cannot know about it, so at full opening the cheek wall and the arch end up in different places.

The numbers for Mara's `jawOpen` at weight 1 show it. The jaw's mean offset is 0 mm inward, 15.9 mm back and 19.2 mm down. The wall of the cheek beside the mouth corners moves 3.3 mm inward, 21.5 mm back and 21.9 mm down.

![The jaw's offset against the cheek wall's offset at full jaw opening](/images/2026-12-14-teeth-and-the-open-mouth/jaw-offsets.svg "Offsets at jawOpen 1 in millimetres. The cheek wall beside the mouth corners moves further than the jaw, so a rigidly moved lower arch ends up in front of it.")

The lowest edge of the lower gum has a second problem. It sits just behind the lining of the lower lip, which drops 25 mm and pulls back 26 mm, against the jaw's 19 and 17. Both effects put geometry outside the skin.

My builder's keep-inside clamp could not fix this. It only shrinks a vertex's offset toward its rest position, and once the skin has moved away the rest position is itself exposed.

### What I changed

I replaced the rigid shift with two smooth fields, both in `parts/teeth/jaw_follow.py`:

- **`lower_arch_morphs`.** Past the incisors, where the arch is between 16 and 26 mm to either side of the midline, the arch's sides come in by up to 8 mm at full jaw drop, and they move back 1.3 times as far as the jaw does. A smoothstep blends this in with the distance from the midline, so the front teeth stay with the jaw and the back teeth follow the cheek. The inward shift is scaled by how far the expression drops the jaw, so an expression that does not open the mouth leaves the arch alone.
- **`gum_follows_skin`.** Gum points within 2.5 to 4.5 mm of the skin, and within the lowest 5 to 7 mm of the gum, take the offsets of the nearest skin point. Anatomically that edge is attached to the inside of the lip, so it should move with the lip. The gum line at the teeth stays with the teeth.

Scaling the sides by a guessed factor pushed the gum out under the jaw, and a per-point "follow the nearest skin" step tore the teeth at full opening, so I dropped both. The two fields I kept are smooth, which is why they cannot tear.

### Measuring the result

I did not judge this by eye. The check takes every point of the teeth and the mouth, shoots three rays outward from each, and counts the points that are outside the head at several jaw openings. The counts at jawOpen 0, 0.25, 0.5 and 1 were 0, 4, 26 and 69 before, and 0, 0, 0 and 0 after. The worst crossing of the jaw expression fell from 3.4 mm to 0. The rebuild changed only the teeth and the mouth. The head, body, eyes, hair and every painted map except the teeth's came out byte-identical.

### The slit in the cheek, and the cap on the cavity

Two smaller faults followed from the same cause. Past a jaw opening of 0.9, a small dark slit opened in the cheek beside each mouth corner. In an albedo view it had the mouth lining's colour, so it was the skin's own corner pocket coming through the cheek. The pocket's vertices face the middle of the mouth. MakeHuman drops them 23.7 mm at full opening, against 19.1 mm for the skin around them. They end up under the outer cheek.

The fold exists only on the finished head, after the sculpt and the head scale, so a fix placed in an earlier stage found nothing. The step that worked, `pocket_follows_cheek`, selects skin points that face the middle of the mouth, from 3 to 17.5 mm past the corner, and gives them the jaw offsets of the outer skin within 8 mm, weighted by a Gaussian of 3 mm. It changes 79 points, and only in `jawOpen`.

The last fault was that, with the mouth open, the two central lower incisors looked shorter than their neighbours, with ragged tops. They were level to within 0.7 mm. In a clay view a dark shape crossed them, and with the cavity mesh hidden all six were whole. The shape was the cavity's front cap, a fan of triangles that closed the loft so its volume could be measured, stretched across the teeth by the jaw opening. The cavity also began just behind the upper incisors, so its front ring crossed the lower ones, which sit an overjet further back. I removed the cap once the volume is measured (`cavity.open_front`) and started the cavity behind both rows. Palate size and capacity stayed the same, and the tongue's share of the mouth rose from 78 percent, a fail, to 80.

## Building the teeth from published measures

With the teeth following the jaw, I turned to the teeth themselves. The old ones were rounded blocks. Every incisor had the same outline and flat sides, with no gap between the edges. Nothing was tipped or inclined, and the gum had a symmetric scallop that left black triangles between the lower incisors. I wanted measured teeth, so I spent a session on research before I wrote any geometry.

I collected the sources in one research note, with every number tagged by where it came from and my own design values kept apart from published ones. I ship only the numbers and the geometry my generator makes. No scan data and no third-party character assets are used.

> **Background: what defines a tooth in a mouth.** A tooth's crown is described by a few numbers: its width across the mouth (mesiodistal), its depth front to back, and its height from the gum margin to the edge. Neighbouring crowns touch at small contact areas, and above the contact there is a gap called an embrasure that widens toward the edge. The embrasures are why a row of incisors reads as separate teeth, not as a strip. The row sits on an arch. Each tooth is tilted along the arch (tip) and leans in or out (torque). Andrews' tables give the average of these angles for each tooth. The upper front teeth overlap the lower ones by a small amount: the overjet is the horizontal distance between the edges, and the overbite is the vertical overlap.

The sources gave me crown width and depth for every tooth of adult women with standard deviations (a study of 257 women), neck-to-crown ratios with the length and position of each contact, Andrews' tip and torque tables, an upper intercanine width of about 33 mm, an overjet of 2.0 mm and an overbite of 2.3 mm, the papilla height (about 4 mm) with a sulcus depth of 0.69 mm, and enamel's colour, translucency and a reflectance at normal incidence (F0) of about 0.056. Heights are textbook values plus the six front teeth as measured.

### The crowns

`parts/teeth/crown.py` builds each tooth from its own numbers: a neck ratio, contact positions, and incisal embrasures that widen from the midline to the canine, with rounded corners, a real edge thickness, labial lobes and a hollow lingual fossa between two marginal ridges. The canine gets a ridge and a pointed cusp. Back teeth get an occlusal table with cusps by tooth type, an oblique ridge on the upper molar, a central groove and marginal ridges.

`arch.py` tips and inclines each crown from Andrews' table and gives it a level on the occlusal curve: the upper lateral 0.6 mm above the central, the canine level with it. The lower levels are derived so that the back cusps meet, with an overlap of 0.1 to 1.1 mm and no open bite.

`gum.py` gives each tooth its own margin from the necks on that side, a margin that covers the neck by the sulcus depth, and papillae that fill up to the contacts on both arches.

### A scale error and a bite solved from the edges

The builder had been making the teeth at the character's body scale and then scaling the head, so they came out 12 percent too big in the finished head. They are now built at `teeth.scale / body.headScale`, so each measures its real size in the finished head. The overjet and overbite are solved from the labial faces of the incisal edges, after the head is assembled.

The anatomy report measures each tooth along its own axes. These are the finished head's numbers against the published ones:

| | Built | Research |
|---|---|---|
| Upper central width / height | 8.63 / 10.5 mm | 8.63 (SD 0.53) / 10.5 |
| Upper lateral width / height | 6.76 / 9.0 mm | 6.76 / 9.0 |
| Upper canine width / height | 7.68 / 10.48 mm | 7.68 / 10.2 to 10.5 |
| Lateral step above the central | 0.57 mm | 0.5 to 1.5 |
| Upper intercanine | 31.7 mm | 33.3 (SD 2.7) |
| Overjet / overbite | 2.0 / 2.3 mm | 2.0 (SD 0.5) / 2.3 (SD 0.9) |

The widths match because the crowns are built from them. The values I did not set directly, the lateral step, the intercanine width, the overjet and the overbite, land inside the published ranges. The lower intercanine is 27.4 mm against 25 (SD 1.6): I kept it wider so that the molars line up.

### No upper teeth, and faults that came from the build

The missing upper teeth had a simple cause. The upper incisors' edge sat exactly at the lower edge of the upper lip, an exposure of -0.1 mm against 1.5 to 3 mm in real faces, and the jaw opening does not move the upper arch. I set `teeth.shift` so the edge sits about 1.4 mm below the lip. That is the 1.4 mm in the diagram below.

![Front teeth in section with the lip, overjet and overbite](/images/2026-12-14-teeth-and-the-open-mouth/incisor-section.svg "The upper edge sits 1.4 mm below the lip's lower edge. The lower incisor is 2.0 mm behind the upper one and 2.3 mm higher at its edge.")

The same build exposed more faults:

- **Black slots between the lower incisors.** Half of the central incisors' 4.5 mm contact hung past the crown's edge, so the crowns touched over only 3.9 mm. The contact is now kept wholly on the crown. The gum margin also sat inside the neck, so the papillae lay up to 1 mm behind the faces of the crowns. The margin now sits on the neck, and the lower papillae are capped at 6.3 mm, the reach to the lower contacts.
- **Gum through the lower lip.** Moving the whole gum outward pushed its lower rings through the lip's lining, with a worst poke of 0.64 mm. Only the margin ring moves now, and the worst poke is 0.15 mm, against 3.28 mm in the previous commit.

A review of the work found 16 issues, 14 confirmed and 2 plausible, and I fixed all of them. They included a reversed sign on the lingual side, a fold at the canine's cusp, an overjet measured on the wrong points and a posterior open bite.

## Enamel and dentine

A crown is a core of dentine, yellower and more opaque, under a shell of translucent, nearly colourless enamel. Enamel is thick at the edge and thin at the neck, so near the neck the yellow dentine shows through. At the very edge of an incisor nothing lies behind the enamel, so it shows the dark mouth through it as a faint bluish-grey rim.

I model this in the tooth texture atlas, now 2048 by 2048 pixels, as a grade by thirds along the tooth, with a bluish incisal rim and the fine ridges of the enamel's surface (perikymata). Lateral incisors are a little darker and back teeth warmer. The depth of the mouth darkens everything, and the albedo is set below the lit lightness so that it does not read bright once lit.

The study values for teeth, plus a yellowing of the neck and sides that I had added, put the enamel at a b* of 17 to 28 with a green cast. (In CIELAB, L* is lightness, a* runs from green to red and b* from blue to yellow.) I replaced them with a* 0, b* 12 and a canine b* of 17, and hold the back teeth's measured yellow at two thirds, because in game they read greener than a lit photograph of the same teeth.

Two properties are missing because the renderer lacks them. Enamel has an F0 of about 0.056, and my materials have no per-material F0, so enamel uses the default. Translucency comes from a ramp where a thickness map would be better. I recorded both as follow-ups.

## The inside of the mouth

Opening the jaw wider showed what was behind the teeth. At full opening there were black voids beside a tall slab of tongue, with flat pink strips at its sides, and the character was 17k triangles over its budget.

The tongue weighted its jaw-open motion by height, like the cavity. Its top stayed pressed under the palate while its underside dropped, so it stretched into a tall slab, and its stretched rims were the pink strips. It now drops whole with the jaw: all of the jaw's offset at the tip and 0.8 of it at the root. The floor of the cavity drops with the jaw and the palate stays.

The voids were geometry. The cavity was one narrow loft, 8 mm half-wide behind the incisors. With the jaw open, a ray through a mouth corner passed beside the teeth and met the loft from outside. Painting the cavity green showed that the voids were the cavity, and they stayed black under a flash at the camera, so colour and baked occlusion were not the cause. In a real mouth that ray meets the inner wall of the cheek.

`cavity.reach_cheeks` carries the sides of each ring out to the cheeks at bite level: the widest tooth at that station plus 2.5 mm of vestibule, fading out behind the last molar. The top of the palate, the middle of the floor and the throat stay in place, and the ring has 24 points instead of 16 so that the bulge is round.

This change caused a regression that I fixed on the way. The widening made black slits open on the cheeks again, because the corner step took the mouth's half-width from the cavity's widest point, which had grown from 22.5 to 34 mm. The build now passes the cavity's own half-width to that step, and the skin's jaw-open shape matches the committed build to within 0.09 mm.

For the budget I reduced the crowns' grids: the front teeth from 13 by 28 rings and points to 11 by 24, the back teeth from 8 by 20 to 6 by 16. The new crowns stray 0.01 and 0.035 mm from the old surface beyond the sampling's own 0.15 mm floor. A grid of 10 by 22 strayed 0.39 mm at the canine's cusp, so I rejected it. Each arch went from 8,544 to 6,016 triangles, and the character from 167,028 to 161,972.

## Results and open items

After the changes:

- No tooth or cavity point is outside the head at jawOpen 0, 0.5, 0.75 or 1, and no tooth pokes through the skin in any expression. The lower gum's worst poke is 0.14 mm.
- The Python suite passes with new tests for the cavity, the papillae and the back teeth's meeting, and so do the C++ character, asset-validation and importer tests. I checked the result in game at jaw openings of 0.6 and 1.0 from the front, from below and from 28 degrees.

Still open:

- The character is 12k triangles over its 150k budget. The largest parts are the hair cards (35.6k), the head (32.5k) and the body (29.9k). Getting under means choosing what to thin, or raising the budget, and that is a decision I have not made.
- Thin dark lines show between the upper and lower back teeth at the corners. They are the cheek's inner wall in deep shade, as in a real mouth, but I have not decided whether they read well.
- Enamel's F0, translucency from a thickness map, and an arch fitted per side. The mouth's interior lighting is the next thing I look at.

The teeth are a small part of the face. The next post describes how I stopped judging the eyes by eye: [a likeness report and the shape of the eye opening](/posts/2026-12-14-a-likeness-report-and-the-eye-shape/).
