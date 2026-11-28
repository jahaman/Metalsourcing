/**
 * /library — existing custom dies from the mill network, shown as drawings. Using one avoids a new die.
 * Mill names and die numbers stay in the admin; customers see our reference (L-123), weight and drawing.
 */
import { e, html, page } from './html.js';

export const CATEGORIES = ['windows', 'hardware', 'thermal', 'hvac', 'furniture', 'industrial', 'transport', 'tubesbars', 'misc'];
const PER_PAGE = 96;

export const libRef = id => 'L-' + String(id).padStart(4, '0');

export async function libraryPage(c) {
	const { t, url } = c;
	const db = c.env.DB;
	const cat = CATEGORIES.includes(url.searchParams.get('cat')) ? url.searchParams.get('cat') : '';
	const counts = Object.fromEntries((await db.prepare(`SELECT category, COUNT(*) AS n FROM library WHERE active = 1 GROUP BY category`).all()).results.map(r => [r.category, r.n]));
	const total = Object.values(counts).reduce((a, b) => a + b, 0);
	const tabs = [`<a href="/library"${!cat ? ' aria-current="page"' : ''}>${e(t('lib_all'))} <span>${total}</span></a>`]
		.concat(CATEGORIES.filter(k => counts[k]).map(k => `<a href="/library?cat=${k}"${cat === k ? ' aria-current="page"' : ''}>${e(t('lib_' + k))} <span>${counts[k]}</span></a>`)).join('');

	let content;

	if (!cat) {
		const samples = (await db.prepare(`SELECT id, category, img FROM (SELECT id, category, img, ROW_NUMBER() OVER (PARTITION BY category ORDER BY kgm DESC) AS n FROM library WHERE active = 1) WHERE n <= 4`).all()).results;
		content = `<div class="ms-libcats">${CATEGORIES.filter(k => counts[k]).map(k => `<a class="ms-libcat" href="/library?cat=${k}">
  <span class="ms-libcat__imgs">${samples.filter(s => s.category === k).map(s => `<img src="/lib/${s.img}.png" alt="" loading="lazy">`).join('')}</span>
  <b>${e(t('lib_' + k))}</b><span class="ms-muted">${e(t('profiles_count', counts[k]))}</span></a>`).join('')}</div>`;
	} else {
		const pageNo = Math.max(1, parseInt(url.searchParams.get('page'), 10) || 1);
		const rows = (await db.prepare(`SELECT id, grp, img, kgm FROM library WHERE active = 1 AND category = ? ORDER BY grp, kgm LIMIT ? OFFSET ?`).bind(cat, PER_PAGE, (pageNo - 1) * PER_PAGE).all()).results;
		const pages = Math.ceil((counts[cat] || 0) / PER_PAGE);

		content = `<div class="ms-libgrid">${rows.map(r => libCard(c, r)).join('')}</div>
${pages > 1 ? `<nav class="ms-pager">${Array.from({ length: pages }, (_, i) => i + 1).map(n => n === pageNo ? `<span aria-current="page">${n}</span>` : `<a href="/library?cat=${cat}&page=${n}">${n}</a>`).join('')}</nav>` : ''}`;
	}

	const body = `
<section class="ms-wrap ms-section" data-library>
  <h1>${e(cat ? t('lib_' + cat) : t('lib_title'))}</h1>
  <p class="ms-lead">${e(t('lib_lead'))}</p>
  <nav class="ms-tabs" aria-label="${e(t('lib_title'))}">${tabs}</nav>
  ${content}
  <p class="ms-hint">${e(t('lib_note'))} <a href="/request">${e(t('nav_request'))} →</a></p>
</section>`;

	return html(page({ ...c, title: cat ? t('lib_' + cat) : t('lib_title'), description: t('lib_lead'), body, active: 'library' }));
}

function libCard(c, r) {
	const { t } = c;
	const item = JSON.stringify({ kind: 'library', library_id: r.id, title: `${t('lib_profile')} ${libRef(r.id)}`, img: r.img, kgm: r.kgm });

	return `<article class="ms-libcard">
  <a class="ms-libcard__img" href="/lib/${r.img}.png" target="_blank" rel="noopener" aria-label="${e(libRef(r.id))}"><img src="/lib/${r.img}.png" alt="${e(t('lib_profile'))} ${libRef(r.id)}" loading="lazy"></a>
  <div class="ms-libcard__body">
    <b class="ms-mono">${libRef(r.id)}</b>${r.grp ? ` <span class="ms-muted">${e(r.grp)}</span>` : ''}
    <span class="ms-libcard__meta">${r.kgm} kg/m · ${(r.kgm / 1.48816).toFixed(3)} lb/ft · ${e(t('lib_offshore'))}</span>
    <button type="button" class="ms-btn ms-btn--small" data-add-library='${e(item)}'>${e(t('add_request'))}</button>
  </div>
</article>`;
}
