---
title: Soft shadows and shaped lights for a dim house
date: 2026-10-02
order: 3
summary: Contact-hardening shadows, rectangle area lights for windows, and projected cookies, plus how I found and removed their hidden shader cost.
topics: lighting
cover: /images/2026-10-02-soft-shadows-light-shapes/window-glow.jpg
---

Two things in the house looked wrong. A chair's shadow on the wall behind it was as crisp at its far edge as at the point where the chair touched the floor. And every light was a point or a cone, equally bright in every direction it reached. Real fixtures have size and shape, and much of a dim room's mood depends on them: the pale rectangle of a window, the bars of its panes on the floor, a lamp that lights the wall below it and leaves the ceiling dark.

> **In short**
>
> - **Goal:** shadows that soften with distance from the caster, and lights with a size and a shape.
> - **Approach:** percentage-closer soft shadows, a closed-form rectangle light, a table of intensity by angle, and projected textures called cookies.
> - **What worked:** a six-sample blocker search, and moving the rectangle code into separate pipelines.
> - **What did not:** the first version cost 8 to 20 percent of the scene pass everywhere, and a first moonbeam cookie was stretched across the whole floor.
> - **Result:** shadows tight at contact and loose at a distance, windows that glow, and pane shadows on the floor, for +0.03 to +0.07 ms in the hallway and +0.06 to +0.29 ms in the house.

![The nursery window with and without a rectangle light](/images/2026-10-02-soft-shadows-light-shapes/window-glow.jpg "Left: no rectangle light. Right: the window as a rectangle light, so the sill and the sash's inner faces catch its glow.")

## Why shadow edges are soft

> **Background: shadow maps.** The renderer draws the scene's depth from the light's point of view into a texture, the shadow map. Every shadowed light owns tiles of one 4096 by 4096 atlas: one tile for a spot light such as the flashlight and six for a point light, one per cube face. To shade a pixel, the shader transforms its position into the light's view and compares its distance with the stored depth. If the stored depth is smaller, something is in front and the pixel is in shadow. Comparing against a surface's own depth causes self-shadowing acne, which a bias toward the light fixes. Too much bias detaches shadows from their casters, so my bias scales with the surface's slope relative to the light and with the size of a shadow texel at that distance.

One comparison gives a hard edge that steps with the map's resolution. Percentage-closer filtering (PCF) takes several comparisons around the pixel and averages them, which turns the edge into a gradient of fixed width.

A fixed width is not what a lamp produces. A point of light makes a perfectly sharp shadow. A real lamp has size, so some parts of it can see around the edge of an object and others cannot, which leaves a gradient called the penumbra. By similar triangles its width depends on three things: the size of the light, the distance from the light to the object casting the shadow (the blocker), and the distance from the light to the surface receiving it.

![Geometry of a penumbra](/images/2026-10-02-soft-shadows-light-shapes/penumbra.svg "Rays from the top and bottom of the light graze the blocker's edge and land at different points on the receiver, and the gap between them is the penumbra.")

The penumbra is zero where blocker and receiver touch and grows as they separate. That is why a shadow is sharp at the foot of a chair and loose on the wall behind it.

## Percentage-closer soft shadows

Percentage-closer soft shadows (PCSS) add two steps before the filter:

1. **Blocker search.** The pixel looks around itself in the shadow map for texels in front of it and averages their distance from the light. If it finds none, the pixel is fully lit and the filter is skipped.
2. **Penumbra estimate.** The filter radius comes from the formula in the figure and is used for an ordinary PCF filter.

In my shader the radius is `lightRadius * (receiver - blocker) / blocker`, converted into shadow-map texels and clamped between the old fixed width and a new maximum of 8 texels. The blocker search reads six taps and the filter twelve, in a pattern rotated per pixel and per frame, so temporal anti-aliasing averages the noise away.

Every light already had a source radius, 0.15 m or 0.3 m for the larger lamps, which had only shaped highlights. It now shapes shadows as well. The flashlight is modelled as a 3 cm bulb, so its shadows stay nearly as sharp as before, which is right for a small torch.

The first version searched with 12 taps and cost up to 0.22 ms in the hallway. Six taps, rotated each frame like the filter, brought that to at most 0.08 ms with no visible noise.

![An armchair's shadow on the wall with a fixed filter and with contact hardening](/images/2026-10-02-soft-shadows-light-shapes/armchair.jpg "Left: a fixed filter. Right: contact hardening, where the shadow is tight at the chair's back and loosens as it falls away.")

The effect is subtle in this house, because the lamps are dim and most shadows land close to their casters. It matters more with brighter lights and with the area lights below.

## Rectangle area lights

A window, or any glowing panel, can now be a lit rectangle. A point light's contribution to a diffuse surface is `intensity * cos(angle) / distance^2`. A rectangle is the sum of that over every point on it. What matters is how much of the surface's view the rectangle fills, its solid angle: a coin at arm's length covers a small one, and the same coin at your nose a large one.

For a diffuse surface, the cosine-weighted solid angle of a polygon has a closed form, Lambert's polygon formula. For each edge, take the two unit vectors from the surface point to the edge's end corners, multiply the angle between them by the component of their unit cross product along the surface normal, and sum over the edges. Half the absolute value of that sum, times the panel's radiance, is the irradiance.

The shader first clips the rectangle where it dips below the surface's horizon, so a sill just under a window catches it strongly and the far wall gently. A rectangle that fills the whole sky gives pi, which a test checks, and a small distant one matches `area / d^2`. Highlights use the point on the rectangle that the reflection ray points at, a cheap approximation of specular area lighting.

## Angular profiles and cookies

A real fixture sends light in a pattern: a bare bulb lights everything, a frosted globe under a brass cap sends little upward. Photometric files record this as intensity by angle. Each light can carry a profile of 16 samples, 12 degrees apart from the light's axis, interpolated linearly. The house's globe lamps now throw less light up past their caps, so the lit patch on the wall sits lower and the ceiling stays darker.

A spot light can also project a texture, called a cookie, that multiplies its intensity. The shader intersects the direction from the light to the surface with a plane in front of the light and scales it by the cone's tangent, so the cone's edge sits at 1:

```text
p = (dot(l, right), dot(l, up)) / (dot(l, axis) * tan(outerAngle))   // -1..1 across the cone
```

The flashlight got a lens cookie. Each of the two moonlit windows got a moonbeam: a narrow spot outside the window, aimed through the opening at the floor, that projects the sash's six-over-six panes. My first try put the cookie on the existing moonlight, which sits inside the room with a 70 degree cone. The panes were stretched across the whole floor and too faint to see. A separate narrow beam with its cone fitted to the opening lands them as a patch.

![The nursery floor with a moonbeam without and with the window sash cookie](/images/2026-10-02-soft-shadows-light-shapes/moonbeam.jpg "Right: with the sash cookie, the moonlight throws pane shadows across the floorboards, dim as moonlight should be.")

Two faults showed up in testing. The beam was aimed at the floor 1 m inside the room, but its cone was sized as if it pointed at the middle of the window. Spot lights have no shadow maps, so the bottom of the cone went straight through the wall under the window while the baked light, which does trace walls, disagreed with it. The beam now points through the window's centre. And the flashlight's lens cookie dipped 42 percent at half the cone's radius, which on a wall read as a dark ring around the hotspot. It is now a smooth falloff to a spill that is 35 percent dimmer at the edge.

## Finding what the shapes cost

The first version cost 8 to 20 percent of the scene pass everywhere, even in the hallway, which has no rectangle lights. Timing experiments were too noisy to isolate the cause, so I compiled the shader offline with the Windows SDK compiler and compared register counts. The light loop had used 52 temporaries and now used 65.

> **Background: registers and occupancy.** A GPU keeps thousands of pixels in flight, so that while one waits for memory, others compute. Each pixel's shader needs registers, small fast storage for its variables, and a core has a fixed number of them. A shader that needs more registers leaves room for fewer pixels in flight, and less work hides memory delays. A few extra lines can therefore slow every pixel, including those that never execute them.

The rectangle code was most of the increase. It now lives in a second set of pipelines used only for objects with a rectangle light in their list. The default pipeline is back to 54 temporaries, and the rectangle pipeline uses 66.

## Results

Compared with the build before the light shapes, the cost is +0.03 to +0.07 ms in the hallway and +0.06 to +0.29 ms in the house, 4 to 21 percent. Most of it is in the nursery and on the landing, which gained lights, and around the frosted-globe lamps, whose profile is read for every lit pixel.

Open items:

- The viewport draws no outline for a spot's cone or a rectangle light's panel, so aim and size can only be read from the Inspector.
- Only the four lamps nearest the camera cast shadows, so the others still light through furniture.
- Cookies are not baked into the probes, and glass skips them.
