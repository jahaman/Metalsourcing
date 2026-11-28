"""Builds the standard die catalog (Extrudex PDF, Can Art and Signature web tables) into one JSON file."""
import json, re, sys

def snap(v):
    v = float(v)
    q = round(v * 64) / 64
    return q if abs(q - v) <= 0.001 else round(v, 4)

recs = []
R_MIN = 0.031

def rad(v, mm=False):
    try:
        x = float(v) / (25.4 if mm else 1)
    except (TypeError, ValueError):
        return 0
    return x if x >= R_MIN else 0

def add(maker, die, shape, dims, notes='', lbft=None):
    die = re.sub(r'[\*\^\s]+$', '', die.strip()).strip()
    dims = {k: snap(v) for k, v in dims.items() if not (k in ('r', 'ri') and not v)}
    recs.append({'maker': maker, 'die': die, 'shape': shape, 'dims': dims, 'notes': notes, 'lbft': round(float(lbft), 3) if lbft else None})

# ---------------- Extrudex (PDF text)
SECT = {
 'RECTANGULAR BARS, SQUARE EDGES': ('flat', lambda c: {'w': c[0], 't': c[1]}, ''),
 'SQUARE BARS': ('squarebar', lambda c: {'a': c[0]}, ''),
 'ROUND BARS': ('roundbar', lambda c: {'d': c[0]}, ''),
 'TEE BARS - ARCHITECTURAL': ('tee', lambda c: {'b': c[0], 'h': c[1], 'tf': c[2], 'tw': c[3]}, 'Architectural'),
 'TEE BARS - STRUCTURAL': ('tee', lambda c: {'b': c[0], 'h': c[1], 'tf': c[2], 'tw': c[3], 'r': rad(c[4])}, 'Structural, R {4}'),
 'EQUAL LEGS ARCHITECTURAL': ('angle', lambda c: {'a': c[0], 'b': c[0], 't': c[1]}, 'Architectural'),
 'EQUAL LEGS STRUCTURAL': ('angle', lambda c: {'a': c[0], 'b': c[0], 't': c[1], 'r': rad(c[2])}, 'Structural, R {2}'),
 'UNEQUAL LEGS ARCHITECTURAL': ('angle', lambda c: {'a': c[1], 'b': c[0], 't': c[2]}, 'Architectural'),
 'UNEQUAL LEGS STRUCTURAL': ('angle', lambda c: {'a': c[1], 'b': c[0], 't': c[2], 'r': rad(c[3])}, 'Structural, R {3}'),
 'I & H BEAMS, ALUMINUM ASSOCIATION': ('ibeam', lambda c: {'h': c[1], 'b': c[0], 'tf': c[2], 'tw': c[3], 'r': rad(c[4])}, 'Aluminum Association, R {4}'),
 'ARCHITECTURAL CHANNELS': ('channel', lambda c: {'h': c[0], 'b': c[1], 'tf': c[2], 'tw': c[3]}, 'Architectural'),
 'STRUCTURAL CHANNELS': ('channel', lambda c: {'h': c[0], 'b': c[1], 'tf': c[2], 'tw': c[3], 'r': rad(c[4])}, 'Structural, R {4}'),
 'SQUARE TUBES, SQUARE CORNERS': ('squaretube', lambda c: {'a': c[0], 'wall': c[1]}, 'Square corners'),
 'SQUARE TUBES, ROUND CORNERS': ('squaretube', lambda c: {'a': c[0], 'wall': c[1], 'r': rad(c[2]), 'ri': rad(c[3])}, 'Round corners R {2} / {3}'),
 'RECTANGULAR TUBES, SQUARE CORNERS': ('recttube', lambda c: {'a': c[0], 'b': c[1], 'wall': c[2]}, 'Square corners'),
 'RECTANGULAR TUBES, ROUND CORNERS': ('recttube', lambda c: {'a': c[0], 'b': c[1], 'wall': c[2], 'r': rad(c[3]), 'ri': rad(c[4])}, 'Round corners R {3} / {4}'),
 'ROUND TUBES & PIPES': ('roundtube', lambda c: {'od': c[0], 'wall': c[1]}, ''),
}
sect = None
for line in open(sys.argv[1]):
    s = line.strip()
    if s in SECT:
        sect = s; continue
    m = re.match(r'^([A-Z]{1,3}-\d+)\s+(.*)$', s)
    if m and sect:
        nums = m.group(2).split()
        dims_cols = nums[:-2]  # last two are lb/ft and kg/m
        shape, fn, note = SECT[sect]
        add('extrudex', m.group(1), shape, fn(dims_cols), note.format(*dims_cols) if '{' in note else note, nums[-2])

# ---------------- Can Art (web tables, inches)
ca = json.load(open(sys.argv[2]))
CA = {
 '7': ('roundtube', lambda r: {'od': r['A'], 'wall': r['C']}, lambda r: 'Pipe ' + r['DESCRIPTION'].replace('SCHED.', 'Sch.').replace('  ', ' ')),
 '8': ('roundtube', lambda r: {'od': r['A'], 'wall': r['C']}, None),
 '9': ('squaretube', lambda r: {'a': r['A'], 'wall': r['B']}, lambda r: 'Square corners'),
 '10': ('squaretube', lambda r: {'a': r['A'], 'wall': r['B'], 'r': rad(r['R1']), 'ri': rad(r['R2'])}, lambda r: f"Round corners R {r['R1']} / {r['R2']}"),
 '11': ('recttube', lambda r: {'a': r['A'], 'b': r['B'], 'wall': r['C']}, lambda r: 'Square corners'),
 '12': ('recttube', lambda r: {'a': r['A'], 'b': r['B'], 'wall': r['C'], 'r': rad(r['R1']), 'ri': rad(r['R2'])}, lambda r: f"Round corners R {r['R1']} / {r['R2']}"),
 '13': ('roundbar', lambda r: {'d': r['D']}, None),
 '14': ('squarebar', lambda r: {'a': r['A']}, None),
 '15': ('squarebar', lambda r: {'a': r['A'], 'r': rad(r['R'])}, lambda r: f"Round corners R {r['R']}"),
 '16': ('flat', lambda r: {'w': r['B'], 't': r['A']}, None),
 '18': ('flat', lambda r: {'w': r['B'], 't': r['A'], 'r': rad(r['R'])}, lambda r: f"Round corners R {r['R']}"),
 '20': ('flat', lambda r: {'w': r['B'], 't': r['A'], 'r': float(r['A']) / 2}, lambda r: 'Full round edges'),
 '21': ('hexbar', lambda r: {'af': r['A']}, None),
 '23': ('angle', lambda r: {'a': r['B'], 'b': r['A'], 't': max(float(r['C']), float(r['D']))}, lambda r: 'Square corners' + ('' if r['C'] == r['D'] else f" (legs {r['C']} / {r['D']})")),
 '24': ('angle', lambda r: {'a': r['B'], 'b': r['A'], 't': max(float(r['C']), float(r['D'])), 'r': rad(r['R'])}, lambda r: f"Rounded inside R {r['R']}"),
 '25': ('angle', lambda r: {'a': r['B'], 'b': r['A'], 't': max(float(r['C']), float(r['D'])), 'r': rad(r['R1'])}, lambda r: f"Rounded corners R {r['R']} / {r['R1']}"),
 '27': ('ibeam', lambda r: {'h': r['A'], 'b': r['B'], 'tf': r['C'], 'tw': r['D'], 'r': rad(r['R'])}, lambda r: f"R {r['R']}"),
 '28': ('tee', lambda r: {'b': r['A'], 'h': r['B'], 'tf': r['T1'], 'tw': r['T2'], 'r': rad(r['R'])}, lambda r: f"Rounded inside R {r['R']}"),
 '29': ('tee', lambda r: {'b': r['A'], 'h': r['B'], 'tf': r['T1'], 'tw': r['T2']}, lambda r: 'Square corners'),
 '47': ('channel', lambda r: {'h': r['A'], 'b': r['B'], 'tf': r['C'], 'tw': r['D']}, lambda r: 'Square corners'),
 '48': ('channel', lambda r: {'h': r['A'], 'b': r['B'], 'tf': r['C'], 'tw': r['D'], 'r': rad(r['R'])}, lambda r: f"Rounded inside R {r['R']}"),
}
for sid, sec in ca.items():
    if sid not in CA: continue
    shape, fn, note = CA[sid]
    head = sec['head']
    for row in sec['rows']:
        r = dict(zip(head, row))
        add('canart', r['DIE NUMBER'], shape, fn(r), note(r) if note else '', r.get('LBS/FT'))

# ---------------- Signature (web tables, mm)
sg = json.load(open(sys.argv[3]))
mm = lambda v: float(v) / 25.4
def big_small(r, a, b): return (max(float(r[a]), float(r[b])), min(float(r[a]), float(r[b])))
SG = {
 '01': ('angle', lambda r: {'a': mm(r['A']), 'b': mm(r['A']), 't': mm(r['T']), 'r': rad(r['F'], True)}, 'Fillets, round toes'),
 '02': ('angle', lambda r: {'a': mm(r['A']), 'b': mm(r['A']), 't': mm(r['T']), 'r': rad(r['F'], True)}, 'Round fillet, square toes'),
 '03': ('angle', lambda r: {'a': mm(r['A']), 'b': mm(r['A']), 't': mm(r['T'])}, 'Square corners'),
 '05': ('angle', lambda r: {'a': mm(r['B']), 'b': mm(r['A']), 't': mm(r['T']), 'r': rad(r['F'], True)}, 'Fillets, round toes'),
 '07': ('angle', lambda r: {'a': mm(r['B']), 'b': mm(r['A']), 't': mm(r['T'])}, 'Square corners'),
 '32': ('angle', lambda r: {'a': mm(r['B']), 'b': mm(r['A']), 't': mm(r['T']), 'r': rad(r['R'], True)}, 'Round corner, square toe'),
 '08': ('channel', lambda r: dict(zip(['h', 'b', 'tf', 'tw', 'r'], [mm(r['A']), mm(r['B'])] + [mm(x) for x in big_small(r, 'T', 'T1')] + [rad(r['R'], True)])), 'Aluminum Association'),
 '09': ('channel', lambda r: {'h': mm(r['A']), 'b': mm(r['B']), 'tf': mm(r['T']), 'tw': mm(r['T'])}, 'Equal thickness'),
 '11': ('channel', lambda r: dict(zip(['h', 'b', 'tf', 'tw', 'r'], [mm(r['A']), mm(r['B'])] + [mm(x) for x in big_small(r, 'T', 'T1')] + [rad(r['R'], True)])), 'Tapered legs'),
 '13': ('hexbar', lambda r: {'af': mm(r['A'])}, ''),
 '14': ('ibeam', lambda r: dict(zip(['h', 'b', 'tf', 'tw', 'r'], [mm(r['A']), mm(r['B'])] + [mm(x) for x in big_small(r, 'T', 'T1')] + [rad(r['R'], True)])), 'Aluminum Association'),
 '15': ('ibeam', lambda r: dict(zip(['h', 'b', 'tf', 'tw', 'r'], [mm(r['A']), mm(r['B'])] + [mm(x) for x in big_small(r, 'T', 'T1')] + [rad(r['R'], True)])), 'Standard structural'),
 '16': ('roundtube', lambda r: {'od': mm(r['A']), 'wall': mm(r['T'])}, 'Pipe Sch. 10'),
 '17': ('roundtube', lambda r: {'od': mm(r['A']), 'wall': mm(r['T'])}, 'Pipe Sch. 40'),
 '18': ('roundtube', lambda r: {'od': mm(r['A']), 'wall': mm(r['T'])}, 'Pipe Sch. 5'),
 '19': ('roundtube', lambda r: {'od': mm(r['A']), 'wall': mm(r['T'])}, 'Pipe Sch. 80'),
 '20': ('flat', lambda r: {'w': mm(r['W']), 't': mm(r['T']), 'r': mm(r['T']) / 2}, 'Full round edges'),
 '21': ('flat', lambda r: {'w': mm(r['W']), 't': mm(r['T']), 'r': rad(r['R'], True)}, 'Round corners'),
 '26': ('flat', lambda r: {'w': mm(r['W']), 't': mm(r['T'])}, 'Square corners'),
 '22': ('recttube', lambda r: {'a': mm(r['A']), 'b': mm(r['B']), 'wall': mm(r['T']), 'r': rad(r['R'], True), 'ri': rad(r['R1'], True)}, 'Round corners'),
 '33': ('recttube', lambda r: {'a': mm(r['A']), 'b': mm(r['B']), 'wall': mm(r['T'])}, 'Square corners'),
 '23': ('roundbar', lambda r: {'d': mm(r['A'])}, ''),
 '24': ('roundtube', lambda r: {'od': mm(r['A']), 'wall': mm(r['T'])}, ''),
 '25': ('squarebar', lambda r: {'a': mm(r['A']), 'r': rad(r['R'], True)}, ''),
 '30': ('squaretube', lambda r: {'a': mm(r['A']), 'wall': mm(r['T']), 'r': rad(r['R'], True), 'ri': rad(r['R1'], True)}, 'Round corners'),
 '35': ('squaretube', lambda r: {'a': mm(r['A']), 'wall': mm(r['T'])}, 'Square corners'),
 '27': ('tee', lambda r: {'b': mm(r['A']), 'h': mm(r['B']), 'tf': mm(r['T']), 'tw': mm(r['T1']), 'r': rad(r['R'], True)}, ''),
 '29': ('zbar', lambda r: {'h': mm(r['A']), 'b': mm(r['B']), 't': mm(r['T']), 'r': rad(r['R'], True)}, 'Standard structural'),
}
skipped = []
for page, sec in sg.items():
    sid = re.search(r'_(\d+)\.cfm', page).group(1)
    if sid not in SG or not sec['rows']:
        skipped.append((sid, sec['label'], len(sec['rows']))); continue
    shape, fn, note = SG[sid]
    head = sec['rows'][0]
    for row in sec['rows'][1:]:
        if len(row) != len(head) or not row[0]: continue
        r = dict(zip(head, row))
        try:
            add('signature', r[head[0]], shape, fn(r), note, float(r.get('kg/m') or r.get('Kg/M')) / 1.48816)
        except (ValueError, KeyError) as e:
            skipped.append((sid, row[:3], str(e)))

json.dump(recs, open(sys.argv[4], 'w'), indent=0)
from collections import Counter
print(Counter(r['maker'] for r in recs)); print(Counter(r['shape'] for r in recs))
print('skipped', skipped[:12], len(skipped))
