"""Cut each labelled profile out of Metra's combined drawings. Labels (part numbers) are read with
tesseract; the label text itself is not copied into the crop."""
import sys, json, re, glob, cv2, numpy as np, pytesseract
from PIL import Image

parts = json.load(open('custom_parts.json'))
keys = {re.sub(r'[^A-Z0-9]', '', k.split(' ')[0]): k for k in parts}
def lev(a, b):
    p = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        q = [i]
        for j, cb in enumerate(b, 1):
            q.append(min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (ca != cb)))
        p = q
    return p[-1]

DIG = str.maketrans('OQDUIL', '000011')

def canon(k):
    m = re.match(r'^([A-Z]+)(.*)$', k)
    return m.group(1) + m.group(2).translate(DIG) if m else k

def match(t, cands):
    k = canon(norm(t))
    if len(k) < 4: return None
    scored = sorted((lev(k, canon(c)), c) for c in cands)
    if scored and scored[0][0] <= (1 if len(k) < 7 else 2) and (len(scored) == 1 or scored[1][0] > scored[0][0]):
        return cands[scored[0][1]]
    return None

# Labels the OCR could not read (pixel position of the label in the source drawing)
MANUAL = {('Dock_0', 'XC-007'): (135, 320), ('Dock_0', 'XC-008'): (378, 108), ('Dock_0', 'XC-022'): (255, 833),
    ('Dock_1', 'SDS-005'): (525, 290), ('Fence_&_Handrail_1', 'XC-028'): (165, 112), ('Fence_&_Handrail_1', 'XC-154'): (290, 972),
    ('Shutter_1', 'XFSP-005'): (272, 420), ('Awning_0', 'XAWN-010'): (585, 105), ('Awning_1', 'XAWN-006'): (555, 105),
    ('Signs_0', 'ASC-002'): (690, 535), ('Window', 'CBF-001'): (245, 318), ('Window', 'CBF-002'): (245, 783)}

files = [f for f in sorted(glob.glob('imgs/*.jpeg')) if re.match(r'imgs/1[2-7]', f)]
found = {}

def norm(s):
    s = s.upper()
    return re.sub(r'[^A-Z0-9]', '', s)

for f, thr in [(f, t) for t in (170, 225) for f in files]:
    sheet = re.match(r'imgs/(\d+)', f).group(1)
    sheetkeys = {kk: v for kk, v in keys.items() if parts[v]['sheet'].startswith(sheet)}
    img = cv2.imread(f, cv2.IMREAD_GRAYSCALE)
    H, W = img.shape
    ink = (img < thr).astype(np.uint8)
    n, lab, stats, cent = cv2.connectedComponentsWithStats(ink, 8)
    # Label blocks: character-sized components merged horizontally, each read on its own
    small = np.zeros_like(ink)
    for i in range(1, n):
        x, y, w, h, a = stats[i]
        if h < 0.05 * H and w < 0.05 * W and a < 600 and a > 2:
            small[lab == i] = 1
    kw = max(24, int(max(W, H) * 0.03))
    words = []
    for vertical in (False, True):
        k = cv2.getStructuringElement(cv2.MORPH_RECT, (1, kw) if vertical else (kw, 3))
        blk = cv2.dilate(small, k)
        m2, l2, s2, _ = cv2.connectedComponentsWithStats(blk, 8)
        for j in range(1, m2):
            x, y, w, h, a = s2[j]
            if (h > w * 2.5) != vertical or max(w, h) < 25: continue
            roi = 255 - small[max(y-3,0):y+h+3, max(x-3,0):x+w+3] * 255
            roi = roi.astype(np.uint8)
            if vertical: roi = cv2.rotate(roi, cv2.ROTATE_90_CLOCKWISE)
            roi = cv2.copyMakeBorder(cv2.resize(roi, None, fx=4, fy=4, interpolation=cv2.INTER_CUBIC), 20, 20, 20, 20, cv2.BORDER_CONSTANT, value=255)
            for rot in ((0, 2) if vertical else (0,)):
                r = roi if rot == 0 else cv2.rotate(roi, cv2.ROTATE_180)
                t = pytesseract.image_to_string(r, config='--psm 7 -c tessedit_char_whitelist=ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-').strip()
                hit = match(t, sheetkeys)
                if hit: words.append((hit, x, y, w, h)); break
                elif t: print('  unread', f, t)
    seen = {}
    for (fs, hit), (mx, my) in MANUAL.items():
        if fs in f and thr == 170:
            seen[hit] = (hit, mx - 5, my - 5, 10, 10)
    for w in words:
        seen.setdefault(w[0], w)
    # text components: inside any word box
    textmask = np.zeros_like(ink)
    for hit, x, y, w, h in seen.values():
        textmask[int(y) - 2:int(y + h) + 3, int(x) - 2:int(x + w) + 3] = 1
    comps = []
    for i in range(1, n):
        x, y, w, h, a = stats[i]
        m = (lab[y:y+h, x:x+w] == i)
        if (textmask[y:y+h, x:x+w][m]).mean() > 0.6: continue  # a label character
        if max(w, h) < 0.035 * max(W, H) and a < 400: comps.append((i, x, y, w, h, 'small')); continue
        comps.append((i, x, y, w, h, 'big'))
    bigs = [c for c in comps if c[5] == 'big']
    # Profiles: big components whose boxes overlap (outer and inner outline of a tube, hatching...)
    parent = list(range(len(bigs)))
    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]; i = parent[i]
        return i
    for i, p in enumerate(bigs):
        for j in range(i):
            q = bigs[j]
            ix = min(p[1] + p[3], q[1] + q[3]) - max(p[1], q[1]); iy = min(p[2] + p[4], q[2] + q[4]) - max(p[2], q[2])
            if ix > 0 and iy > 0 and ix * iy >= 0.8 * min(p[3] * p[4], q[3] * q[4]):
                parent[find(i)] = find(j)
    groups = {}
    for i, p in enumerate(bigs):
        groups.setdefault(find(i), []).append(p)
    groups = [(min(c[1] for c in g), min(c[2] for c in g), max(c[1] + c[3] for c in g), max(c[2] + c[4] for c in g), g) for g in groups.values()]
    for hit, x, y, w, h in seen.values():
        cx, cy = x + w / 2, y + h / 2
        inside = [g for g in groups if g[0] <= cx <= g[2] and g[1] <= cy <= g[3]]
        if inside:
            grp = min(inside, key=lambda g: (g[2] - g[0]) * (g[3] - g[1]))
        else:
            def dist(g):
                dx = max(g[0] - cx, 0, cx - g[2]); dy = max(g[1] - cy, 0, cy - g[3])
                return dx * 1.5 + dy
            grp = min(groups, key=dist)
        x0, y0, x1, y1, g = grp
        keep = [c[0] for c in g]  # small marks (labels, centre lines) are left out
        main = (0, 0, 0, x1 - x0, y1 - y0)
        mask = np.isin(lab[y0:y1, x0:x1], keep)
        crop = np.where(mask, img[y0:y1, x0:x1], 255).astype(np.uint8)
        pad = 8
        crop = cv2.copyMakeBorder(crop, pad, pad, pad, pad, cv2.BORDER_CONSTANT, value=255)
        found.setdefault(hit, []).append((f, crop, main[3] * main[4]))

for hit, lst in found.items():
    f, crop, _ = max(lst, key=lambda t: t[2])
    im = Image.fromarray(crop)
    cv2.imwrite(f'crops/{re.sub(r"[^A-Za-z0-9-]", "_", hit)}.png', crop)
print(len(found), 'of', len(parts))
print('missing', sorted(set(parts) - set(found)))
