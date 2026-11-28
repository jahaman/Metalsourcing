import { SHAPES, drawing, normalize, weightPerFoot, title, f, trim } from './shapes.js';

/* ------------------------------------------------------------------ request list (this browser) */

const KEY = 'ms_request';
let memory = [];

function load() {
	try {
		const items = JSON.parse(localStorage.getItem(KEY) || '[]');
		return Array.isArray(items) ? items : [];
	} catch {
		return memory;
	}
}

function save(items) {
	memory = items;
	try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { /* private mode: memory only */ }
	updateCount();
}

function updateCount() {
	const n = load().length;
	document.querySelectorAll('[data-request-count]').forEach(el => { el.textContent = n; el.hidden = !n; });
}

updateCount();

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function specOf(form, prefix = '') {
	const data = new FormData(form);
	const get = k => (data.get(prefix + k) || '').toString();

	return {
		alloy: get('alloy'),
		finish: get('finish'),
		length: get('length'),
		quantity: Math.max(1, Number(get('quantity')) || 1),
		qty_unit: get('qty_unit') || 'pcs',
		annual_usage: get('annual_usage'),
		annual_unit: get('annual_unit') || 'lb',
		required_by: get('required_by'),
		note: get('note').slice(0, 500)
	};
}

function added(form) {
	const note = form.querySelector('[data-added]');

	if (note) {
		note.hidden = false;
		note.focus?.();
	}
}

// Catalog profile pages
document.querySelectorAll('form[data-add-request]').forEach(form => {
	const item = JSON.parse(form.getAttribute('data-add-request'));

	if (item.custom) {
		return; // the builder handles it
	}

	form.addEventListener('submit', event => {
		event.preventDefault();
		save(load().concat([{ ...item, ...specOf(form), id: Date.now() }]));
		added(form);
	});
});

// Profile library cards: add with the quantities asked in a small inline form
document.addEventListener('click', event => {
	const button = event.target.closest('[data-add-library]');

	if (!button) return;

	const item = JSON.parse(button.getAttribute('data-add-library'));

	if (load().some(i => i.kind === 'library' && i.library_id === item.library_id)) {
		button.textContent = '✓';
		return;
	}

	save(load().concat([{ ...item, quantity: '', qty_unit: 'lb', id: Date.now() }]));
	button.textContent = '✓';
	button.disabled = true;
});

/* ------------------------------------------------------------------ custom profile builder */

const builder = document.querySelector('[data-builder]');

if (builder) {
	const config = JSON.parse(builder.getAttribute('data-builder'));
	const dimsForm = builder.querySelector('[data-dims]');
	const figure = builder.querySelector('[data-figure]');
	const weight = builder.querySelector('[data-weight]');
	const error = builder.querySelector('[data-error]');
	const matchBox = builder.querySelector('[data-matches]');
	const spec = builder.querySelector('form.ms-spec--custom');
	let shape = config.shape;
	let current = null;
	let timer = null;

	const params = new URLSearchParams(location.search);

	function renderInputs() {
		const start = config.defaults[shape];

		dimsForm.innerHTML = config.shapes[shape].params.map(([k, label]) => {
			const value = params.get(k) && params.get('shape') === shape ? params.get(k) : f(start[k]).replace('"', '');

			return `<label class="ms-field"><span>${esc(label)}</span><input name="${k}" value="${esc(value)}" inputmode="decimal" autocomplete="off" spellcheck="false"></label>`;
		}).join('');

		builder.querySelectorAll('[data-shape]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.shape === shape)));
		update();
	}

	function update() {
		const raw = Object.fromEntries(new FormData(dimsForm));
		const dims = normalize(shape, raw);

		current = dims;
		error.hidden = !!dims;
		spec.querySelector('button[type="submit"]').disabled = !dims;

		if (!dims) {
			return;
		}

		figure.innerHTML = drawing(shape, dims, { size: 380, label: title(shape, dims) });
		weight.innerHTML = `<b>${trim(weightPerFoot(shape, dims).toFixed(3))}</b> ${esc(config.text.lbft)} · ${esc(title(shape, dims))}`;

		const query = new URLSearchParams({ shape, ...Object.fromEntries(Object.entries(dims).map(([k, v]) => [k, String(v)])) });
		history.replaceState(null, '', '/custom?' + query);

		clearTimeout(timer);
		timer = setTimeout(() => findMatches(query), 300);
	}

	async function findMatches(query) {
		try {
			const res = await fetch('/api/match?' + query);
			const data = await res.json();

			matchBox.innerHTML = (data.matches || []).map(p => `<a class="ms-card${p.exact ? ' ms-card--exact' : ''}" href="/p/${p.id}">
				<span class="ms-card__fig">${drawing(p.shape, p.dims, { compact: true, size: 120 })}</span>
				<span class="ms-card__body"><strong>${esc(p.title)}</strong><span class="ms-card__meta">${trim(p.weight.toFixed(3))} ${esc(config.text.lbft)} · ${p.mills} ${esc(config.text.mills.toLowerCase())}</span></span></a>`).join('')
				|| `<p class="ms-hint">${esc(config.text.none)}</p>`;
		} catch {
			matchBox.innerHTML = '';
		}
	}

	builder.querySelectorAll('[data-shape]').forEach(button => button.addEventListener('click', () => {
		shape = button.dataset.shape;
		renderInputs();
	}));

	dimsForm.addEventListener('input', update);

	spec.addEventListener('submit', async event => {
		event.preventDefault();

		if (!current) {
			return;
		}

		const button = spec.querySelector('button[type="submit"]');
		button.disabled = true;

		try {
			const res = await fetch('/api/profiles', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ shape, dims: current }) });
			const data = await res.json();

			if (!res.ok) throw new Error(data.error);

			save(load().concat([{ profile_id: data.id, shape, dims: current, title: title(shape, current), custom: !data.existing, ...specOf(spec), id: Date.now() }]));
			added(spec);
		} catch {
			error.hidden = false;
		} finally {
			button.disabled = false;
		}
	});

	renderInputs();
}

/* ------------------------------------------------------------------ request page */

const requestPage = document.querySelector('[data-request-page]');

if (requestPage) {
	const text = JSON.parse(requestPage.getAttribute('data-request-page'));
	const list = requestPage.querySelector('[data-request-items]');
	const form = requestPage.querySelector('[data-request-form]');
	const errorBox = requestPage.querySelector('[data-request-error]');
	const units = u => text.units[u] || u;
	let serial = 0;

	// Catalog profiles and drawn shapes saved in this browser
	function render() {
		const items = load().filter(i => SHAPES[i.shape] || i.kind === 'library');

		list.innerHTML = items.length ? items.map(i => i.kind === 'library' ? `<article class="ms-item ms-item--lib" data-lib="${i.id}">
			<span class="ms-item__fig"><img src="/lib/${esc(i.img)}.png" alt=""></span>
			<div class="ms-item__body"><strong><a href="/lib/${esc(i.img)}.png" target="_blank" rel="noopener">${esc(i.title)}</a></strong> <small class="ms-muted">${esc(i.kgm)} kg/m</small>
			<div class="ms-lib-fields">
				<label class="ms-field"><span>${esc(text.order_qty)} *</span><span class="ms-qty"><input type="number" min="1" step="any" data-f="quantity" value="${esc(i.quantity)}">${unitSelect('qty_unit', i.qty_unit || 'lb')}</span></label>
				<label class="ms-field"><span>${esc(text.annual_usage)}</span><span class="ms-qty"><input type="number" min="0" step="any" data-f="annual_usage" value="${esc(i.annual_usage || '')}">${unitSelect('annual_unit', i.annual_unit || 'lb')}</span></label>
				<label class="ms-field"><span>${esc(text.required_by)}</span><input type="date" data-f="required_by" value="${esc(i.required_by || '')}"></label>
				<label class="ms-field"><span>${esc(text.alloy)}</span><input data-f="alloy" value="${esc(i.alloy || '')}" maxlength="60"></label>
				<label class="ms-field"><span>${esc(text.finish)}</span><input data-f="finish" value="${esc(i.finish || '')}" maxlength="80"></label>
				<label class="ms-field"><span>${esc(text.length)}</span><input data-f="length" value="${esc(i.length || '')}" maxlength="40"></label>
			</div></div>
			<button type="button" class="ms-link ms-link--danger" data-remove="${i.id}">${esc(text.remove)}</button></article>` : `<article class="ms-item">
			<span class="ms-item__fig">${drawing(i.shape, i.dims, { compact: true, size: 72 })}</span>
			<div class="ms-item__body"><strong>${i.profile_id && !i.custom ? `<a href="/p/${i.profile_id}">${esc(i.title)}</a>` : esc(i.title)}</strong>
			<dl><dt>${esc(text.order_qty)}</dt><dd>${esc(i.quantity)} ${esc(units(i.qty_unit || 'pcs'))}</dd>
			${i.annual_usage ? `<dt>${esc(text.annual_usage)}</dt><dd>${esc(i.annual_usage)} ${esc(units(i.annual_unit))}</dd>` : ''}
			${i.required_by ? `<dt>${esc(text.required_by)}</dt><dd>${esc(i.required_by)}</dd>` : ''}
			<dt>${esc(text.alloy)}</dt><dd>${esc(i.alloy)}</dd><dt>${esc(text.finish)}</dt><dd>${esc(i.finish)}</dd><dt>${esc(text.length)}</dt><dd>${esc(i.length)}</dd></dl>
			${i.note ? `<p class="ms-hint">${esc(i.note)}</p>` : ''}</div>
			<button type="button" class="ms-link ms-link--danger" data-remove="${i.id}">${esc(text.remove)}</button></article>`).join('')
			: `<p class="ms-empty">${esc(text.empty)}</p>`;
	}

	function unitSelect(name, selected) {
		return `<select data-f="${name}" aria-label="unit">${Object.entries(text.units).map(([k, l]) => `<option value="${k}"${k === selected ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
	}

	// Library lines are edited in place; keep the saved list in step
	list.addEventListener('input', event => {
		const field = event.target.closest('[data-f]');
		const row = event.target.closest('[data-lib]');

		if (!field || !row) return;

		save(load().map(i => String(i.id) === row.dataset.lib ? { ...i, [field.dataset.f]: field.value } : i));
	});

	list.addEventListener('click', event => {
		const id = event.target.closest('[data-remove]')?.dataset.remove;

		if (id) {
			save(load().filter(i => String(i.id) !== id));
			render();
		}
	});

	// Drawing and product lines
	function addLine(kind) {
		const box = requestPage.querySelector(`[data-lines="${kind}"]`);
		const node = requestPage.querySelector(`[data-template="${kind}"]`).content.firstElementChild.cloneNode(true);
		const prefix = kind[0] + (++serial) + '_';

		node.querySelectorAll('[name]').forEach(el => { el.name = prefix + el.name; });
		node.dataset.prefix = prefix;
		box.appendChild(node);
		number(kind);
		node.querySelector('input:not([type=file])')?.focus();
	}

	function number(kind) {
		requestPage.querySelectorAll(`[data-lines="${kind}"] .ms-line`).forEach((line, i) => { line.querySelector('[data-n]').textContent = i + 1; });
	}

	requestPage.addEventListener('click', event => {
		const add = event.target.closest('[data-add-line]');
		const remove = event.target.closest('[data-remove-line]');

		if (add) addLine(add.dataset.addLine);

		if (remove) {
			const line = remove.closest('.ms-line');
			const kind = line.dataset.line;
			line.remove();
			number(kind);
		}
	});

	// Start with one drawing line: custom extrusions are what most requests are about
	addLine('drawing');

	function fail(message) {
		errorBox.textContent = message;
		errorBox.hidden = false;
		errorBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
	}

	form.addEventListener('submit', async event => {
		event.preventDefault();
		errorBox.hidden = true;

		const data = new FormData(form);
		const payload = {};

		for (const key of ['company', 'name', 'email', 'phone', 'country', 'region', 'city', 'industry', 'annual_spend', 'origin', 'packing', 'packing_notes', 'message', 'website', 'lang']) {
			payload[key] = (data.get(key) || '').toString();
		}

		payload.certs = data.getAll('certs');
		payload.packing_extras = data.getAll('packing_extras');
		payload.nda = data.get('nda') ? 1 : 0;
		payload.items = load().filter(i => SHAPES[i.shape]).map(i => ({ ...i, kind: 'profile' }));

		for (const i of load().filter(i => i.kind === 'library')) {
			if (!(Number(i.quantity) > 0)) {
				list.querySelector(`[data-lib="${i.id}"] [data-f="quantity"]`)?.focus();
				return fail(text.err_items);
			}

			payload.items.push(i);
		}

		const body = new FormData();
		let files = 0;

		for (const line of requestPage.querySelectorAll('.ms-line')) {
			const prefix = line.dataset.prefix;
			const kind = line.dataset.line;
			const item = { kind, ...specOf(form, prefix), part: (data.get(prefix + 'part') || '').toString().trim(), product: (data.get(prefix + 'product') || '').toString() };
			const picked = [...(line.querySelector('input[type=file]')?.files || [])];

			// A line left empty is skipped; a line with files or a quantity needs its name
			if (!item.part && !picked.length && !data.get(prefix + 'quantity')) continue;

			if (!item.part) {
				line.querySelector('[name$="part"]').focus();
				return fail(text.err_items);
			}

			if (!data.get(prefix + 'quantity')) {
				line.querySelector('[name$="quantity"]').focus();
				return fail(text.err_items);
			}

			for (const file of picked) {
				const ext = file.name.toLowerCase().split('.').pop();
				if (!text.accept.includes(ext)) return fail(text.err_file.replace('%s', file.name));
				if (file.size > text.max_mb * 1048576) return fail(text.err_size.replace('%s', file.name));
				body.append('file_' + payload.items.length, file, file.name);
				files++;
			}

			payload.items.push(item);
		}

		if (files > text.max_files) return fail(text.err_count);
		if (!payload.company || !payload.name || !payload.email || !payload.phone || !payload.annual_spend || !form.email.checkValidity()) return fail(text.err_contact);
		if (!payload.items.length) return fail(text.err_items);

		body.append('payload', JSON.stringify(payload));

		const button = form.querySelector('button[type="submit"]');
		const label = button.textContent;
		button.disabled = true;
		button.textContent = text.sending;

		try {
			const res = await fetch('/api/requests', { method: 'POST', body });
			const answer = await res.json().catch(() => ({}));

			if (!res.ok) throw new Error(answer.error || 'error');

			save([]);
			form.outerHTML = `<div class="ms-sent ms-panel"><h2>${esc(text.sent_title)}</h2><p>${esc(text.sent.replace('%s', answer.ref))}</p></div>`;
			window.scrollTo({ top: 0, behavior: 'smooth' });
		} catch (e) {
			fail({ contact: text.err_contact, items: text.err_items, filetype: text.err_file.replace('%s', ''), filesize: text.err_size.replace('%s', ''), filecount: text.err_count }[e.message] || text.err_send);
			button.disabled = false;
			button.textContent = label;
		}
	});

	render();
}
