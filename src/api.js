import { SHAPES, normalize, dimKey, f } from '../public/shapes.js';
import { insertProfile } from './db.js';
import { matches } from './catalog.js';
import { json } from './html.js';
import { notifyRequest } from './mail.js';
import { saveFile, allowed, MAX_FILE, MAX_FILES } from './files.js';
import { currentUser } from './auth.js';

export async function handle(request, env, url, path, ctx) {
	if (path === '/api/match' && request.method === 'GET') {
		return match(env, url);
	}

	if (path === '/api/profiles' && request.method === 'POST') {
		return createProfile(request, env);
	}

	if (path === '/api/requests' && request.method === 'POST') {
		return createRequest(request, env, ctx);
	}

	return json({ error: 'Not found' }, 404);
}

function readDims(shape, source) {
	if (!SHAPES[shape]) {
		return null;
	}

	const raw = {};

	for (const [k] of SHAPES[shape].params.concat(SHAPES[shape].radii || [])) {
		raw[k] = source[k];
	}

	return normalize(shape, raw);
}

// GET /api/match?shape=angle&a=2&b=2&t=0.125
async function match(env, url) {
	const shape = url.searchParams.get('shape');
	const dims = readDims(shape, Object.fromEntries(url.searchParams));

	if (!dims) {
		return json({ error: 'invalid' }, 400);
	}

	const rows = await matches(env.DB, shape, dims);

	return json({ key: dimKey(shape, dims), matches: rows.slice(0, 12).map(p => ({ id: p.id, title: p.title, shape: p.shape, dims: p.dims, weight: p.weight, mills: p.mills, exact: p.dim_key === dimKey(shape, dims) })) });
}

async function body(request) {
	try {
		return await request.json();
	} catch {
		return {};
	}
}

// POST /api/profiles {shape, dims, website} — a customer-drawn profile, saved for review
async function createProfile(request, env) {
	const data = await body(request);

	if (data.website) {
		return json({ error: 'rejected' }, 400);
	}

	const dims = readDims(data.shape, data.dims || {});

	if (!dims) {
		return json({ error: 'invalid' }, 400);
	}

	const existing = await env.DB.prepare(`SELECT id, status FROM profiles WHERE dim_key = ? AND status != 'rejected' ORDER BY status = 'public' DESC LIMIT 1`).bind(dimKey(data.shape, dims)).first();

	if (existing) {
		return json({ id: existing.id, existing: true });
	}

	const id = await insertProfile(env.DB, data.shape, dims, { status: 'pending', source: 'customer' });

	return json({ id, existing: false });
}

const clean = (value, max) => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);

export const UNITS = ['pcs', 'lb', 'kg', 'ft', 'm'];
export const PRODUCTS = ['sheet', 'plate', 'coil', 'bar', 'tube', 'shapes', 'fabrication', 'finishing', 'other'];
export const ORIGINS = ['domestic', 'any', 'offshore'];
export const SPEND = ['lt50k', '50k-250k', '250k-1m', '1m-5m', 'gt5m'];
export const CERTS = ['mtr', 'coc', 'ppap', 'iso', 'dfars', 'reach'];
// Bundle packing (drawings in public/packing/) and options that can be added to any of them
export const PACKING = ['standard', 'foursided', 'lumber', 'wrapped', 'crated'];
export const PACKING_EXTRAS = ['corners', 'layers', 'foam', 'film', 'paper'];

const pick = (value, list, fallback = '') => list.includes(value) ? value : fallback;
const date = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) ? String(value) : '';
const amount = value => { const n = Number(String(value ?? '').replace(/[, ]/g, '')); return n > 0 ? Math.min(n, 1e9) : 0; };

/**
 * POST /api/requests — multipart: "payload" (JSON: contact fields + items) and files named
 * "file_<line index>" for the drawing lines. Plain JSON is accepted too (no files).
 * Items: { kind: 'profile' | 'drawing' | 'product', ... } — see readItem.
 */
async function createRequest(request, env, ctx) {
	let data = {};
	let form = null;

	if ((request.headers.get('content-type') || '').includes('multipart/form-data')) {
		try {
			form = await request.formData();
			data = JSON.parse(form.get('payload') || '{}');
		} catch {
			return json({ error: 'upload' }, 400);
		}
	} else {
		data = await body(request);
	}

	if (data.website) {
		return json({ error: 'rejected' }, 400);
	}

	const contact = {
		name: clean(data.name, 100),
		company: clean(data.company, 120),
		email: clean(data.email, 160).toLowerCase(),
		phone: clean(data.phone, 40),
		city: clean(data.city, 120),
		region: clean(data.region, 60),
		country: clean(data.country, 60),
		industry: clean(data.industry, 80),
		origin: pick(data.origin, ORIGINS, 'any'),
		certs: (Array.isArray(data.certs) ? data.certs : []).filter(c => CERTS.includes(c)).join(','),
		annual_spend: pick(data.annual_spend, SPEND),
		nda: data.nda ? 1 : 0,
		packing: pick(data.packing, PACKING, 'standard'),
		packing_extras: (Array.isArray(data.packing_extras) ? data.packing_extras : []).filter(x => PACKING_EXTRAS.includes(x)).join(','),
		packing_notes: clean(data.packing_notes, 300),
		message: clean(data.message, 3000),
		lang: data.lang === 'fr' ? 'fr' : 'en'
	};

	if (!contact.name || !contact.company || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contact.email)) {
		return json({ error: 'contact' }, 400);
	}

	const lines = Array.isArray(data.items) ? data.items.slice(0, 60) : [];
	const items = [];

	for (const [index, raw] of lines.entries()) {
		const item = await readItem(env, raw);

		if (item) {
			items.push({ ...item, index });
		}
	}

	if (!items.length) {
		return json({ error: 'items' }, 400);
	}

	// Files: checked before anything is saved
	const uploads = [];

	if (form) {
		for (const item of items) {
			for (const file of form.getAll('file_' + item.index)) {
				if (typeof file === 'string' || !file.size) continue;
				if (!allowed(file.name)) return json({ error: 'filetype', file: file.name }, 400);
				if (file.size > MAX_FILE) return json({ error: 'filesize', file: file.name }, 400);
				uploads.push({ item, file });
			}
		}

		if (uploads.length > MAX_FILES) {
			return json({ error: 'filecount' }, 400);
		}
	}

	const ref = 'MS-' + new Date().toISOString().slice(2, 10).replace(/-/g, '') + '-' + crypto.getRandomValues(new Uint32Array(1))[0].toString(36).slice(0, 4).toUpperCase();
	const user = await currentUser(request, env).catch(() => null);

	if (user) {
		contact.email = user.email; // a signed-in request is always filed under the account's address
	}

	const row = await env.DB.prepare(`INSERT INTO requests (ref, name, company, email, phone, city, region, country, industry, origin, certs, annual_spend, nda, packing, packing_extras, packing_notes, message, lang, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`)
		.bind(ref, contact.name, contact.company, contact.email, contact.phone, contact.city, contact.region, contact.country, contact.industry, contact.origin, contact.certs, contact.annual_spend, contact.nda, contact.packing, contact.packing_extras, contact.packing_notes, contact.message, contact.lang, user ? user.id : null).first();

	for (const i of items) {
		const saved = await env.DB.prepare(`INSERT INTO request_items (request_id, profile_id, library_id, kind, title, part, product, shape, dims, alloy, finish, length, quantity, qty_unit, annual_usage, annual_unit, required_by, note)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`)
			.bind(row.id, i.profile_id, i.library_id, i.kind, i.title, i.part, i.product, i.shape, JSON.stringify(i.dims), i.alloy, i.finish, i.length, i.quantity, i.qty_unit, i.annual_usage, i.annual_unit, i.required_by, i.note).first();
		i.id = saved.id;
	}

	const files = [];

	for (const { item, file } of uploads) {
		files.push({ ...(await saveFile(env, { requestId: row.id, itemId: item.id, file })), item: item.title });
	}

	ctx.waitUntil(notifyRequest(env, { id: row.id, ref, ...contact }, items, files, new URL(request.url).origin).catch(error => console.error('mail', error)));

	return json({ ref, files: files.length });
}

async function readItem(env, raw) {
	const kind = pick(raw.kind, ['profile', 'drawing', 'product', 'library'], 'profile');
	const common = {
		kind,
		alloy: clean(raw.alloy, 60),
		finish: clean(raw.finish, 80),
		length: clean(raw.length, 40),
		quantity: Math.max(1, Math.round(amount(raw.quantity)) || 1),
		qty_unit: pick(raw.qty_unit, UNITS, 'pcs'),
		annual_usage: amount(raw.annual_usage) ? String(amount(raw.annual_usage)) : '',
		annual_unit: pick(raw.annual_unit, UNITS, 'lb'),
		required_by: date(raw.required_by),
		note: clean(raw.note, 500),
		profile_id: null, library_id: null, part: '', product: '', shape: '', dims: {}
	};

	if (kind === 'library') {
		const row = await env.DB.prepare(`SELECT id FROM library WHERE id = ? AND active = 1`).bind(Number(raw.library_id) || 0).first();
		const ref = row ? 'L-' + String(row.id).padStart(4, '0') : '';
		return row ? { ...common, library_id: row.id, part: ref, title: 'Library profile ' + ref } : null;
	}

	if (kind === 'drawing') {
		const part = clean(raw.part, 120);
		return part ? { ...common, part, title: part } : null;
	}

	if (kind === 'product') {
		const product = pick(raw.product, PRODUCTS, 'other');
		const part = clean(raw.part, 300);
		return part ? { ...common, product, part, title: part } : null;
	}

	const dims = readDims(raw.shape, raw.dims || {});

	if (!dims) {
		return null;
	}

	let profileId = Number(raw.profile_id) || null;

	if (profileId) {
		const found = await env.DB.prepare(`SELECT id FROM profiles WHERE id = ? AND shape = ?`).bind(profileId, raw.shape).first();
		profileId = found ? found.id : null;
	}

	return { ...common, profile_id: profileId, shape: raw.shape, dims, title: SHAPES[raw.shape].title(dims) };
}

export { f };
