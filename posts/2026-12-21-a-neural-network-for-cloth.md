---
title: A small neural network that moves cloth, raced against classics
date: 2026-12-21
order: 5
summary: I trained a small network of my own on the GPU to move cloth points, and raced it against tuned classic solvers on scenes it had never seen.
topics: body, gpu
cover: /images/2026-12-21-a-neural-network-for-cloth/accuracy-against-time.jpg
---

For a game, the cloth solver has a few milliseconds a frame. The [exact solver](/posts/2026-12-21-an-exact-cloth-solver/) gives the right answer and takes seconds. The usual cheap alternative is a handful of quick passes that are close to the answer and often not close enough. The question I wanted to settle before building anything on top of it was whether a small neural network can do better than a classic solver given the same GPU time.

The answer is yes on average, and not for every scene. This post explains what the network does, how I trained it without recorded cloth, and what the race showed.

> **In short**
>
> - **Goal:** move cloth closer to the exact answer than a classic solver in the same time.
> - **Approach:** a small network turns the forces on each point into a move. It is trained on the GPU, with the physics itself as the score, and raced against two tuned classic solvers on 14 scenes it never trained on.
> - **What worked:** a 24-wide network. At about 2 ms a step it is 11.0 mm from the exact answer, and the best classic solver needs about 5 ms to get to the same place.
> - **What did not:** wider networks, a coarse second level, and a start-from-the-last-speed trick all failed to help.
> - **Result:** better on average, worse for a close-fitting top in a jog, and still more expensive than the game's budget allows. Cutting its cost was the next job.

![Accuracy against GPU time: the network sits below both classic solvers](/images/2026-12-21-a-neural-network-for-cloth/accuracy-against-time.jpg "Error from the exact motion against GPU time for one step, on 14 scenes the network never trained on. Lower is better.")

## What the network does

A classic pass moves each point by its own forces. A point does not know that its neighbour is being pulled hard, so a pull crosses a garment only one neighbour at a time. That is why many passes are needed.

The network is a way to get more from each pass. For every point it receives three things: the force on the point now, the force a pass ago, and its last movement. Each is divided by the scene's own scale so the numbers are comparable between a handkerchief and a skirt. The network also takes one look at the point's neighbours. It returns a direction for the point and how far moves are to go, as a change from the pass before.

![The pass loop with a network inside](/images/2026-12-21-a-neural-network-for-cloth/pass-loop.svg "Forces in, a move per point out, then a cut-back that keeps surfaces from crossing. The loop repeats for a few passes.")

Two details matter.

- **Forces are divided by each point's own stiffness.** That turns a force into a length: how far the point would move if only that force acted on it. The published network sees plain forces; when I tried plain forces, the result was far worse.
- **The cut-back comes from published work.** After each pass, any move that would carry one surface through another is divided down until it does not. The network can propose what it likes, because this step guarantees that nothing crosses.

The layout and the way of training follow the published Neural Deformable Optimizer. The code and the weights are the engine's own. I trained new ones because the published weights are marked as research-only, and a game cannot use them.

## Training with the physics as the teacher

Usually a network learns from examples of the right answer. Here there are none to record, and none are needed. The solver has an energy, the sum of costs from the previous post, and a good move reduces it. After a pass, I take the slope of the step's energy at the new positions. That slope is sent backwards through the network, and the weights change so that the next pass lands lower. This is ordinary gradient descent with the Adam optimiser. The physics is the score.

The training runs in CUDA, with no machine-learning framework. That meant writing out the network's backward pass, which a framework would derive automatically. I verified it against finite differences, which means nudging each weight a little and watching the energy, and the two agree to 1.5 %. The GPU's forces match the reference solver's to 1 part in 100,000 on every kind of scene.

Training scenes are generated at random: seven kinds, such as cloth dropped on a ball, a hanging sheet, a skirt on moving legs and two layers. The scenes step at rates around the game's, so that 120 and 480 steps a second also work. I trained four widths side by side, 160,000 passes each, in 55 minutes.

## The race

A fair comparison needs the opponent at its best, so I tuned the classic solvers first. They were a Chebyshev-accelerated solver and a conjugate-gradient solver, each with its own best settings. The test used 14 scenes and the real fabrics, none used in training. Each ran 24 steps of 1/120 s and was scored by its average distance from the exact answer.

| GPU time for a step, 4,537 points | Our network, 24 wide | Best classic solver (Chebyshev) |
|---|---|---|
| about 1.1 to 1.3 ms | 14.2 mm off (4 passes) | 15.2 mm (8 passes) |
| about 2 ms | 11.0 mm (8 passes) | 14.3 mm (12 passes) |
| 4.2 against 3.9 ms | 8.0 mm (16 passes) | 12.0 mm (24 passes) |

Read down the table. For the same time the network is closer. Read across: the classic solver needs 5.1 ms to reach the accuracy the network has at 2.1 ms.

Its cloth also behaves differently. A classic solver that has not converged lets the cloth stretch like rubber, with the worst edge ending 4 to 6 times its length. The network's ends at 1.8 to 2.2 times, and the exact answer's at 1.6. No method left a crossing at the end of any motion.

![Four scenes: the exact answer, the network and the classic solver after the same time](/images/2026-12-21-a-neural-network-for-cloth/race-on-the-bench.jpg "From top: a drop, a hanging sheet, a skirt and two layers. Each is labelled with its average distance from the exact answer.")

### On a body it had not seen

The second test used Mara's body, which the network never saw, in two plain tubes of cloth for a top and a skirt, walking and jogging for 72 steps. Network at 8 passes against the classic solver at 12:

| | Network | Classic |
|---|---|---|
| Skirt, walking | 10.1 mm | 16.9 mm |
| Close top, walking | 10.5 mm | 13.6 mm |
| Skirt, jogging | 12.7 mm | 31.8 mm |
| Close top, jogging | **19.3 mm** | 15.9 mm |

The last row is the weakness. A close top while jogging, at few passes, is where the classic solver wins.

![A top walking and jogging: exact, network and classic](/images/2026-12-21-a-neural-network-for-cloth/tops-on-a-moving-body.jpg "A tube of cloth worn on the body, shown at the last step. In the jog the network's top shows a different fold from the exact answer.")

There were other weak spots. Cloth in fast free swing, such as the dropped and the hung sheet, ends far from the exact answer with both methods. A step of 1/60 s is too long for either method: they ended 45 and 55 mm off. A step of 1/240 s is closer for both at the same passes a step, but needs twice as many steps.

## What did not work

- **Wider networks.** A width of 96 is no better than 48 and costs four times as much as 24, so I chose 24.
- **A second, coarse level.** I added patches of cloth that tell each other what they feel, so a pull would cross a garment sooner. It learned worse.
- **Starting each step from the last speed.** This helps the classic solver, which keeps it. A network trained that way was much worse, 0.90 mm off against 0.59.

## What the race caught

Two surfaces could close to a gap where single precision could no longer tell which side was which, and then they crossed. The passes now stop 0.1 mm short of contact, and this fixed it. This is the kind of bug a visual check never finds, because the crossing appears only at the instant of the step.

## Cost

On the GPU one pass over 4,537 points is 0.26 ms: forces 0.09, the cut-back 0.06, the network 0.12. Two steps of four passes in a 60 fps frame come to 2.1 ms. Finding what is near what adds about 0.64 ms per search. The whole budget for cloth was 1.5 ms. A dress-sized sheet of 10,000 points costs 0.47 ms a pass, 3.8 ms a frame and 0.94 ms a search.

This code was written to train with, not to be fast, so the cost is the starting point for the game version rather than a verdict.

## Results

- **The network wins on average.** On unseen scenes it is closer to the exact answer than the best classic solver at every time I measured.
- **It wins less on body motion.** It is better for skirts and looser cloth, and worse for a close top while jogging.
- **It is too slow as written.** The code was written to train with, and the game version had to at least halve its cost to fit the budget.
