// Outgoing email through Resend. Until RESEND_API_KEY and CONTACT_FROM are
// set, emails are skipped (and reported as skipped) so nothing else breaks.
import { esc } from './http.js';

export function resendMailer(env = process.env) {
  return async function send({ to, subject, html, replyTo }) {
    if (!env.RESEND_API_KEY || !env.CONTACT_FROM) return { sent: false, skipped: true };
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: env.CONTACT_FROM, to: Array.isArray(to) ? to : [to], subject, html, ...(replyTo ? { reply_to: replyTo } : {}) }),
      });
      if (!r.ok) {
        console.error('Resend error', r.status, await r.text());
        return { sent: false };
      }
      return { sent: true };
    } catch (err) {
      console.error('Resend request failed', err);
      return { sent: false };
    }
  };
}

/** A simple, readable email body in the Kamitron voice. */
export function emailHtml({ heading, paragraphs = [], action, footer }) {
  const body = paragraphs.map((p) => `<p style="margin:0 0 14px;line-height:1.6">${esc(p)}</p>`).join('');
  const button = action
    ? `<p style="margin:22px 0"><a href="${esc(action.url)}" style="background:#efc47c;color:#172017;padding:12px 18px;border-radius:4px;text-decoration:none;font-weight:600">${esc(action.label)}</a></p>`
    : '';
  const foot = footer ? `<p style="margin:24px 0 0;font-size:12px;color:#6b7a69">${esc(footer)}</p>` : '';
  return `<div style="font-family:Arial,Helvetica,sans-serif;color:#1d2a22;max-width:560px">
<p style="margin:0 0 6px;font-size:12px;letter-spacing:.14em;color:#8a6d3b">KAMITRON · OGUN FORGE ACADEMY</p>
<h1 style="margin:0 0 16px;font-size:22px">${esc(heading)}</h1>${body}${button}${foot}</div>`;
}
