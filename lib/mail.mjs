// Email alerts. Off until RESEND_API_KEY and MAIL_FROM are set. Emails never ask anyone to connect, sign or sell.
import { randomBytes, createHash } from 'node:crypto';
import { memoryStore } from './store.mjs';
import { ApiError } from './sources.mjs';
const DAY = 864e5, PER_WALLET = 3, PER_DAY = 80;
const site = () => (process.env.PUBLIC_URL || 'http://localhost:4321').replace(/\/$/, '');
export const mailReady = () => !!(process.env.RESEND_API_KEY && process.env.MAIL_FROM);
export const validEmail = v => typeof v === 'string' && v.length <= 254 && /^[^\s@<>,;:"()[\]\\]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(v);
export const mask = v => v.replace(/^(.).*@(.).*(\.[^.]+)$/, '$1***@$2***$3');
// Coin names are written by strangers, so nothing in them may become a clickable link.
export const defuse = s => String(s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\w+:\/\//g, '').replace(/([A-Za-z0-9])\.(?=[A-Za-z]{2,})/g, '$1 ').slice(0, 220);

async function resend(m) {
  const r = await fetch('https://api.resend.com/emails', { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ from: process.env.MAIL_FROM, to: [m.to], subject: m.subject, text: m.text }) });
  if (!r.ok) throw new Error('Email was not accepted (' + r.status + ').');
}
// Which log lines are serious enough to email.
export const serious = e => e.level === 'danger' || /^(seller|delegate|poison|power:|unasked)/.test(e.key || '');

export class Mailer {
  // Limits live in the store, so they hold across every copy of the hosted function.
  constructor({ send = resend, ready = mailReady, now = Date.now, store = memoryStore() } = {}) { Object.assign(this, { send, ready, now, store }); }
  async post(m) {
    if (await this.store.incr('mail:' + new Date(this.now()).toISOString().slice(0, 10), 86400) > PER_DAY) throw new ApiError(429, 'Today\'s email limit is reached. Try again tomorrow.');
    await this.send(m);
  }
  // Ask the person who owns the address to confirm. Nothing else is sent before they do.
  async ask(g, email) {
    if (!this.ready()) throw new ApiError(503, 'Email alerts are not switched on yet.');
    if (!validEmail(email)) throw new ApiError(400, 'That is not an email address.');
    const key = 'ask:' + createHash('sha256').update(email.toLowerCase()).digest('hex').slice(0, 32);
    if (await this.store.incr(key, 600) > 1) throw new ApiError(429, 'We just emailed that address. Check your inbox or try again in 10 minutes.');
    const token = randomBytes(24).toString('hex');
    try {
      await this.post({ to: email, subject: 'Confirm your Egresso alerts', text: `Someone asked Egresso to email this address when something looks wrong with a Solana wallet they are watching.\n\nIf that was you, open this page and press Confirm:\n${site()}/#mail=confirm.${token}\n\nIf it was not you, ignore this email and nothing more will be sent.` });
    } catch (e) { await this.store.kvDel(key); throw e instanceof ApiError ? e : new ApiError(502, 'The email could not be sent. Try again later.'); }
    g.mail = { to: email, state: 'pending', token, sent: [], queue: [] };
  }
  // Called after every check with the new log lines.
  async alert(g, events) {
    const m = g.mail; if (m?.state !== 'on') return;
    m.queue = [...m.queue, ...events.filter(serious).map(e => defuse(e.text))].slice(-20);
    m.sent = m.sent.filter(x => this.now() - x < DAY);
    if (!m.queue.length || m.sent.length >= PER_WALLET || !this.ready()) return;
    const lines = m.queue;
    try {
      await this.post({ to: m.to, subject: `Egresso: ${lines.length === 1 ? 'something changed' : lines.length + ' things changed'} in your wallet`, text: `Wallet ${g.wallet.slice(0, 4)}...${g.wallet.slice(-4)}\n\n${lines.map(l => '- ' + l).join('\n')}\n\nTo see more, open Egresso yourself in your browser. This email will never ask you to connect a wallet, sign or sell.\nThese are Egresso's own estimates, not financial advice.\n\nStop these emails:\n${site()}/#mail=stop.${m.token}` });
      m.sent.push(this.now()); m.queue = []; m.error = null;
    } catch (e) { m.error = e.message; } // kept in the queue and tried again on the next check
  }
}
export const mailView = g => g.mail ? { state: g.mail.state, to: mask(g.mail.to), error: g.mail.error || null } : null;
