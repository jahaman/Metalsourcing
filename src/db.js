/**
 * D1 schema. The Worker creates and migrates its tables on first use (no migration step in the build).
 */
import { normalize, weightPerFoot, title, dimKey } from '../public/shapes.js';
import { loadCatalog, loadLibrary } from './import.js';

const SCHEMA_VERSION = '6';

const SCHEMA = [
	`CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)`,
	`CREATE TABLE IF NOT EXISTS manufacturers (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		name TEXT NOT NULL,
		slug TEXT NOT NULL UNIQUE,
		website TEXT DEFAULT '',
		province TEXT DEFAULT '',
		active INTEGER NOT NULL DEFAULT 1,
		sort INTEGER NOT NULL DEFAULT 0
	)`,
	`CREATE TABLE IF NOT EXISTS profiles (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		shape TEXT NOT NULL,
		dims TEXT NOT NULL,
		dim_key TEXT NOT NULL,
		title TEXT NOT NULL,
		weight REAL NOT NULL DEFAULT 0,
		status TEXT NOT NULL DEFAULT 'public',
		source TEXT NOT NULL DEFAULT 'catalog',
		alustock_url TEXT DEFAULT '',
		notes TEXT DEFAULT '',
		submitted_email TEXT DEFAULT '',
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	)`,
	`CREATE INDEX IF NOT EXISTS profiles_shape ON profiles (shape, status)`,
	`CREATE INDEX IF NOT EXISTS profiles_key ON profiles (dim_key)`,
	`CREATE TABLE IF NOT EXISTS dies (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		profile_id INTEGER NOT NULL,
		manufacturer_id INTEGER NOT NULL,
		die_number TEXT NOT NULL,
		notes TEXT DEFAULT '',
		UNIQUE (profile_id, manufacturer_id, die_number)
	)`,
	`CREATE INDEX IF NOT EXISTS dies_profile ON dies (profile_id)`,
	`CREATE TABLE IF NOT EXISTS options (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		kind TEXT NOT NULL,
		label TEXT NOT NULL,
		sort INTEGER NOT NULL DEFAULT 0,
		active INTEGER NOT NULL DEFAULT 1
	)`,
	`CREATE TABLE IF NOT EXISTS requests (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		ref TEXT NOT NULL UNIQUE,
		name TEXT NOT NULL,
		company TEXT DEFAULT '',
		email TEXT NOT NULL,
		phone TEXT DEFAULT '',
		city TEXT DEFAULT '',
		message TEXT DEFAULT '',
		status TEXT NOT NULL DEFAULT 'new',
		admin_notes TEXT DEFAULT '',
		lang TEXT DEFAULT 'en',
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	)`,
	`CREATE TABLE IF NOT EXISTS request_items (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		request_id INTEGER NOT NULL,
		profile_id INTEGER,
		title TEXT NOT NULL,
		shape TEXT NOT NULL,
		dims TEXT NOT NULL,
		alloy TEXT DEFAULT '',
		finish TEXT DEFAULT '',
		length TEXT DEFAULT '',
		quantity INTEGER NOT NULL DEFAULT 1,
		note TEXT DEFAULT ''
	)`,
	`CREATE INDEX IF NOT EXISTS items_request ON request_items (request_id)`,
	// v2: uploaded drawings (R2 when bound, otherwise D1 chunks)
	`CREATE TABLE IF NOT EXISTS files (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		request_id INTEGER NOT NULL,
		item_id INTEGER,
		name TEXT NOT NULL,
		type TEXT DEFAULT '',
		size INTEGER NOT NULL DEFAULT 0,
		storage TEXT NOT NULL DEFAULT 'd1',
		key TEXT DEFAULT '',
		created_at TEXT NOT NULL DEFAULT (datetime('now'))
	)`,
	`CREATE INDEX IF NOT EXISTS files_request ON files (request_id)`,
	`CREATE TABLE IF NOT EXISTS file_chunks (
		file_id INTEGER NOT NULL,
		n INTEGER NOT NULL,
		data BLOB NOT NULL,
		PRIMARY KEY (file_id, n)
	)`,
	// v3: profile library — existing custom dies shown as drawings (no parametric shape)
	`CREATE TABLE IF NOT EXISTS library (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		manufacturer_id INTEGER NOT NULL,
		die_number TEXT NOT NULL,
		category TEXT NOT NULL DEFAULT 'misc',
		grp TEXT DEFAULT '',
		img TEXT NOT NULL UNIQUE,
		kgm REAL NOT NULL DEFAULT 0,
		w INTEGER DEFAULT 0,
		h INTEGER DEFAULT 0,
		active INTEGER NOT NULL DEFAULT 1
	)`,
	`CREATE INDEX IF NOT EXISTS library_cat ON library (category, active)`,
	// v5: customer accounts (email + password, or Google)
	`CREATE TABLE IF NOT EXISTS users (
		id INTEGER PRIMARY KEY AUTOINCREMENT,
		email TEXT NOT NULL UNIQUE,
		name TEXT DEFAULT '',
		company TEXT DEFAULT '',
		phone TEXT DEFAULT '',
		country TEXT DEFAULT '',
		region TEXT DEFAULT '',
		city TEXT DEFAULT '',
		password TEXT DEFAULT '',
		google_sub TEXT UNIQUE,
		email_verified INTEGER NOT NULL DEFAULT 0,
		created_at TEXT NOT NULL DEFAULT (datetime('now')),
		last_login TEXT
	)`,
	`CREATE TABLE IF NOT EXISTS sessions (
		token TEXT PRIMARY KEY,
		user_id INTEGER NOT NULL,
		expires INTEGER NOT NULL
	)`,
	`CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id)`,
	`CREATE TABLE IF NOT EXISTS user_tokens (
		token TEXT PRIMARY KEY,
		user_id INTEGER NOT NULL,
		kind TEXT NOT NULL,
		expires INTEGER NOT NULL
	)`
];

// v2: RFQ details. Each runs once; "duplicate column" errors (already migrated) are ignored.
const COLUMNS = [
	['requests', 'country', "TEXT DEFAULT ''"],
	['requests', 'region', "TEXT DEFAULT ''"],
	['requests', 'industry', "TEXT DEFAULT ''"],
	['requests', 'origin', "TEXT DEFAULT ''"],
	['requests', 'certs', "TEXT DEFAULT ''"],
	['requests', 'annual_spend', "TEXT DEFAULT ''"],
	['requests', 'nda', 'INTEGER NOT NULL DEFAULT 0'],
	['request_items', 'kind', "TEXT NOT NULL DEFAULT 'profile'"],
	['request_items', 'part', "TEXT DEFAULT ''"],
	['request_items', 'qty_unit', "TEXT DEFAULT 'pcs'"],
	['request_items', 'annual_usage', "TEXT DEFAULT ''"],
	['request_items', 'annual_unit', "TEXT DEFAULT ''"],
	['request_items', 'required_by', "TEXT DEFAULT ''"],
	['request_items', 'product', "TEXT DEFAULT ''"],
	['request_items', 'library_id', 'INTEGER'],
	['requests', 'user_id', 'INTEGER'],
	['requests', 'packing', "TEXT DEFAULT ''"],
	['requests', 'packing_extras', "TEXT DEFAULT ''"],
	['requests', 'packing_notes', "TEXT DEFAULT ''"]
];

// The real extruders and their dies come from data/catalog.json (src/import.js)
const MANUFACTURERS = [
	['Extrudex', 'extrudex', 'https://www.extrudex.com', 'ON'],
	['Can Art Aluminum Extrusion', 'canart', 'https://www.canart.com', 'ON'],
	['Signature Aluminum Canada', 'signature', 'https://www.signaturealum.com', 'ON']
];

const OPTIONS = {
	alloy: ['6063-T5', '6063-T52', '6063-T6', '6061-T6', '6005A-T61', '6082-T6', '6101-T6'],
	finish: ['Mill finish', 'Clear anodized', 'Black anodized', 'Bronze anodized', 'Powder coat (RAL on request)'],
	length: ["12'", "16'", "20'", "24'", 'Cut to length']
};

let ready = null;

/**
 * Creates the tables (once per isolate), the extruders and options on an empty database, and loads
 * the standard die catalogs when data/catalog.json has a new version.
 */
export function ensureSchema(db) {
	if (!ready) {
		ready = (async () => {
			const version = await db.prepare(`SELECT value FROM meta WHERE key = 'schema'`).first('value').catch(() => null);

			if (version !== SCHEMA_VERSION) {
				await db.batch(SCHEMA.map(sql => db.prepare(sql)));

				// v4: 6101-T6 (bus conductor) in the alloy list of existing databases
				await db.prepare(`INSERT INTO options (kind, label, sort) SELECT 'alloy', '6101-T6', 6 WHERE EXISTS (SELECT 1 FROM options) AND NOT EXISTS (SELECT 1 FROM options WHERE kind = 'alloy' AND label = '6101-T6')`).run().catch(() => {});

				for (const [table, column, type] of COLUMNS) {
					await db.prepare(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`).run().catch(() => {});
				}
				await db.prepare(`INSERT OR REPLACE INTO meta (key, value) VALUES ('schema', ?)`).bind(SCHEMA_VERSION).run();
			}

			const count = await db.prepare(`SELECT COUNT(*) AS n FROM manufacturers`).first('n');

			if (!count) {
				await seed(db);
			}

			await loadCatalog(db);
			await loadLibrary(db);
		})().catch(error => {
			ready = null;
			throw error;
		});
	}

	return ready;
}

async function seed(db) {
	const stmts = [];

	MANUFACTURERS.forEach(([name, slug, website, province], i) => {
		stmts.push(db.prepare(`INSERT OR IGNORE INTO manufacturers (name, slug, website, province, sort) VALUES (?, ?, ?, ?, ?)`).bind(name, slug, website, province, i));
	});

	for (const [kind, labels] of Object.entries(OPTIONS)) {
		labels.forEach((label, i) => stmts.push(db.prepare(`INSERT INTO options (kind, label, sort) VALUES (?, ?, ?)`).bind(kind, label, i)));
	}

	await db.batch(stmts);
}

export async function insertProfile(db, shape, dims, extra = {}) {
	const row = await db.prepare(`INSERT INTO profiles (shape, dims, dim_key, title, weight, status, source, alustock_url, notes, submitted_email)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`)
		.bind(shape, JSON.stringify(dims), dimKey(shape, dims), title(shape, dims), Math.round(weightPerFoot(shape, dims) * 1000) / 1000,
			extra.status || 'public', extra.source || 'catalog', extra.alustock_url || '', extra.notes || '', extra.email || '')
		.first();

	return row.id;
}

export function parseProfile(row) {
	return row ? { ...row, dims: JSON.parse(row.dims) } : null;
}
