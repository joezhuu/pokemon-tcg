// New cards made by AI, checked by the owner before anyone can use them.
// card-requests.json holds every card someone asked for: queued -> working (the AI is on it) -> review
// (the AI wrote it; the owner looks) -> approved or rejected. An approved card goes into user-cards.json,
// and from then on the deck import knows it like a built-in card.
// The AI is a Kiro Crew session that a cron job wakes when the queue has work (see CARD-MAKER.md).
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

const ROOT = import.meta.dirname;
export const REQUESTS = join(ROOT, 'card-requests.json');
export const APPROVED = join(ROOT, 'user-cards.json');
const MAX_OPEN = 60; // queued + working + review, so a visitor cannot flood the queue

const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max);
const keyOf = (r) => `${r.name.toLowerCase()}|${r.set.toUpperCase()}|${r.number}`;

async function read(file, empty) { try { return JSON.parse(await readFile(file, 'utf8')); } catch { return empty; } }
const readReqs = () => read(REQUESTS, { requests: [] });
const writeReqs = (s) => writeFile(REQUESTS, JSON.stringify(s, null, 1));
export const approvedCards = async () => (await read(APPROVED, { cards: [] })).cards;

// What a visitor sees: no internal fields beyond the card and the AI's notes.
const view = (r) => ({ id: r.id, name: r.name, set: r.set, number: r.number, status: r.status, created: r.created,
  updated: r.updated, card: r.card || null, notes: r.notes || [], problem: r.problem || '' });

export async function list() {
  const s = await readReqs();
  return s.requests.map(view).reverse();
}

// cards: [{ name, set, number }] from the import check's "not supported yet" list.
export async function request(cards) {
  if (!Array.isArray(cards) || !cards.length) return { status: 400, body: { error: 'No cards to add.' } };
  const s = await readReqs();
  let open = s.requests.filter((r) => ['queued', 'working', 'review'].includes(r.status)).length;
  const added = [], already = [];
  for (const c of cards.slice(0, 30)) {
    const r = { name: clean(c.name, 60), set: clean(c.set, 8), number: clean(c.number, 8) };
    if (!r.name) continue;
    const have = s.requests.find((x) => keyOf(x) === keyOf(r) && x.status !== 'rejected');
    if (have) { already.push(have.name); continue; }
    if (open >= MAX_OPEN) return { status: 429, body: { error: 'The review list is full. Try again later.' } };
    s.requests.push({ id: randomBytes(4).toString('hex'), ...r, status: 'queued', created: new Date().toISOString() });
    added.push(r.name);
    open++;
  }
  await writeReqs(s);
  return { status: 200, body: { added, already } };
}

// The owner's yes or no (only from this computer; server.js checks that).
export async function decide(id, yes) {
  const s = await readReqs();
  const r = s.requests.find((x) => x.id === id);
  if (!r) return { status: 404, body: { error: 'No such card.' } };
  if (r.status !== 'review') return { status: 409, body: { error: 'This card is not waiting for review.' } };
  if (yes) {
    if (!r.card?.id || !r.card.name || !r.card.kind) return { status: 400, body: { error: 'The AI did not finish this card.' } };
    const a = await read(APPROVED, { cards: [] });
    a.cards = a.cards.filter((c) => c.id !== r.card.id);
    a.cards.push(r.card);
    await writeFile(APPROVED, JSON.stringify(a, null, 1));
  }
  r.status = yes ? 'approved' : 'rejected';
  r.updated = new Date().toISOString();
  await writeReqs(s);
  return { status: 200, body: view(r), changed: yes };
}

// Ask the AI to try again (a rejected card, or one that failed).
export async function retry(id) {
  const s = await readReqs();
  const r = s.requests.find((x) => x.id === id);
  if (!r) return { status: 404, body: { error: 'No such card.' } };
  r.status = 'queued';
  r.updated = new Date().toISOString();
  delete r.problem;
  await writeReqs(s);
  return { status: 200, body: view(r) };
}
