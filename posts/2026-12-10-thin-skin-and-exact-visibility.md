---
title: Light through thin skin, and shadows checked against truth
date: 2026-12-10
order: 2
summary: Rays measure how thick Mara's ears and nose are, so backlit skin glows red, and a new mode checks each traced shadow against exact visibility.
topics: lighting, faces
cover: /images/2026-12-10-thin-skin-and-exact-visibility/cover-rt4b.jpg
---

In a photograph, a bright lamp behind an ear makes the ear glow orange-red. The same happens at the edge of a nostril and along a face turned from a window. Light enters on the lit side, scatters inside the tissue, and some leaves on the shadowed side. My CUDA path-traced reference does this. The engine's version took its thickness from the lamp's shadow map, and its glow was weaker and worse placed than the reference's.

This post covers two things built on Mara's [ray-traced shadows](/posts/2026-12-09-ray-traced-shadows/): rays that measure skin thickness, and a way to compare the engine's shadows with the reference's exact visibility, so that a shadow error can be told apart from a shading error.

> **In short**
>
> - **Goal:** light that passes through ears, nostrils and lids, and a check that isolates shadow errors.
> - **Approach:** a ray from inside the skin towards each traced light measures thickness, and a second ray checks the light can reach the exit. A visibility mode in the reference writes the exact share of each light a point sees.
> - **What worked:** the thickness rays with the way-in test, which lowered the skin error on six rigs and made it worse on none of 13.
> - **What did not:** the first version, which measured worse and raised light leaking into black pixels tenfold.
> - **Result:** visibility error on skin is 0.001 to 0.064, with no leaks above 0.2% except the hallway; the thickness rays first cost 0.115 ms and now about 0.05 ms.

![Mara lit from the side with light through the thin skin](/images/2026-12-10-thin-skin-and-exact-visibility/cover-rt4b.jpg "Under a side light the thin skin now glows red past the terminator.")

## Transmission through skin

> **Background: transmission through skin.** Skin is a turbid medium. Light entering it scatters many times and is absorbed, and absorption depends on wavelength: red is absorbed least and blue most. After a thickness *d* of tissue the remaining light falls off roughly exponentially in *d* for each colour channel (Beer–Lambert absorption). That is why light that has crossed a few millimetres of ear is red, and light that has crossed a few centimetres of head is gone.
>
> A real-time renderer approximates this with one number per pixel and light, the distance the light travels through the object. The light reaching a surface turned away from the lamp is then T(*d*) · max(−N·L, 0) · albedo, where T is the transmittance for that thickness, N the surface normal and L the direction to the light. The established way to get *d* looks up the depth the shadow map stored for the light's side of the object and subtracts it from this point's depth.

My skin shader already had the transmission term and a measured transmittance curve. The weak part was the thickness. A shadow map stores one depth per texel, and a rim of ear is only a few millimetres across, so the depth is coarse there. The method also needed the tile drawn with both faces of her surface, which made her eyes worse.

## Thickness rays

A ray measures the thickness directly. At each skin pixel and for each traced light, the shader casts a ray from just inside the surface towards the centre of the light and looks for the nearest exit through her body within a fixed reach. The distance to that exit is the thickness. Surfaces facing the light return nothing, since the term only applies on the far side.

- **The light's centre, not a random point.** Shadow rays aim at a different point every frame and the denoiser averages them. The thickness is one fixed answer per frame, so it is stable.
- **The body only.** An ear's glow is made of skin, not hair or lashes.
- **A small target.** The result is a fraction of the reach in a two-channel 8-bit texture, one channel per traced light, and it replaces the shadow map's estimate where the rays are on.

### The first version made things worse

It looked better beside the reference and measured worse. The floored error, the mean error in stops with a floor so that leaks into black reference pixels still count, rose on four rigs, and the light leaking into black pixels went up tenfold.

The cause was geometry. Her skin is a shell with holes: the eye sockets and the mouth. For a point on her cheek, the nearest exit towards a lamp was often into one of those cavities. The distance was short, so the code decided the skin was thin and passed light. But a cavity is dark, because the rest of her head is in the way of the light that would enter it.

The fix is a condition: the light must have a path in. A second ray starts at the exit point and continues towards the light, past her body, eyes, lashes, brows and strands. If it is blocked, the thickness is blended towards none. Hair needed a gentler treatment than a hard hit, since a hair-proxy ribbon passes part of the light and a hard cut drew each ribbon's edge on her skin. The share the onward ray lets through blends the thickness smoothly, so the neck under her hair stays dark on the shadowed side. With a way-in test against body and eyes only, body skin under the key went from 0.371 to 0.394 floored stops, which is worse. Adding hair to the test brought it back.

![The engine before the thickness rays, with them, and the CUDA reference, under a side light at plus 2 EV](/images/2026-12-10-thin-skin-and-exact-visibility/rt4b-key-glow.jpg "At +2 EV under the key: before (left), with the thickness rays (middle) and the reference (right). The red glow past the terminator is new, as in the reference, and nothing glows through the eye socket.")

![The difference the thickness rays make under the key light](/images/2026-12-10-thin-skin-and-exact-visibility/rt4b-key-changes.jpg "What the thickness rays changed under the key: red is lighter and blue is darker, on skin only.")

The floored skin error, before and after, on the rigs where it changed:

| Rig | Before | After |
|---|---|---|
| key | 0.464 | 0.391 |
| key, eyes close up | 0.446 | 0.341 |
| three lights | 0.431 | 0.418 |
| fill | 0.252 | 0.226 |
| portrait | 0.427 | 0.412 |

No region is worse on any of the 13 rigs, and the eyes and hair are unchanged. I first measured the thickness rays as free, but I had edited a shader copy that the game did not read. With the right copy they cost 0.115 ms and took the ray shadows to 0.58 ms against a 0.5 ms budget. The [follow-up post on ray-shadow cost](/posts/2026-12-10-ray-tracing-open-items/) shows how a shorter reach and a shared answer per pixel pair cut that to about 0.05 ms.

## Checking shadows against exact visibility

Until now I compared the engine with the reference by final colour in stops. A colour error mixes the shading model, skin scatter, light intensity and shadow, so a wrong pixel does not say whether the shadow is at fault.

> **Background: visibility.** For a point and a light, visibility is the share of the light the point can see, from 0 (fully shadowed) to 1 (fully lit). It depends only on geometry, and a path tracer can compute it exactly by tracing many rays from the point to the light. Two kinds of error matter. A *leak* is a pixel the engine lights and the reference shadows, and shows as glowing patches in the dark. A *false shadow* is the reverse and looks like extra dirt.

I added a visibility mode to the reference renderer. For each skin or eye pixel it writes the exact share of each traced light that her own parts do not block, including every fibre of the groom, where the engine traces a proxy of one eighth of the strands. It follows the engine's ray rules exactly so that a difference is real: the same point on the light, the opposite point when the first is below the horizon, zero for a surface turned from the light, the same surface offsets, and eye rays that skip the eyes. Pixels on the terminator and pixels beyond the rays' reach are left out, since there one ray's sample decides the answer and the comparison would measure sampling.

![The engine's traced shadow, the reference's exact visibility and the difference, under the key light](/images/2026-12-10-thin-skin-and-exact-visibility/rt6-key-visibility.jpg "Under the key: the engine's traced shadow (left), the reference's exact visibility (middle) and the difference on skin (right; red means the engine is lighter).")

Mean absolute visibility error on her skin, on a scale of 0 to 1:

| Rig | Light 1 | Light 2 | Leaks | False shadows |
|---|---|---|---|---|
| key (also three lights and portrait) | 0.064 | 0.001 | 0.0 % | 0.0 % |
| fill | 0.020 | none | 0.0 % | 0.0 % |
| window | 0.006 | 0.008 | 0.0 % | 0.1 % |
| flash | 0.003 | none | 0.0 % | 0.2 % |
| torch | 0.003 | none | 0.2 % | 0.0 % |
| hallway | 0.041 | 0.063 | 1.5 % and 1.1 % | 0.3 % and 4.7 % |

Two readings follow. The eyes' visibility error is 0.011 under the key and 0.000 under the flash, so the flash rig's remaining eye error of +1.10 stops comes from shading and not from the rays. Under the key the engine is lit 0.05 more than the reference on average, from the denoiser's soft edge and the light's size measured against a single sample.

The hallway is the one place the rays miss. The strand proxy shadows a little more of her neck and shoulder than real fibres do, giving 4.7% false shadow for the second light. I have not seen it show in play.

![The hallway rig's traced shadow, the exact visibility and the difference](/images/2026-12-10-thin-skin-and-exact-visibility/rt6-hallway-visibility.jpg "In the hallway, the one rig where the rays miss, the strand proxy shadows slightly more of her neck and shoulder than real fibres.")

I found one fault in the comparison itself. Traced lights were identified by their index in the renderer's GPU light list, but the compare read them as indices into the scene's lights. The two agree in my test rigs but not in a scene with more than 127 lights, where the renderer keeps the nearest lights and renumbers them, and the flashlight has no scene index. The compare would have measured the wrong lamp. The renderer now records each packed light's scene index.

At 3 m the rays cost 0 ms, and with them off the picture is byte-identical to before. The cost on an RTX 3060 is not measured.
