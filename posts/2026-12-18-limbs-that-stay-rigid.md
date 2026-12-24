---
title: Limbs that stay rigid and stay out of the body
date: 2026-12-18
order: 2
summary: Measuring how a skinned character's limbs stretch and clip in every clip, then fixing clipping with skin weights and small turns baked into clips.
topics: body, gameplay
cover: /images/2026-12-18-limbs-that-stay-rigid/idle-hands.jpg
---

A limb should keep its length and its volume in every movement, and it should never pass into the torso or the other leg. When a character's limbs visibly stretch, thin out or sink into the body, the picture reads as a computer model at once. I had seen all three in the new body, so I stopped adjusting by eye and measured how bad each was, in every animation clip.

The measurement showed something I had not expected. Stretching was small. Clipping was large, and a few of the worst cases were in the idle poses, where a character only stands.

> **In short**
>
> - **Goal:** no stretching, thinning or clipping of the limbs in any clip, with every number measured.
> - **Approach:** play every clip as the game does and measure the finished skin 30 times a second. Fix clipping at its two sources: skin weights at the crotch, and small outward turns baked into the clips.
> - **What worked:** a weight hold at the inner thigh, and a bisection that finds the least turn that clears the body.
> - **What did not:** the same weight hold at the armpit made the fold worse, and two ways of fixing the thigh slant each broke the jog.
> - **Result:** under 3 mm of skin inside another part in every clip, bone lengths exactly unchanged, and a standing thigh slant of 6.0° against a limit of 7°.

![Idle, before and after](/images/2026-12-18-limbs-that-stay-rigid/idle-hands.jpg "Idle at 3.7 s. Left: the fingers sink into the hips. Right: the arms are rotated outward by a few degrees and the hands hang clear.")

## What can go wrong with a limb

There are three separate things that can make a limb look wrong, and they have different causes.

- **Stretch.** The distance between two points on the limb grows. In a skinned character the bones keep their length if the clips do not scale them, so stretch can only come from how the skin follows the bones.
- **Volume change.** A bend or a twist makes the limb thinner or fatter than it should be. The [earlier post on joints](/posts/2026-12-17-bends-without-collapse/) explains why plain skinning collapses and how helper joints reduce it.
- **Clipping.** Skin of one part ends up inside skin of another: a hand in a thigh, one thigh through the other, an arm in the chest.

## Measuring first

I wrote a test that plays every clip the way the game does, with helper joints, soft tissue with its keep-out, and the corrective shapes, and measures the skin 30 times a second.

The clips do not change any bone's length. Their scales are 1 to within 4 × 10⁻⁷. The question was therefore what skinning added on top.

**Stretch** is measured by following the skin that each limb bone carries. A point on the limb should keep its place along the bone and around it, measured in the bone's own frame, with twist allowed. The 99th percentile came to 1 to 3 mm. Two parts of that are known causes: the upper arm's 2 to 2.5 mm comes from the shoulder's corrective shapes, and falls to 1.2 mm without them, and the thigh and calf in the jog reach 2 to 3 mm because the soft tissue bunches at the knee, as the fitted muscle does. Neither is a bone stretching.

**Twist joints** turn the skin about their bone and nothing else, and they hold it to 0.00 mm from the bone's line.

**Volume.** Each bend keeps 0.97 to 1.03 of its volume. The one exception is the right shoulder in the jog, which gains up to 1.116.

**Clipping** was the problem.

- In every idle clip, the hands and forearms pressed 25 to 40 mm into the hips and thighs.
- In the walk, jog and creep, the inner thighs of the jeans went through each other at the crotch by 7 to 19 mm. Those points were weighted 100 % to one thigh.
- The fold at the armpit was 4 to 10 mm.

## Fixing the thighs with skin weights

Each skin point follows up to four joints with weights. A point near the crotch that follows only one thigh moves with it entirely, so when the thighs swing past each other, it crosses the point that follows the other thigh.

The fix is a hold. Near the midline under the crotch, up to 60 % of each leg's weight moves to the hip's half joint, a helper that turns half as far as the thigh. The skin there then moves less than either thigh, and the two sides pass. The weight is taken from the leg's lightest joints first. A point therefore does not gain a fifth influence, which the engine would trim down to four, throwing away weight. With the hold, the inner thighs pass each other in a stride.

## Fixing the arms and legs by turning the clips

The idle clips needed another approach, because the hands pressed into the hips in the arm poses themselves. I made the clip clear the body. For each clip, a tool finds the least turn that keeps the legs off each other, and then the least turn that keeps each arm off the trunk and the legs. It finds it by bisection on the posed skin.

> **Background: bisection.** If a quantity falls steadily as a parameter grows, and it is below a limit at one value and above it at another, then trying the middle value tells which half holds the crossing. Repeating that narrows it down fast: 10 tries cut the interval by a factor of 1,000. Here the quantity is how deep the skin is inside another part, and the parameter is the angle of an outward turn.

![Bisection on the turn](/images/2026-12-18-limbs-that-stay-rigid/bisection.svg "A schematic of the search. Each try halves the interval, and the answer is the smallest turn at which the depth falls under the limit.")

The legs rotate outward at the hip, with the feet kept flat on the ground. The arms rotate outward about the front of the chest. The turn found is written into the clip's own keys, so it costs nothing while playing. The idle arms rotate by 3 to 8°:

| Clip | Left arm | Right arm |
|---|---|---|
| Idle | 7.5° | 3.0° |
| IdleShift | 4.6° | 5.3° |
| IdleTilt | 6.5° | 7.9° |

The walk, jog and creep needed nothing, and in the guarded stance the legs did not need to move. A second run of the tool finds nothing to do, and takes about 80 seconds.

![A stance, before and after](/images/2026-12-18-limbs-that-stay-rigid/guarded-stance.jpg "The guarded stance at 2.98 s, before (left) and after (right). The legs did not need to move in this clip.")

## What did not work

- **The same hold at the armpit.** It made the fold worse, 30 mm. The arm's skin tucked in behind the held skin, so the fold only moved. The armpit is limited to 3 to 7 mm instead of fixed.
- **A false alarm in the test.** One reported contact of 7.7 mm at the ankle was two points 34 mm apart, where one only lay behind the other's tangent plane. A point now counts as inside only if it is straight behind the nearest skin by at least half the distance between them.

## Results of the first round

| | Limit | Worst measured |
|---|---|---|
| Skin through another part | 3 mm | under 3 mm in every clip (hands 0; the gaits' legs 0.4 to 2.4 mm, where the boots brush) |
| Armpit fold (arm skin within 14 cm of the shoulder) | 8 mm, open | 3.2 to 7.0 mm (walk 7.0) |
| Stretch, 99th percentile and worst | 3 and 8 mm | under both |
| Twist joints off their bone | 0.05 mm | 0.00 mm |
| Bend volume | 0.90 to 1.10 | in range |

## A cost that showed up in the outline

The inseam hold had a side effect. The outline checks, which measure the figure against 19 ranges, posed the body in a simplified way: they moved each helper joint rigidly with its parent, and they counted only skin weighted mostly to the thigh's joints as part of the leg. The held skin then dropped out of the thigh's tape measure. I changed the checks to pose the body as the engine does. With that, two measures were over their limits: the slant of the thighs, 7.7° against 7, and the hip width, 365.1 mm against 363. The hip had been hidden by the old posing.

The cause of the slant is the hip's half joint, which turns half as far as the thigh in every direction. A standing thigh comes in about 16° from the A-pose that the body was modelled in. The inner thigh's skin, which that joint holds, lags behind and leaves the middle of the thigh slanted.

Measured over every clip, the two cases separate cleanly. Standing, the sideways swing of the thigh has under 1° of any other swing. In the walk and the jog, where one thigh passes the other, it has 12 to 18° forwards or backwards. The joint can now share one way of a swing about its own axis. It follows the thigh's swing in whole while the rest of the swing is under 2°, and goes back to half by 8°.

Two simpler ideas were tried and measured first.

- Follow the swing in whole at all times: the jog's inner thighs went 12.6 mm through each other.
- Follow the swing out to the side in whole too: with the leg taken out sideways, the pelvis's skin sank 8 mm into the thigh's, with 175 folds against 73 in the range sweep.

The result is a slant of 6.0°. The skin that the standing thigh carries moves 0.06 to 0.16 mm on its bone, against 0.47 to 1.73 mm before. Every clip still passes the limb test. For the hips, the clean lever was the seat muscle: reducing it from 0.975 to 0.925, within one standard deviation of the MRI volumes, took 2.7 mm off the hips' width and left the thighs' fullness alone. After the rebuild the hips measure 360.8 mm and all 19 outline measures pass.

## Remaining limits

- The armpit fold of 3 to 7 mm is limited and not fixed.
- The upper arm's corrective bulge is about 2 to 2.5 mm.
- The jog's knee bunching is 2 to 3 mm.
- The right shoulder's volume in the jog is 1.116, against 0.99 on the left.

A pose-driven shape for one leg passing the other would serve the inner thigh better than weights alone, because weights have to satisfy the standing pose and the stride together.
