/**
 * New-request e-mail through Cloudflare Email Routing (send_email binding "MAILER").
 * Needs MAIL_FROM (an address on metalsourcing.ca) and MAIL_TO (a verified destination);
 * without them requests are still saved and listed in the admin.
 */
import { EmailMessage } from 'cloudflare:email';

export const PACKING_LABEL = { standard: 'Standard bundle (top & bottom wood strapping)', foursided: 'Four-sided wood strapping', lumber: 'Lumber support', wrapped: 'Fully covered, cardboard & shrink wrap', crated: 'Crated bundle' };
export const PACKING_EXTRA_LABEL = { corners: 'corner boards', layers: 'foam or cardboard between layers', foam: 'foam woven between pieces', film: 'protective film', paper: 'paper interleaving' };

export async function notifyRequest(env, request, items, files, origin) {
	if (!env.MAILER || !env.MAIL_FROM || !env.MAIL_TO) {
		return;
	}

	const qty = i => `${i.quantity} ${i.qty_unit}`;
	const lines = items.map((i, n) => [
		`${n + 1}. ${i.kind === 'drawing' ? 'Drawing: ' : i.kind === 'product' ? `${i.product}: ` : ''}${i.title}${i.kind === 'profile' && !i.profile_id ? ' (custom shape)' : ''}`,
		`   Order: ${qty(i)}${i.annual_usage ? ` · annual usage ${i.annual_usage} ${i.annual_unit}` : ''}${i.required_by ? ` · required by ${i.required_by}` : ''}`,
		[i.alloy, i.finish, i.length].filter(Boolean).length ? `   ${[i.alloy, i.finish, i.length].filter(Boolean).join(', ')}` : '',
		i.note ? `   Note: ${i.note}` : ''
	].filter(Boolean).join('\n'));

	const text = [
		`New request ${request.ref}`,
		'',
		`Company: ${request.company}`,
		`Name: ${request.name}`,
		`Email: ${request.email}`,
		request.phone && `Phone: ${request.phone}`,
		`Location: ${[request.city, request.region, request.country].filter(Boolean).join(', ')}`,
		request.industry && `Industry: ${request.industry}`,
		`Annual aluminum spend: ${request.annual_spend || '—'}`,
		`Mill origin: ${request.origin}`,
		request.certs && `Documents: ${request.certs}`,
		`Packing: ${PACKING_LABEL[request.packing] || request.packing || 'standard'}${request.packing_extras ? ' + ' + request.packing_extras.split(',').map(x => PACKING_EXTRA_LABEL[x] || x).join(', ') : ''}${request.packing_notes ? ` (${request.packing_notes})` : ''}`,
		request.nda ? 'NDA requested before drawings are shared' : '',
		'',
		...lines,
		'',
		files.length ? `Files (${files.length}): ${files.map(f => f.name).join(', ')}` : '',
		request.message && `Message:\n${request.message}\n`,
		`Open in admin: ${origin}/admin/requests/${request.id}`
	].filter(line => typeof line === 'string').join('\n').replace(/\n{3,}/g, '\n\n');

	const subject = `Request ${request.ref} — ${request.company || request.name}`;
	const raw = [
		`From: Metal Sourcing <${env.MAIL_FROM}>`,
		`To: ${env.MAIL_TO}`,
		`Reply-To: ${request.email.replace(/[\r\n<>]/g, '')}`,
		`Subject: =?UTF-8?B?${b64(subject)}?=`,
		`Message-ID: <${crypto.randomUUID()}@${env.MAIL_FROM.split('@')[1]}>`,
		`Date: ${new Date().toUTCString()}`,
		'MIME-Version: 1.0',
		'Content-Type: text/plain; charset=utf-8',
		'Content-Transfer-Encoding: base64',
		'',
		b64(text).replace(/.{76}/g, '$&\r\n')
	].join('\r\n');

	await env.MAILER.send(new EmailMessage(env.MAIL_FROM, env.MAIL_TO, raw));
}

function b64(text) {
	const bytes = new TextEncoder().encode(text);
	let bin = '';

	bytes.forEach(b => { bin += String.fromCharCode(b); });

	return btoa(bin);
}
