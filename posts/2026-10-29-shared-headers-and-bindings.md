---
title: One layout for C++ and HLSL, and a check on shader bindings
date: 2026-10-29
order: 3
summary: Each constant buffer is declared once for C++ and HLSL, and all 27 root signatures are data, so every shader's bindings are checked against them.
topics: gpu
cover: /images/2026-10-29-shared-headers-and-bindings/live-shared-header.jpg
---

A renderer has two programs that must agree without talking to each other: the C++ that fills the GPU's inputs and the shaders that read them. In my engine that agreement lived in two hand-maintained places. The first was the byte layout of every constant buffer, written once in HLSL and once in C++. The second was the set of inputs each shader expects, which the C++ side had to match when it built a root signature. Both were checked by hand or by luck, and a mismatch does not stop anything from compiling. It produces a picture that is slightly wrong.

I moved each agreement into a single place, and made the second one checkable by a program.

> **In short**
>
> - **Goal:** remove the places where C++ and HLSL must be edited in step, and detect any mismatch automatically.
> - **Approach:** write each constant buffer once in a header that both languages include, describe every root signature as data, and compare each compiled shader's reflection against that data.
> - **What worked:** the root-signature descriptions rebuilt all 27 old signatures byte for byte, and the check found two real faults in code that already ran.
> - **What did not:** nothing failed. Two small gaps remain: the per-pass root-constant blocks are still plain C++ arrays, and most of the BRDF code is still mirrored in both languages.
> - **Result:** 16 shared headers, a binding check on all 70 programs at test time and on every live reload, and unchanged images and frame times.

![The hallway in the editor after the lens distortion's scale was exaggerated in a shared header](/images/2026-10-29-shared-headers-and-bindings/live-shared-header.jpg "The lens distortion's scale was exaggerated in a shared header while the editor ran. The status bar reports 4 programs and 3 pipelines reloaded in 79 ms.")

## Two copies of every constant buffer

Every constant buffer the renderer fills was declared twice: in HLSL for the shader, and in C++ for the code that writes the bytes. A constant buffer is a block of bytes that the CPU fills and the GPU reads fields out of at fixed offsets. The shader compiler decides the offsets, and the C++ code has to arrive at the same ones by its own rules.

HLSL divides memory into 16-byte rows, the size of a `float4`. A member goes in the current row if it fits entirely, and otherwise starts the next row. A `float3` followed by a `float` fits in one row. A `float3` followed by a `float2` does not, because 12 + 8 is more than 16, so the `float2` moves to the next row. Every array element starts a new row, so `float weights[4]` takes 64 bytes. C++ simply aligns each member to its own size, so the same two members land at different offsets:

```hlsl
cbuffer Example { float3 a; float2 b; }   // b at byte 16
```

```cpp
struct Example { float3 a; float2 b; };   // b at byte 12
```

![The same two members laid out by HLSL and by C++](/images/2026-10-29-shared-headers-and-bindings/packing.svg "HLSL starts b in the next 16-byte row, at byte 16. C++ places it at byte 12, so the shader reads four bytes of padding and half of b.")

Nothing reports this. Both sides compile, the GPU reads whatever sits at the offset the shader expects, and the values are wrong: a light intensity read from the middle of a position, a roughness read from padding. The picture is slightly off and not visibly broken, so the fault is hard to find. A test compared the two declarations and caught drift, but each new field still meant editing two files in step.

## One header, two languages

Each layout is now written once, in a header that both languages include. There are 16 of them, covering the frame, object, material and light data, shadow faces, decals and reflection probes, the post-processing passes, fog, rain, and the foliage visibility records.

A small prelude gives C++ the HLSL type names (`float4`, `uint4`, `float4x4`). Each member is one macro line that names the field in both languages. C++ keeps `meter` and HLSL keeps `gExposureMeter`, so no shader code had to change:

```cpp
CC_CBUFFER(ExposureConstants, ExposureCB, 0)
    CC_FIELD(float4, range, gExposureRange) // x = min EV100, y = max EV100, ...
    CC_FIELD(float4, meter, gExposureMeter) // x = adaptation, y = anchor EV100
CC_END
```

In HLSL the macros expand to a `cbuffer` at the given register. In C++ they expand to a struct, and C++ reads each header a second time with different macro definitions to produce a table of every field's HLSL name, offset and size. The layout test now checks every compiled shader's reflected offsets against these generated tables. It also covers four layouts that had no check before: rain, decal records, reflection-probe records and visibility records.

The macros are half of the safety. The other half is a rule inside constant buffers: members are `float4`, `uint4`, arrays of `float4` and `row_major float4x4`, all multiples of 16 bytes. With those types HLSL's packing and C++'s natural layout agree, so the `float3` plus `float2` case cannot arise. Structured-buffer records, which pack tightly, may place a `float3` and a `float` side by side.

The change also removed numbers I had typed twice. The visibility shader had its command buffer's layout written out as `65536 * 20 + 16` with a stride of `20`. It now reads the same constants as C++.

Small pure functions had the same problem. A function written once in HLSL and copied into C++ for tests and bakers can drift as a struct can. The GGX pieces (roughness to alpha, the widening for a light's size, the distribution and visibility terms), the Hi-Z footprint, the lens-distortion scale and the share of leaves a sun shadow keeps now live in shared headers that both languages compile. For C++, the prelude supplies the few HLSL intrinsics they call, and a shared function may call nothing else.

The live-reload watcher from [the previous post](/posts/2026-10-29-shader-registry-live-reload/) watches the headers too, and a saved header reloads exactly the programs that include it. The frame header reloads the scene and post-process shaders, and the Hi-Z header only the Hi-Z ones. The screenshot above shows the lens distortion's scale exaggerated in a shared header while the editor ran. It is the same function that a CPU test checks.

## Root signatures as data

A shader names its inputs by register: `b1` for a constant buffer, `t3` for a texture or buffer, `u0` for a read-write resource, `s0` for a sampler. It does not say where the data comes from. That is the job of the root signature, which lists the parameters the CPU binds before a draw or dispatch and the registers each one covers. A pass binds a parameter by its index in that list, so the order matters.

A root parameter has one of three kinds:

- **Root constants** are a few 32-bit values stored directly in the parameter, the fastest way to give a shader a small block of data.
- **Root descriptors** hold a GPU address for a constant buffer or a raw or structured buffer. Textures cannot be bound this way.
- **Descriptor tables** point to a run of descriptors in a descriptor heap, with a type, a count and a first register for each range. This is the general mechanism and the only one for textures.

A root signature has a budget of 64 32-bit words. A root constant costs one word, a root descriptor two and a table one. Static samplers are baked in and cost nothing. If a shader reads a register that nothing covers, the pipeline may refuse to build with an error code, or the shader may read an unbound resource and produce garbage.

The renderer had 27 root signatures, each assembled by hand in the pass that used it, about 1,000 lines of near-identical setup code. Each is now a short description in one file: its parameters in order, its static samplers and its flags. The engine builds every root signature from those descriptions. The scene pass starts like this:

```cpp
Srv(ObjectBufferRegister),                    // 0: gObjects, the draw's instances
Cbv(1, FrameBytes),                           // 1: FrameCB
Table({ Srvs(SceneShaderSrvTableCount, SceneShaderSrvRegisterStart, Append) }, Pixel), // 2: the shadow atlas
```

It has 15 parameters, 29 of the 64 words. The program registry names the root signature each program uses. To prove the change moved nothing, I dumped the 27 old root signatures as bytes before the switch, and every one rebuilt from the new descriptions was byte-identical.

## Checking bindings with reflection

A compiled shader carries a description of the resources it reads, and D3D12's reflection interface lists each one: name, kind, register, register space, the number of array slots, and for a constant buffer its size. That is enough to compare a shader with a root signature without running anything. For each compiled shader, my check reads every register it uses and compares it with the root signature that its program runs under. It reports:

- a register that no root parameter, table range or static sampler covers, or covers only for another shader stage;
- a texture or typed read-write resource on a root descriptor, which D3D12 allows for buffers only;
- a table that starts at the right register but is too short for the array;
- a constant buffer whose size differs from the C++ struct that the pass fills.

The check runs in four places: the shader test for all 70 programs, with seven shaders containing planted mistakes to prove that each kind is caught; the reload test, over every pipeline the renderer made, which also catches a pipeline built with a different root signature than its programs are registered with; debug builds, before each pipeline is created; and every live reload in the editor.

I tested the editor case by editing the post-process shader so that it read a texture at `t9`, a register the post root signature does not provide. The reload was refused and the frame stayed as it was. The status bar named the program, the root signature and the register. Before this check the same edit either failed with an error code or quietly read garbage.

![The editor after a reload refused by the binding check](/images/2026-10-29-shared-headers-and-bindings/reload-rejected.jpg "The editor after a shader edit that reads an unbound register. The reload is refused, the old shaders keep running, and the status bar at the bottom names the register.")

### What the check found

It found two real faults in code that already worked:

- The scene pass reserved 8 root constants for its per-draw block, but the shader declares only 4. The other four were zeroed every frame and never read. The block is now 4 values.
- The registry listed the screen-space reflection trace shader under the resolve pass's root signature, but its pipeline uses the one for ambient occlusion. The registry entry was wrong, and I corrected it.

With the old registry entry put back, the reload test fails and names it.

## Results

The images match the previous build in all five scenes (temporal anti-aliasing off, mean difference 0.000). The hallway and the house are bit-identical. The kitchen and the woods show a few pixels that differ by up to 17 levels out of 255, and two builds with no shader change between them show the same speckle, so it comes from rain and leaves varying from run to run.

Mean GPU milliseconds per scene stayed within noise: hallway 3.911 before the shared headers, 3.900 after them and 3.991 after the root signatures; woods 8.586, 8.607 and 8.584.

The result is that adding a constant-buffer field is a one-line edit with a generated offset check, and a shader that reads an input nothing provides is rejected before it can draw. Some duplication remains. The small root-constant blocks of individual passes are still plain C++ arrays, with their sizes checked against the shaders but their fields not shared. Most BRDF code beyond the scalar pieces (Fresnel, the sheen lobe, the environment approximation) is still mirrored, because it works on `float3` in HLSL and on one channel in C++. Most trilinear static samplers have a maximum mip level of 0, so they read only the top mip of what they sample. They have always worked that way, and as data it is now easy to see, but any change would alter images and needs its own measurement.
