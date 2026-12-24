---
title: Caching shaders and textures to cut startup from 9.4 s to 1.3 s
date: 2026-09-27
order: 2
summary: A Debug build took 9.4 seconds to reach its first frame. Caches for compiled shaders and prepared textures bring a warm start to about 1.3 seconds.
topics: performance, gpu
cover: /images/2026-09-27-startup-caches/after-caches.jpg
---

A Debug build of the engine took about 9.4 seconds to reach the first frame. I start the game and the editor many times a day, for every capture, every test of a visual change and every benchmark, so this was the largest delay in my work. I measured where the time went and found that most of it was spent doing the same two jobs on every launch, compiling shaders and preparing textures, although the results had not changed since the last run.

This post describes the two caches I added and the rules that keep them from ever returning a wrong result.

> **In short**
>
> - **Goal:** a start-up fast enough to launch the engine many times a day.
> - **Approach:** store compiled shader bytecode and prepared texture mip chains on disk, under a key built from every input that can change them.
> - **What worked:** a key that includes the compiler version, a hash of the source and the generator version, and entries that are verified, checked for damage and written atomically.
> - **What did not:** the first texture cache missed after every rebuild, because the build step rewrote every asset file and changed its write time.
> - **Result:** a warm start takes about 1.3 s instead of 9.4 s, and the picture is unchanged to within 2 in 255 per channel.

## What the engine did on every launch

### Shader compilation

> **Background: shader compilation**
>
> A shader is written in a high-level language, HLSL in my case, which the GPU cannot run. A compiler translates it into bytecode, and the graphics driver later translates the bytecode into the instructions of the specific GPU. The first step is done by `D3DCompile` in the Windows SDK, and its cost depends on the length and complexity of the source. My scene shader is hundreds of lines long, and each entry point is compiled separately.
>
> The result depends on a fixed set of inputs: the source text after includes are expanded, the entry point, the target profile, the compile flags and the compiler version. If all of those are the same, the output is the same, so it can be stored and reused.

The compile times in the log added up to about 4.4 seconds in a warm Debug start.

### Texture preparation

> **Background: mipmaps**
>
> When a textured surface is far away, many texels fall inside one screen pixel. If the sampler reads only the full-size image, the result shimmers as the camera moves. A mip chain is a series of copies of the texture, each half the width and height of the previous one. The GPU picks the level whose texel size matches the pixel size and, with trilinear filtering, blends two levels. The cost is memory: a 2048 by 2048 image with four 8-bit channels is 16 MiB, and the whole chain is 4/3 of that, about 21.3 MiB.
>
> How the chain is built matters. Each 2 by 2 block of texels is averaged into one. Colour textures are stored in the sRGB curve, which is not linear, so each texel is converted to linear light, averaged and converted back. A normal map holds vectors, so the vectors are averaged and not the stored values. A data texture such as roughness is averaged directly. That is why the generator takes the texture kind as an input.

The hallway uses two 2K material sets stored as PNG files, which Windows has to decode. Decoding them, converting to RGBA and building the mip chains took about 3.8 seconds on every launch. Together with the shaders, about 8.2 of the 9.4 seconds went on work whose result had not changed.

## How a cache stays correct

The idea is simple. Before doing the work, compute a key from the inputs and look for a stored result under that key. If there is one, use it. If not, do the work and store the result.

![Inputs are hashed into a key; if an entry exists and its header matches it is loaded, otherwise the result is rebuilt and written with a temporary file and a rename](/images/2026-09-27-startup-caches/cache-flow.svg "A cache lookup: anything that changes the output has to be part of the key.")

The difficulty is the key and the failure cases. A cache that returns a stale result is worse than no cache, because the error is hard to see. I follow four rules.

1. **The key contains every input that changes the output.** Leave one out, and the cache returns the output for the old value after the input changes. For this reason the compiler version is part of the shader key and the generator version is part of the texture key.
2. **The key is verified when an entry is read.** The file name is a hash of the key, but hashes can collide, so the file also stores the full key as a header and I compare it with the key I looked for. A mismatch counts as a miss.
3. **Damage counts as a miss.** The reader checks the sizes in the header against the file size, and a truncated or corrupt file is rejected and rebuilt.
4. **Writes are atomic.** An entry is written to a temporary file whose name includes the process ID, and then renamed over the final name. A rename on one volume is atomic, so a crash leaves either the old file or the new one and never half of one.

The hash is 64-bit FNV-1a, a short loop that xors each byte into the state and multiplies by a prime. It is fast and gives the same result on every run and build. It is not cryptographic, and does not need to be, because rule 2 catches collisions.

## The shader cache

A shader's key has these fields: the length of the include-expanded source, two 64-bit hashes of it (FNV-1a with two different seeds, which makes an accidental collision very unlikely), the entry point, the target profile, the compile flags and the compiler version. Because the key contains a hash of the source text, the cache follows content and not file dates. If I edit a shader, its hash changes and the next launch compiles it and stores a new entry. A shader that fails to compile is reported as an error and is not cached.

## The texture cache

The texture cache stores the prepared result, the RGBA mip chain ready to upload. An entry is used when it matches the source file's normalised path, its size in bytes, its last write time, the texture kind and the mip generator version. I chose file size and write time instead of a hash of the contents so that startup does not read every source image. The cost is a weakness that showed up immediately.

### A build step that invalidated the cache

After the first version, the texture cache missed on every launch after a rebuild, although no texture had changed. The build copied the game's asset folder next to the executable with CMake's `copy_directory`, which writes every file again on every build. Each copy gets a new write time, and since the write time is part of the key, every texture looked new. The cache only worked when I launched twice without rebuilding.

I switched to `copy_directory_if_different`, which leaves identical files alone, so their write times stay the same and the cache survives rebuilds. A key that uses metadata is only as stable as the process that touches the metadata.

## Results

On a Debug build with an RTX 4070:

| | Time to first frame |
|---|---|
| Before the caches | about 9.4 s |
| First launch with caches (fills them) | 9.7 s |
| Every later launch, game | about 1.3 s |
| Every later launch, editor | about 1.4 s |

The first launch takes 0.3 s longer than before, which I attribute to writing the entries. According to the log of each stage, the shader cache removes about 4.4 s from a warm start and the texture cache about 3.8 s.

A cache must not change the picture. I took a screenshot of the hallway before and after with the same camera and compared them pixel by pixel. The largest difference in any channel is 2 out of 255, which the random film grain accounts for.

![The hallway rendered before the caches were added](/images/2026-09-27-startup-caches/before-caches.jpg "Before: a frame with freshly compiled shaders and freshly built mip chains.")

![The hallway rendered with the caches filled](/images/2026-09-27-startup-caches/after-caches.jpg "After: shaders and textures loaded from the caches, within 2 in 255 per channel of the frame above.")

Some limits remain. I have not broken down the remaining 1.3 seconds, though the driver still turns bytecode into GPU code when pipeline states are created, and I do not cache that. Entries that are no longer used are not cleaned up. And because the texture key depends on file metadata, moving the repository to another drive or restoring files from a backup changes the write times and rebuilds the cache once, which is correct but costs one slow start.
