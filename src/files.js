/**
 * Drawings attached to a request. Stored in R2 when the FILES bucket is bound (wrangler.jsonc),
 * otherwise in D1 in 1.5 MB chunks, so uploads work before R2 is turned on for the account.
 * Files are only readable from the admin.
 */

export const ACCEPT = ['dxf', 'dwg', 'step', 'stp', 'stl', 'igs', 'iges', 'x_t', 'sat', 'pdf', 'png', 'jpg', 'jpeg', 'zip', 'xlsx', 'xls', 'csv'];
export const MAX_FILE = 25 * 1024 * 1024;
export const MAX_FILES = 12;
const CHUNK = 1500000;

export function allowed(name) {
	const ext = String(name || '').toLowerCase().split('.').pop();

	return ACCEPT.includes(ext);
}

export async function saveFile(env, { requestId, itemId, file }) {
	const name = String(file.name || 'drawing').replace(/[\\/\u0000-\u001f]/g, '_').slice(-120);
	const type = String(file.type || 'application/octet-stream').slice(0, 100);
	const bytes = new Uint8Array(await file.arrayBuffer());
	const storage = env.FILES ? 'r2' : 'd1';
	const key = storage === 'r2' ? `requests/${requestId}/${crypto.randomUUID()}-${name}` : '';

	const row = await env.DB.prepare(`INSERT INTO files (request_id, item_id, name, type, size, storage, key) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`)
		.bind(requestId, itemId || null, name, type, bytes.length, storage, key).first();

	if (storage === 'r2') {
		await env.FILES.put(key, bytes, { httpMetadata: { contentType: type } });
	} else {
		const stmts = [];

		for (let n = 0, i = 0; i < bytes.length; n++, i += CHUNK) {
			stmts.push(env.DB.prepare(`INSERT INTO file_chunks (file_id, n, data) VALUES (?, ?, ?)`).bind(row.id, n, bytes.subarray(i, i + CHUNK)));
		}

		for (let i = 0; i < stmts.length; i += 8) {
			await env.DB.batch(stmts.slice(i, i + 8));
		}
	}

	return { id: row.id, name, size: bytes.length };
}

export async function readFile(env, id) {
	const meta = await env.DB.prepare(`SELECT * FROM files WHERE id = ?`).bind(id).first();

	if (!meta) {
		return null;
	}

	let body;

	if (meta.storage === 'r2') {
		const object = env.FILES ? await env.FILES.get(meta.key) : null;
		body = object ? object.body : null;
	} else {
		const chunks = (await env.DB.prepare(`SELECT data FROM file_chunks WHERE file_id = ? ORDER BY n`).bind(id).all()).results;
		const parts = chunks.map(c => new Uint8Array(c.data));
		const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
		let at = 0;

		for (const p of parts) { out.set(p, at); at += p.length; }
		body = out;
	}

	return body ? { meta, body } : null;
}

export function size(bytes) {
	return bytes > 1048576 ? (bytes / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB';
}
