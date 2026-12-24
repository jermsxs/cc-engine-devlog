"""Makes the 16:9 card pictures in public/thumbs from the posts' own images.

    python tools/make-thumbs.py          only missing or outdated pictures
    python tools/make-thumbs.py --all    every picture

tools/thumbs.json says how to crop a post's picture. Without an entry the cover is cropped at its centre.
    image  path under public/images (default: the cover)
    grid   [columns, rows, column, row]: take one panel of a sheet
    focus  [x, y] from 0 to 1: what to keep in view (default: centre)
    zoom   1 = as wide as possible, 1.5 = closer
    top    share of the panel's height to cut off the top, for labels
"""
import glob, json, os, re, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SIZE = (640, 360)
SPEC = os.path.join(ROOT, 'tools', 'thumbs.json')


def crop(path, s, size=SIZE):
    im = Image.open(path).convert('RGB')
    if 'grid' in s:
        c, r, ci, ri = s['grid']
        w, h = im.width / c, im.height / r
        pad = 0.02 * min(w, h)
        im = im.crop(tuple(round(v) for v in (ci * w + pad, ri * h + pad, (ci + 1) * w - pad, (ri + 1) * h - pad)))
    if s.get('top'):
        im = im.crop((0, round(im.height * s['top']), im.width, im.height))
    fx, fy = s.get('focus', [0.5, 0.5])
    w = min(im.width, im.height * size[0] / size[1]) / s.get('zoom', 1)
    h = w * size[1] / size[0]
    x = max(min(im.width * fx - w / 2, im.width - w), 0)
    y = max(min(im.height * fy - h / 2, im.height - h), 0)
    im = im.resize(size, Image.LANCZOS, box=(x, y, min(x + w, im.width), min(y + h, im.height)))
    # Very dark pictures are lifted a little, because a small card has no dark surroundings to adapt to.
    hist = im.convert('L').histogram()
    mean = sum(i * n for i, n in enumerate(hist)) / sum(hist) / 255
    gamma = max(s.get('minGamma', 0.72), min(1, 0.62 + 2.4 * mean))
    return im.point([round(255 * (i / 255) ** gamma) for i in range(256)] * 3)


spec = json.load(open(SPEC, encoding='utf-8'))
os.makedirs(os.path.join(ROOT, 'public', 'thumbs'), exist_ok=True)
made, slugs = 0, set()
for f in glob.glob(os.path.join(ROOT, 'posts', '*.md')):
    slug = os.path.basename(f)[:-3]
    s = spec.get(slug, {})
    cover = re.search(r'^cover:\s*"?/images/(.*?)"?\s*$', open(f, encoding='utf-8').read(), re.M)
    src = s.get('image') or (cover and cover.group(1))
    if not src or src.endswith('.svg'):
        continue
    slugs.add(slug)
    path, out = os.path.join(ROOT, 'public', 'images', src), os.path.join(ROOT, 'public', 'thumbs', slug + '.jpg')
    if '--all' not in sys.argv and os.path.exists(out) and os.path.getmtime(out) >= max(os.path.getmtime(path), os.path.getmtime(SPEC)):
        continue
    crop(path, s).save(out, quality=82, optimize=True, progressive=True)
    made += 1
hero = spec['hero']
crop(os.path.join(ROOT, 'public', 'images', hero['image']), hero, (1120, 630)).save(os.path.join(ROOT, 'public', 'thumbs', 'hero.jpg'), quality=86, optimize=True, progressive=True)
for old in glob.glob(os.path.join(ROOT, 'public', 'thumbs', '*.jpg')):
    if os.path.basename(old)[:-4] not in slugs | {'hero'}:
        os.remove(old)
print(f'{made} thumbnails made, {len(slugs)} posts have one.')
