# CC Engine Dev Diary

The dev diary for the CC Horror Engine, a from-scratch C++20 / DirectX 12 survival-horror engine. Live at **https://cc-engine-devlog.vercel.app**.

## How it works

- Posts are Markdown files in `posts/`, named `<date>-<slug>.md`, with a small front matter block (`title`, `date`, `order`, `summary`, `topics`, `cover`).
- Images live in `public/images/<post-slug>/`. The card pictures in `public/thumbs/` are made from them by `tools/make-thumbs.py`, with the crops in `tools/thumbs.json`.
- `build.mjs` turns the posts into static HTML in `dist/`, using `marked`. The topics, the home page highlights and each topic's suggested entries are lists at the top of that file. The theme is in `static/style.css`.
- Vercel runs `npm run build` on every push to `main` and serves `dist/`. `vercel.json` redirects old addresses.

`WRITING.md` describes the voice and structure every post follows, and `check-posts.mjs` checks the parts a script can check.

## Adding a post

1. Write `posts/<date>-<slug>.md` and put its pictures in `public/images/<date>-<slug>/`.
2. Run the checks and the build:

```bash
npm install
npm run check
python tools/make-thumbs.py
npm run build
```

3. Commit and push.
