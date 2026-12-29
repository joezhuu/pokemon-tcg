// Pulls whole English sets into the cards table, one card page at a time, slowly.
// Usage: node pullsets.mjs MEG MEE MEP ...   (set codes in the order to pull)
// Each set: read the card count from its set page, then load each number with loadPrint (the JP print comes with its EN card).
import { pathToFileURL } from 'node:url';
import { loadPrint, fetchPage } from './cardload.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DELAY = 4000;

export async function pullSet(set) {
  const html = await fetchPage(`/cards/${set}`);
  const count = Number(/(\d+)\s+Cards/.exec(html)?.[1] ?? 0);
  console.log(set, 'cards:', count);
  for (let n = 1; n <= count; n++) {
    try {
      console.log(set, n, await loadPrint(set, String(n), DELAY));
    } catch (err) {
      console.log(set, n, 'error', err.message);
    }
    await sleep(DELAY);
  }
  console.log(set, 'done');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const set of process.argv.slice(2)) await pullSet(set);
}
