"""Metra Profile custom shapes (Dock, Fence & handrail, Shutter, Awning, Signs, Window & door) for the
profile library. metra_library_crop.py cuts each part out of the workbook's drawings first (crops/<part>.png);
this names them by a hash (no part number in the file name) and writes the library rows.
Usage: python3 metra_library.py custom_parts.json crops_dir out_dir rows.json"""
import sys, json, re, hashlib, os
from PIL import Image

parts_json, crops, out_dir, out = sys.argv[1:5]
parts = json.load(open(parts_json))
CAT = {'12': 'marine', '13': 'railing', '14': 'shading', '15': 'shading', '16': 'signage', '17': 'windows'}


def group(p):
    d = p['desc'] or {'HEADER': 'Shutter header', 'TRACK': 'Shutter track', 'ROLL-UP TUBE': 'Roll-up shutter tube'}.get(p['sec'].upper(), p['sec'])
    d = re.sub(r'FLUT+ED', 'fluted', d, flags=re.I)
    d = re.sub(r'\bREC\.?(?= )', 'rect.', d, flags=re.I)
    d = d.strip()
    d = d.lower()
    d = re.sub(r'"\s*x\s*', '" × ', d)
    d = re.sub(r'\bada\b', 'ADA', d)
    d = d[0].upper() + d[1:]
    return re.sub(r'\s+', ' ', d)[:60]


rows = []
for key, p in parts.items():
    die = key.split(' ')[0]
    if 'mm' in key:
        p['desc'] = (p['desc'] or 'Roll-up shutter tube') + ' ' + re.search(r'\((\d+mm)\)', key).group(1).replace('mm', ' mm')
    src = os.path.join(crops, re.sub(r'[^A-Za-z0-9-]', '_', key) + '.png')
    if not os.path.exists(src):
        continue
    im = Image.open(src).convert('L')
    im.thumbnail((520, 520))
    name = hashlib.sha1(('ms-lib-metra-' + die).encode()).hexdigest()[:12]
    im.quantize(colors=8).save(os.path.join(out_dir, name + '.png'), optimize=True)
    rows.append([name, round(p['lbft'] * 1.48816, 3), CAT[p['sheet'].split('-')[0].strip()], group(p), die, im.width, im.height, 'metra-profile'])

json.dump(rows, open(out, 'w'))
print(len(rows), 'library rows')
