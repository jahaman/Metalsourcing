// Groups the die list into profiles (one shape and size, many extruders' dies) for the Worker to load.
import { SHAPES, normalize, weightPerFoot, allKeys } from '../public/shapes.js';
import fs from 'fs';

// Usage: node group_catalog.mjs out.json dies1.json [dies2.json …]
const recs = process.argv.slice(3).flatMap(f => JSON.parse(fs.readFileSync(f)));
const PRIORITY = { extrudex: 0, canart: 1, signature: 2, apex: 3, 'metra-canada': 4, 'metra-eac': 5, 'metra-profile': 6, jindal: 7 };
const dropped = [];
const profiles = [];

recs.sort((a, b) => PRIORITY[a.maker] - PRIORITY[b.maker]);

for (const r of recs) {
	// Letters that read two ways: keep the reading whose weight matches the catalog
	if (r.alts) {
		const fit = a => { const n = normalize(r.shape, a); return n && r.lbft ? Math.abs(Math.log(weightPerFoot(r.shape, n) / r.lbft)) : 9; };
		// the catalog's own reading first unless another fits clearly better
		r.dims = r.alts.map((a, i) => [fit(a) + 0.08 * i, a]).sort((x, y) => x[0] - y[0])[0][1];
	}
	let d = normalize(r.shape, r.dims);
	if (d && (r.shape === 'angle' || r.shape === 'recttube') && d.a < d.b) d = { ...d, a: d.b, b: d.a };
	if (!d) { dropped.push([r.maker, r.die, 'invalid dims', JSON.stringify(r.dims)]); continue; }
	const ratio = r.lbft ? weightPerFoot(r.shape, d) / r.lbft : 1;
	if (ratio < 0.6 || ratio > 1.5) { dropped.push([r.maker, r.die, 'catalog weight does not match its dimensions (likely a typo)', JSON.stringify(r.dims), r.lbft]); continue; }

	const keys = allKeys(r.shape);
	let p = profiles.find(p => p.shape === r.shape && keys.every(k => Math.abs((p.dims[k] || 0) - (d[k] || 0)) <= 0.0021));
	if (!p) { p = { shape: r.shape, dims: d, dies: [] }; profiles.push(p); }
	if (!p.dies.some(x => x[0] === r.maker && x[1] === r.die)) p.dies.push([r.maker, r.die, r.notes || '']);
}

const out = {
	version: '2026-11-29.1',
	makers: [
		['extrudex', 'Extrudex', 'https://www.extrudex.com', 'ON'],
		['canart', 'Can Art Aluminum Extrusion', 'https://www.canart.com', 'ON'],
		['signature', 'Signature Aluminum Canada', 'https://www.signaturealum.com', 'ON'],
		['apex', 'Apex Aluminum Extrusions', 'https://www.apexextrusions.ca', 'BC'],
		['metra-canada', 'Metra Canada', 'https://metra-na.com', 'QC'],
		['metra-eac', 'Metra EAC (Extruded Aluminum Corp.)', 'https://metra-na.com', 'MI'],
		['metra-profile', 'Metra Profile Custom Extrusions', 'https://metra-na.com', 'GA'],
		['jindal', 'Jindal Aluminium', 'https://www.jindalaluminium.com', 'India']
	],
	profiles: profiles.map(p => [p.shape, p.dims, p.dies])
};
fs.writeFileSync(process.argv[2], JSON.stringify(out));
const shared = profiles.filter(p => new Set(p.dies.map(d => d[0])).size > 1).length;
console.log('dies', recs.length - dropped.length, 'profiles', profiles.length, 'shared by 2+ extruders', shared, '3+', profiles.filter(p => new Set(p.dies.map(d => d[0])).size >= 3).length);
console.log('dropped', dropped.length); dropped.forEach(d => console.log(' ', d.join(' | ')));
