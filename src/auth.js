/**
 * Customer accounts: email + password, and Google Sign-In (OAuth 2.0 authorization code flow).
 *
 * - Passwords: PBKDF2-SHA256, 100,000 iterations, 16-byte salt (Web Crypto).
 * - Sessions: random 32-byte token in an HttpOnly, Secure, SameSite=Lax cookie; only its SHA-256 is stored.
 * - Google: needs the GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET secrets; the button is hidden without them.
 * - Email verification and password reset links are sent with Cloudflare Email Service when the EMAIL
 *   binding and MAIL_FROM are set; without them accounts work but stay unverified, and reset asks the
 *   customer to contact us.
 * - POSTs must come from this site (Origin check) — with SameSite cookies this blocks cross-site forms.
 */
import { e, html, page, redirect } from './html.js';

const COOKIE = 'ms_session';
const SESSION_DAYS = 30;
const ITERATIONS = 100000;
const enc = new TextEncoder();

const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const random = (n = 32) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha256 = async text => hex(await crypto.subtle.digest('SHA-256', enc.encode(text)));
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, max);
const validEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && v.length <= 160;

export async function hashPassword(password, salt = random(16)) {
	const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
	const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: ITERATIONS }, key, 256);

	return `pbkdf2$${ITERATIONS}$${salt}$${hex(bits)}`;
}

async function checkPassword(password, stored) {
	const [kind, , salt, expected] = String(stored || '').split('$');

	if (kind !== 'pbkdf2' || !salt) {
		return false;
	}

	const actual = (await hashPassword(password, salt)).split('$')[3];
	let diff = actual.length ^ expected.length;

	for (let i = 0; i < Math.min(actual.length, expected.length); i++) diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);

	return diff === 0;
}

/* ------------------------------------------------------------------ sessions */

export async function currentUser(request, env) {
	const m = (request.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})`));

	if (!m) return null;

	const row = await env.DB.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires > ?`).bind(await sha256(m[1]), Date.now()).first();

	return row || null;
}

async function startSession(env, user, to = '/account') {
	const token = random();

	await env.DB.batch([
		env.DB.prepare(`INSERT INTO sessions (token, user_id, expires) VALUES (?, ?, ?)`).bind(await sha256(token), user.id, Date.now() + SESSION_DAYS * 86400000),
		env.DB.prepare(`UPDATE users SET last_login = datetime('now') WHERE id = ?`).bind(user.id),
		env.DB.prepare(`DELETE FROM sessions WHERE expires < ?`).bind(Date.now())
	]);

	return redirect(safeNext(to), { 'set-cookie': `${COOKIE}=${token}; Path=/; Max-Age=${SESSION_DAYS * 86400}; HttpOnly; Secure; SameSite=Lax` });
}

const safeNext = to => /^\/(?!\/)[\w\-/?=&.%]*$/.test(String(to || '')) ? to : '/account';

function sameOrigin(request, url) {
	const origin = request.headers.get('origin');

	return !origin || origin === url.origin;
}

/* ------------------------------------------------------------------ email (verification, reset) */

async function sendMail(env, to, subject, text) {
	if (!env.EMAIL || !env.MAIL_FROM) {
		return false;
	}

	try {
		await env.EMAIL.send({ from: { email: env.MAIL_FROM, name: 'Metal Sourcing' }, to, subject, text, html: `<p>${e(text).replace(/\n/g, '<br>').replace(/(https:\/\/\S+)/g, '<a href="$1">$1</a>')}</p>` });
		return true;
	} catch (error) {
		console.error('auth mail', error.code || '', error.message);
		return false;
	}
}

async function issueToken(env, userId, kind, hours) {
	const token = random();

	await env.DB.prepare(`INSERT INTO user_tokens (token, user_id, kind, expires) VALUES (?, ?, ?, ?)`).bind(await sha256(token), userId, kind, Date.now() + hours * 3600000).run();

	return token;
}

async function useToken(env, token, kind) {
	if (!/^[a-f0-9]{64}$/.test(String(token || ''))) return null;

	const hash = await sha256(token);
	const row = await env.DB.prepare(`SELECT * FROM user_tokens WHERE token = ? AND kind = ? AND expires > ?`).bind(hash, kind, Date.now()).first();

	if (row) await env.DB.prepare(`DELETE FROM user_tokens WHERE token = ?`).bind(hash).run();

	return row;
}

async function sendVerification(env, url, user, t) {
	const token = await issueToken(env, user.id, 'verify', 72);

	return sendMail(env, user.email, t('auth_verify_subject'), t('auth_verify_text', `${url.origin}/account/verify?token=${token}`));
}

/* ------------------------------------------------------------------ router */

export async function handle(request, c) {
	const { path, url, env, t } = c;
	const post = request.method === 'POST';

	if (post && !sameOrigin(request, url)) {
		return new Response('Forbidden', { status: 403 });
	}

	if (path === '/account/login') return post ? login(request, c) : authPage(c, 'login');
	if (path === '/account/register') return post ? register(request, c) : authPage(c, 'register');
	if (path === '/account/logout' && post) return logout(request, env);
	if (path === '/account/verify') return verify(c);
	if (path === '/account/forgot') return post ? forgot(request, c) : authPage(c, 'forgot');
	if (path === '/account/reset') return post ? reset(request, c) : authPage(c, 'reset', { token: url.searchParams.get('token') || '' });
	if (path === '/auth/google') return googleStart(c);
	if (path === '/auth/google/callback') return googleCallback(request, c);

	if (path === '/account') {
		const user = await currentUser(request, env);
		if (!user) return redirect('/account/login?next=/account');
		return post ? saveProfile(request, c, user) : accountPage(c, user);
	}

	return null;
}

/* ------------------------------------------------------------------ pages */

function authPage(c, mode, data = {}) {
	const { t, env, url } = c;
	const next = safeNext(data.next || url.searchParams.get('next') || '/account');
	const google = env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && mode !== 'reset' && mode !== 'forgot'
		? `<a class="ms-btn ms-btn--google ms-btn--block" href="/auth/google?next=${encodeURIComponent(next)}">${GOOGLE_ICON} ${e(t('auth_google'))}</a><p class="ms-or"><span>${e(t('auth_or'))}</span></p>` : '';
	const msg = data.error ? `<p class="ms-error">${e(data.error)}</p>` : data.ok ? `<p class="ms-flash">${e(data.ok)}</p>` : url.searchParams.get('ok') ? `<p class="ms-flash">${e(t(url.searchParams.get('ok')) || '')}</p>` : '';
	const field = (name, label, type = 'text', extra = '') => `<label class="ms-field"><span>${e(label)}</span><input name="${name}" type="${type}" value="${e(data[name] || '')}" ${extra}></label>`;
	let form = '';

	if (mode === 'login') {
		form = `<form method="post" action="/account/login">
  <input type="hidden" name="next" value="${e(next)}">
  ${field('email', t('email_work'), 'email', 'required autocomplete="email" autofocus')}
  ${field('password', t('auth_password'), 'password', 'required autocomplete="current-password"').replace(` value="${e(data.password || '')}"`, '')}
  <button class="ms-btn ms-btn--primary ms-btn--block">${e(t('auth_login'))}</button>
</form>
<p class="ms-hint"><a href="/account/forgot">${e(t('auth_forgot'))}</a></p>
<p>${e(t('auth_no_account'))} <a href="/account/register?next=${encodeURIComponent(next)}">${e(t('auth_register'))}</a></p>`;
	} else if (mode === 'register') {
		form = `<form method="post" action="/account/register">
  <input type="hidden" name="next" value="${e(next)}">
  ${field('name', t('name'), 'text', 'required maxlength="100" autocomplete="name"')}
  ${field('company', t('company'), 'text', 'required maxlength="120" autocomplete="organization"')}
  ${field('email', t('email_work'), 'email', 'required autocomplete="email"')}
  <label class="ms-field"><span>${e(t('auth_password'))}</span><input name="password" type="password" required minlength="10" autocomplete="new-password"><small class="ms-hint">${e(t('auth_password_hint'))}</small></label>
  <label class="ms-hp" aria-hidden="true">Website <input name="website" tabindex="-1" autocomplete="off"></label>
  <button class="ms-btn ms-btn--primary ms-btn--block">${e(t('auth_register'))}</button>
</form>
<p>${e(t('auth_have_account'))} <a href="/account/login?next=${encodeURIComponent(next)}">${e(t('auth_login'))}</a></p>`;
	} else if (mode === 'forgot') {
		form = `<form method="post" action="/account/forgot"><p class="ms-hint">${e(t('auth_forgot_lead'))}</p>
  ${field('email', t('email_work'), 'email', 'required autocomplete="email" autofocus')}
  <button class="ms-btn ms-btn--primary ms-btn--block">${e(t('auth_send_link'))}</button></form>
<p><a href="/account/login">${e(t('auth_login'))}</a></p>`;
	} else if (mode === 'reset') {
		form = `<form method="post" action="/account/reset"><input type="hidden" name="token" value="${e(data.token || '')}">
  <label class="ms-field"><span>${e(t('auth_new_password'))}</span><input name="password" type="password" required minlength="10" autocomplete="new-password"><small class="ms-hint">${e(t('auth_password_hint'))}</small></label>
  <button class="ms-btn ms-btn--primary ms-btn--block">${e(t('auth_save_password'))}</button></form>`;
	}

	const titles = { login: 'auth_login_title', register: 'auth_register_title', forgot: 'auth_forgot', reset: 'auth_new_password' };
	const body = `<section class="ms-wrap ms-section ms-auth"><div class="ms-auth__box ms-panel">
  <h1>${e(t(titles[mode]))}</h1>
  ${mode === 'register' ? `<p class="ms-hint">${e(t('auth_register_lead'))}</p>` : ''}
  ${msg}${google}${form}
</div></section>`;

	return html(page({ ...c, title: t(titles[mode]), body, noindex: true, active: 'account' }), { status: data.error ? 400 : 200 });
}

async function accountPage(c, user, flash = '') {
	const { t, env } = c;
	const requests = (await env.DB.prepare(`SELECT r.ref, r.created_at, r.status, (SELECT COUNT(*) FROM request_items i WHERE i.request_id = r.id) AS items FROM requests r WHERE r.user_id = ? OR (r.user_id IS NULL AND r.email = ? AND ? = 1) ORDER BY r.id DESC LIMIT 100`).bind(user.id, user.email, user.email_verified).all()).results;
	const status = s => t('rstatus_' + s.replace(' ', '_'));
	const field = (name, label, extra = '') => `<label class="ms-field"><span>${e(label)}</span><input name="${name}" value="${e(user[name] || '')}" ${extra}></label>`;

	const body = `<section class="ms-wrap ms-section">
  <h1>${e(t('account_title'))}</h1>
  ${flash ? `<p class="ms-flash">${e(flash)}</p>` : ''}
  ${user.email_verified ? '' : `<div class="ms-panel ms-panel--warn">${e(t('auth_unverified'))}${env.EMAIL ? ` <form method="post" action="/account" class="ms-inline"><input type="hidden" name="resend" value="1"><button class="ms-link">${e(t('auth_resend'))}</button></form>` : ''}</div>`}
  <div class="ms-admin__cols">
    <section class="ms-panel">
      <h2>${e(t('account_requests'))}</h2>
      ${requests.length ? `<table class="ms-table"><thead><tr><th>${e(t('account_ref'))}</th><th>${e(t('account_date'))}</th><th>${e(t('account_items'))}</th><th>${e(t('account_status'))}</th></tr></thead><tbody>${requests.map(r => `<tr><td class="ms-mono">${e(r.ref)}</td><td>${e(r.created_at.slice(0, 10))}</td><td>${r.items}</td><td>${e(status(r.status))}</td></tr>`).join('')}</tbody></table>` : `<p class="ms-hint">${e(t('account_no_requests'))}</p>`}
      <p><a class="ms-btn ms-btn--primary" href="/request">${e(t('hero_cta_quote'))}</a></p>
    </section>
    <form method="post" action="/account" class="ms-panel">
      <h2>${e(t('request_details'))}</h2>
      <p class="ms-hint">${e(user.email)}${user.google_sub ? ' · Google' : ''}</p>
      ${field('company', t('company'), 'maxlength="120" required')}
      ${field('name', t('name'), 'maxlength="100" required')}
      ${field('phone', t('phone'), 'maxlength="40"')}
      <div class="ms-two">${field('country', t('country'), 'maxlength="60"')}${field('region', t('region'), 'maxlength="60"')}</div>
      ${field('city', t('city_ship'), 'maxlength="120"')}
      <p class="ms-hint">${e(t('account_prefill'))}</p>
      <button class="ms-btn ms-btn--primary">${e(t('account_save'))}</button>
    </form>
  </div>
  <form method="post" action="/account/logout"><button class="ms-btn">${e(t('auth_logout'))}</button></form>
</section>`;

	return html(page({ ...c, title: t('account_title'), body, noindex: true, active: 'account' }));
}

/* ------------------------------------------------------------------ actions */

async function form(request) {
	return Object.fromEntries([...(await request.formData())].map(([k, v]) => [k, typeof v === 'string' ? v : '']));
}

async function login(request, c) {
	const { env, t } = c;
	const data = await form(request);
	const email = clean(data.email, 160).toLowerCase();
	const user = validEmail(email) ? await env.DB.prepare(`SELECT * FROM users WHERE email = ?`).bind(email).first() : null;

	if (!user || !user.password || !(await checkPassword(String(data.password || ''), user.password))) {
		await new Promise(r => setTimeout(r, 600));
		return authPage(c, 'login', { email, next: data.next, error: user && !user.password ? t('auth_use_google') : t('auth_wrong') });
	}

	return startSession(env, user, data.next);
}

async function register(request, c) {
	const { env, t, url } = c;
	const data = await form(request);
	const fields = { name: clean(data.name, 100), company: clean(data.company, 120), email: clean(data.email, 160).toLowerCase() };
	const password = String(data.password || '');

	if (data.website) return authPage(c, 'register', { ...fields, error: t('auth_check') });
	if (!fields.name || !fields.company || !validEmail(fields.email)) return authPage(c, 'register', { ...fields, next: data.next, error: t('auth_check') });
	if (password.length < 10 || password.length > 200) return authPage(c, 'register', { ...fields, next: data.next, error: t('auth_password_hint') });

	const existing = await env.DB.prepare(`SELECT id FROM users WHERE email = ?`).bind(fields.email).first();

	if (existing) return authPage(c, 'register', { ...fields, next: data.next, error: t('auth_exists') });

	const user = await env.DB.prepare(`INSERT INTO users (email, name, company, password) VALUES (?, ?, ?, ?) RETURNING *`).bind(fields.email, fields.name, fields.company, await hashPassword(password)).first();

	await sendVerification(env, url, user, t);

	return startSession(env, user, data.next);
}

async function logout(request, env) {
	const m = (request.headers.get('cookie') || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})`));

	if (m) await env.DB.prepare(`DELETE FROM sessions WHERE token = ?`).bind(await sha256(m[1])).run();

	return redirect('/', { 'set-cookie': `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax` });
}

async function verify(c) {
	const row = await useToken(c.env, c.url.searchParams.get('token'), 'verify');

	if (row) await c.env.DB.prepare(`UPDATE users SET email_verified = 1 WHERE id = ?`).bind(row.user_id).run();

	return redirect(row ? '/account/login?ok=auth_verified' : '/account/login?ok=auth_link_expired');
}

async function forgot(request, c) {
	const { env, t, url } = c;
	const data = await form(request);
	const email = clean(data.email, 160).toLowerCase();

	if (!env.EMAIL || !env.MAIL_FROM) {
		return authPage(c, 'forgot', { email, error: t('auth_reset_contact') });
	}

	const user = validEmail(email) ? await env.DB.prepare(`SELECT * FROM users WHERE email = ?`).bind(email).first() : null;

	if (user) {
		const token = await issueToken(env, user.id, 'reset', 2);
		await sendMail(env, user.email, t('auth_reset_subject'), t('auth_reset_text', `${url.origin}/account/reset?token=${token}`));
	}

	// Same answer whether or not the address has an account
	return authPage(c, 'forgot', { ok: t('auth_reset_sent') });
}

async function reset(request, c) {
	const { env, t } = c;
	const data = await form(request);
	const password = String(data.password || '');

	if (password.length < 10 || password.length > 200) return authPage(c, 'reset', { token: data.token, error: t('auth_password_hint') });

	const row = await useToken(env, data.token, 'reset');

	if (!row) return authPage(c, 'forgot', { error: t('auth_link_expired') });

	await env.DB.batch([
		env.DB.prepare(`UPDATE users SET password = ?, email_verified = 1 WHERE id = ?`).bind(await hashPassword(password), row.user_id),
		env.DB.prepare(`DELETE FROM sessions WHERE user_id = ?`).bind(row.user_id)
	]);

	return redirect('/account/login?ok=auth_password_saved');
}

async function saveProfile(request, c, user) {
	const { env, t, url } = c;
	const data = await form(request);

	if (data.resend) {
		await sendVerification(env, url, user, t);
		return accountPage(c, user, t('auth_verify_sent'));
	}

	await env.DB.prepare(`UPDATE users SET name = ?, company = ?, phone = ?, country = ?, region = ?, city = ? WHERE id = ?`)
		.bind(clean(data.name, 100) || user.name, clean(data.company, 120) || user.company, clean(data.phone, 40), clean(data.country, 60), clean(data.region, 60), clean(data.city, 120), user.id).run();

	return accountPage(c, await env.DB.prepare(`SELECT * FROM users WHERE id = ?`).bind(user.id).first(), t('account_saved'));
}

/* ------------------------------------------------------------------ Google */

function googleStart(c) {
	const { env, url } = c;

	if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return redirect('/account/login');

	const state = random(16);
	const next = safeNext(url.searchParams.get('next') || '/account');
	const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth');

	auth.search = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: `${url.origin}/auth/google/callback`, response_type: 'code', scope: 'openid email profile', state, prompt: 'select_account' });

	return new Response(null, { status: 302, headers: {
		location: auth.href,
		'set-cookie': `ms_oauth=${state}.${encodeURIComponent(next)}; Path=/auth/google; Max-Age=600; HttpOnly; Secure; SameSite=Lax`
	} });
}

async function googleCallback(request, c) {
	const { env, url, t } = c;
	const saved = (request.headers.get('cookie') || '').match(/(?:^|;\s*)ms_oauth=([a-f0-9]{32})\.([^;]*)/);
	const clear = 'ms_oauth=; Path=/auth/google; Max-Age=0; HttpOnly; Secure; SameSite=Lax';

	if (!saved || saved[1] !== url.searchParams.get('state') || !url.searchParams.get('code')) {
		return redirect('/account/login?ok=auth_google_failed', { 'set-cookie': clear });
	}

	const res = await fetch('https://oauth2.googleapis.com/token', {
		method: 'POST',
		headers: { 'content-type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({ code: url.searchParams.get('code'), client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: `${url.origin}/auth/google/callback`, grant_type: 'authorization_code' })
	});
	const tokens = await res.json().catch(() => ({}));

	// The ID token comes straight from Google over TLS, so its claims can be read without re-checking the signature
	let claims = {};

	try {
		claims = JSON.parse(atob(String(tokens.id_token || '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
	} catch { /* handled below */ }

	const email = String(claims.email || '').toLowerCase();

	if (!res.ok || claims.aud !== env.GOOGLE_CLIENT_ID || !['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss) || !claims.sub || !claims.email_verified || !validEmail(email)) {
		return redirect('/account/login?ok=auth_google_failed', { 'set-cookie': clear });
	}

	let user = await env.DB.prepare(`SELECT * FROM users WHERE google_sub = ?`).bind(claims.sub).first()
		|| await env.DB.prepare(`SELECT * FROM users WHERE email = ?`).bind(email).first();

	if (user) {
		await env.DB.prepare(`UPDATE users SET google_sub = ?, email_verified = 1, name = CASE WHEN name = '' THEN ? ELSE name END WHERE id = ?`).bind(claims.sub, clean(claims.name, 100), user.id).run();
	} else {
		user = await env.DB.prepare(`INSERT INTO users (email, name, google_sub, email_verified) VALUES (?, ?, ?, 1) RETURNING *`).bind(email, clean(claims.name, 100), claims.sub).first();
	}

	const response = await startSession(env, user, user.company ? decodeURIComponent(saved[2]) : '/account?welcome=1');
	response.headers.append('set-cookie', clear);

	return response;
}

const GOOGLE_ICON = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.2l7.9 6.2C12.5 13.6 17.8 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.7 6c4.5-4.2 6.9-10.3 6.9-17.7z"/><path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C1 16.6 0 20.2 0 24s1 7.4 2.7 10.8l7.9-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.7-6c-2.1 1.4-4.9 2.3-8.2 2.3-6.2 0-11.5-4.1-13.4-9.9l-7.9 6.2C6.6 42.6 14.6 48 24 48z"/></svg>';
