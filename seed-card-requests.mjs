// Adds a card request for every Standard-legal card name the game cannot play yet (no built-in or approved card
// with that name). Safe to run again: names already requested are skipped. Usage: node seed-card-requests.mjs
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { db } from './db.js';

const marks = JSON.parse(readFileSync('standard-sets.json', 'utf8')).marks;
const norm = (s) => String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[`']/g, "'").toLowerCase().replace(/\s+/g, ' ').trim();
const have = new Set();
for (const k of readdirSync('public/data/decks')) {
  const f = `public/data/decks/${k}/cards.json`;
  if (!existsSync(f)) continue;
  for (const c of JSON.parse(readFileSync(f, 'utf8')).cards) have.add(norm(c.name));
}
if (existsSync('user-cards.json')) for (const c of JSON.parse(readFileSync('user-cards.json', 'utf8').replace(/^\uFEFF/, '')).cards || []) have.add(norm(c.name));
const store = existsSync('card-requests.json') ? JSON.parse(readFileSync('card-requests.json', 'utf8').replace(/^\uFEFF/, '')) : { requests: [] };
const asked = new Set(store.requests.filter((r) => r.status !== 'rejected').map((r) => norm(r.name)));
const rows = db.prepare(`SELECT name, set_code, number, id FROM cards WHERE lang = 'EN' AND reg_mark IN (${marks.map(() => '?').join(',')}) ORDER BY id`).all(...marks);
const pick = new Map();
for (const r of rows) { const k = norm(r.name); if (!pick.has(k)) pick.set(k, r); }
let added = 0;
for (const [k, r] of pick) {
  if (have.has(k) || asked.has(k)) continue;
  store.requests.push({ id: randomBytes(4).toString('hex'), name: r.name, set: r.set_code, number: String(r.number), status: 'queued', created: new Date().toISOString(), auto: true });
  added++;
}
writeFileSync('card-requests.json', JSON.stringify(store, null, 1));
console.log('added', added, 'queued total', store.requests.filter((r) => r.status === 'queued').length);
