/**
 * Loading die lists: the standard catalogs shipped in data/catalog.json (loaded once per version),
 * and lists pasted in the admin for any extruder. A die joins an existing public profile when every
 * dimension and corner radius is within 0.002" (e.g. 3/16" listed as 0.187, 0.188 or 4.78 mm); otherwise
 * it creates one.
 */
import { SHAPES, normalize, dimKey, title, weightPerFoot, allKeys } from '../public/shapes.js';
import CATALOG from '../data/catalog.json';
import LIBRARY from '../data/library.json';

const TOLERANCE = 0.0021;
const sql = v => typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`;

function chunks(list, size) {
	const out = [];
	for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
	return out;
}

// One orientation for shapes whose two sides can be listed either way: the longer leg / side first
function canonical(shape, dims) {
	if (dims && (shape === 'angle' || shape === 'recttube') && dims.a < dims.b) {
		return { ...dims, a: dims.b, b: dims.a };
	}

	return dims;
}

/**
 * items: [{ maker_id, die, shape, dims, notes }] with dims in inches (already normalized or raw).
 * Returns { dies, newProfiles, joined, skipped: [{ die, reason }] }.
 */
export async function importDies(db, items) {
	const skipped = [];
	const existing = (await db.prepare(`SELECT id, shape, dims FROM profiles WHERE status = 'public'`).all()).results
		.map(r => ({ id: r.id, shape: r.shape, dims: JSON.parse(r.dims) }));
	const fresh = []; // profiles to create: { shape, dims, key, items: [] }
	const links = []; // [profile ref, item]
	let joined = 0;

	for (const item of items) {
		const die = String(item.die || '').trim().slice(0, 60);
		const dims = SHAPES[item.shape] ? canonical(item.shape, normalize(item.shape, item.dims)) : null;

		if (!die || !dims) {
			skipped.push({ die: die || '(no die number)', reason: SHAPES[item.shape] ? 'dimensions missing or impossible' : `unknown shape "${item.shape}"` });
			continue;
		}

		// Same size and the same corner radii (none = sharp corners)
		const keys = allKeys(item.shape);
		const near = p => p.shape === item.shape && keys.every(k => Math.abs((canonical(p.shape, p.dims)[k] || 0) - (dims[k] || 0)) <= TOLERANCE);
		let ref = existing.find(near);

		if (ref) {
			joined++;
		} else {
			ref = fresh.find(near);

			if (!ref) {
				ref = { shape: item.shape, dims, key: dimKey(item.shape, dims) };
				fresh.push(ref);
			}
		}

		links.push([ref, { ...item, die }]);
	}

	// New profiles, 150 per statement, ids back with RETURNING
	for (const part of chunks(fresh, 150)) {
		const values = part.map(p => `(${[p.shape, JSON.stringify(p.dims), p.key, title(p.shape, p.dims), Math.round(weightPerFoot(p.shape, p.dims) * 1000) / 1000, 'public', 'catalog'].map(sql).join(', ')})`).join(',\n');
		const rows = (await db.prepare(`INSERT INTO profiles (shape, dims, dim_key, title, weight, status, source) VALUES ${values} RETURNING id, dim_key`).all()).results;
		const ids = new Map(rows.map(r => [r.dim_key, r.id]));

		part.forEach(p => { p.id = ids.get(p.key); });
	}

	// Dies, 250 per statement; the same die on the same profile is kept once
	const dieRows = links.filter(([ref]) => ref.id).map(([ref, item]) => `(${[ref.id, Number(item.maker_id), item.die, String(item.notes || '').slice(0, 200)].map(sql).join(', ')})`);

	for (const part of chunks(dieRows, 250)) {
		await db.prepare(`INSERT OR IGNORE INTO dies (profile_id, manufacturer_id, die_number, notes) VALUES ${part.join(',\n')}`).run();
	}

	return { dies: dieRows.length, newProfiles: fresh.length, joined, skipped };
}

/**
 * The standard catalogs (Extrudex, Can Art, Signature, Apex, Metra, Jindal), loaded when data/catalog.json has a new version.
 * Removes the placeholder sample data the first time.
 */
export async function loadCatalog(db, { force = false } = {}) {
	const loaded = await db.prepare(`SELECT value FROM meta WHERE key = 'catalog'`).first('value');

	if (loaded === CATALOG.version && !force) {
		return null;
	}

	// Claim this version first so a second request does not load it at the same time
	await db.prepare(`INSERT OR REPLACE INTO meta (key, value) VALUES ('catalog', ?)`).bind(CATALOG.version).run();

	try {
		await db.batch([
			db.prepare(`DELETE FROM dies WHERE die_number LIKE 'S-EX-%' OR die_number LIKE 'S-CA-%' OR die_number LIKE 'S-SG-%'`),
			db.prepare(`DELETE FROM profiles WHERE notes = 'Sample data' AND id NOT IN (SELECT profile_id FROM dies)`),
			...CATALOG.makers.map(([slug, name, website, province], i) => db.prepare(`INSERT INTO manufacturers (name, slug, website, province, sort) VALUES (?, ?, ?, ?, ?)
				ON CONFLICT (slug) DO UPDATE SET name = excluded.name, website = CASE WHEN website = '' THEN excluded.website ELSE website END, province = CASE WHEN province = '' THEN excluded.province ELSE province END`).bind(name, slug, website, province, i))
		]);

		const makers = Object.fromEntries((await db.prepare(`SELECT id, slug FROM manufacturers`).all()).results.map(r => [r.slug, r.id]));
		const items = [];

		for (const [shape, dims, dies] of CATALOG.profiles) {
			for (const [slug, die, notes] of dies) {
				items.push({ maker_id: makers[slug], die, shape, dims, notes });
			}
		}

		// A new version replaces the dies of the previous one (they may now belong to another profile);
		// dies added by hand or by a pasted list stay, and so do profiles that still have dies
		for (const part of chunks(items, 300)) {
			await db.prepare(`DELETE FROM dies WHERE (manufacturer_id, die_number) IN (VALUES ${part.map(i => `(${Number(i.maker_id)}, ${sql(i.die)})`).join(', ')})`).run();
		}

		await db.prepare(`DELETE FROM profiles WHERE source = 'catalog' AND status = 'public' AND id NOT IN (SELECT profile_id FROM dies)`).run();

		const result = await importDies(db, items);

		// Titles follow the current wording (e.g. metric sections titled in mm)
		const rows = (await db.prepare(`SELECT id, shape, dims, title FROM profiles WHERE status = 'public'`).all()).results;
		const changed = rows.map(r => [r.id, SHAPES[r.shape] ? title(r.shape, JSON.parse(r.dims)) : r.title, r.title]).filter(([, next, prev]) => next !== prev);

		for (const part of chunks(changed, 150)) {
			await db.prepare(`UPDATE profiles SET title = CASE id ${part.map(([id, next]) => `WHEN ${Number(id)} THEN ${sql(next)}`).join(' ')} END WHERE id IN (${part.map(([id]) => Number(id)).join(',')})`).run();
		}

		return result;
	} catch (error) {
		await db.prepare(`DELETE FROM meta WHERE key = 'catalog'`).run();
		throw error;
	}
}

export const catalogVersion = CATALOG.version;

/**
 * A pasted list: a header row naming the columns, then one die per line. Columns: die, shape and the
 * shape's dimensions (inches, or add "mm" to the header: "a mm"), notes optional. Comma, tab or ; separated.
 */
export function parseDieList(text) {
	const lines = String(text || '').split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#'));

	if (lines.length < 2) {
		return { rows: [], error: 'Paste a header line and at least one die.' };
	}

	const sep = lines[0].includes('\t') ? '\t' : lines[0].includes(';') ? ';' : ',';
	const head = lines[0].split(sep).map(h => h.trim().toLowerCase());
	const col = name => head.findIndex(h => h.replace(/\s*\(?(mm|in)\)?$/, '') === name);

	if (col('die') < 0 || col('shape') < 0) {
		return { rows: [], error: 'The header needs at least the columns "die" and "shape".' };
	}

	const rows = lines.slice(1).map(line => {
		const cells = line.split(sep).map(c => c.trim());
		const shape = SHAPE_ALIASES[(cells[col('shape')] || '').toLowerCase().replace(/[\s_-]+/g, '')] || (cells[col('shape')] || '').toLowerCase();
		const dims = {};

		for (const [key] of (SHAPES[shape]?.params || []).concat(SHAPES[shape]?.radii || [])) {
			const i = col(key);
			let v = i >= 0 ? cells[i] : '';

			if (i >= 0 && /mm/.test(head[i]) && v !== '') v = String(Number(v) / 25.4);
			dims[key] = v;
		}

		return { die: cells[col('die')], shape, dims, notes: col('notes') >= 0 ? cells[col('notes')] : '' };
	});

	return { rows, error: '' };
}

const SHAPE_ALIASES = {
	angle: 'angle', channel: 'channel', tee: 'tee', tbar: 'tee', ibeam: 'ibeam', beam: 'ibeam', zbar: 'zbar',
	flat: 'flat', flatbar: 'flat', rectbar: 'flat', rectangularbar: 'flat', squarebar: 'squarebar', roundbar: 'roundbar', rod: 'roundbar',
	hexbar: 'hexbar', hex: 'hexbar', roundtube: 'roundtube', pipe: 'roundtube', tube: 'roundtube', squaretube: 'squaretube',
	recttube: 'recttube', rectangulartube: 'recttube'
};

/**
 * The profile library (custom dies drawn in the mills' catalogs: Jindal, Metra; data/library.json), loaded when its
 * version changes. Rows are keyed by image, so ids (and links) stay the same across reloads.
 */
export async function loadLibrary(db, { force = false } = {}) {
	const loaded = await db.prepare(`SELECT value FROM meta WHERE key = 'library'`).first('value');

	if (loaded === LIBRARY.version && !force) {
		return null;
	}

	await db.prepare(`INSERT OR REPLACE INTO meta (key, value) VALUES ('library', ?)`).bind(LIBRARY.version).run();

	try {
		// Each row may name its mill (8th field); otherwise the file's default mill
		const makers = Object.fromEntries((await db.prepare(`SELECT id, slug FROM manufacturers`).all()).results.map(r => [r.slug, r.id]));

		if (!makers[LIBRARY.maker]) throw new Error('library maker missing');

		for (const part of chunks(LIBRARY.items, 200)) {
			await db.prepare(`INSERT INTO library (manufacturer_id, die_number, category, grp, img, kgm, w, h) VALUES ${part.map(([img, kgm, cat, grp, die, w, h, slug]) => `(${[makers[slug] || makers[LIBRARY.maker], die, cat, grp, img, kgm, w, h].map(sql).join(', ')})`).join(',\n')}
				ON CONFLICT (img) DO UPDATE SET manufacturer_id = excluded.manufacturer_id, die_number = excluded.die_number, category = excluded.category, grp = excluded.grp, kgm = excluded.kgm, w = excluded.w, h = excluded.h`).run();
		}

		return { items: LIBRARY.items.length };
	} catch (error) {
		await db.prepare(`DELETE FROM meta WHERE key = 'library'`).run();
		throw error;
	}
}
