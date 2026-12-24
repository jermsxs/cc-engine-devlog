---
title: Cooked asset caches that cannot fill the disk
date: 2026-12-16
order: 4
summary: Why a cache without a limit grows until the drive is full, and how least-recently-used trimming and self-repair keep the engine's caches bounded.
topics: performance
cover: /images/2026-12-16-cache-limits/trim-order.svg
---

The drive on my development machine was nearly full. Of the space used, 300 GB was one folder: the Release build's cache of cooked meshes and textures. Nothing in the engine had gone wrong in the usual sense. The cache did exactly what it was built to do, and it had no rule for when to stop.

This post explains what a cooked asset is, why a cache without a limit grows, how an eviction policy works, and what happens when an entry is missing.

> **In short**
>
> - **Goal:** keep the engine's caches at a bounded size without ever making the game wrong.
> - **Approach:** each cache folder has a size limit and an age limit. Entries unused for 30 days go first, then the longest unused until the rest fits.
> - **What worked:** using a file's last-write time as "last used", and trimming as part of every write.
> - **What did not:** nothing failed, but one gap showed up: a deleted texture entry left a texture blurred until it was reloaded. It is now cooked again.
> - **Result:** limits of 3 GB for meshes, 5 GB for textures and 0.5 GB for shaders per build folder. All seven scenes load from an emptied cache and need 0.25 GB of meshes and 0.8 GB of textures.

![Cache entries sorted by last use, with the oldest deleted first](/images/2026-12-16-cache-limits/trim-order.svg "Entries are sorted by when they were last used. Old ones are deleted first; the newest always stays.")

## What cooked assets are

An artist's file is made for editing and exchange, such as a glTF mesh or a PNG texture. A GPU wants something different: vertices in the layout the shader expects, textures as a chain of smaller copies called mips, compressed in a format the hardware can read directly. Converting from one form to the other is called cooking.

Cooking is slow. A large texture has to be shrunk into mips and compressed, and doing that at every start would make the engine slow to launch. So the engine cooks once and stores the result in a cache, a folder of derived files. The next start reads the cooked file and skips the work. The cached file is only a copy. The source is the truth, and the cache can always be rebuilt from it.

Each entry's name comes from a key, a fingerprint of the source path and the settings used to cook it. The file also begins with that key, and the reader rejects a file whose key does not match or whose size is wrong, so it is cooked again.

## Why a cache without a limit grows

The engine keeps one entry per source path. That is correct for a single project, where the number of assets is fixed. It breaks when the same asset appears under many paths. While I worked on Mara's face, every trial had its own folder, with its own copy of the character. Each path got its own cooked entry, and each entry was about 145 MB. About 1,000 cooked copies of her stayed behind.

Nothing ever deleted anything. A cache that only adds entries grows with every new path it sees, and entries for paths that no longer exist stay for ever. The fix is a rule for what to remove, called an eviction policy.

## Eviction policies

An eviction policy answers one question: when the cache is too big, which entry goes first?

- **By age.** Remove anything not used for a fixed time, such as 30 days. It removes abandoned copies. It does not bound the size, because a month of heavy use can still add more than the disk holds.
- **By least recently used.** Sort the entries by when they were last used and remove from the oldest end until the total fits a size limit. This bounds the size. It assumes that what has gone unused longest is least likely to be needed next, which holds well for assets.

My caches use both. Entries unused for 30 days are removed first, whatever the total. Then, if the folder is still over its size limit, the longest unused are removed until it fits. The newest entry is never removed, so a single entry larger than the whole limit still works. The diagram above shows the order.

Both rules depend on knowing when an entry was last used. Reading the file's last-access time looks right but is not reliable on Windows, because NTFS often does not update access times. I use the last-write time instead. A cache hit sets the file's write time to now, at most once an hour per file, so reading does not mean a write on every load. The time is accurate to an hour, which is far finer than the 30-day rule needs.

## When trimming happens

Trimming runs as part of storing a new entry, so no separate cleaning job is needed. The first time a process stores into a folder it trims that folder, and after that it trims again each time a sixteenth of the folder's limit has been stored, about 190 MB of new meshes for the 3 GB mesh cache. One trim runs at a time.

Three details keep trimming from doing harm. A file that is open elsewhere is skipped. If another program, such as the editor beside the game, removes a file first, its room still counts as freed; otherwise the trimmer would delete newer entries to make space that was already free. And an entry used since the folder was read is kept, because the trimmer checks the file's time again just before deleting. Temporary files from interrupted writes, older than a day, are removed as well.

## A missing entry repairs itself

A cache whose entries can be deleted at any time must cope when one is gone. The general answer is that a miss means cooking again from the source.

Textures had a gap. A running game or editor streams textures: it first shows a small mip and reads sharper levels from the cache as they are needed. If the cached file had been deleted in the meantime, the sharper levels never arrived and the texture stayed blurred until it was loaded again. A missing entry is now cooked again from the source, so the texture becomes sharp as it would have been. This matters more now that deletion is routine and not an accident.

## Results

I deleted the 300 GB and let the engine cook what it needs. Each build folder now keeps at most 3 GB of meshes, 5 GB of textures and 0.5 GB of shaders. New tests cover the limits and the repair. All seven scenes load from the emptied cache, and together they need 0.25 GB of meshes and 0.8 GB of textures. On its first run the shader cache trimmed itself from 0.6 GB to 0.5 GB.

Her photo-matched maps are not in version control, and the game folder held the only copy, so I copied the accepted face to a separate baseline folder. A cache can be deleted safely only because its source is kept somewhere else.

One limit remains. Pictures unpacked from `.glb` files are not covered by these limits. The shipped meshes contain none, so it has no effect today.
