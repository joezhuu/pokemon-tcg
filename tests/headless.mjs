// Headless game runner: plays full games with no screen, every game from a seed, so any game can be replayed.
//
//   node tests/headless.mjs match [--a mel-lucario] [--b mel-greninja] [--games 100] [--seed 1] [--workers 8]
//        [--rollouts 40] [--turns 2] [--temp 6] [--time 8000] [--coverage] [--out result.json]
//        Search player against the CPU player. Both decks, each one played by the search player, each
//        going first and second, --games games per deck and seat (default 100, so 400 in all).
//   node tests/headless.mjs replay '<spec json>' [--log]
//        Plays one game again. Every game's spec is printed in the match result (see "specs" in --out).
//   node tests/headless.mjs one --seed 5 --a mel-lucario --b mel-greninja [--ctl cpu,search]
//
// A game is fully set by its spec: { seed, decks: [d0, d1], ctl: ['search'|'cpu', ...], first: 0|1, cfg }.
// `first` forces who goes first (the game's coin flip is replaced). With a fixed number of rollouts (not a time limit)
// the search player is exact, so the same spec always gives the same game.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';

const arg = (name, def) => { const i = process.argv.indexOf('--' + name); return i < 0 ? def : (process.argv[i + 1]?.startsWith('--') || i + 1 >= process.argv.length ? true : process.argv[i + 1]); };

// ------------------------------------------------------------------ playing one game
function mulberry32(a) {
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let libs = null;
async function load() {
  if (libs) return libs;
  const { Game } = await import('../public/engine.js');
  const { DECKS, loadDeck } = await import('../public/cards.js');
  const { AIController } = await import('../public/ai.js');
  const { SearchController, searchConfig } = await import('../public/search-ai.js');
  await Promise.all(Object.keys(DECKS).map(loadDeck));
  libs = { Game, DECKS, AIController, SearchController, searchConfig };
  return libs;
}

// Which card rules ran (to check that every card of a deck really gets played).
export const ran = { fx: new Set(), trainer: new Set(), power: new Set(), stadium: new Set(), tool: new Set(), special: new Set(), cards: new Set() };
async function instrument() {
  const { Game } = await load();
  if (Game.prototype.__instrumented) return;
  Game.prototype.__instrumented = true;
  const origResolve = Game.prototype.resolveAttack;
  Game.prototype.resolveAttack = async function (p, atk) { for (const k of Object.keys(atk.fx || {})) ran.fx.add(k); return origResolve.call(this, p, atk); };
  const origPerform = Game.prototype.perform;
  Game.prototype.perform = async function (p, act) {
    if (act.card) ran.cards.add(act.card.id);
    if (act.kind === 'attack') ran.cards.add(p.active.card.id);
    if (act.kind === 'trainer') { const c = act.card; if (c.stadium) ran.stadium.add(c.stadium); else if (c.tool) ran.tool.add(c.tool); else ran.trainer.add(c.tkind); }
    if (act.kind === 'power') ran.power.add(act.pkind);
    if (act.kind === 'energy' && act.card.special) ran.special.add(act.card.special);
    return origPerform.call(this, p, act);
  };
}

export async function playGame(spec, { log = false, coverage = false } = {}) {
  const { Game, AIController, SearchController, searchConfig } = await load();
  if (coverage) await instrument();
  const realRandom = Math.random;
  Math.random = mulberry32(spec.seed);
  const out = { spec, crashed: null };
  const lines = [];
  try {
    const cfg = { ...searchConfig, yieldToUi: false, timeMs: 20000, ...spec.cfg };
    const ctls = spec.ctl.map((k) => (k === 'search' ? new SearchController({ config: cfg }) : new AIController()));
    const g = new Game({ decks: spec.decks, controllers: ctls, hooks: log ? { onLog: (l) => lines.push(`T${g.turn} ${l.key} ${JSON.stringify(l.params, (k, v) => (k === '$card' ? v.name : v))}`) } : {} });
    if (spec.first != null) { // replace the opening coin flip: player `first` goes first
      const flip = g.flip.bind(g);
      g.flip = async (why, ...rest) => (why === 'first' ? spec.first === 0 : flip(why, ...rest));
    }
    const start = g.startTurn.bind(g);
    g.startTurn = async (p) => { if (g.turn > 200) { g.setWinner('draw', 'reason.both'); return; } return start(p); };
    await g.run();
    out.winner = g.winner === 'draw' ? -1 : g.winner.idx;
    out.turns = g.turn;
    out.reason = g.winReason?.key;
    out.first = g.first.idx;
    out.prizesLeft = g.players.map((p) => p.prizes.length);
    out.search = spec.ctl.map((k, i) => (k === 'search' ? ctls[i].stats : null));
    for (const p of g.players) {
      const n = p.deck.length + p.hand.length + p.discard.length + p.prizes.length + (p.lost?.length || 0) + g.allMons(p).reduce((s, m) => s + m.allCards().length, 0) + (g.stadium?.owner === p.idx ? 1 : 0);
      if (n !== 60) out.badCount = n;
    }
  } catch (e) {
    out.crashed = String(e.stack || e).split('\n').slice(0, 4).join(' | ');
  } finally {
    Math.random = realRandom;
  }
  if (log) out.log = lines;
  return out;
}

// ------------------------------------------------------------------ worker side
if (!isMainThread) {
  parentPort.on('message', async (m) => {
    if (m === 'exit') process.exit(0);
    const res = await playGame(m.spec, { coverage: m.coverage });
    parentPort.postMessage({ res, ran: m.coverage ? Object.fromEntries(Object.entries(ran).map(([k, v]) => [k, [...v]])) : null });
  });
  parentPort.postMessage('ready');
} else if (process.argv[1].endsWith('headless.mjs')) {
  await main();
}

// ------------------------------------------------------------------ main side
async function pool(specs, workers, coverage, onDone) {
  const results = new Array(specs.length), covered = {};
  let next = 0, done = 0;
  await new Promise((resolve) => {
    const start = () => {
      const w = new Worker(new URL(import.meta.url), { execArgv: process.execArgv });
      const feed = () => {
        if (next >= specs.length) { w.postMessage('exit'); return; }
        const i = next++;
        w.once('message', ({ res, ran: r }) => {
          results[i] = res;
          if (r) for (const [k, v] of Object.entries(r)) (covered[k] ??= new Set()), v.forEach((x) => covered[k].add(x));
          if (++done % 20 === 0 || done === specs.length) onDone(done, specs.length);
          if (done === specs.length) { resolve(); return; }
          feed();
        });
        w.postMessage({ spec: specs[i], coverage });
      };
      w.once('message', feed); // 'ready'
      w.on('error', (e) => { console.error('worker error', e); process.exit(1); });
    };
    for (let i = 0; i < Math.min(workers, specs.length); i++) start();
  });
  return { results, covered };
}

function wilson(w, n) { // 95% interval of a win rate
  if (!n) return [0, 0];
  const z = 1.96, p = w / n, d = 1 + z * z / n, c = p + z * z / (2 * n), s = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [(c - s) / d, (c + s) / d];
}

async function main() {
  const mode = process.argv[2] || 'match';
  if (mode === 'replay' || mode === 'one') {
    let spec;
    if (mode === 'replay') spec = JSON.parse(process.argv[3]);
    else spec = { seed: Number(arg('seed', 1)), decks: [arg('a', 'mel-lucario'), arg('b', 'mel-greninja')], ctl: String(arg('ctl', 'cpu,search')).split(','), first: arg('first', null) == null ? null : Number(arg('first')),
      cfg: { rollouts: Number(arg('rollouts', 40)), turns: Number(arg('turns', 2)) } };
    const r = await playGame(spec, { log: !!arg('log', false) });
    if (r.log) console.log(r.log.join('\n'));
    console.log(JSON.stringify({ ...r, log: undefined }));
    process.exit(r.crashed ? 1 : 0);
  }
  const A = arg('a', 'mel-lucario'), B = arg('b', 'mel-greninja');
  const N = Number(arg('games', 100)), seed0 = Number(arg('seed', 1));
  const workers = Number(arg('workers', Math.max(1, Math.min(8, cpus().length - 4))));
  const cfg = { rollouts: Number(arg('rollouts', 40)), turns: Number(arg('turns', 2)), temp: Number(arg('temp', 6)), timeMs: Number(arg('time', 20000)) };
  for (const k of ['topK', 'prior', 'margin']) if (arg(k, null) != null) cfg[k] = Number(arg(k));
  const coverage = !!arg('coverage', false);
  // Every cell: the search player has deck X, and goes first or second.
  const specs = [], cells = [];
  let n = 0;
  for (const [sd, cd] of [[A, B], [B, A]]) for (const sFirst of [true, false]) {
    const cell = { searchDeck: sd, cpuDeck: cd, searchFirst: sFirst };
    cells.push(cell);
    for (let i = 0; i < N; i++) {
      const sIdx = i % 2; // the search player sits in seat 0 or 1 (no seat bias)
      const decks = sIdx === 0 ? [sd, cd] : [cd, sd];
      specs.push({ seed: seed0 + n++, decks, ctl: sIdx === 0 ? ['search', 'cpu'] : ['cpu', 'search'], first: sFirst ? sIdx : 1 - sIdx, cfg, cell: cells.length - 1 });
    }
  }
  console.log(`${specs.length} games, ${workers} workers, search config ${JSON.stringify(cfg)}`);
  const t0 = Date.now();
  const { results, covered } = await pool(specs, workers, coverage, (d, t) => process.stdout.write(`\r${d}/${t} games, ${Math.round((Date.now() - t0) / 1000)}s   `));
  console.log('');
  const lines = [];
  const tally = (rs) => {
    const sIdx = (r) => r.spec.ctl.indexOf('search');
    const w = rs.filter((r) => r.winner === sIdx(r)).length, l = rs.filter((r) => r.winner >= 0 && r.winner !== sIdx(r)).length, d = rs.filter((r) => r.winner === -1).length;
    const ci = wilson(w, rs.length);
    return { games: rs.length, win: w, loss: l, draw: d, rate: +(w / rs.length * 100).toFixed(1), ci95: ci.map((x) => +(x * 100).toFixed(1)) };
  };
  for (let c = 0; c < cells.length; c++) {
    const t = tally(results.filter((r) => r.spec.cell === c));
    cells[c].result = t;
    lines.push(`search=${cells[c].searchDeck} vs cpu=${cells[c].cpuDeck}, search goes ${cells[c].searchFirst ? 'first ' : 'second'}: ${t.win}-${t.loss}-${t.draw}  ${t.rate}%  (95%: ${t.ci95[0]}-${t.ci95[1]})`);
  }
  const total = tally(results);
  const bySide = {
    first: tally(results.filter((r) => cells[r.spec.cell].searchFirst)),
    second: tally(results.filter((r) => !cells[r.spec.cell].searchFirst)),
  };
  const byDeck = Object.fromEntries([A, B].map((d) => [d, tally(results.filter((r) => cells[r.spec.cell].searchDeck === d))]));
  const crashes = results.filter((r) => r.crashed), bad = results.filter((r) => r.badCount);
  const ss = results.flatMap((r) => r.search.filter(Boolean));
  const moves = ss.reduce((s, x) => s + x.searched, 0), ms = ss.reduce((s, x) => s + x.ms, 0);
  console.log(lines.join('\n'));
  console.log(`TOTAL: ${total.win}-${total.loss}-${total.draw}  ${total.rate}%  (95%: ${total.ci95[0]}-${total.ci95[1]})`);
  console.log(`search first: ${bySide.first.rate}%   search second: ${bySide.second.rate}%   ` + Object.entries(byDeck).map(([d, t]) => `${d}: ${t.rate}%`).join('   '));
  console.log(`crashes: ${crashes.length}, card-count errors: ${bad.length}, search fallbacks: ${ss.reduce((s, x) => s + x.fallbacks, 0)}, search errors: ${ss.reduce((s, x) => s + x.errors, 0)}`);
  console.log(`avg turns ${(results.reduce((s, r) => s + (r.turns || 0), 0) / results.length).toFixed(1)}; search moves ${moves}, avg ${(ms / Math.max(1, moves)).toFixed(0)} ms, slowest ${Math.max(0, ...ss.map((x) => Math.round(x.maxMs)))} ms, tries/move ${(ss.reduce((s, x) => s + x.tries, 0) / Math.max(1, moves)).toFixed(0)}; wall ${Math.round((Date.now() - t0) / 1000)}s`);
  if (crashes[0]) console.log('first crash:', crashes[0].crashed, JSON.stringify(crashes[0].spec));
  if (coverage) {
    const { DECKS, CARDS } = await import('../public/cards.js');
    const missed = [];
    for (const d of [A, B]) {
      await (await load()).DECKS; // decks are loaded
      for (const id of Object.keys(DECKS[d].list)) { const c = CARDS[id]; if (c.kind !== 'energy' && !(covered.cards || new Set()).has(id)) missed.push(`${d}: ${c.name} (${id}) never played`); }
    }
    console.log('coverage: cards never played in these games:\n' + (missed.join('\n') || 'none'));
  }
  if (arg('out', null)) writeFileSync(arg('out'), JSON.stringify({ cfg, total, bySide, byDeck, cells, results }, null, 1));
  process.exit(0);
}
