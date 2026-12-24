---
title: Leaves that react to rain, and real 3D leaves near the player
date: 2026-10-27
order: 1
summary: Rain knocks leaves and makes them glossy, and bushes switch from flat cards to real leaf geometry with matching shadows and a dithered cross-fade.
topics: outdoors
cover: /images/2026-10-27-wet-leaves-real-leaves/cards-vs-leaves.jpg
---

After the wet ground and the running water, the foliage looked wrong. In the rain the leaves hung still and dry, and close to a bush each leaf cluster was plainly one flat textured card. Two changes followed: leaves that react to rain, and real leaf geometry near the player.

> **In short**
>
> - **Goal:** foliage that responds to the weather and holds up at arm's length.
> - **Approach:** shader-driven rain strikes and wet gloss on the existing foliage, and a 3D leaf mesh for plants near the camera, joined to the cards by a dithered cross-fade.
> - **What worked:** casting shadows with the same level the camera draws, and a screen-door cross-fade that TAA averages away.
> - **What did not:** the first real leaves were dark, because card shadows fell on them.
> - **Result:** wet foliage costs +0.04 to +0.17 ms, but real leaves add +0.5 to +1.3 ms per pose, over the 1 ms I allowed.

![A bush with cards and with real leaves](/images/2026-10-27-wet-leaves-real-leaves/cards-vs-leaves.jpg "Same pose and torch. Left: the cards, a flat white mass. Right: real leaves with individual shading, and a shadow on the ground.")

## Foliage that responds to rain

Engines rarely author a wet version of foliage. The shaders make the existing foliage respond to the weather state that drives everything else. All four reactions follow the rain falling now, so dry scenes do not change.

**Rain striking leaves.** Wind is a vertex-shader displacement: each vertex moves along its normal by a small amount that depends on a sine of time and position, scaled by a leaf weight painted into the vertex colour. A raindrop is a different motion, an impulse that knocks the leaf down and lets it spring back. I add it in the same shader. The crown is divided into 20 cm patches, and in each half-second slot a patch is struck with a probability equal to the rain's amount, at a hashed moment. A strike displaces the leaf tips down by up to 4 cm, and a damped spring brings them back:

```
spring = exp(-age * 10) * sin(age * 30)
offset = -struck * spring * leafWeight * 0.04
```

The previous frame's position is displaced with last frame's time, so the motion vectors that TAA uses follow the strike.

**A storm's wind.** The night woods' wind rises from the day's breeze (strength 0.35, gust 0.5) to a strength of 0.8, gusts of 0.8 and a faster flutter.

**Wet gloss.** A wet leaf has a thin water film on a waxy surface, which is smoother and reflects the torch and lightning. Wet leaves now go most of the way to my gloss cap, a roughness of 0.35 where they used to stop at 0.5. Within a few metres, small domed beads of water sit on the leaves, so a light draws a point on the side facing it while the leaf stays matte between beads. My first try placed beads in world space, where they were mostly sub-pixel and would have slid over leaves moving in the wind. The grid moved to the object, which keeps each bead on its leaf. Beads fade out before they shrink below a pixel, so they never sparkle, and at 4 to 5 m they cover only a pixel or two, so the wet sheen carries the look at a distance.

**Drips under the trees.** The shelter map deliberately leaves leaf cards out so the ground is not patterned by leaves, and rain used to fall straight through the canopy. A second top-down map now draws the leaves too. Under leaves, 85% of the rain and its splashes are caught, and a few drops fall on as straight, slightly slower drips. Walking from the open into the trees, the rain thins to scattered heavy drips.

![Grass in the torch before and after](/images/2026-10-27-wet-leaves-real-leaves/grass-close.jpg "Left: dry grass blades. Right: wet blades with bright highlights where the torch catches the water.")

The cost at 1440p without TAA is +0.04 to +0.17 ms over the bench poses. A still image cannot show the strikes themselves, so I checked them in fixed-step frames. They differ only in patches of leaves, about 1% of pixels per frame by more than 6 of 255.

## Why cards fall short close up

A foliage card is a flat quad carrying a photograph of a twig or bush spray, with an alpha channel that cuts out the shape. It is the standard way to draw foliage in real time, because two triangles stand for dozens of leaves. Its limits show up close. It is flat, so the lighting across it is one surface and a normal map can only fake the depth. Its silhouette is fixed, however you walk around it. And it moves as one piece, so a raindrop can only bounce the whole card, which defeats the leaf strikes above.

The alternative is a small mesh for every leaf. That costs triangles, vertex work, shadow-pass work and, with alpha-tested edges, overdraw. It makes sense only near the player, with cards for the distance. That means two levels of detail (LOD) and a switch between them that must not be visible.

## Building the leaves

A script finds each single leaf in the scanned shrub texture by its alpha channel. Each becomes a template: a stem-to-tip axis and the leaf's width on both sides of the midrib at four stations. A leaf mesh follows that outline, folded along the midrib, drooping and slightly twisted, so few transparent texels are drawn. A spray grows where each crossed pair of cards stood, with a thin stem, side shoots and alternate leaves facing mostly up. The leaves use the scan's own colour, normal and roughness maps and stay matte.

Each leaf carries its own number in the low bits of the red vertex colour, so a strike flicks one leaf down about its stem instead of moving a 20 cm patch as one. The cards remain as the second level: bushes switch at 6 m times their scale, and saplings at 12 m.

## Three problems with the first leaves

**The leaves were dark.** Comparing the torch close-up with cards against leaves pointed at the shadows. Every shadow face cast bushes with their card level, so the real leaves were shaded by blotches from cards that were not even drawn. A shadow caster and the camera must agree on the geometry, or a surface is shadowed by something nobody sees. The faces near the player, the sun cascades, torch and lamps, now cast each object with the level the camera draws. The fixed faces keep the first level and stay cached, so they never re-render as the player walks. The mean luma of the bush in the torch close-up rose from 50.5 to 65.7.

![A bush in the torch with the card shadows and with matching shadows](/images/2026-10-27-wet-leaves-real-leaves/shadow-fix.jpg "Left: leaves shaded by the cards' shadows, blotchy and dark. Right: the leaves cast their own shadows.")

**The switch popped.** A level of detail that switches at one distance shows a jump when the player steps back and forth across it. Alpha blending the two levels needs sorted transparency and fills the depth buffer wrongly for alpha-tested foliage, so I used a dithered cross-fade, also called screen-door transparency.

Each pixel has a threshold from a noise pattern, between 0 and 1. The outgoing level draws only the pixels where its fade value is above the threshold. The incoming level draws the pixels where the threshold is above the same value, which are exactly the pixels the outgoing level dropped. Together they cover each pixel once, and as the fade falls from 1 to 0 a growing share of pixels changes over. TAA then averages the pattern out. The shader's contribution is one `clip`:

```
clip(fade >= 0.0 ? fade - threshold : threshold + fade);
```

A positive fade is the level dissolving out, and the same value negated is the level dissolving in. The fade runs over the last 20% of the reach before the next level, at least 0.75 m, and costs a second draw only for objects in that band. Stepping back runs it in reverse. A test checks that there is no fade well before a switch and that it never changes by more than 0.02 per centimetre walked, and a 420-frame walk across a switch showed no pops.

**The cards were stale.** The twig card that stands in at distance was still the old image. I rendered a new one from two 3D sprays of the same leaves, 200 leaves on 9 shoots, with a normal map and a roughness map as well as colour, so distant cards shade per leaf like the real ones. Brown scanned leaves are picked rarely, since the first bake had too many.

![The rebaked twig card](/images/2026-10-27-wet-leaves-real-leaves/twig-card.jpg "Two of the rebaked twig card's colour images, rendered from the 3D leaf sprays.")

## Paying for it

The shadows cost more because the leaves now cast. To compensate, a leaf is 8 triangles instead of 12, a bush spray is 48 leaves instead of 60, and bushes switch to cards at 7 m times their scale instead of 10. A cap of 3,300 leaves per mesh keeps each under the 50,000-triangle budget for props, which two saplings of 53,000 and 72,000 triangles first failed.

At 1440p without TAA in the night woods, against the previous base:

| Pose | Frame (ms) | Change |
|---|---|---|
| path start | 10.22 | +0.84 |
| first bend | 7.93 | +0.72 |
| into the bank | 9.67 | +1.33 |
| clearing | 9.55 | +1.23 |
| up at the canopy | 7.49 | +0.54 |

Walking with a quick turn, the GPU mean is 10.56 ms against 9.05 ms, and the shadow pass 0.57 ms against 0.23 ms. The worst frame is 18.4 ms against 13.7 ms, from a second with a shadow spike of 1.56 ms, and there were no game hitches over 1,300 frames.

## Results

Bushes and saplings now have individual leaves that are shaded, shadowed and struck by rain on their own, and the cross-fade hides the switch to cards. The cost is over the 1 ms I allowed, with the densest poses at +1.2 to +1.3 ms. Candidates for savings are a shorter real-leaf reach for shadows than for the camera, and fewer sapling leaves.

In the torch the leaves still burn out near white, as the cards did. I have judged the strikes and the storm wind from frame differences only, so their strength still needs checking in the game while walking. The switch from leaves to cards is hidden but still exists, and [the next post removes it](/posts/2026-10-27-leaves-at-every-distance/).
