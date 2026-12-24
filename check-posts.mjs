// Checks posts against WRITING.md: node check-posts.mjs [part of a file name ...]
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { basename } from 'node:path';

const args = process.argv.slice(2);
const files = readdirSync('posts').filter((f) => f.endsWith('.md') && (!args.length || args.some((a) => f.includes(basename(a, '.md')))));

const WORDS = [
  [/\b(AI|LLM|Claude|ChatGPT|Copilot)\b|\bagents?\b|\bassistants?\b/, 'AI or agent wording'],
  [/\bI asked\b|\bI approved\b|\bas requested\b|\bper (my|the) request\b/i, 'request wording'],
  [/\b(an?|the|one|independent|fresh|second|later|another|final) (code )?reviews?\b|\breviewers?\b|\breviews? (found|showed|caught|said)/i, 'credits a review'],
  [/\b(the|this|my|a|side) branch(es)?\b|\bmerged\b|\bcommit(s|ted)?\b|\bnot pushed\b|\bpull request\b|\bworktree\b/i, 'version control'],
  [/\bTracks? [A-Z]{1,2}\b|\b(DP|DF|DM|DZ|DX|DQ|DW|DR|DS|DB|CU|CL|CAP|RT|SW)\d+[a-z]?\b|\bstep [A-Z]\d+\b|\b[RVWGTQOMZFHL]\d{1,2}[a-z]?\b(?!\w)/, 'plan code'],
  [/\bthe (dev )?diary\b|\b(this|that|the|work|last|next) session\b|\blate (evening|night)\b|\bmidnight\b/i, 'work-log wording'],
  [/\b\d+ of \d+ tests\b|\ball (the )?[\d,]+ (Python )?tests\b|\btest suites? pass/i, 'test-count report'],
  [/\b(the owner|the user's|my own hands|by hand and alone|single-handed)/i, 'person wording'],
  [/\bhonest(ly)?\b|\bturns? out\b|\bthe trick\b|\bthe catch\b|\bculprit\b|\bmagic\b|\bfancy\b|\bsneaky\b|\bnasty\b|under the hood|deep dive|\blet's\b|\bgame.changer\b|\bsure enough\b/i, 'banned phrase'],
  [/\bRTX 3060, which\b|\bnext I will\b|\bI will\b.*\bnext\b/i, 'forward-looking sign-off'],
];

let bad = 0;
for (const f of files) {
  const raw = readFileSync(`posts/${f}`, 'utf8').replace(/\r\n/g, '\n');
  const problems = [];
  const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) { console.log(`${f}: no front matter`); bad++; continue; }
  const meta = Object.fromEntries(m[1].split('\n').map((l) => l.match(/^(\w+):\s*(.*)$/)).filter(Boolean).map((k) => [k[1], k[2].replace(/^"(.*)"$/, '$1')]));
  const body = m[2];
  for (const k of ['title', 'date', 'summary', 'topics', 'cover']) if (!meta[k]) problems.push(`missing ${k}`);
  if (meta.title?.length > 65) problems.push(`title is ${meta.title.length} characters (max 65)`);
  if (meta.summary?.length > 150) problems.push(`summary is ${meta.summary.length} characters (max 150)`);
  const text = body.replace(/!\[([^\]]*)\]\([^\s)]+(?: "([^"]*)")?\)/g, '$1 $2').replace(/\]\([^)]*\)/g, ']');
  const words = body.replace(/!\[[^\]]*\]\([^)]*\)/g, '').split(/\s+/).filter(Boolean).length;
  if (words > 2100) problems.push(`${words} words (max 2100)`);
  if (words < 600) problems.push(`only ${words} words`);
  if (!/^> \*\*In short\*\*/m.test(body)) problems.push('no "In short" box');
  const lines = `${meta.title}\n${meta.summary}\n${text}`.replace(/```[\s\S]*?```/g, (s) => s.replace(/[^\n]/g, '')).split('\n');
  lines.forEach((line) => {
    for (const [re, why] of WORDS) { const hit = line.match(re); if (hit) problems.push(`${why}: "…${line.slice(Math.max(0, hit.index - 30), hit.index + hit[0].length + 30)}…"`); }
    if (/[a-z)]!(\s|$)/.test(line)) problems.push(`exclamation mark: "${line.slice(0, 60)}"`);
  });
  const images = [...body.matchAll(/!\[[^\]]*\]\((\/images\/[^\s)]+)/g)].map((x) => x[1]);
  if (images.length < 1 || images.length > 7) problems.push(`${images.length} images (want 2 to 6)`);
  for (const i of [...images, meta.cover].filter(Boolean)) if (!existsSync(`public${i}`)) problems.push(`missing image ${i}`);
  for (const [, slug] of body.matchAll(/\]\(\/posts\/([^/)#]+)/g)) if (!existsSync(`posts/${slug}.md`)) problems.push(`broken link to ${slug}`);
  if (problems.length) { bad++; console.log(`\n${f} (${words} words)`); for (const p of problems) console.log(`  - ${p}`); }
}
console.log(`\n${files.length - bad} of ${files.length} posts pass.`);
process.exit(bad ? 1 : 0);
