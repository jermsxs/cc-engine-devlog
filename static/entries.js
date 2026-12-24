// Filters the "All entries" page by words and by topic. Without JavaScript the page is the full list.
const q = document.getElementById('q');
const topic = document.getElementById('topic');
const found = document.getElementById('found');
const items = [...document.querySelectorAll('.row')];
const months = [...document.querySelectorAll('.month')];
const monthLinks = document.querySelector('.months');
let index = Object.fromEntries(items.map((r) => [r.dataset.slug, r.textContent.toLowerCase()]));

function apply() {
  const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
  let shown = 0;
  for (const r of items) {
    const text = index[r.dataset.slug] ?? '';
    const ok = (!topic.value || r.dataset.topics.split(' ').includes(topic.value)) && words.every((w) => text.includes(w));
    r.hidden = !ok;
    if (ok) shown++;
  }
  for (const m of months) m.hidden = !m.querySelector('.row:not([hidden])');
  const filtered = words.length > 0 || topic.value !== '';
  monthLinks.hidden = filtered;
  found.textContent = !filtered ? '' : shown ? `${shown} matching ${shown === 1 ? 'entry' : 'entries'}` : 'No entries match. Try a shorter word or another topic.';
  const params = new URLSearchParams();
  if (q.value.trim()) params.set('q', q.value.trim());
  if (topic.value) params.set('topic', topic.value);
  history.replaceState(null, '', `${location.pathname}${params.size ? `?${params}` : ''}${filtered ? '' : location.hash}`);
}

const start = new URLSearchParams(location.search);
q.value = start.get('q') ?? '';
topic.value = start.get('topic') ?? '';
q.addEventListener('input', apply);
topic.addEventListener('change', apply);
document.getElementById('filters').addEventListener('submit', (e) => { e.preventDefault(); apply(); });
apply();
// The full index adds each entry's section headings.
fetch('/search.json').then((r) => r.json()).then((full) => { index = full; apply(); }).catch(() => {});
