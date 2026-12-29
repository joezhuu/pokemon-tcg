// Rooms for two friends: the host's browser runs the game; this server only passes messages between the two.
// Each player holds a secret token (given when they create or join) and listens on a Server-Sent Events stream.
// Messages wait in a queue while a player is away, so a short drop (a reload of the stream) loses nothing.
import { randomBytes, randomInt } from 'node:crypto';

const rooms = new Map(); // code -> room
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I
const ROOM_TTL = 6 * 60 * 60 * 1000; // a room is forgotten 6 hours after its last message
const MAX_ROOMS = 200;
const MAX_QUEUE = 200;

const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max);
const newCode = () => Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
const newToken = () => randomBytes(16).toString('hex');

function sweep() {
  const now = Date.now();
  for (const [code, r] of rooms) if (now - r.touched > ROOM_TTL) { close(r); rooms.delete(code); }
}
setInterval(sweep, 10 * 60 * 1000).unref();

function close(r) { for (const s of [r.host, r.guest]) if (s?.res) { try { s.res.end(); } catch { /* gone */ } } }

function seat(name, deck) { return { name: clean(name, 20) || 'Player', deck: clean(deck, 40), token: newToken(), queue: [], res: null }; }

function deliver(s, msg) {
  if (!s) return;
  const line = `data: ${JSON.stringify(msg)}\n\n`;
  if (s.res) { try { s.res.write(line); return; } catch { s.res = null; } }
  s.queue.push(line);
  if (s.queue.length > MAX_QUEUE) s.queue.shift();
}

function find(code, token) {
  const r = rooms.get(String(code || '').toUpperCase());
  if (!r) return {};
  if (r.host.token === token) return { r, me: r.host, other: r.guest, role: 'host' };
  if (r.guest?.token === token) return { r, me: r.guest, other: r.host, role: 'guest' };
  return { r };
}

export function create({ name, deck }) {
  sweep();
  if (rooms.size >= MAX_ROOMS) return { status: 503, body: { error: 'Too many rooms are open. Try again later.' } };
  let code;
  do code = newCode(); while (rooms.has(code));
  const r = { code, host: seat(name, deck), guest: null, touched: Date.now() };
  rooms.set(code, r);
  return { status: 200, body: { code, token: r.host.token, role: 'host' } };
}

export function join(code, { name, deck }) {
  const r = rooms.get(String(code || '').toUpperCase());
  if (!r) return { status: 404, body: { error: 'No room has that code.' } };
  if (r.guest) return { status: 409, body: { error: 'That room is full.' } };
  r.guest = seat(name, deck);
  r.touched = Date.now();
  deliver(r.host, { t: 'joined', name: r.guest.name, deck: r.guest.deck });
  return { status: 200, body: { code: r.code, token: r.guest.token, role: 'guest', host: r.host.name } };
}

export function send(code, { token, msg }) {
  const { r, me, other } = find(code, token);
  if (!me) return { status: 403, body: { error: 'Not in this room.' } };
  r.touched = Date.now();
  if (msg && typeof msg === 'object') deliver(other, { ...msg, from: me === r.host ? 'host' : 'guest' });
  return { status: 200, body: { ok: true } };
}

export function leave(code, { token }) {
  const { r, me, other } = find(code, token);
  if (!me) return { status: 403, body: { error: 'Not in this room.' } };
  deliver(other, { t: 'left', name: me.name });
  close(r);
  rooms.delete(r.code);
  return { status: 200, body: { ok: true } };
}

// GET /api/rooms/<code>/events?token=...  (Server-Sent Events)
export function events(code, token, req, res) {
  const { r, me } = find(code, token);
  if (!me) { res.writeHead(403, { 'Content-Type': 'text/plain' }); return res.end('Not in this room.'); }
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.write(': hello\n\n');
  if (me.res) { try { me.res.end(); } catch { /* old stream */ } }
  me.res = res;
  for (const line of me.queue.splice(0)) res.write(line);
  const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch { /* closed */ } }, 20000);
  req.on('close', () => { clearInterval(ping); if (me.res === res) me.res = null; });
  r.touched = Date.now();
}
