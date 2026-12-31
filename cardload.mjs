// Card loader: reads one Limitless card page at a time into the cards table (tcg.db).
// Usage: node cardload.mjs <SET> <FIRST> <LAST> [delayMs]    e.g. node cardload.mjs DLR 1 10 4000
// Slow on purpose: one page, then a pause. Pictures are linked from Limitless, never saved here.
// Reprints: a card with the same name and the same rules text as an earlier print
// gets rules_id pointing at that print. Its rules are not stored or reviewed again.
import { pathToFileURL } from 'node:url';
import { db, now } from './db.js';
import { CODED, ABILITY_CODED } from './effect-codes.mjs';

// Re-reads the Ability flag of cards marked with one, so an effect text that says "Ability" is not counted.
export async function recheckAbility(delayMs = 4000) {
  const rows = db.prepare(`SELECT id, set_code, number, status FROM cards WHERE lang = 'EN' AND rules_id IS NULL AND code LIKE '%"ability":true%'`).all();
  for (const r of rows) {
    try {
      const card = parseCard(await fetchPage(`/cards/${r.set_code}/${r.number}`));
      if (card) {
        const code = fillFromSaved(card.code);
        db.prepare('UPDATE cards SET code = ? WHERE id = ?').run(JSON.stringify(code), r.id);
        if (r.status === 'review' && codeSimple(code)) db.prepare("UPDATE cards SET status = 'approved' WHERE id = ?").run(r.id);
        console.log(r.set_code, r.number, 'ability', code.ability);
      }
    } catch (err) {
      console.log(r.set_code, r.number, 'error', err.message);
    }
    await sleep(delayMs);
  }
}

// Codes the unknown effects already stored, using the effect-codes list. Approves cards that become simple.
export function remapUnknown() {
  let coded = 0, approved = 0;
  const rows = db.prepare(`SELECT id, status, code FROM cards WHERE code LIKE '%"op":"unknown"%'`).all();
  for (const r of rows) {
    const code = JSON.parse(r.code);
    for (const a of code.attacks || []) {
      a.effects = a.effects.map((e) => {
        if (e.op === 'unknown' && CODED[e.text]) { coded++; return { ...CODED[e.text] }; }
        return e;
      });
    }
    db.prepare('UPDATE cards SET code = ? WHERE id = ?').run(JSON.stringify(code), r.id);
    if (r.status === 'review' && codeSimple(code)) {
      db.prepare("UPDATE cards SET status = 'approved' WHERE id = ?").run(r.id);
      approved++;
    }
  }
  console.log('effects coded', coded, '| cards approved', approved, '| cards checked', rows.length);
}

const BASE = 'https://limitlesstcg.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const strip = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

export async function fetchPage(path) {
  const r = await fetch(BASE + path, { headers: { 'user-agent': 'pokemon-tcg-cardload/1.0 (private study site)' } });
  if (!r.ok) throw new Error(`${r.status} ${path}`);
  return r.text();
}

// Reads the name, picture, rules text, regulation mark and the JP print link from one card page.
export function parseCard(html) {
  const name = /card-text-name"><a[^>]*>([^<]+)<\/a>/.exec(html)?.[1]?.trim();
  if (!name) return null;
  const img = /class="card shadow resp-w" src="([^"]+)"/.exec(html)?.[1] ?? null;
  const block = /<div class="card-text">([\s\S]*?)<div class="card-legality">/.exec(html)?.[1] ?? '';
  const jp = /<a\s+href="\/cards\/jp\/([^"]+)"/.exec(html)?.[1] ?? null;
  // The set's full name, e.g. "Delta Reign" from "Delta Reign (DLR)".
  const setName = /card-prints-current[\s\S]*?<span class="text-lg">\s*([^<]+?)\s*<\/span>/.exec(html)?.[1]
    ?.replace(/\s*\([^)]*\)\s*$/, '').replace(/&amp;/g, '&').trim() ?? null;
  const code = buildCode(block);
  if (code.abilityInfo) code.abilityCode = ABILITY_CODED[code.abilityInfo.text] ?? null;
  const regMark = /class="regulation-mark">\s*([A-Z])\s+Regulation Mark/.exec(html)?.[1] ?? null;
  // A Japanese page: the international print of the same card, when there is one ("DLR/12").
  const versions = /<table class="card-prints-versions">([\s\S]*?)<\/table>/.exec(html)?.[1] ?? '';
  const intl = /href="\/cards\/(?!jp\/)([A-Za-z0-9-]+)\/(\d+[a-z]?)"/.exec(versions);
  return { name, img, rules: strip(block), jp, setName, code, simple: codeSimple(code), regMark, intl: intl ? { set: intl[1], number: intl[2] } : null };
}

// The card's code: its Ability flag and each attack's damage and effects, one step per known effect.
// An effect the parser does not know is op 'unknown' and keeps the card in review.
const EFFECTS = [
  [/^Draw (\d+) cards?\.?$/i, (m) => ({ op: 'draw', n: +m[1] })],
  [/^This Pok.mon also does (\d+) damage to itself\.?$/i, (m) => ({ op: 'self_damage', n: +m[1] })],
  [/^Heal (\d+) damage from this Pok.mon\.?$/i, (m) => ({ op: 'heal_self', n: +m[1] })],
];
export function parseEffects(text) {
  return text.split(/(?<=\.)\s+/).map((s) => s.trim()).filter(Boolean).map((s) => {
    if (CODED[s]) return { ...CODED[s] };
    for (const [re, make] of EFFECTS) { const m = re.exec(s); if (m) return make(m); }
    return { op: 'unknown', text: s };
  });
}
export function buildCode(block) {
  const attacks = [...block.matchAll(/<p class="card-text-attack-info">([\s\S]*?)<\/p>\s*<p class="card-text-attack-effect">([\s\S]*?)<\/p>/g)].map((m) => {
    const cost = strip(/<span class="ptcg-symbol">([^<]*)<\/span>/.exec(m[1])?.[1] ?? '');
    const text = strip(m[1].replace(/<span class="ptcg-symbol">[^<]*<\/span>/, ''));
    const damage = Number(/(\d+)$/.exec(text)?.[1] ?? 0);
    const effectText = strip(m[2]);
    return { name: text.replace(/\s*\d+$/, '').trim(), cost, damage, effectText, effects: parseEffects(effectText) };
  });
  // An Ability is the card-text-ability block on the card page (red Ability label).
  const abilityBlock = /<div class="card-text-ability">([\s\S]*?)<\/div>/.exec(block)?.[1];
  const ability = abilityBlock ? {
    name: strip(/card-text-ability-info">([\s\S]*?)<\/p>/.exec(abilityBlock)?.[1] ?? '').replace(/^Ability:\s*/, ''),
    text: strip(/card-text-ability-effect">([\s\S]*?)<\/p>/.exec(abilityBlock)?.[1] ?? ''),
  } : null;
  return { pokemon: /card-text-type">\s*Pok.mon/.test(block), ability: !!ability, abilityInfo: ability, attacks };
}
// Same attack name and same effect text as a card already coded: the same effects (Pokémon TCG reuses attacks).
export function fillFromSaved(code) {
  const saved = [];
  for (const r of db.prepare('SELECT code FROM cards WHERE code IS NOT NULL').all()) {
    for (const a of JSON.parse(r.code).attacks || []) if (a.effectText) saved.push(a);
  }
  for (const a of code.attacks) {
    if (!a.effects.some((e) => e.op === 'unknown')) continue;
    const hit = saved.find((s) => s.name === a.name && s.effectText === a.effectText && s.effects.every((e) => e.op !== 'unknown'));
    if (hit) a.effects = hit.effects.map((e) => ({ ...e }));
  }
  return code;
}
// Simple: a Pokémon with no Ability and only attacks whose effects are all known. Simple cards are approved.
export function codeSimple(code) {
  return code.pokemon && !code.ability && code.attacks.every((a) => a.effects.every((e) => e.op !== 'unknown'));
}

function insertPrint({ set, number, lang, name, img, rules, rulesId, setName = null, simple = false, code = null, regMark = null }) {
  // No review: every card is approved when it loads. Codes are checked in play later.
  const status = 'approved';
  db.prepare(`INSERT OR IGNORE INTO cards (set_code, number, lang, name, img, rules_id, status, rules, created, set_name, code, reg_mark)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(set, number, lang, name, img, rulesId, status, rules, now(), setName, code ? JSON.stringify(code) : null, regMark);
  return db.prepare('SELECT id FROM cards WHERE set_code = ? AND number = ? AND lang = ?').get(set, number, lang)?.id;
}

// The first print with the same name and rules text owns the rules.
function rulesOwner(name, rules) {
  return db.prepare('SELECT id FROM cards WHERE rules_id IS NULL AND name = ? AND rules = ? ORDER BY id LIMIT 1').get(name, rules)?.id ?? null;
}

export async function loadPrint(set, number, delayMs = 4000) {
  if (db.prepare('SELECT 1 FROM cards WHERE set_code = ? AND number = ? AND lang = ?').get(set, number, 'EN')) {
    return 'skip (exists)';
  }
  const card = parseCard(await fetchPage(`/cards/${set}/${number}`));
  if (!card) return 'no card';
  const owner = rulesOwner(card.name, card.rules);
  const enId = insertPrint({ set, number, lang: 'EN', name: card.name, img: card.img,
    rules: owner ? null : card.rules, rulesId: owner, setName: card.setName,
    simple: codeSimple(fillFromSaved(card.code)), code: owner ? null : fillFromSaved(card.code), regMark: card.regMark });
  if (card.jp) {
    await sleep(delayMs);
    const [jpSet, jpNum] = card.jp.split('/');
    const jp = parseCard(await fetchPage(`/cards/jp/${card.jp}`));
    insertPrint({ set: jpSet, number: jpNum, lang: 'JP', name: jp?.name ?? card.name, img: jp?.img ?? null,
      rules: null, rulesId: owner ?? enId, setName: jp?.setName ?? null });
  }
  return owner ? `reprint of print ${owner}` : 'new rules, status review';
}

// A Japanese print, read from its fan-translated page. When the same card is already stored in English
// (its international print), the Japanese row points at it; otherwise it keeps its own rules and code.
export async function loadPrintJP(set, number) {
  if (db.prepare('SELECT 1 FROM cards WHERE set_code = ? AND number = ? AND lang = ?').get(set, number, 'JP')) return 'skip (exists)';
  const card = parseCard(await fetchPage(`/cards/jp/${set}/${number}?translate=en`));
  if (!card) return 'no card';
  const en = card.intl && db.prepare("SELECT id, rules_id FROM cards WHERE set_code = ? AND number = ? AND lang = 'EN'").get(card.intl.set, card.intl.number);
  const owner = en ? (en.rules_id ?? en.id) : null;
  insertPrint({ set, number, lang: 'JP', name: card.name, img: card.img, rules: owner ? null : card.rules, rulesId: owner,
    setName: card.setName, code: owner ? null : fillFromSaved(card.code), regMark: card.regMark });
  return owner ? `same card as EN ${card.intl.set} ${card.intl.number}` : 'new rules (fan translation)';
}

// Stores the code of every English card that has none, and approves the simple ones still in review. One page at a time.
export async function approveSimple(delayMs = 4000) {
  const rows = db.prepare("SELECT id, set_code, number FROM cards WHERE lang = 'EN' AND rules_id IS NULL").all();
  let approved = 0;
  for (const r of rows) {
    try {
      const card = parseCard(await fetchPage(`/cards/${r.set_code}/${r.number}`));
      if (card) {
        const code = fillFromSaved(card.code);
        db.prepare('UPDATE cards SET code = ? WHERE id = ?').run(JSON.stringify(code), r.id);
        if (codeSimple(code)) { db.prepare("UPDATE cards SET status = 'approved' WHERE id = ? AND status = 'review'").run(r.id); approved++; }
      }
    } catch (err) {
      console.log(r.set_code, r.number, 'error', err.message);
    }
    await sleep(delayMs);
  }
  console.log('approved', approved, 'of', rows.length);
}

// Fills set_name for the sets already loaded: one set page per set, slowly.
export async function backfillSetNames(delayMs = 4000) {
  const sets = db.prepare('SELECT set_code, lang, MIN(id) AS id FROM cards WHERE set_name IS NULL GROUP BY set_code, lang').all();
  for (const s of sets) {
    const path = s.lang === 'JP' ? `/cards/jp/${s.set_code}/1` : `/cards/${s.set_code}/1`;
    try {
      const card = parseCard(await fetchPage(path));
      if (card?.setName) db.prepare('UPDATE cards SET set_name = ? WHERE set_code = ? AND lang = ?').run(card.setName, s.set_code, s.lang);
      console.log(s.set_code, s.lang, card?.setName ?? 'no name');
    } catch (err) {
      console.log(s.set_code, s.lang, 'error', err.message);
    }
    await sleep(delayMs);
  }
}

// Fills set_date (release date) from the public Pokemon TCG API, matched on the set code (ptcgoCode).
export async function backfillSetDates() {
  const res = await fetch('https://api.pokemontcg.io/v2/sets?pageSize=250');
  if (!res.ok) throw new Error('set list ' + res.status);
  const { data } = await res.json();
  let n = 0;
  for (const s of data) {
    if (!s.ptcgoCode || !s.releaseDate) continue;
    n += db.prepare('UPDATE cards SET set_date = ? WHERE set_code = ? AND lang = ?').run(s.releaseDate, s.ptcgoCode, 'EN').changes ? 1 : 0;
  }
  console.log('release dates filled for', n, 'sets');
}
// Fills reg_mark (Regulation Mark) for each English set from the public Pokemon TCG API, matched on set code and card number.
export async function backfillRegMarks() {
  const sets = db.prepare("SELECT DISTINCT set_code FROM cards WHERE lang = 'EN'").all().map((r) => r.set_code);
  for (const code of sets) {
    const res = await fetch('https://api.pokemontcg.io/v2/cards?q=set.ptcgoCode:' + encodeURIComponent(code) + '&select=number,regulationMark&pageSize=250');
    if (!res.ok) { console.log(code, 'error', res.status); await sleep(2000); continue; }
    const { data } = await res.json();
    let n = 0;
    for (const x of data) {
      if (!x.regulationMark) continue;
      n += db.prepare('UPDATE cards SET reg_mark = ? WHERE set_code = ? AND number = ? AND lang = ?').run(x.regulationMark, code, String(x.number), 'EN').changes;
    }
    console.log(code, n, 'cards');
    await sleep(1000);
  }
}

// Lists every effect sentence the code does not know yet (op "unknown") into effect-queue.json.
// The AI job reads that file (see EFFECT-MAKER.md). Runs after every card load.
export async function queueUnknown() {
  const { writeFileSync, existsSync, readFileSync } = await import('node:fs');
  const rows = db.prepare(`SELECT set_code, number, name, code FROM cards WHERE lang = 'EN' AND rules_id IS NULL AND code LIKE '%"op":"unknown"%'`).all();
  const by = new Map();
  const walk = (o, card) => {
    if (Array.isArray(o)) return o.forEach((x) => walk(x, card));
    if (!o || typeof o !== 'object') return;
    if (o.op === 'unknown' && o.text) {
      const e = by.get(o.text) || { text: o.text, count: 0, cards: [] };
      e.count++; if (e.cards.length < 5) e.cards.push(`${card.set_code}-${card.number} ${card.name}`);
      by.set(o.text, e);
    }
    Object.values(o).forEach((x) => walk(x, card));
  };
  for (const r of rows) { try { walk(JSON.parse(r.code), r); } catch { /* skip bad code */ } }
  const file = new URL('./effect-queue.json', import.meta.url);
  const old = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) : {};
  const effects = [...by.values()].sort((a, b) => b.count - a.count);
  const status = !effects.length ? 'idle' : old.status === 'working' ? 'working' : 'queued';
  writeFileSync(file, JSON.stringify({ status, updated: now(), effects }, null, 1));
  console.log('effect queue:', effects.length, 'unknown effects, status', status);
}if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] === '--queue') { await queueUnknown(); process.exit(0); }
  if (process.argv[2] === '--marks') { await backfillRegMarks(); process.exit(0); }
  if (process.argv[2] === '--dates') { await backfillSetDates(); process.exit(0); }
  if (process.argv[2] === '--names') { await backfillSetNames(); process.exit(0); }
  if (process.argv[2] === '--simple') { await approveSimple(); process.exit(0); }
  if (process.argv[2] === '--remap') { remapUnknown(); process.exit(0); }
  if (process.argv[2] === '--ability') { await recheckAbility(); process.exit(0); }
  const [set, first, last, delay = '4000'] = process.argv.slice(2);
  for (let n = Number(first); n <= Number(last); n++) {
    try {
      console.log(set, n, await loadPrint(set, String(n), Number(delay)));
    } catch (err) {
      console.log(set, n, 'error', err.message);
    }
    await sleep(Number(delay));
  }
  await queueUnknown();
}
