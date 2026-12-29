// Fills reg_mark from Limitless card pages ("H Regulation Mark").
// Per set: read the first and last card. If both agree, the mark is set for the whole set.
// If they differ (promos), every card of that set is read. Slow on purpose.
// Usage: node marks-limitless.mjs [delayMs]
import { db } from './db.js';
import { fetchPage } from './cardload.mjs';

const delay = Number(process.argv[2] || 3000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function mark(lang, set, number) {
  const path = lang === 'JP' ? `/cards/jp/${set}/${number}` : `/cards/${set}/${number}`;
  for (let i = 0; i < 3; i++) {
    try {
      const html = await fetchPage(path);
      await sleep(delay);
      return /([A-Z])\s+Regulation Mark/.exec(html)?.[1] ?? null;
    } catch (e) {
      if (/^404/.test(e.message)) { await sleep(delay); return null; }
      await sleep(delay * 2);
    }
  }
  return null;
}

const upd = db.prepare('UPDATE cards SET reg_mark = ? WHERE set_code = ? AND lang = ? AND reg_mark IS NULL');
const updOne = db.prepare('UPDATE cards SET reg_mark = ? WHERE set_code = ? AND lang = ? AND number = ?');
const sets = db.prepare("SELECT DISTINCT lang, set_code FROM cards WHERE reg_mark IS NULL AND lang = 'EN' ORDER BY set_code").all();
for (const { lang, set_code: set } of sets) {
  const nums = db.prepare('SELECT number FROM cards WHERE set_code = ? AND lang = ? AND reg_mark IS NULL').all(set, lang).map((r) => r.number);
  let n = 0;
  for (const num of nums) { const m = await mark(lang, set, num); if (m) { updOne.run(m, set, lang, num); n++; } }
  console.log(lang, set, 'marks', n, 'of', nums.length);
}
console.log('done');
