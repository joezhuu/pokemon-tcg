// Admin action: copy every card picture from its Limitless link to this PC (public/img/tcg/).
// Only needed when a fresh environment is set up. One download at a time, with a pause between them.
// Pictures stay out of git (see .gitignore). Each row's img is switched to the local path when saved.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, extname } from 'node:path';
import { db } from './db.js';

const DIR = join(import.meta.dirname, 'public', 'img', 'tcg');
const PAUSE_MS = 1500;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const state = { running: false, done: 0, total: 0, failed: 0, started: null, finished: null };

export function pictureStatus() {
  return { ...state };
}

export function startRedownload() {
  if (state.running) return pictureStatus();
  const rows = db.prepare("SELECT id, set_code, number, lang, img FROM cards WHERE img LIKE 'https://%'").all();
  Object.assign(state, { running: true, done: 0, total: rows.length, failed: 0, started: new Date().toISOString(), finished: null });
  mkdirSync(DIR, { recursive: true });
  const save = db.prepare('UPDATE cards SET img = ? WHERE id = ?');
  (async () => {
    for (const r of rows) {
      try {
        const res = await fetch(r.img, { headers: { 'user-agent': 'pokemon-tcg-pictures/1.0 (private study site)' } });
        if (!res.ok) throw new Error(String(res.status));
        const ext = extname(new URL(r.img).pathname) || '.png';
        const file = `${r.set_code}_${r.lang}_${r.number}${ext}`;
        writeFileSync(join(DIR, file), Buffer.from(await res.arrayBuffer()));
        save.run(`/img/tcg/${file}`, r.id);
      } catch {
        state.failed++;
      }
      state.done++;
      await sleep(PAUSE_MS);
    }
    Object.assign(state, { running: false, finished: new Date().toISOString() });
  })();
  return pictureStatus();
}
