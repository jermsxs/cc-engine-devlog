---
title: Thickness rays for light through thin skin, and a visibility check
date: 2026-12-10
order: 2
summary: Rays measure how thick Mara's ears and nose are toward a light, so backlit skin glows red as it should, and I check every traced shadow against the CUDA reference's exact visibility.
tags: renderer, shadows, materials
cover: /images/2026-12-10-thin-skin-and-exact-visibility/cover-rt4b.jpg
---

Track RT traces shadow rays against Mara's own geometry close up. The first two posts on it cover the [first rays and the floored error metric](/posts/2026-12-09-ray-traced-shadows/) and the [rays through lashes, brows and hair](/posts/2026-12-09-rays-through-lashes-and-hair/). The [denoiser post](/posts/2026-12-10-shadow-denoiser/) covers how I made them cheap. This post covers the last two steps of the plan, RT4 and RT6, which I did on 2026-12-10.

RT4 has two parts. The first is the shadow of her hair on her skin, which the rays from RT2 already handle, so nothing more was needed. The second is light that passes through thin parts of the skin: the rims of the ears, the wings of the nose, the lids. RT6 is the validation the plan promised. It adds a mode to my CUDA path-traced reference that writes the exact visibility of each light, so I can check the rays against a shadow mask directly, not only against a final colour. The work is on the branch `render/track-rt`, which is not merged and not pushed.

## Light through thin skin

### The problem

In a photograph, a bright lamp behind or beside an ear makes the ear glow orange-red. The same happens at the edge of a nostril and along the edge of a face turned away from a window. The light enters on the lit side, scatters inside the tissue, and some of it leaves on the shadowed side. My CUDA reference does this, since it is a path tracer. The engine's version took its thickness from the lamp's shadow map, and the glow it gave was weaker and less well placed than the reference's.

> **Background: transmission through skin**
>
> Skin is a turbid medium. Light that enters it is scattered many times, and absorbed as it goes, and the absorption depends on wavelength. Red light is absorbed least and blue most. After a thickness d of tissue, the fraction of light that is left is roughly exponential in d, for each colour channel (Beer-Lambert absorption), which is why light that has crossed a few millimetres of ear is red and light that has crossed a few centimetres of head is gone.
>
> A real-time renderer approximates this with one number per pixel and light: the distance the light travels through the object to reach the point. The light that arrives at a surface turned away from the lamp is then
>
> ```
> transmitted = T(d) * max(-N.L, 0) * albedo
> ```
>
> where T(d) is the transmittance through d millimetres of skin for each colour channel, N is the surface normal and L is the direction to the light. The factor max(-N.L, 0) is the cosine term for a light behind the surface. The established way to get d is Jimenez et al.'s translucency method (2010): look up the depth the shadow map stored for the light's side of the object, and subtract it from this point's depth. The difference is the thickness.

My skin shader already had the transmission term and a measured transmittance curve. The difference between this pixel's distance and the shadow map's depth was the weak part. The map stores a depth for each texel, and a thin rim is only a few millimetres across, so the depth is coarse for it. The method also needs the tile drawn with both faces of her surface (the `shadow.closeUpBothFaces` setting), which made her eyes worse. Without that setting, a lamp's light passed through nothing at all.

### How the thickness rays work

A ray measures the thickness directly. At each of her skin pixels, for each traced light, the shader casts a ray from just inside the surface toward the centre of the light. It looks for the nearest exit through her body, within a fixed reach. The distance to that exit is the thickness d toward that light. Surfaces facing the light return no value, since the term is only used on the far side.

Some choices in the implementation:

- **The light's centre, not a random point.** The shadow rays aim at a different point on the light every frame, and the denoiser averages them. The thickness is a single fixed answer each frame, so there is nothing for the denoiser to average, and the value is stable.
- **The body only.** The ray is limited to her body's instance in the acceleration structure. The glow of an ear is made of skin, not hair or lashes.
- **A small target.** The result is stored as a fraction of the reach in an RG8 texture, one channel for each traced light. The skin shader reads it and, where the rays are on, takes it in place of the shadow map's estimate. A constant that fades in with the rays does the blending.
- **The transmission term is unchanged.** The thickness goes into the same thickness-to-millimetres conversion and the same measured transmittance as before.

### The first version made things worse

I built the version above and compared it to the reference on the 13 lighting rigs. It looked better beside the reference and measured worse. The floored error (the mean error in stops, with a floor added so that leaks into pixels the reference leaves black still count) rose on four rigs, and the amount of light leaking into pixels that the reference leaves black went up by a factor of ten.

The cause was geometry. Her skin is a shell with holes in it: the eye sockets and the mouth. For a point on her cheek, the nearest exit of the ray toward a lamp was often into one of those cavities. The distance was short, so the code decided the skin was thin and passed light. But the cavity is itself dark. The light that would have entered the cavity never arrives, because the rest of her head is in the way.

The fix is a condition: the light must have a path in. A second ray starts at the exit point and continues toward the light, past her body, eyes, lashes, brows and strands. If it is blocked, there is no light to come through, and the thickness is blended toward none. Hair needed a gentler treatment than a binary hit. A ribbon of the hair proxy passes part of the light, and a hard cut drew the edge of each ribbon on her skin. The share of light that the onward ray lets through therefore blends the thickness toward none, smoothly. The neck under her hair then stays dark on the shadowed side.

Two intermediate versions show why each part is needed. With the way-in test against her body and eyes only, the body skin under the key light went from 0.371 to 0.394 floored stops, which is worse. With hair added to the test, the value went back to its earlier level.

![The engine before the thickness rays, with them, and the CUDA reference, under a side light at plus 2 EV](/images/2026-12-10-thin-skin-and-exact-visibility/rt4b-key-glow.jpg "At +2 EV under the key: the engine before (left), after the thickness rays (middle), and the CUDA reference (right). The red glow past the terminator on the nose, cheek and jaw is new, as in the reference. Nothing glows through the eye socket.")

![The difference the thickness rays make under the key light](/images/2026-12-10-thin-skin-and-exact-visibility/rt4b-key-changes.jpg "What the thickness rays changed under the key: red is lighter, blue is darker, on her skin only.")

### Results against the reference

The floored skin error, before (RT5) and after (RT4b), on the rigs where it changed:

| Rig | RT5 | RT4b |
|---|---|---|
| key | 0.464 | 0.391 |
| key, eyes close up | 0.446 | 0.341 |
| three lights | 0.431 | 0.418 |
| three lights, eyes close up | 0.415 | 0.398 |
| fill | 0.252 | 0.226 |
| portrait | 0.427 | 0.412 |

The window, torch, torch eyes, flash, window full and window eyes rigs are equal. No region is worse on any of the 13 rigs. The body skin is equal or better, and the eyes and hair are unchanged.

### Cost, and a correction

When I wrote the entry for this step, I measured the thickness rays at no measurable cost: the rays pass took the same time with them stubbed out. That was wrong. The game reads its shaders from the copy in the build folder, and those runs edited only the source tree, so every run measured the same shader. When I stubbed the build copy itself, the rays cost 0.115 ms, and the whole track 0.58 ms, which is over its 0.5 ms budget. The [open items post](/posts/2026-12-10-ray-tracing-open-items/) describes how I cut that. A reach of 15 mm instead of 3 cm, and one thickness answer for each fixed pair of pixels in the checkerboard, brought the thickness to 0.05 ms and the track to 0.52 ms. I have not decided yet whether light through thin skin is worth the 0.02 ms over budget.

## Checking the rays against exact visibility

### The problem

Until this step I compared the engine to the reference by final colour, in stops. A colour error mixes everything: the shading model, the skin scatter, the light's intensity and the shadow. When a pixel is wrong, the number does not say whether the shadow is at fault. I wanted to compare the shadows alone.

> **Background: visibility**
>
> For a point and a light, visibility is the share of the light that the point can see, from 0 (fully shadowed) to 1 (fully lit). Shading multiplies the light's contribution by it. It is a clean quantity: it depends only on geometry. A path tracer can compute it exactly, by tracing many rays from the point to the light with no other effects. Comparing an engine's shadow with that value separates shadow errors from shading errors.
>
> Two kinds of error matter. A leak is a pixel that the engine lights and the reference shadows. A false shadow is the reverse. Leaks are what the eye notices as glowing patches in the dark. False shadows look like extra dirt.

### How the mode works

I added `Mode::Visibility` to the reference renderer. For each skin or eye pixel it writes the exact share of each traced light that her own parts do not block. Her parts are the body, eyes, lashes, brows, hair cards and every fibre of the groom. The engine traces a proxy with one eighth of the strands, so the reference is the fuller truth.

It follows the engine's rules for choosing rays exactly, so that a difference is a real difference and not an artefact of different conventions:

- the same point on the light;
- the opposite point when the first is below the surface's horizon;
- 0 for a surface turned away from the light;
- the same surface offsets;
- an eye's rays skip the eyes, as they do in the engine.

A tool, `reference_compare`, has a mode called `visibility`. It renders that with the lights the engine is tracing, captures the engine's debug view 21 (the traced shadow alone, described in the denoiser post), and writes, for each light and region, the mean and mean absolute error, the error where the reference is in shadow, and the shares of leaks and false shadows. Pixels on the terminator are left out, and so are pixels out of the rays' reach, because on a terminator one ray's sample point decides the answer and the comparison measures the sampling, not the shadow. `Compare-CharacterRigs.ps1 -Visibility` runs every rig.

![The engine's traced shadow, the reference's exact visibility and the difference, under the key light](/images/2026-12-10-thin-skin-and-exact-visibility/rt6-key-visibility.jpg "RT6 under the key: the engine's traced shadow (left), the reference's exact visibility (middle), and the difference on her skin (right; red means the engine is lighter). The light's terminator is left out.")

### Results

The mean absolute error of the visibility on her skin, on a scale of 0 to 1:

| Rig | Light 1 | Light 2 | Leaks | False shadows |
|---|---|---|---|---|
| key (also three lights and portrait) | 0.064 | 0.001 | 0.0 % | 0.0 % |
| key, eyes | 0.036 | none | 0.0 % | 0.0 % |
| fill | 0.020 | none | 0.0 % | 0.0 % |
| window | 0.006 | 0.008 | 0.0 % | 0.1 % |
| flash | 0.003 | none | 0.0 % | 0.2 % |
| torch | 0.003 | none | 0.2 % | 0.0 % |
| window, eyes | 0.004 | 0.002 | 0.0 % | 0.2 % |
| torch, eyes | 0.001 | none | 0.0 % | 0.0 % |
| hallway | 0.041 | 0.063 | 1.5 % and 1.1 % | 0.3 % and 4.7 % |

Two readings follow from the table.

First, the eyes' visibility error is 0.011 under the key and 0.000 under the flash. The flash rig's eyes still had a darkest-quarter error of +1.10 stops in the colour compare. Since the shadow is right, that remainder comes from shading, not from the rays.

Second, under the key the engine is lit 0.05 more on average than the reference. The causes are the denoiser's soft edge and the light's size measured against a single sample.

The hallway rig is the one place where the rays miss. The strand proxy shadows a little more of her neck and shoulder than the real fibres do: 4.7 % false shadow for the second light. I left it, since I have not seen it show in play.

![The hallway rig's traced shadow, the exact visibility and the difference](/images/2026-12-10-thin-skin-and-exact-visibility/rt6-hallway-visibility.jpg "RT6 in the hallway, the one rig where the rays miss. In the lower right, the strand proxy shadows slightly more of her neck and shoulder than the real fibres.")

### A bug the review found

A review of the change found one fault, and I fixed it. The traced lights were identified by their index in the renderer's GPU light list, but the compare matched them as indices into the scene's lights. The two agree in my lookdev rigs. They do not agree in a scene with more than 127 lights, because the renderer keeps the nearest lights and renumbers them, and the flashlight has no scene index at all. The compare would then have measured the wrong lamp, or counted every shadow of a light the reference skipped as a false shadow. The renderer now records each packed light's scene index, which `LightSelectionTests` covers. The ray-traced lights query answers -1 for the flashlight, and a traced light that the reference cannot find is an error.

## Tests and cost

I added a visibility test to `ReferenceCompareTests`: a leak, eroded eyes, an out-of-reach pixel, and a size mismatch. I added a visibility-mode test to `GpuTests`: a panel's shadow on a floor, a non-occluder that blocks nothing, and a bad light index that must be refused. All of them pass, with the shader compile, ray tracing, descriptor layout, graphics settings, options menu, entity scene and shader reload tests.

At 3 m the rays cost 0 ms, and with them off the picture is byte-identical to before. The flicker on a 0.1 m/s dolly toward her face over 24 frames was a mean change of 0.0037 and 0.162 % of pixels reversing. That check shared the stale-shader fault described above, so the [open items post](/posts/2026-12-10-ray-tracing-open-items/) repeats it on the real shader.

## Open issues

- The cost on a 3060 is not measured.
- The structures cost 0.26 ms. Async compute would hide that, but the engine has no compute queue.
- The strand proxy over her neck in the hallway, if it shows in play.
- Next is the small learned correction for her hair's light, which is described in [a later post](/posts/2026-12-10-learned-hair-correction/).
