// Imported decks, kept in tcg.db (db.js), each one bound to the user who saved it.
// A deck list is pasted in PTCG Live form ("4 Dragapult ex TWM 130"); each line is matched to a card the game
// already knows (a card in one of the built-in decks), because only those cards have their rules written.
import { readFile, readdir } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { approvedCards } from './cardreview.js';
import { db, now } from './db.js';

const ROOT = import.meta.dirname;
const DECK_DIR = join(ROOT, 'public', 'data', 'decks');
const MAX_DECKS = 500;

// Standard: the regulation marks in standard-sets.json. A card is Standard-legal when its mark is listed.
const STANDARD_MARKS = new Set(JSON.parse(readFileSync(join(ROOT, 'standard-sets.json'), 'utf8')).marks);
// SQL for "Standard-legal card" on tcg.db rows (alias c): a listed mark, or a Basic Energy name.
const BASIC_ENERGY_NAMES = ['Grass', 'Fire', 'Water', 'Lightning', 'Psychic', 'Fighting', 'Darkness', 'Metal', 'Fairy']
  .flatMap((t) => [`${t} Energy`, `Basic ${t} Energy`]);
export const STANDARD_SQL = `(c.reg_mark IN (${[...STANDARD_MARKS].map((m) => `'${m.replace(/'/g, '')}'`).join(',') || "''"})`
  + ` OR c.name IN (${BASIC_ENERGY_NAMES.map((n) => `'${n}'`).join(',')}))`;
// The built-in deck files use their own set codes (sv6 is tcg.db's TWM). Each built-in set is matched to the
// tcg.db set that shares the most card names and numbers with it.
let setMap = null;
async function builtinToDbSet() {
  if (setMap) return setMap;
  const p = await loadPool();
  const dbIdx = new Map(db.prepare("SELECT set_code, number, name FROM cards WHERE lang = 'EN'").all().map((r) => [`${r.name}|${r.number}`, r.set_code]));
  const votes = new Map();
  for (const list of p.values()) {
    for (const x of list) {
      const c = x.card;
      const i = String(c.id).lastIndexOf('-');
      const set = c.set || String(c.id).slice(0, i);
      const hit = dbIdx.get(`${c.name}|${String(c.id).slice(i + 1)}`);
      if (!hit) continue;
      const m = votes.get(set) || new Map();
      m.set(hit, (m.get(hit) || 0) + 1);
      votes.set(set, m);
    }
  }
  // Only a clear match counts: most cards of the built-in set must be in one tcg.db set. A set tcg.db does not
  // have gets no match, so a name and number that happen to exist in another set do not map to it.
  setMap = new Map();
  for (const [set, m] of votes) {
    const [dbSet, n] = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
    const total = [...p.values()].flat().filter((x) => (x.card.set || String(x.card.id).slice(0, String(x.card.id).lastIndexOf('-'))) === set).length;
    if (n >= 3 && n >= total / 2) setMap.set(set, dbSet);
  }
  return setMap;
}
const markCache = new Map();
async function regMark(card) {
  const i = String(card.id).lastIndexOf('-');
  const builtin = card.set || String(card.id).slice(0, i);
  const number = String(card.id).slice(i + 1);
  const key = `${builtin}-${number}`;
  if (!markCache.has(key)) {
    const dbSet = (await builtinToDbSet()).get(builtin) || builtin.toUpperCase();
    const row = db.prepare("SELECT reg_mark FROM cards WHERE lang = 'EN' AND set_code = ? AND number = ? AND reg_mark IS NOT NULL LIMIT 1").get(dbSet, number);
    markCache.set(key, row?.reg_mark || null);
  }
  return markCache.get(key);
}
// A card is Standard-legal when its regulation mark is listed in standard-sets.json. Basic Energy always is.
const BASIC_ENERGY = /^(Basic )?(Grass|Fire|Water|Lightning|Psychic|Fighting|Darkness|Metal|Fairy) Energy$/i;
export async function isStandardCard(card) {
  if (card.kind === 'energy' && BASIC_ENERGY.test(card.name)) return true;
  if (STANDARD_MARKS.has(await regMark(card))) return true;
  // Same name, other printing: a reprint in a Standard-legal set makes the card legal (also covers sets not yet marked).
  return nameLegal(card.name);
}
const nameCache = new Map();
function nameLegal(name) {
  const k = String(name).toLowerCase();
  if (!nameCache.has(k)) {
    const marks = [...STANDARD_MARKS];
    const row = db.prepare(`SELECT 1 FROM cards WHERE lang = 'EN' AND lower(name) = ? AND reg_mark IN (${marks.map(() => '?').join(',')}) LIMIT 1`).get(k, ...marks);
    nameCache.set(k, !!row);
  }
  return nameCache.get(k);
}
// True when every card in the list is Standard-legal.
export async function standardLegal(found) {
  for (const f of found) if (!(await isStandardCard(f.card))) return false;
  return true;
}

// ---------------------------------------------------------------- the card pool
// name key -> [{ card, standard, modern }], built once from every built-in deck file.
let pool = null;
const norm = (s) => String(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’`]/g, "'")
  .toLowerCase().replace(/\s+/g, ' ').trim();
const ENERGY_SYMBOL = { G: 'grass', R: 'fire', W: 'water', L: 'lightning', P: 'psychic', F: 'fighting', D: 'darkness', M: 'metal', C: 'colorless', Y: 'fairy' };
// "Basic {R} Energy", "Fire Energy", "Basic Fire Energy" all mean the same card.
function nameKey(name) {
  let n = norm(name).replace(/\{([a-z])\}/g, (_, s) => ENERGY_SYMBOL[s.toUpperCase()] || s);
  const m = n.match(/^(?:basic )?(grass|fire|water|lightning|psychic|fighting|darkness|metal|fairy) energy$/);
  if (m) n = `basic ${m[1]} energy`;
  return n;
}

async function loadPool() {
  if (pool) return pool;
  const index = JSON.parse(await readFile(join(DECK_DIR, 'index.json'), 'utf8'));
  const info = {};
  for (const k of index.decks || []) info[k] = { modern: false, standard: false };
  for (const s of index.modern || []) info[s.key] = { modern: true, standard: !!s.standard };
  const byName = new Map();
  for (const key of await readdir(DECK_DIR)) {
    const file = join(DECK_DIR, key, 'cards.json');
    if (!existsSync(file)) continue;
    const deck = JSON.parse(await readFile(file, 'utf8'));
    const { modern = deck.format === 'modern', standard = false } = info[key] || {};
    for (const c of deck.cards) {
      const k = nameKey(c.name);
      const list = byName.get(k) || [];
      const have = list.find((x) => x.card.id === c.id);
      if (have) { have.standard ||= standard; have.modern ||= modern; continue; }
      const { count, ...card } = c;
      list.push({ card, standard, modern });
      byName.set(k, list);
    }
  }
  // Cards the AI made and the owner approved (cardreview.js). A built-in printing wins over them.
  for (const card of await approvedCards()) {
    const k = nameKey(card.name);
    const list = byName.get(k) || [];
    if (!list.some((x) => x.card.id === card.id)) list.push({ card, standard: true, modern: true });
    byName.set(k, list);
  }
  pool = byName;
  // Other prints of a card the game can play, so a list can name the exact print. A print counts only when
  // tcg.db says it is the same card (a reprint: rules_id points at the same rules), never by its name alone:
  // two cards with one name (Base Set Bulbasaur, Mega Evolution Bulbasaur) are different cards.
  // Basic Energy is the one exception: every print of a Basic Energy is the same card.
  const sm = await builtinToDbSet();
  const rows = db.prepare("SELECT id, set_code, number, name, img, local_img, rules_id FROM cards WHERE lang = 'EN' ORDER BY id").all();
  const group = new Map(rows.map((r) => [`${String(r.set_code).toUpperCase()}-${r.number}`, r.rules_id ?? r.id]));
  const covered = new Map(); // SET-NUMBER -> pool entry
  for (const list of byName.values()) for (const x of list) {
    const c = x.card, i = String(c.id).lastIndexOf('-'), b = c.set || String(c.id).slice(0, i);
    covered.set(`${String(sm.get(b) || b).toUpperCase()}-${String(c.id).slice(i + 1)}`, x);
  }
  const byGroup = new Map();
  for (const [key, x] of covered) if (group.has(key) && !byGroup.has(group.get(key))) byGroup.set(group.get(key), x);
  for (const r of rows) {
    if (!r.img) continue;
    const list = byName.get(nameKey(r.name));
    if (!list?.length) continue;
    const key = `${String(r.set_code).toUpperCase()}-${r.number}`;
    if (covered.has(key)) continue;
    const base = byGroup.get(r.rules_id ?? r.id)
      || (BASIC_ENERGY.test(r.name) ? list.find((x) => x.card.kind === 'energy' && BASIC_ENERGY.test(x.card.name)) : null);
    if (!base) continue;
    const pic = r.local_img || r.img;
    const x = { card: { ...base.card, id: `${r.set_code}-${r.number}`, set: r.set_code, img: pic, imgLarge: pic }, standard: base.standard, modern: base.modern };
    covered.set(key, x);
    list.push(x);
  }
  return pool;
}
// A card was approved: build the pool again on the next import.
export function resetPool() { pool = null; }

// ---------------------------------------------------------------- parsing a pasted list
const SECTION = /^(pok[eé]mon|trainer|energy)s?\s*[:：]?\s*\d*\s*$/i;
// Set codes a list may use for the same set (Pokémon TCG Live writes PR-SV for tcg.db's SVP).
const SET_ALIAS = { 'PR-SV': 'SVP', 'PR-SW': 'SWSHP', 'PR-SM': 'SMP', 'PR-XY': 'XYP', 'PR-ME': 'MEP' };
const LINE = /^\s*(\d{1,2})\s*x?\s+(.+?)(?:\s+([A-Za-z0-9][A-Za-z0-9-]{1,7})\s+([A-Za-z]{0,4}\d{1,4}[a-z]?))?\s*$/;

export async function parseList(text) {
  const p = await loadPool();
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const found = [], missing = [], notes = [], problems = [];
  for (const line of lines) {
    if (SECTION.test(line) || /^total cards/i.test(line)) continue;
    const m = line.match(LINE);
    if (!m) { notes.push(`Skipped a line I could not read: "${line.slice(0, 80)}"`); continue; }
    const count = +m[1], name = m[2], number = m[4] ? String(m[4]).replace(/^[A-Za-z]+/, '') : '';
    // Every line names its exact print (set and number), and only that print is used: never another card
    // with the same name.
    if (!m[3] || !number) { problems.push(`"${line.slice(0, 80)}" has no set and number. Write it like "4 Dragapult ex TWM 130".`); continue; }
    const list = p.get(nameKey(name));
    const sm = await builtinToDbSet();
    const setOf = (c) => String(c.set || String(c.id).slice(0, String(c.id).lastIndexOf('-')));
    const sameSet = (c, want) => [setOf(c), sm.get(setOf(c)) || ''].some((s) => s && (SET_ALIAS[s.toUpperCase()] || s.toUpperCase()) === want);
    const wantSet = SET_ALIAS[m[3].toUpperCase()] || m[3].toUpperCase();
    const numOf = (c) => String(c.id).split('-').pop().replace(/^0+(?=\d)/, '');
    const wantNum = number.replace(/^0+(?=\d)/, '');
    const pick = list?.find((x) => sameSet(x.card, wantSet) && numOf(x.card) === wantNum);
    if (!pick) { missing.push({ count, name, set: m[3], number }); continue; }
    const prev = found.find((f) => f.card.id === pick.card.id);
    if (prev) prev.count += count; else found.push({ count, card: pick.card, standard: pick.standard, modern: pick.modern });
  }
  for (const f of found) f.standard = await isStandardCard(f.card);
  return { found, missing, notes, problems };
}

// The deck rules: 60 cards, at most 4 with the same name (Basic Energy excepted), at least one Basic Pokémon.
export function checkDeck(found) {
  const problems = [];
  const notStandard = [...new Set(found.filter((f) => f.standard === false).map((f) => f.card.name))];
  for (const n of notStandard) problems.push(`${n} is not Standard-legal.`);
  const total = found.reduce((a, f) => a + f.count, 0);
  if (total !== 60) problems.push(`The deck has ${total} cards; it needs exactly 60.`);
  const byName = {};
  for (const f of found) {
    if (f.card.kind === 'energy' && /^basic /i.test(nameKey(f.card.name))) continue;
    byName[f.card.name] = (byName[f.card.name] || 0) + f.count;
  }
  for (const [n, c] of Object.entries(byName)) if (c > 4) problems.push(`${n}: ${c} copies; at most 4 are allowed.`);
  if (!found.some((f) => f.card.kind === 'pokemon' && (f.card.stage === 0 || /basic/i.test(String(f.card.stage))))) problems.push('The deck needs at least one Basic Pokémon.');
  return problems;
}

// ---------------------------------------------------------------- the store (tcg.db, one row per deck)
// A deck belongs to the user who saved it. Anyone who knows its key can load it (a friend in a room plays
// against it), but only its owner sees it in the list or can delete it.
function summary(d) {
  const counts = { pokemon: 0, trainer: 0, energy: 0 };
  for (const c of d.cards) counts[c.kind] = (counts[c.kind] || 0) + c.count;
  const pokes = d.cards.filter((c) => c.kind === 'pokemon').sort((a, b) => b.count - a.count || (b.hp || 0) - (a.hp || 0));
  const types = [...new Set(pokes.map((c) => c.type).filter(Boolean))].slice(0, 3);
  const featured = pokes.slice(0, 3).map((c) => ({ id: c.id, img: c.img }));
  // The cover: three chosen cards (their pictures), or none, which shows three card backs.
  const coverIds = Array.isArray(d.cover) && d.cover.length === 3 ? d.cover : [];
  const cover = coverIds.map((id) => d.cards.find((c) => c.id === id)?.img || null);
  return { key: d.key, name: d.name, author: d.author, created: d.created, updated: d.updated || d.created, fav: !!d.fav, format: d.format, standard: d.standard, types, featured, counts, list: d.list, coverIds, cover: cover.every(Boolean) ? cover : [] };
}
const fromRow = (r) => r && ({ key: r.key, name: r.name, author: r.author, created: r.created, updated: r.updated, format: r.format, standard: !!r.standard, cards: JSON.parse(r.cards), list: r.list, user_id: r.user_id, fav: !!r.fav, cover: JSON.parse(r.cover || '[]') });
// A cover is exactly 3 different cards of the deck, or none.
function cleanCover(cover, cards) {
  if (!Array.isArray(cover) || cover.length === 0) return [];
  const ids = new Set(cards.map((c) => c.id));
  if (cover.length !== 3 || new Set(cover).size !== 3 || !cover.every((id) => ids.has(id))) return null;
  return cover;
}
const SELECT = 'SELECT d.*, u.name AS author FROM decks d JOIN users u ON u.id = d.user_id';

export async function listDecks(user) {
  if (!user) return [];
  // Favourites first, newest change first; then the rest in the order they were made.
  return db.prepare(`${SELECT} WHERE d.user_id = ? ORDER BY d.fav DESC, CASE WHEN d.fav THEN d.updated END DESC, d.created`).all(user.id).map((r) => summary(fromRow(r)));
}
// Star or unstar one of your decks. It does not count as a change to the deck (last modified stays).
export async function setFavourite(key, fav, user) {
  return db.prepare('UPDATE decks SET fav = ? WHERE key = ? AND user_id = ?').run(fav ? 1 : 0, key, user.id).changes > 0;
}

export async function getDeck(key) {
  const d = fromRow(db.prepare(`${SELECT} WHERE d.key = ?`).get(key));
  if (!d) return null;
  const sm = summary(d);
  return { name: d.name, group: 'mine', format: d.format, types: sm.types.length ? sm.types : ['Colorless'], featured: sm.featured.map((f) => f.id), cards: d.cards };
}
// The deck's summary (for a friend's screen in a room).
export async function deckInfo(key) {
  const d = fromRow(db.prepare(`${SELECT} WHERE d.key = ?`).get(key));
  return d ? summary(d) : null;
}

const clean = (s, max) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, max);

export async function saveDeck({ name, text, cover }, user) {
  name = clean(name, 40);
  if (!name) return { error: 'Give the deck a name.' };
  if (typeof text !== 'string' || text.length > 20000) return { error: 'Paste a deck list.' };
  const { found, missing, notes, problems: lineProblems } = await parseList(text);
  const problems = [...lineProblems, ...checkDeck(found)];
  if (missing.length || problems.length) return { error: 'The deck cannot be saved yet.', missing, problems, notes };
  const coverIds = cleanCover(cover, found.map((f) => f.card));
  if (coverIds === null) return { error: 'Pick exactly 3 cards for the cover.' };
  if (db.prepare('SELECT COUNT(*) AS n FROM decks WHERE user_id = ?').get(user.id).n >= MAX_DECKS) return { error: 'You have too many decks. Delete one first.' };
  const modern = found.some((f) => f.modern);
  const deck = {
    key: 'u-' + randomBytes(5).toString('hex'), name, author: user.name, created: now(),
    format: modern ? 'modern' : 'classic', standard: await standardLegal(found),
    cards: found.map((f) => ({ ...f.card, count: f.count })), list: text.trim(), cover: coverIds,
  };
  db.prepare('INSERT INTO decks (key, user_id, name, format, standard, cards, list, created, updated, cover) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(deck.key, user.id, deck.name, deck.format, deck.standard ? 1 : 0, JSON.stringify(deck.cards), deck.list, deck.created, deck.created, JSON.stringify(coverIds));
  return { deck: summary(deck), notes };
}

export async function deleteDeck(key, user) {
  return db.prepare('DELETE FROM decks WHERE key = ? AND user_id = ?').run(key, user.id).changes > 0;
}

// A deck as text for Limitless TCG and Pokémon TCG Live: "4 Dragapult ex TWM 130", in Pokémon / Trainer / Energy blocks.
// Built-in decks use their own set codes; each is turned into the real set code (builtinToDbSet).
export async function exportDeck(key) {
  if (!/^[a-z0-9-]+$/.test(key)) return null;
  let name, cards;
  if (key.startsWith('u-')) {
    const d = fromRow(db.prepare(`${SELECT} WHERE d.key = ?`).get(key));
    if (!d) return null;
    ({ name, cards } = d);
  } else {
    const index = JSON.parse(await readFile(join(DECK_DIR, 'index.json'), 'utf8'));
    const meta = [...(index.decks || []), ...(index.modern || [])].find((s) => s.key === key);
    const file = join(DECK_DIR, key, 'cards.json');
    if (!meta || !existsSync(file)) return null;
    const deck = JSON.parse(await readFile(file, 'utf8'));
    name = meta.name || deck.name || key;
    cards = deck.cards;
  }
  const map = await builtinToDbSet();
  const line = (c) => {
    const i = String(c.id).lastIndexOf('-');
    const set = c.set || String(c.id).slice(0, i);
    const number = String(c.id).slice(i + 1);
    // A set the match above did not cover: the set tcg.db has this card name and number in.
    const code = map.get(set) || db.prepare("SELECT set_code FROM cards WHERE lang = 'EN' AND name = ? AND number = ? LIMIT 1").get(c.name, number)?.set_code || set.toUpperCase();
    return `${c.count} ${c.name} ${code} ${number}`;
  };
  const block = (title, kind) => {
    const list = cards.filter((c) => c.kind === kind);
    return list.length ? `${title}: ${list.reduce((a, c) => a + c.count, 0)}\n${list.map(line).join('\n')}` : '';
  };
  const text = [block('Pokémon', 'pokemon'), block('Trainer', 'trainer'), block('Energy', 'energy')].filter(Boolean).join('\n\n')
    + `\n\nTotal Cards: ${cards.reduce((a, c) => a + c.count, 0)}\n`;
  return { name, text };
}

// A built-in deck, copied into the user's own decks as a list (the built-in deck itself never changes).
export async function cloneBuiltin(key, { name }, user) {
  if (!/^[a-z0-9-]+$/.test(key)) return { error: 'No such deck.' };
  const index = JSON.parse(await readFile(join(DECK_DIR, 'index.json'), 'utf8'));
  const known = [...(index.decks || []), ...(index.modern || []).map((s) => s.key)];
  if (!known.includes(key)) return { error: 'No such deck.' };
  const deck = JSON.parse(await readFile(join(DECK_DIR, key, 'cards.json'), 'utf8'));
  const text = deck.cards.map((c) => `${c.count} ${c.name} ${c.set} ${String(c.id).split('-').pop()}`).join('\n');
  return saveDeck({ name: name || `${deck.name || key} (copy)`, text }, user);
}

// The owner changes the list of an imported deck. Same checks as a new import.
export async function updateDeck(key, { name, text, cover }, user) {
  const old = db.prepare('SELECT * FROM decks WHERE key = ? AND user_id = ?').get(key, user.id);
  if (!old) return { error: 'No such deck.' };
  name = clean(name ?? old.name, 40);
  if (!name) return { error: 'Give the deck a name.' };
  if (typeof text !== 'string' || text.length > 20000) return { error: 'Paste a deck list.' };
  const { found, missing, notes, problems: lineProblems } = await parseList(text);
  const problems = [...lineProblems, ...checkDeck(found)];
  if (missing.length || problems.length) return { error: 'The deck cannot be saved yet.', missing, problems, notes };
  const modern = found.some((f) => f.modern);
  const cards = found.map((f) => ({ ...f.card, count: f.count }));
  const format = modern ? 'modern' : 'classic';
  const standard = (await standardLegal(found)) ? 1 : 0;
  // No cover sent: keep the old one. A cover that no longer fits the list is dropped.
  const coverIds = cover === undefined ? JSON.parse(old.cover || '[]') : cleanCover(cover, cards);
  if (coverIds === null) return { error: 'Pick exactly 3 cards for the cover.' };
  const kept = coverIds.every((id) => cards.some((c) => c.id === id)) ? coverIds : [];
  db.prepare('UPDATE decks SET name = ?, format = ?, standard = ?, cards = ?, list = ?, updated = ?, cover = ? WHERE key = ? AND user_id = ?')
    .run(name, format, standard, JSON.stringify(cards), text.trim(), now(), JSON.stringify(kept), key, user.id);
  return { deck: summary({ key, name, author: user.name, created: old.created, updated: now(), format, standard: !!standard, cards, list: text.trim(), cover: kept }), notes };
}
// The card pool the deck editor searches: every card the deck list parser knows, once each.
export async function poolCards() {
  const p = await loadPool();
  // Large pictures come from the English card rows in tcg.db (the Limitless image for each print) when a row matches.
  const limitless = new Map(db.prepare("SELECT set_code, number, img FROM cards WHERE lang = 'EN' AND img IS NOT NULL").all()
    .map((r) => [`${String(r.set_code).toUpperCase()}-${r.number}`, r.img]));
  const seen = new Map();
  for (const list of p.values()) {
    for (const x of list) {
      const c = x.card;
      if (seen.has(c.id)) continue;
      const set = c.set || String(c.id).slice(0, String(c.id).lastIndexOf('-'));
      const num = String(c.id).slice(String(c.id).lastIndexOf('-') + 1);
      seen.set(c.id, { id: c.id, name: c.name, kind: c.kind, set, img: c.img || null, imgLarge: limitless.get(`${set.toUpperCase()}-${num}`) || c.imgLarge || c.img || null, stage: c.stage ?? null, type: c.type || null, ttype: c.ttype || null, evolvesFrom: c.evolvesFrom || null });
    }
  }
  // Decks are Standard only: old-set cards are not offered.
  const standard = [];
  const basicNames = new Set();
  for (const c of seen.values()) {
    if (!(await isStandardCard(c))) continue;
    // Basic Energy prints are the same card: the library shows one per name (the rest are hidden).
    if (c.kind === 'energy' && BASIC_ENERGY.test(c.name)) { if (basicNames.has(c.name)) { standard.push({ ...c, hidden: true }); continue; } basicNames.add(c.name); } // the other prints stay out of the library but can be in an imported list
    standard.push(c);
  }
  return standard.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
