"""Standard shapes of Metra (Canada, EAC, Profile workbooks) and Apex (text taken from the PDF catalogs).
Writes one die list in the format group_catalog.mjs reads. When a catalog's letters can be read two ways
(which side of a channel is the height, for example), the record carries both in "alts" and the grouping
step keeps the one whose calculated weight matches the catalog's weight.
Usage: python3 metra_apex.py CANADA.xlsx EAC.xlsx PROFILE.xlsx apex.txt out.json"""
import sys, re, json
import openpyxl

canada, eac, profile, apex_txt, out = sys.argv[1:6]
recs = []


def num(v):
    if isinstance(v, (int, float)):
        return float(v)
    if isinstance(v, str):
        s = v.strip().replace('"', '')
        if s.lower() == 'sharp':
            return 0.0
        try:
            return float(s)
        except ValueError:
            return None
    return None


def die_str(v):
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v).strip()


def add(maker, die, shape, alts, lbft, notes=''):
    alts = [{k: round(v, 4) for k, v in a.items() if v is not None and not (k in ('r', 'ri') and v < 1 / 32)} for a in alts]
    rec = {'maker': maker, 'die': die, 'shape': shape, 'dims': alts[0], 'notes': notes, 'lbft': lbft}
    if len(alts) > 1:
        rec['alts'] = alts
    recs.append(rec)


def channel(h, b, tw, tf, r=None, structural=False):
    """Either side may be the height; flange and web thickness may be listed in either order.
    Structural channels are deeper than wide, whatever order the catalog lists them in."""
    out = []
    sides = ((max(h, b), min(h, b)),) if structural else ((h, b), (b, h))
    for hh, bb in sides:
        for w, f in ((tw, tf), (tf, tw)):
            d = {'h': hh, 'b': bb, 'tw': w, 'tf': f, 'r': r}
            if d not in out:
                out.append(d)
    return out


# ---------- Metra Canada: French headers, imperial block then metric block ----------
CANADA = {
    '1': 'rod', '2': 'flat', '3': 'flatr', '4': 'eqangle', '5': 'angle', '6': 'angle', '7': 'channel', '8': 'channel',
    '9': 'sqtube', '10': 'sqtube', '11': 'recttube', '12': 'recttube', '13': 'roundtube'
}
wb = openpyxl.load_workbook(canada, data_only=True)
for ws in wb.worksheets[1:]:
    kind = CANADA.get(ws.title.split('-')[0].strip())
    if not kind:
        continue
    rows = [list(r) for r in ws.iter_rows(values_only=True)]
    letters = None
    for r in rows:
        if 'A' in r and ('Masse' in r):
            i0 = r.index('A')
            i1 = r.index('Masse')
            letters = {str(r[i]).strip(): i for i in range(i0, i1 + 1)}
            continue
        if letters is None or r[0] is None or not isinstance(r[letters['Masse']], (int, float)):
            continue
        die = die_str(r[0])
        v = {k: num(r[i]) for k, i in letters.items()}
        lb = v['Masse']
        if kind == 'rod':
            add('metra-canada', die, 'roundbar', [{'d': v['A']}], lb)
        elif kind == 'flat':
            add('metra-canada', die, 'flat', [{'w': v['B'], 't': v['A']}], lb)
        elif kind == 'flatr':
            add('metra-canada', die, 'flat', [{'w': v['B'], 't': v['A'], 'r': v['R']}], lb)
        elif kind == 'eqangle':
            add('metra-canada', die, 'angle', [{'a': v['A'], 'b': v['A'], 't': v['B']}], lb)
        elif kind == 'angle':
            add('metra-canada', die, 'angle', [{'a': v['A'], 'b': v['B'], 't': v['T'], 'r': v.get('R')}], lb)
        elif kind == 'channel':
            if 'T1' in v:
                add('metra-canada', die, 'channel', channel(v['A'], v['B'], v['T1'], v['T2'], v.get('R'), True), lb)
            else:
                add('metra-canada', die, 'channel', channel(v['A'], v['B'], v['T'], v['T']), lb)
        elif kind == 'sqtube':
            add('metra-canada', die, 'squaretube', [{'a': v['A'], 'wall': v['T'], 'r': v.get('R1'), 'ri': v.get('R2')}], lb)
        elif kind == 'recttube':
            add('metra-canada', die, 'recttube', [{'a': v['A'], 'b': v['B'], 'wall': v['T'], 'r': v.get('R1'), 'ri': v.get('R2')}], lb)
        elif kind == 'roundtube':
            nominal = r[1] if r[1] not in (None, '-') else ''
            add('metra-canada', die, 'roundtube', [{'od': v['A'], 'wall': v['T']}], lb, f'Pipe {nominal}' if nominal else '')

# ---------- Metra EAC: "Die #", letters, Wt/Ft ----------
wb = openpyxl.load_workbook(eac, data_only=True)
for ws in wb.worksheets[1:]:
    name = ws.title.split('-', 1)[1].strip().lower() if '-' in ws.title else ws.title.lower()
    rows = [list(r) for r in ws.iter_rows(values_only=True)]
    head = None
    for r in rows:
        if r[0] == 'Die #':
            head = {str(h).strip(): i for i, h in enumerate(r) if h is not None}
            continue
        if head is None or r[0] is None or num(r[head['Wt/Ft']]) is None:
            continue
        die = die_str(r[0])
        v = {k: num(r[i]) for k, i in head.items() if k != 'Die #'}
        lb = v['Wt/Ft']
        A, B, C, D, E = (v.get(k) for k in 'ABCDE')
        if name == 'squares':
            add('metra-eac', die, 'squarebar', [{'a': A}], lb)
        elif name == 'hexagons':
            add('metra-eac', die, 'hexbar', [{'af': A}], lb)
        elif name == 'rectangles':
            add('metra-eac', die, 'flat', [{'w': B, 't': A}], lb)
        elif name == 'rounds':
            add('metra-eac', die, 'roundbar', [{'d': A}], lb)
        elif name == 'angles':
            add('metra-eac', die, 'angle', [{'a': A, 'b': B, 't': C}], lb)
        elif name == 'structural angles':
            add('metra-eac', die, 'angle', [{'a': A, 'b': B, 't': C, 'r': v.get('R1')}], lb, 'Structural')
        elif name == 'channels':
            add('metra-eac', die, 'channel', channel(A, B, C, C), lb)
        elif name == 'structural channels':
            add('metra-eac', die, 'channel', channel(A, B, D, E, v.get('R2'), True), lb, 'Structural, tapered flanges')
        elif name == 'straight leg structural chan':
            r_in = max(v.get('R1') or 0, v.get('R2') or 0)
            add('metra-eac', die, 'channel', channel(A, B, C, D, r_in, True), lb, 'Structural')
        elif name in ("structural t's", 'structural ts'):
            add('metra-eac', die, 'tee', [{'b': A, 'h': B, 'tf': C, 'tw': C}, {'b': B, 'h': A, 'tf': C, 'tw': C}], lb, 'Structural')
        elif name == 'structural i beams':
            out_ = []
            for h, b in ((B, A), (A, B)):
                for w, f in ((D, E), (E, D)):
                    out_.append({'h': h, 'b': b, 'tw': w, 'tf': f, 'r': v.get('R1')})
            add('metra-eac', die, 'ibeam', out_, lb, 'Structural')
        elif name == 'rectangle tubes':
            ri, ro = v.get('Inside Radius'), v.get('Outside Radius')
            if A == B:
                add('metra-eac', die, 'squaretube', [{'a': A, 'wall': C, 'r': ro, 'ri': ri}], lb)
            else:
                add('metra-eac', die, 'recttube', [{'a': A, 'b': B, 'wall': C, 'r': ro, 'ri': ri}], lb)
        elif name == 'round tubes':
            add('metra-eac', die, 'roundtube', [{'od': A, 'wall': C}], lb)
        elif name == 'structural z':
            add('metra-eac', die, 'zbar', [{'h': A, 'b': B, 't': C, 'r': v.get('R1')}], lb, 'Structural')
        elif name == 'schedule 40':
            add('metra-eac', die, 'roundtube', [{'od': A, 'wall': C}], lb, f"Schedule 40, NPS {v.get('Nominal Pipe Size'):g}" if v.get('Nominal Pipe Size') else 'Schedule 40')

# ---------- Metra Profile: one or two tables side by side, named columns ----------
wb = openpyxl.load_workbook(profile, data_only=True)


def col(head, *names):
    for n in names:
        for k, i in head.items():
            if k.lower().startswith(n.lower()):
                return i
    return None


for ws in wb.worksheets[1:12]:
    rows = [list(r) for r in ws.iter_rows(values_only=True)]
    hrow = next(i for i, r in enumerate(rows) if 'Part #' in r)
    titles = next(r for r in reversed(rows[:hrow]) if any(v is not None for v in r))
    starts = [i for i, h in enumerate(rows[hrow]) if h == 'Part #']
    for si, s in enumerate(starts):
        end = starts[si + 1] if si + 1 < len(starts) else len(rows[hrow])
        head = {str(rows[hrow][i]).replace('\n', ' ').strip(): i for i in range(s, end) if rows[hrow][i] is not None}
        title = str(titles[s] or titles[0] or '').strip().upper()
        sheet = ws.title.split('-', 1)[1].strip().lower()
        for r in rows[hrow + 1:]:
            if r[s] is None or not isinstance(r[col(head, 'Wt/Ft')], (int, float)):
                continue
            die = die_str(r[s])
            g = lambda *n: num(r[col(head, *n)]) if col(head, *n) is not None else None
            lb = g('Wt/Ft')
            A, B, T, R = g('Height (A)', 'Width (A)', 'Leg Length (A)', 'Diameter (A)'), g('Width (B)', 'Height (B)', 'Leg Width (B)'), g('Wall Thickness'), g('Corner Radii (R)', 'Corner Radii (R1)')
            if sheet == 'rect bar':
                add('metra-profile', die, 'flat', [{'w': B, 't': A, 'r': R}], lb)
            elif sheet == 'rod':
                add('metra-profile', die, 'roundbar', [{'d': A}], lb)
            elif sheet == 'equal leg angles':
                add('metra-profile', die, 'angle', [{'a': A, 'b': A, 't': T, 'r': R}], lb, 'Structural' if 'STRUCTURAL' in title else '')
            elif sheet == 'unequal leg angles':
                add('metra-profile', die, 'angle', [{'a': A, 'b': B, 't': T, 'r': R}], lb)
            elif sheet in ('conduit - coupling', 'schedule pipe', 'round tubing'):
                note = {'conduit - coupling': 'Conduit' if si == 0 else 'Coupling', 'schedule pipe': f"Schedule {g('Schedule'):g}, NPS {g('N.P.S.'):g}" if g('Schedule') else 'Schedule pipe'}.get(sheet, '')
                add('metra-profile', die, 'roundtube', [{'od': A, 'wall': T}], lb, note)
            elif sheet == 'rectangular tubing':
                add('metra-profile', die, 'recttube', [{'a': A, 'b': B, 'wall': T, 'r': R}], lb)
            elif sheet == 'square tubing':
                add('metra-profile', die, 'squaretube', [{'a': A, 'wall': T, 'r': R}], lb)
            elif sheet == 'channel':
                add('metra-profile', die, 'channel', channel(A, B, T, T, R, 'STRUCTURAL' in title), lb, 'Structural' if 'STRUCTURAL' in title else '')
            elif sheet == 'misc' and 'I BEAM' in title:
                add('metra-profile', die, 'ibeam', [{'h': A, 'b': B, 'tw': T, 'tf': T}], lb)

# ---------- Apex: tab-separated rows read from the PDF catalogs ----------
blocks = re.split(r'^### ', open(apex_txt).read(), flags=re.M)
for blk in blocks:
    if not blk.strip():
        continue
    name = blk.split('\n', 1)[0]
    for line in blk.split('\n'):
        c = line.split('\t')
        if not re.fullmatch(r'\d{4}', c[0]):
            continue
        f = [float(x) for x in c[1:] if re.fullmatch(r'\d*\.\d+', x)]
        note = c[-1] if not re.fullmatch(r'\d*\.\d+', c[-1]) else ''
        note = '' if note in ('No Exposed Surface',) else note
        die = c[0]
        if name.startswith('Angles-Architectural'):
            add('apex', die, 'angle', [{'a': f[0], 'b': f[1], 't': f[2]}], f[3], note)
        elif name.startswith('Angles-Structural'):
            add('apex', die, 'angle', [{'a': f[0], 'b': f[1], 't': f[2], 'r': f[3]}], f[4], 'Structural (Canadian)')
        elif name.startswith('Channel-Architectural'):
            add('apex', die, 'channel', channel(f[0], f[1], f[2], f[2]), f[3], note)
        elif name.startswith('Channel-Structural'):
            add('apex', die, 'channel', channel(f[0], f[1], f[2], f[3], f[4], True), f[5], 'Structural (Canadian)')
        elif name.startswith('Extruded-Bar'):
            add('apex', die, 'flat', [{'w': f[1], 't': f[0]}] if f[0] != f[1] else [{'w': f[1], 't': f[0]}], f[2], note)
        elif name.startswith('Extruded-Pipe'):
            add('apex', die, 'roundtube', [{'od': f[1], 'wall': f[3]}], f[4], f'Schedule {c[2]}, NPS {f[0]:g}')
        elif name.startswith('Extruded-Tube-with-Radius'):
            a, b, t, r, r1 = f[:5]
            shape = 'squaretube' if a == b else 'recttube'
            d = {'a': a, 'wall': t, 'r': r, 'ri': r1} if a == b else {'a': a, 'b': b, 'wall': t, 'r': r, 'ri': r1}
            add('apex', die, shape, [d], f[5], note)
        elif name.startswith('Extruded-Tube-with-Square'):
            a, b, t = f[:3]
            add('apex', die, 'squaretube' if a == b else 'recttube', [{'a': a, 'wall': t} if a == b else {'a': a, 'b': b, 'wall': t}], f[3], note)
        elif name.startswith('Extruded-Tubing-Round'):
            add('apex', die, 'roundtube', [{'od': f[0], 'wall': f[1]}], f[3], note)
        elif name.startswith('Structural-Angle'):
            add('apex', die, 'angle', [{'a': f[0], 'b': f[1], 't': f[2], 'r': f[3]}], f[5], 'Structural (American standard)')
        elif name.startswith('Structural-Channel'):
            add('apex', die, 'channel', channel(f[0], f[1], f[2], f[3], f[4], True), f[6], 'Structural (American standard), tapered flanges')

# The same die listed twice (Apex 2023 appears twice in one table): keep one
seen = set()
uniq = []
for r in recs:
    k = (r['maker'], r['die'])
    if k in seen:
        continue
    seen.add(k)
    uniq.append(r)

# Square bars listed in a flat-bar table become square bars
for r in uniq:
    d = r['dims']
    if r['shape'] == 'flat' and d.get('w') == d.get('t') and 'alts' not in r:
        r['shape'] = 'squarebar'
        r['dims'] = {'a': d['w'], **({'r': d['r']} if 'r' in d else {})}

json.dump(uniq, open(out, 'w'))
from collections import Counter
print(len(uniq), Counter(r['maker'] for r in uniq))
