---
title: Scripting gameplay in C# inside a C++ engine
date: 2026-10-01
order: 1
summary: How the engine starts the .NET runtime from C++, calls across with plain function pointers, reloads scripts live, and runs the hallway scare in C#.
topics: gameplay
cover: /images/2026-10-01-csharp-scripting/scare-scripted.jpg
---

Until now every piece of gameplay in the hallway was hard-wired C++ inside the game session: the scare, the lamp flicker and the "It's locked." reaction. Changing any of them meant changing the engine and rebuilding it. That is fine for a prototype, but a game is mostly a large number of small, frequently changed decisions, such as "when the player walks in here, dim these lamps and play that sound". Those belong in a language with a short edit-and-run loop.

My rule is that C++ owns the systems (rendering, physics, doors, audio) and C# owns the gameplay. C# calls engine functions and never replaces an engine system. This post covers how the two languages meet in one process, and what it took to make scripts reloadable while the editor is open.

> **In short**
>
> - **Goal:** write gameplay in C#, with a rebuild-and-see loop of a couple of seconds, without a scripting language of my own.
> - **Approach:** the engine loads the installed .NET runtime itself and exchanges plain function pointers with it. Scripts live in an assembly that can be unloaded and replaced.
> - **What worked:** a boundary that carries only integers, floats and pointers, with no conversion code between the two sides.
> - **What did not:** the first version let a few faults cross the boundary or corrupt state, such as a saved scene file that would not load again. These were found by testing and fixed.
> - **Result:** the scare, the lamp flicker and the locked door now run as C# scripts. Fourteen scripts cost 0.007 to 0.03 ms per frame in a Debug build.

![The scripted scare](/images/2026-10-01-csharp-scripting/scare-scripted.jpg "During the scare (left) the lamps gutter and the picture darkens; after it (right) the corridor returns to normal.")

## Why not a custom scripting language

A virtual machine of my own would be a project by itself, and the demo does not need one. The .NET runtime is already installed on the machine, it has a garbage collector so scripts cannot corrupt memory, and C# has good tools. Embedding it costs a few hundred lines of host code.

## Starting .NET from C++

> **Background: how a native program starts .NET.** A normal .NET program is started by an executable that uses a small C library, `hostfxr`, to find a matching runtime, load it and call `Main`. That library has a stable, documented interface, so any native program can do the same. It calls `hostfxr_initialize_for_runtime_config` with a runtime configuration file, then asks for a delegate that can load an assembly and return a pointer to one of its static methods. The managed code runs inside the native process, and the native code receives a function pointer it can call like any C function.

My `DotNetHost` follows those steps. It looks for an installation in `DOTNET_ROOT`, in the registry and in `Program Files\dotnet`, picks the highest runtime version that is at least 8, and loads its `hostfxr.dll` with `LoadLibrary`. The engine therefore has no link-time dependency on .NET and no third-party code. Errors that `hostfxr` reports are collected through a callback, so the log says what failed. The runtime starts in about 50 ms. The .NET 8 SDK is needed only to build scripts. If the runtime or the managed assembly is missing, the engine logs that scripting is off and carries on.

## Crossing the boundary with function pointers

The usual way to call native code from C# is P/Invoke, where the runtime generates a stub that converts arguments such as strings and structures between the two memory layouts. That is convenient, but it costs time and allocations on every call and hides what crosses.

I use only *blittable* types instead: integers, floats and pointers, which look the same in both languages. C# can call a native function pointer directly, and native code can call a managed method marked `[UnmanagedCallersOnly]`. Nothing is converted, so the boundary carries only what I put on it.

![The engine hosting the .NET runtime](/images/2026-10-01-csharp-scripting/hosting.svg "One process holds both sides, and they share only function pointers and plain values.")

Both directions are tables of function pointers.

- **C++ to C#.** The managed class `Host` exposes entry points such as `LoadScripts`, `CreateInstance`, `Dispatch` and `UpdateAll`. The engine resolves each one once and keeps the pointer.
- **C# to C++.** The engine fills a `NativeApi` structure with function pointers (find an entity, set a light's intensity, play a sound, shake the camera, show a message) and passes its address to the managed side, which mirrors the structure field for field. Strings cross as a UTF-16 pointer and a length. Entities are integer ids, and 0 means none.

Three rules keep this safe:

- **Versioning.** The structure starts with a version and its own size. The managed side refuses a table it does not recognise, so a mismatched build fails to start instead of crashing at the first call.
- **No exception crosses.** An exception that escapes an `[UnmanagedCallersOnly]` method ends the process, and so does a C++ exception unwinding through managed frames. Every entry point catches everything, logs it and returns a status code, and every native callback that can throw returns a safe fallback instead.
- **Every callback accepts a stale id.** A script can keep an entity id after the entity is deleted, so each function must be safe to call with an id that is no longer valid.

## Reloading scripts while the editor runs

I wanted to rebuild scripts and see the result in a couple of seconds, without restarting the engine.

> **Background: unloading code in .NET.** The runtime cannot unload one assembly from the default context. It can unload a whole `AssemblyLoadContext` created as *collectible*. After `Unload()` is called, the garbage collector frees the assemblies once nothing refers to their types, instances or delegates. The runtime gives no notification, but a `WeakReference` to the context goes dead when the memory is released.

The scripts assembly is loaded into its own collectible context. Its DLL is read into memory and loaded from a stream, so the compiler is never blocked by a locked file. To reload, the registry destroys every script instance and timer, unloads the context and keeps a weak reference to it. It then runs the garbage collector up to eight times and checks whether the old assembly was released, so a clean reload can be told from a leak. A reload stalls the editor for about 45 ms in a Debug build.

Two details make scripts fit a single-threaded engine. An `await` in a script resumes on the engine's thread at the next update, through a synchronization context that queues continuations. Each play session gets a fresh context, so continuations from a session that has ended are dropped. And an exception in a script stops only that script: `Dispatch` returns 1 when it ran, 0 when the script is gone or stopped, and -1 when it threw, and the error goes to the Console.

## What a script looks like

A script is a class that derives from `Script`. It overrides the events it needs: `OnStart`, `OnUpdate`, `OnTriggerEnter`, `OnTriggerExit` and `OnInteract`. This one makes the bedroom door rattle:

```csharp
public class LockedDoor : Script
{
    public string Message = "It's locked.";
    public float RattleVolume = 0.95f;
    public float Shake = 0.018f;
    public float ShakeSeconds = 0.22f;

    public override void OnInteract()
    {
        if (!Self.Door.IsLocked) return;
        Audio.PlayAt("door_rattle", Self.Position + new Vector3(0.0f, 1.0f, 0.0f), RattleVolume);
        Camera.Shake(Shake, ShakeSeconds);
        if (Message.Length > 0) Hud.ShowMessage(Message);
    }
}
```

Scripts can find entities by name or tag, move them, change lights, open and lock doors, play sounds by name, shake the camera, show text, set timers and call other scripts. Public fields of simple types are saved with the scene and edited in the Inspector. The managed side lists them by reflection and receives the saved values as JSON when it creates an instance.

The hallway now runs on three scripts. `LightFlicker` is on all twelve lamps, and two of them stutter now and then. `HallwayScare` sits on the trigger in front of the closet: the nearby lamps gutter, the closest one buzzes, something knocks on the wall behind the player, the view jolts and the picture darkens for 2.2 seconds. `LockedDoor` adds the rattle, camera jerk and message to the bedroom door. I deleted the C++ versions, so without scripts the engine adds no scare at all.

One visible change came with this. The old C++ flicker ran every frame and lit the lamps at a base intensity of 2.1 to 2.5, while the editor and all my look tuning used 4.8. With the C++ flicker gone, the game matches the editor: the lamp pools are wider and auto-exposure pulls the rest of the frame down a little.

## Editing scripts in the editor

![The Inspector on the closet trigger](/images/2026-10-01-csharp-scripting/inspector-script-scare.jpg "A Script component on the closet trigger: a class picker over the built scripts, and each public field as a typed control.")

The Inspector shows the class as a picker over the built scripts and each field as a typed control: a drag for numbers, a checkbox, x/y/z fields, a colour picker and an entity picker. A changed value gets a reset button. Create C# Script writes a class from a template, attaches it and opens it in the code editor. Saving a `.cs` file rebuilds in the background in about 2 seconds, and a good build refreshes the Inspector straight away.

![A build error in the Console](/images/2026-10-01-csharp-scripting/editor-build-error.jpg "A missing semicolon shows in the Console with its file and line, and the status bar reads 'Scripts: 1 error'.")

Compiler errors appear in the Console, where a click opens the file, and Play is refused until they are fixed. The same functions are available to external programs through the editor's automation interface: list scripts, create one from source, and build, which returns each error with file and line. A program can write a script, read the error and retry. A test does exactly that with a real `dotnet build` of a script with a missing semicolon, checks that the error appears at the right line, then builds the corrected version.

## What failed before it worked

Testing the boundary, the game side and the editor found seventeen real faults. The ones that mattered:

- **Saving could break the scene file.** A Script component with no class yet was saved in a form the loader refused, and the save had already overwritten the good file. Such scripts now load, and a save writes and verifies a copy before replacing the scene.
- **A timer could freeze the game.** A timer that re-armed itself with a delay shorter than a frame looped forever inside one update. Timers now count from the next frame.
- **Play was blocked for good without the .NET SDK.** A build that could not start counted as "scripts have errors". Only a build that ran and failed blocks Play now.
- **The engine undid a key door.** A script that unlocked and opened a door from `OnInteract` had the engine's own toggle close it again. The door now reacts first and the script second.

## Results and limits

Fourteen scripts take 0.007 to 0.03 ms per frame in a Debug build. GPU time is unchanged, between 0% and -1.5% per benchmark pose at 1440p, and the benchmark runs without scripts. In the game, the frame during the scare averages about 16% darker than the frame after it.

Known limits:

- `LightFlicker` remembers a lamp's brightness from the start, so another script's change to that lamp is lost at its next flicker.
- `Time.DeltaSeconds` in trigger and interact handlers is the previous frame's value.
- The script API has no scene loading, input or animation yet.
- The baked bounce light cannot follow a lamp that a script switches off, because that needs one bake layer per lamp.
