// One command from a Limitless set to cards you can play. Usage:
//   node addset.mjs https://limitlesstcg.com/cards/PFL          (an English set)
//   node addset.mjs https://limitlesstcg.com/cards/jp/M7        (a Japanese set, fan translation)
//   node addset.mjs --seed-all                                  (queue every stored card the game cannot play yet)
//   node addset.mjs --seed-all --dry                            (only count them)
// Steps, all automatic:
//   1. Read the set page: its name, release date and card numbers.
//   2. Load each card page into tcg.db (cardload.mjs), slowly. Cards already stored are skipped.
//   3. Fill the set's name and release date on its rows.
//   4. List unknown effect sentences (effect-queue.json).
//   5. Queue a card request for every print the game cannot play yet (card-requests.json). The card batch job
//      (CARDS-BATCH.md, woken by the tcg-cards-gate cron) makes, tests and approves them. No owner step.
// A print is matched by its exact set and number, never by its name: only a reprint (same rules, rules_id)
// shares a card.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { db, now } from './db.js';
import { fetchPage, loadPrint, loadPrintJP, queueUnknown } from './cardload.mjs';
import { parseList } from './userdecks.js';

const ROOT = import.meta.dirname;
const REQUESTS = join(ROOT, 'card-requests.json');
const DELAY = 3000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

// "https://limitlesstcg.com/cards/jp/M7?translate=en" -> { lang: 'JP', set: 'M7' }. A card link names its set too.
export function parseSetUrl(s) {
  const u = new URL(String(s).trim());
  if (!/(^|\.)limitlesstcg\.com$/.test(u.hostname)) throw new Error('Give a limitlesstcg.com link.');
  const parts = u.pathname.split('/').filter(Boolean);
  if (parts[0] !== 'cards') throw new Error('Give a Limitless card or set link, like https://limitlesstcg.com/cards/PFL');
  const jp = parts[1] === 'jp';
  const set = parts[jp ? 2 : parts[1] === 'en' ? 2 : 1];
  if (!set || !/^[A-Za-z0-9-]{1,10}$/.test(set)) throw new Error('No set code in that link.');
  return { lang: jp ? 'JP' : 'EN', set: jp ? set : set.toUpperCase() };
}

// The set page: name, release date (YYYY/MM/DD) and every card number on it.
export async function readSetPage({ lang, set }) {
  const path = lang === 'JP' ? `/cards/jp/${set}?translate=en&show=all` : `/cards/${set}?show=all`;
  const html = await fetchPage(path);
  const name = /class="infobox-heading[^"]*">[\s\S]*?<\/?img[^>]*>\s*([^<]+?)\s*\([^)]*\)\s*<\/div>/.exec(html)?.[1]?.trim() ?? null;
  const line = /class="infobox-line">([\s\S]*?)<\/div>/.exec(html)?.[1] ?? '';
  const d = /(\d{1,2})(?:st|nd|rd|th)\s+([A-Za-z]+)\s+(\d{4})/.exec(line);
  const mi = d ? MONTHS.indexOf(d[2].toLowerCase()) : -1;
  const date = mi >= 0 ? `${d[3]}/${String(mi + 1).padStart(2, '0')}/${d[1].padStart(2, '0')}` : null;
  const esc = set.replace(/[-]/g, '\\-');
  const re = new RegExp(`href="/cards/${lang === 'JP' ? 'jp/' : ''}${esc}/(\\d+[a-z]?)[?"]`, 'g');
  const numbers = [...new Set([...html.matchAll(re)].map((m) => m[1]))];
  return { name, date, numbers };
}

// The card group a print belongs to: the print that owns its rules (a reprint points at it).
const groupOf = (r) => r.rules_id ?? r.id;

// Queue a request for every stored print the game cannot play yet. One request per card (group), never per name.
export async function seedRequests(filter = {}) {
  const where = ["c.rules IS NOT NULL OR c.rules_id IS NOT NULL"];
  const args = [];
  if (filter.set) { where.push('c.set_code = ?'); args.push(filter.set); }
  if (filter.lang) { where.push('c.lang = ?'); args.push(filter.lang); }
  // English prints, and Japanese prints with no English version.
  const rows = db.prepare(`SELECT c.id, c.rules_id, c.set_code, c.number, c.lang, c.name FROM cards c
    WHERE (${where.join(') AND (')}) AND (c.lang = 'EN' OR c.rules_id IS NULL) ORDER BY c.id`).all(...args);
  // Which prints the game can play: the deck import's own check (exact set and number).
  const { missing } = await parseList(rows.map((r) => `1 ${r.name} ${r.set_code} ${r.number}`).join('\n'));
  const notPlayable = new Set(missing.map((m) => `${String(m.set).toUpperCase()}-${m.number}`));
  const playableGroups = new Set(rows.filter((r) => !notPlayable.has(`${String(r.set_code).toUpperCase()}-${r.number}`)).map(groupOf));
  const store = existsSync(REQUESTS) ? JSON.parse(readFileSync(REQUESTS, 'utf8').replace(/^\uFEFF/, '')) : { requests: [] };
  const rowOf = db.prepare('SELECT id, rules_id FROM cards WHERE set_code = ? AND number = ? AND lang = ?');
  const asked = new Set();
  for (const q of store.requests) {
    if (q.status === 'rejected') continue;
    const r = rowOf.get(q.set, String(q.number), q.lang || 'EN') || rowOf.get(q.set, String(q.number), 'JP');
    asked.add(r ? groupOf(r) : `${q.set}-${q.number}`);
  }
  let added = 0, playable = 0, already = 0;
  const seen = new Set();
  for (const r of rows) {
    const g = groupOf(r);
    if (seen.has(g)) continue;
    seen.add(g);
    if (playableGroups.has(g)) { playable++; continue; }
    if (asked.has(g)) { already++; continue; }
    store.requests.push({ id: randomBytes(4).toString('hex'), name: r.name, set: r.set_code, number: String(r.number), lang: r.lang,
      status: 'queued', created: now(), auto: true });
    asked.add(g);
    added++;
  }
  if (!filter.dryRun) writeFileSync(REQUESTS, JSON.stringify(store, null, 1));
  return { cards: seen.size, playable, already, added, queued: store.requests.filter((q) => q.status === 'queued').length };
}

export async function addSet(link) {
  const s = parseSetUrl(link);
  const page = await readSetPage(s);
  if (!page.numbers.length) throw new Error(`No cards found on the ${s.set} set page.`);
  console.log(`${s.set} (${s.lang}) ${page.name ?? ''} ${page.date ?? 'no date'}: ${page.numbers.length} cards`);
  let loaded = 0, failed = 0;
  for (const n of page.numbers) {
    await sleep(DELAY);
    try {
      const r = s.lang === 'JP' ? await loadPrintJP(s.set, n) : await loadPrint(s.set, n, DELAY);
      if (!/^skip/.test(r)) loaded++;
      console.log(s.set, n, r);
    } catch (err) {
      failed++;
      console.log(s.set, n, 'error', err.message);
    }
  }
  if (page.name) db.prepare('UPDATE cards SET set_name = ? WHERE set_code = ? AND lang = ? AND set_name IS NULL').run(page.name, s.set, s.lang);
  if (page.date) db.prepare('UPDATE cards SET set_date = ? WHERE set_code = ? AND lang = ?').run(page.date, s.set, s.lang);
  await queueUnknown();
  const seed = await seedRequests({ set: s.set, lang: s.lang });
  const report = { set: s.set, lang: s.lang, name: page.name, date: page.date, onPage: page.numbers.length, loaded, failed, ...seed };
  console.log('report', JSON.stringify(report));
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = process.argv[2];
  if (!arg) { console.log('Usage: node addset.mjs <limitlesstcg.com set link> | --seed-all'); process.exit(1); }
  try {
    if (arg === '--seed-all') console.log('report', JSON.stringify(await seedRequests({ dryRun: process.argv[3] === '--dry' })));
    else await addSet(arg);
  } catch (err) {
    console.error('error:', err.message);
    process.exit(1);
  }
}
