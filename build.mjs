// Builds the dev diary into static HTML in dist/.
// Posts are Markdown files in posts/ with a small front matter block; images live in public/.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, cpSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { Marked } from 'marked';

const SITE = {
  title: 'CC Engine Dev Diary',
  tagline: 'Building a survival-horror engine from scratch in C++20 and DirectX 12.',
  url: 'https://cc-engine-devlog.vercel.app',
};

// The topics posts are filed under. A post's first topic is its home.
// "start" lists the entries shown first and "face" the entry whose picture stands for the topic.
const TOPICS = [
  { id: 'lighting', face: '2026-09-28-shadows', title: 'Lighting and shadows', text: 'Lamps, sunlight, baked light, reflections and ray-traced shadows.', start: ['2026-10-03-lightmaps', '2026-10-03-clustered-lighting', '2026-12-09-ray-traced-shadows'] },
  { id: 'image', face: '2026-11-24-lens-and-bokeh', title: 'Camera and image quality', text: 'Anti-aliasing, upscaling, exposure, lenses and motion blur.', start: ['2026-11-05-temporal-upscaler', '2026-11-24-lens-and-bokeh', '2026-11-08-motion-blur'] },
  { id: 'materials', title: 'Materials and surfaces', text: 'Physically based surfaces, wear and grime, decals and texture streaming.', start: ['2026-10-02-surfaces-with-depth', '2026-10-19-re-style-materials', '2026-10-19-streaming-and-scanned-decals'] },
  { id: 'outdoors', title: 'Outdoors, foliage and weather', text: 'Woods, leaves, wind, volumetric clouds, rain and lightning.', start: ['2026-10-25-woods-at-night', '2026-10-26-a-wet-world', '2026-11-08-wind-and-swaying-shadows'] },
  { id: 'faces', face: '2026-12-11-the-measured-human', title: 'Characters: face and skin', text: 'Building a realistic face, from bone structure to pores, eyes and teeth.', start: ['2026-12-02-character-tool', '2026-12-06-one-smooth-face-solve', '2026-12-07-skin-and-eyes-solved'] },
  { id: 'hair', title: 'Characters: hair', text: 'Hair as strands: growth, physics, light and shadow.', start: ['2026-12-07-hair-engine', '2026-12-08-hair-physics-and-shadow', '2026-12-08-strands-as-curves'] },
  { id: 'body', face: '2026-12-23-clothes-that-stay-whole', title: 'Characters: body and clothing', text: 'Anatomy, deformation, and cloth simulated by a neural network.', start: ['2026-12-17-body-from-the-skeleton-out', '2026-12-21-a-neural-network-for-cloth', '2026-12-23-clothes-that-stay-whole'] },
  { id: 'gameplay', face: '2026-10-13-the-enemy', title: 'Gameplay, physics and animation', text: 'Player movement, rigid bodies, C# scripting, skeletons and an enemy.', start: ['2026-10-05-physics-carry-throw', '2026-10-01-csharp-scripting', '2026-10-12-skeletons'] },
  { id: 'performance', face: '2026-10-27-only-what-can-be-seen', title: 'Performance', text: 'Profiling, culling, caching and finding the causes of stutter.', start: ['2026-12-10-finding-the-stutter', '2026-10-27-only-what-can-be-seen', '2026-10-20-sweeps-and-machine-load'] },
  { id: 'gpu', face: '2026-10-29-shader-registry-live-reload', title: 'Shaders and GPU computing', text: 'The shader pipeline, wave operations, CUDA and small neural networks.', start: ['2026-10-28-a-shader-layer-over-dxc', '2026-12-09-cuda-reference-renderer', '2026-12-10-learned-hair-correction'] },
  { id: 'editor', title: 'Editor and tools', text: 'The scene editor, its own UI library, asset viewers and automation.', start: ['2026-09-29-a-new-editor', '2026-09-28-scriptable-editor', '2026-10-29-shader-registry-live-reload'] },
  { id: 'scenes', title: 'Scenes and assets', text: 'The hallway, the house and the asset pipeline behind them.', start: ['2026-10-01-building-a-house', '2026-10-02-furnishing-the-house', '2026-10-08-production-assets'] },
  { id: 'project', face: '2026-06-06-starting-from-scratch', title: 'Project overview', text: 'Goals, direction and what the project has taught me.', start: [] },
];
const topicById = new Map(TOPICS.map((t) => [t.id, t]));

// The entries shown first on the home page.
const HIGHLIGHTS = [
  '2026-10-25-woods-at-night',
  '2026-11-05-temporal-upscaler',
  '2026-12-07-hair-engine',
  '2026-10-20-sun-through-the-blinds',
  '2026-12-21-a-neural-network-for-cloth',
  '2026-09-29-a-new-editor',
];

const ROOT = process.cwd();
const DIST = join(ROOT, 'dist');
const warnings = [];

// --- front matter -----------------------------------------------------------

function parseTopics(value, file) {
  const topics = (value ?? '').split(',').map((t) => t.trim()).filter(Boolean);
  if (!topics.length) throw new Error(`${file}: front matter needs "topics"`);
  for (const t of topics) if (!topicById.has(t)) throw new Error(`${file}: unknown topic "${t}"`);
  return topics;
}

function parsePost(file) {
  const raw = readFileSync(join(ROOT, 'posts', file), 'utf8').replace(/\r\n/g, '\n');
  const match = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) throw new Error(`${file}: missing front matter`);
  const meta = {};
  for (const line of match[1].split('\n')) {
    const kv = line.match(/^(\w+):\s*(.*)$/);
    if (!kv) continue;
    let value = kv[2].trim();
    if (/^".*"$/.test(value) || /^'.*'$/.test(value)) value = value.slice(1, -1);
    meta[kv[1]] = value;
  }
  for (const key of ['title', 'date', 'summary']) {
    if (!meta[key]) throw new Error(`${file}: front matter needs "${key}"`);
  }
  return {
    slug: file.replace(/\.md$/, ''),
    title: meta.title,
    date: meta.date,
    summary: meta.summary,
    order: Number(meta.order ?? 0),
    topics: parseTopics(meta.topics, file),
    cover: meta.cover ?? '',
    body: match[2],
  };
}

// --- markdown ----------------------------------------------------------------

const escapeHtml = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function checkAsset(href, slug) {
  if (href.startsWith('/') && !existsSync(join(ROOT, 'public', href))) {
    warnings.push(`${slug}: missing image ${href}`);
  }
}

const plain = (md) => md.replace(/[`*_]/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
const slugify = (s) => plain(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'section';

// Parses one Markdown document. "headings" is filled with its sections, for the contents list.
function makeMarked(slug, headings = []) {
  const marked = new Marked({ gfm: true });
  const used = new Map();
  marked.use({
    renderer: {
      // A paragraph that holds only an image becomes a figure; the image title is its caption.
      paragraph(token) {
        const only = token.tokens?.length === 1 && token.tokens[0].type === 'image' ? token.tokens[0] : null;
        if (!only) return `<p>${this.parser.parseInline(token.tokens)}</p>\n`;
        checkAsset(only.href, slug);
        const caption = only.title ? `<figcaption>${escapeHtml(only.title)}</figcaption>` : '';
        return `<figure><a href="${only.href}" target="_blank" rel="noopener"><img src="${only.href}" alt="${escapeHtml(only.text)}" loading="lazy" decoding="async"></a>${caption}</figure>\n`;
      },
      heading(token) {
        const base = slugify(token.text);
        const n = used.get(base) ?? 0;
        used.set(base, n + 1);
        const id = n ? `${base}-${n + 1}` : base;
        headings.push({ depth: token.depth, id, text: plain(token.text) });
        return `<h${token.depth} id="${id}">${this.parser.parseInline(token.tokens)}</h${token.depth}>\n`;
      },
      image(token) {
        checkAsset(token.href, slug);
        return `<img src="${token.href}" alt="${escapeHtml(token.text)}" loading="lazy" decoding="async">`;
      },
      // "> **In short**" becomes the summary box, and "> **Background: ...**" a boxed explanation.
      blockquote(token) {
        const inner = this.parser.parse(token.tokens);
        if (/^<p><strong>In short/i.test(inner)) return `<section class="in-short">\n${inner}</section>\n`;
        const cls = /^<p><strong>(Background|Concept|In practice|Theory|Note|How it works)\b/i.test(inner) ? ' class="aside"' : '';
        return `<blockquote${cls}>\n${inner}</blockquote>\n`;
      },
      table(token) {
        return `<div class="table-wrap">${marked.Renderer.prototype.table.call(this, token)}</div>`;
      },
    },
  });
  return marked;
}

// --- templates ---------------------------------------------------------------

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const parts = (iso) => iso.split('-').map(Number);
const formatDate = (iso) => {
  const [y, m, d] = parts(iso);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
};
const time = (iso) => `<time datetime="${iso}">${formatDate(iso)}</time>`;
const count = (n) => `${n} ${n === 1 ? 'entry' : 'entries'}`;
const postUrl = (p) => `/posts/${p.slug}/`;
const topicUrl = (t) => `/topics/${t.id}/`;

// Cards use the prepared crop in public/thumbs (see tools/make-thumbs.py), or the cover when there is none.
function thumbnail(p) {
  const prepared = `/thumbs/${p.slug}.jpg`;
  const src = existsSync(join(ROOT, 'public', prepared)) ? prepared : p.cover;
  return `<img${src.endsWith('.svg') ? ' class="diagram"' : ''} src="${src}" alt="" width="640" height="360" loading="lazy" decoding="async">`;
}

const card = (p, heading = 'h3') => `<li class="card"><a href="${postUrl(p)}">
  ${thumbnail(p)}
  <div class="card-text">
    <p class="kicker">${escapeHtml(topicById.get(p.topics[0]).title)}</p>
    <${heading}>${escapeHtml(p.title)}</${heading}>
    <p>${escapeHtml(p.summary)}</p>
    <p class="card-date">${time(p.date)}</p>
  </div>
</a></li>`;
const cards = (list, heading) => `<ul class="cards">\n${list.map((p) => card(p, heading)).join('\n')}\n</ul>`;

const topicCard = (t, posts) => {
  const list = posts.filter((p) => p.topics.includes(t.id));
  if (!list.length) return '';
  const face = posts.find((p) => p.slug === (t.face ?? t.start[0])) ?? list[list.length - 1];
  return `<li class="topic-card"><a href="${topicUrl(t)}">
  ${thumbnail(face)}
  <div>
    <h3>${escapeHtml(t.title)}</h3>
    <p>${escapeHtml(t.text)}</p>
    <p class="card-date">${count(list.length)}</p>
  </div>
</a></li>`;
};
const topicGrid = (posts, topics = TOPICS) => `<ul class="topic-grid">\n${topics.map((t) => topicCard(t, posts)).filter(Boolean).join('\n')}\n</ul>`;

function layout({ title, description, body, path = '/', image = '', section = '', scripts = '' }) {
  const fullTitle = title ? `${title} | ${SITE.title}` : SITE.title;
  const ogImage = image && !image.endsWith('.svg') ? `${SITE.url}${image}` : '';
  const nav = [['/', 'Home', 'home'], ['/topics/', 'Topics', 'topics'], ['/entries/', 'All entries', 'entries'], ['/about/', 'About', 'about']]
    .map(([href, label, id]) => `<li><a href="${href}"${id === section ? ' aria-current="page"' : ''}>${label}</a></li>`)
    .join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(fullTitle)}</title>
<meta name="description" content="${escapeHtml(description)}">
<link rel="canonical" href="${SITE.url}${path}">
<meta property="og:title" content="${escapeHtml(title || SITE.title)}">
<meta property="og:description" content="${escapeHtml(description)}">
<meta property="og:type" content="${path.startsWith('/posts/') ? 'article' : 'website'}">
<meta property="og:url" content="${SITE.url}${path}">
${ogImage ? `<meta property="og:image" content="${ogImage}">\n<meta name="twitter:card" content="summary_large_image">` : ''}
<meta name="theme-color" content="#000000">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="alternate" type="application/rss+xml" title="${escapeHtml(SITE.title)}" href="/feed.xml">
<link rel="stylesheet" href="/style.css">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<div id="outer">
<header id="header">
  <p class="site-title"><a href="/">${escapeHtml(SITE.title)}</a></p>
  <nav aria-label="Site"><ul>${nav}</ul></nav>
  <form class="search" action="/entries/" role="search">
    <input type="search" name="q" aria-label="Search the entries" placeholder="Search entries">
    <button type="submit">Search</button>
  </form>
</header>
<main id="main">
${body}
</main>
<footer id="footer">
  <p>${escapeHtml(SITE.title)} &middot; <a href="/topics/">Topics</a> &middot; <a href="/entries/">All entries</a> &middot; <a href="/about/">About the engine</a> &middot; <a href="/feed.xml">RSS feed</a></p>
</footer>
</div>
${scripts}</body>
</html>
`;
}

function postPage(post, prev, next, posts) {
  const headings = [];
  const html = makeMarked(post.slug, headings).parse(post.body);
  post.headings = headings.map((h) => h.text);
  const home = topicById.get(post.topics[0]);
  const sections = headings.filter((h) => h.depth === 2);
  const contents = `<ol>${sections.map((h) => `<li><a href="#${h.id}">${escapeHtml(h.text)}</a></li>`).join('')}</ol>`;
  // The closest entries in the same topic that are not already the previous or next one.
  const at = posts.indexOf(post);
  const related = posts
    .filter((p) => p !== post && p !== prev && p !== next && p.topics.includes(home.id))
    .sort((a, b) => (b.topics[0] === home.id) - (a.topics[0] === home.id) || Math.abs(posts.indexOf(a) - at) - Math.abs(posts.indexOf(b) - at))
    .slice(0, 3);
  const body = `<nav class="breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a> <span>/</span> <a href="/topics/">Topics</a> <span>/</span> <a href="${topicUrl(home)}">${escapeHtml(home.title)}</a></nav>
<div class="post-layout">
<article class="post">
  <header>
    <h1>${escapeHtml(post.title)}</h1>
    <p class="post-summary">${escapeHtml(post.summary)}</p>
    <p class="post-meta">${time(post.date)} &middot; ${Math.max(1, Math.round(post.body.split(/\s+/).length / 220))} min read &middot; ${post.topics.map((t) => `<a href="${topicUrl(topicById.get(t))}">${escapeHtml(topicById.get(t).title)}</a>`).join(', ')}</p>
  </header>
  <details class="contents-inline"><summary>On this page</summary>${contents}</details>
  <div class="post-body">
${html}
  </div>
</article>
<aside class="post-side"><nav aria-label="On this page"><h2>On this page</h2>${contents}</nav></aside>
</div>
<nav class="entry-nav" aria-label="Previous and next entry">
  ${prev ? `<a class="prev" rel="prev" href="${postUrl(prev)}"><span class="label">&laquo; Previous entry</span>${escapeHtml(prev.title)}<span class="date">${formatDate(prev.date)}</span></a>` : '<span class="prev none"><span class="label">&laquo; Previous entry</span>This is the first entry.</span>'}
  ${next ? `<a class="next" rel="next" href="${postUrl(next)}"><span class="label">Next entry &raquo;</span>${escapeHtml(next.title)}<span class="date">${formatDate(next.date)}</span></a>` : '<span class="next none"><span class="label">Next entry &raquo;</span>This is the latest entry.</span>'}
</nav>
${related.length ? `<section class="block"><div class="block-head"><h2>More on ${escapeHtml(home.title.charAt(0).toLowerCase() + home.title.slice(1))}</h2><a href="${topicUrl(home)}">All on this topic</a></div>\n${cards(related)}</section>` : ''}`;
  return layout({ title: post.title, description: post.summary, body, path: postUrl(post), image: post.cover });
}

const pick = (slugs, posts) => slugs.map((s) => posts.find((p) => p.slug === s) ?? (warnings.push(`listed entry ${s} does not exist`), null)).filter(Boolean);

function homePage(posts) {
  const newest = [...posts].reverse();
  const body = `<section class="hero">
  <div class="hero-text">
    <h1>A horror engine, built from scratch</h1>
    <p>I am building a survival-horror engine and editor in C++20 and DirectX 12, aimed at the look of modern Resident Evil games. There is no existing engine underneath: the renderer, physics, animation, editor and tools are all part of the project.</p>
    <p>Each entry in this diary covers one piece of that work: the problem, the theory behind it, how I built it, and what the measurements said.</p>
    <p class="hero-links"><a class="button" href="/topics/">Browse by topic</a> <a class="button" href="/about/">About the engine</a></p>
  </div>
  <img src="/thumbs/hero.jpg" alt="A dim hallway rendered in the engine, lit by a wall lamp and a held flashlight" width="1120" height="630">
</section>
<section class="block"><div class="block-head"><h2>Highlights</h2></div>
${cards(pick(HIGHLIGHTS, posts))}</section>
<section class="block"><div class="block-head"><h2>Topics</h2><a href="/topics/">All topics</a></div>
${topicGrid(posts, TOPICS.filter((t) => t.id !== 'project'))}</section>
<section class="block"><div class="block-head"><h2>Latest entries</h2><a href="/entries/">All ${posts.length} entries</a></div>
${cards(newest.slice(0, 6))}
<p class="more">New here? <a href="${postUrl(posts[0])}">Start from the first entry</a>, from June 2026.</p></section>`;
  return layout({ title: '', description: SITE.tagline, body, image: '/thumbs/hero.jpg', section: 'home' });
}

function topicPage(t, posts) {
  const list = posts.filter((p) => p.topics.includes(t.id)).reverse();
  const start = pick(t.start, posts);
  const body = `<nav class="breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a> <span>/</span> <a href="/topics/">Topics</a></nav>
<header class="page-head"><h1>${escapeHtml(t.title)}</h1><p>${escapeHtml(t.text)}</p></header>
${start.length ? `<section class="block"><div class="block-head"><h2>Start with these</h2></div>\n${cards(start)}</section>` : ''}
<section class="block"><div class="block-head"><h2>All ${count(list.length)}, newest first</h2></div>
${rows(list)}</section>`;
  return layout({ title: t.title, description: t.text, body, path: topicUrl(t), image: start[0]?.cover, section: 'topics' });
}

function topicsPage(posts) {
  const body = `<header class="page-head"><h1>Topics</h1><p>Every entry is filed under one or more of these topics.</p></header>\n${topicGrid(posts)}`;
  return layout({ title: 'Topics', description: 'The engine diary by topic: lighting, image quality, characters, performance and more.', body, path: '/topics/', section: 'topics' });
}

// A compact list: small picture, title, summary, date and topics.
const row = (p) => `<li class="row" data-slug="${p.slug}" data-topics="${p.topics.join(' ')}"><a href="${postUrl(p)}">
  ${thumbnail(p)}
  <div><h3>${escapeHtml(p.title)}</h3><p>${escapeHtml(p.summary)}</p><p class="card-date">${time(p.date)} &middot; ${p.topics.map((t) => escapeHtml(topicById.get(t).title)).join(', ')}</p></div>
</a></li>`;
const rows = (list) => `<ul class="rows">\n${list.map(row).join('\n')}\n</ul>`;

function entriesPage(posts) {
  const months = new Map();
  for (const p of [...posts].reverse()) {
    const key = p.date.slice(0, 7);
    if (!months.has(key)) months.set(key, []);
    months.get(key).push(p);
  }
  const label = (key) => `${MONTHS[Number(key.slice(5)) - 1]} ${key.slice(0, 4)}`;
  const body = `<header class="page-head"><h1>All entries</h1><p>${posts.length} entries from ${formatDate(posts[0].date)} to ${formatDate(posts[posts.length - 1].date)}, newest first.</p></header>
<form class="filters" id="filters" role="search">
  <label>Search <input type="search" name="q" id="q" placeholder="for example: shadows, hair, stutter" autocomplete="off"></label>
  <label>Topic <select name="topic" id="topic"><option value="">All topics</option>${TOPICS.map((t) => `<option value="${t.id}">${escapeHtml(t.title)}</option>`).join('')}</select></label>
  <p id="found" role="status"></p>
</form>
<nav class="months" aria-label="Months">${[...months].map(([k, l]) => `<a href="#m${k}">${label(k)} <span>(${l.length})</span></a>`).join(' ')}</nav>
${[...months].map(([k, l]) => `<section class="block month" id="m${k}"><div class="block-head"><h2>${label(k)}</h2></div>\n${rows(l)}</section>`).join('\n')}`;
  return layout({ title: 'All entries', description: `All ${posts.length} entries of the engine diary, with search and topics.`, body, path: '/entries/', section: 'entries', scripts: '<script src="/entries.js" defer></script>\n' });
}

const searchIndex = (posts) =>
  JSON.stringify(Object.fromEntries(posts.map((p) => [p.slug, [p.title, p.summary, ...p.topics.map((t) => topicById.get(t).title), ...p.headings].join(' ').toLowerCase()])));

function aboutPage() {
  const html = makeMarked('about').parse(readFileSync(join(ROOT, 'about.md'), 'utf8'));
  const body = `<header class="page-head"><h1>About the engine</h1></header><article class="post post-body narrow">${html}</article>`;
  return layout({ title: 'About', description: 'What the CC Horror Engine is and how it is built.', body, path: '/about/', section: 'about' });
}

function feed(posts) {
  const items = [...posts]
    .reverse()
    .map(
      (p) => `<item><title>${escapeHtml(p.title)}</title><link>${SITE.url}/posts/${p.slug}/</link><guid>${SITE.url}/posts/${p.slug}/</guid><pubDate>${new Date(p.date + 'T12:00:00Z').toUTCString()}</pubDate><description>${escapeHtml(p.summary)}</description></item>`
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>${escapeHtml(SITE.title)}</title><link>${SITE.url}</link><description>${escapeHtml(SITE.tagline)}</description>
${items}
</channel></rss>
`;
}

// --- build ---------------------------------------------------------------------

const posts = readdirSync(join(ROOT, 'posts'))
  .filter((f) => f.endsWith('.md'))
  .map(parsePost)
  .sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order || a.slug.localeCompare(b.slug));

for (const p of posts) if (p.cover) checkAsset(p.cover, p.slug);

rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });
cpSync(join(ROOT, 'public'), DIST, { recursive: true });
cpSync(join(ROOT, 'static'), DIST, { recursive: true });

const write = (path, html) => {
  const dir = join(DIST, path);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), html);
};

posts.forEach((post, i) => write(`/posts/${post.slug}/`, postPage(post, posts[i - 1], posts[i + 1], posts)));
write('/', homePage(posts));
write('/entries/', entriesPage(posts));
write('/topics/', topicsPage(posts));
for (const t of TOPICS) if (posts.some((p) => p.topics.includes(t.id))) write(topicUrl(t), topicPage(t, posts));
write('/about/', aboutPage());
writeFileSync(join(DIST, 'search.json'), searchIndex(posts));
writeFileSync(join(DIST, 'feed.xml'), feed(posts));
writeFileSync(
  join(DIST, '404.html'),
  layout({ title: 'Page not found', description: 'Page not found', path: '/404', body: '<header class="page-head"><h1>Page not found</h1><p>That page does not exist. Try <a href="/topics/">the topics</a> or <a href="/entries/">all entries</a>.</p></header>' })
);

for (const w of warnings) console.warn('warning:', w);
console.log(`Built ${posts.length} posts into dist/${warnings.length ? ` with ${warnings.length} warnings` : ''}.`);
if (warnings.length && process.env.STRICT) process.exit(1);
