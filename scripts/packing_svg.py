"""Greyscale drawings of the bundle packing options (original line art, one SVG per option).
Usage: python3 packing_svg.py out_dir"""
import sys, os

out = sys.argv[1]
INK, FACE, TOP, SIDE, WOOD, WOOD2, CARD = '#2b2b2b', '#e9e9e9', '#d6d6d6', '#bdbdbd', '#8c8c8c', '#a6a6a6', '#c9c9c9'
X0, Y0, W, H = 16, 50, 46, 40      # front face (profile ends)
DX, DY = 104, -30                  # bundle length, drawn going back to the right


def P(*pts):
    return ' '.join(f'{x:.1f},{y:.1f}' for x, y in pts)


def poly(pts, fill, sw=1.2, extra=''):
    return f'<polygon points="{P(*pts)}" fill="{fill}" stroke="{INK}" stroke-width="{sw}" stroke-linejoin="round"{extra}/>'


def at(s, x, y):
    return x + DX * s, y + DY * s


def bundle(ends=True, layers=False):
    g = [poly([(X0, Y0), (X0 + W, Y0), at(1, X0 + W, Y0), at(1, X0, Y0)], TOP),
         poly([(X0 + W, Y0), at(1, X0 + W, Y0), at(1, X0 + W, Y0 + H), (X0 + W, Y0 + H)], SIDE),
         poly([(X0, Y0), (X0 + W, Y0), (X0 + W, Y0 + H), (X0, Y0 + H)], FACE)]
    # long lines on top and side: the individual lengths
    for i in range(1, 4):
        x = X0 + W * i / 4
        g.append(f'<line x1="{x:.1f}" y1="{Y0}" x2="{x + DX:.1f}" y2="{Y0 + DY}" stroke="{INK}" stroke-width=".5" opacity=".45"/>')
    for i in range(1, 3):
        y = Y0 + H * i / 3
        g.append(f'<line x1="{X0 + W}" y1="{y:.1f}" x2="{X0 + W + DX}" y2="{y + DY:.1f}" stroke="{INK}" stroke-width=".5" opacity=".45"/>')
    if ends:  # tube ends on the front face
        cw, ch = W / 4, H / 3
        for c in range(4):
            for r in range(3):
                x, y = X0 + c * cw + 1.6, Y0 + r * ch + 1.6
                g.append(f'<rect x="{x:.1f}" y="{y:.1f}" width="{cw - 3.2:.1f}" height="{ch - 3.2:.1f}" fill="#fff" stroke="{INK}" stroke-width=".9"/>')
                g.append(f'<rect x="{x + 2:.1f}" y="{y + 2:.1f}" width="{cw - 7.2:.1f}" height="{ch - 7.2:.1f}" fill="{TOP}" stroke="{INK}" stroke-width=".5"/>')
    if layers:  # chipboard / foam between rows
        for r in (1, 2):
            y = Y0 + H * r / 3
            g.append(f'<line x1="{X0 - 1}" y1="{y:.1f}" x2="{X0 + W + 1}" y2="{y:.1f}" stroke="{INK}" stroke-width="1.8"/>')
            g.append(f'<line x1="{X0 + W}" y1="{y:.1f}" x2="{X0 + W + DX}" y2="{y + DY:.1f}" stroke="{INK}" stroke-width="1.4"/>')
    return g


def strap(s, lift=0, drop=0, out=0):
    """Steel band around the bundle (over any dunnage: lift on top, drop below, out on the side)."""
    a, b, c = at(s, X0 - 2, Y0 - 1 - lift), at(s, X0 + W + 2 + out, Y0 - 1 - lift), at(s, X0 + W + 2 + out, Y0 + H + 1 + drop)
    return f'<polyline points="{P(a, b, c)}" fill="none" stroke="{INK}" stroke-width="2.4"/><polyline points="{P(a, b, c)}" fill="none" stroke="#fff" stroke-width=".8"/>'


def block(s, side, t=6, depth=7, fill=WOOD):
    """A piece of wood dunnage across the bundle at s, on the top, bottom, left or right."""
    if side == 'top':
        a, b = at(s, X0 - 3, Y0), at(s, X0 + W + 3, Y0)
        pts_front = [a, b, (b[0], b[1] - t), (a[0], a[1] - t)]
        top = [(a[0], a[1] - t), (b[0], b[1] - t), (b[0] + depth, b[1] - t - depth * 30 / 104), (a[0] + depth, a[1] - t - depth * 30 / 104)]
        right = [b, (b[0] + depth, b[1] - depth * 30 / 104), (b[0] + depth, b[1] - t - depth * 30 / 104), (b[0], b[1] - t)]
        return [poly(top, WOOD2, 1), poly(right, fill, 1), poly(pts_front, fill, 1)]
    if side == 'bottom':
        a, b = at(s, X0 - 3, Y0 + H), at(s, X0 + W + 3, Y0 + H)
        right = [b, (b[0] + depth, b[1] - depth * 30 / 104), (b[0] + depth, b[1] + t - depth * 30 / 104), (b[0], b[1] + t)]
        return [poly(right, fill, 1), poly([a, b, (b[0], b[1] + t), (a[0], a[1] + t)], fill, 1)]
    if side == 'right':
        a, b = at(s, X0 + W, Y0 - 1), at(s, X0 + W, Y0 + H + 1)
        k = depth * 30 / 104
        face = [(a[0] + t * .45, a[1] + t * .2), (b[0] + t * .45, b[1] + t * .2), (b[0] + t * .45 + depth, b[1] + t * .2 - k), (a[0] + t * .45 + depth, a[1] + t * .2 - k)]
        edge = [a, b, face[1], face[0]]
        return [poly(edge, fill, 1), poly(face, WOOD2, 1)]
    if side == 'left':
        a, b = at(s, X0, Y0 - 3), at(s, X0, Y0 + H + 3)
        return [poly([(a[0] - t, a[1]), a, b, (b[0] - t, b[1])], fill, 1)]
    return []


def plank(side, fill=WOOD, t=6):
    """A plank along the full length on top or under the bundle."""
    if side == 'top':
        a, b = (X0 + 6, Y0), (X0 + W - 6, Y0)
        return [poly([(a[0], a[1] - t), (b[0], b[1] - t), at(1, b[0], b[1] - t), at(1, a[0], a[1] - t)], WOOD2, 1),
                poly([b, at(1, *b), at(1, b[0], b[1] - t), (b[0], b[1] - t)], fill, 1),
                poly([a, b, (b[0], b[1] - t), (a[0], a[1] - t)], fill, 1)]
    a, b = (X0 + 6, Y0 + H), (X0 + W - 6, Y0 + H)
    return [poly([b, at(1, *b), at(1, b[0], b[1] + t), (b[0], b[1] + t)], fill, 1),
            poly([a, b, (b[0], b[1] + t), (a[0], a[1] + t)], fill, 1)]


def svg(parts, label):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 112" role="img" aria-label="{label}">'
            f'<rect width="180" height="112" fill="#fafafa"/>' + ''.join(parts) + '</svg>')


S = (0.12, 0.5, 0.88)
d = {}

# 1. Standard: top and bottom wood dunnage, strapped, chipboard strips between layers, corner boards
g = []
for s in S: g += block(s, 'bottom')
g += bundle(layers=True)
for s in S: g += block(s, 'top')
for s in S: g.append(strap(s + .03, lift=6, drop=6))
d['standard'] = svg(g, 'Standard bundle: top and bottom wood strapping')

# 2. Four-sided wood strapping
g = []
for s in S: g += block(s, 'bottom')
g += bundle(layers=True)
for s in S: g += block(s, 'right') + block(s, 'top')
for s in S: g.append(strap(s + .03, lift=6, drop=6, out=3))
d['foursided'] = svg(g, 'Four-sided wood strapping')

# 3. Lumber support: planks along the full length top and bottom
g = plank('bottom') + bundle(layers=True) + plank('top')
for s in S: g.append(strap(s, lift=6, drop=6))
d['lumber'] = svg(g, 'Lumber support along the bundle')

# 4. Fully covered: cardboard and shrink wrap
g = [poly([(X0 - 2, Y0 - 2), (X0 + W + 2, Y0 - 2), at(1, X0 + W + 2, Y0 - 2), at(1, X0 - 2, Y0 - 2)], '#dcdcdc'),
     poly([(X0 + W + 2, Y0 - 2), at(1, X0 + W + 2, Y0 - 2), at(1, X0 + W + 2, Y0 + H + 2), (X0 + W + 2, Y0 + H + 2)], CARD),
     poly([(X0 - 2, Y0 - 2), (X0 + W + 2, Y0 - 2), (X0 + W + 2, Y0 + H + 2), (X0 - 2, Y0 + H + 2)], '#e2e2e2')]
# shrink-wrap sheen and cardboard flaps
g.append(f'<path d="M{X0 + 6},{Y0 + 6} l{W - 16},{H - 14}" stroke="#fff" stroke-width="3" opacity=".8"/>')
g.append(f'<path d="M{X0 + W + 12},{Y0 + 4} l60,-16 M{X0 + W + 20},{Y0 + 22} l66,-18" stroke="#fff" stroke-width="2.4" opacity=".8"/>')
g.append(f'<line x1="{X0 + W / 2}" y1="{Y0 - 2}" x2="{X0 + W / 2 + DX}" y2="{Y0 - 2 + DY}" stroke="{INK}" stroke-width=".6" stroke-dasharray="3 2"/>')
for s in S: g.append(strap(s))
d['wrapped'] = svg(g, 'Fully covered with cardboard and shrink wrap')

# 5. Crated bundle: closed wooden crate
g = []
cx0, cy0, cw, ch = X0 - 6, Y0 - 8, W + 12, H + 14
def cat(s, x, y): return x + DX * s, y + DY * s
g.append(poly([(cx0, cy0), (cx0 + cw, cy0), cat(1, cx0 + cw, cy0), cat(1, cx0, cy0)], '#b3b3b3'))
g.append(poly([(cx0 + cw, cy0), cat(1, cx0 + cw, cy0), cat(1, cx0 + cw, cy0 + ch), (cx0 + cw, cy0 + ch)], '#9b9b9b'))
g.append(poly([(cx0, cy0), (cx0 + cw, cy0), (cx0 + cw, cy0 + ch), (cx0, cy0 + ch)], '#a8a8a8'))
# boards on the long faces
for i in range(1, 4):
    y = cy0 + ch * i / 4
    g.append(f'<line x1="{cx0 + cw}" y1="{y:.1f}" x2="{cx0 + cw + DX}" y2="{y + DY:.1f}" stroke="{INK}" stroke-width=".7"/>')
for i in range(1, 3):
    x = cx0 + cw * i / 3
    g.append(f'<line x1="{x:.1f}" y1="{cy0}" x2="{x + DX:.1f}" y2="{cy0 + DY}" stroke="{INK}" stroke-width=".7"/>')
# end panel boards and frame
for i in range(1, 4):
    y = cy0 + ch * i / 4
    g.append(f'<line x1="{cx0}" y1="{y:.1f}" x2="{cx0 + cw}" y2="{y:.1f}" stroke="{INK}" stroke-width=".7"/>')
g.append(f'<rect x="{cx0 + 2}" y="{cy0 + 2}" width="{cw - 4}" height="{ch - 4}" fill="none" stroke="{INK}" stroke-width="2.2"/>')
g.append(f'<line x1="{cx0 + 3}" y1="{cy0 + 3}" x2="{cx0 + cw - 3}" y2="{cy0 + ch - 3}" stroke="{INK}" stroke-width="2"/>')
# battens around the crate
for s in (0.06, 0.36, 0.66, 0.96):
    a, b, c = cat(s, cx0, cy0), cat(s, cx0 + cw, cy0), cat(s, cx0 + cw, cy0 + ch)
    g.append(f'<polyline points="{P(a, b, c)}" fill="none" stroke="{INK}" stroke-width="4"/><polyline points="{P(a, b, c)}" fill="none" stroke="#c4c4c4" stroke-width="2.4"/>')
# runners under the crate, along its length
for x in (cx0 + 4, cx0 + cw - 10):
    a, b = (x, cy0 + ch), (x + 8, cy0 + ch)
    if x > cx0 + 4:  # the near runner's side shows; the far one is hidden under the crate
        g.append(poly([b, cat(1, *b), cat(1, b[0], b[1] + 6), (b[0], b[1] + 6)], '#7d7d7d', 1))
    g.append(poly([a, b, (b[0], b[1] + 6), (a[0], a[1] + 6)], '#8a8a8a', 1))
d['crated'] = svg(g, 'Crated bundle')

for k, v in d.items():
    open(os.path.join(out, k + '.svg'), 'w').write(v)
print(list(d))
