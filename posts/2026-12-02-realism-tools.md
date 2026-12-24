---
title: Skin scattering, soft contact shadows and packed skin maps
date: 2026-12-02
order: 3
summary: Missing tools behind Mara's close-up faults: screen-space skin scattering, pigment-based skin colour, disc-light contact shadows and BC7 skin maps.
topics: faces, materials
cover: /images/2026-12-02-realism-tools/hair-clumps-3q.jpg
---

Mara read as a person, and my comparison numbers against the reference portrait were close, but only because a whole-frame histogram cannot see millimetre-scale detail. In close-ups she was still far from a photograph. I stopped adjusting her values and asked what each visible fault was missing. Each had a tool behind it: a shading model, a shadow technique, a texture generator or a texture format. After adding each tool I rebuilt Mara and rendered the same close-up again.

> **In short**
>
> - **Goal:** remove the faults in close-ups that no change of values could fix.
> - **Approach:** add the missing tool for each: screen-space skin scattering, a pigment model for colour, a contact-shadow march that treats the light as a disc, and a four-channel texture format.
> - **What worked:** a strap's toothed shadow disappeared once the shadow was marched toward points on the light's disc, and skin variation came from two pigments.
> - **What did not:** I found the old wrap still active on top of the new scattering, counting the same effect twice and turning the shadow side orange-red.
> - **Result:** the median luma and saturation stayed close to the reference. The 95th percentile was still too hot.

## Skin: scattering in screen space

> **Background: why skin cannot be shaded like plastic.** A standard surface assumes light hits the top and reflects. Skin is a thin, translucent stack. Light enters, scatters between cells and blood vessels for a few millimetres, and leaves some distance away. Red light scatters furthest, green less and blue least. So the edge between lit and shadowed skin is soft and slightly red, thin parts such as ears glow when lit from behind, and pores are low in contrast.
>
> Real-time renderers approximate this in screen space (Jimenez and others): after lighting, the diffuse image is blurred with two separable one-dimensional passes, weighted per colour channel and limited by depth so that light does not leak from a nose to the cheek behind it. The specular reflection is not blurred, since it never enters the skin.

My first skin model used a wrapped diffuse term. It softened the edge but sent no light round shadows and creases. I replaced it with a separable profile blur of the diffuse light only, with the specular share kept apart so highlights stay sharp. The pass costs 0.06 ms in the hallway at 1600 by 900.

I then found the old wrap still active on top of the new blur. The two together counted the same effect twice, and that doubling was the source of the orange-red shadow side. Removing the wrap and the red glow added to the shadow edge left the scatter passes to carry light round the terminator, and the shadow side is now a warm brown.

![The shadow side of the face with and without the wrap](/images/2026-12-02-realism-tools/face-shadow-tone.jpg "Left: with the wrap on top of the scatter passes, the shadow side is orange-red. Right: with the wrap removed, it is a warm brown.")

Scattering also needs to stop at boundaries. The forehead is lit and the scalp under the hair is not, but the blur treated them as one surface and spread about a centimetre of glow into the scalp along the part. Each texel now carries its own scatter amount, and a sample that scatters much less than the centre texel is replaced by the centre's value, so the glow stops at the hairline.

Skin has two specular reflections: a broad one from the dry surface and a tighter one from a thin film of oil. The two lobes are now the skin's own roughness of 0.55 and an oil lobe at 0.55 of it with 15 percent of the energy. I prefer matte surfaces in this engine, so skin is a separate material and its sheen comes only from the oil lobe. I have not yet judged whether 15 percent is right.

## Skin colour from pigments

> **Background: what determines skin colour.** Mostly two pigments. Melanin absorbs broadly and most strongly in blue, so more melanin makes skin darker and browner. Haemoglobin absorbs green and blue and leaves red, so more blood makes skin redder. Absorption follows the Beer-Lambert law, transmission = exp(−k · c · d), with k the pigment's absorption at a wavelength, c its concentration and d the path length. Because k differs by wavelength, doubling a pigment changes the hue as well as the brightness.

My first skin textures varied tone by multiplying RGB with noise. That gives a lighter or darker patch of the same hue, which a face does not have: a redder cheek is also lower in green and blue, and a freckle is browner and darkest in blue. The builder now computes albedo from two concentration maps, melanin and haemoglobin, applying each pigment's absorption at 650, 550 and 450 nm for red, green and blue. More blood removes green and blue, and more melanin removes the most blue. Two unit tests check exactly that.

On top of the base concentrations the builder adds sun zones (nose bridge, cheekbones, forehead, shoulders), centimetre-scale melanin blotches with millimetre-scale capillary speckle, moles, and freckles in two sizes, with cells of 3.2 mm and 1.7 mm and ragged outlines. My first freckles were 0.4 mm specks, and no camera distance resolved them.

![Skin before and after the pigment model and the oil sheen](/images/2026-12-02-realism-tools/face-pigment-sheen.jpg "Left: before the pigment model and the oil lobe. Right: after. The cheek shows variation in hue, freckles and a highlight along the cheekbone.")

I measured Mara's lit skin against the reference portrait's. The reference's red-to-green ratio is 2.0 to 2.5, and Mara's was 1.65 to 1.7, so I set the skin tone to `[0.42, 0.235, 0.178]` and the lips to `[0.30, 0.125, 0.105]`. That is one measured colour ratio, not a copied face.

## Contact shadows that behave like a real shadow

> **Background: why shadow edges are sharp near the occluder and soft far from it.** A light has a size. From a point on the wall, the light is a disc, and an occluder blocks all of it, part of it or none. Points that see none are in the umbra, points that see part are in the penumbra, and the penumbra grows with the distance between occluder and receiver: width ≈ light size × (receiver distance − occluder distance) / occluder distance. Where the occluder touches the surface the shadow is sharp. A shadow map handles this badly: its resolution is finite, so edges step along texel boundaries, and it knows nothing about the light's size.

![A disc light, an occluder and a wall](/images/2026-12-02-realism-tools/penumbra.svg "The umbra sees none of the light, and the penumbra on each side sees part of it.")

In close-ups, the tank top's strap stood about 3 mm off the shoulder and threw a row of sharp teeth across the skin in grazing light. A higher shadow-map resolution, hair changes, the scatter pass, a longer contact shadow and better normals changed nothing. Setting the contact-shadow strength to zero removed the teeth, which showed they came from the contact-shadow march and not the shadow maps.

The contact shadow works like this. In a full-resolution pass each pixel marches through the depth buffer over 3 cm toward the light, and if the ray passes behind the buffer the pixel is in shadow. This catches the nose's shadow on the cheek and the lids' shadow on the eyeball, which no shadow map holds at that scale. Three changes made it behave like a real shadow:

1. **The hit is refined.** A ray steps by a fixed length, so the edge lands on a step boundary, which drew the teeth. After the first hit, three bisections locate where the occluder begins. A test moves every sample by most of a step and expects the shadow to barely change, and it fails without the refinement.
2. **The light is a disc.** Each pixel and each frame marches toward a different point within the light's angular radius, and temporal anti-aliasing averages the rays into a penumbra that widens with the gap between occluder and surface. A single ray toward the light's centre has no penumbra.
3. **Hits fade with distance.** A distant occluder does not cut a hard edge, and hair texels let 60 percent of the light through per layer, so thin hair does not cast a solid black shadow.

![The strap's shadow with one ray and with a disc light](/images/2026-12-02-realism-tools/strap-penumbra.jpg "Left: one ray toward the light, a row of sharp teeth on the shoulder. Right: marching toward points on the light's disc, a soft penumbra.")

Beyond 3 cm the character needs a shadow map with enough resolution, and in the lamps' cube shadow maps a face got texels about 2 mm across. The nearest character now gets focus shadow faces: each of its two nearest cube-shadowed lamps adds a 1024 by 1024 spot-shaped face blended into the cube. At first I fitted it to the whole body. Fitting it to what the camera sees, with the radius stepping by 2^¼ and the centre snapped to a grid so the shadow does not crawl, gives about 0.3 mm texels on the face close up.

![The nose's shadow with two different focus shadow faces](/images/2026-12-02-realism-tools/nose-shadow-texels.jpg "Left: a focus face fitted to the whole body, so the nose's shadow is a staircase. Right: fitted to the view, a soft penumbra.")

## Packed skin maps in BC7

> **Background: block compression.** GPU textures are stored in blocks of 4 by 4 texels, each described in 8 or 16 bytes. BC5 and BC7 both use 16 bytes per block, which is 1 byte per texel. BC5 stores two independent channels. BC7 stores up to four, so it is the format to use when all four carry data. The memory is the same, and BC7 costs more to encode.

Skin needs a packed map: cavity, roughness and transmission in separate channels, and scatter in alpha. I had sent this map down the engine's metallic-roughness path, which compresses to BC5 and keeps two channels. Cavity, in the red channel, was read as 1 everywhere, so pores held back none of the specular light. A new packed texture kind encodes as BC7 and keeps all four channels. Alpha carries the per-texel scatter amount, 1 minus the hair cover on the head, and that is what stopped the forehead's glow reaching into the scalp.

![The hair part before and after solid roots and scatter alpha](/images/2026-12-02-realism-tools/part-scatter.jpg "Left: a bald, glowing strip along the part. Right: solid hair roots and the scatter alpha stop the glow at the hairline.")

The strip had a second cause in the hair. Strands in the atlas started up to 6 percent down a card and faded in over 8 percent more, which left 1.2 to 2.8 cm of see-through card at every root. Roots are now solid from the first row.

## Cloth weave

The first tank top and trousers inherited UVs from the body, so the rib knit bent into a chevron down the front, and the weave was too coarse in some places and too fine in others. Each garment is now cut into front and back panels, unwrapped conformally and turned so the weave runs vertically, with islands scaled to their surface area. A height tile of rib knit or twill, converted to a normal map, repeats at its real size: ×82 on the top and ×252 on the trousers. The texel density is 0.77 mm on the top, 0.86 mm on the trousers and 1.54 mm on the boots.

## Results

The whole-image comparison barely moved during these passes, as expected for millimetre-scale detail. Against the reference the median luma went from 0.166 to 0.190 (reference 0.178) and saturation from 0.237 to 0.236 (0.257). The 95th percentile is still too hot at 0.561 against 0.439, because the lit side of the face and the backdrop are bright. A frame-spike walk of the woods, which draw no characters, found no regression apart from one wait on present that came from another render sharing the GPU.

Faults remain. The face shape is still too young and round, with full lips and a soft bone structure. The hair still reads as a helmet of cards. The strap's shadow-map caster is the cloth's thickness rim, which steps about once per body face, so the shadow map still shows steps, and the top's waist hem is still ragged (mean zigzag 0.23 mm).
