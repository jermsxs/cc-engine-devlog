---
title: Building an editor on my own immediate-mode UI library
date: 2026-06-15
order: 1
summary: The first editor: a UI library written from scratch, move/rotate/scale gizmos and command-based undo, left half-restyled when work paused on 15 June.
topics: editor
cover: /images/2026-06-15-an-editor-then-a-pause/editor-june.jpg
---

With the hallway stored as an entity scene, I needed a way to change it that was faster than editing JSON. Between 10 and 15 June I built an editor: a second executable that shares the engine's renderer and lets me select entities, move them, change their components and undo the changes. The first version was about 11,800 lines in 63 files, and the work of 15 June added about 5,800 more. It was the last work before a three-month pause.

An editor needs buttons, sliders, text fields, tree views and scrolling lists. The usual choice is a third-party UI library, but this project vendors no third-party code, so I wrote one. This post covers how it works and how the editor's undo is built.

> **In short**
>
> - **Goal:** an editor that can select, move and edit the entities of the hallway and undo every change.
> - **Approach:** an immediate-mode UI library of my own, drawn by the engine's renderer, and undo stored as before-and-after snapshots.
> - **What worked:** a UI that cannot disagree with the data, a list that only builds the rows on screen, and undo that merges a drag into one step.
> - **What did not:** the undo command type grew a new field for every component, and typed text lost letters when typing was fast.
> - **Result:** a working editor with hierarchy, inspector, gizmos and undo. Work stopped on 15 June in the middle of a restyle.

![The June editor with an outliner on the left, the corridor in the centre, an inspector on the right and tabs for Assets, Console, Validate, Profile and Mats at the bottom](/images/2026-06-15-an-editor-then-a-pause/editor-june.jpg "The editor on 15 June. The toolbar is a row of abbreviations, and the notice at the upper right is an overlay from the NVIDIA software on my machine, not part of the editor.")

## Immediate mode against retained mode

The design question was whether the UI keeps widget objects between frames.

> **Background: retained-mode and immediate-mode UI**
>
> In a retained-mode UI, which is how most desktop toolkits work, the program creates a widget object once and the toolkit stores it in a tree. The program changes the object when its data changes and registers a callback to hear about clicks. This suits fixed forms, but the application has to keep the widgets and its own data in step. A slider that shows the exposure holds a copy of it, and a change from another source has to be pushed into the slider.
>
> In an immediate-mode UI no widget objects are stored. In each frame the code that wants a button calls a function:
>
> ```cpp
> if (ui.Button(L"Save")) { SaveScene(); }
> ```
>
> The call reserves a rectangle, checks whether the mouse was released over it in this frame, records how to draw it, and returns true or false. At the end of the frame the library discards everything and the next frame asks again.

![Two columns comparing retained mode, where widget objects live in a tree, with immediate mode, where a function call per frame draws and tests each widget](/images/2026-06-15-an-editor-then-a-pause/immediate-vs-retained.svg "The same button in both models: retained mode keeps state in the widget, immediate mode keeps it in the application.")

For an editor, immediate mode fits well. The UI can never disagree with the data, because a slider reads the real exposure value in every frame. The cost is that all UI code runs every frame, so long lists need care.

## How the library works

The central class is `UI::Context`. At the start of a frame I give it the mouse and keyboard state and the window size. The application then calls widget functions such as `Button`, `Checkbox`, `SliderFloat`, `DragFloat3`, `TextInput` and `TreeNode`, plus layout calls such as `BeginPanel` and `Row`. Each widget does three things.

1. **It reserves a rectangle.** A layout cursor moves down the current panel by the row height. Each panel keeps its own cursor, content width and scroll offset.
2. **It identifies itself and tests the mouse.** The library must remember that "this slider is being dragged" from one frame to the next without keeping an object. The identity is a 64-bit hash of the label, chained with a seed that changes after every widget, so two widgets with the same label get different identifiers as long as their order is stable. A click is a press that made the widget active, followed by a release while the mouse is still over it.
3. **It records draw commands.** These are plain structs: rectangle, line, text, image, and push and pop of a clip region. Nothing is drawn yet.

At the end of the frame the renderer turns the command list into triangles on the CPU. Clipping to scroll areas happens in that step, so a scrolled panel draws nothing outside its bounds. The vertices go into one buffer per frame in flight, and the whole UI is a single draw call with a small shader. The buffer holds at most 65,536 vertices, and primitives beyond that are dropped. The font is an atlas of 256 glyphs in a 16 by 16 grid of 24 by 24 pixel cells, rasterised from Arial at startup.

### Long lists

Immediate mode would build a thousand rows every frame for an outliner with a thousand entities, although nearly all of them are off screen. A function, `CalculateVirtualListRange`, takes the item count, the row height, the scroll offset and the viewport height. It returns the first and last row to build, with a margin of four rows on each side, and the heights of two empty spacers that stand in for the rows above and below. For 1,000 entities in a 400-pixel panel with 22-pixel rows it builds 29 rows. The cost of the list depends on the size of the viewport, not on the size of the scene.

## What the editor could do

- **A scene hierarchy** with search and buttons to add, copy, delete and reparent entities.
- **An inspector** with one section per component of the selected entity, and sliders for position, rotation, scale and material values.
- **Viewport tools:** move, rotate and scale gizmos, local or world space, a grid, snapping, and perspective, top, front and side cameras.
- **Bottom tabs** for the asset browser, console, validation, performance statistics and materials. The validation panel checks the scene and reports what is wrong with it.
- **Scene saving and loading**, so a change in the editor becomes a file.

Most of the editor's behaviour can be tested without opening a window, because the models for selection, scene files, validation and command history are separate from the drawing code.

## Undo as stored commands

Undo has to restore the scene exactly. I used the command pattern: each edit is an object that knows how to apply itself and how to reverse itself.

> **Background: undo with before and after snapshots**
>
> One way to build undo is to write an inverse for every operation, so that "move by +1" is undone by "move by -1". This is easy to get wrong when an edit has side effects. A sturdier way is to record state. When a field is edited, the command stores the component as it was before and as it is after. Undo writes the "before" copy back, and redo writes the "after" copy.
>
> Two rules keep the history usable. A drag produces one small edit per frame, and pressing Ctrl+Z forty times to undo one drag would be unusable, so consecutive edits of the same thing are combined into one. And when a new edit follows an undo, the redo history no longer applies and is cleared.

In my command history a command carries an entity identifier, a kind, a label, and a before and after copy of the component. A new command combines with the previous one when the entity, kind and label are all the same. The combined command keeps the original "before" and takes the new "after". If before and after end up equal, the entry is removed. Creating or deleting an entity, or a whole subtree of children, stores a snapshot of the affected entities so that undo brings them back with their identifiers.

## What did not hold up

Two things were wrong, and I did not fix either in June.

- **Undo did not scale.** The command type had nineteen kinds and a before and after field for each component type. Every new component meant new fields, a new case in the merge check and a new case in the apply code. In September I replaced it with one generic whole-entity snapshot, described in [the post on the scriptable editor](/posts/2026-09-28-scriptable-editor/).
- **Typing lost letters.** The input state held one typed character per frame, so fast typing dropped letters, and a typed letter could also fire a keyboard shortcut.

## Results

On 15 June I stopped in the middle of a restyle. The screenshot shows it: buttons labelled with abbreviations, a tab strip at the bottom, overlapping panels and an unfinished layout. I have no record of why I stopped, so I will not give a reason. Work resumed on 27 September, which began by finishing this reskin.

At that point the project had a DirectX 12 renderer with an HDR target, one shadow map and a post-process pass, an entity scene with 14 component types saved as JSON, a glTF importer for static meshes, and an editor that mostly worked. It did not yet have the look I was after. The lighting depended on shader code written for one corridor, the hallway had no authored props, and the player was kept inside hard-coded corridor bounds instead of colliding with real geometry.
