# How posts are written

This blog is my public engineering log for the CC Horror Engine, a from-scratch C++20 / DirectX 12 survival-horror engine and editor. It is a portfolio piece. Two readers matter:

- **A recruiter or producer** who gives a post one minute. The title, the summary, the "In short" box, the headings and the pictures must tell them what was built and what it achieved.
- **An engine or graphics programmer** who reads all of it. They should learn how the technique works, why I chose it, and what the measurements said.

The sources of truth are the engine's diary in `C:\CC_Engine\Docs\DevDiary\*.md`, its screenshots in `C:\CC_Engine\Docs\Diary\`, and the engine source. All of `C:\CC_Engine` is read-only. Never invent a feature, a number, a reason or a result that the sources (or the existing post) do not support.

## Voice

An experienced engine programmer explaining their own work. First person singular ("I", "my renderer"), past tense for what was done, present tense for how things work. Calm, precise, confident, simple.

- **Explain simply.** Define every term the first time it appears, in one plain sentence. Prefer the short word. One idea per paragraph. If a sentence needs reading twice, split it.
- **Lead with the point.** Say what something is for before how it works.
- **State failures as method.** "I tried X. It failed because Y, which the measurement showed as Z. I replaced it with W." No apology and no drama.
- **Every number needs a meaning.** Not "0.93 to 0.52 ms" alone, but what was measured and why it matters. Drop numbers that no reader needs. Three telling numbers beat fifteen.
- No jokes, slang, exclamation marks, rhetorical questions, emotive praise of the work, or anthropomorphised code. Avoid: honest(ly), turns out, the trick, the catch, culprit, magic, fancy, sneaky, nasty, under the hood, deep dive, let's, finally, simply/just as filler.

## Leave the process out, keep the method in

A post is about engineering: the problem, the concept, the approach, what worked, what did not, and the result. It is not a work log. Remove or rephrase all of this:

- **Who did or asked for what.** No AI agents, assistants or models that helped with development, no "I asked", "I approved", "as requested", "a review found", "the independent review", "a second pass by…". State the finding directly: "The mips were settling too early" or "Testing showed…". Do not replace a removed credit with a new claim: never write that I did something by hand, alone or without help.
- **Version control.** No branches, merges, commits, "not pushed", "merged to master". "Before the change" and "after the change" are enough.
- **Internal plan codes.** No "Track M", "DP11b", "step G2", "V7", "R12", "the plan's item 4". Name the thing itself: "the texture streaming work".
- **The diary, sessions, time of day, and to-do bookkeeping.** No "by the late evening", "that session".
- **Test-count reports.** "103 of 103 tests pass" goes, unless a particular test is interesting as a technique; then explain the technique.
- **File, function and flag names** that a reader cannot use. Keep one when the name itself explains something, or in a code sample.

The editor has a tool server that speaks the Model Context Protocol (MCP), which lets external programs operate it. That is a feature I built. Where a post is about it, describe it as an automation interface: what it exposes, how it works, why edits are validated and undoable. Elsewhere say "the editor's tools" or "a script", or leave it out.

## Structure

```markdown
---
(front matter)
---

One or two opening paragraphs: the problem, and why it matters for the game or the picture. Concrete, no "in this post".

> **In short**
>
> - **Goal:** what I wanted, in one sentence.
> - **Approach:** the technique, in one or two sentences.
> - **What worked:** the main thing that did the job.
> - **What did not:** the main thing that failed or was dropped. (Leave this line out if nothing did.)
> - **Result:** the outcome, with the one or two numbers that matter.

(the most representative picture)

## <The concept, e.g. "How a shadow map works">
## <How I built it>
## <What did not work> (or put it inside the section it belongs to)
## Results
```

- **Concepts come first.** Explain the general idea from first principles, tied to something visible, before my version of it. Two or three concepts done properly beat six in passing. A self-contained aside goes in a `> **Background: …**` box (at most three per post). Use a diagram, a short formula explained in words, or a small table when it is clearer than prose.
- **How I built it** covers my design choices and the reasons for them, connected back to the concept.
- **What did not work** is required whenever something failed. It is often the most useful part of the post.
- **Results** says what changed on screen, what it cost, and what limits remain. End on that. No sign-off, and no "next I will…".
- Headings are plain, specific and in sentence case, so that someone who reads only the headings can follow the post. Four to eight `##` headings; `###` only when needed.
- **Length: 1,100 to 1,900 words**, 2,100 at the very most. Cut detail that does not serve the main thread; a minor fix gets one line or none. Do not pad a short post.

## Front matter

```markdown
---
title: Shadow maps for the flashlight and the nearest lamps
date: 2026-09-28
order: 4
summary: One plain sentence, at most 150 characters, that says what was built and what it is for.
topics: lighting
cover: /images/2026-09-28-shadows/flashlight-door.jpg
---
```

- `title`: at most 65 characters. Name the subject so that a stranger understands it on a card with no context: "Real-time hair: strands, physics and shadows", not "Hair tools and root bugs". Do not list three unrelated things.
- `summary`: appears on cards and in search results. No internal names.
- `date`, `order`, `topics`: do not change them on existing posts. `topics` are defined in `build.mjs`; the first is the post's home.
- Put a value in double quotes if it contains a colon followed by a space.
- `cover`: an engine picture when the post has a suitable one.

## Pictures

- Two to six per post, each on its own line as `![alt text](/images/<slug>/<file> "Caption: what to look at, in one plain sentence.")`. An image must support the paragraph next to it. Drop near-duplicates.
- Never publish a photograph of a real person, or a frame from a commercial game or film. References are mentioned only in words, as "the reference photographs" or "the visual reference", and a person in them is never named or described.
- Pictures of the character Mara must not show skin textures derived from photographs, and the character is shown clothed or as neutral clay or anatomy.
- Diagrams are small SVGs: viewBox about 720×360, background `#0b0b0b`, strokes and text `#c8c8c8` / `#8a8a84`, accent `#d9c591`, `font-family="Georgia, serif"`, text 14–16 px, no overlapping labels, valid XML, UTF-8. Their labels follow the same wording rules as the text.
