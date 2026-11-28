"""Jindal catalog: cut each drawn profile (section number + weight label above a drawing) out of the
PDF pages as a small PNG, named by a hash so the mill's section number is not in the file name.
Usage: python3 jindal_library.py catalog.pdf words.html out_dir library.json"""
import sys, re, json, hashlib, subprocess, os, html
from PIL import Image, ImageOps
import numpy as np

pdf, bbox, out_dir, out_json = sys.argv[1:5]
os.makedirs(out_dir, exist_ok=True)
SEC = re.compile(r'^(?:\d{5}|S\d{4})$')
WT = re.compile(r'^(\d+\.\d+)(?:kg/m)?$')
DPI = 110
S = DPI / 72

pages = []
for m in re.finditer(r'<page width="([\d.]+)" height="([\d.]+)">(.*?)</page>', open(bbox).read(), re.S):
    words = [(float(a), float(b), float(c), float(d), html.unescape(t)) for a, b, c, d, t in re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</word>', m.group(3))]
    pages.append((float(m.group(1)), float(m.group(2)), words))

library = []
seen = set()

for pno, (W, H, words) in enumerate(pages, 1):
    if pno < 12:
        continue
    words.sort(key=lambda w: (round(w[1]), w[0]))
    # heading: the first two text lines (part, then the section name)
    lines = []
    for w in sorted(words, key=lambda w: (w[1], w[0])):
        if not lines or abs(w[1] - lines[-1][0]) > 3:
            lines.append([w[1], [w[4]]])
        else:
            lines[-1][1].append(w[4])
    part = ' '.join(lines[0][1]) if lines else ''
    group = ' '.join(lines[1][1]) if len(lines) > 1 else ''
    footer = min([w[1] for w in words if w[4] in ('Jindal', 'Cat') and w[1] > H * 0.85] or [H - 30])

    labels = []
    for i, w in enumerate(words):
        if not SEC.match(w[4]):
            continue
        same = [v for v in words if abs(v[1] - w[1]) < 3 and v[0] > w[2] and v[0] - w[2] < 260]
        same.sort(key=lambda v: v[0])
        weight = None
        for j, v in enumerate(same[:3]):
            mm = WT.match(v[4])
            if mm and ('kg/m' in v[4] or (j + 1 < len(same) and same[j + 1][4].startswith('kg/m'))):
                weight = float(mm.group(1))
                end = same[j + 1][2] if 'kg/m' not in v[4] else v[2]
                break
        if weight:
            labels.append({'sec': w[4], 'x': w[0], 'y': w[1], 'y2': max(w[3], 0), 'weight': weight})

    if not labels:
        continue

    img = None
    for L in labels:
        if L['sec'] in seen:
            continue
        right = [o['x'] for o in labels if o is not L and abs(o['y'] - L['y']) < 6 and o['x'] > L['x'] + 20]
        x0, x1 = max(L['x'] - 8, 10), (min(right) - 6) if right else W - 12
        below = [o['y'] for o in labels if o['y'] > L['y'] + 6 and o['x'] < x1 - 10 and o['x'] > x0 - 120]
        y0, y1 = L['y2'] + 1.5, (min(below) - 3) if below else footer - 3
        # Stop above any other label, weight or table header that falls inside the cell
        inside = [v[1] for v in words if x0 - 2 < v[0] < x1 and y0 + 4 < v[1] < y1 and ('kg/m' in v[4] or SEC.match(v[4]) or v[4] in ('SL.', 'Section'))]
        if inside:
            y1 = min(inside) - 3
        if x1 - x0 < 40 or y1 - y0 < 25:
            continue
        if img is None:
            base = f'/tmp/claude-0/jpg/p{pno}'
            os.makedirs('/tmp/claude-0/jpg', exist_ok=True)
            if not os.path.exists(base + '.png'):
                subprocess.run(['pdftoppm', '-f', str(pno), '-l', str(pno), '-r', str(DPI), '-gray', '-png', '-singlefile', pdf, base], check=True)
            img = Image.open(base + '.png').convert('L')
        crop = img.crop((int(x0 * S), int(y0 * S), int(x1 * S), int(y1 * S)))
        # Remove the catalog's cell frame: long straight lines across most of the crop
        # (the frame is drawn in light grey; profile outlines and hatching are near-black)
        arr = np.array(crop)
        marked = arr < 235
        for r in np.where(marked.mean(axis=1) > 0.15)[0]:
            if arr[r].min() > 110: arr[r, :] = 255
        for c in np.where(marked.mean(axis=0) > 0.15)[0]:
            if arr[:, c].min() > 110: arr[:, c] = 255
        crop = Image.fromarray(arr)
        ink = (np.array(crop) < 160).mean()
        if ink < 0.004:
            continue
        box = ImageOps.invert(crop).point(lambda v: 255 if v > 40 else 0).getbbox()
        if not box:
            continue
        pad = 6
        crop = crop.crop((max(box[0] - pad, 0), max(box[1] - pad, 0), min(box[2] + pad, crop.width), min(box[3] + pad, crop.height)))
        if crop.width < 40 or crop.height < 30:
            continue
        crop.thumbnail((520, 520))
        name = hashlib.sha1(('ms-lib-' + L['sec']).encode()).hexdigest()[:12]
        crop.quantize(colors=8).save(os.path.join(out_dir, name + '.png'), optimize=True)
        seen.add(L['sec'])
        library.append({'die': L['sec'], 'img': name, 'kgm': L['weight'], 'part': part.title(), 'group': group.title(), 'page': pno, 'w': crop.width, 'h': crop.height})

json.dump(library, open(out_json, 'w'))
print(len(library), 'profiles')
