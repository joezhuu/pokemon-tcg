// Accounts: email + password, sign up with an invite code, a login cookie that lasts 30 days.
// Passwords are kept as scrypt hashes with a random salt. The cookie holds a random token; the database keeps
// only its SHA-256, so a copy of tcg.db cannot be used to log in.
// The first account made on this computer (no invite needed, no accounts yet) is the admin.
import { scrypt, randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { db, now } from './db.js';

const scryptAsync = promisify(scrypt);
const COOKIE = 'tcg_sid';
const DAYS = 30;
const sha = (s) => createHash('sha256').update(s).digest('hex');

async function hashPassword(pw) {
  const salt = randomBytes(16);
  const key = await scryptAsync(pw, salt, 64);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}
async function checkPassword(pw, stored) {
  const [, salt, hex] = String(stored).split('$');
  if (!salt || !hex) return false;
  const key = await scryptAsync(pw, Buffer.from(salt, 'hex'), 64);
  const want = Buffer.from(hex, 'hex');
  return want.length === key.length && timingSafeEqual(want, key);
}

// ---------------------------------------------------------------- login attempts (per address)
// At most 10 failed logins or sign ups per address in 15 minutes.
const tries = new Map();
function limited(ip) {
  const t = tries.get(ip);
  return t && t.n >= 10 && Date.now() - t.first < 15 * 60e3;
}
function failed(ip) {
  const t = tries.get(ip);
  if (!t || Date.now() - t.first > 15 * 60e3) tries.set(ip, { n: 1, first: Date.now() });
  else t.n++;
}

// ---------------------------------------------------------------- cookies
function readCookie(req) {
  const m = String(req.headers.cookie || '').match(/(?:^|;\s*)tcg_sid=([A-Za-z0-9_-]{20,})/);
  return m ? m[1] : null;
}
// Secure when the visitor came over https (Cloudflare); plain http on localhost still works.
function cookie(req, token, maxAge) {
  const https = req.headers['x-forwarded-proto'] === 'https' || Boolean(req.headers['cf-connecting-ip']);
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${https ? '; Secure' : ''}`;
}

function startSession(req, userId) {
  const token = randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + DAYS * 86400e3).toISOString();
  db.prepare('INSERT INTO sessions (token_hash, user_id, created, expires) VALUES (?, ?, ?, ?)').run(sha(token), userId, now(), expires);
  return cookie(req, token, DAYS * 86400);
}

const publicUser = (u) => (u ? { id: u.id, email: u.email, name: u.name, role: u.role } : null);

// The logged-in user for this request, or null.
export function currentUser(req) {
  const token = readCookie(req);
  if (!token) return null;
  const row = db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires > ?`).get(sha(token), now());
  return row || null;
}

// ---------------------------------------------------------------- the API
const EMAIL = /^[^\s@<>]{1,64}@[^\s@<>]{1,190}\.[^\s@<>]{2,}$/;
const cleanName = (s) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 20);

// local: the request came from this computer (no Cloudflare header).
export async function register(req, { email, password, name, invite }, { ip, local }) {
  if (limited(ip)) return { status: 429, body: { error: 'Too many tries. Wait 15 minutes.' } };
  email = String(email ?? '').trim().toLowerCase();
  name = cleanName(name);
  password = String(password ?? '');
  if (!EMAIL.test(email)) return { status: 400, body: { error: 'Type a real email address.' } };
  if (!name) return { status: 400, body: { error: 'Type a player name.' } };
  if (password.length < 8 || password.length > 200) return { status: 400, body: { error: 'The password needs at least 8 characters.' } };
  const first = db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 0;
  let code = null;
  if (!(first && local)) {
    code = String(invite ?? '').trim().toUpperCase();
    const inv = code && db.prepare('SELECT * FROM invites WHERE code = ?').get(code);
    if (!inv || inv.used_by) { failed(ip); return { status: 400, body: { error: 'That invite code does not work.' } }; }
  }
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) { failed(ip); return { status: 400, body: { error: 'That email already has an account. Log in instead.' } }; }
  const pw = await hashPassword(password);
  const { lastInsertRowid: id } = db.prepare('INSERT INTO users (email, name, pw_hash, role, created) VALUES (?, ?, ?, ?, ?)')
    .run(email, name, pw, first && local ? 'admin' : 'user', now());
  if (code) db.prepare('UPDATE invites SET used_by = ?, used = ? WHERE code = ?').run(id, now(), code);
  const set = startSession(req, Number(id));
  return { status: 200, body: { user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id)) }, cookie: set };
}

export async function login(req, { email, password }, { ip }) {
  if (limited(ip)) return { status: 429, body: { error: 'Too many tries. Wait 15 minutes.' } };
  const u = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email ?? '').trim().toLowerCase());
  if (!u || !(await checkPassword(String(password ?? ''), u.pw_hash))) { failed(ip); return { status: 400, body: { error: 'Wrong email or password.' } }; }
  return { status: 200, body: { user: publicUser(u) }, cookie: startSession(req, u.id) };
}

export function logout(req) {
  const token = readCookie(req);
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(token));
  return { status: 200, body: {}, cookie: cookie(req, '', 0) };
}

export function me(req, { local }) {
  const first = db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 0;
  return { status: 200, body: { user: publicUser(currentUser(req)), firstAdmin: first && local } };
}

// ---------------------------------------------------------------- invites (admin)
export function createInvite(user, note) {
  const code = randomBytes(5).toString('hex').toUpperCase().slice(0, 8);
  db.prepare('INSERT INTO invites (code, created_by, created, note) VALUES (?, ?, ?, ?)').run(code, user.id, now(), cleanName(note));
  return { status: 200, body: { code } };
}
export function listInvites() {
  const rows = db.prepare(`SELECT i.code, i.created, i.used, i.note, u.name AS used_by FROM invites i LEFT JOIN users u ON u.id = i.used_by ORDER BY i.created DESC LIMIT 100`).all();
  return { status: 200, body: rows };
}
export function listUsers() {
  return { status: 200, body: db.prepare('SELECT id, email, name, role, created FROM users ORDER BY id').all() };
}

// Old logins are removed once a day.
setInterval(() => db.prepare('DELETE FROM sessions WHERE expires < ?').run(now()), 86400e3).unref();
