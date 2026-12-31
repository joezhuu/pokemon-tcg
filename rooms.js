// Rooms for two friends: the host's browser runs the game; this server only passes messages between the two.
// Each player holds a secret token (given when they create or join) and listens on a Server-Sent Events stream.
// Messages wait in a queue while a player is away, so a reload of the page loses nothing.
// Each seat remembers the account that holds it, so that player can come back (Rejoin) after a reload,
// and the rooms are saved to rooms.json, so a server restart keeps them too.
import { randomBytes, randomInt } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FILE = fileURLToPath(new URL('./rooms.json', import.meta.url));
const rooms = new Map(); // code -> room
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I
const ROOM_TTL = 6 * 60 * 60 * 1000; // a room is forgotten 6 hours after its last message
const MAX_ROOMS = 200;
const MAX_QUEUE = 400;

const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max);
const newCode = () => Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
const newToken = () => randomBytes(16).toString('hex');

// ---- saved to disk (no open streams), a moment after each change
let saveTimer = null;
function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const strip = (s) => s && { name: s.name, deck: s.deck, token: s.token, user: s.user, queue: s.queue };
    const data = [...rooms.values()].map((r) => ({ code: r.code, touched: r.touched, host: strip(r.host), guest: strip(r.guest), save: r.save || null }));
    try { writeFileSync(FILE + '.tmp', JSON.stringify(data)); renameSync(FILE + '.tmp', FILE); } catch { /* keep going in memory */ }
  }, 500);
  saveTimer.unref?.();
}
try {
  for (const r of JSON.parse(readFileSync(FILE, 'utf8'))) {
    const seatOf = (s) => s && { ...s, queue: s.queue || [], res: null };
    rooms.set(r.code, { code: r.code, touched: r.touched, host: seatOf(r.host), guest: seatOf(r.guest), save: r.save || null });
  }
} catch { /* no saved rooms yet */ }

function sweep() {
  const now = Date.now();
  let changed = false;
  for (const [code, r] of rooms) if (now - r.touched > ROOM_TTL) { close(r); rooms.delete(code); changed = true; }
  if (changed) save();
}
setInterval(sweep, 10 * 60 * 1000).unref();

function close(r) { for (const s of [r.host, r.guest]) if (s?.res) { try { s.res.end(); } catch { /* gone */ } } }

function seat(name, deck, user) { return { name: clean(name, 20) || 'Player', deck: clean(deck, 40), token: newToken(), user: user ?? null, queue: [], res: null }; }

function deliver(s, msg) {
  if (!s) return;
  const line = `data: ${JSON.stringify(msg)}\n\n`;
  if (s.res) { try { s.res.write(line); return; } catch { s.res = null; } }
  s.queue.push(line);
  if (s.queue.length > MAX_QUEUE) s.queue.shift();
  save();
}

function find(code, token) {
  const r = rooms.get(String(code || '').toUpperCase());
  if (!r) return {};
  if (r.host.token === token) return { r, me: r.host, other: r.guest, role: 'host' };
  if (r.guest?.token === token) return { r, me: r.guest, other: r.host, role: 'guest' };
  return { r };
}

export function create({ name, deck, user }) {
  sweep();
  if (rooms.size >= MAX_ROOMS) return { status: 503, body: { error: 'Too many rooms are open. Try again later.' } };
  let code;
  do code = newCode(); while (rooms.has(code));
  const r = { code, host: seat(name, deck, user), guest: null, touched: Date.now() };
  rooms.set(code, r);
  save();
  return { status: 200, body: { code, token: r.host.token, role: 'host' } };
}

export function join(code, { name, deck, user }) {
  const r = rooms.get(String(code || '').toUpperCase());
  if (!r) return { status: 404, body: { error: 'No room has that code.' } };
  // Your own seat again (the same account): you get your seat back.
  if (user != null && r.host.user === user) return { status: 200, body: { code: r.code, token: r.host.token, role: 'host', guest: r.guest?.name || '', started: !!r.guest } };
  if (user != null && r.guest?.user === user) return { status: 200, body: { code: r.code, token: r.guest.token, role: 'guest', host: r.host.name, deck: r.guest.deck, rejoin: true } };
  if (r.guest) return { status: 409, body: { error: 'That room is full.' } };
  r.guest = seat(name, deck, user);
  r.touched = Date.now();
  deliver(r.host, { t: 'joined', name: r.guest.name, deck: r.guest.deck });
  save();
  return { status: 200, body: { code: r.code, token: r.guest.token, role: 'guest', host: r.host.name } };
}

// The newest room this account has a seat in, so the Play page can offer Rejoin.
export function mine(user) {
  if (user == null) return { status: 200, body: { room: null } };
  let best = null;
  for (const r of rooms.values()) {
    const role = r.host.user === user ? 'host' : r.guest?.user === user ? 'guest' : null;
    if (role && (!best || r.touched > best.r.touched)) best = { r, role };
  }
  if (!best) return { status: 200, body: { room: null } };
  const { r, role } = best;
  const me = role === 'host' ? r.host : r.guest, other = role === 'host' ? r.guest : r.host;
  return { status: 200, body: { room: { code: r.code, token: me.token, role, deck: me.deck, oppName: other?.name || '', oppDeck: other?.deck || '', started: !!r.guest, oppOnline: !!other?.res,
    save: role === 'host' ? r.save || null : null } } };
}

// One message, or a batch of them in order ({ msgs: [...] }): fewer trips when a move makes many updates.
export function send(code, { token, msg, msgs }) {
  const { r, me, other } = find(code, token);
  if (!me) return { status: 403, body: { error: 'Not in this room.' } };
  r.touched = Date.now();
  const from = me === r.host ? 'host' : 'guest';
  for (const m of Array.isArray(msgs) ? msgs : [msg]) {
    if (!m || typeof m !== 'object') continue;
    // The host's saved game stays here (not sent on), so the host can rejoin from any browser.
    if (m.t === 'save') { if (from === 'host' && m.save && typeof m.save === 'object') { r.save = m.save; save(); } continue; }
    deliver(other, { ...m, from });
  }
  return { status: 200, body: { ok: true } };
}

export function leave(code, { token }) {
  const { r, me, other } = find(code, token);
  if (!me) return { status: 403, body: { error: 'Not in this room.' } };
  deliver(other, { t: 'left', name: me.name });
  close(r);
  rooms.delete(r.code);
  save();
  return { status: 200, body: { ok: true } };
}

// GET /api/rooms/<code>/events?token=...  (Server-Sent Events)
export function events(code, token, req, res) {
  const { r, me, other } = find(code, token);
  if (!me) { res.writeHead(403, { 'Content-Type': 'text/plain' }); return res.end('Not in this room.'); }
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.socket?.setNoDelay?.(true);
  res.write(': hello\n\n');
  // The seat opened in another tab or browser: the old one is told to stop (else the two would take turns reconnecting).
  if (me.res) { try { me.res.write(`data: ${JSON.stringify({ t: 'taken' })}\n\n`); me.res.end(); } catch { /* old stream */ } }
  me.res = res;
  for (const line of me.queue.splice(0)) res.write(line);
  // Tell the other player you are here (they show "back"), and tell you whether they are.
  if (other?.res) { try { other.res.write(`data: ${JSON.stringify({ t: 'presence', on: true })}\n\n`); } catch { /* gone */ } }
  res.write(`data: ${JSON.stringify({ t: 'presence', on: !!other?.res })}\n\n`);
  const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch { /* closed */ } }, 20000);
  req.on('close', () => {
    clearInterval(ping);
    if (me.res !== res) return; // a newer stream took over
    me.res = null;
    const o = me === r.host ? r.guest : r.host; // read again: the guest may have joined since
    if (rooms.get(r.code) === r && o?.res) { try { o.res.write(`data: ${JSON.stringify({ t: 'presence', on: false })}\n\n`); } catch { /* gone */ } }
  });
  r.touched = Date.now();
  save();
}
