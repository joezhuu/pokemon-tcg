// Marks the modern decks that are legal in today's Standard format (regulation marks H, I and J, since the
// April 10, 2026 rotation). A card counts as legal when it, or a reprint with the same name, has one of those
// marks; basic Energy is always legal. Card marks come from the PokemonTCG/pokemon-tcg-data set files.
// Writes `standard: true` on those decks in public/data/decks/index.json.
// Usage: node scripts/standard-legal.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const LEGAL = new Set(['H', 'I', 'J', 'K', 'L']);
const pub = join(import.meta.dirname, '..', 'public');
const indexPath = join(pub, 'data', 'decks', 'index.json');
const index = JSON.parse(await readFile(indexPath, 'utf8'));

// Every Scarlet & Violet and Mega Evolution set, so reprints are found by name.
const SETS = ['sv1', 'sv2', 'sv3', 'sv3pt5', 'sv4', 'sv4pt5', 'sv5', 'sv6', 'sv6pt5', 'sv7', 'sv8', 'sv8pt5', 'sv9', 'sv10',
  'zsv10pt5', 'rsv10pt5', 'svp', 'sve', 'me1', 'me2', 'me2pt5', 'me3', 'me4', 'me5', 'me55', 'mep'];
const RAW = 'https://raw.githubusercontent.com/PokemonTCG/pokemon-tcg-data/master/cards/en/';
const markOf = new Map(); // card id -> mark
const legalNames = new Set();
const missingSets = [];
for (const s of SETS) {
  const res = await fetch(RAW + s + '.json');
  if (!res.ok) { missingSets.push(s); continue; }
  for (const c of await res.json()) {
    markOf.set(c.id, c.regulationMark || null);
    if (LEGAL.has(c.regulationMark)) legalNames.add(c.name);
  }
}

const basicEnergy = (c) => c.kind === 'energy' && !c.special;
let legal = 0;
const report = [];
for (const s of index.modern || []) {
  const deck = JSON.parse(await readFile(join(pub, 'data', 'decks', s.key, 'cards.json'), 'utf8'));
  const bad = deck.cards.filter((c) => !basicEnergy(c) && !LEGAL.has(markOf.get(c.id)) && !legalNames.has(c.name));
  s.standard = bad.length === 0;
  if (s.standard) legal++;
  report.push(`${s.standard ? 'OK ' : '-- '}${s.key}${bad.length ? '  (' + bad.slice(0, 4).map((c) => `${c.name} ${c.id}`).join(', ') + (bad.length > 4 ? ', ...' : '') + ')' : ''}`);
}
await writeFile(indexPath, JSON.stringify(index, null, 2) + '\n');
console.log(report.join('\n'));
console.log(`\n${legal} of ${(index.modern || []).length} modern decks are Standard-legal.`);
if (missingSets.length) console.log('Sets not found in the data repo (their cards count only by reprint name):', missingSets.join(' '));
