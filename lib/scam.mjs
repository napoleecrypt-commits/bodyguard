// Scam checks. A scam coin in a wallet cannot take anything by itself: people lose money when they open its links,
// swap it on a fake site, sign for it, or copy a fake address. So every warning here says what not to do.
import { rpc, ADDRESS } from './sources.mjs';
import { phishing, plain } from './rules.mjs';
const short = a => a.slice(0, 4) + '…' + a.slice(-4);
const TOKEN_2022 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

// Hidden powers built into a coin, read straight from Solana. listed: CoinGecko has a page for it.
export function powers(info, owner, listed) {
  const f = [], add = (level, key, text) => f.push({ level, key, text }), ext = Object.fromEntries((info?.extensions || []).map(e => [e.extension, e.state || {}]));
  const big = listed ? 'info' : 'danger'; // listed issuers (regulated dollar coins, tokenized stocks) often must keep these powers; an unknown coin has no reason to
  if (ext.permanentDelegate?.delegate) add(big, 'power:take', 'Its creator can take this coin out of any wallet, including yours, at any time.');
  if (ext.nonTransferable) add('danger', 'power:nosend', 'It cannot be sent or sold at all.');
  if (ext.pausableConfig?.paused) add('danger', 'power:paused', 'All transfers of it are paused right now, so it cannot be sold.');
  else if (ext.pausableConfig) add(big, 'power:pause', 'Its creator can pause all transfers, which would stop you selling.');
  const fee = Math.max(Number(ext.transferFeeConfig?.newerTransferFee?.transferFeeBasisPoints || 0), Number(ext.transferFeeConfig?.olderTransferFee?.transferFeeBasisPoints || 0)) / 100;
  if (fee >= 10) add('danger', 'power:fee', `Every transfer or sale is taxed ${fee}%.`);
  else if (fee > 0) add('warn', 'power:fee', `Every transfer or sale is taxed ${fee}%.`);
  if (ext.transferFeeConfig?.transferFeeConfigAuthority) add(listed ? 'info' : 'warn', 'power:feeup', 'Its creator can raise the tax on every sale later.');
  if (ext.transferHook?.programId) add(big, 'power:hook', 'Every transfer runs the creator\'s own program, which can block sales.');
  if (ext.defaultAccountState?.accountState === 'frozen') add(big, 'power:startfrozen', 'New holders start frozen until the creator allows them.');
  if (listed) for (const x of f) if (x.level === 'info' && x.key !== 'power:feeup') x.text += ' Common for a regulated issuer, but worth knowing.';
  return { program: owner === TOKEN_2022 ? 'token-2022' : 'token', mintAuth: info ? (info.mintAuthority ? 'yes' : 'no') : null, freeze: info ? (info.freezeAuthority ? 'yes' : 'no') : null, flags: f };
}
// One Solana request for up to 100 coins.
export async function readPowers(mints, listed = new Set()) {
  const ok = [...new Set(mints.filter(m => ADDRESS.test(m)))].slice(0, 100), out = new Map(); if (!ok.length) return out;
  const r = await rpc('getMultipleAccounts', [ok, { encoding: 'jsonParsed' }]);
  r.value.forEach((a, i) => { const info = a?.data?.parsed?.type === 'mint' ? a.data.parsed.info : null; if (info) out.set(ok[i], powers(info, a.owner, listed.has(ok[i]))); });
  return out;
}

// Fake-address scams: someone sends you a tiny amount from an address made to look like one you use, hoping you copy it later.
export function poisoning(wallet, transfers) {
  const t = transfers.filter(x => x.from_address && x.to_address), out = [];
  const sentTo = new Map(); for (const x of [...t].reverse()) if (x.direction === 'out' && x.to_address !== wallet && !sentTo.has(x.to_address)) sentTo.set(x.to_address, x.block_timestamp);
  const look = (a, b) => a !== b && a.slice(0, 4) === b.slice(0, 4) && a.slice(-4) === b.slice(-4);
  const seen = new Set();
  for (const x of t) {
    const other = x.direction === 'in' ? x.from_address : x.to_address; if (other === wallet || seen.has(other)) continue;
    const real = [...sentTo.keys()].find(a => look(other, a)); if (!real) continue;
    seen.add(other);
    // Sending money to a lookalike after using the real one is the worst case: it may already have worked.
    const paid = x.direction === 'out' && sentTo.get(real) < x.block_timestamp;
    out.push({ fake: other, real, at: x.block_timestamp, level: 'danger', paid, text: paid
      ? `You sent ${plain(x.symbol) || 'coins'} to ${short(other)}, which looks like ${short(real)}, an address you used before. Check that this was really yours.`
      : `${short(other)} sent you ${plain(x.symbol) || 'a coin'} and looks almost the same as ${short(real)}, an address you sent to. It is a fake. Never copy addresses from your history.` });
  }
  return out;
}

// Coins that arrived in a transfer where you sent nothing back, so you did not buy them.
export function unasked(transfers) {
  const outTx = new Set(transfers.filter(x => x.direction === 'out').map(x => x.tx_hash)), got = new Map();
  for (const x of transfers) if (x.direction === 'in' && !outTx.has(x.tx_hash) && ADDRESS.test(x.token_address || '') && x.token_address !== '11111111111111111111111111111111' && !got.has(x.token_address))
    got.set(x.token_address, { mint: x.token_address, name: plain(x.name), symbol: plain(x.symbol), from: x.from_address, at: x.block_timestamp });
  return got;
}

// What CoinGecko's on-chain token page says, as warnings.
export function geckoFlags(a = {}) {
  const f = [], add = (level, key, text) => f.push({ level, key, text });
  if (a.is_honeypot === true || a.is_honeypot === 'yes') add('danger', 'honeypot', 'CoinGecko marks it as a honeypot: you can buy it but not sell it.');
  const s = Number(a.gt_score); if (a.gt_score !== null && a.gt_score !== undefined && Number.isFinite(s) && s < 30) add('warn', 'trust', `Its GeckoTerminal trust score is ${Math.round(s)} out of 100.`);
  return f;
}
// Everything we know about one coin, put together as one verdict.
export function verdict(flags) {
  const d = flags.filter(f => f.level === 'danger').length, w = flags.filter(f => f.level === 'warn').length;
  return d ? { level: 'danger', label: 'Looks like a trap' } : w ? { level: 'warn', label: 'Be careful' } : { level: 'ok', label: 'No trap found' };
}
export const nameFlags = (name, symbol, listed) => listed ? [] : phishing({ name, symbol, listed });
