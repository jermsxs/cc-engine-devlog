---
title: A hairline of real hair, tresses and waves, and three hairstyles
date: 2026-12-08
order: 4
summary: I set Mara's hair tone under a flash instead of a studio light, replaced a painted hairline with fine hairs, added waves and tresses, and built bangs, a ponytail and a braid.
tags: assets, animation, materials
cover: /images/2026-12-08-hairline-and-hairstyles/flash-portrait.jpg
---

By the afternoon of 8 December, Mara's hair hung under its own weight, as described in the [post on the settle solver](/posts/2026-12-08-hair-that-falls/), and its strands were drawn as curves lit through their own depth (see the [hair engine post](/posts/2026-12-07-hair-engine/)). The goal for the rest of the day was hair that matches the reference photographs from every side, with nothing of it inside the body and no bare or painted patch anywhere on the head. Looking at the renders, I found three things I did not like. The hair was an ash brown that was too light. There was a black line along the forehead where no hair grows. And the hair hung as one smooth sheet with no volume or definition. I also wanted to see how the hair engine copes with other hairstyles: a ponytail, a braid and bangs.

The character itself, its builder and its shading are described in the [character tool post](/posts/2026-12-02-character-tool/). The work is on the branch `characters/photoreal`, which is not merged and not pushed.

![Mara's face and loose hair rendered under the flash light](/images/2026-12-08-hairline-and-hairstyles/flash-portrait.jpg "The flash portrait: one small light beside the camera, the same lighting as the reference photographs.")

## Setting the hair's tone against the right light

### The problem

Earlier that day I had set the hair's brightness by comparing patches of a studio render, which uses three lights, with patches of the reference photographs. The number that came out was an exponent of 0.88 applied to the fibre colour. It made the hair an ash brown. Where the key light met the long lengths, the hair was 1.5 to 2 stops lighter than the same hair in the photograph.

The comparison was invalid. The photographs are lit by a flash at the camera, and a patch of hair lit from three directions cannot be compared with a patch lit from one.

> **Background: why a tone comparison needs the same light.** The brightness of a surface point is the incoming light multiplied by the surface response. Hair is a strongly directional surface: its fibres reflect a highlight at an angle set by the light and the view, and the rest of the strand is lit mostly by light that scattered through other fibres. Change the light's position and the highlights move to other strands and other parts of each strand. A match of average brightness between two lightings says little about the fibre colour. The comparison is only meaningful when the light direction, the exposure and the reference surface are the same in both images.

### What I changed

I made three changes so that the comparison could be repeated.

- **A flash scene.** `Demo/Lookdev/lookdev_flash` is my studio scene with its three lights off and one small light beside the portrait camera.
- **A measure no exposure changes.** `hair_tone.py` can now give each hair patch as a share of the forehead's middle tone, with `--skin` or with `--flash`, which uses fixed patches of the flash portrait. A ratio against skin in the same image does not depend on the exposure. In the photograph, dark-brown hair's middle tone is about 2 percent of the forehead's, and its brightest tenth is 8 to 16 percent.
- **The fibre colour as given.** The exponent is now 1.0, so the fibre's colour is the groom's colour. Under the flash, the four hair patches (the top of the head, beside the face, the lengths on the left and on the right) are a median of +0.1 stops from the photograph in the middle tones and 0.0 stops in the bright tenths.

| Fibre colour exponent, under the flash | Middle tones against the photograph (top, beside the face, lengths left, lengths right) |
|---|---|
| 0.88 (before) | hair 6 to 9 percent of the forehead, photograph 2 to 4 percent |
| 1.5 | -3.7, -0.3, -2.1, -2.9 stops |
| 1.0 (now) | -1.1, +1.6, +0.5, -0.3 stops |

The differences between patches that remain come from shape and not from tone, which the next sections address.

Two smaller changes to the strand shading came from the same flash portrait, where dark hair showed pale stripes:

- A strand's highlight tilt had been one value along the whole strand, so some strands were lit from root to tip. Most of the scatter is now along the strand, which is how a real hair's slight waviness behaves.
- Strand-to-strand colour variety had made some locks 2.4 times lighter than their neighbours. It is now about a third of that.

## Loose waves

With the tone right, the remaining difference was plain in a side-by-side of the flash renders. My hair hung ruler-straight. A light beside the camera met the whole length of every strand at the same angle, so the highlight ran as one long band. Real hair waves, and a wave turns different parts of the strand towards the light, which breaks the highlight into bands.

### How I implemented it

`hair.wave` is a setting of the groom, `{amplitude, length, start}`, and not a copy of the photograph. It is applied after the locks are let fall, so the settle solver's result is what gets waved.

- Each lock swings to both sides, across itself and along the surface it lies on, and lifts off the body a little at every second crest. It never moves toward the body, so a wave cannot push hair into the skin.
- Neighbouring locks wave together. A lock's phase comes from where it is rooted, and varies smoothly over the scalp. The wave length varies by a fifth over the head, so the pattern does not repeat at a fixed pitch.
- Strands lie between their locks, so they wave with them. Nothing else in the generator changed.
- Short hair stays straight, because the wave starts a given share of the way down the lock.

For Mara the amplitude is 9 mm, with one wave every 15 cm, starting 30 percent down the lock. The other hair values are unchanged.

## A hairline made of hair

### The problem

I noticed a black line along the forehead where there was no hair. It was paint. The scalp's dark shade came from a vertex group and from wherever a hair card lay within 2 to 4 cm. It ran up to a centimetre beyond the last roots, so the skin was shaded dark where nothing grew from it.

### How I changed it

> **Background: why a hairline is a soft band.** A real hairline is not an edge. Along the border, hair density falls from the full 35 roots per square centimetre of the scalp to nothing over a few millimetres. The first hairs are fine, short and lie close to the skin, and the width of the transition wanders along the border. A renderer that stops full-width strands at a line produces an edge a viewer reads as a wig. A renderer that darkens the skin to hide the gap produces a black band.

I replaced the paint and added the fine hairs.

- **The shade follows the roots.** `hair_cover.root_density` counts the strands' roots around every texel of the skin. `paint_cover` shades only where hair is rooted as densely as on the rest of the head: none on the edge itself, 40 percent just inside it, and the whole shade about a centimetre in. Fine short hairs count for less than a strand.
- **A hairline of fine hairs (`hair.edge`, 6 mm by default).** Just outside the last roots, fine short hairs grow all round the hair: on the forehead, the temples, in front of the ears and at the nape. They are fewer and shorter the further out, and the width of the band wanders along the edge. Each grows out of the skin and then turns into the direction of the hair beside it. Mara has about 3,800.
- **Bare skin is counted by long hair only.** `hair_cover` no longer counts a short fine hair as cover for hair-bearing skin. Otherwise the hairline would hide gaps in the real hair.

Measured with `hair_cover.py`: the hair-bearing skin is 621.5 cm², with 35.8 roots per cm², and the nearest root is 0.68 mm away at the median. From above, 4.26 percent of it shows between ribbons (limit 5.5 percent), and the largest patch is 218 mm² at the part (limit 300).

![A close-up of the hairline and the part](/images/2026-12-08-hairline-and-hairstyles/hairline.jpg "The hairline and part close up. Fine hairs grow just outside the last roots, and no dark band lies on the forehead.")

## Tresses: definition in fallen hair

`hair.clumping` did nothing once the hair was let fall. In the settle solver every strand lay evenly between its locks, so the hair hung as one smooth sheet. Clumping is the tendency of hairs to gather into wisps because of their shared oils and their contact with each other. It gives hair its definition, with dark gaps between wisps.

Now a strand closes on its nearest lock past the scalp, and each lock's strands go into three thinner tresses a little apart. Mara's clumping value is 0.45 and did not change. It now shows.

| Loose hair, final build | Before tresses | With tresses |
|---|---|---|
| Agreement of strands with their neighbours (flow, minimum 0.984) | 0.9865 | 0.986 |
| Strand points with no other strand in their cell (maximum 0.08) | 0.077 | 0.087 |
| Character cost close / at 3 m / at 6 m (budgets 2.5 and 0.6 ms) | | 2.44 / 0.60 / 0.48 ms |

Tresses leave gaps that a sheet does not, so the lone-point measure goes past its limit. The limit was set for a sheet and I left it unchanged. Both frame-cost budgets are met with nothing to spare.

![Mara's loose hair from six views, front, side, back and close-ups](/images/2026-12-08-hairline-and-hairstyles/loose-all-round.jpg "Loose hair with waves and tresses: the front, three-quarter and back views, the part, and two close-ups.")

## Three hairstyles

A hairstyle in my engine is a list of steps on the hair's locks before they are let fall. I added three steps in `hair.style`:

| Step | What it does | Settings |
|---|---|---|
| `bangs` | The hairline's front locks are combed forward and down over the forehead and cut | depth, width, length, lift, sweep |
| `tie` | Locks are drawn over the head to one point and held there. Past it they hang as one bundle | up, turn, radius, above |
| `braid` | The bundle past a tie is plaited from three strands | pitch, width, loose |

Three rules keep the styles consistent with the rest of the engine:

- The settle holds styled locks where the style put them and lets them go 2 cm past the tie or the cut.
- Strands are drawn only between locks of the same bundle, never between two strands of a plait or between a fringe and the hair behind it.
- The hair is kept to its triangle budget whatever the style. Hair drawn over the head to a tie is longer than the same hair worn loose, and the points where a strand turns least are dropped first.

I tried each style on a scratch copy of Mara's spec and rendered it from six sides. Her own spec is unchanged, and she wears her hair loose.

| Style | Strands drawn | Triangles | Segments in the body | What the pictures show |
|---|---|---|---|---|
| Ponytail (`tie`, up 15 degrees) | 32,528 | 985,452 | 0 | Hair lies back over the head and one bundle hangs behind the neck |
| Braid (`tie` and `braid`) | 19,508 | 993,992 | 1 | A three-strand plait down the back |
| Bangs | 34,027 | 902,618 | 0 | A short fringe over the forehead, the rest loose |
| Strong waves (`hair.wave`, 2 cm every 9 cm) | 19,415 | 995,250 | 0 | Wavy hair all round, with single hairs visible close up |

![The strong waves, a braid, a ponytail and bangs from different sides](/images/2026-12-08-hairline-and-hairstyles/styles.jpg "Top row: strong waves from the front, the three-quarter and the back, and the braid from behind. Bottom row: the ponytail from behind and the side, the underside of the ends, and the bangs.")

![A close-up of the strongly waved hair](/images/2026-12-08-hairline-and-hairstyles/wavy-close.jpg "Strong waves close up: single strands follow the wave and separate at the ends.")

Strong waves and the plait need about 1.7 million triangles at full strand count. The budget takes 43 percent of the strands and draws the rest about twice as wide (0.68 mm). Placing a strand's points by its curvature would keep more strands, and I have not done it yet.

## Where strands still crossed the body

After the keep-out I built the night before, 202 to 439 of 411,996 strand segments were still inside the body in the idle poses. `CountHairCrossings` can now list them. An ear's rim and a strap's edge are thinner than the body field's 1 cm cells, so the field did not see them. I lowered the field between its cells wherever a finer measure says the surface is nearer, and the segments through the head's skin in the tilted idle pose went from 166 to 107. Most of the rest are a strand's long last segments over the dress's top edge: both ends are clear of the cloth and the straight line between them is not. A minimum stand-off removed only a fifth of them and moved hair in the pose the groom was made in, so I dropped it.

## Corners in posed, waved hair

With the waves in, posed strands had corners of up to 63 degrees over the shoulders, and the engine test's limit is 52. The corners came from how a strand is held to the body, not from the hair's own physics. A strand follows the body by a weight on each point that says how much of the body's joint movement it takes. That weight was spread over two rows of points each way. A strand's straight runs have few rows, so the spread was long in some places and a few millimetres in others. Four in five corners over 45 degrees sat where the body's share changed by more than a fifth from one row to the next.

Now the hold is spread by distance, 2.5 cm each way. Its change along the strand is bounded, so it goes from all to none over 12.5 cm at the fastest. A row with no place of its own on the body takes its neighbour's. The body's joints and the hair's own guide points each keep their share when the four largest weights are picked. I tried lowering shares to bound the change, and it put 4,000 to 13,000 segments into the body, so shares are only ever raised.

| Sharpest corners in the idle clips (99th percentile, degrees) | Idle | IdleGuarded | IdleShift | IdleTilt |
|---|---|---|---|---|
| Waved hair, hold spread by rows | 44.7 to 63.3 across the clips | | | |
| Hold spread by distance, slope bounded (final build) | 43.0 | 50.1 | 45.8 | 47.4 |

The hair as built has corners of 18.5 degrees at most. A pose still adds corners. Removing those needs the strands themselves solved against the body, and weights cannot do it.

## Verification

- **Engine tests:** 131 of 132 pass in the parallel run (`ctest -j 6`, Release). The one that failed, `EnemyTests`, passes on its own and through `ctest` alone. It is timing-sensitive under load.
- **Tool tests:** 468 Python tests pass. The new ones cover the shade from roots, the styles, the hold given as shares, the waves and the spec's checks.
- **Mara's full build:** 340 s, 34,023 strands, 968,156 triangles (budget 1,000,000), no strand segment through the body's triangles, and corners at a strand's points of 18.5 degrees at most (limit 20). After the style trials I regrew her strands from her own spec, and they are byte-identical to the full build's.
- **One bind-pose segment.** The engine's count, which reads the body's distance fields, finds one segment of 484,072 in the left shoulder where the builder's exact triangle check finds none. The test now allows one in a hundred thousand and prints where it is.
- **Cost** (`Measure-CharacterCost.ps1`, 1440p): 2.44 ms close, 0.60 ms at 3 m and 0.48 ms at 6 m.
- **A review of the new code** found no crash or wrong index. I fixed its smaller findings.
- **The hallway's light bake** was redone because her mesh changed. The measured light change is 0 percent.

## Open issues

A review of the final pictures against the reference photographs listed what still gives the hair away. I kept its list, most important first:

- Strands over the shoulders show their straight segments, and some stand off the shoulder in hoops.
- Short hairs at the front of the part lie in many directions and catch a white highlight, so they read grey against the dark hair.
- The loose strands across the forehead look stuck on, and the hairline beside them still reads as a firm curve from close up.
- The highlights are grey-white streaks where the photograph has one soft warm band. The loose hair is thinner and more sheet-like than the photograph's, with little lift at the crown, and its waves repeat too evenly in the back view.
- The ends are thin, pale and separate, not gathered.
- Of the styles, the strong waves read best. The braid is a thin rope from the side, and the bangs are a blunt, hard-edged fringe.

Other open points: styles are a first version, with no band at the tie and far cards that do not follow a style. The flow and crossing limits of `hair_check.py` are set for loose hair, so a tied style reads past them. With the hair tied back, the hairline's outline still shows from above as a scalloped edge, softer than before. The highlights are greyer than the photograph's warm brown bands, and the top of the head is a stop darker under the flash. A small bundle of strands from the front of the part still crosses the forehead. A pose still puts corners of up to 50 degrees into strands over the shoulders.

I checked hair in motion with the tests and one in-game capture. After four seconds of the idle clip the simulated hair hangs in its tresses and nothing fans out. I have not looked at head turns and wind in pictures. The next post, on [strands that follow the shoulders](/posts/2026-12-08-strands-follow-the-shoulders/), covers the shoulder strands and the part.
