---
title: Making the editor scriptable: a UI-free core and a tool server
date: 2026-09-28
order: 2
summary: Editing moved into a UI-free core driven by a component schema, with an MCP tool server for a live or headless editor, with undo and screenshots.
topics: editor
cover: /images/2026-09-28-scriptable-editor/live-editor-crate.jpg
---

My goal for 28 September was an editor that a person can use and that a script or an external program can use in exactly the same way. To work like that, a program must be able to look at a scene, change it, take a screenshot to see the result and undo the change if it is wrong. The standard protocol for exposing such operations as tools is the Model Context Protocol (MCP). I built an editing core that does not depend on the UI, a tool server on top of it, and fixes to the editor's input handling.

> **In short**
>
> - **Goal:** every editing action callable without the UI, with the same checks and the same undo.
> - **Approach:** a UI-free editing session, one table that describes every component field, and a tool server that reaches a running editor over a named pipe or works headlessly.
> - **What worked:** the schema table. It drives the inspector, the JSON form of an entity and the tools, and it replaced about 430 lines of hand-written inspector code.
> - **What did not:** the first reparenting moved objects in the world, and the first number-typing field appended digits instead of replacing the value.
> - **Result:** 26 tools. Edits appear live in the editor and undo with Ctrl+Z, and headless mode renders screenshots with no window.

![The editor with a crate selected and the status line reporting an edit made through the tool server](/images/2026-09-28-scriptable-editor/live-editor-crate.jpg "Live mode: the crate was created through the tool server, so it is selected, the inspector shows its transform and the status line reports an MCP edit.")

## Moving editing out of the UI

Every editing action lived in the code of the editor window, where the buttons were drawn, so only someone clicking the interface could change a scene. For a tool server each action had to be callable with no UI and give the same result.

I created `EditorSession`, which owns the scene, the undo history, the "unsaved changes" flag and the file path. Every change goes through it as one operation that is validated, clamped to safe values and recorded as one undo step: setting fields of an entity, adding or removing a component, creating an entity from a template (empty, box, point light, trigger volume, imported mesh or door), deleting or duplicating an entity with its children, reparenting, and saving and loading. It also answers questions as JSON: it describes an entity, lists entities by name or component, summarises the scene and validates it.

### One table that describes every component

The inspector needed a hand-written section for each component type, and a script would need the same knowledge in another form. C++ cannot list the fields of a struct at run time, so I wrote that knowledge once, as data.

> **Background: schema-driven editing**
>
> Reflection is the ability of a program to ask what fields a struct has, what their types are and how to read and write them. Without it, every feature that touches fields, such as an inspector or serialisation, repeats the list of fields by hand, and the copies drift apart. One answer is a single table that describes the fields, with each feature written against the table. Adding a field then means adding one line.

My `ComponentSchema` has one entry per component. Each field records a JSON key such as `intensity` or `post.exposure`, a type from a fixed set (bool, float, int, vectors, colour, text, enum, entity reference, string list), a suggested range, the allowed values for an enum, a default, a read-only flag, and a getter and setter that work on an `EntitySnapshot`, a copy of all components of one entity. Each component also has `add`, `remove` and `sanitize` functions. The sanitizer clamps values to what the engine accepts and returns notes about anything it changed. A setter does not clamp: it reports a wrong type or an unknown enum value as an error. Edits are applied to a snapshot first, so the core can validate them and record the undo step before the scene is touched.

The inspector, the JSON form of an entity and the tools all use this table. About 430 lines of inspector code became one generic field drawer, the scene's render settings went from 6 visible controls to more than 40 because the table already listed them, and every component now has Remove and Add buttons.

![The inspector, generated from the schema, showing a long list of render settings](/images/2026-09-28-scriptable-editor/schema-inspector.jpg "The inspector generated from the component schema: every render setting is editable.")

### Undo with whole-entity snapshots

The June editor stored undo as one command type per component, each with its own before and after copy ([the first editor](/posts/2026-06-15-an-editor-then-a-pause/) describes it). I replaced twelve of those types with one: a whole-entity edit holding the `EntitySnapshot` before and after. Undo restores the "before" snapshot, redo the "after" one, and consecutive related edits merge, so dragging a slider is one step. The change removed a net 435 lines.

### Two bugs in the hierarchy

Moving an entity under a new parent made it jump, and Create Child placed the new entity at double the parent's offset. Both were mistakes about spaces. A transform is stored relative to its parent, so changing the parent without changing the stored transform moves the object in the world. The fix computes the world transform first and stores `world * inverse(newParentWorld)` as the new local transform, so reparenting keeps the world position. A new child takes the parent's origin as its position.

## The tool server

The tool server is a small program that speaks MCP and exposes the editor's operations to scripts and other programs. It answers calls in one of two ways.

![An external program talks to the tool server over stdio. The server sends the call to a running editor over a named pipe, or, when no editor runs, to a headless session](/images/2026-09-28-scriptable-editor/mcp-paths.svg "The two paths: a running editor over a named pipe, or a headless session. Both use the same editing core and schema.")

> **Background: what MCP is**
>
> MCP is a protocol between a client and a server that offers tools. The messages are JSON-RPC 2.0, one JSON object per line, sent over the server process's standard input and output. After an `initialize` handshake that agrees on a protocol version, the client asks `tools/list` and gets each tool's name, description and a JSON Schema for its arguments, which lets it check a call before sending it. `tools/call` runs a tool by name. The result is a list of content blocks, text or image, and a flag that says whether the call failed. A failed tool call is a normal result with the flag set, so the caller can read the message and correct itself.

Its 26 tools cover the scene (info, load, save, validate), entities (list, get, create, delete, duplicate, reparent), components and fields (add, remove, set any fields, describe the schema), history (undo, redo, and any command-palette command by name), viewing (camera, screenshot, render timings), assets, the look settings and selection. One more tool runs the real game briefly from a chosen spawn point and returns the final frame, any warnings and the end of the log. Almost every tool is a thin layer over the editing session and the schema, so a scripted edit gets the same validation and undo as an edit from the inspector.

### Live mode and the named pipe

When the editor is running, each call goes to it. The two programs are separate processes, so they talk over a named pipe.

> **Background: named pipes**
>
> A named pipe is a Windows mechanism for communication between processes on one machine. One process creates the pipe under a name and waits, another opens that name like a file, and from then on both can read and write a stream of bytes. A pipe is local and opens no network port. Only one process can own a given name, so a second editor that tries to create the same pipe fails, which is the behaviour I want.

The editor creates the pipe and starts a background thread that accepts a client and reads one line of JSON per request. That thread never touches the scene. It places each request in a queue, and the editor's main loop runs every queued request once per frame, between frames, on the main thread. This matters because the scene is not thread-safe: if the pipe thread edited it while the UI was drawing it, the result would be a crash or a corrupt scene. Running requests between frames means tool edits can never race with the UI. The change appears in the viewport, the outliner and the inspector, the status line says an MCP edit was made, and Ctrl+Z undoes it like any other edit because it is in the same history.

### Headless mode and offscreen rendering

When no editor is running, the server loads the startup scene itself, creates an editing session and renders screenshots without a window.

> **Background: offscreen rendering**
>
> A window is needed to show an image, not to create one. Direct3D 12 can render into any texture, and the window is needed only for the swap chain, the set of back buffers the display presents. An offscreen renderer skips the swap chain: it creates its own colour target at a chosen size, draws into it, copies it to a buffer the CPU can read and encodes that as an image.

I added an offscreen mode to the renderer for this, so a headless screenshot can have any size. An offscreen frame at 720p took 1.94 ms of GPU time in a Debug build. A screenshot comes back from a tool as an image. The default is JPEG to keep the size small, and a lossless PNG is also saved. In live mode the capture is taken after post-processing and before the editor UI is drawn, so it shows only the scene, unless the call asks for the whole window.

![A plain tan box on the hallway floor between two walls, rendered headlessly](/images/2026-09-28-scriptable-editor/headless-crate.jpg "Headless, with no editor open: one call created a box, another coloured it, another aimed the camera and another returned this frame.")

The box looks flat because the lighting is still the old lighting, which the renderer work addresses.

### What I checked

Tests cover every tool's input schema, create, edit and undo by name, the error cases (missing entities, bad patches, paths with `..`, edits while the game is in play preview) and a real named-pipe round trip, including the refusal of a second server on the same pipe. I also ran live creation, field edits and screenshots in the running editor, then pressed Ctrl+Z with real keyboard input.

![The editor after Ctrl+Z pressed twice, with the crate gone and the profiler panel showing two steps available to redo](/images/2026-09-28-scriptable-editor/live-editor-ctrl-z.jpg "After Ctrl+Z twice the crate is gone: scripted edits share the undo history with manual ones, and the panel shows two steps to redo.")

In live mode a screenshot is the viewport at its current size, and only headless mode can render at a chosen resolution. The pipe serves one client at a time.

## Making the editor usable

With tool access working, I went back to the editor's own input and used the tools to check each fix in the running editor.

- **Shortcuts that fired while typing.** Typing "lamp f" into the outliner search toggled the flashlight with L and moved the camera with F. The UI now reports whether a text field, slider edit or the command palette has the keyboard, and while one does, only chords with Ctrl or Alt count as shortcuts.
- **Dropped characters.** The input state held a single typed character per frame, so fast typing lost letters. The window now keeps every character in order, backspaces included.
- **Typing exact numbers.** Ctrl+click on a slider opens it for typing. The first key replaces the shown value, Esc cancels, and a click elsewhere applies it. A first version appended digits to the current value and gave "0.420.55".
- **Clicks that belong to the editor.** Mouse buttons were read from the global mouse state, so a click in another window could register in the editor. They now come from the editor window's own messages.
- **A command palette.** Ctrl+P opens it with the filter focused. Each typed word is matched separately and results are ranked, so "view t" puts Viewport Camera: Top first, where "view top" found nothing before.

![The command palette open over the viewport, with Viewport Camera: Top highlighted first for the filter "view t"](/images/2026-09-28-scriptable-editor/palette.jpg "Ctrl+P, then 'view t': the filter is focused at once and the best match is first.")

## Results

I checked the input fixes with real mouse and keyboard input and read the results back through the tools. Typing "lamp f" in the outliner search now leaves the flashlight and the camera alone. Ctrl+click on Exposure, typing 0.55 and pressing Enter gave exactly 0.55, and Ctrl+Z restored 0.42.

The editor now works through one core that does not depend on the UI, and a script can do everything a person can do in the editor, with the same checks and the same undo.
