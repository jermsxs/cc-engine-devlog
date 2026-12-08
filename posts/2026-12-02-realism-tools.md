---
title: Tools for realistic skin, contact shadows, cloth weaves and packed skin maps
date: 2026-12-02
order: 3
summary: I stop tuning Mara by eye and build the shading and authoring tools a realistic character needs, from screen-space skin scattering to BC7-packed skin maps.
tags: materials, shadows, assets
cover: /images/2026-12-02-realism-tools/hair-clumps-3q.jpg
---

The first two posts on Track D covered [the character tool](/posts/2026-12-02-character-tool/) and [the Character panel, the face API and the lookdev scene](/posts/2026-12-02-character-panel-and-face/). By the end of that night Mara was recognisably a person, and my comparison numbers against the reference portrait were close. The numbers were close because a whole-frame histogram cannot see millimetre-scale detail. In the close-ups she was still far from a photograph.

I decided the next step was not to adjust Mara's values. Each fault I could see had a missing tool behind it: a shading model, a shadow technique, a texture generator, a texture format. This post covers the tools I added over the rest of that day, in two passes. After each tool I rebuilt Mara with it and rendered the same close-up again. The work is on the branch `characters/track-d`, which is not merged to master and not pushed.

![Mara in a three-quarter view with clumped hair](/images/2026-12-02-realism-tools/hair-clumps-3q.jpg "Mara in the lookdev scene after the second pass: measured skin tone, solid hair roots, clumped hair.")

## Skin: scattering in screen space

> **Background: why skin cannot be shaded like plastic.** A standard surface model assumes that light hits the surface and reflects from it. Skin is a thin, translucent stack. Light enters, scatters between cells and blood vessels for a few millimetres, and leaves some distance from where it entered. Red light scatters furthest, green less, and blue least. The visible effects are that the edge between lit and shadowed skin is soft and slightly red, that thin parts such as ears glow when lit from behind, and that pores and fine lines are low in contrast.
>
> The accurate way to model this is to take the light that arrives at each point and blur it across the surface with a profile that is wider for red than for blue. In real-time rendering this is done in screen space (Jimenez and others): after lighting, the diffuse image is blurred with two separable one-dimensional passes, horizontal and vertical, weighted per colour channel. The blur is limited by depth so that light does not leak between a nose and the cheek behind it. The specular reflection is not blurred, because it bounces off the surface and never enters the skin. A cheaper alternative is to approximate the blur with a wrapped diffuse term, which lets light reach slightly past the terminator.

My first skin model, in the earlier post, used the wrapped diffuse approach. On the close-ups it gave a soft edge but no light travelling round shadows and creases.

In the first pass of the day I replaced it with a screen-space scattering pass. It is a separable profile blur of the diffuse light only. The specular share is kept apart in the reflection-weight target, so the highlights stay sharp. The pass costs 0.07 ms in the hallway scene at 1600 by 900, and 0.06 ms after the second pass described below.

In the second pass I found that the old wrap was still active on top of the new blur. The two together counted the same effect twice, and that doubling was the source of the orange-red shadow side. I removed the wrap and the red glow added to the shadow edge, and left the scatter passes to carry the light round the terminator, red furthest. The shadow side is now a warm brown, closer to what a photograph shows.

![The shadow side of the face with and without the wrap](/images/2026-12-02-realism-tools/face-shadow-tone.jpg "Left: with the wrap on top of the scatter passes, the shadow side is orange-red. Right: with the wrap removed, the shadow side is a warm brown.")

A related fix concerned how scattering behaves at a boundary. The forehead is lit and the scalp under the hair is not. The blur treated them as one surface and spread about a centimetre of glow from the forehead into the hair-covered scalp along the part. Each texel now carries a scatter amount in its own data, which I describe under packed maps below. A sample that scatters much less than the centre texel is replaced by the centre's value in the blur, so the glow stops at the hairline.

### Two specular lobes and an oil sheen

Skin has two reflections. The dry surface gives a broad, weak highlight, and a thin film of oil gives a tighter one. In the first version both lobes were broad (0.85 and 1.3 times the roughness), and a lit face never showed a sheen. Now the two lobes are the skin's own roughness and an oil lobe at 0.55 of it, with 15 percent of the energy, which is a ratio that skin models in film and games use.

I prefer matte surfaces in this engine, and skin is a separate material for that reason. Its roughness is 0.55, the measured value for skin, and the sheen comes only from the oil lobe. The lobe's weight is one constant in `Character.hlsli`. I have not yet judged whether 15 percent is right.

## Skin colour from pigments

> **Background: what determines skin colour.** Skin colour comes mostly from two pigments. Melanin absorbs light broadly and most strongly in blue, so more melanin makes skin darker and browner. Haemoglobin in the blood absorbs green and blue and leaves red, so more blood makes skin redder. The absorbed fraction follows the Beer-Lambert law: transmission = exp(-k · c · d), where k is the pigment's absorption at a wavelength, c its concentration and d the path length. Because k differs by wavelength, doubling a pigment does not scale all three colour channels equally. It changes the hue as well as the brightness.

The first skin textures varied tone by multiplying RGB with a noise map. That gives a darker or lighter patch of the same hue, which a real face does not have: a cheek that is redder is also lower in green and blue, and a freckle is browner and darkest in blue.

The builder function `pigment_albedo` in `character_textures.py` now computes the albedo from two concentration maps, one for melanin and one for haemoglobin. It applies each pigment's absorption at three wavelengths (650, 550 and 450 nm, for red, green and blue) with the Beer-Lambert form above. More blood removes green and blue, and more melanin removes the most blue. Two unit tests in `SkinPigmentTests` check exactly this: blood reddens by taking green and blue away, and melanin darkens blue most.

On top of the base concentrations the builder adds:

- **Sun zones.** The nose bridge, cheekbones, forehead and shoulders carry more melanin (`skin.sun`).
- **Blotches.** Centimetre-scale melanin patches and millimetre-scale capillary speckle (`skin.blotches`).
- **Moles.**
- **Freckles in two sizes,** with cells of 3.2 mm and 1.7 mm, ragged outlines, their own depth, and clustering inside the melanin patches. The first freckles were 0.4 mm specks, and no camera distance resolved them.

Both new fields appear in the Character panel.

![Skin before and after the pigment model and the oil sheen](/images/2026-12-02-realism-tools/face-pigment-sheen.jpg "Left: before the pigment model and the oil lobe. Right: after. The cheek shows variation in hue, freckles, and a highlight along the cheekbone.")

In the second pass I measured Mara's lit skin against the reference portrait's. The reference's red-to-green ratio is 2.0 to 2.5, and Mara's was 1.65 to 1.7. I set the tone to `[0.42, 0.235, 0.178]` and the lips to `[0.30, 0.125, 0.105]` through the MCP `character_set` tool. This is a measurement of one colour ratio, and I did not copy a face.

## Contact shadows and penumbrae

> **Background: why shadow edges are sharp near the occluder and soft far from it.** A light has a size. From a point on the wall, the light is a disc, and the occluder blocks part of it, all of it, or none. Points that see none of the light are in the umbra. Points that see part of it are in the penumbra, and the penumbra grows with the distance between the occluder and the surface it shadows:
>
> penumbra width ≈ light size × (receiver distance − occluder distance) / occluder distance
>
> Where the occluder touches the surface the distance is zero, so the shadow is sharp. A shadow map has trouble with this on two counts. Its resolution is finite, so a texel can be millimetres across and the shadow edge steps along texel boundaries. And it stores one depth per texel and does not know about the light's size, so any softness must be added by filtering.

![A diagram of an occluder between a disc light and a wall](/images/2026-12-02-realism-tools/penumbra.svg "A disc light, an occluder and a wall. The umbra is the part of the wall that sees none of the light. The penumbra on each side sees part of it.")

### The problem I could see

In the close-ups, the tank top's strap stood about 3 mm off the shoulder, and in grazing light it threw a row of sharp teeth across the skin. I tried to remove them with, in turn, a higher shadow-map resolution, hair changes, the scatter pass, a longer contact shadow and better quality normals. None of them changed the teeth. Setting the contact-shadow strength to zero did remove them, which showed that the teeth came from the contact-shadow march and not from the shadow maps.

### A march that treats the light as a disc

The renderer's contact shadows for characters work like this. In a full-resolution pass, each pixel marches through the depth buffer from the prepass, over 3 cm, toward the light. If the ray passes behind the depth buffer, the pixel is in shadow. This catches the nose's shadow on the cheek and the lids' shadow on the eyeball, which no shadow map holds at that scale.

Three changes made it behave like a real shadow:

1. **The hit is refined.** A marched ray steps by a fixed length, so the shadow edge lands on a step boundary, which is what drew the teeth. After the first hit, three bisections locate where the occluder starts, so the edge follows the occluder and not the step. `ContactShadowsTests.RefinedHit` moves every sample by most of a step and expects the shadow to barely change, and it fails without the refinement.
2. **The light is a disc.** Each pixel, and each frame, marches toward a different point of the light, chosen within the light's angular radius. TAA averages these rays over several frames, and the average is a penumbra that widens with the gap between occluder and surface, as in the formula above. A single ray toward the light's centre has no penumbra, which is why the teeth were hard.
3. **Solid hits fade along the ray.** The shadow strength reduces with the distance travelled, so a distant occluder does not cut a hard edge.

Hair texels also let 60 percent of the light through per strand layer in this march, so a thin layer of hair does not cast a solid black shadow on the face.

![The strap's shadow with one ray and with a disc light](/images/2026-12-02-realism-tools/strap-penumbra.jpg "Left: one ray toward the light, a row of sharp teeth on the shoulder. Right: marching toward points of the light's disc, a soft penumbra.")

### Giving the shadow map the resolution the camera needs

The contact march covers 3 cm. Beyond that, the character still needs a shadow map with enough resolution. The character was drawn into the cube shadow maps of the lamps, in which a face got texels about 2 mm across.

The nearest character now gets focus shadow faces. Each of its two nearest cube-shadowed lamps adds a 1024 by 1024 spot-shaped face, fitted to the character's bounds and blended into the cube over the outer 10 percent. The lookdev scene then has 20 shadow faces (3 × 6 + 2), and the Renderer panel reports how many fall on a character.

That fit was to the whole body. In the second pass I changed it to fit what the camera sees of the character (`FocusShadowRegion`):

- the region is the view's half extent at the character's depth, at least 0.12 m;
- its radius steps by 2^¼ and its centre snaps to a grid, so the shadow does not crawl when the camera moves;
- close up, the face gets about 0.3 mm texels.

The penumbra limit of the focus face grows with its texel ratio to the cube, up to three times. `ShadowLightsTests.FocusRegionShrinksCloseUp` checks four cases: a head-sized region close up, stability under 1 mm of motion, the whole body from afar, and the body when the camera looks away.

![The nose's shadow on the cheek with two different focus shadow faces](/images/2026-12-02-realism-tools/nose-shadow-texels.jpg "Left: a focus face fitted to the whole body, so the nose's shadow is a staircase. Right: a focus face fitted to the view, a soft penumbra.")

## Cloth: weave detail, panel unwrap and even texel density

> **Background: how a surface shows weave.** A knitted or woven fabric has a repeating structure a fraction of a millimetre to a few millimetres across. Modelling it in geometry is out of the question. Instead a small height tile of the weave is converted to a normal map and repeated across the garment. In light, the tile's slopes produce the tiny shading differences that read as fabric. Two things must be right for it to look real. The repeat must be at the weave's real size, and the tile must run in the right direction, along the garment's grain.

The first tank top and trousers had inherited UV coordinates from the body mesh. Two faults showed up:

- the rib of the knit bent into a chevron down the centre front, because the UVs followed the body;
- the weave was too coarse in some places and too fine in others, because the UV density was not uniform.

Three builder changes fixed this:

- **Weave detail maps.** Tiling height tiles for rib-knit and twill are turned into normals. Each garment material repeats its tile at its real size: the top ×82 and the trousers ×252.
- **Panel unwrap.** Each garment is cut into front and back panels and unwrapped conformally, then turned so the weave runs vertically.
- **Even texel density.** Islands are scaled to their surface area, weighted per garment: the top has 0.77 mm per texel, the trousers 0.86 mm and the boots 1.54 mm.

The same idea is used for the skin: a micro-relief tile of a 1 cm rhombic groove net with pores, repeated at a size worked out from each skin part's measured texel (×54.6 on the head, ×128 on the body).

## Packed skin maps in BC7

> **Background: block compression.** GPU textures are stored in block formats. BC1 to BC7 divide the image into 4 by 4 texel blocks and store a small description of each block in 8 or 16 bytes. BC5 and BC7 both use 16 bytes per block, which is 1 byte per texel. They differ in what the 16 bytes describe. BC5 stores two independent channels, each by a pair of endpoints and interpolation weights. BC7 stores up to four channels with several partition modes, so it is the format to use when all four channels carry data. The memory is the same, and BC7 costs more to encode.

Skin needs a packed map: cavity, roughness and transmission in separate channels, and scatter in the alpha channel. In the first version this map was sent down the engine's metallic-roughness path, which compresses to BC5 and keeps two channels. Cavity is in the red channel, and the shader read it as 1 everywhere, so pores held back none of the specular light.

I added `TextureKind::Packed`, which is encoded as BC7 and keeps all four channels. Cavity, roughness and transmission now reach the shader. The alpha channel carries a per-texel scatter amount: how far light travels under the skin at that texel, with 1 minus the hair cover on the head. It scales the soft-normal blend and the scatter radius, which is what stopped the forehead's glow reaching into the hair-covered scalp.

![The hair part before and after solid roots and scatter alpha](/images/2026-12-02-realism-tools/part-scatter.jpg "Left: a bald, glowing strip along the part. Right: solid hair roots and the scatter alpha stop the glow at the hairline.")

## Hair in this pass

The hair got three changes of its own, each with a tool behind it. The strand-atlas strands had started up to 6 percent down a card and faded in over 8 percent more, which left 1.2 to 2.8 cm of see-through card at every root, the bald strip in the image above. The roots are now solid from the root row, and `HairAtlasTests` fails on the old atlas. Inner cards take less light by their squared depth inside the hair (0.85 times ambient and 0.6 times direct), so the hair reads as a mass with depth and not as flat bright sheets. And `hair.clumping` (0 to 1, default 0.6) grows about 190 guide strands over the scalp. Each mid and outer card roots near one and is drawn onto it toward the tip, so the hair breaks into locks with gaps between them. The later posts replace the cards with fibres and real strands.

## Garments and other small fixes

- Garment fit: `keep_above` now uses the skin's interpolated normals and a smoothed push, then relaxes the hem along its boundary. `hem_zigzag` measures the hem's ragged edge at every stage of the build log. The top's worst point went from 8.8 mm to 0.9 mm before thickening.
- Eye occlusion: the white of the eye darkens softly where the lids meet it, using 16 depth samples on two rings.
- Lash strips for each lid and brow hair cards, flyaway hairs, face creases placed from landmarks, and fine crossing skin lines.
- The lips are drawn from the mouth's measured size, with a cupid's bow, a vermilion edge, the seam and the philtrum's columns (`skin.lipBorder`). The mouth landmark is now measured at the lips' seam. The rig helper it replaced sat 3.3 cm high, at the nose's base.
- The scalp under the hair is painted close to the hair colour, with the hair cover measured to the cards' faces and not their vertices.

## Results

The whole-image comparison against the reference portrait barely moved during these passes, as expected for millimetre-scale detail (render, then reference):

| Step | Luma median | p95 | Saturation |
|---|---|---|---|
| End of the previous night | 0.166 / 0.178 | 0.485 / 0.439 | 0.237 / 0.257 |
| Rib knit, panel UVs | 0.158 / 0.178 | 0.494 / 0.439 | 0.226 / 0.257 |
| Pigment model | 0.164 / 0.178 | 0.525 / 0.439 | 0.224 / 0.257 |
| Oil sheen, 0.12 m key | 0.156 / 0.178 | 0.508 / 0.439 | 0.226 / 0.257 |
| Wrap removed (second pass) | 0.177 / 0.178 | 0.560 / 0.439 | 0.227 / 0.257 |
| Hair clumping | 0.190 / 0.178 | 0.561 / 0.439 | 0.236 / 0.257 |

The median and saturation are close. The p95 is still too hot, because the lit side of the face and the backdrop are bright.

Verification:

- The Release suite passed 130 of 130, and the asset-authoring tests passed 33 of 33 after the first pass and 37 of 37 after the second. New tests: `FabricDetailTests`, `SkinPigmentTests`, `ContactShadowsTests.RefinedHit`, `ShadowLightsTests.FocusRegionShrinksCloseUp`, `CharacterSpecTests` and `HairAtlasTests`.
- The frame-spike walk is a check that nothing outside the character got slower, because the woods draw no characters. After the first pass the woods had a mean of 9.94 ms, a worst frame of 12.34 ms and 0 spikes, and the night woods 9.04 ms, 11.18 ms and 0. After the second pass the woods run failed once. Frame 239 took 22.5 ms, but its GPU time was a normal 10.4 ms, and the frame time came from a 16.2 ms wait on present. A first run had failed with 30 spikes, from a hallway render on the same GPU at the same time. The rerun, alone, left only that one spike. The night woods passed with a mean of 9.10 ms.
- The hallway with Mara in view cost 3.83 ms of GPU at 1600 by 900 in the running game after the first pass. A later headless measurement of 2.67 ms came from a different method and cannot be compared with it.

## Open issues

- The face shape is still too young and round. The lips are full, and the bone structure is soft.
- The hair still reads as cards, a helmet over the scalp with a thin light gap at the crown.
- The cloth's shadow caster is the thickness rim of the cloth, which steps about once per body face. The strap's shadow-map caster is that rim, and the normals view still shows the steps. This predates these changes.
- The top's hem at the waist is still ragged (mean zigzag 0.23 mm, p95 0.6 mm).
- No benchmark was run before the first-pass renderer changes, so the earlier "was" figures come from the previous night's diary.

The next post covers the garment weights, a face measured against human proportions, and the move from hair cards to real strands.
