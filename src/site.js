import { SHAPES, drawing, f, trim } from '../public/shapes.js';
import { e, html, page, originOf } from './html.js';
import { resourcesPage } from './resources.js';
import { libraryPage, SLUGS, libUrl } from './library.js';
import { ACCEPT, MAX_FILE, MAX_FILES } from './files.js';
import { PRODUCTS, SPEND, CERTS, PACKING, PACKING_EXTRAS } from './api.js';

const INDUSTRIES = ['transport', 'building', 'electrical', 'machinery', 'marine', 'energy', 'consumer', 'aerospace', 'other'];
import { shapeCounts, listProfiles, getProfile, options, manufacturers, search } from './catalog.js';

const DEFAULT_DIMS = {
	angle: { a: 2, b: 2, t: 0.125 }, channel: { h: 3, b: 1.5, tw: 0.17, tf: 0.26 }, tee: { b: 2, h: 2, tf: 0.25, tw: 0.25 },
	ibeam: { h: 4, b: 2.31, tw: 0.17, tf: 0.29 }, zbar: { h: 1.5, b: 1, t: 0.125 }, flat: { w: 2, t: 0.25 },
	squarebar: { a: 1 }, roundbar: { d: 1 }, hexbar: { af: 1 }, roundtube: { od: 1.5, wall: 0.125 },
	squaretube: { a: 2, wall: 0.125 }, recttube: { a: 3, b: 1.5, wall: 0.125 }
};

export async function handle(request, c) {
	const { path } = c;

	if (request.method !== 'GET' && request.method !== 'HEAD') {
		return null;
	}

	if (path === '/') return home(c);
	if (path === '/catalog') return catalog(c);
	if (path === '/search') return searchPage(c);
	if (path === '/custom') return custom(c);
	if (path === '/request') return requestPage(c);
	if (path === '/resources') return resourcesPage(c);
	if (path === '/library' || path.startsWith('/library/')) return libraryPage(c);
	if (path === '/sitemap.xml') return sitemap(c);
	if (path === '/robots.txt') return robots(c);

	const m = path.match(/^\/p\/(\d+)(?:-[\w-]*)?$/);

	if (m) return profilePage(c, Number(m[1]));

	return null;
}

const shapeName = (c, shape) => c.lang === 'fr' ? SHAPES[shape].name_fr : SHAPES[shape].name;

function slug(text) {
	return String(text).toLowerCase().replace(/["]/g, 'in').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function profileUrl(p) {
	return `/p/${p.id}-${slug(p.title)}`;
}

function shapeIcon(shape) {
	return drawing(shape, DEFAULT_DIMS[shape], { compact: true, size: 64 });
}

function card(c, p) {
	return `<a class="ms-card" href="${profileUrl(p)}">
  <span class="ms-card__fig">${drawing(p.shape, p.dims, { compact: true, size: 120 })}</span>
  <span class="ms-card__body">
    <span class="ms-card__shape">${e(shapeName(c, p.shape))}${p.source === 'customer' ? ` <em class="ms-badge">${e(c.t('custom_badge'))}</em>` : ''}</span>
    <strong>${e(p.title.replace(/ [a-z -]+$/i, ''))}</strong>
    <span class="ms-card__meta">${trim(p.weight.toFixed(3))} ${e(c.t('lbft'))} · ${p.mills || 0} ${e(c.t('mills').toLowerCase())}</span>
  </span>
</a>`;
}

/**
 * Sizes of one shape as a table. Public: dimensions, weight and how many extruders run it.
 * With makers and dies (admin): each extruder's die numbers in its own column.
 */
export function dieTable(c, shape, profiles, admin = null) {
	const t = c.t;
	const params = SHAPES[shape].params.concat((SHAPES[shape].radii || []).filter(([k]) => profiles.some(p => p.dims[k] > 0)));
	const link = p => admin ? admin.href(p) : profileUrl(p);
	const rows = profiles.map(p => `<tr>
  <td class="ms-dietable__fig"><a href="${link(p)}" aria-label="${e(p.title)}">${drawing(p.shape, p.dims, { compact: true, size: 44 })}</a></td>
  ${params.map(([k]) => `<td class="ms-num">${p.dims[k] > 0 ? f(p.dims[k]) : '<span class="ms-muted">—</span>'}</td>`).join('')}
  <td class="ms-num">${trim(p.weight.toFixed(3))}</td>
  ${admin ? admin.makers.map(m => `<td class="ms-mono">${(admin.dies.get(p.id + ':' + m.id) || []).map(e).join('<br>') || '<span class="ms-muted">—</span>'}</td>`).join('') : `<td class="ms-num">${p.mills || 0}</td>`}
  <td><a href="${link(p)}">${e(admin ? 'Edit' : t('details'))} →</a></td>
</tr>`).join('');
	const heads = admin ? admin.makers.map(m => `<th>${e(m.name)}</th>`).join('') : `<th class="ms-num">${e(t('mills'))}</th>`;

	return `<div class="ms-dietable-wrap"><table class="ms-table ms-dietable"><thead><tr><th></th>${params.map(([, label]) => `<th class="ms-num">${e(label)}</th>`).join('')}<th class="ms-num">${e(t('lbft'))}</th>${heads}<th></th></tr></thead>
<tbody>${rows || `<tr><td colspan="9">${e(t('no_results'))}</td></tr>`}</tbody></table></div>`;
}

/* ------------------------------------------------------------------ sitemap, robots */

async function sitemap(c) {
	const db = c.env.DB;
	const origin = c.url.origin;
	const paths = ['/', '/catalog', '/library', '/custom', '/request', '/resources']
		.concat(Object.keys(SHAPES).map(k => `/catalog?shape=${k}`))
		.concat(Object.values(SLUGS).map(s => `/library/${s}`));
	const profiles = (await db.prepare(`SELECT id, title FROM profiles WHERE status = 'public' ORDER BY id`).all()).results.map(p => profileUrl(p));
	const lib = (await db.prepare(`SELECT id, category FROM library WHERE active = 1 ORDER BY id`).all()).results.map(r => libUrl(r.category, r.id));
	const esc = u => u.replace(/&/g, '&amp;');
	const urls = paths.concat(profiles, lib).map(p => `<url><loc>${esc(origin + p)}</loc><xhtml:link rel="alternate" hreflang="en" href="${esc(origin + p + (p.includes('?') ? '&' : '?') + 'lang=en')}"/><xhtml:link rel="alternate" hreflang="fr" href="${esc(origin + p + (p.includes('?') ? '&' : '?') + 'lang=fr')}"/></url>`);

	return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>`, {
		headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' }
	});
}

function robots(c) {
	return new Response(`User-agent: *\nDisallow: /admin\nDisallow: /api/\nDisallow: /search\n\nSitemap: ${c.url.origin}/sitemap.xml\n`, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}

/* ------------------------------------------------------------------ home */

async function home(c) {
	const { t } = c;
	const counts = await shapeCounts(c.env.DB);
	const mills = (await manufacturers(c.env.DB)).filter(m => m.dies);

	const shapes = Object.keys(SHAPES).map(key => `<a class="ms-shape" href="/catalog?shape=${key}">
    <span class="ms-shape__icon">${shapeIcon(key)}</span>
    <span class="ms-shape__name">${e(shapeName(c, key))}</span>
    <span class="ms-shape__count">${e(t('profiles_count', counts[key] || 0))}</span>
  </a>`).join('');

	const sources = [['extrusions', '/request'], ['standard', '/catalog'], ['flat', '/request'], ['fab', '/request'], ['finish', '/request'], ['logistics', '/request']]
		.map(([k, href]) => `<a class="ms-source" href="${href}"><b>${e(t('src_' + k))}</b><span>${e(t('src_' + k + '_t'))}</span></a>`).join('');

	const body = `
<section class="ms-hero">
  <div class="ms-wrap ms-hero__grid">
    <div>
      <p class="ms-eyebrow">${e(t('tagline'))}</p>
      <h1>${e(t('hero_title'))}</h1>
      <p class="ms-lead">${e(t('hero_lead'))}</p>
      <div class="ms-actions"><a class="ms-btn ms-btn--primary" href="/request">${e(t('hero_cta_quote'))}</a><a class="ms-btn" href="/catalog">${e(t('hero_cta_catalog'))}</a><a class="ms-btn" href="/custom">${e(t('hero_cta_custom'))}</a></div>
    </div>
    <div class="ms-hero__art" aria-hidden="true">${drawing('channel', { h: 3, b: 1.5, tw: 0.17, tf: 0.26, r: 0.25 }, { size: 360 })}</div>
  </div>
</section>
<section class="ms-section ms-wrap ms-how">
  <h2>${e(t('how_title'))}</h2>
  <ol class="ms-steps"><li>${e(t('how_1'))}</li><li>${e(t('how_2'))}</li><li>${e(t('how_3'))}</li></ol>
</section>
<section class="ms-section ms-wrap">
  <h2>${e(t('source_title'))}</h2>
  <div class="ms-sources">${sources}</div>
</section>
<section class="ms-section ms-wrap">
  <div class="ms-band">
    <div><h2>${e(t('volume_title'))}</h2><p>${e(t('volume_lead'))}</p></div>
    <a class="ms-btn ms-btn--primary" href="/request">${e(t('hero_cta_quote'))}</a>
  </div>
</section>
<section class="ms-section ms-wrap">
  <h2>${e(t('hero_cta_catalog'))}</h2>
  <div class="ms-shapes">${shapes}</div>
  <p class="ms-mills">${e(t('mills_count', mills.length, mills.reduce((n, m) => n + m.dies, 0).toLocaleString(c.lang === 'fr' ? 'fr-CA' : 'en-CA')))} <a href="/resources">${e(t('nav_resources'))} →</a></p>
</section>
<section class="ms-section ms-wrap">
  <div class="ms-band ms-band--light">
    <div><h2>${e(t('stock_title'))}</h2><p>${e(t('stock_lead'))}</p></div>
    <a class="ms-btn" href="https://www.alustock.ca/" rel="noopener">${e(t('stock_cta'))}</a>
  </div>
</section>`;

	return html(page({ ...c, title: t('seo_home_title'), description: t('seo_home_desc'), canonical: '/', body, home: true }));
}

/* ------------------------------------------------------------------ catalog */

async function catalog(c) {
	const { t } = c;
	const db = c.env.DB;
	const shape = SHAPES[c.url.searchParams.get('shape')] ? c.url.searchParams.get('shape') : '';
	const counts = await shapeCounts(db);

	const tabs = [`<a href="/catalog"${!shape ? ' aria-current="page"' : ''}>${e(t('all_shapes'))}</a>`]
		.concat(Object.keys(SHAPES).filter(k => counts[k]).map(k => `<a href="/catalog?shape=${k}"${shape === k ? ' aria-current="page"' : ''}>${e(shapeName(c, k))} <span>${counts[k]}</span></a>`)).join('');

	let content;

	if (!shape) {
		// Every shape: a few of the most common sizes (offered by the most extruders), then "all N"
		const profiles = await listProfiles(db, { limit: 5000 });
		content = Object.keys(SHAPES).filter(k => counts[k]).map(k => {
			const top = profiles.filter(p => p.shape === k).sort((a, b) => (b.mills || 0) - (a.mills || 0) || a.weight - b.weight).slice(0, 6);
			return `<section class="ms-shape-block"><h2><a href="/catalog?shape=${k}">${e(shapeName(c, k))}</a> <span class="ms-muted">${counts[k]}</span></h2>
<div class="ms-cards">${top.map(p => card(c, p)).join('')}</div>
<p><a class="ms-btn" href="/catalog?shape=${k}">${e(t('see_all', counts[k]))}</a></p></section>`;
		}).join('');
	} else {
		// One shape: a table of sizes (extruder names and die numbers are shown in the admin only)
		const profiles = await listProfiles(db, { shape, limit: 5000 });
		content = dieTable(c, shape, profiles) + `<p class="ms-hint">${e(t('inches_note'))}</p>`;
	}

	const body = `
<section class="ms-wrap ms-section">
  <h1>${e(shape ? shapeName(c, shape) : t('nav_catalog'))}</h1>
  <nav class="ms-tabs" aria-label="${e(t('shapes'))}">${tabs}</nav>
  ${content}
  <p class="ms-hint">${e(t('sample_note'))} <a href="/custom${shape ? '?shape=' + shape : ''}">${e(t('nav_custom'))} →</a></p>
</section>`;

	const totalSizes = Object.values(counts).reduce((a, b) => a + b, 0);
	const plural = shape ? (c.lang === 'fr' ? SHAPES[shape].name_fr : SHAPES[shape].name) : '';
	const seoTitle = shape ? t('seo_shape_title', c.lang === 'fr' ? plural : plural.replace(/\b[a-z]/g, ch => ch.toUpperCase()), counts[shape] || 0) : t('seo_catalog_title');
	const seoDesc = shape ? t('seo_shape_desc', counts[shape] || 0, plural.toLowerCase()) : t('seo_catalog_desc', totalSizes.toLocaleString(c.lang === 'fr' ? 'fr-CA' : 'en-CA'));

	return html(page({ ...c, title: seoTitle, description: seoDesc, canonical: shape ? `/catalog?shape=${shape}` : '/catalog', body, active: 'catalog' }));
}

async function searchPage(c) {
	const { t } = c;
	const q = (c.url.searchParams.get('q') || '').slice(0, 120);
	const { results, shape } = q ? await search(c.env.DB, q) : { results: [], shape: '' };

	const body = `
<section class="ms-wrap ms-section">
  <h1>${e(t('results_for', q))}</h1>
  <div class="ms-cards">${results.map(p => card(c, p)).join('')}</div>
  ${results.length ? '' : `<p class="ms-empty">${e(t('no_results'))}</p>`}
  <p><a class="ms-btn" href="/custom${shape ? '?shape=' + shape : ''}">${e(t('hero_cta_custom'))}</a></p>
</section>`;

	return html(page({ ...c, title: t('results_for', q), body, query: q, noindex: true }));
}

/* ------------------------------------------------------------------ profile */

function optionSelect(name, label, rows) {
	return `<label class="ms-field"><span>${e(label)}</span><select name="${name}">${rows.map(r => `<option>${e(r.label)}</option>`).join('')}</select></label>`;
}

const UNIT_KEYS = ['pcs', 'lb', 'kg', 'ft', 'm'];

// Order quantity, annual usage and required date — the same fields on every request line
export function volumeFields(t, { prefix = '', unit = 'pcs' } = {}) {
	const units = (name, selected) => `<select name="${prefix}${name}" aria-label="${e(t('unit'))}">${UNIT_KEYS.map(u => `<option value="${u}"${u === selected ? ' selected' : ''}>${e(t('unit_' + u))}</option>`).join('')}</select>`;

	return `<div class="ms-field"><span>${e(t('order_qty'))} *</span><div class="ms-qty"><input type="number" name="${prefix}quantity" min="1" step="any" required inputmode="decimal">${units('qty_unit', unit)}</div></div>
  <div class="ms-field"><span>${e(t('annual_usage'))}</span><div class="ms-qty"><input type="number" name="${prefix}annual_usage" min="0" step="any" inputmode="decimal">${units('annual_unit', 'lb')}</div></div>
  <label class="ms-field"><span>${e(t('required_by'))}</span><input type="date" name="${prefix}required_by"></label>`;
}

export function specForm(c, opts, profileJson) {
	const { t } = c;

	return `<form class="ms-spec" data-add-request='${e(profileJson)}'>
  <h2>${e(t('configure'))}</h2>
  ${optionSelect('alloy', t('alloy'), opts.alloy)}
  <p class="ms-hint ms-hint--tight"><a href="/resources#pick" target="_blank">${e(t('which_alloy'))}</a></p>
  ${optionSelect('finish', t('finish'), opts.finish)}
  ${optionSelect('length', t('length'), opts.length)}
  ${volumeFields(t)}
  <label class="ms-field"><span>${e(t('note'))}</span><input type="text" name="note" maxlength="500" placeholder="${e(t('note_ph'))}"></label>
  <button class="ms-btn ms-btn--primary" type="submit">${e(t('add_request'))}</button>
  <p class="ms-added" data-added hidden>${e(t('added'))} — <a href="/request">${e(t('nav_request'))} →</a></p>
</form>`;
}

async function profilePage(c, id) {
	const { t } = c;
	const p = await getProfile(c.env.DB, id);

	if (!p || p.status === 'rejected') {
		return html(page({ ...c, title: 'Not found', body: `<section class="ms-wrap ms-section"><h1>Not found</h1><p><a href="/catalog">${e(t('nav_catalog'))}</a></p></section>` }), { status: 404 });
	}

	const opts = await options(c.env.DB);
	const def = SHAPES[p.shape];
	const dims = def.params.concat((def.radii || []).filter(([k]) => p.dims[k] > 0)).map(([k, label]) => `<tr><th>${e(label)}</th><td>${f(p.dims[k])}</td><td class="ms-mono">${trim(p.dims[k])}" · ${trim(p.dims[k] * 25.4)} mm</td></tr>`).join('');
	// Extruder names and die numbers stay in the admin; customers see how many mills run it
	const mills = new Set(p.dies.map(d => d.manufacturer_id)).size;
	const origins = ['canada', 'usa', 'offshore'].filter(o => p.dies.some(d => originOf(d.province) === o)).map(o => t(o === 'offshore' ? 'origin_offshore_short' : 'origin_' + o));
	const styles = [...new Set(p.dies.map(d => d.notes).filter(Boolean))];
	const dies = mills ? `<p class="ms-avail"><b>${e(mills === 1 ? t('available_from_1') : t('available_from', mills))}</b> <span class="ms-badge">${origins.map(e).join(' · ')}</span><br><span class="ms-hint">${e(t('standard_die'))}</span></p>${styles.length ? `<p class="ms-hint">${styles.map(e).join(' · ')}</p>` : ''}`
		: `<p class="ms-hint">${e(t('matches_none'))}</p>`;
	const item = JSON.stringify({ profile_id: p.id, shape: p.shape, dims: p.dims, title: p.title });

	const body = `
<section class="ms-wrap ms-section">
  <nav class="ms-crumbs"><a href="/catalog">${e(t('nav_catalog'))}</a> / <a href="/catalog?shape=${p.shape}">${e(shapeName(c, p.shape))}</a></nav>
  <div class="ms-profile">
    <div class="ms-profile__fig">${drawing(p.shape, p.dims, { size: 420, label: p.title })}</div>
    <div class="ms-profile__info">
      <h1>${e(p.title)}</h1>
      ${p.status === 'pending' ? `<p class="ms-badge ms-badge--warn">${e(t('pending_badge'))}</p>` : ''}
      <p class="ms-weight"><span>${e(t('weight'))}</span> <b>${trim(p.weight.toFixed(3))}</b> ${e(t('lbft'))} <small>(${trim((p.weight * 1.48816).toFixed(3))} kg/m)</small></p>
      <h2>${e(t('dimensions'))}</h2>
      <table class="ms-table ms-table--dims"><tbody>${dims}</tbody></table>
      <h2>${e(t('availability'))}</h2>
      ${dies}
      ${p.alustock_url ? `<p><a class="ms-btn ms-btn--stock" href="${e(p.alustock_url)}" rel="noopener">${e(t('buy_stock'))}</a></p>` : ''}
    </div>
    ${specForm(c, opts, item)}
  </div>
</section>`;

	const name = p.title.replace(/["″]/g, '"');

	return html(page({ ...c, title: t('seo_profile_title', name), description: t('seo_profile_desc', name, trim(p.weight.toFixed(3)), trim((p.weight * 1.48816).toFixed(3)), mills ? (mills === 1 ? t('available_from_1') : t('available_from', mills)) : t('matches_none')), canonical: profileUrl(p), noindex: p.status !== 'public', body, active: 'catalog' }));
}

/* ------------------------------------------------------------------ custom builder */

async function custom(c) {
	const { t } = c;
	const shape = SHAPES[c.url.searchParams.get('shape')] ? c.url.searchParams.get('shape') : 'angle';
	const opts = await options(c.env.DB);
	const shapes = Object.keys(SHAPES).map(k => `<button type="button" class="ms-shape ms-shape--pick" data-shape="${k}" aria-pressed="${k === shape}"><span class="ms-shape__icon">${shapeIcon(k)}</span><span class="ms-shape__name">${e(shapeName(c, k))}</span></button>`).join('');
	const config = { shapes: Object.fromEntries(Object.entries(SHAPES).map(([k, d]) => [k, { params: d.params, name: shapeName(c, k) }])), defaults: DEFAULT_DIMS, shape, text: { invalid: t('invalid_dims'), lbft: t('lbft'), none: t('matches_none'), mills: t('mills') } };

	const body = `
<section class="ms-wrap ms-section" data-builder='${e(JSON.stringify(config))}'>
  <h1>${e(t('custom_title'))}</h1>
  <p class="ms-lead">${e(t('custom_lead'))}</p>
  <div class="ms-shapes ms-shapes--pick" role="group" aria-label="${e(t('shape'))}">${shapes}</div>
  <div class="ms-builder">
    <form class="ms-builder__dims" data-dims novalidate></form>
    <div class="ms-builder__fig"><div data-figure></div><p class="ms-weight" data-weight></p><p class="ms-error" data-error hidden>${e(t('invalid_dims'))}</p></div>
  </div>
  <div class="ms-builder__matches"><h2>${e(t('matches_title'))}</h2><div class="ms-cards" data-matches></div></div>
  ${specForm(c, opts, JSON.stringify({ custom: true })).replace('class="ms-spec"', 'class="ms-spec ms-spec--custom"').replace(e(t('add_request')), e(t('save_custom')))}
</section>`;

	return html(page({ ...c, title: t('seo_custom_title'), description: t('seo_custom_desc'), canonical: '/custom', body, active: 'custom' }));
}

/* ------------------------------------------------------------------ request list */

async function requestPage(c) {
	const { t } = c;
	const opts = await options(c.env.DB);
	const text = {
		remove: t('remove'), empty: t('request_empty'), sent: t('sent_lead'), sent_title: t('sent_title'), alloy: t('alloy'), finish: t('finish'), length: t('length'),
		order_qty: t('order_qty'), annual_usage: t('annual_usage'), required_by: t('required_by'),
		units: Object.fromEntries(UNIT_KEYS.map(u => [u, t('unit_' + u)])),
		err_contact: t('err_contact'), err_items: t('err_items'), err_file: t('err_file'), err_size: t('err_size'), err_count: t('err_count'), err_send: t('err_send'), sending: t('sending'),
		accept: ACCEPT, max_mb: MAX_FILE / 1048576, max_files: MAX_FILES
	};
	const select = (name, rows, { empty = '', required = false } = {}) => `<select name="${name}"${required ? ' required' : ''}>${empty ? `<option value="">${e(empty)}</option>` : ''}${rows.map(([v, l]) => `<option value="${e(v)}">${e(l)}</option>`).join('')}</select>`;
	const optionRows = kind => opts[kind].map(o => [o.label, o.label]);
	const accept = ACCEPT.map(x => '.' + x).join(',');

	const drawingLine = `<fieldset class="ms-line" data-line="drawing">
  <legend>${e(t('drawing_part'))} <span data-n></span></legend>
  <button type="button" class="ms-link ms-link--danger ms-line__remove" data-remove-line>${e(t('remove'))}</button>
  <div class="ms-line__grid">
    <label class="ms-field ms-line__wide"><span>${e(t('part_name'))} *</span><input name="part" maxlength="120" required placeholder="${e(t('part_name_ph'))}"></label>
    <label class="ms-field ms-line__wide ms-drop"><span>${e(t('files'))}</span><input type="file" name="files" multiple accept="${accept}"><small>${e(t('files_hint', ACCEPT.slice(0, 8).join(', ').toUpperCase(), MAX_FILE / 1048576))}</small></label>
    <label class="ms-field"><span>${e(t('alloy'))}</span>${select('alloy', optionRows('alloy'), { empty: t('not_sure') })}</label>
    <label class="ms-field"><span>${e(t('finish'))}</span>${select('finish', optionRows('finish'), { empty: t('not_sure') })}</label>
    <label class="ms-field"><span>${e(t('length'))}</span><input name="length" maxlength="40" placeholder="${e(t('length_ph'))}"></label>
    ${volumeFields(t)}
    <label class="ms-field ms-line__wide"><span>${e(t('note'))}</span><input name="note" maxlength="500" placeholder="${e(t('drawing_note_ph'))}"></label>
  </div>
</fieldset>`;

	const productLine = `<fieldset class="ms-line" data-line="product">
  <legend>${e(t('other_product'))} <span data-n></span></legend>
  <button type="button" class="ms-link ms-link--danger ms-line__remove" data-remove-line>${e(t('remove'))}</button>
  <div class="ms-line__grid">
    <label class="ms-field"><span>${e(t('product_type'))}</span>${select('product', PRODUCTS.map(k => [k, t('product_' + k)]))}</label>
    <label class="ms-field ms-line__wide"><span>${e(t('product_desc'))} *</span><input name="part" maxlength="300" required placeholder="${e(t('product_desc_ph'))}"></label>
    ${volumeFields(t, { unit: 'lb' })}
    <label class="ms-field ms-line__wide"><span>${e(t('note'))}</span><input name="note" maxlength="500"></label>
  </div>
</fieldset>`;

	const u = c.user || {};
	const signin = c.user ? '' : `<p class="ms-hint ms-signin-hint"><a href="/account/login?next=/request">${e(t('nav_signin'))}</a> ${e(t('request_signin_hint'))}</p>`;
	const radios = (name, rows, checked) => rows.map(([v, l, hint]) => `<label class="ms-radio"><input type="radio" name="${name}" value="${v}"${v === checked ? ' checked' : ''}> <span><b>${e(l)}</b>${hint ? `<small>${e(hint)}</small>` : ''}</span></label>`).join('');

	const body = `
<section class="ms-wrap ms-section ms-request" data-request-page='${e(JSON.stringify(text))}'>
  <h1>${e(t('request_title'))}</h1>
  <p class="ms-lead">${e(t('request_lead'))}</p>
  <form class="ms-request__form" data-request-form novalidate>
    <div class="ms-request__grid">
      <div class="ms-request__lines">
        <section class="ms-panel">
          <h2>${e(t('lines_drawings'))}</h2>
          <p class="ms-hint">${e(t('lines_drawings_hint'))}</p>
          <div data-lines="drawing"></div>
          <button type="button" class="ms-btn" data-add-line="drawing">+ ${e(t('add_drawing'))}</button>
        </section>
        <section class="ms-panel">
          <h2>${e(t('lines_profiles'))}</h2>
          <div data-request-items></div>
          <p class="ms-actions"><a class="ms-btn" href="/catalog">${e(t('nav_catalog'))}</a><a class="ms-btn" href="/custom">${e(t('hero_cta_custom'))}</a></p>
        </section>
        <section class="ms-panel">
          <h2>${e(t('lines_products'))}</h2>
          <p class="ms-hint">${e(t('lines_products_hint'))}</p>
          <div data-lines="product"></div>
          <button type="button" class="ms-btn" data-add-line="product">+ ${e(t('add_product'))}</button>
        </section>
        <section class="ms-panel ms-packing">
          <h2>${e(t('packing_title'))}</h2>
          <p class="ms-hint">${e(t('packing_hint'))}</p>
          <div class="ms-packing__grid" role="radiogroup" aria-label="${e(t('packing_title'))}">${PACKING.map(k => `<label class="ms-pack"><input type="radio" name="packing" value="${k}"${k === 'standard' ? ' checked' : ''}><img src="/packing/${k}.svg" alt="" width="180" height="112" loading="lazy"><b>${e(t('pack_' + k))}</b><small>${e(t('pack_' + k + '_hint'))}</small></label>`).join('')}</div>
          <fieldset class="ms-field ms-choices ms-packing__extras"><legend>${e(t('packing_extras'))}</legend>${PACKING_EXTRAS.map(k => `<label class="ms-check"><input type="checkbox" name="packing_extras" value="${k}"> ${e(t('packx_' + k))}</label>`).join('')}</fieldset>
          <label class="ms-field"><span>${e(t('packing_notes'))}</span><input name="packing_notes" maxlength="300" placeholder="${e(t('packing_notes_ph'))}"></label>
        </section>
      </div>
      <aside class="ms-request__contact ms-panel">
        <h2>${e(t('request_details'))}</h2>
        ${signin}
        <label class="ms-field"><span>${e(t('company'))} *</span><input name="company" required maxlength="120" autocomplete="organization" value="${e(u.company || '')}"></label>
        <label class="ms-field"><span>${e(t('name'))} *</span><input name="name" required maxlength="100" autocomplete="name" value="${e(u.name || '')}"></label>
        <label class="ms-field"><span>${e(t('email_work'))} *</span><input name="email" type="email" required maxlength="160" autocomplete="email" value="${e(u.email || '')}"${c.user ? ' readonly' : ''}></label>
        <label class="ms-field"><span>${e(t('phone'))} *</span><input name="phone" type="tel" required maxlength="40" autocomplete="tel" value="${e(u.phone || '')}"></label>
        <div class="ms-two">
          <label class="ms-field"><span>${e(t('country'))} *</span>${select('country', [['Canada', 'Canada'], ['United States', t('usa')], ['Mexico', t('mexico')], ['Other', t('other')]], { required: true }).replace(`value="${e(u.country || '')}"`, `value="${e(u.country || '')}" selected`)}</label>
          <label class="ms-field"><span>${e(t('region'))}</span><input name="region" maxlength="60" autocomplete="address-level1" value="${e(u.region || '')}"></label>
        </div>
        <label class="ms-field"><span>${e(t('city_ship'))}</span><input name="city" maxlength="120" autocomplete="address-level2" value="${e(u.city || '')}"></label>
        <label class="ms-field"><span>${e(t('industry'))}</span>${select('industry', INDUSTRIES.map(k => [t('ind_' + k), t('ind_' + k)]), { empty: '—' })}</label>
        <label class="ms-field"><span>${e(t('annual_spend'))} *</span>${select('annual_spend', SPEND.map(k => [k, t('spend_' + k)]), { empty: t('choose'), required: true })}</label>
        <fieldset class="ms-field ms-choices"><legend>${e(t('origin'))}</legend>${radios('origin', [['any', t('origin_any'), t('origin_any_hint')], ['domestic', t('origin_domestic'), t('origin_domestic_hint')], ['offshore', t('origin_offshore'), t('origin_offshore_hint')]], 'any')}</fieldset>
        <fieldset class="ms-field ms-choices"><legend>${e(t('certs'))}</legend>${CERTS.map(k => `<label class="ms-check"><input type="checkbox" name="certs" value="${k}"> ${e(t('cert_' + k))}</label>`).join('')}</fieldset>
        <label class="ms-check"><input type="checkbox" name="nda" value="1"> ${e(t('nda'))}</label>
        <label class="ms-field"><span>${e(t('message'))}</span><textarea name="message" rows="4" maxlength="3000" placeholder="${e(t('message_ph'))}"></textarea></label>
        <label class="ms-hp" aria-hidden="true">Website <input name="website" tabindex="-1" autocomplete="off"></label>
        <input type="hidden" name="lang" value="${c.lang}">
        <button class="ms-btn ms-btn--primary ms-btn--block" type="submit">${e(t('send_request'))}</button>
        <p class="ms-error" data-request-error hidden></p>
        <p class="ms-hint">${e(t('request_privacy'))}</p>
        <p class="ms-hint">${e(t('small_orders'))} <a href="https://www.alustock.ca/" rel="noopener">alustock.ca</a></p>
      </aside>
    </div>
  </form>
  <template data-template="drawing">${drawingLine}</template>
  <template data-template="product">${productLine}</template>
</section>`;

	return html(page({ ...c, title: t('seo_request_title'), description: t('seo_request_desc'), canonical: '/request', body, active: 'request' }));
}
