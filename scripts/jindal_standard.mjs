// Jindal Aluminium standard sections (mm) from the catalog text → die records like build_catalog.py's.
// Each row's dimensions are matched to a shape by checking the catalog weight (kg/m) against ours.
import { normalize, weightPerFoot } from '../public/shapes.js';
import fs from 'fs';

const rows = JSON.parse(fs.readFileSync(process.argv[2]));
const IN = v => v / 25.4;
const snap = v => { const q = Math.round(v * 64) / 64; return Math.abs(q - v) <= 0.001 ? q : Math.round(v * 10000) / 10000; };
const kgm = (shape, d) => weightPerFoot(shape, d) * 1.48816;

function candidates(page, sec, v) {
	const [A, B, C, D] = v;
	if (page >= 13 && page <= 14 && v.length === 2) return [['flat', { w: Math.max(A, B), t: Math.min(A, B) }]];
	if (page === 15 && v.length === 1) return [['roundbar', { d: A }]];
	if (page === 16 && v.length === 1) return [[sec.startsWith('117') ? 'squarebar' : 'hexbar', sec.startsWith('117') ? { a: A } : { af: A }]];
	if (page >= 21 && page <= 23 && v.length === 2) return [['roundtube', { od: A, wall: B }]];
	if (page === 24 && v.length === 2) return [['squaretube', { a: A, wall: B }]];
	if (page >= 111 && page <= 112 && v.length === 3) return [['recttube', { a: Math.max(A, B), b: Math.min(A, B), wall: C }]];
	if (page === 34 && v.length === 2) return [['angle', { a: A, b: A, t: B }]];
	if (page === 34 && v.length === 4) return [['tee', { b: A, h: B, tf: C, tw: D }], ['tee', { b: B, h: A, tf: C, tw: D }], ['tee', { b: A, h: B, tf: D, tw: C }]];
	if (page === 35 && v.length === 3) return [['angle', { a: Math.max(A, B), b: Math.min(A, B), t: C }], ['angle', { a: A, b: A, t: B, r: C }], ['channel', { h: A, b: B, tf: C, tw: C }], ['channel', { h: B, b: A, tf: C, tw: C }]];
	if (page === 35 && v.length === 4) return [['angle', { a: A, b: A, t: B, r: C }], ['channel', { h: A, b: B, tf: C, tw: D }], ['channel', { h: B, b: A, tf: C, tw: D }], ['angle', { a: Math.max(A, B), b: Math.min(A, B), t: C, r: D }]];
	return [];
}

const out = [], miss = [];
const seen = new Set();

for (const r of rows) {
	const nums = r.vals.filter(x => x !== '-').map(Number);
	if (nums.length < 2 || seen.has(r.sec)) continue;
	const weight = nums.pop();
	let best = null;

	for (const [shape, mm] of candidates(r.page, r.sec, nums)) {
		const d = normalize(shape, Object.fromEntries(Object.entries(mm).map(([k, x]) => [k, snap(IN(x))])));
		if (!d) continue;
		const err = Math.abs(kgm(shape, d) / weight - 1);
		if (!best || err < best.err) best = { shape, d, err };
	}

	if (best && best.err < 0.08) {
		seen.add(r.sec);
		out.push({ maker: 'jindal', die: r.sec, shape: best.shape, dims: best.d, notes: 'Metric', lbft: Math.round(weight / 1.48816 * 1000) / 1000 });
	} else if (candidates(r.page, r.sec, nums).length) {
		miss.push([r.page, r.sec, r.vals.join(' '), best ? best.err.toFixed(2) : 'invalid']);
	}
}

fs.writeFileSync(process.argv[3], JSON.stringify(out));
const by = {}; out.forEach(o => { by[o.shape] = (by[o.shape] || 0) + 1; });
console.log('jindal standard', out.length, by, 'unmatched', miss.length);
miss.slice(0, 15).forEach(m => console.log('  ', m.join(' | ')));
