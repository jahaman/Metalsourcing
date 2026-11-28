/**
 * /library — existing custom dies from the mill network, shown as drawings. Using one avoids a new die.
 * Mill names and die numbers stay in the admin; customers see our reference (L-123), weight, drawing and
 * where the mill is (Canada, USA or offshore).
 */
import { e, html, page, originOf } from './html.js';

export const CATEGORIES = ['windows', 'railing', 'shading', 'marine', 'signage', 'hardware', 'thermal', 'hvac', 'furniture', 'industrial', 'transport', 'tubesbars', 'misc'];

// Descriptive URLs (search engines read them): /library/heat-sink-electrical-extrusions
export const SLUGS = {
	windows: 'window-door-curtain-wall-extrusions', railing: 'railing-fence-handrail-extrusions', shading: 'shutter-awning-sun-shade-extrusions',
	marine: 'dock-marine-extrusions', signage: 'sign-frame-display-extrusions', hardware: 'architectural-hardware-trim-extrusions', thermal: 'heat-sink-electrical-extrusions',
	hvac: 'air-grille-hvac-extrusions', furniture: 'furniture-display-extrusions', industrial: 'machinery-industrial-extrusions',
	transport: 'transportation-extrusions', tubesbars: 'special-tube-bar-extrusions', misc: 'custom-aluminum-extrusions'
};
const BY_SLUG = Object.fromEntries(Object.entries(SLUGS).map(([k, v]) => [v, k]));
export const libUrl = (cat, id) => `/library/${SLUGS[cat] || SLUGS.misc}${id ? '/' + libRef(id) : ''}`;
const PER_PAGE = 96;

export const libRef = id => 'L-' + String(id).padStart(4, '0');

export async function libraryPage(c) {
	const { t, url, path } = c;
	const db = c.env.DB;
	const old = url.searchParams.get('cat');

	if (old && SLUGS[old]) {
		return new Response(null, { status: 301, headers: { location: libUrl(old) } });
	}

	const m = path.match(/^\/library(?:\/([a-z-]+))?(?:\/L-(\d+))?$/);
	const cat = m && m[1] ? BY_SLUG[m[1]] : '';

	if (!m || (m[1] && !cat)) {
		return null;
	}

	if (m[2]) {
		return itemPage(c, cat, Number(m[2]));
	}

	const counts = Object.fromEntries((await db.prepare(`SELECT category, COUNT(*) AS n FROM library WHERE active = 1 GROUP BY category`).all()).results.map(r => [r.category, r.n]));
	const total = Object.values(counts).reduce((a, b) => a + b, 0);
	const tabs = [`<a href="/library"${!cat ? ' aria-current="page"' : ''}>${e(t('lib_all'))} <span>${total}</span></a>`]
		.concat(CATEGORIES.filter(k => counts[k]).map(k => `<a href="${libUrl(k)}"${cat === k ? ' aria-current="page"' : ''}>${e(t('lib_' + k))} <span>${counts[k]}</span></a>`)).join('');

	let content;

	if (!cat) {
		const samples = (await db.prepare(`SELECT id, category, img FROM (SELECT id, category, img, ROW_NUMBER() OVER (PARTITION BY category ORDER BY kgm DESC) AS n FROM library WHERE active = 1) WHERE n <= 4`).all()).results;
		content = `<div class="ms-libcats">${CATEGORIES.filter(k => counts[k]).map(k => `<a class="ms-libcat" href="${libUrl(k)}">
  <span class="ms-libcat__imgs">${samples.filter(s => s.category === k).map(s => `<img src="/lib/${s.img}.png" alt="${e(t('lib_' + k))}" loading="lazy" width="80" height="74">`).join('')}</span>
  <b>${e(t('lib_' + k))}</b><span class="ms-muted">${e(t('profiles_count', counts[k]))}</span></a>`).join('')}</div>`;
	} else {
		const pageNo = Math.max(1, parseInt(url.searchParams.get('page'), 10) || 1);
		const rows = (await db.prepare(`SELECT l.id, l.category, l.grp, l.img, l.kgm, m.province FROM library l LEFT JOIN manufacturers m ON m.id = l.manufacturer_id WHERE l.active = 1 AND l.category = ? ORDER BY l.grp, l.kgm LIMIT ? OFFSET ?`).bind(cat, PER_PAGE, (pageNo - 1) * PER_PAGE).all()).results;
		const pages = Math.ceil((counts[cat] || 0) / PER_PAGE);

		content = `<div class="ms-libgrid">${rows.map(r => libCard(c, r)).join('')}</div>
${pages > 1 ? `<nav class="ms-pager">${Array.from({ length: pages }, (_, i) => i + 1).map(n => n === pageNo ? `<span aria-current="page">${n}</span>` : `<a href="${libUrl(cat)}?page=${n}">${n}</a>`).join('')}</nav>` : ''}`;
	}

	const body = `
<section class="ms-wrap ms-section" data-library>
  <h1>${e(cat ? t('lib_' + cat) : t('lib_title'))}</h1>
  <p class="ms-lead">${e(t('lib_lead'))}</p>
  <nav class="ms-tabs" aria-label="${e(t('lib_title'))}">${tabs}</nav>
  ${content}
  <p class="ms-hint">${e(t('lib_note'))} <a href="/request">${e(t('nav_request'))} →</a></p>
</section>`;

	const pageNo = Math.max(1, parseInt(url.searchParams.get('page'), 10) || 1);

	return html(page({ ...c, title: (cat ? t('lib_' + cat) : t('lib_title')) + (pageNo > 1 ? ` — ${pageNo}` : ''), description: cat ? t('lib_cat_desc', t('lib_' + cat)) : t('lib_lead'), canonical: (cat ? libUrl(cat) : '/library') + (pageNo > 1 ? `?page=${pageNo}` : ''), body, active: 'library' }));
}

async function itemPage(c, cat, id) {
	const { t } = c;
	const db = c.env.DB;
	const r = await db.prepare(`SELECT l.id, l.category, l.grp, l.img, l.kgm, l.w, l.h, m.province FROM library l LEFT JOIN manufacturers m ON m.id = l.manufacturer_id WHERE l.id = ? AND l.active = 1`).bind(id).first();

	if (!r) return null;
	if (r.category !== cat) return new Response(null, { status: 301, headers: { location: libUrl(r.category, r.id) } });

	const name = t('lib_' + cat);
	const kind = r.grp || (cat === 'misc' ? 'Custom' : name.replace(/ extrusions$/i, ''));
	const title = t('lib_item_title', kind, libRef(r.id));
	const related = (await db.prepare(`SELECT l.id, l.category, l.grp, l.img, l.kgm, m.province FROM library l LEFT JOIN manufacturers m ON m.id = l.manufacturer_id WHERE l.active = 1 AND l.category = ? AND l.id != ? ORDER BY ABS(l.kgm - ?) LIMIT 8`).bind(cat, r.id, r.kgm).all()).results;
	const item = JSON.stringify({ kind: 'library', library_id: r.id, title: `${t('lib_profile')} ${libRef(r.id)}`, img: r.img, kgm: r.kgm });
	const ld = { '@context': 'https://schema.org', '@type': 'Product', name: title, image: new URL(`/lib/${r.img}.png`, c.url).href, category: name, sku: libRef(r.id), brand: { '@type': 'Brand', name: 'Metal Sourcing' }, description: t('lib_item_desc', kind, r.kgm) };

	const body = `
<section class="ms-wrap ms-section">
  <nav class="ms-crumbs"><a href="/library">${e(t('lib_title'))}</a> / <a href="${libUrl(cat)}">${e(name)}</a></nav>
  <div class="ms-libitem">
    <figure class="ms-libitem__img"><img src="/lib/${r.img}.png" alt="${e(title)}" width="${r.w}" height="${r.h}"></figure>
    <div>
      <h1>${e(title)}</h1>
      <p class="ms-weight"><span>${e(t('weight'))}</span> <b>${r.kgm}</b> kg/m <small>(${(r.kgm / 1.48816).toFixed(3)} ${e(t('lbft'))})</small></p>
      <p class="ms-avail"><b>${e(t('lib_' + originOf(r.province)))}</b><br><span class="ms-hint">${e(t('lib_item_desc', kind, r.kgm))}</span></p>
      <p><button type="button" class="ms-btn ms-btn--primary" data-add-library='${e(item)}'>${e(t('add_request'))}</button> <a class="ms-btn" href="/request">${e(t('nav_request'))}</a></p>
      <p class="ms-hint">${e(t('lib_note'))}</p>
    </div>
  </div>
  ${related.length ? `<h2>${e(name)}</h2><div class="ms-libgrid">${related.map(x => libCard(c, x)).join('')}</div>` : ''}
</section>
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`;

	return html(page({ ...c, title, description: t('lib_item_desc', kind, r.kgm), canonical: libUrl(cat, r.id), image: `/lib/${r.img}.png`, body, active: 'library' }));
}

function libCard(c, r) {
	const { t } = c;
	const item = JSON.stringify({ kind: 'library', library_id: r.id, title: `${t('lib_profile')} ${libRef(r.id)}`, img: r.img, kgm: r.kgm });

	return `<article class="ms-libcard">
  <a class="ms-libcard__img" href="${libUrl(r.category, r.id)}"><img src="/lib/${r.img}.png" alt="${e(t('lib_item_title', r.grp || (r.category === 'misc' ? 'Custom' : t('lib_' + r.category).replace(/ extrusions$/i, '')), libRef(r.id)))}" loading="lazy"></a>
  <div class="ms-libcard__body">
    <a class="ms-mono ms-libcard__ref" href="${libUrl(r.category, r.id)}">${libRef(r.id)}</a>${r.grp ? ` <span class="ms-muted">${e(r.grp)}</span>` : ''}
    <span class="ms-libcard__meta">${r.kgm} kg/m · ${(r.kgm / 1.48816).toFixed(3)} lb/ft · ${e(t('lib_' + originOf(r.province)))}</span>
    <button type="button" class="ms-btn ms-btn--small" data-add-library='${e(item)}'>${e(t('add_request'))}</button>
  </div>
</article>`;
}
