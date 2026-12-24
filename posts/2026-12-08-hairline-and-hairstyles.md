---
title: Hair tone under the reference light, a hairline, three styles
date: 2026-12-08
order: 4
summary: A hair tone fitted under the reference photographs' flash light, a hairline of fine hairs in place of painted skin, and a ponytail, braid and bangs.
topics: hair
cover: /images/2026-12-08-hairline-and-hairstyles/flash-portrait.jpg
---

Mara's hair now hung under its own weight, as described in [the post on the settle solver](/posts/2026-12-08-hair-that-falls/), and drew its strands as curves lit through their own depth ([the hair engine post](/posts/2026-12-07-hair-engine/)). Looking at the renders, I disliked three things. The hair was an ash brown that was too light. A black line ran along the forehead where no hair grows. And hair hung as one smooth sheet with no volume. I also wanted to see how the engine copes with other hairstyles.

> **In short**
>
> - **Goal:** hair whose tone matches the reference photographs, with a believable hairline and more than one style.
> - **Approach:** compare tone under the photographs' own light, replace painted skin shading with fine hairs, and express styles as steps on the hair's locks.
> - **What worked:** a flash scene and a ratio against the forehead make the tone comparison repeatable, and the fibre colour exponent of 1.0 matches within about a tenth of a stop.
> - **What did not:** the earlier tone, set against a three-light studio render, was wrong by 1.5 to 2 stops.
> - **Result:** a hairline with no dark band, loose waves, and a ponytail, braid and bangs, each with no hair in the body except one braid segment.

![Mara's face and loose hair rendered under the flash light](/images/2026-12-08-hairline-and-hairstyles/flash-portrait.jpg "The flash portrait: one small light beside the camera, the same lighting as the reference photographs.")

## Setting the tone under the same light

Earlier I had set the hair's brightness by comparing patches of a studio render with patches of the reference photographs. The result was an exponent of 0.88 applied to the fibre colour, and it made the hair an ash brown: where the key light met the long lengths, the hair was 1.5 to 2 stops lighter than the same hair in the photograph.

The comparison was invalid. The photographs are lit by a flash at the camera, and my studio render uses three lights.

> **Background: why a tone comparison needs the same light.** A surface point's brightness is the incoming light multiplied by the surface response. Hair is strongly directional: its fibres reflect a highlight at an angle set by the light and the view, and the rest of the strand is lit mostly by light that scattered through other fibres. Move the light and the highlights move to other strands and other parts of each strand. A match of average brightness between two lightings says little about fibre colour. The comparison means something only when light direction, exposure and reference surface are the same in both images.

I made it repeatable in three ways. A flash scene keeps the studio room but turns off its three lights and adds one small light beside the portrait camera. The tone tool reports each hair patch as a share of the forehead's middle tone, which no exposure change can alter because both come from the same image. In the photograph, dark-brown hair's middle tone is about 2 percent of the forehead's, and its brightest tenth is 8 to 16 percent. And the fibre exponent became 1.0, so the fibre colour is the groom's colour.

| Fibre colour exponent, under the flash | Middle tones against the photograph (top, beside the face, left lengths, right lengths) |
|---|---|
| 0.88 (before) | hair 6 to 9 percent of the forehead, photograph 2 to 4 percent |
| 1.5 | -3.7, -0.3, -2.1, -2.9 stops |
| 1.0 (now) | -1.1, +1.6, +0.5, -0.3 stops |

Over the four patches the median is +0.1 stops in the middle tones and 0.0 in the bright tenths. The remaining differences between patches come from shape, not tone.

The flash portrait also showed pale stripes in dark hair, from two shading choices. A strand's highlight tilt had one value along its whole length, so some strands were lit from root to tip; most of the scatter now runs along the strand, as the slight waviness of a real hair does. And strand-to-strand colour variety had made some locks 2.4 times lighter than their neighbours; it is now about a third of that.

## Loose waves

Under a light beside the camera, ruler-straight hair meets the light at the same angle along its whole length, so the highlight is one long band. A wave turns different parts of a strand towards the light and breaks the band up. The wave is a setting of the groom (amplitude, length and start), applied after the locks have fallen so that it waves the solver's result. Each lock swings to both sides and lifts off the body a little at every second crest, never toward it, so a wave cannot push hair into the skin. Neighbouring locks wave together, with the wave length varying by a fifth over the head. For Mara the amplitude is 9 mm, one wave every 15 cm, starting 30 percent down the lock. The [post on tresses and curls](/posts/2026-12-08-waves-curls-and-the-body-field/) extends this.

## A hairline made of hair

The black line on the forehead was paint. The scalp's dark shade came from a vertex group and from wherever a hair card lay within 2 to 4 cm, so it ran up to a centimetre past the last roots and darkened skin from which nothing grew.

> **Background: why a hairline is a soft band.** A real hairline is not an edge. Along the border, hair density falls from the full 35 roots per square centimetre of the scalp to nothing over a few millimetres. The first hairs are fine, short and lie close to the skin, and the width of the transition wanders along the border. A renderer that stops full-width strands at a line produces an edge that reads as a wig. A renderer that darkens the skin to hide the gap produces a black band.

I replaced the paint and added the fine hairs.

- **The shade follows the roots.** The tool counts strand roots around every texel of the skin and shades only where hair is rooted as densely as on the rest of the head: none on the edge itself, 40 percent just inside it, the full shade about a centimetre in. Fine short hairs count for less than a strand.
- **A hairline of fine hairs.** Just outside the last roots, fine short hairs grow all round the hair, on the forehead, the temples, in front of the ears and at the nape. They are fewer and shorter further out, the band's width wanders along the edge, and each hair grows out of the skin and then turns into the direction of the hair beside it. Mara has about 3,800, in a band 6 mm wide by default.
- **Cover counts long hair only.** Short fine hairs no longer count as cover for hair-bearing skin, otherwise the hairline would hide gaps in the real hair.

Measured, the hair-bearing skin is 621.5 cm² with 35.8 roots per cm², and the nearest root is 0.68 mm away at the median. From above, 4.26 percent of it shows between ribbons (limit 5.5 percent), and the largest patch is 218 mm² at the part (limit 300).

![A close-up of the hairline and the part](/images/2026-12-08-hairline-and-hairstyles/hairline.jpg "The hairline and part close up. Fine hairs grow just outside the last roots and no dark band lies on the forehead.")

## Three hairstyles

A style is a list of steps applied to the locks before they fall:

| Step | What it does |
|---|---|
| Bangs | The hairline's front locks are combed forward and down over the forehead and cut |
| Tie | Locks are drawn over the head to one point and held there; past it they hang as one bundle |
| Braid | The bundle past a tie is plaited from three strands |

Three rules keep styles consistent with the rest of the engine. The settle holds styled locks where the style put them and lets them go 2 cm past the tie or the cut. Strands are drawn only between locks of the same bundle, never between two strands of a plait or between a fringe and the hair behind it. And the hair stays within its triangle budget whatever the style, dropping the points where a strand turns least first.

I tried each style on a scratch copy of Mara's spec and rendered it from six sides. Her own spec is unchanged and she wears her hair loose.

| Style | Strands drawn | Triangles | Segments in the body |
|---|---|---|---|
| Ponytail | 32,528 | 985,452 | 0 |
| Braid | 19,508 | 993,992 | 1 |
| Bangs | 34,027 | 902,618 | 0 |
| Strong waves (2 cm every 9 cm) | 19,415 | 995,250 | 0 |

![Strong waves, a braid, a ponytail and bangs from different sides](/images/2026-12-08-hairline-and-hairstyles/styles.jpg "Top row: strong waves from the front, three-quarter and back, and the braid from behind. Bottom row: the ponytail from behind and the side, the underside of the ends, and the bangs.")

Strong waves and the plait need about 1.7 million triangles at full strand count. The budget keeps 43 percent of the strands and draws the rest about twice as wide, 0.68 mm.

## Results and limits

The tone now matches the photographs under their own light, the dark band is gone, and three styles run through the same builder and checks. Character cost is 2.44 ms close up, 0.60 ms at 3 m and 0.48 ms at 6 m, against budgets of 2.5 and 0.6 ms.

Compared with the reference photographs, these faults still give the hair away. Strands over the shoulders show straight segments, and some stand off the shoulder in hoops. Short hairs at the front of the part lie in many directions and catch a white highlight. The highlights are grey-white streaks where the photograph has one soft warm band. The ends are thin, pale and separate rather than gathered. Of the styles, strong waves read best, while the braid is a thin rope from the side and the bangs are a blunt, hard-edged fringe. The checks' limits were set for loose straight hair, so tied styles read past them. I have not yet looked at head turns or wind in pictures.
