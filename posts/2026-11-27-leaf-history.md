---
title: "Leaf history: why most foliage flicker is which leaf wins"
date: 2026-11-27
order: 1
summary: Keeping history per leaf steadied small leaves but softened the canopy, and showed that seven eighths of the flicker is which leaf wins a pixel.
topics: outdoors, image
cover: /images/2026-11-27-leaf-history/still-off-first-own-size.jpg
---

[Extra visibility samples](/posts/2026-11-26-visibility-samples/) cut far flicker by 13 to 18% for 1.35 ms by taking more samples per pixel. Another idea on my research list went the opposite way. It adds no samples. It keeps what is known about a leaf from frame to frame, in a place that does not move when the camera does.

I built it, found it steadier but softer, tried to fix the softness, and then ran a trial that explained both results. The explanation is the useful part.

> **In short**
>
> - **Goal:** steady far foliage by remembering each small leaf, not each pixel.
> - **Approach:** a GPU table keyed by leaf holds a running share, colour and position, and the picture is rebuilt from it before the temporal resolve.
> - **What worked:** pixels owned by small leaves flip 44 to 61% less often.
> - **What did not:** far fine detail fell by about 19%, and neither leaf shapes nor a different fill brought it back. The cost was about 2 ms.
> - **Result:** a trial that keeps the frame's own layout showed that about an eighth of the flicker is colour changing and seven eighths is which leaf wins a pixel.

![The far canopy: feature off, first form, leaves at their own size](/images/2026-11-27-leaf-history/still-off-first-own-size.jpg "A still of the far canopy at 3x. Left: feature off. Middle: the first form, every leaf one pixel wide. Right: leaves at their own size.")

## Why history is kept per pixel, and what goes wrong

> **Background: temporal history.** [Temporal anti-aliasing](/posts/2026-11-05-temporal-upscaler/) keeps an image of earlier results, the history, and blends a little of each new frame into it. The history is stored per screen pixel. When the camera moves, each pixel looks up where its surface was in the previous frame and reads the history there. That works for surfaces much larger than a pixel, because the same surface is still under the lookup position. It works poorly for a leaf narrower than a pixel. One frame a sample hits the leaf; the next it misses, because the leaf moved a fraction of a pixel. The pixel's history then belongs to a different surface, usually something behind the leaf, so it is rejected or blended away and the pixel flickers.

Leaf history changes the key. A leaf is a stable object with an identity, a colour, a place in the world and an average number of pixels it covers per frame. If those are stored in a table indexed by the leaf, a small leaf has a steady description however its pixels jump around.

![A leaf moving between pixels and a table slot that stays with the leaf](/images/2026-11-27-leaf-history/leaf-table.svg "The same leaf is won by pixel 3 in one frame and by pixel 4 in the next. The table slot belongs to the leaf, so its running numbers do not jump.")

## The prototype

Every plant triangle that wins a pixel gets a slot in a GPU table of 4 million slots, 336 MB. The key is the plant's place, mesh and triangle number. A slot holds three running numbers: how many pixels the leaf wins per frame, its colour and its position. Three compute steps run before the temporal resolve:

1. **Gather.** Each pixel finds its triangle's slot and adds its colour and position to it.
2. **Update.** Each slot folds the frame into its running numbers. A small leaf, one that wins under 1.5 pixels a frame, is drawn at its position as a square of its own size, weighted by its steady share of a pixel, unless a large surface hides it.
3. **Resolve.** A pixel becomes its small leaves, weighted, and the remainder is filled from this frame's large surface there or next to it.

In the woods about 900,000 slots are in use, 22%. Small leaves hold 22% of the screen: half of the middle and far bands and under a tenth of the near band. Most are about one pixel in size.

The usual flicker measure, with the same two walking paths as before:

| Band | Off | Leaf history | Two visibility samples | Both |
|---|---|---|---|---|
| Near flicker | 4.69 / 6.18% | 4.54 / 6.08 | 3.98 / 5.40 | 3.84 / 5.28 |
| Middle flicker | 4.66 / 4.19% | 3.81 / 3.68 | 3.86 / 3.44 | 3.04 / 2.81 |
| Far flicker | 7.86 / 13.21% | 6.62 / 12.02 | 6.68 / 11.43 | 5.42 / 10.19 |

Middle flicker falls by 12 to 18% and far flicker by 9 to 16%, and the near band is unchanged. That is far less than the offline test suggested, and about what two visibility samples give. The two add up: middle flicker falls by about a third with both.

### What that measure hides

The measure compares each moving frame with a settled still of the same pose, taken with the same switch. That has two blind spots. A picture that is steady but sits a fraction of a pixel away from its still counts as flickering. And the still is itself softer with the switch on, so "detail over its own still" hides a loss.

To remove the first blind spot I took the picture's own motion out and counted how often pixels held fully by small leaves change direction, which I call flips.

| Pixels held by small leaves | Off | Off, blurred to the same softness | Leaf history |
|---|---|---|---|
| Middle band, flips | 1.60 / 1.78% | 1.11 / 1.40 | 0.63 / 1.00 |
| Far band, flips | 4.31 / 4.72% | 3.06 / 3.83 | 1.90 / 2.57 |

That is a drop of 44 to 61%, and 29 to 43% better than a plain blur of equal softness. The comparison with a blur matters, because blurring also lowers flicker and I did not want to count softness as a gain.

For the second blind spot I compared with the normal picture. Fine detail in the far canopy falls by 19% standing still, and by 14 to 21% in small-leaf pixels while walking.

The cost was +2.0 ms on the woods benchmark (9.49 to 9.52 ms off, 11.53 to 11.54 ms on), most of it in the post pass, and the heaviest pose went from 11.1 to 13.5 ms. Changing the small-leaf limit, the history's rate, or the size leaves are drawn at made no difference, so the leftover flicker and the softness are not noise in the per-leaf numbers.

## What did not work: shapes and a better fill

I guessed that the softness came from drawing every leaf as a square, because many far leaves are long and thin. So each slot also kept how the points a leaf was seen at scatter around its middle, a covariance in the world, and a small leaf was drawn as a bell with that scatter as seen from the camera. Standing still, in a far-canopy crop, fine detail was 21% below off with shapes against 19% with squares. Shapes were a little steadier and a little softer, a trade along the same line and not a fix.

Measuring the loss in a still, by who holds the pixel, showed two causes, neither of them the shape:

- **The fill.** What small leaves left of a pixel was filled with the mean of the large surfaces in the 3 by 3 pixels around it, and that mean is a blur. With the pixel's own colour, fully covered pixels lose 12% and not 20%, at a small cost in steadiness.
- **Blobs do not tile.** The visible parts of real leaves cover the screen exactly once. Blobs drawn at each leaf's middle overlap in some pixels and leave gaps in others, and both are averaged away. No size or shape changed this: a third of the leaf's size was still 17% softer.

I also checked whether the softness was noise removed or real detail lost, against a still four times the size, shrunk. Error against it fell with leaf history, but fine detail moved away from it. So leaf history removes noise and real detail together.

## A trial that keeps the frame's layout

The per-leaf numbers were sound, and none of their settings mattered. The loss was in turning them back into pixels. So I tried a resolve that draws no blobs: a pixel that a small leaf holds this frame takes that leaf's steady colour from the table, and every other pixel is untouched. I wrote down predictions first.

| | Predicted | Measured |
|---|---|---|
| Fine detail against off | 0 to -5% | -1% standing still, -3% walking |
| Flicker in small-leaf pixels, camera motion taken out | 5 to 20% lower | 10 to 13% lower |
| Flicker by the usual measure | 0 to 5% lower | 2 to 4% lower |
| Cost | about +1 ms | +1.35 ms |

![The far canopy: off, squares, and the trial with and without the share](/images/2026-11-27-leaf-history/still-off-squares-exact-layout.jpg "A still of the far canopy at 3x. Top: off, and leaf history as built (squares). Bottom: the trial with the steady colour, and with the steady colour by share.")

A second form, which fills only the leaf's steady share of the pixel and takes the rest from the eight pixels around it, brought the blur back (-16% fine detail standing still) and removed only about half as much flicker as the blobs did.

### Why seven eighths of the flicker is which leaf wins

With the layout left alone and every small leaf's colour made steady, 10 to 13% of the flips go. So about an eighth of the flicker came from one leaf being shaded differently from frame to frame. The other seven eighths is which leaf wins the pixel, and no steady colour can change that. This matches [the winner measurement](/posts/2026-11-26-coverage-culling/), where a far plant pixel kept its triangle only 25 to 41% of the time.

The table holds each leaf's steady numbers, but the layout comes from one winner per pixel, and nothing in the table says how leaves share a pixel this frame. Being sharp and steady at once needs more than one answer per pixel, which is what visibility samples provide. They were the only change so far that improved detail and flicker together.

## Results

- **Turning a leaf table into pixels is closed.** Blobs are steady and soft, and this frame's layout is sharp and flickers. Both ways are measured and neither is worth its cost.
- **The per-leaf numbers are reliable.** The table is useful as a source of colour for a sample, not as a replacement for the layout. [The next post](/posts/2026-11-27-the-join/) combines the two: several visibility samples per pixel, each coloured from its own leaf's table entry.
- **Limits of the prototype.** It is switched on by an environment variable and no automated test turns it on. A leaf's key uses its plant's place, so a plant that moves as a whole loses its history. The table has a fixed size, and I ran it only at native resolution.
