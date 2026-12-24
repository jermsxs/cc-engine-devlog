---
title: Why the woods' canopy flickered under TAA, and how I fixed it
date: 2026-11-01
order: 2
summary: Canopy flicker came from temporal anti-aliasing and sub-pixel wind motion. I changed the resolve, compressed the blown-out sky and cut invisible wind.
topics: image, outdoors
cover: /images/2026-11-01-canopy-flicker-and-sky/sky-after.jpg
---

Walking the woods path, I noticed that the leaves at the top of the frame were noisy and that everything around them shimmered slightly. A screenshot cannot show flicker, because flicker exists only between frames, and I could not tell by eye whether it came from lighting, shadows or something else. So I measured it, changed one thing, and measured again, in three rounds. This post follows the flicker from a still camera to its cause in the temporal anti-aliasing, then to the sky behind the leaves, and last to wind that moves leaves by less than a pixel.

> **In short**
>
> - **Goal:** remove flicker in the canopy without smearing moving leaves or softening the picture.
> - **Approach:** count pixels whose brightness reverses direction between frames, remove renderer features one at a time to find the source, then fix the temporal resolve, the sky and the wind.
> - **What worked:** dropping object motion below half a pixel per frame, a wider history clip while the image is still, local exposure on the sky, and wind detail that fades out below a pixel.
> - **What did not:** a darker sky alone, turning off fog, and most resolve tweaks made little difference by themselves.
> - **Result:** reversals looking into the canopy fell from 0.61% to under 0.2%, clipped sky from 4.8% to none, and frame-to-frame change in real play roughly halved.

![Looking up into the canopy, after](/images/2026-11-01-canopy-flicker-and-sky/sky-after.jpg "Looking up into the canopy after the changes: the sky is a cream colour and nothing is clipped.")

## Measuring flicker before changing anything

A leaf swaying in the wind changes the pixels it covers from one frame to the next, and that is correct. Flicker is a pixel that changes when nothing visible has changed. The two can be told apart by direction. A real movement changes a pixel one way over several frames: it gets brighter as a leaf leaves and then stays bright. Flicker goes up, down, and up again. Counting a pixel as a reversal when its change flips direction by more than a small threshold on two consecutive frames gives a measure that largely ignores genuine motion. Comparing it across thirds of the frame shows where it concentrates.

I used a still camera looking slightly up at the long stretch and captured 12 frames in a row. A script reports the mean luma and the reversal share for each third of the image, and a second script paints the changing pixels red. Isolating the cause meant removing parts of the renderer one at a time.

- **Mean luma was flat to 0.001**, so exposure was not pumping.
- **Freezing shader time** removes wind and grain. About 4% of pixels still changed by more than 0.03 every frame, which is the renderer's own flicker with nothing in the scene moving.
- **With temporal anti-aliasing off as well**, under 0.01% changed. Shadows and lighting are steady on their own. The flicker came from the temporal anti-aliasing.

## How TAA works, and why thin leaves defeat it

One sample per pixel gives hard, crawling edges. Temporal anti-aliasing (TAA) gets more samples by spreading them over time. Each frame the camera's projection is offset by a different sub-pixel amount, the jitter. My engine cycles through 8 positions. The resolve pass then blends the current frame into a history buffer:

`result = lerp(history, current, w)`

A small `w` such as 0.05 makes the history an average of roughly the last 20 frames, so the image converges toward a supersampled one. Three problems must be solved for this to work on a moving image. The history must be moved to where each pixel was last frame, using a per-pixel motion vector. The history can be wrong, because a surface was hidden last frame or has changed, so it is clipped into the colour range of the current frame's 3 by 3 neighbourhood and rejected if its stored depth shows it belonged to another surface. And the blend weight must be larger where things move, or moving texture smears. Each protects against ghosting and trades against stability.

A leaf narrower than a pixel breaks these assumptions. Whether a pixel's sample lands on the leaf or on the sky behind it depends on where the jitter put the sample, so the answer changes every frame although nothing moved. The neighbourhood used to clip the history changes with it, so the clip box moves every frame and drags the history along.

![One pixel under three frames of jitter](/images/2026-11-01-canopy-flicker-and-sky/jitter.svg "A thin leaf and one pixel. The sample position changes with the jitter, so the pixel alternates between leaf and sky while the leaf stays where it is.")

### Three fixes in the resolve

1. **The history clip box was too tight.** It was 1.25 standard deviations of the current 3 by 3. When a speck of sky comes and goes between leaves, that box moves every frame and pulls the history with it. It is now 2.0 deviations while the image is still and narrows to 1.25 as pixels move, since moving is where ghosting shows.
2. **The post sharpen overshot on bright specks.** It ran in linear HDR, where a sky pixel between dark leaves is many times brighter than its neighbours, so the sharpen pushed it far over and the overshoot jumped with the jitter. It now sharpens exposed, tone-weighted colour, `c / (1 + luma)`, the space the TAA already blends in.
3. **The current frame was weighted at 10%**, so each of the 8 jitter positions showed through. It is now 5% while the image is still. Moving pixels keep 35%, so walking does not smear.

Film grain mattered too. In real play it was about half of all frame-to-frame change, so I lowered the woods' grain strength from 0.04 to 0.025. Pixels changing by more than 0.03 per frame, for the top, middle and bottom thirds, fell like this:

| | Before | After |
|---|---|---|
| Time frozen (the renderer alone) | 4.0%, 3.9%, 2.7% | 1.6%, 1.7%, 0.8% |
| Real play (wind and grain) | 8.3%, 6.5%, 6.7% | 3.4%, 2.8%, 3.5% |

![Where a still frame flickers, before](/images/2026-11-01-canopy-flicker-and-sky/flicker-map-before.jpg "Time frozen, before. Red marks pixels that changed by more than 0.03 between frames, and the whole canopy glitters.")

![Where a still frame flickers, after](/images/2026-11-01-canopy-flicker-and-sky/flicker-map-after.jpg "The same view after the three fixes. What remains is mostly bright sky specks through the leaves.")

The TAA pass cost the same, 0.26 to 0.28 ms, and post-processing 0.01 ms more.

## The second round: motion vectors that follow a leaf

I still saw flicker afterwards, so I switched to counting reversals, which ignore leaves that really sway. Looking up into the canopy, 0.61% of pixels reversed. Switching features off showed that fog, local exposure, a wider clip, no clip and no depth rejection all made about the same figure. Freezing time halved it to 0.29%, and turning wind off left 0.31%. The wind was the cause, and it reached the image through the motion vectors. The flickering leaves had motion of 0.15 to 0.5 px per frame. Making the TAA ignore motion vectors gave 0.23%, and ignoring object motion under 0.5 px gave the whole gain, where ignoring it under 0.15 px gave almost none.

The reason is how TAA picks a motion vector for a pixel. It takes the motion of the nearest surface in the pixel's 3 by 3 neighbourhood, so that edges follow the object in front. A leaf smaller than a pixel therefore lends its motion to the sky pixels around it. As the leaf swayed, the sky's history slid to and fro with it and the canopy shimmered against the sky.

The resolve now drops object motion under half a pixel per frame. The camera's own motion is computed exactly for the pixel's depth from the same reprojection matrix the background already used, and is always kept. What an object adds on top counts only from 0.4 to 0.6 px per frame, with a smooth ramp, so a slow pan stays exact. A 2 degree per second pan shows no smear, with mean edge gradient going from 10.97 to 10.65, 3% softer. Two smaller changes, a lower weight for the current frame on high-contrast still pixels and a clamp of the history read to the four texels it lies between, gave only 0.61% to 0.48% on their own, but they are cheap and stay.

## The sky that clipped

About 5% of the frame clipped to white when looking up. Cutting the sky's drawn intensity from 2.5 times to 0.6 hardly helped, since the brightest 10% of pixels only went from 229 to 224, and turning fog off made no difference.

Exposure is chosen for the scene's average. Under a canopy the average is low, so the exposure is high, and a patch of open sky far brighter than the shade lands past the shoulder of the tone curve. The curve compresses highlights smoothly but can hold only so much range, and anything beyond it clips. Lowering the sky's intensity moves it only slightly in log terms. The tool that fits is local exposure. It estimates a local base luminance for each pixel in log space and moves the pixel toward the frame's key, multiplying its offset from the key by a highlight setting above the key and a shadow setting below it. A highlight setting of 0.6 compresses the bright regions toward the key without dimming the leaves or the path. I set the woods' local highlights to 0.6 and drew the sky at 0.6 too, because a dimmer sky also narrows the leaf and sky gap that flickers.

![Looking up into the canopy, before](/images/2026-11-01-canopy-flicker-and-sky/sky-before.jpg "Before: the sky and the sun through the leaves are blown to white.")

Looking up, pixels at 245 or more fell from 4.8% to 0.0%, and the brightest 10% of pixels from 229 to 199. Reversals (top, middle, bottom) fell as follows:

| View | Before | After |
|---|---|---|
| Looking up into the canopy | 0.61%, 0.53%, 0.39% | 0.18%, 0.17%, 0.15% |
| The clearing in the distance | 0.42%, 0.58%, 0.45% | 0.20%, 0.31%, 0.22% |
| Long stretch, looking slightly up | 0.53%, 0.48%, 0.34% | 0.18%, 0.27%, 0.15% |

That is lower than the renderer alone managed with time frozen. Compressing highlights makes the sun patches a little less punchy, and mean luma at one reference pose moved from 0.209 to 0.205.

## Wind you cannot see should not move

Vertex animation moves a leaf by some distance in metres, but what the eye sees is that distance divided by the size of a pixel at the leaf's depth. A flutter of 1.5 cm on a leaf close to the camera is many pixels. The same flutter on a crown 60 m away is a fraction of a pixel. Nobody can see it as movement, but it still changes which pixels the leaf's edge covers from frame to frame, and under TAA that becomes flicker. This is level of detail applied to animation: motion that cannot be resolved at the current distance carries no information and can be removed at no visual cost.

For each of the three motions (sway, branch flutter and leaf flutter), the vertex shader takes the widest swing the motion can make at full gust and divides it by the size of a pixel at that vertex's depth:

```hlsl
float WindDetail(float amplitude, float metresPerPixel)
{
    return smoothstep(1.0, 3.0, amplitude / metresPerPixel);
}
```

Under 1 px of swing the motion is not shown at all, and from 3 px it is shown in full, with a smooth ramp between. Near the player every leaf moves as before, and distant crowns move only as much as can be seen. This frame and the last use the same scale, so the motion vectors stay true.

The post sharpen also backs off now where its cross of neighbours already spans a wide range, as contrast-adaptive sharpening does. Texture stays sharp, with mean gradient going from 10.73 to 10.34 against 9.81 with no sharpen at all, but leaf edges against the sky are no longer amplified. Ambient occlusion and bounce light stay, because they cost a little flicker but carry the look.

In frozen-time captures at 1280 by 720, reversals on the long view down the path fell from 0.18%, 0.26%, 0.10% to 0.16%, 0.23%, 0.07%, and the canopy view from 0.19%, 0.17%, 0.13% to 0.19%, 0.16%, 0.12%, almost unchanged. GPU frame time moved between 0% and +0.6%, which is noise.

## Results and limits

Looking up into the canopy, reversals went from 0.61% to under 0.2%, clipped sky from 4.8% to none, and the frame-to-frame change in real play roughly halved, for at most 2.2% of total GPU time, which I count as noise. What flicker remains is mostly ambient occlusion noise and leaf edges, and sky specks seen through the canopy could improve further with a coverage-aware leaf alpha. Only the woods use the lower TAA weight, and I have not checked whether the brighter kitchen and house want the same sky treatment. A hitch of about 16 ms that looks like a shadow redraw also remains in the walk.
