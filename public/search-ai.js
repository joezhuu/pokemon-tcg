// Search player. Instead of scoring each move once (the CPU player in ai.js), it TRIES the moves:
// for every promising move it copies the game, plays the move in the copy, lets the CPU player finish the turn
// and play the next turns for both sides, then scores the position it ends in. The move with the best average wins.
// It uses no model and no training. The CPU player's scores (cpuScore) pick which moves to try first and play the
// copied games out. If anything goes wrong, or time runs out before one full round, it plays the CPU player's move.
//
// What it does not see: the copy gets fresh random cards for everything the player can't know (own deck and Prizes,
// opponent's hand, deck and Prizes), so it does not peek at hidden cards.
import { Game, shuffle, setLiveGame, canPay } from './engine.js';
import { AIController, cpuScore, cpuPick, fallbackAction } from './ai.js';

// timeMs: hard limit per move (the player never thinks longer than this, apart from one game copy in progress).
// rollouts: stop after this many tries (0 = only the time limit). Tests use it so a game replays exactly.
export const searchConfig = {
  timeMs: 1200,
  rollouts: 0,
  topK: 8,         // how many moves to try (best CPU scores first)
  turns: 2,        // whole turns played after the rest of this one (2 = opponent's turn, then ours)
  temp: 6,         // how random the copied games are (0 = the CPU player's best move every time)
  prior: 0.05,     // value taken off a move per 100 CPU-score points it is below the CPU's favourite
  margin: 0.18,    // after 2 rounds, moves this far below the best are dropped
  yieldToUi: typeof window !== 'undefined', // let the page repaint between tries
};

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// Small seeded random numbers (so a search is the same every time in tests).
function mulberry32(a) {
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The player inside the copied games: the CPU player, with a bit of chance.
function rolloutPolicy(temp) {
  return {
    chooseAction: async (g, p, actions) => {
      if (actions.length === 1) return actions[0];
      const sc = actions.map((a) => cpuScore(g, p, a));
      const max = Math.max(...sc);
      if (temp <= 0) return actions[sc.indexOf(max)];
      const w = sc.map((x) => Math.exp((x - max) / temp));
      let r = Math.random() * w.reduce((s, x) => s + x, 0);
      for (let i = 0; i < w.length; i++) { r -= w[i]; if (r <= 0) return actions[i]; }
      return actions[sc.indexOf(max)];
    },
    choose: async (g, p, prompt) => (prompt.kind === 'prize' || prompt.kind === 'rps'
      ? (prompt.count > 1 ? prompt.options.map((o) => o.id).sort(() => Math.random() - 0.5).slice(0, prompt.count) : prompt.options[Math.floor(Math.random() * prompt.options.length)].id) : cpuPick(g, p, prompt)),
    setupBench: async (g, p, basics) => basics.map((c) => c.uid),
  };
}

// A copy of the game where the cards `me` can't see are dealt again.
function copyGame(game, me, policy) {
  const data = JSON.parse(JSON.stringify(game.serialize()));
  const g = Game.restore(data, { controllers: [policy, policy], hooks: {} });
  const mine = g.players[me.idx], theirs = g.opp(mine);
  const pool = shuffle([...mine.deck, ...mine.prizes]);
  const nm = mine.prizes.length;
  mine.prizes = pool.slice(0, nm); mine.deck = pool.slice(nm);
  const unseen = shuffle([...theirs.hand, ...theirs.deck, ...theirs.prizes]);
  const nh = theirs.hand.length, np = theirs.prizes.length;
  theirs.hand = unseen.slice(0, nh); theirs.prizes = unseen.slice(nh, nh + np); theirs.deck = unseen.slice(nh + np);
  return g;
}

// One player's turn in a copied game, from the next action on. Mirrors Game.run().
async function finishTurn(g, p) {
  for (let guard = 0; guard < 80 && !g.winner; guard++) {
    const act = await g.controllers[p.idx].chooseAction(g, p, g.legalActions(p));
    if (await g.perform(p, act)) break;
  }
}

// How good is this position for `me`, from 0 (lost) to 1 (won)?
function mobility(g, m) { // 0..1: how close the Active Pokémon is to its best attack
  if (!m) return 0;
  let best = 0;
  for (const a of g.attacksOf(m)) {
    const need = a.cost.length || 1;
    const have = Math.min(m.payTypes.length, need);
    best = Math.max(best, (canPay(m.payTypes, a.cost) ? 1 : have / need * 0.7) * (0.5 + Math.min(a.base || 0, 250) / 500));
  }
  return best;
}
export function evaluate(g, me) {
  if (g.winner) return g.winner === 'draw' ? 0.5 : g.winner === me ? 1 : 0;
  const o = g.opp(me);
  const board = (q) => g.allMons(q).reduce((s, m) => s + Math.min(m.hpLeft, 200) + 15 * m.energy.length + 20 * m.card.stage, 0);
  const prizeLead = o.prizes.length - me.prizes.length; // positive: we took more
  const boardLead = (board(me) - board(o)) / Math.max(150, board(me) + board(o));
  let x = 0.9 * prizeLead + 2 * boardLead + 0.8 * (mobility(g, me.active) - mobility(g, o.active));
  if (me.deck.length < 3) x -= 1.5;
  if (o.deck.length < 3) x += 1.5;
  return 1 / (1 + Math.exp(-x));
}

// Play `action` in a copy of the game and return how the position looks afterwards (0..1 for `me`), or null.
async function tryMove(game, me, action, seed, cfg, policy) {
  const realRandom = Math.random;
  Math.random = mulberry32(seed);
  try {
    const g = copyGame(game, me, policy);
    const p = g.players[me.idx];
    const act = g.legalActions(p).find((x) => x.key === action.key && x.kind === action.kind);
    if (!act) return null;
    if (!(await g.perform(p, act))) await finishTurn(g, p);
    for (let t = 0; t <= cfg.turns && !g.winner; t++) {
      const cur = t === 0 ? p : g.players[g.current.idx];
      if (t > 0) { await g.startTurn(cur); if (g.winner) break; await finishTurn(g, cur); }
      if (g.winner) break;
      await g.checkup(cur);
      g.current = g.opp(cur);
    }
    return evaluate(g, p);
  } catch {
    return null; // a rule the copy could not play: skip this try
  } finally {
    Math.random = realRandom;
    setLiveGame(game);
  }
}

export async function searchAction(game, p, actions, cfg = searchConfig) {
  const t0 = now();
  const scored = actions.map((a) => ({ a, s: cpuScore(game, p, a), vals: [] })).sort((x, y) => y.s - x.s);
  const top = scored[0];
  let cands = scored.slice(0, cfg.topK);
  const policy = rolloutPolicy(cfg.temp);
  const base = Math.floor(Math.random() * 2 ** 31); // from the game's own random numbers
  let tries = 0, rounds = 0, timedOut = false;
  outer: for (let r = 0; ; r++) {
    for (const c of cands) {
      if ((cfg.rollouts && tries >= cfg.rollouts) || now() - t0 > cfg.timeMs) { timedOut = true; break outer; }
      const v = await tryMove(game, p, c.a, base + r * 7919, cfg, policy);
      tries++;
      c.vals[r] = v; // same seed for every move in a round: the moves face the same luck
      if (cfg.yieldToUi) await new Promise((res) => setTimeout(res, 0));
    }
    rounds = r + 1;
    if (r >= 1 && cands.length > 2) { // drop moves that are clearly worse
      const mean = (c) => { const v = c.vals.filter((x) => x != null); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : -1; };
      const best = Math.max(...cands.map(mean));
      const keep = cands.filter((c) => mean(c) >= best - cfg.margin);
      cands = keep.length >= 2 ? keep : [...cands].sort((x, y) => mean(y) - mean(x)).slice(0, 2);
    }
    if (cands.length === 1) break;
    if (r >= 200) break;
  }
  // Compare only rounds that every remaining move finished.
  const done = Math.min(...cands.map((c) => c.vals.length));
  const stat = { tries, rounds, ms: Math.round(now() - t0), timedOut, tried: cands.length };
  if (done === 0 || !cands.length) return { action: top.a, search: { ...stat, fallback: true } };
  let best = null;
  for (const c of cands) {
    const v = c.vals.slice(0, done).filter((x) => x != null);
    if (!v.length) continue;
    c.value = v.reduce((s, x) => s + x, 0) / v.length - cfg.prior * (top.s - c.s) / 100;
    if (!best || c.value > best.value) best = c;
  }
  return { action: (best || top).a, search: { ...stat, value: best?.value } };
}

// The search player as a controller: the same shape as the CPU player's AIController, so it plugs in the same way.
export class SearchController extends AIController {
  constructor(opts = {}) {
    super(opts);
    this.config = { ...searchConfig, ...(opts.config || {}) };
    this.stats = { moves: 0, searched: 0, fallbacks: 0, errors: 0, tries: 0, ms: 0, maxMs: 0 };
  }

  async chooseAction(game, p, actions) {
    if (actions.length === 1) return actions[0];
    this.onThinking(true);
    const t0 = now();
    try {
      const { action, search } = await searchAction(game, p, actions, this.config);
      this.stats.searched++; this.stats.tries += search.tries;
      if (search.fallback) this.stats.fallbacks++;
      this.onDecision(action, { type: 'choice', choice: action.key, confidence: search.value ?? 0.5, search });
      return action;
    } catch (err) {
      this.stats.errors++;
      setLiveGame(game);
      this.onError(err);
      return fallbackAction(game, p, actions);
    } finally {
      const ms = now() - t0;
      this.stats.moves++; this.stats.ms += ms; this.stats.maxMs = Math.max(this.stats.maxMs, ms);
      this.onThinking(false);
    }
  }

  // Setup, promotion and search prompts: the CPU player's answers.
  async choose(game, p, prompt) {
    if (prompt.kind === 'prize' || prompt.kind === 'rps') return (prompt.count > 1 ? prompt.options.map((o) => o.id).sort(() => Math.random() - 0.5).slice(0, prompt.count) : prompt.options[Math.floor(Math.random() * prompt.options.length)].id);
    return cpuPick(game, p, prompt);
  }
}
