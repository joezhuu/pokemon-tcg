import { DECKS, CARDS, CARD_BACK, PRIZES, DECK_GROUPS, MODERN_GROUPS, loadDeck, addUserDeck, removeUserDeck, deckArt } from './cards.js';
import { Game, Mon, isType } from './engine.js';
import { AIController, rankActions, aiConfig } from './ai.js';
import { SearchController } from './search-ai.js';
import { RPS_CANCEL, chooseThrow, showdown, rpsReset, rpsClose } from './rps.js';
import { api, inApp, webOnly, MAC_DOWNLOAD } from './api.js';

if (inApp) document.documentElement.classList.add('in-app'); // the macOS app (see the in-app rules in style.css)
import { specialIconOf } from './energy-icons.js';
import { t, setLang, getLang, cardName, CARD_TEXT_TR, RULES_HTML, setPlayerNames } from './i18n.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (x) => (getLang() === 'tr' ? `%${Math.round(x * 100)}` : `${Math.round(x * 100)}%`);
const stale = () => new Promise(() => {}); // an abandoned game just stops here

let game = null;
// Hotseat: one person plays both sides. `view` is the side shown at the bottom; it flips with each handoff.
let hotseat = new URLSearchParams(location.search).has('hotseat'); // set per game by startGame / a saved game
let view = 0;
async function handoff(p) {
  if (!hotseat || p.idx === view) return;
  const ov = document.createElement('div');
  ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#10131c;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;font:600 28px system-ui';
  ov.innerHTML = '<div>Pass to Player ' + (p.idx + 1) + '</div><button style="font:600 20px system-ui;padding:12px 28px;border-radius:10px;border:0;background:#ffcb05;color:#222;cursor:pointer">Ready</button>';
  document.body.appendChild(ov);
  view = p.idx;
  render();
  await new Promise((r) => { ov.querySelector('button').onclick = r; });
  ov.remove();
}
const makeControllers = (g) => [new HumanController(g), room?.role === 'host' ? new RemoteController(g) : hotseat ? new HumanController(g) : makeAIController(g)];
let gameId = 0;
let inspectables = new Map(); // element key → card, for the inspector panel
let logEntries = [];
let pickCards = null; // while a pick is on the table: the cards you may choose (the rest of the hand is greyed)
let decision = null;          // current human decision: {actions, ranking, p, pick}
let coachState = { key: 'ui.coachIdle', params: {}, cls: '' };
let oppState = { key: '', params: {}, thinking: false };
let winState = null;
let modalRenderer = null;
let selectedDeck = null;
const lastDamage = new Map(); // mon id → damage at last render, to roll the dice when it changes

// ---------------- Icons ----------------
// Energy symbols use Pokémon type icons; UI icons come from Lucide (both loaded from jsDelivr via style.css).
const icon = (name) => `<i class="ic ic-${name}"></i>`;
const BASIC_EI = new Set(['Grass', 'Fire', 'Water', 'Lightning', 'Psychic', 'Fighting', 'Colorless', 'Darkness', 'Metal', 'Dragon', 'Fairy']);
const energyIcon = (type) => (type?.includes('|') ? type.split('|').map((x) => energyIcon(x)).join('')
  : `<span class="ei ei-${type}${BASIC_EI.has(type) ? ' ei-b' : ''}" style="--c:var(--${type})" title="${esc(t('type.' + type))}"><i></i></span>`);
// One Energy card's symbol: a Special Energy with its own drawn icon shows just that, else its type icons.
const cardEnergyIcon = (c) => {
  const src = specialIconOf(c);
  return src ? `<span class="ei ei-special" title="${esc(cardName(c))}"><img src="${src}" alt="" draggable="false"></span>` : energyIcon(c.energyType);
};
// Energy symbols along the bottom of a Pokémon card, same types side by side: one per Energy up to 4;
// past 5, one per type with the count on it (no count on a type with just 1).
const enIcons = (cards) => {
  // Grouped by type (a Special Energy with its own icon by name). Each symbol carries its card (data-hov) so hovering it shows that Energy card big.
  const groups = new Map();
  const keyOf = (c) => (specialIconOf(c) ? 'card:' + c.name : c.energyType);
  cards.forEach((c) => groups.set(keyOf(c), [...(groups.get(keyOf(c)) || []), c]));
  const tagged = (k, c) => cardEnergyIcon(c).replace('<span ', `<span data-hov="u${c.uid}" `);
  if (cards.length <= 5) return [...groups].map(([k, cs]) => cs.map((c) => tagged(k, c)).join('')).join('');
  return [...groups].map(([k, cs]) => (cs.length === 1 ? tagged(k, cs[0])
    : `<span class="en-n" data-hov="u${cs[0].uid}">${cardEnergyIcon(cs[0])}<b>${cs.length}</b></span>`)).join('');
};
const backImg = () => `<img src="${CARD_BACK}" alt="" draggable="false">`;

// ---------------- Static text ----------------
// Per-turn markers kept in a Pokémon's effects for card rules, not shown as tags.
const HIDDEN_EFFECTS = new Set(['lastHit', 'healedNow', 'evolvedNow', 'movedActive', 'lastAtk']);

function applyStaticText() {
  document.documentElement.lang = getLang();
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  // The welcome text counts the decks, so it stays right as decks are added.
  const counts = { classic: Object.values(DECKS).filter((d) => d.format !== 'modern').length, modern: Object.values(DECKS).filter((d) => d.format === 'modern').length };
  document.querySelectorAll('[data-i18n-html]').forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml, counts); });
  document.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); });
  document.querySelectorAll('[data-i18n-aria]').forEach((el) => el.setAttribute('aria-label', t(el.dataset.i18nAria)));
  document.querySelectorAll('.lang button').forEach((b) => b.classList.toggle('on', b.dataset.lang === getLang()));
  $('#rules-body').innerHTML = RULES_HTML[getLang()].replace('{classic}', counts.classic).replace('{modern}', counts.modern); // deck counts stay right as decks are added
  const slot = $('#rules-body [data-dice-chart]');
  if (slot) slot.innerHTML = diceChart();
}

// ---------------- Board rendering ----------------
function monTile(m, { active = false, owner }) {
  if (game.phase === 'setup' && owner.idx !== view) return `<div class="mon facedown ${active ? 'active' : ''}">${backImg()}</div>`;
  inspectables.set('m' + m.id, m.card);
  const ratio = m.hpLeft / m.maxHp;
  const tags = [
    ...m.conditions().map((s) => `<span class="tag-status">${esc(t('st.' + s))}</span>`),
    ...Object.keys(m.effects).filter((k) => !HIDDEN_EFFECTS.has(k)).map((k) => `<span class="tag-fx">${esc(t('tag.' + k))}</span>`),
  ].join('');
  // Only the Pokémon card shows. Attached Energy and Tools are seen with a right click (the info panel steps through them).
  [...m.energy, ...m.tools.map((x) => x.card)].forEach((c) => inspectables.set('u' + c.uid, c));
  return `<div class="mon ${active ? 'active' : ''} ${owner.idx !== view ? 'up' : ''} ${arena?.ids.has(m.id) ? 'in-arena' : ''}" data-inspect="m${m.id}" data-mon="${m.id}">
    <div class="pile-under" style="--n:0">
      <div class="top-card ${arrivingCards.has(m.card.uid) ? 'arriving' : ''}" data-cuid="${m.card.uid}">
        <img class="card-img" src="${m.card.img}" alt="${esc(m.name)}" draggable="false">
        ${m.tools.length ? `<div class="tool-arts">${m.tools.map((x) => `<div class="tool-art" data-hov="u${x.card.uid}"><img src="${x.card.img}" alt="${esc(cardName(x.card))}" draggable="false"></div>`).join('')}</div>` : ''}
        ${diceHtml(m)}
        ${m.energy.length ? `<div class="en-row">${enIcons(m.energy)}</div>` : ''}
        <div class="tags">${tags}</div>
      </div>
    </div>
    <div class="hpbar ${ratio <= 0.3 ? 'low' : ratio <= 0.6 ? 'mid' : ''}"><div style="width:${ratio * 100}%"></div></div>
    <div class="hptext" title="${m.hpLeft}/${m.maxHp} ${t('ui.hp')}"><b>${m.maxHp}</b>${m.card.type ? energyIcon(m.card.type) : ''}</div>
  </div>`;
}

// Damage counters shown as six-sided dice, the way players track them on a real table: each pip is 10 damage.
const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
function diceHtml(m) {
  const changed = lastDamage.has(m.id) && lastDamage.get(m.id) !== m.damage;
  lastDamage.set(m.id, m.damage);
  if (!m.damage) return '';
  const dice = [];
  for (let c = m.damage / 10; c > 0; c -= 6) dice.push(Math.min(6, c));
  const roll = changed && $('#opt-anim').checked ? 'roll' : '';
  // Shown as one circled number, like PTCG Live.
  return `<div class="dmg-badge ${roll}" title="${esc(t('ui.diceTitle', { c: m.damage / 10, n: m.damage }))}">${m.damage}</div>`;
}

// A die face in the chosen style: pips (like a classic die) or a printed number (like numbered damage dice).
let diceStyle = 'pips';
try { diceStyle = localStorage.getItem('diceStyle') || 'pips'; } catch { /* storage unavailable */ }
function dieFace(v, style = diceStyle) {
  if (style === 'numbers') return `<div class="die num"><b>${v}</b></div>`;
  return `<div class="die">${Array.from({ length: 9 }, (_, i) => `<span class="${PIPS[v].includes(i) ? 'p' : ''}"></span>`).join('')}</div>`;
}

// Chart for the rules page: every face in both styles and the damage it stands for.
function diceChart() {
  const rows = [1, 2, 3, 4, 5, 6].map((v) => `<div class="dc-col">${dieFace(v, 'pips')}${dieFace(v, 'numbers')}<span>${v * 10}</span></div>`).join('');
  const combo = `<div class="dc-combo">${dieFace(6)}${dieFace(2)}<span>= 60 + 20 = 80</span></div>`;
  return `<div class="dice-chart"><div class="dc-row">${rows}</div><div class="dc-cap">${esc(t('ui.diceChart'))}</div>${combo}</div>`;
}

// ---------------- Attack arena ----------------
// On every attack both Active Pokémon rise from the mat into the middle of the board, face each other and clash.
// Damage is shown as dice tumbling from the attacker onto the defender, with a burst and a floating number.
let arena = null; // { el, cards: Map(monId → wrapper), ids: Set }
const animOn = () => $('#opt-anim').checked;
const monById = (id) => game && game.players.flatMap((p) => game.allMons(p)).find((m) => m.id === id);
const centerOf = (r) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });

function arenaCard(m, rect) {
  const w = document.createElement('div');
  w.className = 'arena-card';
  // The mat's (already decoded) image first; the large one swaps in once decoded, never mid-animation.
  w.innerHTML = `<img src="${m.card.img}" alt="${esc(m.name)}"><i class="a-glow"></i><div class="a-dice"></div><div class="a-hp"></div>`;
  const img = w.querySelector('img'), hi = new Image();
  hi.src = m.card.imgLarge;
  hi.decode().then(() => { img.src = hi.src; }).catch(() => {});
  Object.assign(w.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px` });
  updateArenaCard(w, m, m.damage);
  return w;
}
function updateArenaCard(w, m, damage) {
  const dice = [];
  for (let c = damage / 10; c > 0; c -= 6) dice.push(Math.min(6, c));
  w.querySelector('.a-dice').innerHTML = dice.map((v) => dieFace(v)).join('');
  w.querySelector('.a-hp').textContent = `${Math.max(0, m.maxHp - damage)}/${m.maxHp} ${t('ui.hp')}`;
}

// FLIP: the box takes its final place at once and a transform carries it there, so no frame needs layout.
function moveTo(el, rect, duration, easing = 'cubic-bezier(.3,.7,.3,1)') {
  const from = el.getBoundingClientRect();
  Object.assign(el.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px` });
  const s = from.width / rect.width;
  el.animate([
    { transformOrigin: '0 0', transform: `translate(${from.left - rect.left}px, ${from.top - rect.top}px) scale(${s})` },
    { transformOrigin: '0 0', transform: 'none' },
  ], { duration, easing });
  return sleep(duration);
}

// Attacks play on the board: the attack name flashes over the attacker, it glows while charging,
// then lunges at the defending Active (see onHit). No separate cut-in screen.
let attacking = null; // { from, to } while an attack is being shown
async function arenaOpen({ p, from, to, atk, type }) {
  if (!animOn()) return;
  const attEl = document.querySelector(`[data-mon="${from}"] .top-card`);
  if (!attEl) return;
  attacking = { from, to };
  const r = attEl.getBoundingClientRect();
  stamp(r, `<span style="background:var(--${type})">${esc(atk)}</span>`, 'atk-stamp', { dy: -r.height * 0.45, dur: 1500 });
  attEl.style.setProperty('--c', `var(--${type})`);
  attEl.classList.add('charging-mat');
  chargeParticles(r, type);
  await sleep(650);
}
async function arenaOpenCutIn({ p, from, to, atk, type }) { // the old cut-in screen, no longer used
  if (!animOn()) return;
  const att = monById(from), def = monById(to);
  const attEl = document.querySelector(`[data-mon="${from}"] .top-card`), defEl = document.querySelector(`[data-mon="${to}"] .top-card`);
  if (!att || !def || !attEl || !defEl) return;
  // The cut-in covers the whole window, so centre the two cards on the window (not on the board),
  // a little below the title, and shrink them if the window is narrow.
  let h = Math.min(innerHeight * 0.56, 440), w = h * 0.716;
  if (w * 2.45 > innerWidth * 0.92) { w = (innerWidth * 0.92) / 2.45; h = w / 0.716; }
  const gap = w * 0.45;
  const cx = innerWidth / 2, top = innerHeight / 2 - h / 2 + innerHeight * 0.04;
  const mine = p === 0 ? att : def, theirs = p === 0 ? def : att;
  const spot = {
    [mine.id]: { left: cx - gap / 2 - w, top, width: w },
    [theirs.id]: { left: cx + gap / 2, top, width: w },
  };
  // Layers: manga speed lines, two slanted panels in each side's type colour, and the attack title.
  const el = document.createElement('div');
  el.className = 'arena anime';
  el.style.setProperty('--ca', `var(--${type})`);
  el.innerHTML = `
    <div class="panel left" style="--c:var(--${mine.card.type})"></div>
    <div class="panel right" style="--c:var(--${theirs.card.type})"></div>
    <div class="speedlines"></div>
    <div class="arena-title" style="--c:var(--${type})"><span>${esc(atk)}</span></div>`;
  document.body.append(el);
  document.body.classList.add('arena-on');
  arena = { el, cards: new Map(), ids: new Set([from, to]), attacker: from, side: p, type };
  for (const [m, src] of [[att, attEl], [def, defEl]]) {
    const card = arenaCard(m, src.getBoundingClientRect());
    el.append(card);
    arena.cards.set(m.id, card);
  }
  render(); // hides the originals on the mat while they are in the arena
  el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
  await Promise.all([...arena.cards].map(([id, c]) => moveTo(c, spot[id], 480)));
  el.classList.add('cut-in');
  // Title slams in, then the attacker charges up.
  await sleep(380);
  const ac = arena.cards.get(from);
  ac.classList.add('charging');
  ac.style.setProperty('--c', `var(--${type})`);
  chargeParticles(ac.getBoundingClientRect(), type);
  await sleep(520);
}

// Energy particles converging on the attacker while it charges up.
function chargeParticles(r, type) {
  const c = centerOf(r);
  for (let i = 0; i < 14; i++) {
    const d = document.createElement('div');
    d.className = 'particle';
    d.style.setProperty('--c', `var(--${type})`);
    const ang = (i / 14) * Math.PI * 2, dist = 140 + Math.random() * 60;
    Object.assign(d.style, { left: `${c.x}px`, top: `${c.y}px` });
    document.body.append(d);
    d.animate([
      { transform: `translate(-50%,-50%) translate(${Math.cos(ang) * dist}px, ${Math.sin(ang) * dist}px) scale(1.4)`, opacity: 0 },
      { opacity: 1, offset: 0.3 },
      { transform: 'translate(-50%,-50%) translate(0,0) scale(.3)', opacity: 0 },
    ], { duration: 520 + Math.random() * 160, delay: Math.random() * 120, easing: 'cubic-bezier(.5,0,.8,.5)', fill: 'forwards' });
    setTimeout(() => d.remove(), 900);
  }
}

function floatText(rect, html, cls) {
  const f = document.createElement('div');
  f.className = `float-dmg ${cls}`;
  f.innerHTML = html;
  Object.assign(f.style, { left: `${rect.left + rect.width / 2}px`, top: `${rect.top + rect.height * 0.25}px` });
  document.body.append(f);
  f.animate([
    { transform: 'translate(-50%, 0) scale(.6)', opacity: 0 },
    { transform: 'translate(-50%, -20px) scale(1.25)', opacity: 1, offset: 0.25 },
    { transform: 'translate(-50%, -70px) scale(1)', opacity: 0 },
  ], { duration: 1300, easing: 'ease-out', fill: 'forwards' });
  setTimeout(() => f.remove(), 1350);
}

function burst(rect, type) {
  const b = document.createElement('div');
  b.className = 'burst';
  b.style.setProperty('--c', `var(--${type || 'Colorless'})`);
  const c = centerOf(rect);
  Object.assign(b.style, { left: `${c.x}px`, top: `${c.y}px` });
  document.body.append(b);
  b.animate([{ transform: 'translate(-50%,-50%) scale(.2)', opacity: 1 }, { transform: 'translate(-50%,-50%) scale(2.2)', opacity: 0 }], { duration: 600, easing: 'ease-out', fill: 'forwards' });
  setTimeout(() => b.remove(), 620);
}

function shake(el) {
  el.animate([
    { transform: 'translateX(0)', filter: 'none' },
    { transform: 'translateX(-10px) rotate(-2deg)', filter: 'brightness(1.6) saturate(1.4)' },
    { transform: 'translateX(9px) rotate(2deg)' },
    { transform: 'translateX(-6px)' },
    { transform: 'translateX(4px)' },
    { transform: 'translateX(0)', filter: 'none' },
  ], { duration: 480, easing: 'ease-out' });
}

// Dice tumble from the attacker onto the target, showing the damage just dealt.
async function tumbleDice(fromRect, toRect, n) {
  const faces = [];
  for (let c = n / 10; c > 0; c -= 6) faces.push(Math.min(6, c));
  const start = centerOf(fromRect);
  await Promise.all(faces.map((v, i) => {
    const d = document.createElement('div');
    d.className = 'tumble';
    d.innerHTML = dieFace(v);
    Object.assign(d.style, { left: `${start.x}px`, top: `${start.y}px` });
    document.body.append(d);
    const tx = toRect.left + toRect.width * 0.85 - start.x, ty = toRect.top + toRect.height * (0.2 + i * 0.14) - start.y;
    d.animate([
      { transform: 'translate(-50%,-50%) rotate(0deg) scale(.8)' },
      { transform: `translate(calc(-50% + ${tx * 0.5}px), calc(-50% + ${ty * 0.5 - 70}px)) rotate(400deg) scale(1.3)`, offset: 0.5 },
      { transform: `translate(calc(-50% + ${tx}px), calc(-50% + ${ty}px)) rotate(720deg) scale(1)` },
    ], { duration: 650, delay: i * 120, easing: 'cubic-bezier(.3,.6,.4,1)', fill: 'forwards' });
    return new Promise((r) => setTimeout(() => { d.remove(); r(); }, 650 + i * 120 + 20));
  }));
}

// ---------- Anime attack effects ----------
const fx = (cls, style = {}) => { const d = document.createElement('div'); d.className = `afx ${cls}`; Object.assign(d.style, style); document.body.append(d); return d; };
const gone = (d, ms) => setTimeout(() => d.remove(), ms);

// A type-specific projectile from attacker to defender; resolves when it reaches the target.
async function projectile(type, a, b, dir) {
  const A = centerOf(a), B = centerOf(b), dx = B.x - A.x, dy = B.y - A.y;
  const len = Math.hypot(dx, dy), ang = Math.atan2(dy, dx) * 180 / Math.PI;
  const travel = (el, dur, delay = 0, extra = '') => el.animate([
    { transform: `translate(-50%,-50%) translate(0,0) ${extra}`, opacity: 0 },
    { opacity: 1, offset: 0.1 },
    { transform: `translate(-50%,-50%) translate(${dx}px, ${dy}px) ${extra}`, opacity: 1 },
  ], { duration: dur, delay, easing: 'cubic-bezier(.45,0,.9,.6)', fill: 'forwards' });
  switch (type) {
    case 'Fire':
      for (let i = 0; i < 3; i++) { const f = fx('fireball', { left: `${A.x}px`, top: `${A.y}px` }); travel(f, 380, i * 90); gone(f, 560); }
      await sleep(560); break;
    case 'Water':
      for (let i = 0; i < 10; i++) {
        const s = 10 + Math.random() * 16, off = (Math.random() - 0.5) * 50;
        const bb = fx('bubble', { left: `${A.x}px`, top: `${A.y + off}px`, width: `${s}px`, height: `${s}px` });
        travel(bb, 420, i * 35); gone(bb, 820);
      }
      await sleep(560); break;
    case 'Grass':
      for (let i = 0; i < 6; i++) {
        const l = fx('leaf', { left: `${A.x}px`, top: `${A.y + (Math.random() - 0.5) * 60}px` });
        l.animate([
          { transform: 'translate(-50%,-50%) rotate(0deg)', opacity: 0 }, { opacity: 1, offset: 0.1 },
          { transform: `translate(-50%,-50%) translate(${dx}px, ${dy + (Math.random() - 0.5) * 40}px) rotate(${720 + i * 60}deg)`, opacity: 1 },
        ], { duration: 460, delay: i * 50, easing: 'cubic-bezier(.4,0,.8,.6)', fill: 'forwards' });
        gone(l, 820);
      }
      await sleep(600); break;
    case 'Lightning': {
      // A jagged bolt drawn from attacker to defender, flickering.
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'afx bolt');
      svg.setAttribute('width', innerWidth); svg.setAttribute('height', innerHeight);
      const pts = [[A.x, A.y]];
      for (let i = 1; i < 9; i++) { const t2 = i / 9; pts.push([A.x + dx * t2 + (Math.random() - 0.5) * 50, A.y + dy * t2 + (Math.random() - 0.5) * 70]); }
      pts.push([B.x, B.y]);
      const d = pts.map((q, i) => `${i ? 'L' : 'M'}${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(' ');
      svg.innerHTML = `<path d="${d}" class="glow"/><path d="${d}" class="core"/>`;
      document.body.append(svg);
      svg.querySelectorAll('path').forEach((pth) => { const L = pth.getTotalLength(); pth.style.strokeDasharray = L; pth.animate([{ strokeDashoffset: L }, { strokeDashoffset: 0 }], { duration: 220, easing: 'ease-out', fill: 'forwards' }); });
      svg.animate([{ opacity: 1 }, { opacity: .3 }, { opacity: 1 }, { opacity: .5 }, { opacity: 1 }, { opacity: 0 }], { duration: 640, fill: 'forwards' });
      gone(svg, 660);
      await sleep(260); break;
    }
    case 'Psychic':
      for (let i = 0; i < 4; i++) { const r2 = fx('ring', { left: `${A.x}px`, top: `${A.y}px` }); travel(r2, 520, i * 90, `scale(${1 + i * 0.25})`); gone(r2, 900); }
      await sleep(620); break;
    case 'Fighting':
      await sleep(80); break; // the dash itself is the attack (see the lunge)
    default: {
      const s = fx('slash', { left: `${B.x}px`, top: `${B.y}px`, width: `${b.width * 1.4}px` });
      s.animate([{ transform: 'translate(-50%,-50%) rotate(-28deg) scaleX(0)', opacity: 1 }, { transform: 'translate(-50%,-50%) rotate(-28deg) scaleX(1)', opacity: 1, offset: 0.5 }, { transform: 'translate(-50%,-50%) rotate(-28deg) scaleX(1)', opacity: 0 }], { duration: 360, fill: 'forwards' });
      gone(s, 380);
      await sleep(180);
    }
  }
}

// Impact: hit-stop, white flash, spiky starburst, screen shake and knockback.
async function impact(defEl, type, dir, strong) {
  const r = defEl.getBoundingClientRect(), c = centerOf(r);
  const flash = fx('flash'); flash.animate([{ opacity: 0.85 }, { opacity: 0 }], { duration: 160, fill: 'forwards' }); gone(flash, 170);
  const star = fx('star', { left: `${c.x}px`, top: `${c.y}px`, '--c': `var(--${type || 'Colorless'})` });
  star.style.setProperty('--c', `var(--${type || 'Colorless'})`);
  star.animate([{ transform: 'translate(-50%,-50%) scale(.2) rotate(0deg)', opacity: 1 }, { transform: `translate(-50%,-50%) scale(${strong ? 1.5 : 1.1}) rotate(25deg)`, opacity: 1, offset: 0.35 }, { transform: `translate(-50%,-50%) scale(${strong ? 1.8 : 1.3}) rotate(35deg)`, opacity: 0 }], { duration: 420, fill: 'forwards' });
  gone(star, 440);
  const ring = fx('shock', { left: `${c.x}px`, top: `${c.y}px` });
  ring.animate([{ transform: 'translate(-50%,-50%) scale(.2)', opacity: 1 }, { transform: 'translate(-50%,-50%) scale(2.4)', opacity: 0 }], { duration: 480, easing: 'ease-out', fill: 'forwards' });
  gone(ring, 500);
  // Hit-stop: the defender freezes for a beat, then is knocked back with a red tint.
  defEl.animate([
    { transform: 'none', filter: 'none' },
    { transform: `translateX(${dir * 4}px)`, filter: 'brightness(2.2) saturate(0)', offset: 0.12 },
    { transform: `translateX(${dir * 4}px)`, filter: 'brightness(2.2) saturate(0)', offset: 0.24 },
    { transform: `translateX(${dir * 38}px) rotate(${dir * 7}deg)`, filter: 'sepia(1) saturate(6) hue-rotate(-40deg)', offset: 0.45 },
    { transform: `translateX(${dir * -6}px) rotate(${dir * -2}deg)`, filter: 'none', offset: 0.75 },
    { transform: 'none', filter: 'none' },
  ], { duration: 620, easing: 'ease-out' });
  const shakeEl = arena?.el || $('#board');
  shakeEl.animate([{ transform: 'translate(0,0)' }, { transform: 'translate(-9px,5px)' }, { transform: 'translate(8px,-6px)' }, { transform: 'translate(-6px,-3px)' }, { transform: 'translate(4px,4px)' }, { transform: 'translate(0,0)' }],
    { duration: strong ? 420 : 300, easing: 'linear' });
  await sleep(150);
}

// Dice tumble onto the defender's real dice (rendered first, hidden): each one tracks its die every frame,
// so it lands exactly in place even while the defender is being knocked back, then the real die is revealed.
function tumbleOnto(fromRect, dieEls) {
  const start = centerOf(fromRect);
  return Promise.all(dieEls.map((die, i) => new Promise((resolve) => {
    die.style.visibility = 'hidden';
    const d = document.createElement('div');
    d.className = 'tumble';
    d.innerHTML = die.outerHTML;
    const inner = d.firstChild;
    inner.style.visibility = 'visible';
    const cs = getComputedStyle(die);
    Object.assign(inner.style, { fontSize: cs.fontSize, padding: cs.padding, borderRadius: cs.borderRadius });
    document.body.append(d);
    const D = 650, t0 = performance.now() + i * 120;
    let done = false;
    const finish = () => { if (done) return; done = true; d.remove(); die.style.visibility = ''; resolve(); };
    const frame = (now) => {
      if (done) return;
      const p = Math.min(1, Math.max(0, (now - t0) / D));
      const r = die.getBoundingClientRect(), B = centerOf(r);
      const e = 1 - Math.pow(1 - p, 3), arc = Math.sin(Math.PI * Math.min(1, p * 1.1));
      const x = start.x + (B.x - start.x) * e, y = start.y + (B.y - start.y) * e - 80 * arc;
      Object.assign(inner.style, { width: `${r.width}px`, height: `${r.height}px` });
      d.style.transform = `translate(${x - r.width / 2}px, ${y - r.height / 2}px) rotate(${(1 - e) * 720}deg) scale(${1 + 0.3 * arc})`;
      if (p < 1) requestAnimationFrame(frame); else finish();
    };
    requestAnimationFrame(frame);
    setTimeout(finish, i * 120 + D + 500); // background-tab safety net
  })));
}

// A comic-style stamp (damage numbers, SUPER EFFECTIVE!, MISS!, KO!).
function stamp(rect, html, cls, { dy = 0, dur = 1300 } = {}) {
  const s = fx(`stamp ${cls}`, { left: `${rect.left + rect.width / 2}px`, top: `${rect.top + rect.height * 0.3 + dy}px` });
  s.innerHTML = html;
  s.animate([
    { transform: 'translate(-50%,-50%) scale(2.6) rotate(-14deg)', opacity: 0 },
    { transform: 'translate(-50%,-50%) scale(.92) rotate(-8deg)', opacity: 1, offset: 0.14 },
    { transform: 'translate(-50%,-50%) scale(1.05) rotate(-8deg)', opacity: 1, offset: 0.24 },
    { transform: 'translate(-50%,-80%) scale(1) rotate(-8deg)', opacity: 1, offset: 0.75 },
    { transform: 'translate(-50%,-110%) scale(.95) rotate(-8deg)', opacity: 0 },
  ], { duration: dur, easing: 'ease-out', fill: 'forwards' });
  gone(s, dur + 20);
}

// What the last attack did, for the summary shown before a Prize card when animations are off.
let recentHits = [], recentKOs = [];
async function onHit({ from, to, n, notes }) {
  const hitMon = monById(to);
  if (hitMon && n > 0 && !notes.includes('miss')) recentHits.push({ name: hitMon.name, n });
  if (!animOn()) return;
  const target = monById(to), source = from != null ? monById(from) : null;
  const inArena = arena?.cards.get(to);
  const targetEl = inArena || document.querySelector(`[data-mon="${to}"] .top-card`);
  if (!target || !targetEl) return;
  const attEl = source && (arena?.cards.get(from) || document.querySelector(`[data-mon="${from}"] .top-card`));
  const type = source?.card.type || 'Colorless';
  const clash = (inArena && arena.cards.has(from)) || (!!attEl && attacking?.from === from);
  const a = attEl?.getBoundingClientRect(), b = targetEl.getBoundingClientRect();
  const dir = a ? Math.sign(centerOf(b).x - centerOf(a).x) || 1 : 1;

  if (clash) {
    attEl.classList.remove('charging', 'charging-mat');
    // Dash: the attacker lunges at the target (a long dash for Fighting/Colorless, a short step when firing a projectile).
    const melee = type === 'Fighting' || type === 'Colorless';
    const k = melee ? 0.7 : 0.2;
    const dx = (centerOf(b).x - centerOf(a).x) * k, dy = (centerOf(b).y - centerOf(a).y) * k;
    const holder = attEl.closest('.mon') || attEl;
    holder.style.zIndex = 20;
    attEl.animate([
      { transform: 'none' },
      { transform: `translate(${-dx * 0.15}px, ${-dy * 0.15}px) scale(.97)`, offset: 0.2 },
      { transform: `translate(${dx}px, ${dy}px) rotate(${dir * 6}deg) scale(1.08)`, offset: 0.55, easing: 'cubic-bezier(.2,.8,.3,1)' },
      { transform: 'none' },
    ], { duration: melee ? 620 : 540, easing: 'ease-in-out' }).finished.then(() => { holder.style.zIndex = ''; });
    await sleep(melee ? 300 : 160);
    if (!notes.includes('miss')) await projectile(type, attEl.getBoundingClientRect(), targetEl.getBoundingClientRect(), dir);
  }
  const rect = targetEl.getBoundingClientRect();
  if (notes.includes('miss')) {
    targetEl.animate([{ transform: 'none' }, { transform: `translateX(${dir * 26}px) rotate(${dir * 4}deg)`, offset: 0.4 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' });
    stamp(rect, esc(t('anim.miss')), 'miss');
    await sleep(900); return;
  }
  if (n === 0) {
    await impact(targetEl, 'Colorless', dir, false);
    stamp(rect, `${icon('shield')} ${esc(t('anim.blocked'))}`, 'blocked');
    await sleep(900); return;
  }
  const strong = notes.includes('weakness') || n >= 60;
  await impact(targetEl, clash ? type : null, dir, strong);
  const extra = notes.filter((x) => ['resistance', 'defender', 'poison', 'burn'].includes(x)).map((x) => t(x === 'poison' ? 'st.poisoned' : x === 'burn' ? 'st.burned' : 'note.' + x)).join(' · ');
  stamp(rect, `−${n}${extra ? `<small>${esc(extra)}</small>` : ''}`, 'dmg-stamp');
  if (notes.includes('weakness')) stamp(rect, esc(t('anim.superEffective')), 'super', { dy: rect.height * 0.42, dur: 1500 });
  const from2 = attEl ? attEl.getBoundingClientRect() : { left: rect.left + rect.width / 2, top: rect.top - 90, width: 0, height: 0 };
  if (inArena) {
    updateArenaCard(inArena, target, target.damage + n);
    await tumbleOnto(from2, [...inArena.querySelectorAll('.a-dice .die')]);
  } else {
    await tumbleDice(from2, rect, n);
  }
  await sleep(clash ? 350 : 150);
}

// Knock Out: a big stamp over the board.
function koStamp() {
  if (!animOn()) return;
  // Centred on the screen (not the board, which the sidebar pushes to the left), like the attack arena.
  stamp({ left: 0, top: innerHeight / 2, width: innerWidth, height: 0 }, esc(t('anim.ko')), 'ko-stamp', { dur: 1500 });
}

async function arenaClose() {
  if (attacking) {
    attacking = null;
    document.querySelectorAll('.charging-mat').forEach((x) => x.classList.remove('charging-mat'));
    await sleep(250);
    render();
  }
  if (!arena) return;
  const a = arena;
  await sleep(450);
  a.el.classList.remove('cut-in');
  a.el.querySelector('.arena-title')?.classList.remove('show');
  a.el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450, fill: 'forwards' });
  const moves = [...a.cards].map(([id, c]) => {
    const home = document.querySelector(`[data-mon="${id}"] .top-card`);
    return home ? moveTo(c, home.getBoundingClientRect(), 420) : Promise.resolve();
  });
  await Promise.all(moves);
  arena = null;
  a.el.remove();
  document.body.classList.remove('arena-on');
  render(); // originals reappear with their updated dice
}

// ---------------- Guided tour ----------------
// Spotlights each part of the table in turn and explains it. Runs before your first move, and from the Tutorial button.
const TOUR = [
  { id: 'welcome' },
  { id: 'active', sel: '#you-active' },
  { id: 'bench', sel: '#you-bench' },
  { id: 'hand', sel: '#hand-wrap' },
  { id: 'prizes', sel: '#you-prizes' },
  { id: 'piles', sel: '#you-piles' },
  { id: 'opp', sel: '.mat.opp' },
  { id: 'midbar', sel: '#turn-card' },
  { id: 'viewer' },
  { id: 'coach', sel: '#btn-settings' },
  { id: 'log', sel: '#log-panel' },
  { id: 'firstTurn' },
];
let tourRunning = false;
const tourDone = () => { try { return localStorage.getItem('tourDone') === '1'; } catch { return false; } };

function runTour() {
  if (tourRunning || $('#table').hidden) return Promise.resolve();
  tourRunning = true;
  return new Promise((resolve) => {
    let i = 0;
    const el = document.createElement('div');
    el.className = 'tour';
    el.innerHTML = '<div class="tour-hole"></div><div class="tour-tip"></div>';
    document.body.append(el);
    const hole = el.querySelector('.tour-hole'), tip = el.querySelector('.tour-tip');
    const finish = () => {
      try { localStorage.setItem('tourDone', '1'); } catch { /* storage unavailable */ }
      el.remove();
      window.removeEventListener('resize', show);
      tourRunning = false;
      resolve();
    };
    function show() {
      const step = TOUR[i], last = i === TOUR.length - 1;
      if (step.sel === '#log-panel') setLog(true); // the log is a floating card on the board
      const target = step.sel && document.querySelector(step.sel);
      el.classList.toggle('no-target', !target);
      tip.innerHTML = `<div class="tour-step">${i + 1} / ${TOUR.length}</div>
        <h3>${esc(t(`tour.${step.id}.t`))}</h3><div class="tour-body">${t(`tour.${step.id}.b`)}</div>
        <div class="row"><button class="ghost" data-a="skip">${esc(t('ui.skip'))}</button>
        <button data-a="back" ${i ? '' : 'disabled'}>${esc(t('ui.back'))}</button>
        <button class="primary" data-a="next">${esc(t(last ? 'ui.letsPlay' : 'ui.next'))}</button></div>`;
      tip.querySelector('[data-a="skip"]').onclick = finish;
      tip.querySelector('[data-a="back"]').onclick = () => { i--; show(); };
      tip.querySelector('[data-a="next"]').onclick = () => { if (last) finish(); else { i++; show(); } };
      if (!target) {
        hole.style.display = 'none';
        Object.assign(tip.style, { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' });
        return;
      }
      const r = target.getBoundingClientRect(), pad = 6;
      Object.assign(hole.style, { display: 'block', left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
      // Place the bubble below, above, left or right of the spotlight, whichever fits.
      tip.style.transform = 'none';
      const tw = tip.offsetWidth, th = tip.offsetHeight, m = 14, W = innerWidth, H = innerHeight;
      let left, top;
      if (r.bottom + m + th < H) { top = r.bottom + m; left = r.left + r.width / 2 - tw / 2; }
      else if (r.top - m - th > 0) { top = r.top - m - th; left = r.left + r.width / 2 - tw / 2; }
      else if (r.left - m - tw > 0) { left = r.left - m - tw; top = r.top + r.height / 2 - th / 2; }
      else { left = r.right + m; top = r.top + r.height / 2 - th / 2; }
      Object.assign(tip.style, { left: `${Math.max(10, Math.min(W - tw - 10, left))}px`, top: `${Math.max(10, Math.min(H - th - 10, top))}px` });
    }
    window.addEventListener('resize', show);
    show();
  });
}

// ---------------- Evolution ----------------
// Anime-style evolution: the Pokémon rises to centre stage, the evolution card merges into it, it turns into a
// glowing silhouette that flickers between the old and new form faster and faster, then a flash reveals the new form.
async function onEvolve({ p, mon, from, to }) {
  if (!animOn() || !$('#opt-evo').checked) return;
  const spotEl = document.querySelector(`[data-mon="${mon}"] .top-card`);
  if (!spotEl) return;
  const home = spotEl.getBoundingClientRect();
  const handCard = p === 0 ? document.querySelector(`#hand [data-uids~="${to.uid}"]`) : document.querySelector('#opp-hand .ocard:last-child img');
  const ov = document.createElement('div');
  ov.className = 'evolve-stage';
  ov.innerHTML = `<div class="ev-rays"></div><div class="ev-glow"></div>
    <div class="ev-card"><img class="ev-old" src="${from.imgLarge}" alt=""><img class="ev-new" src="${to.imgLarge}" alt=""><i class="ev-sil"></i></div>
    <div class="ev-sparkles"></div>`;
  document.body.append(ov);
  document.body.classList.add('arena-on');
  const card = ov.querySelector('.ev-card');
  const h = Math.min(innerHeight * 0.58, 460), w = h * 0.716;
  const target = { left: innerWidth / 2 - w / 2, top: innerHeight / 2 - h / 2, width: w };
  Object.assign(card.style, { left: `${home.left}px`, top: `${home.top}px`, width: `${home.width}px` });
  spotEl.style.visibility = 'hidden';
  ov.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250, fill: 'forwards' });
  await moveTo(card, target, 520);
  // The evolution card flies in from the hand and merges into the Pokémon.
  if (handCard) {
    if (p === 0) handCard.style.visibility = 'hidden';
    await fly(handCard, card, { front: p === 0 ? to.img : null });
  }
  ov.classList.add('glowing');
  // Sparkles drifting up around the card.
  const sp = ov.querySelector('.ev-sparkles');
  for (let i = 0; i < 26; i++) {
    const s = document.createElement('i');
    s.style.left = `${innerWidth / 2 + (Math.random() - 0.5) * w * 1.8}px`;
    s.style.top = `${innerHeight / 2 + (Math.random() - 0.2) * h * 0.9}px`;
    s.style.animationDelay = `${Math.random() * 1.6}s`;
    sp.append(s);
  }
  // Flicker between the two silhouettes, accelerating.
  const oldImg = card.querySelector('.ev-old'), newImg = card.querySelector('.ev-new');
  let showNew = false;
  for (const ms of [300, 260, 220, 180, 150, 120, 95, 75, 60, 50, 42, 36, 32]) {
    showNew = !showNew;
    oldImg.style.opacity = showNew ? 0 : 1;
    newImg.style.opacity = showNew ? 1 : 0;
    card.animate([{ transform: 'scale(1)' }, { transform: `scale(${showNew ? 1.06 : 0.97})` }, { transform: 'scale(1)' }], { duration: ms });
    await sleep(ms);
  }
  oldImg.style.opacity = 0;
  newImg.style.opacity = 1;
  // Flash, then the new form in full colour.
  const flash = document.createElement('div');
  flash.className = 'afx flash';
  document.body.append(flash);
  flash.animate([{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }], { duration: 520, fill: 'forwards' });
  setTimeout(() => flash.remove(), 540);
  await sleep(130);
  ov.classList.remove('glowing');
  ov.classList.add('revealed');
  card.animate([{ transform: 'scale(1.15)' }, { transform: 'scale(.97)', offset: 0.6 }, { transform: 'scale(1)' }], { duration: 480, easing: 'cubic-bezier(.3,.7,.4,1.4)' });
  stamp({ left: innerWidth / 2 - 10, top: innerHeight / 2 + h * 0.36, width: 20, height: 40 }, `${esc(to.name)}!`, 'evolve-stamp', { dur: 1500 });
  await sleep(1100);
  // Back to its spot on the mat (the engine then re-renders it as the evolved card).
  ov.querySelector('.ev-rays').style.opacity = 0;
  ov.animate([{ background: 'rgba(3,7,20,.82)' }, { background: 'rgba(3,7,20,0)' }], { duration: 420, fill: 'forwards' });
  const back = document.querySelector(`[data-mon="${mon}"] .top-card`)?.getBoundingClientRect() || home;
  await moveTo(card, back, 420);
  ov.remove();
  document.body.classList.remove('arena-on');
  const s2 = document.querySelector(`[data-mon="${mon}"] .top-card`);
  if (s2) s2.style.visibility = '';
}

// ---------------- Playing cards from the hand ----------------
// Benching: the card flies from the hand into its new Bench slot (PoryZero's turns face up on the way).
function onBench({ p, card }) {
  if (!animOn()) return;
  const from = p === 0 ? document.querySelector(`#hand [data-uids~="${card.uid}"]`) : document.querySelector('#opp-hand .ocard:last-child img');
  if (!from) return;
  arrivingCards.add(card.uid);
  if (p === 0) from.style.visibility = 'hidden';
  // Until the engine re-renders, the new Bench slot doesn't exist yet; the flight retargets as soon as it does.
  track(fly(from, () => document.querySelector(`[data-cuid="${card.uid}"]`) || from, { front: card.img, faceUp: p === 0 }).then(() => reveal(card.uid)));
}

// Your Item and Supporter cards: the card moves from your hand onto the table, right of your Active Pokémon,
// and stays there while you search or choose. When the card is done, it moves to your discard pile.
const inPlay = new Set();
let tableCard = null;
const searches = (card) => /\bsearch\b/i.test(card?.text || '');
const onTable = () => true; // every Trainer you play: Item, Supporter, Tool and Stadium
async function playOnTable(card) {
  if (!onTable(card)) return;
  inspect(null);
  tableCard?.el.remove();
  const from = document.querySelector(`#hand [data-uids~="${card.uid}"]`);
  const el = document.createElement('div');
  el.className = 'table-card';
  el.innerHTML = `<img src="${card.img}" alt="${esc(cardName(card))}" draggable="false">`;
  inspectables.set('t' + card.uid, card);
  el.dataset.inspect = 't' + card.uid;
  // Every played card sits tilted at its spot right of your Active, and stays there until it is done.
  el.classList.add('tilted');
  placeTableCard(el);
  document.body.append(el);
  tableCard = { el, card };
  inPlay.add(card.uid);
  ownFlight.add(card.uid); // flies from the table to the pile itself (onTrainerDone)
  // The flight starts from the card in your hand, then the hand is redrawn without it.
  const flight = from && animOn() ? (el.style.visibility = 'hidden', fly(from, el, { front: card.img, faceUp: true })) : null;
  render(); // the card leaves the hand now, and is not in the discard pile yet
  if (flight) { await Promise.race([flight, sleep(900)]); el.style.visibility = ''; }
}
// One fixed spot for every played card: right of your Active, level with its top.
// The info panel of a pick on the board sits above this spot, in the opponent's half, so it never moves the card.
function tableSpot() {
  const act = document.querySelector('#you-active');
  const r = act?.getBoundingClientRect();
  if (!r) return null;
  const img = act.querySelector('img');
  const h = img ? img.getBoundingClientRect().height : r.height;
  // The card on the table is the size of a card in your hand.
  const handImg = document.querySelector('#hand img');
  const ch = handImg?.offsetHeight || h; // offsetHeight: not scaled up by a hover
  const ar = (act.querySelector('.top-card') || img || act).getBoundingClientRect();
  const cw = ch * 63 / 88;
  return { left: Math.round(Math.min(innerWidth - cw - 8, ar.right + 24 + 240 + 16)), top: Math.round(ar.top), w: cw, h: ch };
}
function placeTableCard(el) {
  const s = tableSpot();
  if (!s) return;
  el.style.height = `${s.h}px`;
  el.style.left = `${s.left}px`;
  el.style.top = `${s.top}px`;
}
addEventListener('resize', () => tableCard && placeTableCard(tableCard.el));
async function onTrainerDone({ p, card }) {
  if (p !== 0 || !tableCard || tableCard.card.uid !== card.uid) return;
  const { el } = tableCard;
  const me = game?.players[view];
  // An Item or Supporter first shows what it did (the Energy moved, the found cards fly to the hand,
  // the deck shuffles), and only then goes to the discard pile. It stays out of the pile until then.
  if (me?.discard.includes(card) && animOn()) {
    render();
    await Promise.race([Promise.all([...pendingAnims, drawChain, sleep(350)]), sleep(5000)]);
  }
  tableCard = null;
  inPlay.delete(card.uid);
  // Where the card ends up: the discard pile (Items, Supporters), the Stadium spot, or the Pokémon holding the Tool.
  const holder = me && [me.active, ...me.bench].find((m) => m?.tools?.some((x) => x.card.uid === card.uid));
  const pile = me?.discard.includes(card) ? document.querySelector('#you-piles [data-pile="discard"]')
    : game?.stadium?.card === card ? document.querySelector('#stadium')
    : holder ? document.querySelector(`[data-mon="${holder.id}"]`) : null;
  if (pile && !pile.hidden && animOn()) {
    el.style.visibility = 'hidden';
    await Promise.race([fly(el, pile, { front: card.img, faceUp: true }), sleep(900)]);
  }
  render();
  el.remove();
}
function clearTable() { tableCard?.el.remove(); tableCard = null; inPlay.clear(); }

// PoryZero's Trainer cards: the card flips face up at centre stage with what it does, then goes to the discard pile.
async function onTrainer({ p, card, label }) {
  if (p === 0) return playOnTable(card);
  if (p !== 1 || !animOn() || !$('#opt-oppcard').checked) return;
  ownFlight.add(card.uid); // flies from the stage to the pile itself
  inspect(null);
  const from = document.querySelector('#opp-hand .ocard:last-child img');
  const k = card.stadium || card.tkind;
  const ov = document.createElement('div');
  ov.className = 'trainer-stage';
  ov.innerHTML = `<div class="ts-row"><div class="ts-slot"><img src="${card.imgLarge || card.img}" alt=""></div>
    <div class="ts-text"><small>${icon(card.stadium ? 'landmark' : 'backpack')} ${esc(t('ui.oppTrainer', { P: { $pl: 1 } }))}</small>
      <b>${esc(cardName(card))}</b>${label.params?.m ? `<em>${icon('arrow-right')} ${esc(label.params.m)}</em>` : ''}<p>${esc(t('tr.' + k + '.what'))}</p></div></div>`;
  document.body.append(ov);
  const slot = ov.querySelector('.ts-slot');
  ov.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, fill: 'forwards' });
  if (from) await fly(from, slot, { front: card.img });
  slot.classList.add('shown');
  ov.classList.add('revealed');
  // Stay long enough to read; a click moves on sooner.
  await Promise.race([sleep(2600), new Promise((r) => ov.addEventListener('pointerdown', r, { once: true }))]);
  const pile = document.querySelector('#opp-piles [data-pile="discard"]');
  ov.classList.add('leaving');
  if (pile && !card.stadium && !['plusPower', 'defender'].includes(card.tkind)) {
    slot.style.visibility = 'hidden';
    const done = fly(slot, pile, { front: card.img, faceUp: true });
    ov.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' });
    await done;
  } else {
    // A hidden page pauses animations, so never wait on one forever (the game would stop until you come back).
    const fade = ov.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' });
    await Promise.race([fade.finished, sleep(450)]);
  }
  ov.remove();
}

// ---------------- Attaching cards ----------------
// Card animations still playing; PoryZero waits for them before its next move so a re-render can't cut them off.
const pendingAnims = new Set();
const track = (promise) => { pendingAnims.add(promise); promise.finally(() => pendingAnims.delete(promise)); return promise; };

async function onAttach({ p, mon, card }) {
  if (!animOn()) return;
  const dropped = p === 0 && lastDrop && Date.now() - lastDrop.at < 1500 ? lastDrop.rect : null;
  lastDrop = null;
  const handCard = p === 0 ? document.querySelector(`#hand [data-uids~="${card.uid}"]`) : document.querySelector('#opp-hand .ocard:last-child img');
  // A card you just dragged starts its flight where you released it, not back in the hand.
  const from = dropped ? { getBoundingClientRect: () => dropped } : handCard;
  const monEl = document.querySelector(`[data-mon="${mon}"]`);
  if (!from || !monEl) return;
  arrivingCards.add(card.uid);
  if (p === 0 && handCard) handCard.style.visibility = 'hidden';
  // Phase 1: fly to just past the Pokémon on the side where the tucked strip shows (below on your side,
  // above on PoryZero's), so the flying card never covers the Pokémon.
  const dir = p === 0 ? 1 : -1;
  const approach = 0; // nothing tucked under the Pokémon now: the card lands on it
  const tucked = () => document.querySelector(`[data-cuid="${card.uid}"]`);
  track(fly(from, () => tucked() || monEl.querySelector('.top-card'), { front: card.img, offsetY: approach }).then(() => {
    // Phase 2: hand over to the real tucked card, which sits behind the Pokémon: the Pokémon lifts a little,
    // the card slides in underneath, then the Pokémon settles back and closes over it.
    const tk = tucked();
    const top = document.querySelector(`[data-mon="${mon}"] .top-card`);
    reveal(card.uid);
    if (!tk) return;
    const base = getComputedStyle(tk).transform;
    const baseT = base === 'none' ? '' : base;
    tk.animate([
      { transform: `${baseT} translateY(${approach}px)`, offset: 0 },
      { transform: `${baseT} translateY(${approach * 0.35}px)`, offset: 0.45, easing: 'cubic-bezier(.3,.6,.3,1)' },
      { transform: baseT || 'none', offset: 1 },
    ], { duration: 520, easing: 'cubic-bezier(.4,0,.2,1)' });
    top?.animate([
      { transform: 'none' },
      { transform: `translateY(${-dir * 7}px) rotate(${dir * -1.2}deg)`, offset: 0.35, easing: 'ease-out' },
      { transform: `translateY(${-dir * 7}px) rotate(${dir * -1.2}deg)`, offset: 0.6, easing: 'ease-in' },
      { transform: `translateY(${dir * 1.5}px)`, offset: 0.88 },
      { transform: 'none' },
    ], { duration: 560 });
    return sleep(580);
  }));
  await sleep(80); // let the flight start from the hand before the hand re-renders
}

// ---------------- Decision engine (Settings) ----------------
// The server owns the engine choice and the local model process; the page polls its state.
let engine = null;
let enginePoll = null;
const GB = (b) => (b / 1e9).toFixed(1);

function engineLabel(e = engine) {
  if (!e) return '…';
  if (e.engine === 'cpu') return t('eng.badge.cpu');
  if (e.engine === 'pory') return t('eng.badge.pory');
  const m = e.models.find((x) => x.id === e.model);
  if (e.local.status === 'ready') return t('eng.badge.local', { m: m?.name });
  return t('eng.badge.loading', { m: m?.name, s: engineStatusText(e) });
}

function engineStatusText(e = engine) {
  const L = e.local;
  if (L.status === 'downloading' && L.totalBytes) return t('eng.status.downloading', { p: `${Math.min(100, Math.round((100 * L.downloadedBytes) / L.totalBytes))}%` });
  if (L.status === 'downloading') return t('eng.status.downloading', { p: `${GB(L.downloadedBytes)} GB` });
  return t('eng.status.' + L.status, { e: L.error });
}

function applyEngine(e) {
  engine = e;
  // PoryZero uses the model only once it is ready; until then the CPU engine plays.
  // PoryZero (the search player) runs in the browser and is picked in makeAIController. The local models are off for now.
  const usable = false;
  aiConfig.engine = usable ? 'model' : 'cpu';
  $('#engine-badge').textContent = engineLabel(e);
  $('#engine-badge').classList.toggle('busy', e.engine === 'local' && e.local.status !== 'ready');
  const m = e.models.find((x) => x.id === e.model);
  const host = $('#start-engine');
  if (!host.querySelector('#start-engine-change')) {
    host.innerHTML = '<small></small><span><b></b> <button class="linkish" id="start-engine-change"></button></span>';
    $('#start-engine-change').onclick = () => openSettings('engine');
  }
  host.querySelector('small').textContent = t('ui.engineLabel');
  host.querySelector('b').textContent = engineLabel(e);
  $('#start-engine-change').textContent = t('ui.change');
  if (!$('#settings').hidden) renderEngineBox();
  const busy = e.engine === 'local' && ['installing', 'downloading', 'starting'].includes(e.local.status);
  clearTimeout(enginePoll);
  enginePoll = setTimeout(refreshEngine, busy || !$('#settings').hidden ? 1500 : 15000);
}

async function refreshEngine() {
  try { applyEngine(await (await api('/api/engine')).json()); }
  catch { clearTimeout(enginePoll); enginePoll = setTimeout(refreshEngine, 5000); }
}

// A game is in play: the decision engine is locked until it ends.
const gameInPlay = () => !!game && !game.winner && $('#start').hidden;

async function setEngine(body) {
  if (gameInPlay()) return;
  const r = await api('/api/engine', { method: 'POST', body });
  applyEngine(await r.json());
}

// The engine section of Settings: one engine picked from three words, and only that engine's details below it
// (its key, or the local models as a plain list). Re-rendered while Settings is open (download progress), so a key
// being typed survives, and nothing is redrawn when nothing changed.
let engineBoxHtml = '';
function renderEngineBox() {
  if (!engine) return;
  const e = engine;
  // The local models are off for now. CPU and PoryZero run in the browser, so they work offline and on the web.
  const locked = gameInPlay();
  const off = (id) => id === 'local' || (locked && id !== e.engine);
  const split = (s) => { const m = s.match(/^(.*?)\s*[（(](.*)[)）]\s*$/); return m ? [m[1], m[2]] : [s, '']; }; // "CPU (built in)" → name, note
  const tabs = ['cpu', 'pory', 'local'].map((id) => {
    const [name, printed] = split(t(`eng.${id}.t`));
    const note = webOnly && id === 'local' ? t('eng.web.tab') : printed;
    const on = e.engine === id;
    return `<label class="eng-tab${on ? ' on' : ''}${off(id) ? ' off' : ''}"><input type="radio" name="engine" value="${id}" ${on ? 'checked' : ''} ${off(id) ? 'disabled' : ''}>
      <b>${esc(name)}</b>${note ? `<small>${esc(note)}</small>` : ''}</label>`;
  }).join('');
  const desc = t(e.engine !== 'cpu' ? `eng.${e.engine}.d` : inApp ? 'eng.cpu.dApp' : webOnly ? 'eng.cpu.dWeb' : 'eng.cpu.d');
  const notes = [
    e.engine === 'local' && aiConfig.engine === 'cpu' && t('eng.fallbackNote', { m: engineLabel(e) }),
  ].filter(Boolean).map((n) => `<p class="eng-warn">${esc(n)}</p>`).join('');

  let body = '';
  if (e.engine === 'local') {
    const rows = e.models.map((m) => {
      const active = e.model === m.id;
      const running = e.local.model === m.id;
      const busy = running && ['downloading', 'starting', 'installing'].includes(e.local.status);
      const pctDone = e.local.status === 'starting' ? 100 : running && e.local.totalBytes ? Math.min(100, (100 * e.local.downloadedBytes) / e.local.totalBytes) : 0;
      const status = running ? engineStatusText(e) : t(m.installed ? 'eng.installed' : 'eng.notInstalled');
      const inUse = active && running;
      const side = inUse
        ? `<span class="m-state${e.local.status === 'ready' ? ' ok' : ''}">${esc(e.local.status === 'ready' ? t('eng.active') : status)}</span>`
        : `<button type="button" class="m-act" data-model="${m.id}">${esc(t(m.installed ? 'eng.use' : 'eng.download'))}</button>`;
      const meta = [
        m.accuracy && t('eng.acc', { a: `${Math.round(m.accuracy * 100)}%` }),
        t('eng.speed.' + m.speed),
        m.size && `${GB(m.size)} GB`,
        !inUse && status,
      ].filter(Boolean).map(esc).join(' · ');
      return `<li class="m-row${inUse ? ' on' : ''}">
        <div class="m-head"><b>${esc(m.name)}</b>${m.recommended ? `<em>${esc(t('eng.recommended'))}</em>` : ''}<span class="m-meta">${meta}</span></div>
        <div class="m-side">${side}</div>
        <p>${esc(t('model.' + m.id))}</p>
        ${busy ? `<div class="m-bar"><i style="width:${pctDone}%"></i></div>` : ''}
        ${running && e.local.status === 'error' ? `<p class="m-err">${esc(e.local.error)}</p>` : ''}
      </li>`;
    }).join('');
    body = `<ul class="m-list">${rows}</ul>${e.local.model ? `<button type="button" class="textlink m-stop" id="local-stop">${esc(t('eng.stop'))}</button>` : ''}`;
  }

  if (webOnly && e.engine === 'local') {
    body = `<p class="eng-mac">${esc(t('eng.web.note'))}</p>
      <a class="eng-mac-link" href="${MAC_DOWNLOAD}" target="_top">${esc(t('eng.web.download'))}</a>`;
  }
  const html = `<div class="eng-tabs" role="radiogroup" aria-labelledby="eng-title">${tabs}</div>
    <p class="eng-desc">${esc(desc)}</p>${locked ? '<p class="eng-warn">The engine cannot be changed during a game. Finish or leave the game first.</p>' : ''}${notes}${body}`;
  if (html === engineBoxHtml) return;
  engineBoxHtml = html;
  const box = $('#engine-box');
  const focusedEngine = document.activeElement?.name === 'engine' && document.activeElement.value;
  box.innerHTML = html;
  if (focusedEngine) box.querySelector(`input[name="engine"][value="${focusedEngine}"]`)?.focus();
  if (locked) box.querySelectorAll('input, button, select').forEach((x) => { x.disabled = true; });

  box.querySelectorAll('input[name="engine"]').forEach((r) => (r.onchange = () => setEngine({ engine: r.value })));
  box.querySelectorAll('[data-model]').forEach((b) => (b.onclick = () => setEngine({ engine: 'local', model: b.dataset.model })));
  const stop = $('#local-stop');
  if (stop) stop.onclick = () => api('/api/engine/stop', { method: 'POST' }).then((r) => r.json()).then(applyEngine);
}


// Menu has two tabs: Settings and Decision engine.
function setMenuTab(tab) {
  $('#settings .dialog').dataset.mtab = tab;
  document.querySelectorAll('.menu-tabs [data-mtab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.mtab === tab)));
  if (tab === 'admin') renderAdminBox();
}
// The Admin tab shows only for an admin account. The server also refuses the admin routes for anyone else.
function showAdminTab() {
  $('#mtab-admin').hidden = me?.role !== 'admin';
  document.body.classList.toggle('is-admin', me?.role === 'admin');
}
// The Admin tab: invite codes, players, and the picture download.
// Admin tab: "General" (decision engine, pictures) and "Users" (invite codes, players).
let adminSub = 'general';
function setAdminSub(sub) {
  adminSub = sub;
  $('#admin-general').hidden = sub !== 'general';
  $('#admin-users').hidden = sub !== 'users';
  document.querySelectorAll('[data-asub]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.asub === sub)));
}
document.querySelectorAll('[data-asub]').forEach((b) => (b.onclick = () => setAdminSub(b.dataset.asub)));
async function renderAdminBox() {
  if (me?.role !== 'admin') { $('#admin-users-box').innerHTML = ''; return; }
  setAdminSub(adminSub);
  const [invites, users] = await Promise.all([
    fetch('/api/admin/invites').then((r) => r.json()),
    fetch('/api/admin/users').then((r) => r.json()),
  ]);
  const day = (x) => (x ? new Date(x).toLocaleDateString() : '');
  $('#admin-users-box').innerHTML = '<div class="adm-box"><h4>Invite codes</h4><p class="imp-help">Send a code to a friend. Each code works once.</p>'
    + '<div class="row adm-new"><input id="adm-note" maxlength="20" placeholder="Who is it for? (optional)"><button class="primary" id="adm-make">Make a code</button></div>'
    + '<table class="adm-table"><tr><th>Code</th><th>For</th><th>Made</th><th>Used by</th></tr>'
    + invites.map((i) => '<tr><td><code>' + esc(i.code) + '</code></td><td>' + esc(i.note || '') + '</td><td>' + day(i.created) + '</td><td>' + (i.used_by ? esc(i.used_by) : '<i>not yet</i>') + '</td></tr>').join('')
    + '</table></div><div class="adm-box"><h4>Players</h4><table class="adm-table"><tr><th>Name</th><th>Email</th><th>Role</th><th>Joined</th></tr>'
    + users.map((u) => '<tr><td>' + esc(u.name) + '</td><td>' + esc(u.email) + '</td><td>' + esc(u.role) + '</td><td>' + day(u.created) + '</td></tr>').join('')
    + '</table></div>';
  $('#adm-make').onclick = async () => {
    await fetch('/api/admin/invites', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ note: $('#adm-note').value }) });
    renderAdminBox();
  };
}
document.querySelectorAll('.menu-tabs [data-mtab]').forEach((b) => (b.onclick = () => setMenuTab(b.dataset.mtab)));
function openSettings(tab) {
  showAdminTab();
  setMenuTab(tab === 'engine' ? 'admin' : 'settings');
  $('#btn-new').hidden = !game || $('#table').hidden; // only during a game
  $('#btn-logout').hidden = !me;
  if ($('#settings').hidden) settingsFrom = document.activeElement;
  $('#settings').hidden = false;
  $('#settings .dialog').focus();
  engineBoxHtml = '';
  renderEngineBox();
  refreshEngine();
}

// ---------------- Drag and drop from the hand ----------------
// Picking up a hand card highlights only where it can legally go (from the current list of legal moves);
// dropping it there makes that move, exactly like clicking the move's button.
let drag = null;
// At the start of the game: the cards you may drag, and where they go. { cards, zones: [{ el: () => Element, drop(card) }] }
let dragPick = null;

function dropZones(card) {
  const acts = decision.actions.filter((a) => a.card && a.card.name === card.name && a.card.kind === card.kind);
  const zones = new Map();
  const add = (el, a) => { if (!el) return; if (!zones.has(el)) zones.set(el, []); zones.get(el).push(a); };
  for (const a of acts) {
    if (a.target) {
      const el = document.querySelector(`[data-mon="${a.target.id}"]`);
      if (el && a.kind === 'energy' && isOffType(a)) el.classList.add('drop-weak');
      add(el, a);
    }
    else if (a.kind === 'bench') add($('#you-bench'), a);
    else if (a.tkind === 'plusPower') add(document.querySelector('#you-active .mon'), a);
    else add(playZone(card), a);
  }
  return [...zones].map(([el, actions]) => ({ el, actions }));
}

function playZone(card) {
  let z = $('#play-zone');
  if (!z) {
    z = document.createElement('div');
    z.id = 'play-zone';
    $('#board').append(z);
  }
  z.innerHTML = `${icon('circle-plus')} ${esc(t('drag.play', { c: { $card: card } }))}`;
  z.hidden = false;
  return z;
}

function startDrag(e) {
  const { el, card } = drag;
  drag.started = true;
  drag.zones = drag.pick ? dragPick.zones.map((z) => ({ el: z.el(), actions: [], pickZone: z })).filter((z) => z.el) : dropZones(card);
  inspect(null);
  document.body.classList.add('dragging');
  el.classList.add('drag-src');
  drag.zones.forEach((z) => z.el.classList.add('drop-ok'));
  const g = document.createElement('div');
  g.className = 'drag-ghost' + (drag.zones.length ? '' : ' no');
  const why = drag.zones.length ? '' : `<div class="why">${icon('lightbulb')} ${esc(t(...whyNot(card, game.players[view])))}</div>`;
  g.innerHTML = `<img src="${card.img}" alt="">${why}`;
  document.body.append(g);
  drag.ghost = g;
  moveDrag(e);
  // Pick-up: start exactly where the card sits in the fan (its rotation and hover scale), then ease to the pointer.
  const src = el.querySelector('img').getBoundingClientRect();
  const dx = src.left + src.width / 2 - e.clientX, dy = src.top + src.height / 2 - e.clientY;
  const gw = g.offsetWidth, gh = g.offsetHeight;
  const rot0 = parseFloat(el.style.getPropertyValue('--rot')) || 0;
  // The ghost's resting transform is translate(-50%, -60%): convert the card centre into that frame.
  const ox = dx, oy = dy + gh * 0.1;
  g.animate([
    { transform: `translate3d(${e.clientX}px, ${e.clientY}px, 0) translate(calc(-50% + ${ox}px), calc(-60% + ${oy}px)) rotate(${rot0}deg) scale(${src.width / gw})` },
    { transform: `translate3d(${e.clientX}px, ${e.clientY}px, 0) translate(-50%, -60%) rotate(-5deg) scale(1.08)` },
  ], { duration: 180, easing: 'cubic-bezier(.2,.7,.3,1)' });
}

function moveDrag(e) {
  const g = drag.ghost;
  g.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0) translate(-50%, -60%) rotate(-5deg) scale(1.08)`; // compositor only
  const hit = document.elementFromPoint(e.clientX, e.clientY);
  const zone = hit && drag.zones.find((z) => z.el.contains(hit));
  drag.zones.forEach((z) => z.el.classList.toggle('drop-hover', z === zone));
  drag.over = zone || null;
}

// Where the last dropped card was released, so an attach flight can start from there instead of the hand.
let lastDrop = null;

// The pointer position the ghost was last moved to (set inline by moveDrag).
function ghostXY(g) { const m = /translate3d\((-?[\d.]+)px, (-?[\d.]+)px/.exec(g.style.transform || ''); return m ? [+m[1], +m[2]] : [0, 0]; }

function endDrag(cancel = false) {
  const d = drag;
  drag = null;
  if (!d?.started) return;
  lastDragAt = Date.now();
  document.body.classList.remove('dragging');
  d.zones.forEach((z) => z.el.classList.remove('drop-ok', 'drop-hover', 'drop-weak'));
  const pz = $('#play-zone');
  const g = d.ghost;
  const placed = !cancel && d.over && (decision || d.pick);
  if (!placed) {
    // Glide back to its place in the fan.
    const home = d.el.querySelector('img').getBoundingClientRect();
    const r = g.getBoundingClientRect();
    const rot = parseFloat(d.el.style.getPropertyValue('--rot')) || 0;
    const tx = home.left + home.width / 2 - (r.left + r.width / 2), ty = home.top + home.height / 2 - (r.top + r.height / 2);
    const [X, Y] = ghostXY(g);
    g.animate([
      { transform: `translate3d(${X}px, ${Y}px, 0) translate(-50%, -60%) rotate(-5deg) scale(1.08)` },
      { transform: `translate3d(${X + tx}px, ${Y + ty}px, 0) translate(-50%, -60%) rotate(${rot}deg) scale(${home.width / g.offsetWidth})` },
    ], { duration: 220, easing: 'cubic-bezier(.3,.6,.3,1)', fill: 'forwards' });
    setTimeout(() => { g.remove(); d.el.classList.remove('drag-src'); if (pz) pz.hidden = true; }, 220);
    return;
  }
  const acts = d.over.actions;
  const attaches = acts.length === 1 && (acts[0].kind === 'energy' || acts[0].tkind === 'plusPower' || acts[0].tkind === 'defender');
  if (attaches) {
    lastDrop = { rect: g.querySelector('img').getBoundingClientRect(), at: Date.now() };
    g.remove();
  } else {
    // Settle into the drop zone and fade.
    const z = d.over.el.getBoundingClientRect(), r = g.getBoundingClientRect();
    const tx = z.left + z.width / 2 - (r.left + r.width / 2), ty = z.top + z.height / 2 - (r.top + r.height / 2);
    const [X, Y] = ghostXY(g);
    g.animate([
      { transform: `translate3d(${X}px, ${Y}px, 0) translate(-50%, -60%) rotate(-5deg) scale(1.08)`, opacity: 1 },
      { transform: `translate3d(${X + tx}px, ${Y + ty}px, 0) translate(-50%, -60%) rotate(0deg) scale(.85)`, opacity: 0 },
    ], { duration: 200, easing: 'ease-in', fill: 'forwards' });
    setTimeout(() => g.remove(), 200);
  }
  d.el.classList.remove('drag-src');
  if (pz) pz.hidden = true;
  if (d.pick) { d.over.pickZone.drop(d.card); return; }
  if (acts.length === 1) decision.pick(acts[0]);
  else chooseFromMenu(acts, d.lastX, d.lastY); // e.g. Energy Removal on a Pokémon with two Energy types
}

function chooseFromMenu(actions, x, y) {
  const m = document.createElement('div');
  m.className = 'drop-menu';
  m.innerHTML = `<div class="dm-title">${esc(t('drag.choose'))}</div>` +
    actions.map((a, i) => `<button data-i="${i}">${esc(t(a.label.key, a.label.params))}</button>`).join('');
  Object.assign(m.style, { left: `${Math.min(x, innerWidth - 280)}px`, top: `${Math.min(y, innerHeight - 60 - 40 * actions.length)}px` });
  document.body.append(m);
  const close = () => { m.remove(); document.removeEventListener('pointerdown', outside, true); };
  const outside = (ev) => { if (!m.contains(ev.target)) close(); };
  setTimeout(() => document.addEventListener('pointerdown', outside, true));
  m.querySelectorAll('button').forEach((b) => (b.onclick = () => { close(); decision?.pick(actions[Number(b.dataset.i)]); }));
}

document.addEventListener('pointerdown', (e) => {
  const el = e.target.closest('#hand .hcard');
  if (!el || (!decision && !dragPick) || e.button !== 0) return;
  if (!decision) { // the opening picks: only the lit cards can be dragged
    const rep = inspectables.get('c' + el.dataset.card);
    const card = rep && dragPick.cards.find((c) => sameCard(c, rep));
    if (!card) return;
    e.preventDefault();
    drag = { el, card, pick: true, x0: e.clientX, y0: e.clientY, started: false };
    return;
  }
  const card = actCardFor(inspectables.get('c' + el.dataset.card));
  if (!card) return;
  e.preventDefault();
  drag = { el, card, x0: e.clientX, y0: e.clientY, started: false };
});
document.addEventListener('pointermove', (e) => {
  if (!drag) return;
  drag.lastX = e.clientX; drag.lastY = e.clientY;
  if (!drag.started && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 6) startDrag(e);
  else if (drag.started) moveDrag(e);
});
document.addEventListener('pointerup', () => endDrag());
document.addEventListener('pointercancel', () => endDrag(true));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') endDrag(true); });

// ---------------- Coin flips ----------------
// Heads: Mega Rayquaza. Tails: the Poké Ball coin back.
const coinFace = (side) => (side === 'h'
  ? '<div class="face heads"><img src="/img/coin-heads.png" alt="" draggable="false"></div>'
  : '<div class="face tails"><img src="/img/coin-tails.png" alt="" draggable="false"></div>');

// A coin built in CSS 3D: two faces and a ridged rim made of thin segments arranged in a circle.
const RIM_SEGMENTS = 36;
const coin3d = () => `<div class="coin-shadow"></div><div class="coin-toss"><div class="coin3d">
  ${coinFace('h')}${coinFace('t')}
  <div class="rim">${Array.from({ length: RIM_SEGMENTS }, (_, i) => `<span style="--a:${(360 / RIM_SEGMENTS) * i}deg"></span>`).join('')}</div>
</div></div>`;

// The coin stage: a dark vignette with a big 3D coin resting on a felt spot. Calling heads/tails and the toss
// itself use the same stage, so after you call, the very same coin is tossed.
let callStage = null; // stage element kept open between the call and the first toss

const miniFace = (side) => `<span class="mini-face ${side}">${coinFace(side)}</span>`;

function stageShell(title, sub) {
  const el = document.createElement('div');
  el.className = 'overlay coin-ov stage';
  el.innerHTML = `<div class="coin-stage">
    <div class="cs-title">${icon('coins')} <span>${esc(title)}</span></div>
    <div class="cs-sub">${esc(sub)}</div>
    <div class="cs-row">
      <div class="cs-side h"></div>
      <div class="coin-scene"><div class="rays"></div><div class="felt"></div>${coin3d()}</div>
      <div class="cs-side t"></div>
    </div>
    <div class="coin-result">&nbsp;</div>
    <div class="coin-tally"></div>
    <button class="cs-continue" hidden>${esc(t('ui.continue'))}</button>
  </div>`;
  document.body.append(el);
  return el;
}

// Several coins for one attack (why 'multi', params i of n): one stage for all of them. Each toss is quicker than
// the one before (x0.7), the tally counts Heads and Tails, and only the last coin waits (or a click) before closing.
let coinRun = null; // { el, heads, tails, closer }
function showCoin(ctx) {
  if (!$('#opt-anim').checked) { callStage?.remove(); callStage = null; return Promise.resolve(); }
  const multi = ctx.why === 'multi' && (ctx.params?.n || 1) > 1;
  const i = ctx.params?.i || 1, n = ctx.params?.n || 1;
  if (coinRun) clearTimeout(coinRun.closer);
  if (!multi || i === 1) { if (coinRun?.el?.isConnected && coinRun.el !== callStage) coinRun.el.remove(); coinRun = multi ? { heads: 0, tails: 0 } : null; }
  return new Promise((resolve) => {
    const title = t('coin.why.' + ctx.why, ctx.params);
    const sub = ctx.why === 'first' ? t(ctx.params.caller != null && ctx.params.caller !== view ? 'ui.oppCalled' : 'ui.youCalled', { c: ctx.params.call }) : t('ui.coinSub');
    if (callStage === waitEl) waitEl = null; // the waiting stage becomes the toss
    let el = callStage || (multi && i > 1 && coinRun?.el?.isConnected ? coinRun.el : null);
    callStage = null;
    if (multi) coinRun.el = el || null;
    if (el) {
      el.classList.remove('landed', 'is-h', 'is-t', 'closing');
      const r0 = el.querySelector('.coin-result');
      r0.classList.remove('h', 't');
      r0.innerHTML = '&nbsp;';
      el.querySelector('.cs-continue').hidden = true;
      el.querySelector('.cs-title span').textContent = title;
      el.querySelector('.cs-sub').textContent = sub;
      el.classList.remove('calling');
    } else el = stageShell(title, sub);
    if (multi) coinRun.el = el;
    const side = (o, cls, label) => (o
      ? `${miniFace(cls)}<div class="cs-label">${esc(label)}</div><div class="cs-out">${esc(t(o.key, o.params))}</div>`
      : `${miniFace(cls)}<div class="cs-label">${esc(label)}</div>`);
    el.querySelector('.cs-side.h').innerHTML = side(ctx.heads, 'h', t('ui.heads'));
    el.querySelector('.cs-side.t').innerHTML = side(ctx.tails, 't', t('ui.tails'));
    el.querySelectorAll('.cs-side').forEach((s) => s.classList.remove('win', 'lose', 'pick'));
    el.classList.toggle('no-sides', ctx.why === 'first'); // who goes first: just flip the coin
    const btn = el.querySelector('.cs-continue');
    let done = false;
    const finish = () => { if (done) return; done = true; el.classList.add('closing'); setTimeout(() => el.remove(), 220); resolve(); };

    // Toss: up and down under gravity, tumbling end over end, then a small bounce and wobble on landing.
    const end = 360 * 6 + (ctx.h ? 0 : 180);
    const height = el.querySelector('.coin-scene').offsetHeight * 0.9;
    const T = multi ? Math.max(160, Math.round(1500 * 0.7 ** (i - 1))) : 1500;
    const coinEl = el.querySelector('.coin3d');
    coinEl.getAnimations().forEach((a) => a.cancel());
    coinEl.classList.add('spinning');
    el.querySelector('.coin-toss').animate([
      { transform: 'translateY(0)', easing: 'cubic-bezier(.2,.65,.45,1)' },
      { transform: `translateY(${-height}px)`, offset: 0.45, easing: 'cubic-bezier(.55,0,.8,.35)' },
      { transform: 'translateY(0)', offset: 0.86, easing: 'ease-out' },
      { transform: `translateY(${-height * 0.08}px)`, offset: 0.93, easing: 'ease-in' },
      { transform: 'translateY(0)' },
    ], { duration: T, fill: 'forwards' });
    coinEl.animate([
      { transform: 'rotateY(18deg) rotateX(0deg)', easing: 'cubic-bezier(.25,.6,.5,1)' },
      { transform: `rotateY(4deg) rotateX(${end - 8}deg)`, offset: 0.86 },
      { transform: `rotateY(-3deg) rotateX(${end + 6}deg)`, offset: 0.93 },
      { transform: `rotateY(0deg) rotateX(${end}deg)` },
    ], { duration: T, fill: 'forwards' });
    el.querySelector('.coin-shadow').animate([
      { transform: 'translateX(-50%) scale(1)', opacity: 0.55 },
      { transform: 'translateX(-50%) scale(.4)', opacity: 0.15, offset: 0.45 },
      { transform: 'translateX(-50%) scale(1)', opacity: 0.55, offset: 0.86 },
      { transform: 'translateX(-50%) scale(.9)', opacity: 0.45, offset: 0.93 },
      { transform: 'translateX(-50%) scale(1)', opacity: 0.55 },
    ], { duration: T, fill: 'forwards' });
    setTimeout(() => coinEl.classList.remove('spinning'), T * 0.86);
    setTimeout(() => {
      el.classList.add('landed', ctx.h ? 'is-h' : 'is-t');
      const res = el.querySelector('.coin-result');
      res.textContent = t('ui.result', { h: t(ctx.h ? 'ui.heads' : 'ui.tails') });
      res.classList.add(ctx.h ? 'h' : 't');
      el.querySelector(`.cs-side.${ctx.h ? 'h' : 't'}`).classList.add('win');
      el.querySelector(`.cs-side.${ctx.h ? 't' : 'h'}`).classList.add('lose');
      if (multi) {
        if (ctx.h) coinRun.heads++; else coinRun.tails++;
        el.querySelector('.coin-tally').innerHTML = `<b class="tl-h">Heads ${coinRun.heads}</b> · <b class="tl-t">Tails ${coinRun.tails}</b>`;
        if (i < n) {
          // Next coin right away. If the attack stops early (a Tails ends it), the stage closes by itself.
          const run = coinRun;
          run.closer = setTimeout(() => { if (coinRun === run) { coinRun = null; el.classList.add('closing'); setTimeout(() => el.remove(), 220); } }, 1500);
          setTimeout(() => { done = true; resolve(); }, Math.max(90, Math.round(T * 0.25)));
          return;
        }
        coinRun = null;
      } else if (ctx.why === 'multi') el.querySelector('.coin-tally').textContent = t('ui.headsSoFar', { n: ctx.params.so + (ctx.h ? 1 : 0) });
      btn.hidden = false;
      btn.onclick = finish;
      el.onclick = (e) => { if (e.target === el) finish(); };
      setTimeout(finish, multi ? 1800 : 2400);
    }, Math.round(T * 1.03));
  });
}

// Before the game: call heads or tails on the same stage (H / T keys work too).
function callCoinStage() {
  closeWait();
  return new Promise((resolve) => {
    // Just the coin, with Heads and Tails as two buttons under it (no faces at the sides).
    const el = stageShell(t('ui.callIt'), t('ui.callText'));
    el.classList.add('calling', 'no-sides');
    const row = document.createElement('div');
    row.className = 'cs-choice';
    el.querySelector('.cs-row').after(row);
    const pick = (call) => {
      if (!el.isConnected || !el.classList.contains('calling')) return;
      document.removeEventListener('keydown', onKey);
      row.remove();
      el.classList.remove('calling');
      callStage = el;
      resolve(call);
    };
    const onKey = (e) => { if (document.body.dataset.view !== 'play') return; if (e.key === 'h' || e.key === 'H') pick('heads'); if (e.key === 't' || e.key === 'T') pick('tails'); };
    document.addEventListener('keydown', onKey);
    for (const [call, label, key] of [['heads', t('ui.heads'), 'H'], ['tails', t('ui.tails'), 'T']]) {
      const b = document.createElement('button');
      b.className = 'call-btn yn';
      b.dataset.call = call;
      b.innerHTML = `<span class="cs-label">${esc(label)}</span><span class="cs-key">${key}</span>`;
      b.onclick = () => pick(call);
      row.append(b);
    }
  });
}

// The other player is calling the coin, or choosing to go first or second: the same stage, with a note.
// The coin rests on it; if the next thing is the toss, showCoin tosses this very coin.
let waitEl = null;
function waitStage(text) {
  closeWait();
  const el = stageShell(t('coin.why.first'), text);
  el.classList.add('calling', 'waiting', 'no-sides');
  waitEl = callStage = el;
}
function closeWait() {
  if (callStage === waitEl) callStage = null;
  if (waitEl?.isConnected) { const el = waitEl; el.classList.add('closing'); setTimeout(() => el.remove(), 220); }
  waitEl = null;
}
// What the other side chose (or what was picked at random), shown for a moment.
function firstNotice(text) {
  const el = waitEl?.isConnected ? waitEl : stageShell(t('coin.why.first'), '');
  if (callStage === el) callStage = null;
  waitEl = el;
  el.classList.add('waiting');
  el.classList.remove('calling');
  el.querySelector('.cs-sub').textContent = text;
  el.querySelector('.cs-row').hidden = true;
  return sleep(1700).then(closeWait);
}
// The winner of the flip: go first? (Y / N keys work too.)
function chooseFirstStage() {
  closeWait();
  return new Promise((resolve) => {
    const el = stageShell(t('ui.wonFlip'), t('ui.firstQ'));
    el.classList.add('choosing');
    el.querySelector('.coin-scene').hidden = true;
    const pick = (yes) => {
      if (!el.isConnected || el.classList.contains('closing')) return;
      document.removeEventListener('keydown', onKey);
      el.classList.add('closing');
      setTimeout(() => el.remove(), 220);
      resolve(yes);
    };
    const onKey = (e) => { if (document.body.dataset.view !== 'play') return; if (e.key === 'y' || e.key === 'Y') pick(true); if (e.key === 'n' || e.key === 'N') pick(false); };
    document.addEventListener('keydown', onKey);
    for (const [cls, yes, label, key] of [['h', true, t('ui.yes'), 'Y'], ['t', false, t('ui.no'), 'N']]) {
      const s = el.querySelector(`.cs-side.${cls}`);
      s.innerHTML = `<button class="call-btn yn"><span class="cs-label">${esc(label)}</span><span class="cs-key">${key}</span></button>`;
      s.querySelector('button').onclick = () => pick(yes);
    }
  });
}

// Which Prize slot (0-5) each card lies in, by card uid, per player. Taking a Prize leaves its slot
// empty and the other cards stay where they are; a card that joins the Prizes fills the first empty slot.
let prizeSlots = [[], []];
function prizeLayout(p) {
  const by = new Map(p.prizes.map((c) => [c.uid, c]));
  const s = (prizeSlots[p.idx] || []).map((u) => (by.has(u) ? u : null));
  while (s.length < PRIZES) s.push(null);
  const placed = new Set(s);
  for (const c of p.prizes) if (!placed.has(c.uid)) { const k = s.indexOf(null); if (k < 0) break; s[k] = c.uid; }
  prizeSlots[p.idx] = s;
  return s.map((u) => (u == null ? null : by.get(u)));
}

function prizesHtml(p) {
  // Each Prize card has a small number (1-6) for the slot it lies in: 1 2 / 3 4 / 5 6.
  const show = $(p === game?.players[view] ? '#opt-showmyprizes' : '#opt-showoppprizes')?.checked;
  const up = (c) => show && c.img && inspectables.set('u' + c.uid, c); // face-up Prizes show big on hover
  const slots = prizeLayout(p).map((c, i) => (c ? `<div class="pz-slot"${up(c) ? ` data-hov="u${c.uid}"` : ''}>${show && c.img ? `<img src="${c.img}" alt="" draggable="false">` : backImg()}<span class="pz-num">${i + 1}</span></div>` : '<div class="slot"></div>')).join('');
  // One column of overlapping cards; the count badge and the name sit outside, like Deck and Discard.
  return `<div class="pz-box">${slots}</div><span class="count">${p.prizes.length}</span><div class="cap">${esc(t('ui.prizes'))}</div>`;
}

function pilesHtml(p) {
  // A Trainer still being played sits on the table, not in the discard pile yet; a card flying there from a hand neither.
  const disc = p.discard.filter((c) => !inPlay.has(c.uid) && !discardFlying.has(c.uid));
  const top = disc.at(-1);
  if (top) inspectables.set('d' + p.idx, top);
  // Seen from above: the top card back, a few slightly misaligned cards peeking out from under it,
  // and a shadow that grows with the number of cards left (a thicker deck casts a bigger shadow).
  const under = p.deck.length > 1 ? Math.min(4, 1 + Math.floor(p.deck.length / 15)) : 0;
  const jitter = (i, k) => (Math.sin((p.idx + 1) * 12.9898 + i * 78.233 + k * 37.719) * 43758.5453) % 1;
  const deck = p.deck.length
    ? `<div class="stack deck" style="--sh:${(2 + p.deck.length / 6).toFixed(1)}">${Array.from({ length: under }, (_, i) =>
        `<img class="under" src="${CARD_BACK}" alt="" draggable="false" style="transform: translate(${(jitter(i, 1) * 2.2).toFixed(2)}px, ${(jitter(i, 2) * 2.2).toFixed(2)}px) rotate(${(jitter(i, 3) * 2.6).toFixed(2)}deg)">`).join('')}<img class="top" src="${CARD_BACK}" alt="" draggable="false"></div>`
    : '<div class="empty"></div>';
  const tilt = (c) => ((c.uid * 37) % 15) - 7;
  const discard = top
    ? `<div class="stack discard">${disc.slice(-3).map((c) =>
        `<img src="${c.img}" alt="" ${c === top ? `data-hov="d${p.idx}" ` : ''}style="transform: rotate(${tilt(c)}deg)">`).join('')}</div>`
    : '<div class="empty"></div>';
  return `<div class="pile" data-pile="deck">${deck}<span class="count">${p.deck.length}</span><div>${esc(t('ui.deck'))}</div></div>
    <div class="pile" data-pile="discard">${discard}<span class="count">${disc.length}</span><div>${esc(t('ui.discard'))}</div></div>`;
}

// ---------------- Hand layout and draw animation ----------------
let seenHand = new Set();          // your hand card uids at the last render
let seenPrizes = [new Set(), new Set()];
let seenOppHand = 0;
let seenOppHandUids = new Set();   // PoryZero's hand card uids at the last render
let animateDraws = false;          // off while restoring a saved game
const discardFlying = new Set();   // uids flying from a hand to the discard pile, not shown on the pile yet
const ownFlight = new Set();       // Trainer cards whose own animation takes them to the discard pile
let discardChain = Promise.resolve(); // settles when every hand-to-discard flight has landed

// Cards discarded from a hand (Ultra Ball's cost, Professor's Research, PoryZero's discards) fly from the hand
// to the discard pile. Read before the hand is redrawn, while the old hand cards are still on screen.
function handDiscards() {
  const out = [];
  if (!animateDraws || !animOn()) return out;
  for (const p of game.players) {
    const mine = p.idx === view;
    const was = mine ? seenHand : seenOppHandUids;
    const cards = p.discard.filter((c) => was.has(c.uid) && !inPlay.has(c.uid) && !discardFlying.has(c.uid)
      && !(ownFlight.has(c.uid) && ownFlight.delete(c.uid)));
    if (!cards.length) continue;
    const back = document.querySelector('#opp-hand .ocard:last-child img') || $('#opp-hand');
    for (const c of cards) {
      const el = mine ? document.querySelector(`#hand [data-uids~="${c.uid}"]`) : back;
      if (!el) continue;
      const box = mine ? layoutBox(el) : cardBox(el.getBoundingClientRect());
      out.push({ c, mine, side: mine ? 'you' : 'opp', from: { getBoundingClientRect: () => box } });
      discardFlying.add(c.uid);
    }
  }
  return out;
}
function flyDiscards(list) {
  if (!list.length) return;
  const pileOf = (side) => () => document.querySelector(`#${side}-piles [data-pile="discard"]`);
  const flights = list.map(({ c, mine, side, from }, i) =>
    fly(from, pileOf(side), { front: c.img, faceUp: mine, delay: i * 90 }).then(() => {
      discardFlying.delete(c.uid);
      for (const [p, key] of [[game.players[view], 'you'], [game.players[1 - view], 'opp']]) put($(`#${key}-piles`), pilesHtml(p));
    }));
  // Cards drawn right after (Professor's Research) wait until the discards have landed.
  const all = track(Promise.all(flights));
  const landed = Promise.race([all, sleep(2500)]);
  drawChain = drawChain.then(() => landed);
  discardChain = Promise.all([discardChain, landed]);
  setTimeout(() => list.forEach(({ c }) => discardFlying.delete(c.uid)), 4000); // never hide a card on the pile for good
}

// A riffle shuffle on a deck pile: the deck lifts, splits into two halves, the halves riffle back together
// card by card, then the deck squares up and settles. The real pile is hidden meanwhile.
async function shuffleDeckAnim(side) {
  const piles = document.getElementById(`${side}-piles`);
  const top = piles?.querySelector('.stack.deck img.top');
  if (!top || !animOn()) return;
  const b = layoutBox(top), w = b.width, h = b.height;
  const wrap = document.createElement('div');
  wrap.className = 'shuf';
  Object.assign(wrap.style, { left: `${b.left}px`, top: `${b.top}px`, width: `${w}px`, height: `${h}px` });
  const N = 14;
  const cards = Array.from({ length: N }, (_, i) => {
    const im = document.createElement('img');
    im.src = CARD_BACK; im.alt = ''; im.style.zIndex = i;
    wrap.append(im);
    return im;
  });
  document.body.append(wrap);
  piles.classList.add('shuffling');
  const jit = (i, k) => ((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1);
  const move = (el, to, opt) => { const from = el._t || 'none'; el._t = to; return el.animate([{ transform: from }, { transform: to }], { fill: 'forwards', ...opt }).finished; };
  // About 0.5 s in all: lift + split (110 ms), riffle (~260 ms), square up + set down (110 ms).
  const lift = 'translateY(-12px) scale(1.35)';
  try {
    await Promise.all([
      wrap.animate([{ transform: 'none' }, { transform: lift }], { duration: 110, easing: 'ease-out', fill: 'forwards' }).finished,
      // Split: even cards to the left half, odd cards to the right half, each half fanned a little.
      ...cards.map((el, i) => {
        const s = i % 2 ? 1 : -1, k = i >> 1;
        return move(el, `translate(${s * w * 0.62}px, ${-k * 1.1}px) rotate(${s * 9}deg)`, { duration: 110, easing: 'cubic-bezier(.3,.7,.3,1)' });
      }),
    ]);
    // Riffle: the halves drop in turn, bottom card first, leaning in as they meet.
    await Promise.all(cards.map((el, i) => {
      const s = i % 2 ? 1 : -1;
      return move(el, `translate(${(jit(i, 0) * 5).toFixed(1)}px, ${(-i * 0.5).toFixed(1)}px) rotate(${(s * 2 + jit(i, 2) * 3).toFixed(1)}deg)`,
        { duration: 90, delay: i * 13, easing: 'cubic-bezier(.5,0,.6,1)' });
    }));
    // Square up the deck while it is set down.
    await Promise.all([
      ...cards.map((el, i) => move(el, `translate(0px, ${(-i * 0.3).toFixed(1)}px)`, { duration: 110, easing: 'ease-out' })),
      wrap.animate([{ transform: lift }, { transform: 'none' }], { duration: 110, easing: 'ease-in', fill: 'forwards' }).finished,
    ]);
  } catch { /* the tab was hidden or the page re-rendered: just end */ } finally {
    wrap.remove();
    piles.classList.remove('shuffling');
  }
}

// Cards shuffled from a hand back into the deck (Judge, Iono, a mulligan) fly from the hand to the deck,
// turning face down on the way, then the deck is riffle shuffled. Read before the hand is redrawn.
function handToDeck() {
  const out = [];
  if (!animateDraws || !animOn()) return out;
  for (const p of game.players) {
    const mine = p.idx === view;
    const was = mine ? seenHand : seenOppHandUids;
    const cards = p.deck.filter((c) => was.has(c.uid));
    if (!cards.length) continue;
    const back = document.querySelector('#opp-hand .ocard:last-child img') || $('#opp-hand');
    for (const c of cards) {
      const el = mine ? document.querySelector(`#hand [data-uids~="${c.uid}"]`) : back;
      if (!el) continue;
      const box = mine ? layoutBox(el) : cardBox(el.getBoundingClientRect());
      out.push({ c, mine, side: mine ? 'you' : 'opp', from: { getBoundingClientRect: () => box } });
    }
  }
  return out;
}
function flyToDeck(list) {
  if (!list.length) return;
  const deckOf = (side) => () => document.querySelector(`#${side}-piles [data-pile="deck"]`);
  const flights = list.map(({ c, mine, side, from }, i) =>
    fly(from, deckOf(side), { front: mine ? c.img : null, faceUp: true, toBack: mine, delay: i * 70 }));
  const sides = [...new Set(list.map((x) => x.side))];
  const all = track(Promise.all(flights).then(() => Promise.all(sides.map((side) => shuffleDeckAnim(side)))));
  // Cards drawn right after (Judge, Iono) wait until the shuffle is done.
  const landed = Promise.race([all, sleep(3500)]);
  drawChain = drawChain.then(() => landed);
  discardChain = Promise.all([discardChain, landed]);
}
// A deck search (Crispin, Ultra Ball, Cyrano...) ends with a shuffle: the engine counts each one in
// p.shuffles, and the deck plays its riffle shuffle once. Cards flying back from a hand shuffle there already.
let seenShuffles = null; // { id: gameId, counts: [player 0, player 1] }
function shuffleOnSearch(toDeck, after = Promise.resolve()) {
  const now = game.players.map((p) => p.shuffles || 0);
  const was = seenShuffles?.id === gameId ? seenShuffles.counts : null;
  seenShuffles = { id: gameId, counts: now };
  if (!was) return; // a game just opened: nothing new
  game.players.forEach((p, i) => {
    const side = p.idx === view ? 'you' : 'opp';
    if (now[i] <= was[i] || toDeck.some((x) => x.side === side)) return;
    if (document.getElementById(`${side}-piles`)?.classList.contains('shuffling')) return;
    track(Promise.race([after, sleep(4000)]).then(() => shuffleDeckAnim(side)));
  });
}
const arrivingCards = new Set();   // uids still flying into your hand

// Overlap hand cards when they don't fit, instead of scrolling.
function layoutHand() {
  const hand = $('#hand');
  const cards = [...hand.children];
  if (!cards.length) return;
  // Measuring forces a style pass, so setting margin/rotation afterwards would otherwise *transition*
  // every card from 0 into place on each re-render. Lay out instantly; re-enable transitions next frame.
  hand.classList.add('instant');
  requestAnimationFrame(() => requestAnimationFrame(() => hand.classList.remove('instant')));
  // Lay the cards flat in one straight row. A big hand overlaps more, so every card stays inside the hand area.
  const w = cards[0].offsetWidth;
  const cs = getComputedStyle(hand);
  const avail = hand.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const gap = 8;
  const step = cards.length > 1 ? Math.max(4, Math.min(w + gap, (avail - w) / (cards.length - 1))) : 0;
  cards.forEach((el, i) => {
    el.style.marginLeft = i ? `${step - w}px` : '0';
    el.style.zIndex = i;
    el.style.removeProperty('--rot');
    el.style.removeProperty('--lift');
  });
}
window.addEventListener('resize', layoutHand);

// The largest card-shaped box (5:7) centred in a rect, so flights never distort the card image.
function cardBox(r) {
  const ratio = 1.396;
  let w = r.width, h = r.width * ratio;
  if (h > r.height && r.height > 0) { h = r.height; w = h / ratio; }
  return { left: r.left + (r.width - w) / 2, top: r.top + (r.height - h) / 2, width: w, height: h };
}

// A card flies from `from` to `to`. Your cards turn face up on the way; the opponent's stay face down.
// The un-rotated box of an element (its layout size around its on-screen centre), for rotated hand cards.
function layoutBox(el) {
  const r = el.getBoundingClientRect();
  if (!el.offsetWidth) return cardBox(r);
  const w = el.offsetWidth, h = el.offsetHeight, cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  return cardBox({ left: cx - w / 2, top: cy - h / 2, width: w, height: h });
}

// A card flies from `from` to `to` (an element, or a function returning the current target element).
// The flight is driven frame by frame and re-reads the target's position every frame, so if the hand
// re-arranges while the card is in the air (another card played, a card added), it still lands exactly
// on its card. Your cards flip face up on the way; PoryZero's stay face down.
function fly(from, to, { front = null, delay = 0, rot = 0, offsetY = 0, faceUp = false, spin = 0, toBack = false } = {}) {
  const getTarget = typeof to === 'function' ? to : () => to;
  let tEl = getTarget();
  if (!from || !tEl) return Promise.resolve();
  const a = cardBox(from.getBoundingClientRect());
  let b = layoutBox(tEl);
  const w = b.width, h = b.height;
  const el = document.createElement('div');
  el.className = 'fly';
  Object.assign(el.style, { left: '0px', top: '0px', width: `${w}px`, height: `${h}px`, transformOrigin: '50% 50%', visibility: 'hidden' });
  el.innerHTML = `<div class="fly-inner ${front ? '' : 'back-only'}">${front ? `<img class="ff" src="${front}" alt="">` : ''}<img class="fb" src="${CARD_BACK}" alt=""></div>`;
  document.body.append(el);
  const inner = el.firstChild;
  const D = 760, s0 = a.width / w;
  const A = { x: a.left + a.width / 2, y: a.top + a.height / 2 };
  const t0 = performance.now() + delay;
  const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
  return new Promise((resolve) => {
    let done = false;
    const finish = () => { if (done) return; done = true; el.remove(); resolve(); };
    const frame = (now) => {
      if (done) return;
      const p = Math.min(1, Math.max(0, (now - t0) / D));
      const cur = getTarget();
      if (cur?.isConnected) { tEl = cur; b = layoutBox(cur); }
      const rotEnd = parseFloat(tEl?.style?.getPropertyValue('--rot')) || rot;
      const B = { x: b.left + b.width / 2, y: b.top + b.height / 2 + offsetY };
      const e = ease(p), arc = Math.sin(Math.PI * e);
      const pickUp = p < 0.14 ? Math.sin((p / 0.14) * Math.PI / 2) : 1; // lifted off the pile first
      const lift = Math.min(70, 30 + Math.abs(B.x - A.x) * 0.08);
      const x = A.x + (B.x - A.x) * e;
      const y = A.y + (B.y - A.y) * e - lift * arc - 10 * pickUp * (1 - e);
      const scale = (s0 + (1 - s0) * e) * (1 + 0.08 * arc);
      const r = rotEnd * e - 7 * arc + spin * (1 - e);
      el.style.visibility = 'visible';
      el.style.transform = `translate(${x - w / 2}px, ${y - h / 2}px) rotate(${r}deg) scale(${scale})`;
      if (front && !faceUp) inner.style.transform = `rotateY(${p < 0.18 ? 180 : p > 0.7 ? 0 : 180 * (1 - (p - 0.18) / 0.52)}deg)`;
      // toBack: starts face up (your hand) and turns face down before it lands (back into the deck).
      if (front && toBack) inner.style.transform = `rotateY(${p < 0.25 ? 0 : p > 0.75 ? 180 : 180 * ((p - 0.25) / 0.5)}deg)`;
      if (p < 1) requestAnimationFrame(frame); else finish();
    };
    requestAnimationFrame(frame);
    // Safety net for background tabs, where animation frames are paused.
    setTimeout(finish, delay + D + 600);
  });
}

// Where a card currently is on screen: in your hand, or on the board (top of a Pokémon or tucked under one).
const cardEl = (uid) => document.querySelector(`#hand [data-uids~="${uid}"]`) || document.querySelector(`[data-cuid="${uid}"]`);
// PoryZero's cards still flying into its hand (by position in the fan, 1-based), hidden until they land.
const oppArriving = new Set();

function reveal(uid) {
  arrivingCards.delete(uid);
  // A hand card stack (2 of the same name) carries every copy in data-uids: a new copy may not be the first one.
  document.querySelectorAll(`[data-card="${uid}"], [data-cuid="${uid}"], #hand [data-uids~="${uid}"]`).forEach((e) => {
    if (e.matches('#hand .hcard') && (e.dataset.uids || '').split(' ').some((u) => arrivingCards.has(Number(u)))) return; // another copy still flying
    e.classList.remove('arriving');
  });
}

// Deck draw: each card flies out of the deck and turns face up in a row in the middle of the board,
// waits a moment there, then all of them fly into the hand together.
// The board dims while the drawn cards are shown, so they stand out. The cards are the size of the Active Pokémon.
// Draws queue up: a second draw starts after the first one has landed.
const pendingDraws = new Set();    // uids the engine just drew from your deck, not yet animated
let drawChain = Promise.resolve();
function settleDraws() {
  // The game waits for the cards to land (never longer than 10 s).
  return Promise.race([drawChain, sleep(10000)]);
}
function drawViaMiddle(cards) {
  cards.forEach((c) => arrivingCards.add(c.uid));
  // Never leave a drawn card hidden, even if the queue stalls.
  const guard = setTimeout(() => cards.forEach((c) => arrivingCards.has(c.uid) && reveal(c.uid)), 12000 + cards.length * 300 + (window.__drawHoldMs || 0));
  drawChain = drawChain.then(() => runDraw(cards)).catch((err) => console.error('draw animation failed', err))
    .finally(() => { clearTimeout(guard); cards.forEach((c) => arrivingCards.has(c.uid) && reveal(c.uid)); });
  return drawChain;
}
function runDraw(cards) {
  const deckEl = $('#you-piles .deck img.top') || $('#you-piles [data-pile="deck"]');
  if (!deckEl) return;
  const dim = document.createElement('div');
  dim.className = 'draw-dim';
  const row = document.createElement('div');
  row.className = 'draw-row';
  // Shown at the size of the Active Pokémon (the empty Active Spot is that size too, during setup).
  const ref = $('#you-active .top-card') || $('#opp-active .top-card') || $('#you-active .empty-slot');
  const hw = ref?.offsetWidth || $('#hand .hcard')?.offsetWidth || 100;
  const w = Math.min(hw, (innerWidth * 0.9 - (cards.length - 1) * 12) / cards.length);
  row.style.setProperty('--dw', `${w}px`);
  row.innerHTML = cards.map((c) => `<div class="draw-slot"><img src="${c.img}" alt="${esc(cardName(c))}" draggable="false"></div>`).join('');
  document.body.append(dim, row);
  requestAnimationFrame(() => dim.classList.add('on'));
  const slots = [...row.children];
  const landed = cards.map((c, i) => fly(deckEl, slots[i], { front: c.img, delay: i * 140 }).then(() => slots[i].classList.add('shown')));
  return Promise.all(landed).then(() => sleep(window.__drawHoldMs ?? 800)).then(() => {
    dim.classList.remove('on');
    return Promise.all(cards.map((c, i) => {
      if (!cardEl(c.uid)) { reveal(c.uid); return null; }
      const f = fly(slots[i], () => cardEl(c.uid), { front: c.img, faceUp: true, delay: i * 60 }).then(() => reveal(c.uid));
      setTimeout(() => slots[i].classList.remove('shown'), i * 60 + 16);
      return f;
    }));
  }).finally(() => { row.remove(); dim.remove(); });
}

// Returns a promise that settles once the cards flying straight to a hand (a deck search) have landed.
function flyNewCards(you, opp, newCards) {
  const anim = animateDraws && $('#opt-anim').checked;
  const toHand = [];
  if (anim) {
    // Cards drawn from your deck go to the middle of the board first, face up, then into your hand.
    // Only real draws (the engine said so): a card found by a deck search flies straight to the hand.
    const fromDeck = newCards.filter((c) => pendingDraws.has(c.uid));
    pendingDraws.clear();
    if (fromDeck.length) drawViaMiddle(fromDeck);
    const stages = new Set();
    newCards.filter((c) => !fromDeck.includes(c)).forEach((c, i) => {
      arrivingCards.add(c.uid);
      const se = prizeFrom?.els?.get(c.uid);
      const staged = se?.isConnected ? se : null;
      const startRect = handFrom.get(c.uid);
      handFrom.delete(c.uid);
      const from = staged || (startRect && { getBoundingClientRect: () => startRect }) || (seenPrizes[view].has(c.uid) ? $('#you-prizes img') || $('#you-prizes') : $('#you-piles .deck img.top') || $('#you-piles [data-pile="deck"]'));
      const target = () => cardEl(c.uid);
      if (!from || !target()) { arrivingCards.delete(c.uid); return; }
      const stage = staged && prizeFrom.stage;
      toHand.push(track(fly(from, target, { front: c.img, delay: i * 120, faceUp: !!staged }).then(() => reveal(c.uid))));
      setTimeout(() => arrivingCards.has(c.uid) && reveal(c.uid), 3000 + i * 120); // never leave a drawn card hidden
      if (stage) stages.add(stage);
    });
    stages.forEach(closePrizeStage); // after every staged card has started its flight from the stage
    const extra = opp.hand.length - seenOppHand;
    const prizeTaken = seenPrizes[1].size > opp.prizes.length;
    for (let i = 0; i < Math.min(extra, 10); i++) {
      const k = seenOppHand + i + 1;
      oppArriving.add(k);
      document.querySelector(`#opp-hand .ocard:nth-child(${k})`)?.classList.add('arriving');
      const target = () => document.querySelector(`#opp-hand .ocard:nth-child(${k}) img`) || $('#opp-hand .ocard:last-child img');
      // Fly to just below PoryZero's hand, then the real card slides up into the fan, behind the board's top edge.
      const slide = (target()?.offsetHeight || 60) * 0.7;
      toHand[toHand.length] = track(fly(prizeTaken ? $('#opp-prizes img') || $('#opp-prizes') : $('#opp-piles .deck img.top') || $('#opp-piles [data-pile="deck"]'),
        target, { delay: i * 120, offsetY: slide, spin: prizeTaken ? -360 : 0 }).then(() => {
        oppArriving.delete(k);
        const oc = document.querySelector(`#opp-hand .ocard:nth-child(${k})`);
        if (!oc) return;
        oc.classList.remove('arriving');
        const base = getComputedStyle(oc).transform;
        const b0 = base === 'none' ? '' : base;
        oc.animate([{ transform: `translateY(${slide}px) ${b0}` }, { transform: b0 || 'none' }], { duration: 320, easing: 'cubic-bezier(.3,.7,.3,1)' });
        return sleep(320);
      }));
    }
  } else {
    pendingDraws.clear();
    newCards.forEach((c) => arrivingCards.delete(c.uid));
    document.querySelectorAll('#hand .arriving').forEach((el) => el.classList.remove('arriving'));
  }
  seenHand = new Set(you.hand.map((c) => c.uid));
  seenPrizes = game.players.map((p) => new Set(p.prizes.map((c) => c.uid)));
  seenOppHand = opp.hand.length;
  seenOppHandUids = new Set(opp.hand.map((c) => c.uid));
  return Promise.all(toHand);
}

// A zone is rewritten only when its markup changed: unchanged cards keep their (decoded) images and nothing re-lays out.
function put(el, html) {
  if (el._html === html && el.childElementCount) return;
  el._html = html;
  el.innerHTML = html;
}

function render() {
  if (!game) return;
  inspectables = new Map();
  const you = game.players[view], opp = game.players[1 - view];
  const discards = handDiscards(); // before the hands are redrawn
  const toDeck = handToDeck();
  for (const [p, key] of [[you, 'you'], [opp, 'opp']]) {
    put($(`#${key}-prizes`), prizesHtml(p));
    put($(`#${key}-piles`), pilesHtml(p));
    put($(`#${key}-active`), p.active ? monTile(p.active, { active: true, owner: p }) : `<div class="empty-slot">${esc(t('ui.activeSpot'))}</div>`);
    const cap = game.benchMax(p); // 5, or 8 under Area Zero Underdepths
    $(`#${key}-bench`).classList.toggle('wide', cap > 5);
    const empty = Array.from({ length: Math.max(0, cap - p.bench.length) }, () => `<div class="empty-slot">${esc(t('ui.bench'))}</div>`).join('');
    put($(`#${key}-bench`), p.bench.map((m) => monTile(m, { owner: p })).join('') + empty);
  }
  // the opponent's hand: card backs held upside down along the top edge, fanned like a real hand seen from across the table.
  const n = opp.hand.length, mid = (n - 1) / 2;
  $('#opp-hand').innerHTML = `<div class="ofan">${opp.hand.map((hc, i) =>
    `<div class="ocard ${oppArriving.has(i + 1) ? 'arriving' : ''}" style=""--r:${((i - mid) * Math.min(4, 24 / Math.max(n, 1))).toFixed(2)}deg;--y:${(Math.abs(i - mid) * 1.5).toFixed(1)}px">${$('#opt-showopphand')?.checked && hc.img ? (inspectables.set('o' + hc.uid, hc), `<img src="${hc.img}" alt="" draggable="false" data-hov="o${hc.uid}">`) : backImg()}</div>`).join('')}</div>
    <span class="ocount" title="${esc(t('ui.handCount'))}">${n}</span>`;

  // A card shuffled back and drawn again (Judge, Lillie) is new too: pendingDraws says it was just drawn.
  const newCards = you.hand.filter((c) => !seenHand.has(c.uid) || pendingDraws.has(c.uid));
  // Shown in the same order as a deck search: Pokémon, Supporter, Item, Tool, Stadium, other Trainers, Energy; A-Z inside.
  // A card you just played sits on the table, so it is not in your hand any more (the engine may not have moved it yet).
  const handNow = you.hand.filter((c) => !inPlay.has(c.uid));
  // Pokémon: Basic first, then Stage 1, then Stage 2; then A-Z.
  const handSorted = [...handNow].sort((a, b) => cardOrder(a) - cardOrder(b) || (a.stage || 0) - (b.stage || 0) || cardName(a).localeCompare(cardName(b)));
  // Copies of the same card share one picture with a count badge; data-uids lists every copy it stands for.
  const handGroups = [];
  for (const c of handSorted) {
    inspectables.set('c' + c.uid, c);
    const g = handGroups.find((x) => sameCard(x[0], c));
    if (g) g.push(c); else handGroups.push([c]);
  }
  $('#hand').innerHTML = handGroups.map((g) => {
    const c = g[0];
    const arriving = g.some((x) => arrivingCards.has(x.uid) || (animateDraws && newCards.includes(x))) ? 'arriving' : '';
    return `<div class="hcard ${arriving}" data-inspect="c${c.uid}" data-card="${c.uid}" data-uids="${g.map((x) => x.uid).join(' ')}"><img src="${c.img}" alt="${esc(cardName(c))}" draggable="false">${g.length > 1 ? `<span class="dup-n">${g.length}</span>` : ''}</div>`;
  }).join('');
  $('#hand-count').textContent = handNow.length;
  // New cards stay hidden until they land, so the draw animation must run even if a step before it fails.
  try {
    layoutHand();
    markPlayable();
    ctrDraw?.();
    pickDraw?.();
    dropStalePreview();
  } catch (err) { console.error('render: hand step failed', err); }
  flyDiscards(discards);
  flyToDeck(toDeck);
  shuffleOnSearch(toDeck, flyNewCards(you, opp, newCards)); // the deck shuffles once the found cards are in the hand

  const cur = game.current;
  if (game.phase !== 'setup') setupWaiting = '';
  // Turn card: 先攻/後攻 (going first/second) and the turn, then Energy and Support, then End turn.
  // It lights up only on your own turn; at setup and on the other player's turn it stays dark.
  const goFirst = game.first ? game.first.idx === view : null;
  const order = goFirst === null ? ''
    : `<span class="turn-order" title="${esc(t(goFirst ? 'ui.goingFirst' : 'ui.goingSecond'))}">${goFirst ? '先攻' : '後攻'}</span>`;
  $('#turn-info').innerHTML = order + `<span class="turn-n">${game.phase === 'setup' ? esc(setupWaiting || t('ui.setup'))
    : game.winner ? esc(t('ui.gameOver'))
    : esc(t('ui.turn', { n: game.turn }))}</span>`;
  const myTurn = game.phase === 'main' && !game.winner && cur?.idx === view;
  $('#turn-card').classList.toggle('off', !myTurn);
  // Turn indicators: lit while the Energy attach / Supporter is still free this turn, grey once used.
  $('#turn-pills').hidden = false;
  {
    const pe = $('#pill-energy'), ps = $('#pill-support');
    pe.textContent = t('ui.pillEnergy');
    ps.textContent = t('ui.pillSupport');
    pe.classList.toggle('on', myTurn && !cur.flags.energy);
    ps.hidden = !game.modern; // Classic rules have no Supporters
    ps.classList.toggle('on', myTurn && !cur.flags.supporter && game.turn !== 1);
  }
  // The Stadium in play sits between the two players.
  const st = game.stadium?.card;
  if (st) inspectables.set('s' + st.uid, st);
  $('#stadium').hidden = !st;
  // On the side of the player who played it: below the middle lane for you, above it for PoryZero.
  $('#stadium').classList.toggle('opp-side', game.stadium?.owner === 1);
  $('#stadium').innerHTML = st ? `<img src="${st.imgLarge || st.img}" alt="${esc(st.name)}" data-inspect="s${st.uid}">` : ''; // full card, Active size
}

// Hovering a card shows a large floating preview next to it. It never takes space in the layout, so nothing jumps.
function inspect(card, reason = null, anchor = null) {
  const pv = $('#preview');
  previewAnchor = card ? anchor : null;
  if (!card) { pv.hidden = true; previewPinned = false; return; }
  // Hovering a Pokémon in play also explains its current state.
  const key = anchor?.dataset.inspect || '';
  const mon = key.startsWith('m') ? monById(Number(key.slice(1))) : null;
  const why = reason ? `<div class="why">${icon('lightbulb')} ${esc(t(reason[0], reason[1]))}</div>` : '';
  pv.innerHTML = `<img src="${card.imgLarge}" alt="${esc(cardName(card))}"><div class="explain">${why}${explainCard(card, mon)}</div>`;
  pv.classList.remove('live'); // hover panels let the mouse pass through; a click pins and makes it live
  pv.hidden = false;
  if (anchor) placePreview(anchor);
}

// Click an attack, ability or retreat line in the pinned info panel to play it.
$('#preview').addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || !decision) return;
  const [kind, idx] = el.dataset.act.split(':');
  const mon = monById(Number(el.dataset.actMon));
  const acts = actsFor(kind, mon, Number(idx));
  inspect(null);
  if (acts.length === 1) return decision.pick(acts[0]);
  if (acts.length > 1) openModal(() => `<h2>${esc(t('group.' + kind))}</h2>
    <div class="choice-words">${acts.map((a, i) => `<button class="opt-word" data-i="${i}">${esc(t(a.label.key, a.label.params))}</button>`).join('')}</div>`,
  (body) => body.querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => { closeModal(); decision?.pick(acts[Number(b.dataset.i)]); })), 'sheet');
});

// ---------------- Plain-language card explanations ----------------
// A Trainer's printed text without the rule reminder at the bottom of the card
// ("You may play only 1 Supporter card during your turn.", the Stadium and Tool rules, and older versions of them).
const RULE_REMINDER = /\s*(You may play (only 1|any number of|as many) (Supporter|Item|Stadium)|You may attach any number of Pok\S{1,2}mon Tools|You can play only one Supporter|This Stadium stays in play)[\s\S]*$/i;
const OLD_STADIUM = /^\s*(This card stays in play when you play it\. Discard this card if another Stadium card comes into play\.|Attach a Pok\S{1,2}mon Tool to 1 of your Pok\S{1,2}mon that doesn't already have a Pok\S{1,2}mon Tool attached( to it)?\.)\s*/i;
const trainerText = (card) => (card.text || '').replace(OLD_STADIUM, '').replace(RULE_REMINDER, '').trim();
// Built from how each card works in the engine, so the explanation always matches what the game does.
function costText(cost) {
  // One symbol per Energy, as on the card (two Fire symbols, not "2 Fire"); colorless ones last.
  const sorted = [...cost.filter((c) => c !== 'Colorless'), ...cost.filter((c) => c === 'Colorless')];
  return `<span class="cost-icons">${sorted.map((c) => energyIcon(c)).join('')}</span>`;
}
function costWords(cost) {
  const counts = {};
  for (const c of cost) counts[c] = (counts[c] || 0) + 1;
  const parts = Object.entries(counts).filter(([k]) => k !== 'Colorless').map(([k, n]) => `${n} ${energyIcon(k)} ${esc(t('type.' + k))}`);
  if (counts.Colorless) parts.push(`${counts.Colorless} ${energyIcon('Colorless')} ${esc(t('ex.any'))}`);
  return parts.join(' + ');
}

// What still has to be attached before an attack can be used.
function missingEnergy(have, cost) {
  const pool = [...have], missing = [];
  for (const c of cost.filter((x) => x !== 'Colorless')) {
    const i = pool.indexOf(c);
    if (i >= 0) pool.splice(i, 1); else missing.push(c);
  }
  const anyNeeded = cost.filter((x) => x === 'Colorless').length - pool.length;
  for (let i = 0; i < anyNeeded; i++) missing.push('Colorless');
  return missing;
}

const stx = (s) => [].concat(s).map((x) => `<b>${esc(t('st.' + x))}</b> <span class="muted">${esc(t('stx.' + x))}</span>`).join(' + ');

function attackEffects(atk, owner) {
  const fx = atk.fx, out = [];
  if (fx.lure) out.push(t('fx.lure'));
  if (fx.needsDefAsleep) out.push(t('fx.needsDefAsleep'));
  if (fx.flipFail) out.push(t('fx.flipFail'));
  if (fx.flipMulti) out.push(t('fx.flipMulti', { n: fx.flipMulti, per: atk.base, max: atk.base * fx.flipMulti }));
  if (fx.plusDefEnergy) out.push(t('fx.plusDefEnergy'));
  if (fx.plusDefCounters) out.push(t('fx.plusDefCounters'));
  if (fx.minusSelfCounters) out.push(t('fx.minusSelfCounters'));
  if (fx.timesSelfCounters) out.push(fx.timesSelfCounters === 10 ? t('fx.timesSelfCounters') : t('fx.timesSelfCountersN', { n: fx.timesSelfCounters }));
  if (fx.status) out.push(t('fx.status', { s: '\u0000' }).replace('\u0000', stx(fx.status)));
  if (fx.flipStatus) out.push(t('fx.flipStatus', { s: '\u0000' }).replace('\u0000', stx(fx.flipStatus)));
  if (fx.discard) out.push(fx.discard.type ? t('fx.discard', { n: fx.discard.n, t: { $type: fx.discard.type } }) : t('fx.discardAny', { n: fx.discard.n }));
  if (fx.selfDamage) out.push(t('fx.selfDamage', { n: fx.selfDamage }));
  if (fx.flipSelfDamage) out.push(t('fx.flipSelfDamage', { n: fx.flipSelfDamage }));
  if (fx.healAll) out.push(t('fx.healAll'));
  if (fx.healIfDamage) out.push(t('fx.healIfDamage'));
  if (fx.shield === 'all') out.push(t('fx.shieldAll'));
  if (fx.shield === 'harden') out.push(t('fx.harden'));
  if (fx.shield === 'basic') out.push(t('fx.shieldBasic'));
  if (fx.flipShield) out.push(t(fx.flipShield === 'all' ? 'fx.flipShieldAll' : 'fx.flipShield'));
  if (fx.benchAll) out.push(t('fx.benchAll', { n: fx.benchAll }));
  if (fx.oncePerPlay) out.push(t('fx.oncePerPlay'));
  if (fx.destinyBond) out.push(t('fx.destinyBond'));
  if (fx.sandAttack) out.push(t('fx.sandAttack'));
  if (fx.whirlwind) out.push(t('fx.whirlwind'));
  if (fx.mirrorMove) out.push(t('fx.mirrorMove'));
  if (fx.drainHalf) out.push(t('fx.drainHalf'));
  if (fx.benchSnipe) out.push(t(fx.benchSnipe.flip ? 'fx.benchSnipeFlip' : 'fx.benchSnipe', { n: fx.benchSnipe.n, count: fx.benchSnipe.count }));
  if (fx.flipAll) out.push(t('fx.flipAll', { n: fx.flipAll }));
  if (fx.noWR) out.push(t('fx.noWR'));
  if (fx.spiral) out.push(t('fx.spiral', { n: fx.spiral }));
  if (fx.flipBonus) out.push(fx.tailsSelf ? t('fx.flipBonusTails', { n: fx.flipBonus, s: fx.tailsSelf }) : t('fx.flipBonus', { n: fx.flipBonus }));
  if (fx.extraWater) out.push(t('fx.extraWater', { max: fx.extraWater }));
  if (fx.bothHeadsBonus) out.push(t('fx.bothHeadsBonus', { n: fx.bothHeadsBonus }));
  if (fx.flipStatusEither) out.push(t('fx.flipStatusEither', { a: '\u0001', b: '\u0002' }).replace('\u0001', stx(fx.flipStatusEither[0])).replace('\u0002', stx(fx.flipStatusEither[1])));
  if (fx.flipRemoveEnergy) out.push(t('fx.flipRemoveEnergy'));
  if (fx.waterPunch) out.push(t('fx.waterPunch', { n: fx.waterPunch }));
  if (fx.benchNonType) out.push(t('fx.benchNonType', { n: fx.benchNonType.n, t: { $type: fx.benchNonType.type } }));
  if (fx.doubleVs) out.push(t('fx.doubleVs', { t: { $type: fx.doubleVs } }));
  const T = (k, p) => out.push(t('fx.' + k, p));
  const withSt = (k, s, p = {}) => out.push(t('fx.' + k, { ...p, s: '\u0000' }).replace('\u0000', stx(s)));
  if (fx.headsSelf) T('headsSelf', { n: fx.headsSelf });
  if (fx.headsStatus) withSt('headsStatus', fx.headsStatus);
  if (fx.headsBench) T('headsBench', { n: fx.headsBench });
  if (fx.selfStatus) withSt('selfStatus', fx.selfStatus);
  if (fx.toxic) T('toxic');
  if (fx.bothHeadsStatus) withSt('bothHeadsStatus', fx.bothHeadsStatus);
  for (const k of ['amnesia', 'thunderstorm', 'drainAll', 'removeEnergy', 'headache', 'metronome', 'massExplosion', 'noWROnly', 'noRes', 'mirrorShell',
    'shuffleSelf', 'flipShuffleSelf', 'fadeOut', 'flipStatusChoice', 'halfHp', 'bonfire', 'falseCharity', 'helpingHand', 'lifeDrain', 'switchSelf',
    'needsEqualEnergy', 'peekHand', 'flipNoAttack', 'noRetreat', 'flipNoRetreat', 'flipNoEnergy', 'cooldown', 'plusSelfCounters']) if (fx[k]) T(k);
  if (fx.reduce) T('reduce', { n: fx.reduce });
  if (fx.callFamily) T('callFamily', { names: fx.callFamily.names.join(' / ') });
  if (fx.callFriend) T('callFriend', { who: fx.callFriend.who });
  if (fx.draw) T('draw', { n: fx.draw });
  if (fx.flipDraw) T('flipDraw', { n: fx.flipDraw });
  if (fx.flipUntilTails) T('flipUntilTails', { per: atk.base });
  if (fx.flipPerEnergy) T('flipPerEnergy', { per: atk.base });
  if (fx.plusOwnBench) T('plusOwnBench', { n: fx.plusOwnBench });
  if (fx.snipeAny) { T(fx.snipeAny.flip ? 'snipeAnyFlip' : 'snipeAny', { n: fx.snipeAny.n }); if (fx.snipeAny.noPower) T('noPower'); }
  if (fx.oppBenchAll) T('oppBenchAll', { n: fx.oppBenchAll });
  if (fx.handReset) T('handReset', { n: fx.handReset });
  if (fx.heal) T('heal', { n: fx.heal });
  if (fx.flipHeal) T('flipHeal', { n: fx.flipHeal });
  if (fx.benchType) T('benchType', { n: fx.benchType.n, t: { $type: fx.benchType.type } });
  for (const k of ['searchAttach', 'searchEnergy', 'attachFromDiscard', 'needsType', 'flipTailsDiscard']) if (typeof fx[k] === 'string') T(k, { t: { $type: fx[k] } });
  if (fx.flipRecoverEnergy) T('flipRecoverEnergy', { n: fx.flipRecoverEnergy.n, t: { $type: fx.flipRecoverEnergy.type } });
  if (fx.focus) T('focus', { atk: fx.focus });
  if (fx.riskyTails) T('riskyTails', { n: fx.riskyTails });
  if (fx.bonusIfDamaged) T('bonusIfDamaged', { n: fx.bonusIfDamaged });
  if (fx.gustAfter) T(fx.gustAfter.flip ? 'gustAfterFlip' : 'gustAfter');
  if (fx.needsCounters) T('needsCounters', { n: fx.needsCounters });
  if (fx.flipBenchAll) T('benchAll', { n: fx.flipBenchAll });
  // Modern cards
  const ty = (x) => ({ $type: x });
  if (fx.fixedBase) T('fixedBase', { n: fx.fixedBase });
  if (fx.timesPrizeTaken) T('timesPrizeTaken', { n: fx.timesPrizeTaken });
  if (fx.plusPrizeTaken) T('plusPrizeTaken', { n: fx.plusPrizeTaken });
  if (fx.plusSelfEnergy) T('plusSelfEnergy', { n: fx.plusSelfEnergy.n, t: ty(fx.plusSelfEnergy.type) });
  if (fx.timesNamedInPlay) T('timesNamedInPlay', { n: fx.timesNamedInPlay.n });
  if (fx.bonusIfAttachedName) T('bonusIfAttachedName', { n: fx.bonusIfAttachedName.n });
  if (fx.discardBenchEnergyBonus) T('discardBenchEnergyBonus', { n: fx.discardBenchEnergyBonus.n, max: fx.discardBenchEnergyBonus.max });
  if (fx.bonusIfDefEvolved) T('bonusIfDefEvolved', { n: fx.bonusIfDefEvolved });
  if (fx.bonusIfEqualHands) T('bonusIfEqualHands', { n: fx.bonusIfEqualHands });
  if (fx.bonusIfKOLastTurn) T(fx.bonusIfKOLastTurn.status ? 'bonusIfKOLastTurnPara' : 'bonusIfKOLastTurn', { n: fx.bonusIfKOLastTurn.n });
  if (fx.timesHand) T('timesHand', { n: fx.timesHand });
  if (fx.flipUntilTailsBonus) T('flipUntilTailsBonus', { n: fx.flipUntilTailsBonus });
  if (fx.optionalDiscardBonus) T('optionalDiscardBonus', { n: fx.optionalDiscardBonus.n, b: fx.optionalDiscardBonus.bonus });
  if (fx.hailBlade) T('hailBlade', { n: fx.hailBlade.n, t: ty(fx.hailBlade.type) });
  if (fx.callAny) T('callAny', { n: fx.callAny.n });
  if (fx.healAny) T('healAny', { n: fx.healAny });
  if (fx.attachDiscardAny) T(fx.attachDiscardAny.type ? 'attachDiscardType' : 'attachDiscardAny', { n: fx.attachDiscardAny.n, t: fx.attachDiscardAny.type && ty(fx.attachDiscardAny.type) });
  if (fx.attachDiscardBench) T(fx.attachDiscardBench.type ? 'attachDiscardBench' : 'attachDiscardBenchAny', { t: ty(fx.attachDiscardBench.type) });
  if (fx.searchBasicEnergy) T(fx.searchBasicEnergy.type ? 'searchEnergyType' : 'searchBasicEnergy', { n: fx.searchBasicEnergy.n, t: fx.searchBasicEnergy.type && ty(fx.searchBasicEnergy.type) });
  if (typeof fx.searchAttach === 'object') T('searchAttachN', { n: fx.searchAttach.n, t: ty(fx.searchAttach.type) });
  if (fx.searchAttachBench) T(fx.searchAttachBench.type ? 'searchAttachBench' : 'searchAttachBenchAny', { n: fx.searchAttachBench.n, t: ty(fx.searchAttachBench.type) });
  if (fx.placeCounters) T(fx.placeCounters.bench ? 'placeCountersBench' : 'placeCounters', { n: fx.placeCounters.n });
  if (fx.snipeMulti) T('snipeMulti', { n: fx.snipeMulti.n, count: fx.snipeMulti.count });
  if (fx.moveEnergyToBench) T(fx.moveEnergyToBench.may ? 'moveAllEnergyMay' : fx.moveEnergyToBench.all ? 'moveAllEnergyToBench' : fx.moveEnergyToBench.type ? 'moveEnergyToBench' : 'moveAnyEnergyToBench', { n: fx.moveEnergyToBench.n, t: ty(fx.moveEnergyToBench.type) });
  if (fx.discardStadium) T(fx.discardStadium.may ? 'discardStadiumMay' : 'discardStadium');
  for (const k of ['tailsCooldown', 'cureSelf', 'selfToHand', 'coordinatedPack', 'drawToMatch', 'shieldEffects', 'attachFromHand', 'switchSelfMay', 'switchSelfMust',
    'noAttackIfBasic', 'ignoreDefEffects', 'trainerFromDiscard', 'moonglowReverse', 'tmEvolution', 'tmDevolution', 'needsDefTera',
    'lockout', 'selfToHandAll', 'evolveFromDeck', 'discardAllEnergy', 'noWeakness']) if (fx[k]) T(k);
  // Newest decks
  if (fx.needsBenchName) T('needsBenchName', { m: fx.needsBenchName });
  if (fx.healBenchType) T('healBenchType', { n: fx.healBenchType.n, t: ty(fx.healBenchType.type) });
  if (fx.discardSelfTimes) T('discardSelfTimes', { n: fx.discardSelfTimes.n, max: fx.discardSelfTimes.max });
  if (fx.timesOwnInPlay) T('timesOwnInPlay', { n: fx.timesOwnInPlay });
  if (fx.timesAllEnergy) T('timesAllEnergy', { n: fx.timesAllEnergy });
  if (fx.bonusIfTool) T('bonusIfTool', { n: fx.bonusIfTool });
  if (fx.bonusIfSelfCounters) T('bonusIfSelfCounters', { n: fx.bonusIfSelfCounters.n, min: fx.bonusIfSelfCounters.min });
  if (fx.fetchHide) T('fetchHide');
  // Sword & Shield
  if (fx.snipeByCounters) T('snipeByCounters', { n: fx.snipeByCounters });
  if (fx.plusBenchNamed) T('plusBenchNamed', { n: fx.plusBenchNamed.n, m: fx.plusBenchNamed.name });
  if (fx.plusDiscardNamed) T('plusDiscardNamed', { n: fx.plusDiscardNamed.n, m: fx.plusDiscardNamed.name });
  if (fx.millSelf) T('millSelf', { n: fx.millSelf });
  if (fx.tailsDiscard) T('tailsDiscard', { n: fx.tailsDiscard });
  if (fx.optionalDiscardReduce) T('optionalDiscardReduce', { n: fx.optionalDiscardReduce.n, r: fx.optionalDiscardReduce.reduce });
  if (fx.discardDefTools) T('discardDefTools');
  if (fx.discardBenchNamedTimes) T('discardBenchNamedTimes', { n: fx.discardBenchNamedTimes.n, m: fx.discardBenchNamedTimes.name });
  if (fx.bounceDefEnergy) T('bounceDefEnergy', { n: fx.bounceDefEnergy.n });
  if (fx.plusDefRetreat) T('plusDefRetreat', { n: fx.plusDefRetreat });
  if (fx.statusIfPlayed) out.push(t('fx.statusIfPlayed', { m: fx.statusIfPlayed.name, s: '\u0000' }).replace('\u0000', stx(fx.statusIfPlayed.status)));
  if (fx.optionalDiscardTypeAll) T('optionalDiscardTypeAll', { n: fx.optionalDiscardTypeAll.bonus, t: ty(fx.optionalDiscardTypeAll.type) });
  if (fx.boostNext) T(fx.boostNext.atk ? 'boostNext' : 'boostNextAll', { n: fx.boostNext.n, atk: fx.boostNext.atk });
  if (fx.oncePerActive) T('oncePerActive');
  if (fx.flipMultiBonus) T('flipMultiBonus', { n: fx.flipMultiBonus.n, b: fx.flipMultiBonus.bonus });
  if (fx.discardRandomOppHand) T('discardRandomOppHand');
  if (fx.millOpp) T('millOpp');
  if (fx.bonusIfExtraEnergy) T('bonusIfExtraEnergy', { n: fx.bonusIfExtraEnergy });
  if (fx.returnTypeToHand) T('returnTypeToHand', { n: fx.returnTypeToHand.n, t: ty(fx.returnTypeToHand.type) });
  if (fx.weaken) T('weaken', { n: fx.weaken });
  if (fx.flipShuffleDef) T('flipShuffleDef');
  // Sword & Shield V Battle / League Battle Decks
  if (fx.gx) T('gx');
  if (fx.alteredCreation) T('alteredCreation', { t: ty(fx.alteredCreation.type) });
  if (fx.attachHandAny) T('attachHandAny');
  if (fx.searchAttachAny) T('searchAttachAny', { n: fx.searchAttachAny.n });
  if (fx.discardHandOrFail) T('discardHandOrFail', { n: fx.discardHandOrFail.n, t: ty(fx.discardHandOrFail.type) });
  if (fx.bonusIfEqualBench) T('bonusIfEqualBench', { n: fx.bonusIfEqualBench });
  if (fx.flipMetronome) T('flipMetronome');
  if (fx.searchAttachOne) T(fx.searchAttachOne.firstTurnN ? 'searchAttachOneFirst' : 'searchAttachOne', { n: fx.searchAttachOne.n, f: fx.searchAttachOne.firstTurnN, t: ty(fx.searchAttachOne.type) });
  if (fx.attachDiscardOne) T('attachDiscardOne', { n: fx.attachDiscardOne.n, t: ty(fx.attachDiscardOne.type) });
  if (fx.benchCounters) T('benchCounters', { n: fx.benchCounters / 10 });
  if (fx.allHeadsShield) T('allHeadsShield');
  if (fx.bonusIfBenchName) T('bonusIfBenchName', { n: fx.bonusIfBenchName.n, m: fx.bonusIfBenchName.name });
  if (fx.healBenchAll) T('healBenchAll');
  if (fx.discardAllType) T('discardAllType', { t: ty(fx.discardAllType) });
  if (fx.bonusIfHealedThisTurn) T('bonusIfHealedThisTurn', { n: fx.bonusIfHealedThisTurn });
  if (fx.discardSelfBonus) T('discardSelfBonus', { n: fx.discardSelfBonus.n, max: fx.discardSelfBonus.max });
  if (fx.plusOppBench) T('plusOppBench', { n: fx.plusOppBench });
  if (fx.discardHandDraw) T('discardHandDraw', { n: fx.discardHandDraw });
  if (fx.bonusIfEvolvedThisTurn) T('bonusIfEvolvedThisTurn', { n: fx.bonusIfEvolvedThisTurn });
  if (fx.attachHandSelf) T('attachHandSelf', { t: ty(fx.attachHandSelf.type) });
  if (fx.attachHandBench) T('attachHandBench', { t: ty(fx.attachHandBench.type) });
  if (fx.timesAttachedNameAll) T('timesAttachedNameAll', { n: fx.timesAttachedNameAll.n, m: fx.timesAttachedNameAll.name });
  if (fx.shuffleSelfMay) T('shuffleSelfMay');
  if (fx.copyBenchTag) T('copyBenchTag', { tag: fx.copyBenchTag });
  if (fx.healAllOwn) T('healAllOwn', { n: fx.healAllOwn });
  if (fx.peekOppTop) T('peekOppTop');
  if (fx.searchStadium) T(fx.searchStadium > 1 ? 'searchStadiumN' : 'searchStadium', { n: fx.searchStadium });
  if (fx.plusAllBench) T('plusAllBench', { n: fx.plusAllBench });
  if (fx.bonusIfMovedToActive) T('bonusIfMovedToActive', { n: fx.bonusIfMovedToActive });
  if (fx.discardTypeTimes) T('discardTypeTimes', { n: fx.discardTypeTimes.n, max: fx.discardTypeTimes.max });
  if (fx.countersMulti) T('countersMulti', { n: fx.countersMulti.n / 10, k: fx.countersMulti.count });
  if (fx.shadowMist) T('shadowMist');
  if (fx.plusTypeEnergyAll) T('plusTypeEnergyAll', { n: fx.plusTypeEnergyAll.n, t: ty(fx.plusTypeEnergyAll.type) });
  if (fx.selfBenchAll) T('selfBenchAll', { n: fx.selfBenchAll });
  if (fx.bonusIfStadium) T('bonusIfStadium', { n: fx.bonusIfStadium });
  if (fx.timesBothActiveEnergy) T('timesBothActiveEnergy', { n: fx.timesBothActiveEnergy });
  if (fx.energyWarp) T('energyWarp');
  // Sun & Moon
  const st1 = (k, s, extra = {}) => out.push(t('fx.' + k, { ...extra, s: '\u0000' }).replace('\u0000', stx(s)));
  if (fx.plusDiscardEnergyTypes) T('plusDiscardEnergyTypes', { n: fx.plusDiscardEnergyTypes.n, max: fx.plusDiscardEnergyTypes.max });
  if (fx.searchAnyPerBench) T('searchAnyPerBench');
  if (fx.bonusIfDefBasic) T('bonusIfDefBasic', { n: fx.bonusIfDefBasic });
  if (fx.optionalBonusSelfDamage) T('optionalBonusSelfDamage', { n: fx.optionalBonusSelfDamage.bonus, k: fx.optionalBonusSelfDamage.self });
  if (fx.benchSharesType) T('benchSharesType', { n: fx.benchSharesType });
  if (fx.discardAllTypeTimes) T('discardAllTypeTimes', { n: fx.discardAllTypeTimes.n, t: ty(fx.discardAllTypeTimes.type) });
  if (fx.peekPrize) T(fx.peekPrize > 1 ? 'peekPrizes' : 'peekPrize');
  if (fx.tailsStatus) st1('tailsStatus', fx.tailsStatus);
  if (fx.countersAll) T('countersAll', { n: fx.countersAll / 10 });
  if (fx.benchFromDiscard) T('benchFromDiscard');
  if (fx.energyFromDiscard) T('energyFromDiscard', { n: fx.energyFromDiscard });
  if (fx.switchSelfType) T('switchSelfType', { t: ty(fx.switchSelfType) });
  if (fx.timesAllBench) T('timesAllBench', { n: fx.timesAllBench });
  if (fx.eruption) T('eruption', { n: fx.eruption });
  if (fx.setWeakness) T('setWeakness', { t: ty(fx.setWeakness) });
  if (fx.discardDefToolsBonus) T('discardDefToolsBonus', { n: fx.discardDefToolsBonus });
  if (fx.plusOppEnergyAll) T('plusOppEnergyAll', { n: fx.plusOppEnergyAll });
  if (fx.drawToMay) T('drawToMay', { n: fx.drawToMay });
  if (fx.evolveSelfFromDeck) T('evolveSelfFromDeck');
  if (fx.bonusIfPlayed) T('bonusIfPlayed', { n: fx.bonusIfPlayed.n, m: fx.bonusIfPlayed.name });
  if (fx.discardHandTypeTimes) T('discardHandTypeTimes', { n: fx.discardHandTypeTimes.n, max: fx.discardHandTypeTimes.max, t: ty(fx.discardHandTypeTimes.type) });
  if (fx.swimSnipe) T('swimSnipe', { t: ty(fx.swimSnipe.type) });
  if (fx.flipRecoverAny) T('flipRecoverAny', { n: fx.flipRecoverAny });
  if (fx.bonusIfDeckLE) T('bonusIfDeckLE', { n: fx.bonusIfDeckLE.n, max: fx.bonusIfDeckLE.max });
  if (fx.bonusIfMoreHand) T('bonusIfMoreHand', { n: fx.bonusIfMoreHand });
  if (fx.searchAny) T('searchAny', { n: fx.searchAny });
  if (fx.drawPerNamed) T('drawPerNamed', { m: fx.drawPerNamed });
  if (fx.optionalDiscardRemove) T('optionalDiscardRemove');
  if (fx.snipeDamaged) T('snipeDamaged', { n: fx.snipeDamaged });
  if (fx.vulnerable) T('vulnerable', { n: fx.vulnerable });
  if (fx.bonusIfFewerInPlay) T('bonusIfFewerInPlay', { n: fx.bonusIfFewerInPlay });
  if (fx.bonusIfSelfType) T('bonusIfSelfType', { n: fx.bonusIfSelfType.n, t: ty(fx.bonusIfSelfType.type) });
  if (fx.timesSelfType) T('timesSelfType', { n: fx.timesSelfType.n, t: ty(fx.timesSelfType.type) });
  if (fx.moveAllEnergyBenchAny) T('moveAllEnergyBenchAny');
  if (fx.shuffleDiscardEnergyType) T('shuffleDiscardEnergyType', { n: fx.shuffleDiscardEnergyType.n, t: ty(fx.shuffleDiscardEnergyType.type) });
  if (fx.attachHandBenchN) T('attachHandBenchN', { n: fx.attachHandBenchN });
  if (fx.copyLastAttack) T('copyLastAttack');
  if (fx.bonusIfPrizesExactly) T('bonusIfPrizesExactly', { n: fx.bonusIfPrizesExactly.bonus, k: fx.bonusIfPrizesExactly.n });
  if (fx.plusBenchEvolved) T('plusBenchEvolved', { n: fx.plusBenchEvolved });
  if (fx.shuffleDiscardPokemonType) T('shuffleDiscardPokemonType', { n: fx.shuffleDiscardPokemonType.n, t: ty(fx.shuffleDiscardPokemonType.type) });
  if (fx.needsStadium) T('needsStadium');
  if (fx.placeCountersOppDiscard) T('placeCountersOppDiscard');
  if (fx.furyCutter) T('furyCutter');
  if (fx.bounceDefAll) T(fx.bounceFlip ? 'bounceDefAllFlip' : 'bounceDefAll');
  if (fx.flipHeadache) T('flipHeadache');
  if (fx.bonusIfLostType) T('bonusIfLostType', { n: fx.bonusIfLostType.n, t: ty(fx.bonusIfLostType.type) });
  if (fx.switchIfDefEvolved) T('switchIfDefEvolved');
  if (fx.bonusIfDefResist) T('bonusIfDefResist', { n: fx.bonusIfDefResist.n, t: ty(fx.bonusIfDefResist.type) });
  if (fx.removeEnergyType) T('removeEnergyType', { t: ty(fx.removeEnergyType) });
  if (fx.bonusIfDefStatus) st1('bonusIfDefStatus', fx.bonusIfDefStatus.status, { n: fx.bonusIfDefStatus.n });
  if (fx.severePoison) T('severePoison', { n: fx.severePoison });
  if (fx.timesOwnEnergyAll) T('timesOwnEnergyAll', { n: fx.timesOwnEnergyAll });
  if (fx.bonusIfSelfStatus) T('bonusIfSelfStatus', { n: fx.bonusIfSelfStatus.n });
  if (fx.useOppSupporter) T('useOppSupporter');
  if (fx.bonusIfDefType) T('bonusIfDefType', { n: fx.bonusIfDefType.n, t: ty(fx.bonusIfDefType.type) });
  if (fx.supportersFromDiscard) T('supportersFromDiscard', { n: fx.supportersFromDiscard });
  if (fx.timesOwnDamaged) T('timesOwnDamaged', { n: fx.timesOwnDamaged });
  if (fx.ownBenchSnipe) T('ownBenchSnipe', { n: fx.ownBenchSnipe });
  if (fx.bonusIfUsedLastTurn) T('bonusIfUsedLastTurn', { n: fx.bonusIfUsedLastTurn.n, atk: fx.bonusIfUsedLastTurn.atk });
  if (fx.selfNoRetreat) T('selfNoRetreat');
  if (fx.removeSpecialEnergy) T('removeSpecialEnergy');
  if (fx.callAny?.switchAfter) T('callAnySwitch');
  if (fx.timesOppHand) T('timesOppHand', { n: fx.timesOppHand });
  if (fx.timesTagInPlay) T('timesTagInPlay', { n: fx.timesTagInPlay.n, tag: fx.timesTagInPlay.tag });
  if (fx.bonusIfOppPrizesLE) T('bonusIfOppPrizesLE', { n: fx.bonusIfOppPrizesLE.n, max: fx.bonusIfOppPrizesLE.max });
  if (fx.bonusIfBenchStage2Type) T(fx.bonusIfBenchStage2Type.type ? 'bonusIfBenchStage2Type' : 'bonusIfBenchStage2', { n: fx.bonusIfBenchStage2Type.n, t: ty(fx.bonusIfBenchStage2Type.type) });
  if (fx.bonusIfDefEx) T('bonusIfDefEx', { n: fx.bonusIfDefEx });
  if (fx.bonusIfDefExV) T('bonusIfDefExV', { n: fx.bonusIfDefExV });
  if (fx.bonusIfOwnBenchDamaged) T('bonusIfOwnBenchDamaged', { n: fx.bonusIfOwnBenchDamaged });
  if (fx.bonusIfEnergyInPlay) T('bonusIfEnergyInPlay', { n: fx.bonusIfEnergyInPlay.n, min: fx.bonusIfEnergyInPlay.min });
  if (fx.searchPokemonToHand) T(fx.searchPokemonToHand.resistance ? 'searchPokemonResist' : 'searchPokemonToHand', { n: fx.searchPokemonToHand.n, t: fx.searchPokemonToHand.resistance && ty(fx.searchPokemonToHand.resistance) });
  if (fx.returnEnergyBonus) T('returnEnergyBonus', { b: fx.returnEnergyBonus.bonus, t: ty(fx.returnEnergyBonus.type) });
  if (fx.returnEnergyToHand) T('returnEnergyToHand', { n: fx.returnEnergyToHand });
  if (fx.searchAttachTag) T(fx.searchAttachTag.anyEnergy ? 'searchAttachTagAny' : 'searchAttachTag', { n: fx.searchAttachTag.n, tag: fx.searchAttachTag.tag });
  if (fx.benchSnipe?.damagedOnly) T('damagedOnly');
  if (fx.callAny?.prefix) T('callAnyPrefix', { who: fx.callAny.prefix });
  if (fx.callAny?.tag) T('callAnyTag', { tag: fx.callAny.tag });
  return out;
}

// Sorts deck-search cards into groups: Pokémon, Supporter, Item, Pokémon Tool, Stadium, other Trainers, Energy.
// items: [{ c: card, html }]; returns [[label, items], ...] without empty groups, names A-Z inside each group.
const CARD_ORDER = ['pokemon', 'supporter', 'item', 'tool', 'stadium', 'trainer', 'energy'];
function cardOrder(c) {
  const k = c.kind === 'trainer' ? (['supporter', 'item', 'tool', 'stadium'].includes(c.ttype) ? c.ttype : 'trainer') : c.kind === 'energy' ? 'energy' : 'pokemon';
  return CARD_ORDER.indexOf(k);
}
function searchGroups(items) {
  const groups = [['pokemon', 'Pokémon'], ['supporter', 'Supporter'], ['item', 'Item'], ['tool', 'Pokémon Tool'],
    ['stadium', 'Stadium'], ['trainer', t('group.trainer')], ['energy', t('group.energy')]];
  const key = (c) => c.kind === 'trainer' ? (['supporter', 'item', 'tool', 'stadium'].includes(c.ttype) ? c.ttype : 'trainer') : c.kind === 'energy' ? 'energy' : 'pokemon';
  const out = groups.map(([k, label]) => [label, items.filter((x) => key(x.c) === k)
    .sort((a, b) => cardName(a.c).localeCompare(cardName(b.c)))]).filter(([, list]) => list.length);
  // The kinds you are searching for come first (e.g. Supporter before Pokémon); the rest keep the order above.
  const has = ([, list]) => list.some((x) => x.pick);
  return [...out.filter(has), ...out.filter((g) => !has(g))];
}

// Moves you can start by clicking them in the info panel: attack (by index), ability, retreat.
function actsFor(kind, mon, idx) {
  if (!decision || !mon) return [];
  return decision.actions.filter((a) => a.kind === kind && (
    kind === 'attack' ? mon === decision.p.active && a.index === idx
    : kind === 'power' ? a.target === mon
    : mon === decision.p.active));
}
// The right-click info panel only shows information. Moves are chosen from the left-click box.
function actAttr(kind, mon, idx = 0) {
  return '';
}

function explainCard(card, mon = null) {
  const L = (k, p) => esc(t(k, p));
  if (card.kind === 'energy') {
    if (card.special) return `<h4>${icon('info')} ${L('ex.what')}</h4><p>${t('ex.special.' + card.special)}</p>`;
    return `<h4>${icon('info')} ${L('ex.what')}</h4><p>${t('ex.energy', { t: '\u0000' }).replace(/\u0000/g, `${energyIcon(card.energyType)} <b>${esc(t('type.' + card.energyType))}</b>`)}</p>`;
  }
  if (card.kind === 'trainer') {
    const k = card.stadium || card.tool || card.tkind;
    const kind = card.ttype ? `<p class="ttype">${icon(TTYPE_ICON[card.ttype])} ${t('ttype.' + card.ttype)}</p>` : '';
    const vstar = card.power?.vstar ? `<h4>${icon('star')} ${L('ex.vstar')}: ${esc(card.power.name)}</h4><p>${L('pw.' + card.power.kind)}</p>` : '';
    const tm = card.attacks?.length ? `<h4>${icon('swords')} ${L('ex.tmAttack')}</h4>${card.attacks.map((a) => `<div class="atk-ex"><div class="atk-name"><b>${esc(a.name)}</b></div><div class="atk-cost">${costText(a.cost)}</div>${a.text ? `<div class="card-text">${esc(a.text)}</div>` : ''}</div>`).join('')}` : '';
    return `${kind}${trainerText(card) ? `<div class="card-text tr-text">${esc(trainerText(card))}</div>` : ''}<h4>${icon('info')} ${L('ex.what')}</h4><p>${L(`tr.${k}.what`)}</p>${vstar}${tm}
      <h4>${icon('lightbulb')} ${L('ex.when')}</h4><p>${L(`tr.${k}.tip`)}</p>`;
  }
  const facts = [
    card.stage === 0 ? L('ex.basic') : L('ex.stage', { s: t('stage.' + card.stage), from: card.evolvesFrom }),
    ...(card.prizes ? [t('ex.prizes', { n: card.prizes, k: card.tags?.includes('Mega') ? 'Mega ex' : ['TAG TEAM', 'VSTAR', 'VMAX', 'V', 'GX', 'ex'].find((x) => card.tags?.includes(x)) || 'ex' })] : []),
    ...(card.tera ? [t('ex.tera')] : []),
    L('ex.hp', { hp: card.hp, n: card.hp / 10 }),
    card.weakness ? t('ex.weak', { t: '\u0000' }).replace('\u0000', `${energyIcon(card.weakness)} <b>${esc(t('type.' + card.weakness))}</b>`) : L('ex.noWeak'),
    card.resistance ? t('ex.res', { t: '\u0000' }).replace('\u0000', `${energyIcon(card.resistance)} <b>${esc(t('type.' + card.resistance))}</b>`) : L('ex.noRes'),
    actAttr('retreat', mon) ? `<span class="act-click" ${actAttr('retreat', mon)}>${card.retreat ? L('ex.retreat', { n: card.retreat }) : L('ex.retreat0')}</span>`
      : card.retreat ? L('ex.retreat', { n: card.retreat }) : L('ex.retreat0'),
  ];
  const attacks = card.attacks.map((a, ai) => {
    const dmg = a.fx.timesSelfCounters || a.fx.flipMulti ? '' : a.base ? L('ex.dmg', { n: a.base }) : L('ex.noDmg');
    const fx = attackEffects(a);
    // The info panel shows no "ready / still needs" line: moves are chosen from the left-click box.
    const ready = '';
    return `<div class="atk-ex ${actAttr('attack', mon, ai) ? 'act-click' : ''}" ${actAttr('attack', mon, ai)}><div class="atk-name"><b>${esc(a.name)}</b>${a.damage ? `<span class="atk-dmg">${esc(a.damage)}</span>` : ''}</div>
      <div class="atk-cost">${costText(a.cost)}</div>
      ${a.text ? `<div class="card-text">${esc(a.text)}</div>` : ''}${ready}</div>`;
  }).join('');
  let now = '';
  if (mon) {
    const owner = game.players.find((p) => game.allMons(p).includes(mon));
    const counts = {};
    mon.energyTypes.forEach((e) => { counts[e] = (counts[e] || 0) + 1; });
    const energy = mon.energy.length
      ? L('now.energy') + ' ' + Object.entries(counts).map(([k, n]) => `${n} ${energyIcon(k)} ${esc(t('type.' + k))}`).join(' + ')
      : L('now.noEnergy');
    const conds = mon.conditions().map((s) => stx(s)).join(', ');
    // Tools attached, each with what it does; a changed Retreat Cost is shown as the number it is now.
    let rc = null;
    try { rc = owner ? game.retreatCost(owner, mon) : null; } catch { rc = null; }
    const tools = (mon.tools || []).map((x) => {
      const k = x.card.tool || x.card.tkind;
      const what = t(`tr.${k}.what`);
      return `<div class="now-tool">${icon('wrench')} <b>${esc(cardName(x.card))}</b> attached: ${esc(what && what !== `tr.${k}.what` ? what : x.card.text || '')}</div>`;
    }).join('');
    const rcLine = tools && rc != null && rc !== card.retreat ? `<div class="now-tool">Retreat Cost now: <b>${rc}</b></div>` : '';
    now = `<div class="now"><h4>${icon('info')} ${L(owner?.idx !== view ? 'now.titleOpp' : 'now.title')}</h4>
      <div>${L('now.hp', { a: mon.hpLeft, b: mon.maxHp })}</div><div>${energy}</div>${conds ? `<div>${L('now.status')} ${conds}</div>` : ''}${tools}${rcLine}</div>`;
  }
  const power = card.power
    ? `<h4>${icon('sparkles')} ${L(card.power.vstarPower ? 'ex.vstar' : card.power.ability ? 'ex.ability' : 'ex.power')}</h4><div class="atk-ex pw-ex ${actAttr('power', mon) ? 'act-click' : ''}" ${actAttr('power', mon)}><div class="atk-name"><b>${esc(card.power.name)}</b></div><p class="card-text">${card.power.text ? esc(card.power.text) : card.powerKind ? L('pw.' + card.powerKind) : ''}</p></div>`
    : '';
  return `${now}${power}${card.attacks.length ? `<h4>${icon('swords')} ${L('ex.attacks')}</h4>${attacks}` : ''}
    <h4>${icon('info')} ${L('ex.what')}</h4><ul class="facts">${facts.map((f) => `<li>${f}</li>`).join('')}</ul>`;
}

function placePreview(anchor) {
  // A card that was redrawn is gone from the page: hide the panel instead of drawing it in the top-left corner.
  if (anchor && !anchor.isConnected) { inspect(null); return; }
  const pv = $('#preview'), r = anchor.getBoundingClientRect(), m = 14;
  const w = pv.offsetWidth, h = pv.offsetHeight;
  // Beside the card if there is room (right first), otherwise above it.
  let left = r.right + m, top = r.top + r.height / 2 - h / 2;
  if (left + w > innerWidth - 8) left = r.left - m - w;
  if (left < 8) {
    left = r.left + r.width / 2 - w / 2; top = r.top - m - h;
    if (top < 8) top = r.bottom + m; // no room above: below it, so at worst it covers the card's lower half, not its name
  }
  pv.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, left))}px`;
  pv.style.top = `${Math.max(8, Math.min(innerHeight - h - 8, top))}px`;
}

// Click a discard pile to browse every card in it (yours or PoryZero's).
document.addEventListener('click', (e) => {
  const pile = e.target.closest('.pile[data-pile="discard"]');
  if (!pile || !game || !$('#modal').hidden) return;
  const owner = game.players[pile.closest('#opp-piles') ? 1 - view : view];
  if (!owner?.discard.length) return;
  const cards = owner.discard.filter((c) => !inPlay.has(c.uid));
  if (!cards.length) return;
  // One big window: every card once, in the search order, with a copy count. No groups.
  const stacks = stackCards(cards);
  stacks.forEach((s) => inspectables.set('c' + s.card.uid, s.card));
  openModal(() => `<div class="search-actions"><h2 class="sa-title">${esc(t('ui.discard'))} (${cards.length})</h2>
      <div class="sa-right"><button class="primary" data-close>${esc(t('ui.close'))}</button></div></div>
    <div class="pk-grid">${stacks.map((s) => stackTile(s, s.cards.length, '')).join('')}</div>`,
  (body) => body.querySelector('[data-close]').onclick = closeModal, 'sheet big');
});

// After a click in the search window the clicked card shows no panel until the mouse moves to another card.
let inspectMute = null;
document.addEventListener('mouseover', (e) => {
  return; // Hover shows nothing: right-click opens the info panel.
  if (previewPinned) return; // a pinned panel stays put while the mouse moves around
  const el = e.target.closest('[data-inspect]');
  if (inspectMute && el?.dataset.inspect === inspectMute) return;
  inspectMute = null;
  if (!el || !inspectables.has(el.dataset.inspect)) return;
  const card = inspectables.get(el.dataset.inspect);
  const reason = el.classList.contains('unplayable') && game ? whyNot(card, game.players[view]) : null;
  inspect(card, reason, el);
  // The image loads asynchronously; re-place once its size is known.
  $('#preview img')?.addEventListener('load', () => !$('#preview').hidden && placePreview(el), { once: true });
});
// Card images show a card-shaped skeleton (reserved at the exact card size) until they load.
document.addEventListener('load', (e) => { if (e.target.tagName === 'IMG') e.target.classList.add('loaded'); }, true);

// The preview must never outlive the card it belongs to: hide it on any click, when the page loses the mouse,
// and whenever the hovered card is re-rendered or removed (e.g. a choice window closing).
let previewAnchor = null;
// Hover shows the panel and leaving hides it. A click on a card pins it: it then stays
// (and can be clicked) until the next click outside the panel.
let previewPinned = false;
let lastDragAt = 0;
document.addEventListener('pointerdown', (e) => {
  if (e.target.closest?.('#preview')) return;
  if (previewPinned) { previewPinned = false; inspect(null); }
}, true);
// Right-click pins the panel (left-click only plays or picks); it works in search windows too.
document.addEventListener('contextmenu', (e) => {
  document.getElementById('mon-menu')?.remove(); // right click closes the left-click box
  const el = e.target.closest('[data-inspect]');
  if (!el || el.closest('#preview') || !inspectables.has(el.dataset.inspect)) return;
  e.preventDefault();
  inspectMute = null;
  const card = inspectables.get(el.dataset.inspect);
  const reason = el.classList.contains('unplayable') && game ? whyNot(card, game.players[view]) : null;
  inspect(card, reason, el);
  previewPinned = true;
  $('#preview').classList.add('live');
  addStackNav(el);
  $('#preview img')?.addEventListener('load', () => !$('#preview').hidden && placePreview(el), { once: true });
});
// Left click on your own Pokémon during play: a small menu of what it can do now (attacks, ability, retreat).
// Right click still opens the info panel.
// The bar colour of the big card's move box: the Pokémon's type.
const TYPE_TINT = { Grass: '#2f9a45', Fire: '#d2462b', Water: '#2b7fd0', Lightning: '#c99a00', Psychic: '#8a4db3', Fighting: '#b0602a',
  Darkness: '#34454f', Metal: '#6f7c8a', Dragon: '#8c7420', Fairy: '#cf5394', Colorless: '#7d828c' };
// The damage an attack will do right now to the opponent's Active (bonuses, Weakness, Resistance, effects): "180", or "30-60" with coin flips.
function calcDamage(p, i, atk) {
  try {
    const a = p.active, d = game.opp(p).active, fx = atk.fx || {};
    if (!d || (!atk.base && !atk.damage)) return '';
    // The attack does nothing (Cosmic Beam with no Lunatone, Trio-Cheehoo, Guardian Burst).
    if (fx.needsBenchName && !p.bench.some((x) => x.name === fx.needsBenchName)) return '0';
    if (fx.needsHandExactly != null && p.hand.length !== fx.needsHandExactly) return '0';
    if (fx.needsBenchNames && !fx.needsBenchNames.every((nm) => p.bench.some((x) => x.name === nm))) return '0';
    const [lo, hi] = game.baseRange(a, d, atk);
    const opts = { noWR: fx.noWR, noWROnly: fx.noWROnly, noRes: fx.noRes, ignoreDef: fx.ignoreDefEffects, noWeakness: fx.noWeakness };
    const L = game.finalDamage(a, d, lo, opts).dmg, H = game.finalDamage(a, d, hi, opts).dmg;
    if (fx.flipUntilTailsBonus || fx.flipUntilTails) return `${L}+`; // no top: heads can keep coming
    return L === H ? String(L) : `${L}-${H}`;
  } catch { return atk.damage || ''; }
}
function monMoves(mon) {
  if (!decision || !mon) return [];
  const isActive = mon === decision.p.active;
  // One Retreat entry, whatever the number of Benched Pokémon; the bench pick comes after it.
  return decision.actions.filter((a, i, all) => (a.kind === 'attack' && isActive)
    || (a.kind === 'power' && a.target === mon)
    || (a.kind === 'retreat' && isActive && i === all.findIndex((x) => x.kind === 'retreat')));
}
// Retreat: the Benched Pokémon you pick (click on the table), then Confirm.
function pickRetreat() {
  if (!decision) return;
  const retreats = decision.actions.filter((x) => x.kind === 'retreat');
  const targets = retreats.map((x) => ({ id: String(x.target.id), mon: x.target }));
  chooseOnTable({ title: 'ui.retreatTitle', text: 'ui.retreatText', params: {} }, { targets, max: 1, instant: true }).then(async (a) => {
    const id = Array.isArray(a) ? a[0] : a;
    const act = retreats.find((x) => String(x.target.id) === String(id));
    if (!act || !decision) return;
    const mon = decision.p.active;
    let cost = 0;
    try { cost = game.retreatCost(decision.p, mon); } catch { /* pay nothing */ }
    if (cost > 0 && mon.energy.length) {
      const pay = autoRetreatPay(mon, cost) || await pickRetreatEnergy(mon, cost);
      if (!pay || !decision) { if (decision) renderDecision(); return; } // cancelled
      act.pay = pay;
    }
    await swapAnim(mon, act.target);
    decision?.pick(act);
    setTimeout(endSwapAnim, 60); // the engine redraws the board right after the pick
  });
}
// Retreat cost with no real choice: the Energy only just covers the cost (pay it all), or every attached Energy
// is the same card (any pick is the same). Returns the uids to pay, or null when the player must choose.
function autoRetreatPay(mon, cost) {
  const units = (c) => c.provides || 1;
  const en = mon.energy;
  if (en.reduce((s, c) => s + units(c), 0) <= cost) return en.map((c) => c.uid);
  const kind = (c) => `${c.id || c.name}|${c.energyType}|${units(c)}`;
  if (new Set(en.map(kind)).size > 1) return null;
  const pay = [];
  for (let i = 0, u = 0; u < cost && i < en.length; i++) { pay.push(en[i].uid); u += units(en[i]); }
  return pay;
}
// Retreat cost: the panel shows one empty circle per Energy to pay. Click an Energy on your Active Pokémon to move it
// into a circle; click it in the circle to put it back. Confirm when full. Resolves with the uids, or null on Cancel.
function pickRetreatEnergy(mon, cost) {
  return new Promise((resolve) => {
    const picked = [];
    const paid = () => picked.reduce((s, c) => s + (c.provides || 1), 0);
    const rest = () => mon.energy.filter((c) => !picked.includes(c));
    document.getElementById('tp-float')?.remove();
    const panel = document.createElement('div');
    panel.id = 'tp-float';
    panel.innerHTML = `<div class="tp-title">${esc(t('ui.retreatTitle'))}</div><p class="tp-text">${esc(t('ui.retreatPay', { m: mon.name }))}</p>
      <div class="pay-slots"></div><p class="tp-count"></p>
      <div class="tp-btns"><button data-tp-cancel>${esc(t('ui.cancel'))}</button><button class="primary" data-tp-ok disabled>${esc(t('ui.confirm'))}</button></div>`;
    document.body.append(panel);
    const slots = panel.querySelector('.pay-slots'), ok = panel.querySelector('[data-tp-ok]');
    const row = () => document.querySelector('#you-active .en-row');
    const place = () => {
      const r = document.querySelector('#you-active .top-card')?.getBoundingClientRect();
      const w = panel.offsetWidth, h = panel.offsetHeight;
      let x = r ? r.right + 24 : (innerWidth - w) / 2;
      const y = r ? r.top + r.height / 2 - h / 2 : (innerHeight - h) / 2;
      if (x + w > innerWidth - 8) x = (innerWidth - w) / 2;
      panel.style.left = `${Math.round(Math.max(8, x))}px`;
      panel.style.top = `${Math.round(Math.min(Math.max(8, y), innerHeight - h - 8))}px`;
    };
    // An icon flies from one spot to another; the icon at the end shows when it lands.
    const flyIcon = (card, from, toEl) => {
      if (!from || !toEl) return;
      const to = toEl.getBoundingClientRect();
      const g = document.createElement('div');
      g.className = 'pay-fly';
      g.innerHTML = cardEnergyIcon(card);
      Object.assign(g.style, { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px` });
      document.body.append(g);
      toEl.style.visibility = 'hidden';
      g.animate([{ transform: 'none' }, { transform: `translate(${to.left - from.left}px, ${to.top - from.top}px) scale(${to.width / from.width})` }],
        { duration: 260, easing: 'ease-in-out', fill: 'forwards' }).finished.then(() => { toEl.style.visibility = ''; g.remove(); }).catch(() => g.remove());
    };
    const draw = () => {
      // The Pokémon keeps only the Energy not yet moved to the circles.
      const r = row();
      if (r) {
        r.innerHTML = enIcons(rest());
        // No big-card preview while paying: it would cover this panel.
        r.querySelectorAll('[data-hov]').forEach((x) => { x.dataset.pay = x.dataset.hov; x.removeAttribute('data-hov'); });
        r.classList.add('pay-pick'); r.classList.toggle('pay-full', paid() >= cost);
      }
      inspect(null);
      let html = '';
      for (const c of picked) {
        html += `<button class="pay-slot full" data-uid="${c.uid}" title="${esc(t('ui.retreatPutBack'))}">${cardEnergyIcon(c)}</button>`;
        for (let k = 1; k < (c.provides || 1); k++) html += '<span class="pay-slot full"></span>'; // a Double Energy fills two
      }
      for (let k = paid(); k < cost; k++) html += '<span class="pay-slot"></span>';
      slots.innerHTML = html;
      ok.disabled = paid() < cost;
      panel.querySelector('.tp-count').textContent = paid() < cost ? t('ui.retreatPayLeft', { n: cost - paid() }) : '';
      place();
    };
    const done = (v) => {
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('resize', place);
      picked.length = 0;
      const r = row();
      if (r) { r.innerHTML = enIcons(v ? mon.energy.filter((c) => !v.includes(c.uid)) : mon.energy); r.classList.remove('pay-pick', 'pay-full'); }
      panel.remove();
      resolve(v);
    };
    const onClick = (e) => {
      if (e.target.closest('[data-tp-cancel]')) { e.stopPropagation(); done(null); return; }
      if (e.target.closest('[data-tp-ok]')) { e.stopPropagation(); if (paid() >= cost) done(picked.map((x) => x.uid)); return; }
      const back = e.target.closest('#tp-float .pay-slot[data-uid]');
      if (back) { // put it back on the Pokémon
        e.stopPropagation();
        const c = picked.find((x) => String(x.uid) === back.dataset.uid);
        if (!c) return;
        const from = back.querySelector('.ei')?.getBoundingClientRect();
        picked.splice(picked.indexOf(c), 1);
        draw();
        const same = [...(row()?.children || [])].find((el) => mon.energy.find((x) => `u${x.uid}` === el.dataset.pay)?.energyType === c.energyType);
        flyIcon(c, from, same);
        return;
      }
      const el = e.target.closest('#you-active .en-row > .ei, #you-active .en-row > .en-n');
      if (!el) return;
      e.stopPropagation(); e.preventDefault();
      if (paid() >= cost) return; // full: put one back first
      const first = mon.energy.find((c) => `u${c.uid}` === el.dataset.pay);
      if (!first) return;
      // A count icon stands for every Energy of its type.
      const c = el.classList.contains('en-n') ? rest().filter((x) => x.energyType === first.energyType).at(-1) : first;
      if (!c || picked.includes(c)) return;
      const from = (el.matches('.ei') ? el : el.querySelector('.ei'))?.getBoundingClientRect();
      picked.push(c);
      draw();
      flyIcon(c, from, slots.querySelector(`[data-uid="${c.uid}"] .ei`));
    };
    window.addEventListener('click', onClick, true);
    window.addEventListener('resize', place);
    draw();
  });
}
// Crispin: the 2 Energy wait in circles on the info panel. Drag one onto a Pokémon (or click it, then the Pokémon);
// the other goes into your hand. Resolves with the option id "<energy uid>:<mon id>".
function chooseAttachOneOf(prompt) {
  return new Promise((resolve) => {
    inspect(null);
    const cards = [...new Map(prompt.options.map((o) => [o.card.uid, o.card])).values()];
    const optFor = (uid, monId) => prompt.options.find((o) => String(o.card.uid) === String(uid) && String(o.mon.id) === String(monId));
    clearActions('<div class="waiting">…</div>');
    document.getElementById('tp-float')?.remove();
    const panel = document.createElement('div');
    panel.id = 'tp-float';
    panel.innerHTML = `<div class="tp-title">${esc(t(prompt.title, prompt.params))}</div><p class="tp-text">${esc(t(prompt.text, prompt.params))}</p>
      <div class="pay-slots">${cards.map((c) => `<button class="pay-slot full drag-en" data-uid="${c.uid}" title="${esc(cardName(c))}">${cardEnergyIcon(c)}</button>`).join('')}</div>`;
    document.body.append(panel);
    let sel = null; // clicked Energy, waiting for a Pokémon
    const mons = () => [...document.querySelectorAll('.mon[data-mon]')].filter((el) => prompt.options.some((o) => String(o.mon.id) === el.dataset.mon));
    const mark = (on) => mons().forEach((el) => el.classList.toggle('tp-target', on));
    const place = () => placeInfoPanel(panel); // above the played card, in the opponent's half
    const finish = (o, rect) => {
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('resize', place);
      panel.removeEventListener('pointerdown', onDown);
      mark(false);
      // The attached one flies from where it was let go; the other flies from its circle into the hand.
      lastDrop = { rect, at: Date.now() };
      const other = cards.find((c) => c !== o.card);
      const otherEl = other && panel.querySelector(`[data-uid="${other.uid}"] .ei`);
      if (otherEl) handFrom.set(other.uid, otherEl.getBoundingClientRect());
      panel.remove();
      if (tableCard) placeTableCard(tableCard.el);
      resolve(o.id);
    };
    let dragged = false;
    const onClick = (e) => {
      if (dragged) { e.stopPropagation(); return; }
      const slot = e.target.closest('#tp-float .drag-en');
      if (slot) {
        e.stopPropagation();
        sel = sel === slot.dataset.uid ? null : slot.dataset.uid;
        panel.querySelectorAll('.drag-en').forEach((x) => x.classList.toggle('picked', x.dataset.uid === sel));
        return;
      }
      const el = sel && e.target.closest('.mon[data-mon]');
      const o = el && optFor(sel, el.dataset.mon);
      if (!o) return;
      e.stopPropagation(); e.preventDefault();
      finish(o, panel.querySelector(`[data-uid="${sel}"] .ei`).getBoundingClientRect());
    };
    // Drag: a copy of the icon follows the pointer; let go over a Pokémon to attach it there.
    const onDown = (e) => {
      const slot = e.target.closest('.drag-en');
      if (!slot || e.button !== 0) return;
      const uid = slot.dataset.uid;
      const r0 = slot.querySelector('.ei').getBoundingClientRect();
      const sx = e.clientX, sy = e.clientY;
      const card = cards.find((c) => String(c.uid) === uid);
      // Once the pointer leaves the circle, the icon turns into the Energy card, the size of a Bench card.
      const cr = (document.querySelector('#you-bench .mon .top-card') || document.querySelector('#you-active .top-card'))?.getBoundingClientRect();
      const cw = cr?.width || 80, ch = cr?.height || 112;
      let g = null, asCard = false;
      const move = (ev) => {
        if (!g && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return; // a click, not a drag
        if (!g) {
          g = document.createElement('div');
          g.className = 'pay-fly';
          g.innerHTML = `${cardEnergyIcon(card)}<img class="drag-card" src="${card.img}" alt="">`;
          document.body.append(g);
          slot.classList.add('dragging');
        }
        const out = ev.clientX < r0.left || ev.clientX > r0.right || ev.clientY < r0.top || ev.clientY > r0.bottom;
        if (out !== asCard) { asCard = out; g.classList.toggle('as-card', out); }
        const w = asCard ? cw : r0.width * 1.15, h = asCard ? ch : r0.height * 1.15;
        Object.assign(g.style, { left: `${ev.clientX - w / 2}px`, top: `${ev.clientY - h / 2}px`, width: `${w}px`, height: `${h}px`, transform: 'none' });
        const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.mon[data-mon]');
        mons().forEach((el) => el.classList.toggle('tp-on', el === over));
      };
      const up = (ev) => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        if (!g) return; // a click: onClick handles it
        const rect = g.getBoundingClientRect();
        g.remove();
        slot.classList.remove('dragging');
        mons().forEach((el) => el.classList.remove('tp-on'));
        const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.mon[data-mon]');
        const o = el && optFor(uid, el.dataset.mon);
        // The click that ends a drag must not also select the circle.
        dragged = true;
        setTimeout(() => { dragged = false; }, 60);
        if (o) finish(o, rect);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    };
    window.addEventListener('click', onClick, true);
    window.addEventListener('resize', place);
    panel.addEventListener('pointerdown', onDown);
    mark(true);
    place();
  });
}
// Energy Switch: an info panel says what to do; you drag a basic Energy from one of your Pokémon onto another.
// No Confirm button: letting go over a Pokémon that can take it moves it. A click on the Energy, then on a Pokémon, works too.
function chooseMoveEnergy(prompt) {
  return new Promise((resolve) => {
    inspect(null);
    const optFor = (uid, monId) => prompt.options.find((o) => String(o.card.uid) === String(uid) && String(o.mon.id) === String(monId));
    const cardOf = (uid) => prompt.options.find((o) => String(o.card.uid) === String(uid))?.card;
    clearActions('<div class="waiting">…</div>');
    document.getElementById('tp-float')?.remove();
    const panel = document.createElement('div');
    panel.id = 'tp-float';
    panel.innerHTML = `<div class="tp-title">${esc(t(prompt.title, prompt.params))}</div><p class="tp-text">${esc(t(prompt.text, prompt.params))}</p>`;
    document.body.append(panel);
    // The Energy you can move: its symbol on the board (data-hov="u<uid>"), inside the Pokémon holding it.
    const icons = () => [...document.querySelectorAll('.mon[data-mon] .en-row [data-hov^="u"]')].filter((el) => cardOf(el.dataset.hov.slice(1)));
    const targets = (uid) => [...document.querySelectorAll('.mon[data-mon]')].filter((el) => optFor(uid, el.dataset.mon));
    const markAll = () => icons().forEach((el) => el.classList.add('tp-movable'));
    document.body.classList.add('moving-energy'); // your Energy symbols get a grab cursor, even after a redraw
    let sel = null;
    const mark = (uid) => {
      document.querySelectorAll('.mon.tp-target').forEach((el) => el.classList.remove('tp-target'));
      if (uid) targets(uid).forEach((el) => el.classList.add('tp-target'));
    };
    const place = () => placeInfoPanel(panel); // above the played card, in the opponent's half
    const finish = (o, rect) => {
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('resize', place);
      mark(null);
      document.querySelectorAll('.tp-movable, .tp-picked').forEach((el) => el.classList.remove('tp-movable', 'tp-picked'));
      document.body.classList.remove('moving-energy');
      lastDrop = { rect, at: Date.now() };
      panel.remove();
      if (tableCard) placeTableCard(tableCard.el);
      resolve(o.id);
    };
    let dragged = false;
    const onClick = (e) => {
      if (dragged) { e.stopPropagation(); e.preventDefault(); return; }
      const ic = e.target.closest('.mon[data-mon] .en-row [data-hov^="u"]');
      const uid = ic && cardOf(ic.dataset.hov.slice(1)) ? ic.dataset.hov.slice(1) : null;
      if (uid) {
        e.stopPropagation(); e.preventDefault();
        sel = sel === uid ? null : uid;
        icons().forEach((el) => el.classList.toggle('tp-picked', el.dataset.hov === 'u' + sel));
        mark(sel);
        return;
      }
      const el = sel && e.target.closest('.mon[data-mon]');
      const o = el && optFor(sel, el.dataset.mon);
      if (!o) return;
      e.stopPropagation(); e.preventDefault();
      finish(o, document.querySelector(`.mon [data-hov="u${sel}"]`)?.getBoundingClientRect() || el.getBoundingClientRect());
    };
    // Drag: the symbol follows the pointer and turns into the Energy card once it leaves its spot.
    const onDown = (e) => {
      const ic = e.target.closest('.mon[data-mon] .en-row [data-hov^="u"]');
      const uid = ic?.dataset.hov.slice(1);
      const card = uid && cardOf(uid);
      if (!card || e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      const r0 = ic.getBoundingClientRect();
      const sx = e.clientX, sy = e.clientY;
      const cr = (document.querySelector('#you-bench .mon .top-card') || document.querySelector('#you-active .top-card'))?.getBoundingClientRect();
      const cw = cr?.width || 80, ch = cr?.height || 112;
      let g = null, asCard = false;
      const move = (ev) => {
        if (!g && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return; // a click, not a drag
        if (!g) {
          g = document.createElement('div');
          g.className = 'pay-fly';
          g.innerHTML = `${cardEnergyIcon(card)}<img class="drag-card" src="${card.img}" alt="">`;
          document.body.append(g);
          ic.classList.add('tp-dragging');
          mark(uid);
        }
        const out = ev.clientX < r0.left || ev.clientX > r0.right || ev.clientY < r0.top || ev.clientY > r0.bottom;
        if (out !== asCard) { asCard = out; g.classList.toggle('as-card', out); }
        const w = asCard ? cw : r0.width * 1.15, h = asCard ? ch : r0.height * 1.15;
        Object.assign(g.style, { left: `${ev.clientX - w / 2}px`, top: `${ev.clientY - h / 2}px`, width: `${w}px`, height: `${h}px`, transform: 'none' });
        const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.mon[data-mon]');
        targets(uid).forEach((el) => el.classList.toggle('tp-on', el === over));
      };
      const up = (ev) => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        if (!g) return; // a click: onClick handles it
        const rect = g.getBoundingClientRect();
        g.remove();
        ic.classList.remove('tp-dragging');
        document.querySelectorAll('.mon.tp-on').forEach((el) => el.classList.remove('tp-on'));
        mark(sel);
        const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.mon[data-mon]');
        const o = el && optFor(uid, el.dataset.mon);
        dragged = true;
        setTimeout(() => { dragged = false; }, 60);
        if (o) finish(o, rect);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    };
    window.addEventListener('click', onClick, true);
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('resize', place);
    markAll();
    place();
  });
}
const handFrom = new Map(); // uid -> where a card coming into your hand starts its flight (Crispin's circle)
// An info panel for a pick on the board: in the opponent's half, its left edge 24 px right of the Actives,
// its bottom 16 px above the played card's spot. More text makes it grow upwards; the played card never moves.
function placeInfoPanel(panel) {
  const s = tableSpot();
  const ar = document.querySelector('#you-active .top-card')?.getBoundingClientRect();
  const w = panel.offsetWidth, h = panel.offsetHeight;
  let x = s && ar ? ar.right + 24 : (innerWidth - w) / 2;
  const y = s ? s.top - 16 - h : (innerHeight - h) / 2;
  if (x + w > innerWidth - 8) x = innerWidth - w - 8;
  panel.style.left = `${Math.round(Math.max(8, x))}px`;
  panel.style.top = `${Math.round(Math.max(8, y))}px`;
  tableCardBeside(panel);
}
function tableCardBeside() {
  if (tableCard) placeTableCard(tableCard.el);
}
// Retreat: the Active and the new Active trade places (copies fly; the real board redraws under them).
function swapAnim(from, to) {
  const a = document.querySelector(`.mon[data-mon="${from.id}"] .top-card`), b = document.querySelector(`.mon[data-mon="${to.id}"] .top-card`);
  if (!a || !b || matchMedia('(prefers-reduced-motion: reduce)').matches) return Promise.resolve();
  const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
  const ga = a, gb = b;
  [a, b].forEach((el) => { el.style.transformOrigin = '0 0'; el.style.zIndex = 40; });
  const move = (g, r0, r1, dx) => swapAnims[swapAnims.push(g.animate([
    { transform: 'none' },
    { transform: `translate(${(r1.left - r0.left) / 2 + dx}px, ${(r1.top - r0.top) / 2}px) scale(${(1 + r1.width / r0.width) / 2})`, offset: 0.5 },
    { transform: `translate(${r1.left - r0.left}px, ${r1.top - r0.top}px) scale(${r1.width / r0.width})` },
  ], { duration: 420, easing: 'ease-in-out', fill: 'forwards' })) - 1].finished;
  // They pass side by side, not through each other.
  const side = Math.max(ra.width, rb.width) * 0.6;
  return Promise.all([move(ga, ra, rb, -side), move(gb, rb, ra, side)]).catch(() => {});
}
const swapAnims = []; // held at the end spot until the board redraws, then let go
function endSwapAnim() {
  swapAnims.splice(0).forEach((x) => { const el = x.effect?.target; x.cancel(); if (el) { el.style.transformOrigin = ''; el.style.zIndex = ''; } });
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('#you-active .mon[data-mon], #you-bench .mon[data-mon]');
  if (!el || !decision || e.target.closest('#preview') || document.getElementById('tp-float') || !$('#modal').hidden) return;
  const mon = monById(Number(el.dataset.mon));
  const moves = monMoves(mon).sort((x, y) => ({ power: 0, attack: 1, retreat: 2 }[x.kind] ?? 3) - ({ power: 0, attack: 1, retreat: 2 }[y.kind] ?? 3));
  // Nothing to use (no Ability, attack or Retreat): a left click opens nothing.
  if (!moves.length) return;
  e.preventDefault();
  // A small box beside the Pokémon, to its right. A click anywhere else closes it.
  // The card opens big in the middle of the screen with its moves beside it. A click outside closes it.
  document.getElementById('mon-menu')?.remove();
  const box = document.createElement('div');
  box.id = 'mon-menu';
  box.className = 'mon-menu';
  // Energy is never attached from this box: drag it from the hand onto the Pokémon.
  const others = decision.actions.filter((a) => a.target === mon && a.kind === 'evolve');
  moves.push(...others);
  // The card opens big with a box over its lower half, like Pokémon TCG Live: each Ability and attack is a coloured
  // bar you click; the attack shows the damage it will really do now (Weakness, Resistance, bonuses), not the printed number.
  const tint = TYPE_TINT[mon.card.type] || TYPE_TINT.Colorless;
  const card = mon.card;
  const rows = moves.map((a, i) => {
    if (a.kind === 'retreat') return '';
    if (a.kind === 'attack') {
      const atk = (game.attacksOf?.(decision.p.active) || [])[a.index] || card.attacks?.[a.index] || {};
      const dmg = calcDamage(decision.p, a.index, atk);
      return `<button class="mz-row" data-i="${i}"><span class="mz-bar"><span class="mz-name"><b>${esc(atk.name || '')}</b>${costText(atk.cost || [])}</span>${dmg ? `<span class="mz-dmg">${esc(dmg)}</span>` : ''}</span>${atk.text ? `<span class="mz-text">${esc(atk.text)}</span>` : ''}</button>`;
    }
    if (a.kind === 'power') {
      const pw = a.target?.card?.power || {};
      return `<button class="mz-row" data-i="${i}"><span class="mz-bar"><span class="mz-name"><b>${esc(pw.name || '')}</b><span class="mz-pill">Ability</span></span></span>${pw.text ? `<span class="mz-text">${esc(pw.text)}</span>` : ''}</button>`;
    }
    return `<button class="mz-row" data-i="${i}"><span class="mz-bar"><span class="mz-name"><b>${esc(t(a.label.key, a.label.params))}</b></span></span></button>`;
  }).join('');
  const ri = moves.findIndex((a) => a.kind === 'retreat');
  let rcost = '';
  if (ri >= 0) { try { const n = game.retreatCost(decision.p, decision.p.active); rcost = n ? costText(Array(n).fill('Colorless')) : '<i class="mz-free">Free</i>'; } catch { rcost = ''; } }
  const wr = `<span class="mz-wr"><span>weakness ${card.weakness ? `${energyIcon(card.weakness)} <b>×2</b>` : '—'}</span><span>resistance ${card.resistance ? `${energyIcon(card.resistance)} <b>-30</b>` : '—'}</span></span>`;
  const foot = `<div class="mz-foot">${wr}${ri >= 0 ? `<button class="mz-retreat" data-i="${ri}"><b>Retreat</b>${rcost}</button>` : ''}</div>`;
  box.className = 'mon-menu mz-panel';
  box.style.setProperty('--tint', tint);
  box.innerHTML = rows + foot;
  const big = mon.card.imgLarge || mon.card.img;
  const zoom = document.createElement('div');
  zoom.id = 'mon-zoom';
  zoom.innerHTML = `<div class="mz-card"><img src="${big}" alt="${esc(mon.name)}">${mon.energy.length ? `<div class="en-row big">${enIcons(mon.energy)}</div>` : ''}</div>`;
  zoom.querySelector('.mz-card').append(box);
  document.body.append(zoom);
  zoom.addEventListener('click', (ev) => { if (!ev.target.closest('.mz-card, #mon-menu')) closeZoom(); });
  document.addEventListener('keydown', function esc1(ev) { if (ev.key === 'Escape') { closeZoom(); document.removeEventListener('keydown', esc1); } });
  box.querySelectorAll('[data-i]').forEach((b) => (b.onclick = (ev) => {
    ev.stopPropagation();
    const a = moves[Number(b.dataset.i)];
    closeZoom();
    if (a.kind === 'retreat') return pickRetreat();
    decision?.pick(a);
  }));
});
document.addEventListener('click', (e) => {
  const el = e.target.closest('#stadium.can-act');
  if (!el || !decision || !$('#modal').hidden || document.getElementById('tp-float')) return;
  const acts = decision.actions.filter((a) => a.kind === 'stadium');
  if (acts.length === 1) decision.pick(acts[0]); else if (acts.length) chooseFromMenu(acts, e.clientX, e.clientY);
});
function closeZoom() { document.getElementById('mon-zoom')?.remove(); document.getElementById('mon-menu')?.remove(); }
// Right click on a Pokémon with cards behind it (evolution line, Energy, Tools): arrows page through them.
// The info text stays the one of the top Pokémon.
function addStackNav(el) {
  const key = el.dataset.inspect || '';
  const mon = key.startsWith('m') ? monById(Number(key.slice(1))) : null;
  if (!mon) return;
  const list = [...mon.stack].reverse().concat(mon.energy, mon.tools.map((x) => x.card));
  if (list.length < 2) return;
  const pv = $('#preview');
  const img = pv.querySelector('img');
  let i = 0;
  const nav = document.createElement('div');
  nav.className = 'pv-nav';
  nav.innerHTML = '<button class="pv-l" aria-label="Previous card">&#8249;</button><button class="pv-r" aria-label="Next card">&#8250;</button><span class="pv-n"></span>';
  const show = () => {
    const c = list[i];
    img.src = c.imgLarge || c.img;
    nav.querySelector('.pv-n').textContent = `${i + 1} / ${list.length} · ${cardName(c)}`;
  };
  nav.querySelector('.pv-l').onclick = (e) => { e.stopPropagation(); i = (i + list.length - 1) % list.length; show(); };
  nav.querySelector('.pv-r').onclick = (e) => { e.stopPropagation(); i = (i + 1) % list.length; show(); };
  pv.append(nav);
  const fit = () => { nav.style.height = img.offsetHeight + 'px'; nav.style.width = img.offsetWidth + 'px'; };
  img.addEventListener('load', fit);
  show();
  fit();
}
document.addEventListener('mouseleave', () => { if (!previewPinned) inspect(null); });
window.addEventListener('blur', () => { if (!previewPinned) inspect(null); });
function dropStalePreview() { if (previewAnchor && !previewAnchor.isConnected) inspect(null); }
document.addEventListener('mouseout', (e) => {
  if (previewPinned) return;
  const el = e.target.closest('[data-inspect]');
  if (el && !el.contains(e.relatedTarget)) inspect(null);
});

// Hover a card on the table (a Pokémon, the top Discard card, a Tool, an Energy symbol) or in the hand:
// the big card shows. Table cards: at the left side of the table; Energy: at the right side; hand cards: above the card.
// Picture only, no text; the mouse passes through it. Right click still opens the full info panel.
const hovCard = document.createElement('div');
hovCard.id = 'hov-card';
hovCard.hidden = true;
hovCard.innerHTML = '<img alt="">';
document.body.append(hovCard);
let hovEl = null;
function hovHide() { hovEl = null; hovCard.hidden = true; }
function hovTarget(t) {
  if (!t?.closest || t.closest('#preview, #modal, #mon-zoom, .setup-ov, .prize-ov')) return null;
  const el = t.closest('[data-hov]') || t.closest('#hand .hcard[data-inspect]') || t.closest('#stadium img[data-inspect]') || t.closest('.mon[data-inspect] .top-card')?.closest('.mon');
  if (!el) return null;
  const key = el.dataset.hov || el.dataset.inspect;
  const card = inspectables.get(key);
  return card ? { el, card } : null;
}
function hovPlace() {
  if (!hovEl?.isConnected) return hovHide();
  const img = hovCard.firstChild;
  const h = img.offsetHeight || 0, w = img.offsetWidth || 0;
  const table = document.querySelector('#board > .mat')?.getBoundingClientRect() || { left: 8, right: innerWidth - 8 };
  let left, top;
  if (hovEl.closest('#hand')) {
    const r = hovEl.getBoundingClientRect();
    left = r.left + r.width / 2 - w / 2;
    top = r.top - h - 12;
  } else if (hovEl.closest('#opp-hand')) { // the opponent's face-up hand: below the card
    const r = hovEl.getBoundingClientRect();
    left = r.left + r.width / 2 - w / 2;
    top = r.bottom + 12;
  } else {
    left = hovCard.dataset.side === 'right' ? table.right - w - 12 : table.left + 12;
    top = (innerHeight - h) / 2;
  }
  hovCard.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, left))}px`;
  hovCard.style.top = `${Math.max(8, Math.min(innerHeight - h - 8, top))}px`;
}
document.addEventListener('mouseover', (e) => {
  if (!matchMedia('(hover: hover)').matches || previewPinned || document.body.classList.contains('dragging')) return;
  const hit = hovTarget(e.target);
  if (!hit) return hovHide();
  if (hit.el === hovEl) return;
  hovEl = hit.el;
  // Energy on a Pokémon shows at the right. Prizes show on the side away from them, so the card stays visible.
  const pz = hit.el.closest('.prizes');
  hovCard.dataset.side = pz ? (pz.getBoundingClientRect().left < innerWidth / 2 ? 'right' : 'left')
    : hit.card.kind === 'energy' && hit.el.closest('.mon') ? 'right' : 'left';
  const img = hovCard.firstChild;
  img.onload = hovPlace;
  img.src = hit.card.imgLarge || hit.card.img;
  img.alt = cardName(hit.card);
  hovCard.hidden = false;
  hovPlace();
});
document.addEventListener('pointerdown', hovHide, true);
document.addEventListener('contextmenu', hovHide, true);
document.addEventListener('mouseleave', hovHide);
window.addEventListener('blur', hovHide);

// ---------------- Log, status, coach ----------------
function logLine(e) {
  const el = document.createElement('div');
  el.className = e.kind;
  el.textContent = t(e.key, e.params);
  return el;
}
function log(e) {
  if (e.kind === 'rule') return; // the how-to-play notes are not part of the game log
  if (e.kind === 'ko' && e.key === 'log.ko') { koStamp(); recentKOs.push(t(e.key, e.params)); }
  logEntries.push(e);
  if (logDesc()) $('#log').prepend(logLine(e)); else $('#log').append(logLine(e));
  logScrollNewest();
}
function renderLog() {
  const lines = logEntries.filter((e) => e.kind !== 'rule').map(logLine);
  if (logDesc()) lines.reverse();
  $('#log').replaceChildren(...lines);
  logScrollNewest();
}
// Settings > General > Log Display: 'desc' (default) puts the newest line at the top, 'asc' at the bottom.
function logDesc() { try { return localStorage.getItem('opt-logorder') !== 'asc'; } catch { return true; } }
function logScrollNewest() {
  const el = $('#log');
  el.classList.toggle('desc', logDesc());
  el.scrollTop = logDesc() ? 0 : el.scrollHeight;
}

function oppStatus(key = '', params = {}, thinking = false) {
  oppState = { key, params, thinking };
  renderOppStatus();
}
// You finished your setup first: say who you wait for (it goes once the first turn starts).
let setupWaiting = ''; // the turn card's text at setup while you wait for the other player
function setupWait(on = true) {
  const name = room ? room.oppName || 'your friend' : 'PoryZero';
  setupWaiting = on ? t('ui.setupWait', { name }) : '';
  if (on) clearActions('<div class="waiting">' + esc(setupWaiting) + '</div>');
  const tn = $('#turn-info .turn-n');
  if (game?.phase === 'setup' && tn) tn.textContent = setupWaiting || t('ui.setup');
}
function renderOppStatus() {
  $('#opp-status').innerHTML = oppState.key ? (oppState.key === 'ui.aiError' ? icon('triangle-alert') : '') + esc(t(oppState.key, oppState.params)) : '';
  $('#opp-status').classList.toggle('thinking', oppState.thinking);
}

function coachMsg(key, params = {}, cls = '') {
  coachState = { key, params, cls };
  renderCoach();
}
function renderCoach() {
  const ic = { good: 'circle-check', meh: 'thumbs-up', bad: 'lightbulb' }[coachState.cls];
  // The Professor (your coach) speaks here; PoryZero is only the opponent.
  $('#coach-msg').innerHTML = `<b class="coach-who">${esc(t('ui.coachName'))}</b> ` + (ic ? icon(ic) : '') + esc(t(coachState.key, coachState.params));
  $('#coach-msg').className = coachState.cls;
}

function showWin(win) {
  winState = win;
  $('#win-meter').hidden = false;
  $('#win-fill').style.width = `${(win.score / 4) * 100}%`;
  $('#win-label').textContent = t('win.' + Math.max(0, Math.min(4, Math.round(win.score))));
}

// ---------------- Human player ----------------
function turnTips(p, actions) {
  const kinds = new Set(actions.map((a) => a.kind));
  // The situation first (only the first tip shows until the list is unfolded), then what you can do, then how.
  const tips = [];
  if (game.turn === 1) tips.push(['tip.firstTurn']);
  if (p.active?.status.confused) tips.push(['tip.confused', { m: p.active.name }]);
  if (!kinds.has('attack') && game.turn !== 1 && p.active) {
    const st = p.active.conditions().find((s) => s === 'asleep' || s === 'paralyzed');
    tips.push(st ? ['tip.cantStatus', { m: p.active.name, s: { $st: st } }] : ['tip.noEnergy', { m: p.active.name }]);
  }
  if (onlyEndLeft(actions)) tips.push(['tip.onlyEnd']);
  if (kinds.has('attack')) tips.push(['tip.attack']);
  if (kinds.has('bench')) tips.push(['tip.bench']);
  if (kinds.has('evolve')) tips.push(['tip.evolve']);
  if (kinds.has('energy')) tips.push(['tip.energy']);
  if (!onlyEndLeft(actions)) {
    if (actions.some((a) => a.card)) tips.push(['tip.drag']);
    else if (game.turn !== 1 || kinds.size > 1) tips.push(['tip.hoverHand']);
  }
  return tips;
}

// Nothing useful left: only ending the turn (or an optional retreat) remains.
const onlyEndLeft = (actions) => actions.every((a) => a.kind === 'end' || a.kind === 'retreat');

// Why a hand card has no legal play right now — shown when hovering a dimmed card.
function whyNot(c, p) {
  const o = game.opp(p), mons = game.allMons(p);
  if (game.current !== p || game.phase !== 'main') return ['why.notYourTurn'];
  if (c.kind === 'energy') return ['why.energyUsed'];
  if (c.kind === 'pokemon') {
    if (c.stage === 0) return ['why.benchFull'];
    if (game.turn <= 2) return ['why.firstTurns'];
    const base = mons.filter((m) => m.name === c.evolvesFrom);
    if (!base.length) return ['why.noBase', { from: c.evolvesFrom }];
    return ['why.justPlayed', { from: c.evolvesFrom }];
  }
  if (game.modern && c.kind === 'trainer') {
    if (c.ttype === 'supporter' && p.flags.supporter) return ['why.supporterUsed'];
    if (c.ttype === 'supporter' && game.turn === 1) return ['why.firstSupporter'];
    if (c.ttype === 'stadium') return [game.stadium?.card.name === c.name ? 'why.stadiumSame' : 'why.stadiumUsed'];
    if (c.ttype === 'tool') return ['why.toolNoTarget'];
    if (c.tkind === 'rareCandy') return [game.turn <= 2 ? 'why.firstTurns' : 'why.rareCandy'];
    return ['why.generic'];
  }
  switch (c.tkind) {
    case 'potion': case 'superPotion':
      return mons.some((m) => m.damage) ? ['why.needEnergyToHeal'] : ['why.noDamage'];
    case 'switch': return ['why.noBench'];
    case 'gust': return ['why.noOppBench'];
    case 'energyRemoval': return ['why.noOppEnergy'];
    case 'superEnergyRemoval': return ['why.serNeeds'];
    case 'energyRetrieval': return ['why.retrieval'];
    case 'computerSearch': return ['why.computerSearch'];
    case 'bill': case 'professorOak': return ['why.deckEmpty'];
    default: return ['why.generic'];
  }
}

// Dim hand cards that have no legal play in the current decision.
// The engine lists one move per card NAME (two Psychic Energy give one "attach" move, on one copy).
// Any copy with the same name stands for it, so every copy is playable and can be dragged.
const sameCard = (a, b) => a.uid === b.uid || (a.name === b.name && a.kind === b.kind && a.energyType === b.energyType);
function actCardFor(card) {
  if (!decision || !card) return card;
  const acts = decision.actions.filter((a) => a.card);
  return (acts.find((a) => a.card.uid === card.uid) || acts.find((a) => sameCard(a.card, card)))?.card || card;
}
function markPlayable() {
  const cards = decision ? decision.actions.filter((a) => a.card).map((a) => a.card) : [];
  // Not your turn: the whole hand is dimmed; it lights up again when your turn starts.
  // A pick on the table (setup, or a choice from your hand): only the cards you may choose stay lit.
  const myTurn = !!game && (game.phase === 'setup' || game.current?.idx === view);
  document.querySelectorAll('#hand .hcard').forEach((el) => {
    const c = inspectables.get('c' + el.dataset.card);
    const ok = pickCards ? !!c && pickCards.some((x) => sameCard(x, c)) : (!decision || !!(c && cards.some((x) => sameCard(x, c))));
    el.classList.toggle('unplayable', !myTurn || !ok);
    el.classList.toggle('can-play', myTurn && ok && (!!decision || !!pickCards || !!dragPick)); // bright border and arrow: you can play it now
  });
  document.querySelector('#end-slot .k-end')?.classList.toggle('go', !!decision && onlyEndLeft(decision.actions));
  // A Pokémon (or the Stadium) that can do something now glows.
  document.querySelectorAll('#you-active .mon[data-mon], #you-bench .mon[data-mon]').forEach((el) => {
    el.classList.toggle('can-act', myTurn && !!decision && monMoves(monById(Number(el.dataset.mon))).length > 0);
  });
  $('#stadium')?.classList.toggle('can-act', myTurn && !!decision && decision.actions.some((a) => a.kind === 'stadium'));
  markAbilities();
}

// Ability marks on your Pokémon: a green ▲ when its Ability can be used now, a red ▼ once it was used this turn.
const abilityUsed = new Map(); // Pokémon id -> turn its Ability was used
function markAbilities() {
  document.querySelectorAll('#you-active .mon[data-mon], #you-bench .mon[data-mon]').forEach((el) => {
    const id = Number(el.dataset.mon);
    const ready = !!decision && decision.actions.some((a) => a.kind === 'power' && a.target?.id === id);
    // Used this turn: the rules engine's own record (kept across a page refresh), or the move you just made.
    const me = game?.players[view];
    // Only a Pokémon whose current card has an Ability (an evolved one may have none) shows the used mark.
    const hasPower = !!game?.allMons?.(me)?.find((m) => m.id === id)?.card?.power;
    const used = !ready && !!game && hasPower && (!!me?.flags?.powers?.[id] || abilityUsed.get(id) === game.turn) && game.current === me;
    const top = el.querySelector('.top-card');
    let mark = top?.querySelector('.ab-mark');
    if (!ready && !used) { mark?.remove(); return; }
    if (!top) return;
    if (!mark) { mark = document.createElement('span'); top.append(mark); }
    mark.className = `ab-mark ${ready ? 'ready' : 'used'}`;
    mark.title = ready ? 'Ability ready to use' : 'Ability used this turn';
  });
}

function highlight(act, on) {
  const sels = [];
  if (act.card) sels.push(`[data-card="${act.card.uid}"]`, `#hand [data-uids~="${act.card.uid}"]`);
  if (act.target) sels.push(`[data-mon="${act.target.id}"]`);
  if (act.kind === 'attack' || act.kind === 'retreat') sels.push('#you-active .mon');
  for (const sel of sels) document.querySelectorAll(sel).forEach((el) => el.classList.toggle('hl', on));
}

let tipsOpen = false;
function renderDecision() {
  if (!decision) return;
  const { actions, ranking, p } = decision;
  // The most relevant tip shows; the rest fold away so the moves keep the room.
  const tips = turnTips(p, actions);
  $('#tips').classList.toggle('open', tipsOpen);
  const more = () => t(tipsOpen ? 'ui.lessTips' : tips.length === 2 ? 'ui.moreTip' : 'ui.moreTips', { n: tips.length - 1 });
  $('#tips').innerHTML = tips.map(([k, prm]) => `<li>${esc(t(k, prm))}</li>`).join('')
    + (tips.length > 1 ? `<li class="tips-more"><button class="linkish" aria-controls="tips" aria-expanded="${tipsOpen}">${esc(more())}</button></li>` : '');
  const tb = $('#tips .tips-more button');
  tb?.addEventListener('click', () => {
    tipsOpen = !tipsOpen;
    $('#tips').classList.toggle('open', tipsOpen);
    tb.setAttribute('aria-expanded', String(tipsOpen));
    tb.textContent = more();
  });
  const box = $('#actions');
  box.innerHTML = '';
  $('#end-slot').innerHTML = '';
  const button = (a) => {
    const b = document.createElement('button');
    b.className = `act k-${a.kind}`;
    const prob = ranking && $('#opt-hints').checked ? ranking.probabilities[a.key] ?? 0 : null;
    const best = prob != null && a.key === ranking.choice;
    if (best) b.classList.add('best');
    const offType = a.kind === 'energy' && isOffType(a);
    const note = offType ? `<span class="note" title="${esc(t('tip.offType'))}">${esc(t('ui.onlyColorless'))}</span>` : '';
    const rate = prob != null ? `<span class="pct">${pct(prob)}</span><span class="track"><i style="width:${Math.round(prob * 100)}%"></i></span>` : '';
    const pick = best ? `<span class="pick">${esc(t('ui.profPick'))}</span>` : '';
    b.innerHTML = `${actLead(a, p)}<span class="lbl"><span class="txt">${esc(t(a.label.key, a.label.params))}</span>${note}${pick}</span>${rate}`;
    b.onmouseenter = () => highlight(a, true);
    b.onmouseleave = () => highlight(a, false);
    b.onclick = () => decision.pick(a);
    return b;
  };
  for (const kind of KIND_ORDER) {
    const group = actions.filter((a) => a.kind === kind);
    if (!group.length) continue;
    const g = document.createElement('div');
    g.className = 'act-group';
    g.innerHTML = `<div class="act-head">${esc(t(kind === 'power' && game.modern ? 'group.ability' : 'group.' + kind))}</div>`;
    group.forEach((a) => g.append(button(a)));
    box.append(g);
  }
  const end = actions.find((a) => a.kind === 'end');
  updateUndoUI();
  $('#undo-btn')?.addEventListener('click', undoLast);
  if (end) $('#end-slot').append(button(end));
  markPlayable();
}

// What leads each move: the Energy symbol, the attacker's type, or a small picture of the card the move is about.
function actLead(a, p) {
  if (a.kind === 'energy' && !a.card.energyType.includes('|')) return `<span class="lead">${energyIcon(a.card.energyType)}</span>`;
  if (a.kind === 'attack') return `<span class="lead">${energyIcon(p.active?.card.type || 'Colorless')}</span>`;
  const c = a.card || (a.kind === 'stadium' ? game.stadium?.card : a.kind === 'power' || a.kind === 'retreat' ? a.target?.card : null);
  return c?.img ? `<span class="lead thumb"><img src="${c.img}" alt="" loading="lazy"></span>` : '<span class="lead"></span>';
}

// An Energy that none of the target's attacks asks for by type: legal, but it only pays for ★ (Colorless) costs.
const isOffType = (a) => a.card.energyType !== 'Colorless' && !a.target.card.attacks.some((x) => x.cost.some((c) => isType(a.card.energyType, c)));

const TTYPE_ICON = { item: 'backpack', supporter: 'user', stadium: 'landmark', tool: 'wrench' };
const KIND_ORDER = ['attack', 'energy', 'evolve', 'bench', 'power', 'trainer', 'stadium', 'retreat'];
const KIND_ICON = { attack: 'swords', energy: 'zap', evolve: 'chevrons-up', bench: 'circle-plus', trainer: 'backpack', retreat: 'arrow-left-right', end: 'skip-forward', power: 'sparkles', stadium: 'landmark' };

function clearActions(html = '') {
  $('#actions').innerHTML = html;
  $('#end-slot').innerHTML = '';
}

// Choosing on the table instead of in a window: a Pokémon on the board (the new Active, where an Energy goes,
// which one to discard) or cards in your hand (what Ultra Ball discards). Click to select, click again to
// unselect; Confirm (in the side bar) answers. Only the cards you may pick light up; the rest work as usual
// (click to look at them).
//   targets: [{ id, mon? , card? }]  max: how many may be picked  noneOk: Confirm with nothing picked is allowed
//   words: other answers shown as buttons (a number, "Yes")
let pickDraw = null; // draws the marks again after the board is redrawn
function chooseOnTable(prompt, { targets, max = 1, noneOk = false, words = [], instant = false }) {
  return new Promise((resolve) => {
    inspect(null);
    // Draw the board first: a card taken by the last pick (Ultra Ball's first discard) leaves the hand now.
    try { render(); } catch { /* drawn again later */ }
    const chosen = []; // option ids, in the order picked
    const handIds = (el) => (el.dataset.uids || el.dataset.card || '').split(' ').filter(Boolean);
    // Each option is one copy: a card in your hand stands for every copy with the same picture (data-uids).
    const optFor = (uid) => targets.find((o) => o.card && String(o.card.uid) === String(uid));
    const optsOfHandCard = (el) => {
      const uids = handIds(el);
      const direct = targets.filter((o) => o.card && uids.includes(String(o.card.uid)));
      if (direct.length) return direct;
      // One option per name (a pick of one card): it stands for the whole stack.
      const c = inspectables.get('c' + el.dataset.card);
      return c ? targets.filter((o) => o.card && sameCard(o.card, c)).slice(0, 1) : [];
    };
    const elsFor = () => {
      const out = [];
      document.querySelectorAll('.mon[data-mon]').forEach((el) => {
        const o = targets.find((x) => x.mon && String(x.mon.id) === el.dataset.mon);
        if (o) out.push({ el, opts: [o] });
      });
      document.querySelectorAll('#hand .hcard').forEach((el) => {
        const opts = optsOfHandCard(el);
        if (opts.length) out.push({ el, opts });
      });
      return out;
    };
    const title = esc(t(prompt.title, prompt.params));
    const text = esc(t(prompt.text, prompt.params));
    // Only the cards you may pick stay lit in your hand; the rest are greyed out until the pick ends.
    pickCards = targets.filter((o) => o.card).map((o) => o.card);
    markPlayable();
    const help = instant ? (prompt.title === 'ui.retreatTitle' || prompt.kind === 'promote' ? 'Click a Benched Pokémon to make it Active.' : targets.every((o) => o.card) ? (prompt.kind === 'discard' ? 'Click a card to discard it.' : 'Click a card to choose it.') : 'Click a Pokémon to attach the next Energy.') : max > 1 ? `Click up to ${max}. Click again to unselect.` : 'Click one. Click again to unselect.';
    clearActions('<div class="waiting">…</div>');
    document.getElementById('tp-float')?.remove();
    const panel = document.createElement('div');
    panel.id = 'tp-float';
    panel.innerHTML = `<div class="tp-title">${title}</div><p class="tp-text">${text}</p>
      <p class="tp-help">${esc(help)}</p><p class="tp-count"></p>
      <div class="tp-btns">${words.map((o) => `<button class="opt-word" data-word="${esc(o.id)}">${esc(t(o.label.key, o.label.params))}</button>`).join('')}
      <button class="primary" data-tp-ok disabled ${instant ? 'style="display:none"' : ''}>${esc(t('ui.confirm'))}</button></div>`;
    document.body.append(panel);
    const place = () => placeInfoPanel(panel); // above the played card, in the opponent's half
    window.addEventListener('resize', place);
    const ok = panel.querySelector('[data-tp-ok]');
    const draw = () => {
      for (const { el, opts } of elsFor()) {
        el.classList.add('tp-target');
        const n = opts.filter((o) => chosen.includes(o.id)).length;
        el.classList.toggle('tp-on', n > 0);
        let badge = el.querySelector(':scope > .tp-badge, .top-card > .tp-badge');
        const host = el.querySelector('.top-card') || el;
        if (n > 0) {
          if (!badge) { badge = document.createElement('span'); badge.className = 'tp-badge'; host.append(badge); }
          badge.textContent = max > 1 && opts.length > 1 ? `✓${n}` : '✓';
        } else badge?.remove();
      }
      const okNow = chosen.length > 0 ? chosen.length <= max : noneOk;
      if (ok) ok.disabled = !okNow;
      const cnt = panel.querySelector('.tp-count');
      if (cnt) cnt.textContent = max > 1 ? `${chosen.length} of ${max} picked` : '';
      place();
    };
    let finish = (answer) => {
      pickDraw = null;
      panel.remove();
      if (tableCard) placeTableCard(tableCard.el);
      pickCards = null;
      markPlayable();
      window.removeEventListener('resize', place);
      document.removeEventListener('click', onClick, true);
      document.querySelectorAll('.tp-target').forEach((el) => { el.classList.remove('tp-target', 'tp-on'); el.querySelectorAll('.tp-badge').forEach((b) => b.remove()); });
      clearActions('<div class="waiting">…</div>');
      resolve(answer);
    };
    // Clicks on a pickable card are handled here first, so they never open the card or start a drag.
    const onClick = (e) => {
      const el = e.target.closest?.('.tp-target');
      if (!el) return;
      e.preventDefault(); e.stopPropagation();
      if (Date.now() - lastDragAt < 300) return; // the click that ends a drag is not a pick
      const hit = elsFor().find((x) => x.el === el);
      if (!hit) return;
      const mine = hit.opts.map((o) => o.id);
      // Instant mode (attach from the discard pile): one click answers the pick at once.
      if (instant) { finish([mine[0]]); return; }
      const have = mine.filter((id) => chosen.includes(id));
      const free = mine.filter((id) => !chosen.includes(id));
      if (max === 1) {
        const was = chosen[0];
        chosen.length = 0;
        if (!mine.includes(was)) chosen.push(mine[0]);
      } else if (free.length && chosen.length < max) chosen.push(free[0]); // one more copy of this card
      else for (const id of have) chosen.splice(chosen.indexOf(id), 1); // all copies picked (or no room): unselect
      draw();
    };
    document.addEventListener('click', onClick, true);
    // A new Active Pokémon (after a Knock Out, or a switch): you may also drag a Benched Pokémon onto the Active Spot.
    const promote = instant && (prompt.kind === 'promote' || prompt.title === 'ui.retreatTitle');
    const onDown = (e) => {
      const el = e.target.closest?.('#you-bench .mon.tp-target');
      if (!el || e.button !== 0 || drag) return;
      const hit = elsFor().find((x) => x.el === el);
      const mon = hit?.opts[0]?.mon;
      if (!mon) return;
      e.preventDefault();
      const id = hit.opts[0].id;
      dragPick = { cards: [], zones: [{ el: () => $('#you-active'), drop: () => { dragPick = null; finish([id]); } }] };
      drag = { el, card: mon.card, pick: true, x0: e.clientX, y0: e.clientY, started: false };
      // Let go somewhere else (or no drag at all): the drop zone goes away again.
      document.addEventListener('pointerup', () => setTimeout(() => { if (!drag && dragPick?.cards?.length === 0) dragPick = null; }), { once: true });
    };
    if (promote) document.addEventListener('pointerdown', onDown, true);
    const offDown = () => document.removeEventListener('pointerdown', onDown, true);
    const finish0 = finish;
    finish = (answer) => { offDown(); if (dragPick?.cards?.length === 0) dragPick = null; finish0(answer); };
    pickDraw = draw;
    draw();
    ok.onclick = () => { if (!ok.disabled) finish(chosen.length ? [...chosen] : []); };
    panel.querySelectorAll('[data-word]').forEach((b) => (b.onclick = () => finish({ word: b.dataset.word })));
  });
}
// Energy on your Pokémon in play, moved or discarded by dragging (Rapid Vernier, Solar Transfer, Bellowing Thunder).
// A box at the top of the board, over PoryZero's Bench, says what to do and has Confirm. Press on an Energy symbol under
// one of your Pokémon: it turns into its Energy card under the pointer. Let go on a Pokémon it may go to (every other
// card is dimmed while you drag) and it moves there; let go anywhere else and it goes back where it started.
// Discard: the box has one slot per Energy you may discard. Drop Energy in a slot (or just click its symbol: it goes
// to the next empty slot); click a full slot to put it back.
//   prompt: { mode: 'move' | 'discard', title, text, params, sources: [Mon], energy: [card], targets?: [Mon], max? }
//   answer: move: [{ uid, to }] (to: the id of the Pokémon it ends on); discard: [uid]
function energyStage(prompt) {
  return new Promise((resolve) => {
    try { render(); } catch { /* drawn again later */ }
    inspect(null);
    const { mode, sources = [], targets = [] } = prompt;
    const allowed = new Map((prompt.energy || []).map((c) => [String(c.uid), c]));
    const home = new Map(); // uid -> the Pokémon it started on
    for (const m of sources) for (const c of m.energy) if (allowed.has(String(c.uid))) home.set(String(c.uid), m);
    for (const u of [...allowed.keys()]) if (!home.has(u)) allowed.delete(u);
    const at = new Map(home); // move: uid -> the Pokémon it is on now
    const slots = mode === 'discard' ? Array.from({ length: Math.min(prompt.max ?? allowed.size, allowed.size) }, () => null) : [];
    const mons = [...new Set([...sources, ...targets])];
    const monEl = (m) => document.querySelector(`.mon[data-mon="${m.id}"]`);
    const moves = () => [...at].filter(([u, m]) => home.get(u) !== m);
    const inSlot = (u) => slots.some((s) => s && String(s.uid) === u);

    const box = document.createElement('div');
    box.id = 'es-float';
    box.innerHTML = `<div class="tp-title">${esc(t(prompt.title, prompt.params))}</div>
      ${prompt.info ? `<p class="es-info">${esc(prompt.info)}</p>` : ''}
      <p class="tp-text">${esc(t(prompt.text, prompt.params))}</p>
      ${slots.length ? `<div class="es-slots">${slots.map((_, i) => `<div class="es-slot" data-slot="${i}"></div>`).join('')}</div>` : ''}
      <div class="tp-btns"><span class="tp-count"></span><button class="primary" data-es-ok>${esc(t('ui.confirm'))}</button></div>`;
    document.body.append(box);
    // At the top of the board, over PoryZero's Bench, so your own Pokémon stay in view.
    const place = () => {
      const b = document.querySelector('#opp-bench')?.getBoundingClientRect();
      const w = box.offsetWidth;
      const x = b ? b.left + b.width / 2 - w / 2 : (innerWidth - w) / 2;
      box.style.left = `${Math.round(Math.max(8, Math.min(x, innerWidth - w - 8)))}px`;
      box.style.top = `${Math.round(Math.max(8, b ? b.top : 8))}px`;
    };

    // One symbol per Energy card; the ones you may drag are marked.
    const icon = (c) => (specialIconOf(c) ? cardEnergyIcon(c) : energyIcon(String(c.energyType || 'Colorless').split('|')[0]))
      .replace('<span class="ei', `<span data-euid="${c.uid}" class="${allowed.has(String(c.uid)) ? 'es-drag ' : ''}ei`);
    const shownOn = (m) => {
      const own = m.energy.filter((c) => {
        const u = String(c.uid);
        if (!allowed.has(u)) return true;
        return mode === 'move' ? at.get(u) === m : !inSlot(u);
      });
      const came = mode === 'move' ? [...at].filter(([u, x]) => x === m && home.get(u) !== m).map(([u]) => allowed.get(u)) : [];
      return [...own, ...came];
    };
    const draw = () => {
      for (const m of mons) {
        const el = monEl(m);
        if (!el) continue;
        el.classList.add('es-mon');
        const host = el.querySelector('.top-card') || el;
        const list = shownOn(m);
        let row = host.querySelector('.en-row');
        if (!row && list.length) { row = document.createElement('div'); row.className = 'en-row'; host.append(row); }
        if (row) row.innerHTML = list.map(icon).join('');
        // Energy cards tucked under the Pokémon follow the symbols.
        const here = new Set(list.map((c) => String(c.uid)));
        el.querySelectorAll('.tucked[data-cuid]').forEach((tk) => { if (allowed.has(tk.dataset.cuid)) tk.style.visibility = here.has(tk.dataset.cuid) ? '' : 'hidden'; });
      }
      box.querySelectorAll('.es-slot').forEach((s, i) => {
        const c = slots[i];
        s.classList.toggle('full', !!c);
        // A round slot holds the Energy's own round icon; its name shows on hover.
        s.innerHTML = c ? (specialIconOf(c) ? cardEnergyIcon(c) : energyIcon(String(c.energyType || 'Colorless').split('|')[0])) : '';
        s.title = c ? cardName(c) : '';
      });
      const n = mode === 'move' ? moves().length : slots.filter(Boolean).length;
      box.querySelector('.tp-count').textContent = mode === 'move' ? (n ? `${n} Energy moved` : '') : `${n} of ${slots.length}`;
      // Confirm waits until at least `min` slots are full ("discard 2": both).
      box.querySelector('[data-es-ok]').disabled = mode === 'discard' && n < Math.min(prompt.min || 0, slots.length);
      place();
    };

    let drag = null;
    const clearMarks = () => {
      document.body.classList.remove('es-dragging');
      document.querySelectorAll('.es-dim, .es-ok, .es-over').forEach((x) => x.classList.remove('es-dim', 'es-ok', 'es-over'));
      box.classList.remove('es-hot');
    };
    const okTarget = (m) => mode === 'move' && m && targets.includes(m) && m !== drag?.from;
    const under = (e) => {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      if (!el) return null;
      if (mode === 'discard') return box.contains(el) ? (el.closest('.es-slot') || box) : null;
      const me = el.closest('.mon[data-mon]');
      const m = me && mons.find((x) => String(x.id) === me.dataset.mon);
      return okTarget(m) ? me : null;
    };
    const onMove = (e) => {
      if (!drag) return;
      drag.g.style.transform = `translate(${e.clientX - drag.w / 2}px, ${e.clientY - drag.h / 2}px)`;
      const hit = under(e);
      document.querySelectorAll('.es-over').forEach((x) => x !== hit && x.classList.remove('es-over'));
      hit?.classList.add('es-over');
    };
    const onDown = (e) => {
      const ic = e.target.closest?.('.es-drag[data-euid]');
      if (!ic || (e.button ?? 0) > 0) return;
      e.preventDefault(); e.stopPropagation();
      const u = ic.dataset.euid, c = allowed.get(u);
      if (!c) return;
      const from = mode === 'move' ? at.get(u) : home.get(u);
      const g = document.createElement('div');
      g.className = 'es-ghost';
      g.innerHTML = `<img src="${c.img}" alt="" draggable="false">`;
      document.body.append(g);
      drag = { u, c, from, g, w: g.offsetWidth, h: g.offsetHeight, x0: e.clientX, y0: e.clientY };
      ic.style.visibility = 'hidden';
      document.body.classList.add('es-dragging');
      // Only where it may go stays bright.
      if (mode === 'move') {
        document.querySelectorAll('#table .mon[data-mon]').forEach((el) => {
          const m = mons.find((x) => String(x.id) === el.dataset.mon);
          el.classList.toggle('es-ok', okTarget(m));
          el.classList.toggle('es-dim', !okTarget(m));
        });
      } else {
        document.querySelectorAll('#table .mon[data-mon]').forEach((el) => el.classList.add('es-dim'));
        box.classList.add('es-hot');
      }
      try { ic.releasePointerCapture?.(e.pointerId); } catch { /* not captured */ }
      onMove(e);
    };
    const onUp = (e) => {
      if (!drag) return;
      const { u, c, g } = drag;
      // Discard: a plain click on an Energy symbol (no drag) sends it to the next empty box too.
      const clicked = Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 6;
      const hit = mode === 'discard' && clicked ? box : under(e);
      if (mode === 'move') {
        const m = hit && mons.find((x) => String(x.id) === hit.dataset.mon);
        const count = moves().filter(([k]) => k !== u).length;
        if (m && (home.get(u) === m || prompt.max == null || count < prompt.max)) at.set(u, m);
        else at.set(u, home.get(u)); // let go anywhere else: back where it started
      } else if (hit) {
        const i = hit.dataset?.slot != null && !slots[Number(hit.dataset.slot)] ? Number(hit.dataset.slot) : slots.indexOf(null);
        if (i >= 0) slots[i] = c;
      }
      g.remove();
      drag = null;
      clearMarks();
      // The click that ends a drag must not open the card.
      const eat = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
      document.addEventListener('click', eat, { capture: true, once: true });
      setTimeout(() => document.removeEventListener('click', eat, { capture: true }), 0);
      draw();
    };
    const finish = () => {
      if (drag) { drag.g.remove(); drag = null; }
      clearMarks();
      pickDraw = null;
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('resize', place);
      document.querySelectorAll('.es-mon').forEach((x) => x.classList.remove('es-mon'));
      box.remove();
      try { render(); } catch { /* the game redraws on its next step */ }
      resolve(mode === 'move' ? moves().map(([uid, m]) => ({ uid, to: m.id })) : slots.filter(Boolean).map((c) => String(c.uid)));
    };
    box.addEventListener('click', (e) => {
      const okb = e.target.closest('[data-es-ok]');
      if (okb) return okb.disabled ? undefined : finish();
      const s = e.target.closest('.es-slot.full');
      if (s) { slots[Number(s.dataset.slot)] = null; draw(); } // put it back on its Pokémon
    });
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('resize', place);
    pickDraw = draw;
    draw();
  });
}

// A short box in the middle of the board: a title, a line of text, and Confirm (or it closes by itself).
function floatBox({ title, text, confirm = true, ms = 1800 }) {
  return new Promise((resolve) => {
    document.getElementById('tp-float')?.remove();
    const box = document.createElement('div');
    box.id = 'tp-float';
    box.innerHTML = `<div class="tp-title">${esc(title)}</div><p class="tp-text">${esc(text)}</p>`
      + (confirm ? `<div class="tp-btns"><button class="primary" data-tp-ok>${esc(t('ui.confirm'))}</button></div>` : '');
    document.body.append(box);
    const a = document.querySelector('#you-active') || document.querySelector('#board');
    const r = a?.getBoundingClientRect();
    const x = r ? r.left + r.width / 2 - box.offsetWidth / 2 : (innerWidth - box.offsetWidth) / 2;
    const y = r ? r.top + r.height / 2 - box.offsetHeight / 2 : (innerHeight - box.offsetHeight) / 2;
    box.style.left = `${Math.round(Math.max(8, Math.min(x, innerWidth - box.offsetWidth - 8)))}px`;
    box.style.top = `${Math.round(Math.max(8, y))}px`;
    const done = () => { box.remove(); resolve(); };
    if (confirm) box.querySelector('[data-tp-ok]').onclick = done;
    else setTimeout(done, ms);
  });
}
// No Basic Pokémon in the opening hand: your hand stays on show until you confirm; then it is shuffled back
// and 7 new cards come. The other player's mulligan is only announced.
async function showMulligan(p, n) {
  try { render(); } catch { /* drawn again later */ }
  const name = t('pl.' + p.idx) === 'You' ? null : t(`pl.${p.idx}`);
  if (p.idx === view && !(room && p.idx !== (room.role === 'guest' ? 1 : 0))) {
    await floatBox({ title: `Mulligan${n > 1 ? ' ' + n : ''}`, text: 'No Basic Pokémon in your hand. Your hand goes back into your deck, the deck is shuffled, and you draw 7 new cards. Your opponent may draw 1 extra card.' });
  } else {
    await floatBox({ title: 'Mulligan', text: `${name || 'Your opponent'} has no Basic Pokémon and draws a new hand.`, confirm: false, ms: 1600 });
  }
}

// Can this question be answered on the table? Pokémon on the board, or cards that are all in your hand.
function tableTargets(prompt, p) {
  const pictured = prompt.options.filter((o) => !o.label);
  if (!pictured.length || pictured.some((o) => o.back)) return null;
  if (pictured.every((o) => o.mon)) return pictured;
  const hand = game?.players[view]?.hand || [];
  if (p === game?.players[view] && !prompt.show && pictured.every((o) => o.card && hand.includes(o.card))) return pictured;
  return null;
}

// Picks left from a series filled in one window: { key, queue: [ids] }. Only card picks from your deck, hand or
// discard pile take part; other questions in between (which Pokémon gets it) still ask.
let series = null;
// Damage counters you placed in one window: Pokémon id -> counters still to hand to the rules engine.
let counterPlan = null;
// Damage counters on the board: the damage left shows right of your Active Pokémon, with a Confirm button.
// Each target gets a "- 10 +" bar at the bottom of its card. Starts at 0, never below 0.
let ctrDraw = null; // redraws the bars after the board is drawn again
function chooseCounters(prompt) {
  const total = prompt.params.n * 10;
  const mons = prompt.options.map((o) => o.mon);
  const put = new Map(mons.map((m) => [String(m.id), 0]));
  const used = () => [...put.values()].reduce((a, b) => a + b, 0);
  // The attack's own damage is already on the Active Pokémon: show it now, before the counters and any Knock Out.
  try { render(); } catch (err) { console.error('counters: render failed', err); }
  return new Promise((resolve) => {
    inspect(null);
    const panel = document.createElement('div');
    panel.id = 'ctr-panel';
    panel.innerHTML = `<p class="ctr-help">${esc(t('ui.counterHelp', { c: prompt.params.c || '' }))}</p>
      <div class="ctr-pool"><span class="ctr-left"></span><small>${esc(t('ui.counterLeft'))}</small></div>
      <button class="primary" data-confirm disabled>${esc(t('ui.confirm'))}</button>`;
    document.body.append(panel);
    const ok = panel.querySelector('[data-confirm]');
    const place = () => {
      const a = document.querySelector('#you-active .top-card') || document.querySelector('#you-active');
      if (!a) return;
      const r = a.getBoundingClientRect();
      panel.style.left = `${Math.round(r.right + 24)}px`;
      panel.style.top = `${Math.round(r.top + r.height / 2 - panel.offsetHeight / 2)}px`;
    };
    const monEl = (id) => document.querySelector(`#opp-active .mon[data-mon="${id}"], #opp-bench .mon[data-mon="${id}"]`);
    const draw = () => {
      panel.querySelector('.ctr-left').textContent = total - used();
      for (const m of mons) {
        const el = monEl(m.id), top = el?.querySelector('.top-card');
        if (!top) continue;
        el.classList.add('ctr-target');
        let bar = top.querySelector('.ctr-bar');
        if (!bar) {
          bar = document.createElement('span');
          bar.className = 'ctr-bar';
          bar.innerHTML = `<button type="button" data-ctr="-1" data-ctr-id="${m.id}">&minus;</button><b></b><button type="button" data-ctr="1" data-ctr-id="${m.id}">+</button>`;
          top.append(bar);
        }
        const n = put.get(String(m.id));
        bar.querySelector('b').textContent = n;
        // HP left after the planned damage, shown live (never below 0).
        const hpNow = Math.max(0, m.hpLeft - n), ratio = m.maxHp ? hpNow / m.maxHp : 0;
        const hpText = el.querySelector('.hptext');
        if (hpText) hpText.textContent = `${hpNow}`;
        const hpBar = el.querySelector('.hpbar');
        if (hpBar) {
          hpBar.classList.toggle('low', ratio <= 0.3);
          hpBar.classList.toggle('mid', ratio > 0.3 && ratio <= 0.6);
          if (hpBar.firstElementChild) hpBar.firstElementChild.style.width = `${ratio * 100}%`;
        }
        bar.querySelector('[data-ctr="-1"]').disabled = n <= 0;
        bar.querySelector('[data-ctr="1"]').disabled = used() >= total;
      }
      // Done when all are placed, or when no Pokémon can take another one.
      ok.disabled = used() !== total;
      place();
    };
    // The bar buttons are handled here first, so a click never reaches the card under them.
    const onClick = (e) => {
      const b = e.target.closest?.('[data-ctr]');
      if (!b) return;
      e.preventDefault(); e.stopPropagation();
      const id = b.dataset.ctrId, m = mons.find((x) => String(x.id) === id);
      if (!m) return;
      const step = Number(b.dataset.ctr) * 10;
      if (step > 0 && used() < total) put.set(id, put.get(id) + 10);
      if (step < 0 && put.get(id) > 0) put.set(id, put.get(id) - 10);
      draw();
    };
    const onResize = () => place();
    document.addEventListener('click', onClick, true);
    window.addEventListener('resize', onResize);
    ctrDraw = draw;
    ok.onclick = () => {
      if (ok.disabled) return;
      ctrDraw = null;
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('resize', onResize);
      panel.remove();
      document.querySelectorAll('.ctr-target').forEach((el) => {
        el.classList.remove('ctr-target');
        el.querySelectorAll('.ctr-bar').forEach((x) => x.remove());
      });
      counterPlan = new Map([...put].filter(([, n]) => n > 0).map(([id, n]) => [id, n / 10]));
      const first = [...counterPlan.keys()][0];
      counterPlan.set(first, counterPlan.get(first) - 1);
      resolve(first);
    };
    draw();
  });
}
const seriesKey = (pr) => { if (!['search', 'discard'].includes(pr.kind) || !pr.options.some((o) => o.card)) return null; try { const { k, ...rest } = pr.params || {}; return `||`; } catch { return null; } };

// ---------------- Opening picks: drag a lit card from your hand to the Active Spot or the Bench ----------------
function setupBanner(text, onConfirm) {
  let el = document.getElementById('setup-banner');
  if (!el) { el = document.createElement('div'); el.id = 'setup-banner'; document.body.append(el); }
  el.innerHTML = `<span>${esc(text)}</span>${onConfirm ? `<button class="primary">${esc(t('ui.confirm'))}</button>` : ''}`;
  if (onConfirm) el.querySelector('button').onclick = onConfirm;
  placeSetupBanner();
  return el;
}
// Sit just above the board's middle line (the top of your half), so it never hides the other side's Bench.
function placeSetupBanner() {
  const el = document.getElementById('setup-banner'), mat = document.querySelector('.mat.you');
  if (!el || !mat) return;
  const line = mat.getBoundingClientRect().top;
  el.style.top = Math.max(64, line - el.offsetHeight - 10) + 'px';
}
window.addEventListener('resize', placeSetupBanner);
function endSetupPick() {
  document.getElementById('setup-banner')?.remove();
  document.querySelectorAll('.setup-zone').forEach((z) => z.classList.remove('setup-zone'));
  dragPick = null; pickCards = null;
  markPlayable();
}
function dragSetupActive(targets) {
  return new Promise((resolve) => {
    inspect(null);
    setupBanner(t('ui.setupDragActive'));
    const cards = targets.map((o) => o.card);
    pickCards = cards;
    $('#you-active').classList.add('setup-zone');
    dragPick = { cards, zones: [{ el: () => $('#you-active'), drop: (card) => {
      const id = (targets.find((o) => o.card === card) || targets[0]).id;
      endSetupPick();
      resolve(id);
    } }] };
    markPlayable();
  });
}
// One Basic at a time to the Bench; Confirm ends it (the engine asks again after each card, so the table updates).
function dragSetupBench(left) {
  return new Promise((resolve) => {
    inspect(null);
    setupBanner(t('ui.setupDragBench'), () => { dragPick = null; pickCards = null; resolve(null); });
    pickCards = left;
    $('#you-bench').classList.add('setup-zone');
    dragPick = { cards: left, zones: [{ el: () => $('#you-bench'), drop: (card) => { dragPick = null; resolve(card.uid); } }] };
    markPlayable();
  });
}

class HumanController {
  constructor(myGame) { this.myGame = myGame; this.n = 0; this.lastWinTurn = -1; }

  async chooseAction(g, p, actions) {
    if (this.myGame !== gameId) return stale();
    await handoff(p);
    if (this.myGame !== gameId) return stale();
    series = null;
    const id = ++this.n;
    return new Promise((resolve) => {
      decision = {
        actions, p, ranking: null,
        pick: (a) => {
          highlight(a, false);
          rememberForUndo(g, a);
          if (a.kind === 'power' && a.target) abilityUsed.set(a.target.id, g.turn);
          const ranking = decision.ranking;
          decision = null;
          if (drag) endDrag(true);
          markPlayable();
          this.n++;
          clearActions('<div class="waiting">…</div>');
          $('#tips').innerHTML = '';
          if ($('#opt-coach').checked && !room && !hotseat) this.feedback(a, actions, ranking);
          resolve(a);
        },
        cancel: () => { guestCut++; decision = null; clearActions(''); resolve(null); },
      };
      renderDecision();

      if (hotseat || room || (!$('#opt-coach').checked && !$('#opt-hints').checked)) return;
      const withWin = this.lastWinTurn !== g.turn;
      coachMsg('coach.thinking');
      rankActions(g, p, actions, { withWinChance: withWin }).then((r) => {
        if (id !== this.n || this.myGame !== gameId || !decision) return;
        if (withWin && r.win) { this.lastWinTurn = g.turn; showWin(r.win); }
        decision.ranking = r.action;
        renderDecision();
        if ($('#opt-hints').checked) {
          const best = actions.find((a) => a.key === r.action.choice);
          coachMsg('coach.suggests', { a: { $t: best.label }, p: pct(r.action.probabilities[r.action.choice] ?? 0) });
        } else coachMsg('coach.ready');
      }).catch((err) => coachMsg('coach.unavailable', { e: err.message }, 'bad'));
    });
  }

  feedback(chosen, actions, ranking) {
    if (!ranking) return coachMsg('coach.tooFast');
    const best = actions.find((a) => a.key === ranking.choice);
    const pc = ranking.probabilities[chosen.key] ?? 0, pb = ranking.probabilities[ranking.choice] ?? 0;
    let key, cls;
    if (chosen.key === ranking.choice) { key = 'coach.agree'; cls = 'good'; }
    else if (pc >= pb * 0.5) { key = 'coach.ok'; cls = 'meh'; }
    else { key = 'coach.bad'; cls = 'bad'; }
    const params = { a: { $t: chosen.label }, b: { $t: best.label }, pb: pct(pb), pc: pct(pc) };
    coachMsg(key, params, cls);
    log({ key: 'coach.prefix', params: { m: { $t: { key, params } } }, kind: 'coach' });
  }

  async choose(g, p, prompt) {
    if (this.myGame !== gameId) return stale();
    await handoff(p);
    if (this.myGame !== gameId) return stale();
    // Draw the board before asking: what just happened (Risky Ruins' 2 damage counters) shows behind the question.
    try { render(); } catch { /* drawn again later */ }
    // Cards just discarded from your hand (Ultra Ball) land on the pile before the next window opens.
    // The next pick of a series is answered at once, so both discards fly together.
    const sKey = seriesKey(prompt);
    if (!(series && sKey && series.key === sKey)) {
      await discardChain;
      if (this.myGame !== gameId) return stale();
    }
    return this.choose2(g, p, prompt);
  }

  choose2(g, p, prompt) {
    // The next pick of a series you already filled in one window (a card that takes 2): answered for you.
    const sKey = seriesKey(prompt);
    if (series && sKey) {
      const next = series.key === sKey ? series.queue[0] : undefined;
      if (next !== undefined && prompt.options.some((o) => o.id === next)) { series.queue.shift(); if (!series.queue.length) series = null; return Promise.resolve(next); }
      series = null;
    }
    // Damage counters: all placed in one window, then each later "counter k of n" is answered from that plan.
    if (prompt.kind === 'counter') {
      const ids = prompt.options.map((o) => o.id);
      if (counterPlan && prompt.params?.k > 1) {
        const id = ids.find((x) => counterPlan.get(x) > 0);
        if (id) { counterPlan.set(id, counterPlan.get(id) - 1); return Promise.resolve(id); }
      }
      counterPlan = null;
      if (prompt.options.every((o) => o.mon) && prompt.params?.n > 1) return chooseCounters(prompt);
    } else counterPlan = null;
    if (prompt.kind === 'prize') return choosePrize(prompt);
    if (prompt.kind === 'rps') return chooseRps(prompt);
    if (prompt.kind === 'setup-active' && prompt.options.every((o) => o.card)) {
      const seat = tableTargets(prompt, p);
      return seat ? dragSetupActive(seat) : chooseActiveStage(prompt);
    }
    if (prompt.kind === 'attachOneOf' && prompt.options.every((o) => o.card && o.mon)) return chooseAttachOneOf(prompt);
    if (prompt.kind === 'moveEnergy' && prompt.options.every((o) => o.card && o.from && o.mon)) return chooseMoveEnergy(prompt);
    // A Pokémon on the board, or cards from your hand: pick them where they are, then Confirm.
    const onTable = tableTargets(prompt, p);
    if (onTable) {
      const noneOk = prompt.options.some((o) => o.id === 'none');
      const words = prompt.options.filter((o) => o.label && o.id !== 'none');
      const of = onTable[0].card ? Math.max(1, Math.min(prompt.of || 1, onTable.length)) : 1;
      return chooseOnTable(prompt, { targets: onTable, max: of, noneOk, words, instant: !!prompt.params?.instant || prompt.kind === 'promote' }).then((a) => {
        if (a.word) return a.word;
        const queue = a.slice(1);
        if (noneOk) while (queue.length < of - 1) queue.push('none'); // took fewer: the rest are "nothing"
        series = of > 1 && queue.length ? { key: sKey, queue } : null;
        return a[0] || 'none';
      });
    }
    // A search of cards, or a card to pick from your hand (to discard it): the big picker window with one empty box,
    // a Confirm button, and Show hand to look at the board and your discard pile first.
    const cardOpts = prompt.options.filter((o) => !o.label);
    if (['search', 'discard'].includes(prompt.kind) && cardOpts.length && cardOpts.every((o) => o.card)) {
      const noneOk = prompt.options.some((o) => o.id === 'none');
      // A card that takes several (`of`): one box per card, all at once. The later picks are answered from the boxes.
      const of = Math.max(1, Math.min(prompt.of || 1, cardOpts.length));
      return openPicker({ prompt, slots: Array.from({ length: of }, () => ({})), noneOk,
        picks: cardOpts.map((o) => ({ id: o.id, card: o.card })), pool: prompt.show || cardOpts.map((o) => o.card),
        words: prompt.options.filter((o) => o.label && o.id !== 'none'),
        done: (ids) => {
          const got = ids.filter(Boolean);
          const queue = got.slice(1);
          if (noneOk) while (queue.length < of - 1) queue.push('none'); // took fewer: the rest are "nothing"
          series = of > 1 && queue.length ? { key: sKey, queue } : null;
          return got[0] || 'none';
        } });
    }
    return new Promise((resolve) => {
      openModal(() => {
        const small = prompt.kind === 'prize' || prompt.options.length > 8;
        prompt.options.forEach((o) => o.card && inspectables.set('c' + o.card.uid, o.card));
        // Cards and Pokémon are shown as themselves; word answers ("Yes", "Nothing / done", a number) are buttons.
        const pictured = prompt.options.filter((o) => !o.label);
        const words = prompt.options.filter((o) => o.label);
        const pic = (o) => {
          if (o.back) return `<button data-id="${o.id}" class="pick-card">${backImg()}</button>`;
          if (o.mon) return `<button data-id="${o.id}" class="pick-card"><img src="${o.mon.card.img}" alt="${esc(o.mon.name)}"><span class="sub">${o.mon.hpLeft}/${o.mon.maxHp} ${t('ui.hp')}</span></button>`;
          return `<button data-id="${o.id}" class="pick-card" data-inspect="c${o.card.uid}"><img src="${o.card.img}" alt="${esc(cardName(o.card))}"></button>`;
        };
        // Alone, word answers are the choice itself (Yes / No, a number); next to cards, they are the way out ("Nothing").
        const word = (o) => `<button data-id="${o.id}" class="${pictured.length ? 'textlink' : o.id === 'yes' ? 'primary' : 'opt-word'}">${esc(t(o.label.key, o.label.params))}</button>`;
        // A deck search also shows the rest of the deck, greyed out: you can look but not take.
        const names = new Set(pictured.map((o) => o.card && cardName(o.card)));
        const rest = (prompt.show || []).filter((c) => !names.has(cardName(c)))
          .sort((a, b) => cardName(a).localeCompare(cardName(b)));
        rest.forEach((c) => inspectables.set('c' + c.uid, c));
        const restHtml = rest.length ? `<p class="deck-rest">${esc(t('ui.deck'))} (${prompt.show.length})</p>
          <div class="choice-grid small">${rest.map((c) => `<div class="pick-card off" data-inspect="c${c.uid}"><img src="${c.img}" alt="${esc(cardName(c))}"></div>`).join('')}</div>` : '';
        // Searches pick in two steps: click a card to select it (click again to unselect), then Confirm.
        // Confirm with nothing selected means "nothing" when the card allows it, so there is no Nothing button.
        const isSearch = prompt.kind === 'search' && pictured.length;
        const noneOk = isSearch && words.some((o) => o.id === 'none');
        const others = isSearch ? words.filter((o) => o.id !== 'none') : words;
        if (isSearch) {
          const items = [...pictured.filter((o) => o.card).map((o) => ({ c: o.card, html: pic(o), pick: true })),
            ...rest.map((c) => ({ c, html: `<div class="pick-card off" data-inspect="c${c.uid}"><img src="${c.img}" alt="${esc(cardName(c))}"></div>` }))];
          const loose = pictured.filter((o) => !o.card);
          return `${searchBar(t(prompt.title, prompt.params), others.map(word).join(''),
              `<button class="primary" data-confirm ${noneOk ? '' : 'disabled'}>${esc(t('ui.confirm'))}</button>`)}
            <p>${esc(t(prompt.text, prompt.params))}</p>
            ${loose.length ? `<div class="choice-grid small">${loose.map(pic).join('')}</div>` : ''}
            ${searchGroups(items).map(([label, list]) => `<p class="deck-rest">${esc(label)} (${list.length})</p>
              <div class="choice-grid small">${list.map((x) => x.html).join('')}</div>`).join('')}`;
        }
        const confirm = '';
        if (prompt.show) {
          // Deck search: the whole deck in groups (Pokémon, Trainers by kind, Energy); pickable cards bright, the rest grey.
          const pickable = pictured.filter((o) => o.card);
          const items = [...pickable.map((o) => ({ c: o.card, html: pic(o), pick: true })),
            ...rest.map((c) => ({ c, html: `<div class="pick-card off" data-inspect="c${c.uid}"><img src="${c.img}" alt="${esc(cardName(c))}"></div>` }))];
          const grouped = searchGroups(items);
          // Confirm (and Nothing) stay in a bar at the top right while the deck scrolls under it.
          return `<div class="search-actions">${words.map(word).join('')}${confirm}</div>
            <h2>${esc(t(prompt.title, prompt.params))}</h2><p>${esc(t(prompt.text, prompt.params))}</p>
            ${grouped.map(([label, list]) => `<p class="deck-rest">${esc(label)} (${list.length})</p>
              <div class="choice-grid small">${list.map((x) => x.html).join('')}</div>`).join('')}`;
        }
        return `<h2>${esc(t(prompt.title, prompt.params))}</h2><p>${esc(t(prompt.text, prompt.params))}</p>
          ${pictured.length ? `<div class="choice-grid ${small ? 'small' : ''}">${pictured.map(pic).join('')}</div>` : ''}
          ${confirm}${restHtml}
          ${words.length ? `<div class="choice-words ${pictured.length ? 'aside' : ''}">${words.map(word).join('')}</div>` : ''}`;
      }, (body) => {
        const ok = body.querySelector('[data-confirm]');
        let chosen = null;
        body.querySelectorAll('[data-id]').forEach((b) => (b.onclick = () => {
          const isCard = b.classList.contains('pick-card');
          if (!ok || !isCard) { closeModal(); resolve(b.dataset.id); return; }
          chosen = chosen === b.dataset.id ? null : b.dataset.id;
          body.querySelectorAll('.pick-card[data-id]').forEach((x) => x.classList.toggle('chosen', x.dataset.id === chosen));
          ok.disabled = !chosen && !noneOk;
        }));
        const noneOk = prompt.options.some((o) => o.id === 'none');
        if (ok) ok.onclick = () => {
          if (chosen) { closeModal(); resolve(chosen); }
          else if (noneOk) { closeModal(); resolve('none'); }
        };
      }, 'sheet');
    });
  }

  // Several picks in one window, at most one card per group (Dawn: a Basic, a Stage 1 and a Stage 2).
  // Each group has its own box; a card goes to its group's box.
  chooseGroups(g, p, prompt) {
    if (this.myGame !== gameId) return stale();
    return openPicker({ prompt, slots: prompt.groups.map((gr, gi) => ({ gi, label: gr.label.text ?? t(gr.label.key) })), noneOk: true,
      picks: prompt.groups.flatMap((gr, gi) => gr.cards.map((c) => ({ id: String(c.uid), card: c, gi }))),
      pool: prompt.show || prompt.groups.flatMap((gr) => gr.cards), done: (ids) => ids.filter(Boolean) });
  }

  // Move or discard Energy on your Pokémon in play by dragging it (see energyStage).
  async energyStage(g, p, prompt) {
    if (this.myGame !== gameId) return stale();
    await handoff(p);
    if (this.myGame !== gameId) return stale();
    return energyStage(prompt);
  }

  // Glass Trumpet: pick up to prompt.max Pokémon on the board, then a window shows them on top and your discard
  // pile below; drag a Basic Energy onto each. Answer: [{ uid, to }] (the Energy, the Pokémon it goes on).
  async attachStage(g, p, prompt) {
    if (this.myGame !== gameId) return stale();
    await handoff(p);
    if (this.myGame !== gameId) return stale();
    const targets = prompt.mons.map((m) => ({ id: String(m.id), mon: m }));
    // "Up to 2" from cards everyone can see means at least 1: Confirm stays off until one is picked.
    const picked = await chooseOnTable(prompt, { targets, max: prompt.max, noneOk: false });
    const mons = (Array.isArray(picked) ? picked : []).map((id) => prompt.mons.find((m) => String(m.id) === id)).filter(Boolean);
    if (!mons.length || this.myGame !== gameId) return [];
    return openPicker({ prompt: { ...prompt, text: prompt.drag, en: '', min: mons.length },
      slots: mons.map((m) => ({ mon: m, label: m.name })), noneOk: false,
      picks: prompt.energy.map((c) => ({ id: String(c.uid), card: c })), pool: prompt.pool || prompt.energy,
      done: (ids) => ids.map((uid, i) => uid && { uid, to: mons[i].id }).filter(Boolean) });
  }

  // Pick up to prompt.max cards in one window (Buddy-Buddy Poffin: up to 2). Every copy can be picked.
  chooseMany(g, p, prompt) {
    if (this.myGame !== gameId) return stale();
    const hand = game?.players[view]?.hand || [];
    if (!prompt.window && p === game?.players[view] && !prompt.show && prompt.cards.length && prompt.cards.every((c) => hand.includes(c))) {
      return chooseOnTable(prompt, { targets: prompt.cards.map((c) => ({ id: String(c.uid), card: c })), max: prompt.max, noneOk: true })
        .then((a) => (Array.isArray(a) ? a : []));
    }
    return openPicker({ prompt, slots: Array.from({ length: prompt.max }, () => ({})), noneOk: !prompt.min,
      picks: prompt.cards.map((c) => ({ id: String(c.uid), card: c })),
      pool: prompt.show || prompt.cards, done: (ids) => ids.filter(Boolean) });
  }

  callCoin() {
    if (this.myGame !== gameId) return stale();
    return callCoinStage();
  }

  // Won the flip: go first or second. Playing both sides, the other side's pick is random.
  chooseFirst(g, p) {
    if (this.myGame !== gameId) return stale();
    if (hotseat && p?.idx === 1) return Math.random() < 0.5;
    return chooseFirstStage();
  }

  setupBenchOne(g, p, left) {
    if (this.myGame !== gameId) return stale();
    const hand = game?.players[view]?.hand || [];
    if (p !== game?.players[view] || !left.every((c) => hand.includes(c))) return undefined; // another screen: the old window
    return dragSetupBench(left);
  }
  setupBenchDone() { endSetupPick(); }

  setupBench(g, p, basics) {
    if (this.myGame !== gameId) return stale();
    const hand = game?.players[view]?.hand || [];
    if (p !== game?.players[view] || !basics.every((c) => hand.includes(c))) return chooseBenchStage(basics);
    return chooseOnTable({ title: 'ui.benchTitle', text: 'ui.benchText', params: {} },
      { targets: basics.map((c) => ({ id: String(c.uid), card: c })), max: Math.min(5, basics.length), noneOk: true })
      .then((a) => (Array.isArray(a) ? a.map(Number) : []));
  }
}

function openModal(html, bind, cls = '') {
  inspect(null);
  modalRenderer = { html, bind };
  $('#modal-body').className = `dialog ${cls}`.trim(); // 'sheet': a choice in the game, drawn like the card stages
  $('#modal-body').innerHTML = html();
  bind?.($('#modal-body'));
  $('#modal').hidden = false;
}
function closeModal() {
  inspect(null);
  modalRenderer = null;
  $('#modal').hidden = true;
  // Closing a peek window (a discard pile) while a search is parked keeps the search parked on the deck.
}

// One picture per card name, in the search order (Pokémon, Supporter, Item, Tool, Stadium, Trainer, Energy; A-Z).
function stackCards(cards) {
  const map = new Map();
  for (const c of cards) {
    const k = cardName(c);
    if (map.has(k)) map.get(k).cards.push(c); else map.set(k, { name: k, card: c, cards: [c], picks: [] });
  }
  return [...map.values()].sort((a, b) => cardOrder(a.card) - cardOrder(b.card) || a.name.localeCompare(b.name));
}
const stackTile = (s, n, cls, attrs = '') => `<div class="pk-card ${cls}" ${attrs} data-inspect="c${s.card.uid}">
  <img src="${s.card.img}" alt="${esc(s.name)}" draggable="false">${n > 1 ? `<span class="dup-n">×${n}</span>` : ''}</div>`;

// The big search window. Cards are listed once each, in order, with a copy count.
// Above them sit the empty boxes, one per card you may take. Click a card: one copy moves into a box and the
// count goes down. Click a box to put the card back. Confirm takes what is in the boxes.
//   slots: [{ gi?, label? }]  picks: [{ id, card, gi? }]  pool: every card shown (the deck, or the top X cards)
function openPicker({ prompt, slots, picks, pool, noneOk, words = [], done }) {
  return new Promise((resolve) => {
    const stacks = stackCards(pool);
    for (const pk of picks) {
      let s = stacks.find((x) => x.name === cardName(pk.card));
      if (!s) { s = { name: cardName(pk.card), card: pk.card, cards: [pk.card], picks: [] }; stacks.push(s); }
      s.picks.push(pk);
    }
    stacks.forEach((s) => inspectables.set('c' + s.card.uid, s.card));
    const filled = slots.map(() => null); // each box holds a pick ({ id, card, gi }) or null
    const used = (s) => filled.filter((f) => f && s.picks.includes(f)).length;
    // prompt.distinct (Crispin: 'energyType'): no 2 boxes may hold cards that share this value.
    const clash = (s) => prompt.distinct && filled.some((f) => f && f.card[prompt.distinct] === s.card[prompt.distinct]);
    const free = (s) => (clash(s) ? null : s.picks.find((pk) => !filled.includes(pk)));
    // All boxes at once: "Choose card 1 of 2..." becomes "Choose 2 cards...".
    const allAtOnce = { 'prompt.q.discardK': 'prompt.q.discardN', 'prompt.q.keepK': 'prompt.q.keepN' }[prompt.text];
    // Several boxes from one search: "Choose a Pokémon ex." becomes "Choose up to 3 Pokémon ex to put into your hand."
    const upTo = () => {
      if (slots.length < 2 || slots.some((sl) => sl.label) || !prompt.en) return null;
      const m = /^Choose (?:a|an|one) (.+?)\.?$/i.exec(prompt.en);
      if (!m) return prompt.en; // already written for all the boxes (Crispin)
      const what = m[1].replace(/ card$/, ' cards').replace(/ from your (deck|discard pile)$/, '');
      const into = /into your hand/.test(t(prompt.text, prompt.params)) && !/ to /.test(what) ? ' to put into your hand' : '';
      return `Choose up to ${slots.length} ${what}${into}.`;
    };
    // 'searchAny' is a catch-all key ("any card"); the card's own words (Fighting Gong: "a basic Fighting Energy or ...") are exact.
    const own = prompt.text === 'prompt.q.searchAny' && prompt.en ? prompt.en : null;
    const text = slots.length > 1 && allAtOnce ? t(allAtOnce, { ...prompt.params, n: slots.length }) : upTo() || own || t(prompt.text, prompt.params);
    const title = t(prompt.title, prompt.params);
    const wordBtn = (o) => `<button class="opt-word" data-word="${esc(o.id)}">${esc(t(o.label.key, o.label.params))}</button>`;
    let root;
    const draw = () => {
      root.querySelector('.pk-slots').innerHTML = slots.map((sl, i) => {
        const f = filled[i];
        // A Pokémon to drop a card on (Glass Trumpet): its picture, with the card tucked under its bottom edge.
        if (sl.mon) {
          return `<div class="pk-mon ${f ? 'full' : ''}" data-slot="${i}"><img class="pk-mon-img" src="${sl.mon.card.img}" alt="${esc(sl.mon.name)}" draggable="false">
            <div class="pk-mon-drop">${f ? `<img src="${f.card.img}" alt="${esc(cardName(f.card))}" draggable="false">` : ''}</div></div>`;
        }
        return `<div class="pk-slot ${f ? 'full' : ''}" data-slot="${i}">${f ? `<img src="${f.card.img}" alt="${esc(cardName(f.card))}" data-inspect="c${f.card.uid}">` : ''}
          ${sl.label ? `<span class="pk-slot-label">${esc(sl.label)}</span>` : ''}</div>`;
      }).join('');
      filled.forEach((f) => f && inspectables.set('c' + f.card.uid, f.card));
      root.querySelector('.pk-grid').innerHTML = stacks.map((s, i) => {
        const left = s.cards.length - used(s);
        const can = !!free(s);
        return stackTile(s, left, `${can ? 'can' : 'off'} ${left ? '' : 'gone'}`, `data-stack="${i}"${can ? ' draggable="true"' : ''}`);
      }).join('');
      const n = filled.filter(Boolean).length;
      const ok = root.querySelector('[data-confirm]');
      ok.disabled = (!n && !noneOk) || n < (prompt.min || 0); // Ultra Ball: both boxes must be filled
      root.querySelector('.pk-count').textContent = slots.length > 1 ? `${n} / ${slots.length}` : '';
    };
    const finish = (v) => { inspect(null); closeModal(); resolve(v); };
    openModal(() => `<div class="pk-root">${searchBar(title, `<span class="many-count pk-count"></span>${words.map(wordBtn).join('')}`,
        `<button class="primary" data-confirm ${prompt.params?.instant ? 'style="display:none"' : ''}>${esc(t('ui.confirm'))}</button>`)}
      <div class="pk-split">
        ${tableCard?.card?.img ? `<div class="pk-left"><img class="pk-source" src="${esc(tableCard.card.img)}" alt="${esc(cardName(tableCard.card))}" draggable="false"></div>` : ''}
        <div class="pk-right">
          <div class="pk-slots"></div>
          <p class="pk-text">${esc(text)}</p>
          <div class="pk-grid"></div>
        </div>
      </div></div>`,
    (body) => {
      root = body.querySelector('.pk-root');
      root.addEventListener('click', (e) => {
        const w = e.target.closest('[data-word]');
        if (w) return finish(w.dataset.word);
        if (e.target.closest('[data-confirm]')) {
          const ids = filled.map((f) => f?.id || null);
          if ((!ids.some(Boolean) && !noneOk) || ids.filter(Boolean).length < (prompt.min || 0)) return;
          return finish(done(ids));
        }
        const slot = e.target.closest('[data-slot]');
        if (slot) { filled[Number(slot.dataset.slot)] = null; inspectMute = slot.querySelector('[data-inspect]')?.dataset.inspect || null; inspect(null); draw(); return; }
        const st = e.target.closest('[data-stack]');
        if (!st) return;
        const pk = free(stacks[Number(st.dataset.stack)]);
        if (!pk) return;
        // A group's card goes to its own box; otherwise the first empty box (or the only box, swapping).
        let i = pk.gi != null ? slots.findIndex((sl) => sl.gi === pk.gi) : filled.indexOf(null);
        if (i < 0 && slots.length === 1) i = 0;
        if (i < 0) return;
        filled[i] = pk;
        if (prompt.params?.instant && slots.length === 1) return finish(done([pk.id])); // one click is the answer
        // No info panel for the clicked card; hovering another card shows it again.
        inspectMute = st.dataset.inspect;
        inspect(null);
        draw();
      });
      // Drag a card from the list into a box (a click still works too). Dropping on a full box swaps the card in.
      root.addEventListener('dragstart', (e) => {
        const st = e.target.closest('[data-stack]');
        if (!st || !free(stacks[Number(st.dataset.stack)])) return e.preventDefault();
        e.dataTransfer.setData('text/plain', st.dataset.stack);
        e.dataTransfer.effectAllowed = 'move';
        inspect(null);
      });
      root.addEventListener('dragover', (e) => {
        const sl = e.target.closest('[data-slot]');
        root.querySelectorAll('[data-slot].drop').forEach((x) => x !== sl && x.classList.remove('drop'));
        if (!sl) return;
        e.preventDefault();
        sl.classList.add('drop');
      });
      root.addEventListener('drop', (e) => {
        const sl = e.target.closest('[data-slot]');
        root.querySelectorAll('[data-slot].drop').forEach((x) => x.classList.remove('drop'));
        if (!sl) return;
        e.preventDefault();
        const s = stacks[Number(e.dataTransfer.getData('text/plain'))], i = Number(sl.dataset.slot);
        const pk = s && free(s);
        if (!pk || (pk.gi != null && slots[i].gi !== pk.gi)) return;
        filled[i] = pk;
        if (prompt.params?.instant && slots.length === 1) return finish(done([pk.id])); // no Confirm button: the drop is the answer
        inspectMute = null;
        inspect(null);
        draw();
      });
      draw();
    }, 'sheet big');
  });
}

// The top bar of a search window: the card's name on the left; Show hand and Confirm on the right.
function searchBar(title, extra, confirm) {
  return `<div class="search-actions"><h2 class="sa-title">${esc(title)}</h2>
    <div class="sa-right">${extra}<button class="sa-peek" data-park title="Shrink this window onto your deck to look at your hand, discard pile and board">${icon('minimize')} Show board</button>${confirm}</div></div>`;
}

// Show hand: the search window shrinks onto the played Trainer card (or your deck). Its cards (and what you selected) are kept as they are.
// Click the chip on the deck to bring it back.
let parked = null;
function parkModal() {
  const body = $('#modal-body');
  if (parked || $('#modal').hidden) return;
  const frag = document.createDocumentFragment();
  while (body.firstChild) frag.append(body.firstChild);
  parked = { frag, renderer: modalRenderer, cls: body.className };
  const chip = document.createElement('button');
  chip.id = 'parked-chip';
  chip.type = 'button';
  chip.innerHTML = `${icon('layers')} <span>${esc(parked.frag.querySelector('.sa-title')?.textContent || 'Search')}</span><small>Back to search</small>`;
  // The chip is a wide bar at the bottom middle of the screen. The Trainer card you played tilts right of your Active.
  chip.onclick = unparkModal;
  document.body.append(chip);
  if (tableCard?.el.isConnected) { tableCard.el.classList.add('tilted'); placeTableCard(tableCard.el); }
  parked.chip = chip;
  modalRenderer = null;
  $('#modal').hidden = true;
  body.className = 'dialog';
  chip.animate([{ transform: 'translate(-50%, 100%)', opacity: 0 }, { transform: 'translate(-50%, 0)', opacity: 1 }], { duration: 220, easing: 'ease-out' });
}
function untiltTableCard() {} // a played card stays tilted the whole time it is on the table
function unparkModal() {
  if (!parked) return;
  const body = $('#modal-body');
  inspect(null);
  body.innerHTML = '';
  body.append(parked.frag);
  body.className = `${parked.cls} parked-src`;
  modalRenderer = parked.renderer;
  parked.chip.remove();
  parked = null;
  untiltTableCard();
  $('#modal').hidden = false;
  body.animate([{ transform: 'scale(.2)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 200, easing: 'ease-out' });
}
function dropParked() { parked?.chip.remove(); parked = null; untiltTableCard(); }
document.addEventListener('click', (e) => { if (e.target.closest('[data-park]')) parkModal(); });

// ---------------- Prize cards ----------------
// The prize stage: your face-down Prize cards fan out, you pick one, it rises to the centre, spins and flips
// to reveal itself, then glides into your hand (flyNewCards picks it up from here).
let prizeStage = null, prizeFrom = null;

// Animations off: the board with the damage, and what happened, for a moment before the Prize cards.
async function showHitSummary() {
  if (animOn() || (!recentHits.length && !recentKOs.length)) return;
  try { render(); } catch { /* the board is drawn again after */ }
  const total = new Map();
  for (const h of recentHits) total.set(h.name, (total.get(h.name) || 0) + h.n);
  const el = document.createElement('div');
  el.className = 'hit-summary';
  el.innerHTML = [...total].map(([name, n]) => `<div><b>${esc(name)}</b> took <b class="hs-n">${n}</b> damage</div>`).join('')
    + recentKOs.map((k) => `<div class="hs-ko">${esc(k)}</div>`).join('');
  document.body.append(el);
  recentHits = []; recentKOs = [];
  await sleep(1800);
  el.remove();
}
// The pick screen shows each Prize in the slot it has on the table, with gaps where Prizes were taken.
// Option ids are indexes into p.prizes.
function prizePickSlots(prompt) {
  const opts = prompt.options;
  const p = [game?.players[view], ...(game?.players || [])].find((q) => q && q.prizes.length === opts.length);
  if (!p) return opts;
  const at = new Map(p.prizes.map((c, i) => [c, opts.find((o) => o.id === String(i))]));
  const out = prizeLayout(p).map((c) => (c ? at.get(c) || null : null));
  while (out.length && !out.at(-1)) out.pop();
  return out.filter(Boolean).length === opts.length ? out : opts;
}
async function choosePrize(prompt) {
  await showHitSummary();
  inspect(null);
  prizeStage?.remove();
  const el = prizeStage = document.createElement('div');
  el.className = 'overlay prize-ov';
  const n = prompt.options.length, count = Math.min(prompt.count || 1, n);
  el.innerHTML = `<div class="prize-stage">
    <div class="cs-title">${icon('trophy')} <span>${esc(t('prompt.prize.title'))}</span></div>
    <div class="cs-sub">${esc(count > 1 ? t('prompt.prize.textN', { n: count }) : t('prompt.prize.text'))}</div>
    <div class="pz-row pz-table" style="--n:${n}">${prizePickSlots(prompt).map((o, i) => (o ? `<button class="pz-card" data-id="${o.id}" style="--i:${i};--o:0" aria-label="Prize ${i + 1}">
      <span class="pz-flip"><img class="pz-back" src="${CARD_BACK}" alt=""><img class="pz-front" alt=""></span><span class="pz-num">${i + 1}</span></button>` : '<div class="pz-gap"></div>')).join('')}</div>
    <div class="pz-caption"><b class="pz-name"></b><span class="pz-note"></span></div>
    <div class="pz-left">${esc(t('ui.prizesLeft', { n }))}</div>
  </div>`;
  document.body.append(el);
  // Several to take: click cards to mark them (click again to unmark); the last one needed takes them all.
  const picks = el.prizePicks = [];
  const left = el.querySelector('.pz-left');
  const showLeft = () => { left.textContent = count > 1 ? t('ui.prizePickMore', { n: count - picks.length }) : t('ui.prizesLeft', { n }); };
  showLeft();
  return new Promise((resolve) => {
    el.querySelectorAll('.pz-card').forEach((b) => (b.onclick = () => {
      if (el.classList.contains('picked')) return;
      const at = picks.indexOf(b);
      if (at >= 0) { picks.splice(at, 1); b.classList.remove('sel'); showLeft(); return; }
      picks.push(b);
      b.classList.add('sel');
      showLeft();
      if (picks.length < count) return;
      el.classList.add('picked');
      picks.forEach((x) => x.classList.add('chosen'));
      resolve(count > 1 ? picks.map((x) => x.dataset.id) : b.dataset.id);
    }));
  });
}

// `cards`: the Prize card taken, or a list when several were taken in one pick (in the order they were clicked).
async function onPrize(p, cards) {
  if (p.idx !== view) return;
  cards = [].concat(cards);
  const el = prizeStage;
  const chosen = el?.prizePicks?.length ? el.prizePicks : [...(el?.querySelectorAll('.pz-card.chosen') || [])];
  if (!chosen.length) return;
  const k = Math.min(chosen.length, cards.length);
  const fronts = [];
  for (let j = 0; j < k; j++) { const f = chosen[j].querySelector('.pz-front'); f.src = cards[j].imgLarge || cards[j].img; fronts.push(f); }
  await Promise.race([Promise.all(fronts.map((f) => f.decode?.().catch(() => {}))), sleep(1200)]);
  const anim = animOn();
  // Lift the chosen cards out of the row to the centre of the screen, bigger, side by side.
  // Measure each card's untransformed layout box (offsets ignore its fan rotation / hover lift).
  const gap = 24;
  let h = Math.min(innerHeight * (k > 1 ? 0.42 : 0.5), k > 1 ? 340 : 400), w = h * 0.716;
  if (k * w + (k - 1) * gap > innerWidth - 80) { w = (innerWidth - 80 - (k - 1) * gap) / k; h = w / 0.716; }
  const moves = chosen.slice(0, k).map((c, j) => {
    const st = c.offsetParent.getBoundingClientRect();
    const cx = st.left + c.offsetLeft + c.offsetWidth / 2, cy = st.top + c.offsetTop + c.offsetHeight / 2;
    const tx = innerWidth / 2 + (j - (k - 1) / 2) * (w + gap);
    return { c, flip: c.querySelector('.pz-flip'), to: `translate(${tx - cx}px, ${innerHeight * 0.47 - cy}px) scale(${w / c.offsetWidth})` };
  });
  if (anim) {
    for (const { c, to } of moves) c.animate([{ transform: c.style.transform || getComputedStyle(c).transform }, { transform: to }],
      { duration: 520, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'forwards' });
    await sleep(380);
    el.classList.add('revealing');
    // Spin while flipping face up, settling with a little overshoot.
    for (const { flip } of moves) flip.animate([
      { transform: 'rotateY(0) rotateZ(0)' },
      { transform: 'rotateY(-200deg) rotateZ(-8deg)', offset: 0.75 },
      { transform: 'rotateY(-180deg) rotateZ(0)' },
    ], { duration: 900, easing: 'cubic-bezier(.4,.1,.3,1)', fill: 'forwards' });
    await sleep(820);
  } else {
    for (const { c, flip, to } of moves) { c.style.transform = to; flip.style.transform = 'rotateY(-180deg)'; }
  }
  el.classList.add('revealed');
  el.querySelector('.pz-caption').style.top = `calc(47vh + ${h / 2 + 16}px)`;
  el.querySelector('.pz-name').textContent = cards.slice(0, k).map(cardName).join(' · ');
  el.querySelector('.pz-note').textContent = `${t(k > 1 ? 'ui.prizesToHand' : 'ui.prizeToHand')} · ${t('ui.prizesLeft', { n: p.prizes.length })}`;
  await sleep(anim ? 1500 + (k - 1) * 400 : 900);
  // The engine re-renders next; the cards then fly from here into your hand.
  prizeFrom = { els: new Map(cards.slice(0, k).map((c, j) => [c.uid, fronts[j]])), stage: el };
  setTimeout(() => closePrizeStage(el), 1200); // in case nothing picks it up (animations off)
}

// ---------------- Rock-Paper-Scissors (Dan) ----------------
// A manga showdown (rps.js). The stage stays open from your throw through the reveal, and through ties; its words
// depend on who played Dan (`by` on the prompt, `p` on the round).
let rpsStage = null, rpsAgain = false; // rpsAgain: the last round was a tie
function rpsEl() {
  if (!rpsStage?.isConnected) {
    rpsStage = document.createElement('div');
    rpsStage.hidden = true;
    document.body.append(rpsStage);
  }
  rpsStage.classList.toggle('rps-reduced', !animOn()); // animations off: quick fades only
  return rpsStage;
}
function rpsText(by) {
  const mine = by === view; // you played Dan
  return {
    dialog: t('rps.dialog'), title: t('rps.title'), sub: t(mine ? 'rps.subYou' : 'rps.subPoryZero'), hint: t('rps.hint'),
    names: { rock: t('opt.rock'), paper: t('opt.paper'), scissors: t('opt.scissors') },
    chant: [t('rps.chant1'), t('rps.chant2'), t('rps.chant3')],
    you: t('rps.you'), poryzero: t('rps.poryzero'), youLabel: t('rps.youLabel'),
    win: t('rps.win'), winSub: t(mine ? 'rps.winSubYou' : 'rps.winSubPoryZero'),
    lose: t('rps.lose'), loseSub: t(mine ? 'rps.loseSubYou' : 'rps.loseSubPoryZero'),
    tie: t('rps.tie'), tieSub: t('rps.tieSub'), cont: t('ui.continue'),
  };
}
async function chooseRps(prompt) {
  inspect(null);
  try {
    const text = rpsText(prompt.params?.by ?? 0);
    if (rpsAgain) text.sub = t('rps.again');
    rpsAgain = false;
    return await chooseThrow(rpsEl(), text);
  } catch (e) {
    if (e === RPS_CANCEL) return stale();
    throw e;
  }
}
// Both throws are known: the chant, the impact, and the result from your side of the table.
async function showRps(ctx) {
  const el = rpsEl();
  const mine = ctx.p === 0;
  const result = mine ? ctx.result : { win: 'lose', lose: 'win', tie: 'tie' }[ctx.result];
  try {
    const r = await showdown(el, { you: mine ? ctx.a : ctx.b, poryzero: mine ? ctx.b : ctx.a, result, text: rpsText(ctx.p), autoCloseMs: 3200 });
    // A decided round, or the 10th tie in a row (the engine stops there with no winner), closes the stage.
    rpsAgain = !ctx.last;
    if (ctx.last) await rpsClose(el);
  } catch (e) {
    if (e !== RPS_CANCEL) throw e;
  }
}

// ---------------- Setup: your Active Pokémon and your Bench ----------------
// The same stage as the Prize cards: your Basic Pokémon fan out face up. The Active Pokémon you pick rises to
// the centre and lights up; Bench picks lift out of the fan and fly up when you confirm.
function setupStage(mode, title, sub, cards, extra = '') {
  inspect(null);
  const el = document.createElement('div');
  el.className = `overlay prize-ov setup-ov st-${mode}`;
  const n = cards.length;
  el.innerHTML = `<div class="prize-stage">
    <div class="cs-title">${icon(mode === 'bench' ? 'layers' : 'user')} <span>${esc(title)}</span></div>
    <div class="cs-sub">${esc(sub)}</div>
    <div class="pz-row" style="--n:${n}">${cards.map((c, i) => `<button class="pz-card st-card" data-uid="${c.uid}" style="--i:${i};--o:${(i - (n - 1) / 2).toFixed(2)}" aria-label="${esc(cardName(c))}">
      <img src="${c.img}" alt="" draggable="false"><span class="st-check">${icon('circle-check')}</span></button>`).join('')}</div>
    <div class="st-info">${esc(t(matchMedia('(hover: none)').matches ? (mode === 'bench' ? 'ui.setupTapBench' : 'ui.setupTap') : 'ui.setupHover'))}</div>${extra}
    <div class="pz-caption"><b class="pz-name"></b><span class="pz-note"></span></div>
  </div>`;
  document.body.append(el);
  // Each card shows what it does (HP, Weakness, attacks…) in the same tooltip as the cards on the board.
  const live = () => !el.classList.contains('picked') && !el.classList.contains('done');
  el.querySelectorAll('.st-card').forEach((b) => {
    const c = cards.find((x) => String(x.uid) === b.dataset.uid);
    b.showInfo = () => {
      if (!live()) return;
      inspect(c, null, b);
      // The stage's tooltip has no big card picture (the card is right there), so it names the card.
      $('#preview .explain')?.insertAdjacentHTML('afterbegin', `<h3 class="pv-name">${esc(cardName(c))}</h3>`);
      placePreview(b);
    };
    b.oncontextmenu = (e) => { e.preventDefault(); b.showInfo(); }; // right-click shows the info; hover does nothing
    b.onmouseleave = b.onblur = () => inspect(null);
    b.addEventListener('pointerdown', (e) => { b.touched = e.pointerType !== 'mouse'; });
  });
  return el;
}

// Lift a card out of its fan to the centre of the screen, bigger (as a revealed Prize card does).
function liftToCentre(c, anim) {
  const st = c.offsetParent.getBoundingClientRect();
  const cx = st.left + c.offsetLeft + c.offsetWidth / 2, cy = st.top + c.offsetTop + c.offsetHeight / 2;
  const h = Math.min(innerHeight * 0.5, 400), w = h * 0.716;
  const to = `translate(${innerWidth / 2 - cx}px, ${innerHeight * 0.47 - cy}px) scale(${w / c.offsetWidth})`;
  if (anim) c.animate([{ transform: getComputedStyle(c).transform }, { transform: to }], { duration: 520, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'forwards' });
  else c.style.transform = to;
}

function chooseActiveStage(prompt) {
  // Show the whole opening hand (7 cards); only the Basic Pokémon can be picked, the rest are greyed out.
  const basics = prompt.options.map((o) => o.card);
  const hand = game?.players[view]?.hand || [];
  const cards = basics.every((c) => hand.includes(c)) ? hand : basics;
  const el = setupStage('active', t(prompt.title, prompt.params), t(prompt.text, prompt.params), cards);
  return new Promise((resolve) => {
    el.querySelectorAll('.st-card').forEach((b) => {
      if (!basics.some((c) => String(c.uid) === b.dataset.uid)) b.classList.add('off');
    });
    el.querySelectorAll('.st-card:not(.off)').forEach((b) => (b.onclick = async () => {
      if (el.classList.contains('picked')) return;
      if (b.touched && !b.classList.contains('armed')) {
        el.querySelectorAll('.armed').forEach((x) => x.classList.remove('armed'));
        b.classList.add('armed');
        b.showInfo();
        return;
      }
      inspect(null);
      const card = cards.find((x) => String(x.uid) === b.dataset.uid);
      const anim = animOn();
      el.classList.add('picked');
      b.classList.add('chosen');
      const img = b.querySelector('img');
      if (card.imgLarge) img.src = card.imgLarge;
      liftToCentre(b, anim);
      await sleep(anim ? 420 : 0);
      el.classList.add('revealing', 'revealed');
      el.querySelector('.pz-name').textContent = cardName(card);
      el.querySelector('.pz-note').textContent = t('ui.activeNote');
      await sleep(anim ? 1300 : 500);
      closePrizeStage(el);
      resolve(prompt.options.find((o) => o.card === card).id);
    }));
  });
}

function chooseBenchStage(basics) {
  const picked = new Set(); // start empty: the player adds the Pokémon they want on the Bench
  const el = setupStage('bench', t('ui.benchTitle'), t('ui.benchText'), basics,
    `<div class="st-actions"><span class="st-count"></span><button class="primary st-ok">${icon('circle-check')} ${esc(t('ui.confirm'))}</button></div>`);
  const count = () => { el.querySelector('.st-count').textContent = t('ui.benchCount', { n: picked.size }); };
  el.querySelectorAll('.st-card').forEach((b) => {
    b.classList.toggle('sel', picked.has(Number(b.dataset.uid)));
    b.onclick = () => {
      const uid = Number(b.dataset.uid);
      if (picked.has(uid)) picked.delete(uid);
      else if (picked.size < 5) picked.add(uid);
      b.classList.toggle('sel', picked.has(uid));
      count();
      inspect(null); // left click only chooses
    };
  });
  count();
  return new Promise((resolve) => {
    el.querySelector('.st-ok').onclick = async () => {
      if (el.classList.contains('done')) return;
      el.classList.add('done');
      inspect(null);
      await sleep(animOn() ? 520 : 0);
      closePrizeStage(el);
      resolve([...picked]);
    };
  });
}

// Close one particular prize stage. With several Prize cards to take, the next stage may already be open,
// and a late close for the previous card must never close it (that left the pick unanswered and froze the game).
function closePrizeStage(el) {
  if (!el || el.classList.contains('closing')) return;
  if (prizeStage === el) prizeStage = null;
  if (prizeFrom?.stage === el) prizeFrom = null;
  el.classList.add('closing');
  setTimeout(() => el.remove(), 260);
}

// ---------------- Game lifecycle ----------------
function makeAIController(myGame) {
  // PoryZero (the search player) when picked in Settings; otherwise the CPU player. It falls back to the CPU player's move.
  const Player = engine?.engine === 'pory' ? SearchController : AIController;
  const ai = new Player({
    onThinking: (on) => {
      if (myGame !== gameId) return;
      if (on) oppStatus('ui.thinking', {}, true);
      else if (oppState.thinking) oppStatus();
    },
    onDecision: (act, ans) => { if (myGame === gameId) oppStatus('ui.oppChose', { a: { $t: act.label }, p: pct(ans.confidence) }); },
    onError: (err) => {
      if (myGame !== gameId) return;
      const key = 'ui.aiError';
      const short = String(err.message).slice(0, 120);
      oppStatus(key, { e: short });
      log({ key, params: { e: short }, kind: 'warn' });
    },
  });
  ai.chooseFirst = () => true; // PoryZero goes first when it wins the flip
  const choose = ai.chooseAction.bind(ai);
  ai.chooseAction = async (...args) => {
    if (myGame !== gameId) return stale();
    clearActions(`<div class="waiting">${esc(t('ui.waitingOpp'))}</div>`);
    if (pendingAnims.size) await Promise.all([...pendingAnims]);
    $('#tips').innerHTML = '';
    await sleep(450);
    const act = await choose(...args);
    await sleep(550);
    return myGame === gameId ? act : stale();
  };
  return ai;
}

// ---------------- Saved game (localStorage) ----------------
// The game is saved before every decision, so a reload resumes at the latest move.
const SAVE_KEY = 'tcg-academy-save-v2'; // v2: cards are stored by set id
function saveGame(g) {
  const save = {
    game: g.serialize(), log: logEntries.filter((e) => e.key !== 'ui.restored').slice(-400), coach: coachState, win: winState, model: aiConfig.model, hotseat,
    room: room?.role === 'host' ? { code: room.code, oppName: room.oppName, deck: room.deck } : undefined,
  };
  // Online, the host's save goes to the server too, so the host can rejoin from any browser.
  if (room?.role === 'host') roomSend({ t: 'save', save });
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* storage full or unavailable: keep playing without saving */ }
}
function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
}
function loadSave() {
  try { return JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { return null; }
}

function resetTable() {
  lastDamage.clear();
  arrivingCards.clear();
  pendingDraws.clear();
  drawChain = Promise.resolve();
  seenHand = new Set();
  seenPrizes = [new Set(), new Set()];
  prizeSlots = [[], []];
  seenOppHand = 0;
  seenOppHandUids = new Set();
  discardFlying.clear();
  ownFlight.clear();
  discardChain = Promise.resolve();
  decision = null;
  winState = null;
  $('#win-meter').hidden = true;
  $('#start').hidden = true;
  $('#table').hidden = false;
  coachMsg('ui.coachIdle');
  oppStatus();
  inspect(null);
}

function gameHooks(myGame) {
  const hooks = baseHooks(myGame);
  // Online, the host sends each animation to the guest too (with the table at that moment), so both see it.
  for (const name of FX_HOOKS) {
    const own = hooks[name];
    hooks[name] = (...args) => {
      if (myGame === gameId && room?.role === 'host' && game) roomSend({ t: 'fx', name, args: enc(args), snap: game.serialize() });
      return own?.(...args);
    };
  }
  return hooks;
}
function baseHooks(myGame) {
  return {
    onLog: (e) => { if (myGame !== gameId) return; log(e); if (room?.role === 'host') roomSend({ t: 'log', e }); },
    onUpdate: (g) => { if (myGame !== gameId) return; render(); if (room?.role === 'host') roomSend({ t: 'state', snap: g.serialize() }); },
    pause: (ms) => sleep(ms),
    onTurnStart: (p) => { // once, as the turn starts (before the draw)
      if (myGame !== gameId) return;
      if (!(game?.controllers[p.idx] instanceof HumanController)) { fbNewTurn(); return; }
      showYourTurn();
      // "Your turn" shows first; the card is drawn once it fades.
      if (animateDraws && $('#opt-anim').checked) return sleep(1400);
    },
    // Each card drawn from your deck is shown in the middle of the screen, then goes to your hand.
    onDraw: (p, cards) => { if (myGame === gameId && animateDraws && p.idx === view && $('#opt-anim').checked) cards.forEach((c) => pendingDraws.add(c.uid)); },
    drawsSettled: () => (myGame === gameId ? settleDraws() : undefined),
    onCoin: (ctx) => (myGame === gameId ? showCoin(ctx) : stale()),
    // Who goes first: a note on this screen while the friend calls the coin or chooses; what PoryZero chose.
    onCoinCall: ({ p }) => { if (myGame === gameId && game?.controllers[p] instanceof RemoteController) waitStage(t('ui.oppCalling')); },
    onFirstChoosing: ({ p }) => { if (myGame === gameId && game?.controllers[p] instanceof RemoteController) waitStage(t('ui.oppChoosing')); },
    onFirstChosen: ({ p, first }) => {
      if (myGame !== gameId) return stale();
      const ctl = game?.controllers[p];
      if (hotseat && p === 1) return firstNotice(t(first ? 'ui.randFirst' : 'ui.randSecond'));
      if (ctl instanceof HumanController) { closeWait(); return undefined; }
      return firstNotice(t(first ? 'ui.oppWentFirst' : 'ui.oppWentSecond'));
    },
    onRps: (ctx) => (myGame === gameId ? showRps(ctx) : stale()),
    onAttack: (info) => { recentHits = []; recentKOs = []; return myGame === gameId ? arenaOpen(info) : stale(); },
    onAttach: (info) => (myGame === gameId ? onAttach(info) : stale()),
    onEvolve: (info) => (myGame === gameId ? onEvolve(info) : stale()),
    onBench: (info) => (myGame === gameId ? onBench(info) : undefined),
    onTrainer: (info) => (myGame === gameId ? onTrainer(info) : stale()),
    onTrainerDone: (info) => (myGame === gameId ? onTrainerDone(info) : stale()),
    onHit: (info) => (myGame === gameId ? onHit(info) : stale()),
    onAttackEnd: () => (myGame === gameId ? arenaClose() : stale()),
    onPrize: (p, card) => (myGame === gameId ? onPrize(p, card) : stale()),
    onMulligan: (p, n) => (myGame === gameId ? showMulligan(p, n) : stale()),
    // You set up first: wait for the other player to finish theirs.
    onSetupWait: (p) => { if (myGame === gameId && p.idx === view && !hotseat) setupWait(); },
    onCheckpoint: (g) => myGame === gameId && (!room || room.role === 'host') && saveGame(g), // the host saves online games too, for Rejoin
    onGameOver: (g) => {
      if (myGame !== gameId) return;
      clearSave(); fbFlush(g.winner === 'draw' ? 'draw' : (g.winner.idx === view ? 'you' : 'poryzero')); gameOver(g);
      if (room?.role === 'host') roomSend({ t: 'over', snap: g.serialize(), winner: g.winner === 'draw' ? 'draw' : g.winner.idx, reason: g.winReason });
    },
  };
}

async function startGame(deckKey, { self = false, opp = null, first = 'coin' } = {}) {
  hotseat = self;
  setupWaiting = '';
  fbFlush('quit');
  const myGame = ++gameId; view = 0; dropParked(); clearTable();
  // PoryZero plays a deck from the same format tab (Standard picks only Standard decks).
  const fmtNow = inFormat(deckKey, deckFormat) ? deckFormat : formatOf(deckKey);
  const others = Object.keys(DECKS).filter((k) => k !== deckKey && inFormat(k, fmtNow));
  const oppDeck = opp || (oppChoice !== 'random' && oppChoice !== deckKey && inFormat(oppChoice, fmtNow) ? oppChoice : others[Math.floor(Math.random() * others.length)]);
  lockOnlineToggles(!!room);
  await Promise.all([loadDeck(deckKey), loadDeck(oppDeck)]);
  if (myGame !== gameId) return;
  clearSave();
  undoStack = [];
  logEntries = [];
  renderLog();
  resetTable();
  animateDraws = true;

  game = new Game({ decks: [deckKey, oppDeck], controllers: makeControllers(myGame), hooks: gameHooks(myGame), setupTogether: !hotseat, randomCaller: room?.role === 'host', firstPick: room ? 'coin' : first });
  log({ key: 'log.decks', params: { a: DECKS[deckKey].name, b: DECKS[oppDeck].name }, kind: 'sys' });
  fbReset();
  render();
  if (room?.role === 'host') roomSend({ t: 'start', decks: [deckKey, oppDeck], snap: game.serialize() });
  await game.run();
}

async function resumeGame(save, { note = { key: 'ui.restored', params: {} }, onReady = null } = {}) {
  if ('hotseat' in save) hotseat = !!save.hotseat;
  const myGame = ++gameId; view = 0; dropParked(); clearTable();
  await Promise.all(save.game.players.map((p) => loadDeck(p.deckKey)));
  logEntries = (save.log || []).filter((e) => e.key !== 'ui.restored');
  resetTable();
  game = Game.restore(save.game, { controllers: makeControllers(myGame), hooks: gameHooks(myGame) });
  log({ ...note, kind: 'sys' });
  renderLog();
  fbReset();
  if (save.coach) coachMsg(save.coach.key, save.coach.params, save.coach.cls);
  if (save.win) showWin(save.win);
  render();            // restored hand appears in place, without the draw animation
  animateDraws = true;
  onReady?.();         // a rejoin: the guest gets the table before the first question
  await game.run({ resume: true });
}

// ---------------- Undo in a room: the friend allows it ----------------
// The host's browser runs the game, so an undo is applied there. Either player can ask; the other must allow it.
let undoPending = null; // { i } while our undo request waits for the friend
let guestCut = 0; // counts guest decisions an undo cancelled, so their late answer is not sent

// Host: roll back to save i. The saves after it are dropped; the earlier shared history stays.
function restoreIndex(i) {
  const u = undoStack[i];
  if (!u) return;
  undoStack.length = i;
  resumeGame({ game: JSON.parse(u.snap), log: logEntries.slice(0, u.logLen), coach: u.coach, win: u.win },
    { note: { key: 'log.undo', params: { a: { $t: u.label } } } }).catch((err) => console.error(err));
  syncUndoList();
}
// Host: send the shared history (labels only) to the guest, so both sides list the same undo steps.
function syncUndoList() {
  if (room?.role === 'host') roomSend({ t: 'undoList', items: undoStack.map((u) => ({ label: u.label, turn: u.turn })) });
}

// Undo the save at index i: at once when offline, after the friend allows it in a room.
function undoAt(i) {
  const u = undoStack[i];
  if (!u || !game) return;
  if (!room) { restoreSave(i); return; }
  if (undoPending) return;
  undoPending = { i };
  roomStatus('<span>Waiting for ' + esc(room.oppName || 'your friend') + ' to allow the undo…</span>');
  roomSend({ t: 'undoReq', label: u.label, index: i });
  updateUndoUI();
}

function askUndo(label, yes, no) {
  openModal(() => `<h2>Undo request</h2><p>${esc(room?.oppName || 'Your friend')} wants to undo: ${esc(label)}</p>
    <div class="row"><button class="primary" id="undo-yes">Allow</button><button id="undo-no">Decline</button></div>`,
  () => {
    $('#undo-yes').onclick = () => { closeModal(); yes(); };
    $('#undo-no').onclick = () => { closeModal(); no(); };
  });
}

function handleUndoMsg(m) {
  const host = room.role === 'host';
  if (m.t === 'undoList') { // guest: the host's shared history
    undoStack = m.items.map((x) => ({ label: x.label, turn: x.turn, snap: null, logLen: 0 }));
  } else if (m.t === 'undoReq') {
    if (undoPending || (host && !undoStack[m.index])) { roomSend({ t: 'undoNo' }); return; }
    askUndo(m.label,
      () => { if (host) { restoreIndex(m.index); roomSend({ t: 'undoDone' }); } else roomSend({ t: 'undoOk' }); },
      () => roomSend({ t: 'undoNo' }));
  } else if (m.t === 'undoOk') { // host: the friend allowed the undo we asked for
    const p = undoPending;
    undoPending = null;
    roomStatus('');
    if (p && undoStack[p.i]) { restoreIndex(p.i); roomSend({ t: 'undoDone' }); }
  } else if (m.t === 'undoNo') {
    if (undoPending) { undoPending = null; roomStatus('<span>' + esc(room.oppName || 'Your friend') + ' did not allow the undo.</span>'); }
  } else if (m.t === 'undoDone') { // guest: the host rolled the game back
    undoPending = null;
    roomStatus('');
    decision?.cancel?.();
  }
  updateUndoUI();
}
// ---------------- Undo ----------------
// A learning aid (real games have no take-backs): you can undo your own moves within the current turn,
// as long as they revealed nothing new — no cards drawn or searched, no coin flipped.
const UNDOABLE_TRAINERS = new Set(['potion', 'superPotion', 'switch', 'gust', 'plusPower', 'defender', 'energyRemoval', 'superEnergyRemoval']);
let undoStack = [];

// Every move you make keeps a save of the whole game before it (deck order included), across turns.
// Undo steps back one save; the save list is kept to the last 300 moves.
function rememberForUndo(g, a) {
  if (room?.role === 'guest') return; // the host keeps the shared history
  undoStack.push({ snap: JSON.stringify(g.serialize()), logLen: logEntries.length, label: a.label, turn: g.turn, coach: coachState, win: winState });
  if (undoStack.length > 300) undoStack.shift();
  syncUndoList();
}

function undoLast() {
  const u = undoStack.pop();
  if (!u || !game || game.current?.idx !== view) return;
  resumeGame({ game: JSON.parse(u.snap), log: logEntries.slice(0, u.logLen), coach: u.coach, win: u.win },
    { note: { key: 'log.undo', params: { a: { $t: u.label } } } });
}

// Undo controls, above the Game log button: "Undo last step", and an arrow for "back to the start of this turn" / "back to the start of my last turn".
function restoreSave(index) {
  const u = undoStack[index];
  if (!u || !game) return;
  undoStack.length = index;
  resumeGame({ game: JSON.parse(u.snap), log: logEntries.slice(0, u.logLen), coach: u.coach, win: u.win },
    { note: { key: 'log.undo', params: { a: { $t: u.label } } } });
}
function startOfTurnIndex(turn) {
  return undoStack.findIndex((x) => x.turn === turn);
}
function updateUndoUI() {
  let box = document.getElementById('undo-split');
  if (!box) {
    box = document.createElement('div');
    box.id = 'undo-split';
    box.className = 'undo-split';
    box.innerHTML = `<button id="undo-one" aria-haspopup="menu" aria-expanded="false"></button>
      <div id="undo-menu" class="undo-menu" hidden>
        <button id="undo-last-turn"></button>
        <button id="undo-turn"></button>
        <button id="undo-action"></button>
      </div>`;
    ($('#btn-log')?.parentElement || document.body).append(box);
    $('#undo-one').onclick = (e) => {
      e.stopPropagation();
      const open = $('#undo-menu').hidden;
      $('#undo-menu').hidden = !open;
      $('#undo-one').setAttribute('aria-expanded', String(open));
    };
    $('#undo-action').onclick = () => { $('#undo-menu').hidden = true; if (undoStack.length) undoAt(undoStack.length - 1); };
    $('#undo-turn').onclick = () => { const i = startOfTurnIndex(game.turn); $('#undo-menu').hidden = true; if (i >= 0) undoAt(i); };
    $('#undo-last-turn').onclick = () => {
      const prev = Math.max(-1, ...undoStack.map((x) => x.turn).filter((tn) => tn < game.turn));
      const i = prev >= 0 ? startOfTurnIndex(prev) : -1;
      $('#undo-menu').hidden = true;
      if (i >= 0) undoAt(i);
    };
    document.addEventListener('click', () => {
      $('#undo-menu').hidden = true;
      $('#undo-one').setAttribute('aria-expanded', 'false');
    });
  }
  // Always shown on the table. Buttons are disabled when there is nothing to undo, or while a room undo waits for the friend.
  const show = !!game && !$('#table').hidden;
  box.hidden = !show;
  if (!show) return;
  const last = undoStack.at(-1);
  const thisStart = startOfTurnIndex(game.turn);
  const prevTurn = Math.max(-1, ...undoStack.map((x) => x.turn).filter((tn) => tn < game.turn));
  const busy = !!undoPending;
  const canUndo = !busy && (!!last || thisStart >= 0 || prevTurn >= 0);
  $('#undo-one').innerHTML = '<i class="ic ic-rotate-ccw"></i> <span>Undo</span>';
  $('#undo-one').disabled = !canUndo;
  if (!canUndo) $('#undo-menu').hidden = true;
  $('#undo-last-turn').textContent = 'Back to the start of my last turn';
  $('#undo-last-turn').disabled = busy || prevTurn < 0;
  $('#undo-turn').textContent = 'Back to the start of this turn';
  $('#undo-turn').disabled = busy || thisStart < 0;
  $('#undo-action').textContent = last ? t('ui.undo', { a: { $t: last.label } }) : 'Undo';
  $('#undo-action').disabled = busy || !last;
}

function gameOver(g) {
  decision = null;
  clearActions();
  $('#tips').innerHTML = '';
  oppStatus();
  openModal(() => {
    const [ic, title] = g.winner === 'draw' ? ['handshake', t('ui.drawGame')] : (hotseat || g.winner.idx === view) ? ['trophy', t('ui.youWin')] : ['frown', t('ui.oppWins')];
    return `<p class="over-title">${icon(ic)} ${esc(title)}</p><p>${esc(t(g.winReason.key, g.winReason.params))}</p>
      <p>${esc(t('ui.overText'))}</p>
      <div class="row"><button id="over-close">${esc(t('ui.lookBoard'))}</button><button class="primary" id="over-new">${esc(t('ui.new'))}</button></div>`;
  }, () => {
    $('#over-close').onclick = closeModal;
    $('#over-new').onclick = () => { closeModal(); openStart(); };
  });
}

// Deck chooser: uniform tiles with the deck's colours, its featured cards, a short description and its make-up.
let oppChoice = 'random';

function deckStats(d) {
  if (d.lazy) return d.counts;
  const n = { pokemon: 0, trainer: 0, energy: 0 };
  for (const [id, c] of Object.entries(d.list)) n[CARDS[id].kind] += c;
  return n;
}

function deckTile(k, d) {
  const s = deckStats(d);
  const [c1, c2 = c1] = d.types;
  const chips = d.types.map((x) => `<span class="chip">${energyIcon(x)}${esc(t('type.' + x))}</span>`).join('');
  const on = k === (pickFor === 'opp' ? (oppMode === 'choose' ? oppChoice : null) : selectedDeck);
  // Like the Decks page: the gold star on a favourite, the red tick on the chosen (active) deck.
  // Right-click shows the deck's cards; Enter or Space picks it like a click.
  const star = d.fav ? `<span class="fav-btn on" role="img" title="Favourite" aria-label="Favourite">${window.deckView.STAR(true)}</span>` : '';
  const tick = on ? `<span class="active-tick" role="img" title="Active deck" aria-label="Active deck">${window.deckView.TICK}</span>` : '';
  return `<div class="deck ${on ? 'sel' : ''}" data-deck="${k}" role="button" tabindex="0" aria-pressed="${on}" style="--c1:var(--${c1});--c2:var(--${c2})">
    ${star}${tick}
    <div class="deck-art"><div class="fan">${deckArt(d).map((src) => `<img src="${src}" alt="" loading="lazy">`).join('')}</div></div>
    <div class="deck-body">
      <div class="d-name">${esc(d.name)}</div>
      <div class="d-sub">${esc(d.user ? (d.updated ? 'Last modified ' + new Date(d.updated).toLocaleString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Your deck') : t('deck.' + k))}</div>
      <div class="d-types">${chips}</div>
      <div class="d-stats"><span><b>${s.pokemon}</b> Pokémon</span><span><b>${s.trainer}</b> ${esc(t('ui.trainers'))}</span><span><b>${s.energy}</b> ${esc(t('ui.energies'))}</span></div>
    </div>
  </div>`;
}

// Classic (1999–2000 rules) or Modern (Scarlet & Violet rules) decks; the choice is remembered.
// Standard (today's tournament cards: regulation marks H, I and J) is first and the default, then Modern, then Classic.
const FORMATS = ['standard', 'modern'];
let deckFormat = (() => { try { const f = localStorage.getItem('tcg-format2'); return FORMATS.includes(f) ? f : 'standard'; } catch { return 'standard'; } })();
const formatOf = (k) => DECKS[k]?.format || 'classic';
// Standard decks are the Modern decks whose every card is Standard-legal (scripts/standard-legal.mjs marks them).
const inFormat = (k, f) => (f === 'standard' ? DECKS[k]?.format === 'modern' && !!DECKS[k].standard : formatOf(k) === f);
const groupsFor = () => ['mine', 'battle'];
// Every deck that is not yours goes in one group, Battle And Theme.
const inGroup = (k, g) => (g === 'battle' ? DECKS[k].group !== 'mine' : DECKS[k].group === g);

// The rules that change between the two eras, as numbers you can read at a glance (the full text is on the rules page).
const FORMAT_RULES = {
  classic: ['trainers', 'prizeEach', 'powers'],
  modern: ['supporter', 'stadium', 'items', 'prize2', 'prize3', 'gx', 'abilities'],
  standard: ['supporter', 'stadium', 'items', 'prize2', 'prize3', 'abilities'],
};
// Three cards of the first deck of each era stand for it on its tab.
function eraCards(f) {
  const d = f === 'standard' ? Object.values(DECKS).find((x) => x.standard) : Object.values(DECKS).find((x) => x.format === 'modern' && x.group !== 'mine');
  return d ? d.featured.slice(0, 3).map((n, i) => d.featuredImgs?.[i] || CARDS[n]?.img).filter(Boolean) : [];
}

// The deck picker has the Decks page's tabs: My Deck, Standard, Battle And Theme (no "Create a Deck" tile here).
const PICK_TABS = [['mine', 'My Deck'], ['standard', 'Standard'], ['battle', 'Battle And Theme']];
let pickTab = (() => { try { const v = localStorage.getItem('tcg-picktab'); return PICK_TABS.some(([k]) => k === v) ? v : 'mine'; } catch { return 'mine'; } })();
// Same as the Decks page: Standard has no decks yet ("Coming later"); every built-in deck is in Battle And Theme.
const inPickTab = (k, tab) => (tab === 'mine' ? DECKS[k].group === 'mine'
  : tab === 'battle' && DECKS[k].group !== 'mine' && formatOf(k) === 'modern');

function renderDeckChoices() {
  const tabs = `<div class="ftabs" role="tablist">${PICK_TABS.map(([k, label]) =>
    `<button class="dtab ${k === pickTab ? 'on' : ''}" data-tab="${k}" role="tab" aria-selected="${k === pickTab}">${esc(label)}</button>`).join('')}</div>`;
  const list = Object.entries(DECKS).filter(([k]) => inPickTab(k, pickTab));
  const title = PICK_TABS.find(([k]) => k === pickTab)[1].replace('My Deck', 'My decks');
  const body = pickTab === 'standard' ? ''
    : list.length
    ? `<div class="deck-grid">${list.map(([k, d]) => deckTile(k, d)).join('')}</div>`
    : `<p class="pick-empty">${pickTab === 'mine' ? 'No decks yet. Make one on the <a href="/decks">Decks page</a>.' : 'No decks here yet.'}</p>`;
  const later = pickTab === 'standard' ? '<small>Coming later</small>' : '';
  $('#deck-choices').innerHTML = tabs + `<div class="pick-scroll"><div class="deck-group"><span>${esc(title)}</span>${later}</div>${body}</div>`;
  document.querySelectorAll('#deck-choices .dtab').forEach((b) => (b.onclick = () => {
    if (b.dataset.tab === pickTab) return;
    pickTab = b.dataset.tab;
    try { localStorage.setItem('tcg-picktab', pickTab); } catch { /* storage unavailable */ }
    renderDeckChoices();
    document.querySelector(`#deck-choices .dtab[data-tab="${pickTab}"]`)?.focus(); // the buttons were rebuilt
  }));
  document.querySelectorAll('#deck-choices .deck').forEach((b) => {
    b.onkeydown = (e) => { if (e.target === b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); b.click(); } };
    // deck-view.js, the same deck view as the Decks page.
    b.oncontextmenu = (e) => { e.preventDefault(); const key = b.dataset.deck; window.deckView.open(key, { builtin: !DECKS[key].user, name: DECKS[key].name }); };
  });
  document.querySelectorAll('#deck-choices .deck').forEach((b) => (b.onclick = async (e) => {
    const key = b.dataset.deck;
    document.querySelectorAll('.deck').forEach((x) => { x.classList.toggle('sel', x === b); x.setAttribute('aria-pressed', String(x === b)); });
    const forOpp = pickFor === 'opp';
    closeDeckPicker();
    if (forOpp) { oppChoice = key; oppMode = 'choose'; saveLocalOpts(); renderStartBar(); return; } // loaded when the game starts
    selectedDeck = key;
    try { localStorage.setItem('tcg-mydeck', key); } catch { /* storage unavailable */ }
    if (DECKS[key].lazy) {
      // Modern decks are downloaded when picked.
      b.classList.add('loading');
      deckLoading = true;
      renderStartBar();
      try { await loadDeck(key); } finally { b.classList.remove('loading'); deckLoading = false; }
      if (selectedDeck !== key) return;
    }
    renderStartBar();
  }));
  renderStartBar();
}

let deckLoading = false;
function renderStartBar() {
  if (oppChoice !== 'random' && !DECKS[oppChoice]) { oppChoice = 'random'; if (oppMode === 'choose') oppMode = 'random'; }
  // PoryZero's decks grouped like the deck chooser (same group names and order), so same-named decks are told apart.
  const eligible = Object.entries(DECKS).filter(([k]) => k !== selectedDeck && inFormat(k, deckFormat));
  const groups = groupsFor(deckFormat);
  const byGroup = groups.map((g) => [g, eligible.filter(([, d]) => d.group === g)]);
  const rest = eligible.filter(([, d]) => !groups.includes(d.group));
  if (rest.length) byGroup.push([null, rest]);
  const option = (v, l) => `<option value="${v}" ${v === oppChoice ? 'selected' : ''}>${esc(l)}</option>`;
  $('#opt-opp').innerHTML = option('random', t('ui.oppRandom')) + byGroup.filter(([, l]) => l.length)
    .map(([g, l]) => `<optgroup label="${esc(g ? t('deckgroup.' + g) : t('ui.otherDecks'))}">${l.map(([k, d]) => option(k, d.name)).join('')}</optgroup>`).join('');
  const mine = selectedDeck ? DECKS[selectedDeck].name : t('ui.pickFirst');
  const theirs = oppChoice === 'random' ? t('ui.oppRandom') : DECKS[oppChoice]?.name || '';
  // PoryZero's side of the matchup is the deck picker itself.
  $('#match-you').innerHTML = `<small>${esc(t('pl.0'))}</small><b>${esc(mine)}</b>`;
  $('#match-you').classList.toggle('empty', !selectedDeck);
  $('#opt-opp').title = theirs;
  $('#btn-start').disabled = !selectedDeck || deckLoading;
  renderPlayPanel();
  $('#btn-start').innerHTML = deckLoading ? `${icon('loader')} ${esc(t('ui.loadingDeck'))}` : selectedDeck ? esc(t('ui.start')) : esc(t('ui.pickFirst'));
}

function renderPlayPanel() {
  const d = selectedDeck && DECKS[selectedDeck];
  let stats = null;
  try { stats = d ? deckStats(d) : null; } catch { /* modern deck still loading */ }
  const total = stats ? stats.pokemon + stats.trainer + stats.energy : 0;
  const fan = d ? `<div class="pp-fan" aria-hidden="true">${deckArt(d).map((src) => `<img src="${src}" alt="">`).join('')}</div>` : '';
  const [c1] = d?.types || [];
  $('#pp-deck').style.setProperty('--c1', c1 ? `var(--${c1})` : '#2a75bb');
  $('#pp-deck').innerHTML = d
    ? `${fan}<div class="pp-kicker">${icon('layers')} My deck${total ? `<span class="sep"></span>${total} cards` : ''}</div>
       <h2 class="pp-name">${esc(d.name)}</h2>
       ${stats ? `<div class="pp-stats"><span>Pokémon<b>${stats.pokemon}</b></span><span>Trainers<b>${stats.trainer}</b></span><span>Energy<b>${stats.energy}</b></span></div>` : ''}
       <div class="pp-actions"><button class="pp-btn main" data-pick>${icon('arrow-left-right')} Change deck</button></div>`
    : `<div class="pp-kicker">${icon('layers')} My deck</div><h2 class="pp-name empty">No deck picked yet</h2>
       <div class="pp-actions"><button class="pp-btn main" data-pick>${icon('arrow-left-right')} Choose a deck</button></div>`;
  $('#pp-deck [data-pick]').onclick = () => openDeckPicker('mine'); // import, edit and delete live on the Decks page
  const off = !selectedDeck || deckLoading;
  $('#btn-play-local').disabled = off;
  $('#btn-play-local').textContent = deckLoading ? 'Loading deck…' : selectedDeck ? 'Start game' : 'Pick your deck first';
  $('#btn-host').disabled = off;
  $('#btn-join').disabled = off;
  renderModes();
}

// Right side of the Play page: Online (host / join a room) or Local (vs PoryZero or yourself, with the opponent's deck).
function renderModes() {
  document.querySelectorAll('.pp-where button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.where === playWhere)));
  document.querySelectorAll('.pp-pane').forEach((p) => { p.hidden = p.dataset.pane !== playWhere; });
  document.querySelectorAll('#pp-who button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.v === oppWho)));
  document.querySelectorAll('#pp-oppdeck button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.v === oppMode)));
  document.querySelectorAll('#pp-first button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.v === firstPick)));
  const who = oppWho === 'me' ? 'The other side plays' : 'PoryZero plays';
  const note = $('#pp-oppnote');
  const mine = selectedDeck ? `<b>${esc(DECKS[selectedDeck].name)}</b>` : 'your deck';
  if (oppMode === 'mirror') note.innerHTML = oppWho === 'me' ? `Both sides play ${mine}.` : `PoryZero plays ${mine} too.`;
  else if (oppMode === 'choose' && DECKS[oppChoice]) note.innerHTML = `${who} <b>${esc(DECKS[oppChoice].name)}</b>. <button class="pp-link pp-change" id="pp-change">Change</button>`;
  else note.textContent = `${who} a random Standard deck.`;
  const ch = $('#pp-change');
  if (ch) ch.onclick = () => openDeckPicker('opp');
}
let playWhere = 'local';   // 'online' | 'local'
let oppWho = 'cpu';        // 'cpu' (PoryZero) | 'me' (you play both sides)
let oppMode = 'random';    // 'random' | 'choose' | 'mirror'
let firstPick = 'coin';    // local: 'coin' (flip) | 'me' (you go first) | 'opp' (you go second)
let pickFor = 'mine';      // which deck the picker window sets
try {
  const o = JSON.parse(localStorage.getItem('tcg-local') || '{}');
  if (['online', 'local'].includes(o.where)) playWhere = o.where;
  if (['cpu', 'me'].includes(o.who)) oppWho = o.who;
  if (['random', 'choose', 'mirror'].includes(o.mode)) oppMode = o.mode;
  if (o.opp) oppChoice = o.opp;
  if (['coin', 'me', 'opp'].includes(o.first)) firstPick = o.first;
} catch { /* storage unavailable */ }
function saveLocalOpts() {
  try { localStorage.setItem('tcg-local', JSON.stringify({ where: playWhere, who: oppWho, mode: oppMode, opp: oppChoice, first: firstPick })); } catch { /* ignore */ }
}
function openDeckPicker(forWhom) {
  pickFor = forWhom;
  $('#picker-title').textContent = forWhom === 'opp' ? (oppWho === 'me' ? "Choose your opponent's deck" : "Choose PoryZero's deck") : 'Choose your deck';
  renderDeckChoices();
  $('#deck-picker').hidden = false;
  $('#deck-picker .dialog').scrollTop = 0;
  $('#picker-close').focus();
}
function closeDeckPicker() { $('#deck-picker').hidden = true; pickFor = 'mine'; }
// The opponent's deck for a local game.
function oppDeckFor(mine) {
  if (oppMode === 'mirror') return mine;
  if (oppMode === 'choose' && DECKS[oppChoice]) return oppChoice;
  const fmt = inFormat(mine, 'standard') || formatOf(mine) === 'modern' || DECKS[mine]?.user ? 'standard' : formatOf(mine);
  let pool = Object.keys(DECKS).filter((k) => k !== mine && !DECKS[k].user && inFormat(k, fmt));
  if (!pool.length) pool = Object.keys(DECKS).filter((k) => k !== mine && inFormat(k, formatOf(mine)));
  return pool[Math.floor(Math.random() * pool.length)];
}


// ---------------- Online rooms ----------------
// room: { code, token, role: 'host' | 'guest', me, oppName, es, sending }
let room = null;
// For testing from the browser console: window.__tcg() shows the live state.
window.__tcg = () => ({ game, view, decision, room, hotseat, render });
const roomPost = async (path, body) => {
  const r = await fetch('/api/rooms' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Server error ' + r.status);
  return j;
};
// Messages go out in order. While one trip is on its way, the next messages wait and then go together in one trip,
// so a move that makes many log lines and board updates costs one or two trips, not one each.
// A newer board update replaces an older one that has not gone out yet.
function roomSend(msg) {
  if (!room) return;
  const o = room;
  o.out = o.out || [];
  if (msg.t === 'state' || msg.t === 'save') o.out = o.out.filter((m) => m.t !== msg.t); // only the newest one matters
  o.out.push(msg);
  if (!o.flying) roomFlush(o);
}
// The page is closing or reloading: send what is left, and tell the friend at once that you are away
// (the server only sees the closed stream after the tunnel times it out, which can take a minute).
window.addEventListener('pagehide', () => {
  if (!room?.token || !navigator.sendBeacon) return;
  const msgs = [...(room.out || []).splice(0), { t: 'away' }];
  try { navigator.sendBeacon('/api/rooms/' + room.code + '/send', JSON.stringify({ token: room.token, msgs })); } catch { /* page is going */ }
});
async function roomFlush(o) {
  o.flying = true;
  while (o.out.length) {
    const msgs = o.out.splice(0);
    for (let tries = 0; tries < 3; tries++) {
      try { await roomPost('/' + o.code + '/send', { token: o.token, msgs }); break; } catch { await sleep(400 * (tries + 1)); }
    }
  }
  o.flying = false;
}
const myName = () => { try { return localStorage.getItem('tcg-name') || ''; } catch { return ''; } };

// Cards and Pokémon inside a prompt travel as references ({$card: uid}, {$mon: id}) and are looked up again on
// the other side, in its own copy of the game.
function enc(v, depth = 0) {
  if (v == null || typeof v !== 'object' || depth > 8) return typeof v === 'function' ? undefined : v;
  if (Array.isArray(v)) return v.map((x) => enc(x, depth + 1));
  if (v instanceof Mon) return { $mon: v.id };
  if (typeof v.idx === 'number' && Array.isArray(v.hand) && Array.isArray(v.deck)) return { $player: v.idx };
  if (typeof v.uid === 'number' && v.id && v.kind) return { $card: v.uid, id: v.id };
  const out = {};
  for (const [k, x] of Object.entries(v)) { const e = enc(x, depth + 1); if (e !== undefined) out[k] = e; }
  return out;
}
function cardsOf(g) {
  const all = [];
  for (const p of g.players) {
    all.push(...p.deck, ...p.hand, ...p.discard, ...p.prizes, ...(p.lost || []));
    for (const m of g.allMons(p)) all.push(...m.stack, ...m.energy, ...m.tools.map((x) => x.card));
  }
  if (g.stadium) all.push(g.stadium.card);
  return all;
}
function dec(g, v, depth = 0) {
  if (v == null || typeof v !== 'object' || depth > 8) return v;
  if (Array.isArray(v)) return v.map((x) => dec(g, x, depth + 1));
  if (typeof v.$player === 'number') return g.players[v.$player];
  if (typeof v.$mon === 'number') return g.players.flatMap((p) => g.allMons(p)).find((m) => m.id === v.$mon) || null;
  if (typeof v.$card === 'number') return cardsOf(g).find((c) => c.uid === v.$card) || { uid: v.$card, ...CARDS[v.id] };
  const out = {};
  for (const [k, x] of Object.entries(v)) out[k] = dec(g, x, depth + 1);
  return out;
}

// Host side: the guest's seat. Each decision is sent to the guest; the game waits for the answer.
class RemoteController {
  // Ask ids start at the time the controller was made, so after the host reloads, a late answer to an old ask
  // never matches a new one.
  constructor(myGame) { this.myGame = myGame; this.n = Date.now(); this.waiting = new Map(); this.asks = new Map(); }
  ask(kind, g, p, payload) {
    if (this.myGame !== gameId) return stale();
    const id = ++this.n;
    // At setup both players pick at the same time: the host's own question stays on screen.
    if (g.phase !== 'setup') clearActions('<div class="waiting">Waiting for ' + esc(room?.oppName || 'your friend') + '…</div>');
    const msg = { t: 'ask', id, kind, snap: g.serialize(), payload: enc(payload) };
    this.asks.set(id, msg);
    roomSend(msg);
    return new Promise((resolve) => this.waiting.set(id, (v) => resolve(dec(g, v))));
  }
  answer(id, value) { const r = this.waiting.get(id); if (r) { this.waiting.delete(id); this.asks.delete(id); r(value); } }
  // The guest came back (a reload): send the question it has not answered yet again.
  resend() { for (const msg of this.asks.values()) roomSend(msg); }
  async chooseAction(g, p, actions) {
    const key = await this.ask('action', g, p, null);
    const a = actions.find((x) => x.key === key) || actions.find((x) => x.kind === 'end') || actions[actions.length - 1];
    if (a) rememberForUndo(g, a); // the host's shared history records the guest's moves too
    return a;
  }
  choose(g, p, prompt) { return this.ask('choose', g, p, prompt); }
  chooseGroups(g, p, prompt) { return this.ask('groups', g, p, prompt); }
  chooseMany(g, p, prompt) { return this.ask('many', g, p, prompt); }
  energyStage(g, p, prompt) { return this.ask('energyStage', g, p, prompt); }
  attachStage(g, p, prompt) { return this.ask('attachStage', g, p, prompt); }
  setupBench(g, p, basics) { return this.ask('bench', g, p, basics); }
  // The friend benches one Basic at a time by dragging, as at a local table (null: Confirm, done).
  setupBenchOne(g, p, left) { return this.ask('benchOne', g, p, left); }
  setupBenchDone() { roomSend({ t: 'benchDone' }); }
  // Who goes first: the friend may call the coin, and chooses if they win the flip.
  callCoin(g, p) { return this.ask('callCoin', g, p, null); }
  chooseFirst(g, p) { return this.ask('chooseFirst', g, p, null); }
}

function lockOnlineToggles(on) {
  const cm = $('#coach-msg'); if (cm) cm.hidden = on;
  for (const id of ['opt-showmyprizes', 'opt-showoppprizes', 'opt-showopphand']) {
    const el = $('#' + id);
    if (!el) continue;
    if (on) { el.dataset.was = el.checked ? '1' : '0'; el.checked = false; }
    else if (el.dataset.was) { el.checked = el.dataset.was === '1'; delete el.dataset.was; }
    el.disabled = on;
  }
}

function roomStatus(html) { const el = $('#pp-room'); if (el) { el.hidden = !html; el.innerHTML = html || ''; } }

function listen() {
  const o = room;
  o.es = new EventSource('/api/rooms/' + o.code + '/events?token=' + o.token);
  // One message at a time, in order (a decision waits for the player); 'left' is handled at once.
  o.es.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (room !== o) return;
    if (m.t === 'taken') { roomTaken(o); return; }
    if (m.t === 'presence') { roomPresence(m.on); return; }
    if (m.t === 'away') { roomPresence(false); return; }
    if (m.t === 'resync') { guestResync(); return; }
    if (m.t === 'left' || m.t.startsWith('undo')) { onRoomMessage(m); return; }
    o.chain = (o.chain || Promise.resolve()).then(() => room === o && onRoomMessage(m)).catch((err) => console.error(err));
  };
  // Back after a lost connection (the server restarted, the Wi-Fi dropped): ask again what may have been lost.
  o.es.onopen = () => {
    o.opened = (o.opened || 0) + 1;
    if (room !== o || o.opened === 1) return;
    if (o.role === 'guest') roomSend({ t: 'hello', soft: true });
    else game?.controllers?.[1]?.resend?.();
  };
  // The browser stops trying after a failed reconnect (an error page): start a new stream a moment later.
  o.es.onerror = () => {
    if (o.taken || o.es.readyState !== EventSource.CLOSED) return;
    setTimeout(() => { if (room === o) listen(); }, 2000);
  };
}

// Closing or reloading the tab keeps the room: the server keeps your seat, and the Play page offers Rejoin.
// The other player sees that you are away until you are back. Leave (in the menu) ends the room.

// The same seat opened in another tab or browser: this page lets go of the room (the newer page plays on).
function roomTaken(o) {
  o.taken = true;
  o.es?.close();
  leaveRoom({ tell: false });
  if (game && !$('#table').hidden) {
    // Keep the saved game: the other tab (same browser) still needs it.
    let keep = null;
    try { keep = localStorage.getItem(SAVE_KEY); } catch { /* storage unavailable */ }
    abandonGame();
    try { if (keep) localStorage.setItem(SAVE_KEY, keep); } catch { /* storage unavailable */ }
  }
  openModal(() => '<h2>' + icon('door-open') + ' Opened somewhere else</h2><p>This room is now open in another tab or window. Play on there.</p><div class="row"><button class="primary" id="taken-ok">OK</button></div>',
    () => { $('#taken-ok').onclick = () => { closeModal(); checkRejoin(); }; }); // the Rejoin button takes the seat back here
}

// The other player's connection: a small note at the top of the board while they are away.
function roomPresence(on) {
  if (!room) return;
  room.oppOnline = on;
  let el = $('#room-away');
  if (on) { el?.remove(); return; }
  if (!game || $('#table').hidden) return;
  if (!el) { el = document.createElement('div'); el.id = 'room-away'; document.body.append(el); }
  el.innerHTML = `${icon('wifi-off')} ${esc(room.oppName || 'Your friend')} is away. Waiting for them to come back…`;
}

// The host reloaded and asks every question again from its saved game: drop the question on screen.
function guestResync() {
  if (!room || room.role !== 'guest' || !room.asking) return;
  if (decision) { decision.cancel(); return; }
  // A pick window is open: start this page again and rejoin, so nothing old is left on screen.
  try { sessionStorage.setItem('tcg-autorejoin', room.code); } catch { /* storage unavailable */ }
  location.reload();
}

function leaveRoom({ tell = true } = {}) {
  if (!room) return;
  const o = room;
  room = null;
  o.es?.close();
  if (tell) roomPost('/' + o.code + '/leave', { token: o.token }).catch(() => {});
  $('#room-away')?.remove();
  lockOnlineToggles(false);
  setPlayerNames(null);
  roomStatus('');
}

// After a reload (or on another visit) the server still has your seat: offer to go back to the room.
async function checkRejoin() {
  if (!me || room) return;
  let r = null;
  try { r = (await (await fetch('/api/rooms/mine')).json()).room; } catch { /* offline */ }
  if (!r || room) return;
  let auto = false;
  try { auto = sessionStorage.getItem('tcg-autorejoin') === r.code; sessionStorage.removeItem('tcg-autorejoin'); } catch { /* storage unavailable */ }
  if (auto) { rejoinRoom(r); return; }
  playWhere = 'online';
  renderModes();
  const who = r.oppName ? ' with <b>' + esc(r.oppName) + '</b>' : '';
  roomStatus('You are still in room <b class="room-code">' + r.code + '</b>' + who + '. '
    + '<button class="pp-btn main" id="room-rejoin">' + icon('door-open') + ' Rejoin the room</button> <button class="pp-link" id="room-drop">Leave the room</button>');
  $('#room-rejoin').onclick = () => rejoinRoom(r);
  $('#room-drop').onclick = () => {
    roomPost('/' + r.code + '/leave', { token: r.token }).catch(() => {});
    if (loadSave()?.room?.code === r.code) clearSave();
    roomStatus('');
  };
}
async function rejoinRoom(r) {
  leaveRoom({ tell: false });
  room = { code: r.code, token: r.token, role: r.role, deck: r.deck, oppName: r.oppName, oppOnline: r.oppOnline };
  if (r.role === 'guest') {
    if (r.deck) await ensureDeck(r.deck);
    listen();
    roomStatus('Rejoining room <b class="room-code">' + r.code + '</b>…');
    roomSend({ t: 'hello' }); // the host sends the table and its question again
    return;
  }
  // Host, nobody joined yet: wait for the friend again.
  if (!r.started) {
    listen();
    roomStatus('Room code <b class="room-code">' + r.code + '</b> · send it to your friend. Waiting for them to join… <button class="pp-link" id="room-cancel">Cancel</button>');
    $('#room-cancel').onclick = () => leaveRoom();
    return;
  }
  // Host with a game going: saved on the server and in this browser. The newer one wins.
  const here = loadSave(), there = r.save;
  const age = (s) => (s?.room?.code === r.code ? (s.game?.turn || 0) * 1e4 + (s.log?.length || 0) : -1);
  const save = age(here) >= age(there) ? here : there;
  await Promise.all([room.deck, r.oppDeck, ...(save?.game?.players || []).map((p) => p.deckKey)].filter(Boolean).map((k) => ensureDeck(k).catch(() => {})));
  if (age(save) < 0) {
    // No save yet (the game was still at setup): deal a new game for the same two decks.
    setPlayerNames(['You', room.oppName]);
    listen();
    roomStatus('');
    roomSend({ t: 'resync' });
    startGame(room.deck, { opp: r.oppDeck }).catch((err) => console.error(err));
    return;
  }
  room.deck = save.room.deck || room.deck;
  room.oppName = save.room.oppName || room.oppName;
  setPlayerNames(['You', room.oppName]);
  lockOnlineToggles(true);
  listen();
  roomStatus('');
  resumeGame(save, {
    onReady: () => {
      roomSend({ t: 'resync' }); // the guest drops the question on its screen: it is asked again
      roomSend({ t: 'start', decks: game.players.map((p) => p.deckKey), snap: game.serialize(), log: logEntries.slice(-200) });
    },
  }).catch((err) => console.error(err));
}

async function hostRoom() {
  if (!selectedDeck) return;
  leaveRoom();
  try {
    const r = await roomPost('', { name: myName(), deck: selectedDeck });
    room = { code: r.code, token: r.token, role: 'host', deck: selectedDeck, oppName: '' };
    listen();
    roomStatus('Room code <b class="room-code">' + r.code + '</b> · send it to your friend. Waiting for them to join… <button class="pp-link" id="room-cancel">Cancel</button>');
    $('#room-cancel').onclick = () => leaveRoom();
  } catch (err) { roomStatus('<span class="imp-bad">' + esc(err.message) + '</span>'); }
}

function openJoin() {
  if (!selectedDeck) return;
  openModal(() => '<h2>' + icon('user') + ' Join a room</h2><p>Type the 6-letter code your friend sent you. You play with <b>' + esc(DECKS[selectedDeck].name) + '</b>.</p>'
    + '<input id="join-code" class="join-code" maxlength="6" placeholder="ABC123" autocomplete="off"><p id="join-err" class="imp-bad"></p>'
    + '<div class="row"><button id="join-cancel">Cancel</button><button class="primary" id="join-ok">Join</button></div>',
  () => {
    const go = async () => {
      const code = $('#join-code').value.trim().toUpperCase();
      if (code.length !== 6) { $('#join-err').textContent = 'The code has 6 letters or numbers.'; return; }
      leaveRoom();
      try {
        const r = await roomPost('/' + code + '/join', { name: myName(), deck: selectedDeck });
        if (r.rejoin || r.role === 'host') { // your own seat in that room: go back to it
          closeModal();
          rejoinRoom({ code: r.code, token: r.token, role: r.role, deck: r.deck || selectedDeck, oppName: r.host || r.guest || '', started: r.role === 'guest' || !!r.started });
          return;
        }
        room = { code: r.code, token: r.token, role: 'guest', deck: selectedDeck, oppName: r.host };
        listen();
        closeModal();
        roomStatus('Joined room <b class="room-code">' + r.code + '</b>. Waiting for ' + esc(r.host) + ' to start…');
      } catch (err) { $('#join-err').textContent = err.message; }
    };
    $('#join-cancel').onclick = closeModal;
    $('#join-ok').onclick = go;
    $('#join-code').onkeydown = (e) => { if (e.key === 'Enter') go(); };
    $('#join-code').focus();
  });
}

// The guest's copy of the game, rebuilt from the host's latest snapshot.
let guestCtl = null;
function mirror(snap, draw = true) {
  game = Game.restore(snap, { controllers: [null, null], hooks: {} });
  if (draw) render();
  return game;
}

// The host's animations, played again on the guest's screen: the host sends each one with the table at that moment.
// The animations are written for "you are seat 0", so a seat number is turned around on the guest's side.
const FX_HOOKS = ['onAttack', 'onHit', 'onAttackEnd', 'onAttach', 'onEvolve', 'onBench', 'onTrainer', 'onTrainerDone', 'onCoin', 'onCoinCall', 'onFirstChoosing', 'onFirstChosen', 'onMulligan', 'onDraw', 'drawsSettled', 'onTurnStart'];
async function guestFx(m) {
  const g = mirror(m.snap, false);
  const args = dec(g, m.args || []);
  const info = args[0] && typeof args[0] === 'object' && !Array.isArray(args[0]) && typeof args[0].p === 'number' ? { ...args[0], p: args[0].p === view ? 0 : 1 } : args[0];
  try {
    switch (m.name) {
      case 'onAttack': await arenaOpen(info); break;
      case 'onHit': await onHit(info); break;
      case 'onAttackEnd': await arenaClose(); break;
      case 'onAttach': await onAttach(info); break;
      case 'onEvolve': await onEvolve(info); break;
      case 'onBench': onBench(info); break;
      case 'onTrainer': await onTrainer(info); break;
      case 'onTrainerDone': await onTrainerDone(info); break;
      case 'onCoin': {
        // Who goes first: the host called it, and "you go first" means the other seat here.
        const flip = (o) => (o?.key?.startsWith('coin.o.first.') ? { ...o, key: o.key.endsWith('.you') ? 'coin.o.first.opp' : 'coin.o.first.you' } : o);
        await showCoin(info?.why === 'first' ? { ...info, heads: flip(info.heads), tails: flip(info.tails) } : info);
        break;
      }
      // Who goes first (p: 0 is you here): a note while the other player calls the coin or chooses.
      case 'onCoinCall': if (info.p !== 0) { if (setupWaiting) setupWait(false); waitStage(t('ui.oppCalling')); } break;
      case 'onFirstChoosing': if (info.p !== 0) waitStage(t('ui.oppChoosing')); break;
      case 'onFirstChosen': if (info.p !== 0) await firstNotice(t(info.first ? 'ui.oppWentFirst' : 'ui.oppWentSecond')); else closeWait(); break;
      case 'onMulligan': if (setupWaiting) setupWait(false); await showMulligan(args[0], args[1]); break;
      case 'onDraw': if (args[0]?.idx === view && animateDraws && $('#opt-anim').checked) args[1].forEach((c) => pendingDraws.add(c.uid)); break;
      case 'drawsSettled': render(); await settleDraws(); break;
      case 'onTurnStart': if (args[0]?.idx === view) showYourTurn(); break;
    }
  } catch (err) { console.error(err); }
}

async function onRoomMessage(m) {
  if (m.t.startsWith('undo')) { handleUndoMsg(m); return; }
  if (m.t === 'left') {
    const name = room?.oppName || 'Your friend';
    leaveRoom({ tell: false });
    if (game && !$('#table').hidden) abandonGame();
    openModal(() => '<h2>' + icon('door-open') + ' ' + esc(name) + ' left</h2><p>The room is closed.</p><div class="row"><button class="primary" id="left-ok">OK</button></div>',
      () => { $('#left-ok').onclick = closeModal; });
    return;
  }
  if (room.role === 'host') {
    if (m.t === 'joined') {
      room.oppName = m.name || 'Friend';
      setPlayerNames(['You', room.oppName]);
      await ensureDeck(m.deck);
      if (!DECKS[m.deck]) { roomSend({ t: 'error', text: 'The host cannot find your deck.' }); return; }
      roomStatus('');
      // Not awaited: the game runs on its own, and this message queue must stay free for the guest's answers.
      startGame(room.deck, { opp: m.deck }).catch((err) => console.error(err));
    } else if (m.t === 'answer') {
      const ctl = game?.controllers?.[1];
      if (ctl instanceof RemoteController) ctl.answer(m.id, m.value);
    } else if (m.t === 'hello') {
      // The guest reloaded and rejoined: send the whole table again, then the question it still owes.
      // (soft: its connection came back, the page is still there: the table now and the question are enough.)
      const ctl = game?.controllers?.[1];
      if (game && ctl instanceof RemoteController) {
        roomSend(m.soft ? { t: 'state', snap: game.serialize() } : { t: 'start', decks: game.players.map((p) => p.deckKey), snap: game.serialize(), log: logEntries.slice(-200) });
        ctl.resend();
      }
    }
    return;
  }
  // guest
  if (m.t !== 'start' && !guestCtl) return; // a rejoin: wait for the host's 'start' with the whole table
  if (m.t === 'start') {
    await Promise.all(m.decks.map(ensureDeck));
    await Promise.all(m.decks.map((k) => loadDeck(k)));
    gameId++;
    view = 1;
    hotseat = false;
    dropParked(); clearTable();
    undoStack = [];
    logEntries = [];
    renderLog();
    resetTable();
    lockOnlineToggles(true);
    guestCtl = new HumanController(gameId);
    setPlayerNames([room.oppName || 'Host', 'You'], 1);
    roomStatus('');
    if (m.log) { logEntries = m.log; renderLog(); } // a rejoin: the game so far
    mirror(m.snap);
    if (!m.log) log({ key: 'log.decks', params: { a: DECKS[m.decks[1]].name, b: DECKS[m.decks[0]].name }, kind: 'sys' });
    if (game.phase === 'setup') setupWait(); // the host calls the coin first
    if (room.oppOnline === false) roomPresence(false);
  } else if (m.t === 'state') {
    if (!decision) {
      mirror(m.snap);
      if (game.phase === 'setup' && game.players[1].active) setupWait();
      else if (game.current?.idx === 0) clearActions('<div class="waiting">Waiting for ' + esc(room.oppName || 'your friend') + '…</div>');
    }
  } else if (m.t === 'log') {
    log(m.e);
  } else if (m.t === 'benchDone') {
    endSetupPick();
  } else if (m.t === 'fx') {
    if (game) await guestFx(m);
  } else if (m.t === 'ask') {
    // The same question can come twice after a rejoin (once from the queue, once sent again): answer it once.
    // Already answered: the answer may have been lost on the way, so send it again (the host takes it once).
    room.answered = room.answered || new Map();
    if (room.answered.has(m.id)) { roomSend({ t: 'answer', id: m.id, value: room.answered.get(m.id) }); return; }
    if (room.asking === m.id || !guestCtl) return;
    const cut = guestCut;
    room.asking = m.id;
    if (setupWaiting) setupWait(false); // your turn to choose now
    const g = mirror(m.snap), p = g.players[1];
    let ans;
    if (m.kind === 'action') ans = (await guestCtl.chooseAction(g, p, g.legalActions(p)))?.key;
    else if (m.kind === 'choose') ans = await guestCtl.choose(g, p, dec(g, m.payload));
    else if (m.kind === 'groups') ans = await guestCtl.chooseGroups(g, p, dec(g, m.payload));
    else if (m.kind === 'many') ans = await guestCtl.chooseMany(g, p, dec(g, m.payload));
    else if (m.kind === 'energyStage') ans = await guestCtl.energyStage(g, p, dec(g, m.payload));
    else if (m.kind === 'attachStage') ans = await guestCtl.attachStage(g, p, dec(g, m.payload));
    else if (m.kind === 'bench') ans = await guestCtl.setupBench(g, p, dec(g, m.payload));
    else if (m.kind === 'benchOne') ans = (await guestCtl.setupBenchOne(g, p, dec(g, m.payload))) ?? null;
    else if (m.kind === 'callCoin') ans = await guestCtl.callCoin(g, p);
    else if (m.kind === 'chooseFirst') ans = !!(await guestCtl.chooseFirst(g, p));
    if (room?.asking === m.id) room.asking = null;
    if (cut !== guestCut || !room) return; // an undo (or the host's reload) cancelled this decision
    const value = enc(ans);
    room.answered.set(m.id, value);
    if (room.answered.size > 50) room.answered.delete(room.answered.keys().next().value);
    roomSend({ t: 'answer', id: m.id, value });
  } else if (m.t === 'over') {
    const g = mirror(m.snap);
    g.winner = m.winner === 'draw' ? 'draw' : g.players[m.winner];
    g.winReason = m.reason;
    gameOver(g);
  } else if (m.t === 'error') {
    roomStatus('<span class="imp-bad">' + esc(m.text) + '</span>');
  }
}

// ---------------- Accounts ----------------
let me = null; // { id, email, name, role } when logged in
let firstAdmin = false; // no accounts yet and this is the host computer: the first sign up becomes admin
async function refreshMe() {
  try { const r = await (await fetch('/api/auth/me')).json(); me = r.user; firstAdmin = r.firstAdmin; } catch { me = null; }
  try { if (me) localStorage.setItem('tcg-name', me.name); } catch { /* storage unavailable */ }
  renderAccount();
}
function renderAccount() {
  document.body.classList.toggle('is-admin', me?.role === 'admin');
  const el = $('#account');
  if (!el) return;
  // Logged in: the player's name. Logged out: Log in (Sign up is on the login page). Log out is at the bottom of the menu.
  el.innerHTML = me
    ? '<span class="acc-name">' + icon('user') + ' ' + esc(me.name) + '</span>'
    : '<button class="pp-link acc-name" id="btn-login">' + icon('user') + ' Log in</button>';
  if (!me) $('#btn-login').onclick = () => openLogin('login');
  $('#btn-logout').hidden = !me;
}
$('#btn-logout').onclick = async () => { closeSettings(); await fetch('/api/auth/logout', { method: 'POST' }); await afterAuthChange(); };
async function afterAuthChange() {
  await refreshMe();
  for (const k of Object.keys(DECKS)) if (DECKS[k].user) removeUserDeck(k);
  if (selectedDeck && !DECKS[selectedDeck]) selectedDeck = null;
  await loadUserDecks();
  renderDeckChoices();
  window.dispatchEvent(new Event('tcg:auth')); // the Decks and Cards views read the account again
}
// Back on Play from the Decks view: your decks may have changed (made, edited, starred, deleted) and another deck
// may be the active one. Read them again (not during a game: it keeps the decks it started with).
async function refreshDecksFromServer() {
  for (const k of Object.keys(DECKS)) if (DECKS[k].user) removeUserDeck(k);
  await loadUserDecks();
  try { const k = localStorage.getItem('tcg-mydeck'); if (k && DECKS[k]) selectedDeck = k; } catch { /* storage unavailable */ }
  if (!selectedDeck || !DECKS[selectedDeck]) selectedDeck = Object.keys(DECKS).find((k) => DECKS[k].user) || Object.keys(DECKS).find((k) => inFormat(k, 'standard')) || null;
  if (selectedDeck && DECKS[selectedDeck].lazy) loadDeck(selectedDeck).then(() => renderStartBar()).catch(() => {});
  renderDeckChoices();
}
window.addEventListener('tcg:view', (e) => {
  if (e.detail !== 'play') { if (!$('#deck-picker').hidden) closeDeckPicker(); return; }
  if (!$('#start').hidden && !document.body.classList.contains('booting')) refreshDecksFromServer();
});
// Run fn only when logged in; otherwise ask to log in first (and run it after).
function needLogin(why, fn) {
  if (me) return fn();
  openLogin('login', why, fn);
}
function openLogin(mode = 'login', why = '', then = null) {
  const signup = mode === 'signup';
  openModal(() => '<h2>' + icon('user') + ' ' + (signup ? 'Sign up' : 'Log in') + '</h2>'
    + (why ? '<p class="imp-help">' + esc(why) + '</p>' : '')
    + (signup && firstAdmin ? '<p class="imp-help">No accounts yet. This first account becomes the <b>admin</b> and needs no invite code.</p>' : '')
    + '<form id="auth-form" class="auth-form">'
    + '<label class="imp-row"><span>Email</span><input id="au-email" type="email" autocomplete="email" required maxlength="254"></label>'
    + '<label class="imp-row"><span>Password</span><input id="au-pw" type="password" autocomplete="' + (signup ? 'new-password' : 'current-password') + '" required minlength="8" maxlength="200"></label>'
    + (signup ? '<label class="imp-row"><span>Player name</span><input id="au-name" maxlength="20" autocomplete="nickname" required></label>'
      + (firstAdmin ? '' : '<label class="imp-row"><span>Invite code</span><input id="au-invite" maxlength="12" autocomplete="off" required></label>') : '')
    + '<p id="au-err" class="imp-bad"></p>'
    + '<div class="row"><button type="button" id="au-switch" class="pp-link">' + (signup ? 'I have an account' : 'I need an account') + '</button>'
    + '<button type="button" id="au-cancel">Cancel</button><button class="primary" type="submit">' + (signup ? 'Sign up' : 'Log in') + '</button></div></form>',
  () => {
    $('#au-cancel').onclick = closeModal;
    $('#au-switch').onclick = () => openLogin(signup ? 'login' : 'signup', why, then);
    $('#au-email').focus();
    $('#auth-form').onsubmit = async (e) => {
      e.preventDefault();
      const body = { email: $('#au-email').value, password: $('#au-pw').value };
      if (signup) { body.name = $('#au-name').value; body.invite = $('#au-invite')?.value || ''; }
      const res = await fetch('/api/auth/' + (signup ? 'register' : 'login'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const r = await res.json().catch(() => ({}));
      if (!res.ok) { $('#au-err').textContent = r.error || 'Something went wrong.'; return; }
      closeModal();
      await afterAuthChange();
      then?.();
    };
  });
}
// A friend's deck (in a room): only its key is known, so load its summary.
async function ensureDeck(key) {
  if (DECKS[key] || !/^u-[0-9a-f]{10}$/.test(key)) return;
  try { const r = await fetch('/api/decks/' + key + '/info'); if (r.ok) addUserDeck(await r.json()); } catch { /* offline */ }
}

// ---------------- Imported decks (stored on the server, one list per user) ----------------
async function loadUserDecks() {
  try {
    const list = await (await fetch('/api/decks')).json();
    for (const s of list) addUserDeck(s);
  } catch { /* the server is unreachable: the built-in decks still work */ }
}

function openImport(edit = null) {
  let checked = null;
  const name0 = (() => { try { return localStorage.getItem('tcg-name') || ''; } catch { return ''; } })();
  openModal(() => `<h2>${icon('package')} ${edit ? 'Edit deck' : 'Import a deck'}</h2>
    <p class="imp-help">Paste a deck list (PTCG Live format, one card per line, like <code>4 Dragapult ex TWM 130</code>).
      Only cards the game already knows can be used.</p>
    <label class="imp-row"><span>Deck name</span><input id="imp-name" maxlength="40" placeholder="My Dragapult" value="${esc(edit?.name || '')}"></label>
    <textarea id="imp-text" rows="12" placeholder="Pokémon: 16&#10;4 Dreepy TWM 128&#10;...">${esc(edit?.text || '')}</textarea>
    <div id="imp-result"></div>
    <div class="row"><button id="imp-cancel">Cancel</button><button id="imp-check">Check</button><button class="primary" id="imp-save" disabled>Save deck</button></div>`,
  () => {
    const out = $('#imp-result');
    $('#imp-cancel').onclick = closeModal;
    $('#imp-text').oninput = () => { checked = null; $('#imp-save').disabled = true; };
    if (edit) $('#imp-check').click();
    $('#imp-check').onclick = async () => {
      out.innerHTML = '<p>Checking…</p>';
      try {
        const r = await (await fetch('/api/decks/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: $('#imp-text').value }) })).json();
        const total = r.found.reduce((a, f) => a + f.count, 0);
        const bad = r.missing.length || r.problems.length;
        out.innerHTML = `<p class="imp-sum ${bad ? 'bad' : 'good'}">${total} cards found${bad ? '' : ' — ready to save'}.</p>`
          + (r.missing.length ? `<p class="imp-bad"><b>Not supported yet:</b> ${r.missing.map((m) => esc(m.count + ' ' + m.name)).join(', ')}</p>` : '')
          + r.problems.map((p) => `<p class="imp-bad">${esc(p)}</p>`).join('')
          + r.notes.map((p) => `<p class="imp-note">${esc(p)}</p>`).join('');
        checked = bad ? null : $('#imp-text').value;
        $('#imp-save').disabled = !checked;
      } catch (err) { out.innerHTML = `<p class="imp-bad">${esc(err.message)}</p>`; }
    };
    $('#imp-save').onclick = async () => {
      if (!checked) return;
      const name = $('#imp-name').value.trim();
      if (!name) { $('#imp-name').focus(); out.insertAdjacentHTML('afterbegin', '<p class="imp-bad">Give the deck a name.</p>'); return; }
      const res = edit
        ? await fetch('/api/decks/' + edit.key, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, text: checked }) })
        : await fetch('/api/decks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, text: checked }) });
      const r = await res.json();
      if (!res.ok) { out.innerHTML = `<p class="imp-bad">${esc(r.error || 'Could not save.')}</p>`; return; }
      if (edit) { removeUserDeck(edit.key); }
      addUserDeck(r.deck);
      closeModal();
      deckFormat = r.deck.standard ? 'standard' : r.deck.format;
      selectedDeck = r.deck.key;
      renderDeckChoices();
      document.querySelector(`.deck[data-deck="${r.deck.key}"]`)?.click();
    };
  });
}

// ---------------------------------------------------------------- New cards (AI-made, owner-checked)
const REVIEW_LABEL = { queued: 'Waiting for AI', working: 'AI is working', review: 'Check me', approved: 'Approved', rejected: 'Rejected', failed: 'AI could not' };
function cardFacts(c) {
  if (!c) return '';
  const line = (h, t) => '<div class="rv-line"><b>' + esc(h) + '</b> ' + esc(t || '') + '</div>';
  let h = '';
  if (c.kind === 'pokemon') {
    h += '<div class="rv-meta">' + esc([c.stage ? 'Stage ' + c.stage : 'Basic', c.hp + ' HP', c.type, c.evolvesFrom ? 'from ' + c.evolvesFrom : ''].filter(Boolean).join(' · ')) + '</div>';
    if (c.power) h += line((c.power.ability ? 'Ability: ' : 'Power: ') + c.power.name, c.power.text);
    for (const a of c.attacks || []) h += line(a.name + ' (' + (a.cost || []).join(', ') + ')' + (a.damage ? ' ' + a.damage : ''), a.text);
  } else h += line(c.ttype || c.kind, c.text);
  return h;
}
async function openReview() {
  let list = [], owner = false;
  try { [list, { owner }] = await Promise.all([fetch('/api/cards/review').then((r) => r.json()), fetch('/api/me').then((r) => r.json())]); } catch { /* offline */ }
  const row = (r) => '<div class="rv-card" data-id="' + r.id + '">'
    + (r.card?.imgLarge || r.card?.img ? '<img src="' + esc(r.card.imgLarge || r.card.img) + '" alt="" loading="lazy">' : '<div class="rv-noimg">' + icon('package') + '</div>')
    + '<div class="rv-body"><div class="rv-head"><b>' + esc(r.name) + '</b> <span class="rv-set">' + esc((r.set + ' ' + r.number).trim()) + '</span>'
    + '<span class="rv-st st-' + r.status + '">' + esc(REVIEW_LABEL[r.status] || r.status) + '</span></div>'
    + cardFacts(r.card)
    + (r.notes.length ? '<ul class="rv-notes">' + r.notes.map((n) => '<li>' + esc(n) + '</li>').join('') + '</ul>' : '')
    + (r.problem ? '<p class="imp-bad">' + esc(r.problem) + '</p>' : '')
    + (owner && r.status === 'review' ? '<div class="row"><button data-act="reject">Reject</button><button class="primary" data-act="approve">Approve</button></div>' : '')
    + (owner && ['rejected', 'failed'].includes(r.status) ? '<div class="row"><button data-act="retry">Ask AI again</button></div>' : '')
    + '</div></div>';
  openModal(() => '<h2>' + icon('sparkles') + ' New cards</h2><p class="imp-help">Cards the AI made for a new set. A card can be used once the owner approves it.'
    + (owner ? '' : ' Approving works only on the host computer.') + '</p>'
    + '<div class="rv-list">' + (list.length ? list.map(row).join('') : '<p>No new cards yet.</p>') + '</div>'
    + '<div class="row"><button id="rv-close">Close</button></div>',
  (root) => {
    $('#rv-close').onclick = closeModal;
    root.querySelectorAll('[data-act]').forEach((b) => (b.onclick = async () => {
      const id = b.closest('.rv-card').dataset.id;
      b.disabled = true;
      const res = await fetch('/api/cards/review/' + id + '/' + b.dataset.act, { method: 'POST' });
      if (!res.ok) { b.disabled = false; alert((await res.json()).error || 'Could not do that.'); return; }
      openReview();
    }));
  });
}

// A built-in deck is read-only. "Copy and edit" saves a copy as the user's own deck, then opens it for editing.
async function cloneBuiltinDeck(key) {
  const d = DECKS[key];
  const res = await fetch('/api/decks/clone/' + key, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: (d?.name || key) + ' (copy)' }) });
  const r = await res.json();
  if (!res.ok) { alert(r.error || 'Could not copy the deck.'); return; }
  addUserDeck(r.deck);
  deckFormat = r.deck.standard ? 'standard' : r.deck.format;
  selectedDeck = r.deck.key;
  renderDeckChoices();
  document.querySelector(`.deck[data-deck="${r.deck.key}"]`)?.click();
  openEditDeck();
}

// Opens the user's own deck in the list editor, filled with its current list.
async function openEditDeck() {
  const key = selectedDeck;
  const info = await (await fetch('/api/decks/' + key + '/info')).json();
  openImport({ key, name: info.name, text: info.list || '' });
}

function deleteUserDeck(key) {
  const d = DECKS[key];
  if (!d?.user) return;
  openModal(() => `<h2>${icon('triangle-alert')} Delete ${esc(d.name)}?</h2><p>The deck is removed for everyone who plays on this site.</p>
    <div class="row"><button id="del-cancel">Cancel</button><button class="primary danger" id="del-ok">Delete</button></div>`,
  () => {
    $('#del-cancel').onclick = closeModal;
    $('#del-ok').onclick = async () => {
      await fetch('/api/decks/' + key, { method: 'DELETE' });
      removeUserDeck(key);
      if (selectedDeck === key) selectedDeck = null;
      closeModal();
      renderDeckChoices();
    };
  });
}

function openStart() {
  renderDeckChoices();
  $('#start').hidden = false;
}

function switchLanguage(lang) {
  setLang(lang);
  applyStaticText();
  renderDeckChoices();
  render();
  renderLog();
  renderDecision();
  renderCoach();
  renderOppStatus();
  if (winState) showWin(winState);
  if (engine) applyEngine(engine);
  if (modalRenderer) { $('#modal-body').innerHTML = modalRenderer.html(); modalRenderer.bind?.($('#modal-body')); }
  inspect(null);
}

document.querySelectorAll('.lang button').forEach((b) => (b.onclick = () => switchLanguage(b.dataset.lang)));
$('#opt-hints').onchange = renderDecision;
$('#btn-start').onclick = () => startGame(selectedDeck);
$('#btn-play-local').onclick = () => startGame(selectedDeck, { self: oppWho === 'me', opp: oppDeckFor(selectedDeck), first: firstPick });
document.querySelectorAll('#pp-first button').forEach((b) => (b.onclick = () => { firstPick = b.dataset.v; saveLocalOpts(); renderModes(); }));
document.querySelectorAll('.pp-where button').forEach((b) => (b.onclick = () => { playWhere = b.dataset.where; saveLocalOpts(); renderModes(); }));
document.querySelectorAll('#pp-who button').forEach((b) => (b.onclick = () => { oppWho = b.dataset.v; saveLocalOpts(); renderModes(); }));
document.querySelectorAll('#pp-oppdeck button').forEach((b) => (b.onclick = () => {
  if (b.dataset.v === 'choose') { openDeckPicker('opp'); return; } // set once a deck is picked
  oppMode = b.dataset.v; saveLocalOpts(); renderModes();
}));
$('#picker-close').onclick = closeDeckPicker;
$('#deck-picker').onclick = (e) => { if (e.target.id === 'deck-picker') closeDeckPicker(); };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#deck-picker').hidden) closeDeckPicker(); });
if ($('#nav-import')) $('#nav-import').onclick = (e) => { e.preventDefault(); needLogin('Log in to import your own decks.', openImport); };
if ($('#nav-review')) $('#nav-review').onclick = (e) => { e.preventDefault(); openReview(); };
$('#btn-host').onclick = () => needLogin('Log in to play with a friend.', hostRoom);
$('#btn-join').onclick = () => needLogin('Log in to play with a friend.', openJoin);
$('#opt-opp').onchange = (e) => { oppChoice = e.target.value; renderStartBar(); };
$('#btn-new').onclick = () => {
  if (!$('#settings').hidden) closeSettings(); // Leave game sits at the bottom of the menu
  const inProgress = game && !game.winner && !$('#table').hidden;
  if (!inProgress) { closeModal(); openStart(); return; }
  openModal(() => `<h2>${icon('door-open')} ${esc(t('ui.newConfirm.title'))}</h2><p>${esc(t('ui.newConfirm.text'))}</p>
    <div class="row"><button id="new-cancel">${esc(t('ui.cancel'))}</button><button class="primary danger" id="new-ok">${esc(t('ui.newConfirm.ok'))}</button></div>`,
  () => {
    $('#new-cancel').onclick = closeModal;
    $('#new-ok').onclick = abandonGame;
  }, 'exit-confirm');
};

// Cancel the current game: its async turn loop goes stale, overlays close and the saved state is deleted.
function abandonGame() {
  leaveRoom();
  view = 0;
  gameId++; dropParked(); clearTable();
  game = null;
  decision = null;
  undoStack = [];
  if (drag) endDrag(true);
  endSetupPick();
  callStage?.remove();
  callStage = null;
  document.querySelectorAll('.coin-ov, .arena, .fly, .tumble, .float-dmg, .burst, .drop-menu').forEach((x) => x.remove());
  if (rpsStage) { rpsReset(rpsStage); rpsStage.remove(); rpsStage = null; }
  rpsAgain = false;
  arena = null;
  document.body.classList.remove('arena-on');
  clearSave();
  closeModal();
  clearActions();
  oppStatus();
  $('#table').hidden = true;
  openStart();
}
// Full screen on/off.
$('#btn-full').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.().catch(() => {});
};
document.addEventListener('fullscreenchange', () => {
  $('#btn-full i').className = 'ic ' + (document.fullscreenElement ? 'ic-minimize' : 'ic-maximize');
  $('#btn-full').title = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
  $('#btn-home-full').innerHTML = window.siteBarIcon?.(!!document.fullscreenElement) || '';
  $('#btn-home-full').title = $('#btn-full').title;
});
// The same two buttons on the home page: Settings and full screen.
$('#btn-home-settings').onclick = () => openSettings('settings');
$('#btn-home-full').onclick = () => $('#btn-full').click();
// Game log button, bottom right of the board: opens or closes the log as a floating card on the board.
function setLog(open) {
  document.body.classList.toggle('log-open', open);
  $('#btn-log').setAttribute('aria-pressed', String(open));
  if (open) logScrollNewest();
}
$('#btn-log').onclick = () => setLog(!document.body.classList.contains('log-open'));
$('#btn-settings').onclick = () => openSettings('settings');
$('#engine-badge').disabled = true; // label only: the engine is changed from the menu, not during a game
let settingsFrom = null; // where focus goes back to when Settings closes
function closeSettings() {
  $('#settings').hidden = true;
  settingsFrom?.focus?.();
  settingsFrom = null;
}
$('#settings-close').onclick = closeSettings;
$('#settings').onclick = (e) => { if (e.target.id === 'settings') closeSettings(); };
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#settings').hidden) closeSettings(); });
// Click a Prize pile or the opponent's hand: a window with those cards, face up or face down per the two Settings switches.
function showCardsWindow(title, cards, faceUp) {
  document.getElementById('cards-win')?.remove();
  const ov = document.createElement('div');
  ov.id = 'cards-win';
  ov.style.cssText = 'position:fixed;inset:0;z-index:9000;background:rgba(10,12,20,.85);display:flex;align-items:center;justify-content:center';
  const imgs = cards.map((c) => '<img src="' + (faceUp && c.img ? c.img : CARD_BACK) + '" alt="" draggable="false" style="width:150px;border-radius:8px;box-shadow:0 2px 8px #0008">').join('');
  ov.innerHTML = '<div style="background:#1b2030;color:#fff;border-radius:14px;padding:20px;max-width:90vw;max-height:88vh;overflow:auto;font:15px system-ui">'
    + '<div style="display:flex;justify-content:space-between;align-items:center;gap:20px;margin-bottom:14px"><b style="font-size:18px">' + esc(title) + ' (' + cards.length + ')</b>'
    + '<button id="cards-win-x" style="padding:6px 14px;border-radius:8px;border:0;background:#ffcb05;color:#222;font-weight:600;cursor:pointer">Close</button></div>'
    + '<div style="display:flex;flex-wrap:wrap;gap:12px">' + (imgs || 'No cards.') + '</div></div>';
  ov.onclick = (e) => { if (e.target === ov || e.target.id === 'cards-win-x') ov.remove(); };
  document.body.appendChild(ov);
}
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') document.getElementById('cards-win')?.remove(); });
document.addEventListener('click', (e) => {
  if (!game || prizeStage || document.getElementById('cards-win')) return;
  const el = e.target.closest?.('#opp-hand'); // a left click on the Prize cards does nothing
  if (!el) return;
  const mine = game.players[view], theirs = game.players[1 - view];
  if (el.id === 'you-prizes') showCardsWindow('Your Prize cards', mine.prizes, $('#opt-showmyprizes').checked);
  else if (el.id === 'opp-prizes') showCardsWindow("Opponent's Prize cards", theirs.prizes, $('#opt-showoppprizes').checked);
  else showCardsWindow("Opponent's hand", theirs.hand, $('#opt-showopphand').checked);
});
// The Professor is removed: its two switches stay off (hidden) so the rest of the code sees "off".
$('#opt-coach').checked = false;
$('#opt-hints').checked = false;
// Remember the settings between visits.
for (const id of ['opt-anim', 'opt-evo', 'opt-oppcard', 'opt-showmyprizes', 'opt-showoppprizes', 'opt-showopphand']) {
  try { const v = localStorage.getItem(id); if (v != null) $('#' + id).checked = v === '1'; } catch { /* storage unavailable */ }
  $('#' + id).addEventListener('change', (e) => { if (id.startsWith('opt-show')) { try { render(); } catch { /* no game yet */ } } try { localStorage.setItem(id, e.target.checked ? '1' : '0'); } catch { /* ignore */ } });
}
// Log Display: two buttons, one picked. Saved like the switches above.
function syncLogOrder() {
  const v = logDesc() ? 'desc' : 'asc';
  for (const b of document.querySelectorAll('#opt-logorder button')) b.setAttribute('aria-checked', String(b.dataset.v === v));
}
for (const b of document.querySelectorAll('#opt-logorder button')) {
  b.onclick = () => { try { localStorage.setItem('opt-logorder', b.dataset.v); } catch { /* ignore */ } syncLogOrder(); renderLog(); };
}
syncLogOrder();
// The rules page highlights the rules you are playing with (or the tab picked on the start screen).
$('#start-rules').onclick = () => {
  if (!$('#settings').hidden) closeSettings(); // How to play now opens from Settings
  const fmt = game && $('#start').hidden ? (game.modern ? 'modern' : 'classic') : deckFormat === 'standard' ? 'modern' : deckFormat;
  $('#rules-body').dataset.format = fmt;
  document.querySelectorAll('#rules-body thead th[class]').forEach((th) => { th.dataset.you = th.classList.contains('c-' + fmt) ? t('rules.youPlay') : ''; });
  $('#rules').hidden = false;
};
$('#rules-close').onclick = () => { $('#rules').hidden = true; };
$('#rules').onclick = (e) => { if (e.target.id === 'rules') $('#rules').hidden = true; };
applyStaticText();
inspect(null);
// Know which engine PoryZero uses before a saved game picks up again (until then it and the Professor use the CPU engine).
await Promise.race([refreshEngine(), new Promise((r) => setTimeout(r, 1500))]);
await refreshMe();
await loadUserDecks();
// Your default deck: the last one you picked, else your first own deck.
try {
  const k = localStorage.getItem('tcg-mydeck');
  if (!selectedDeck && k && DECKS[k]) selectedDeck = k;
} catch { /* storage unavailable */ }
if (!selectedDeck) selectedDeck = Object.keys(DECKS).find((k) => DECKS[k].user) || Object.keys(DECKS).find((k) => inFormat(k, 'standard')) || null;
if (selectedDeck && DECKS[selectedDeck].lazy) loadDeck(selectedDeck).then(() => renderStartBar()).catch(() => {});
const saved = loadSave();
// An online game waits for Rejoin on the Play page; a game against PoryZero picks up at once.
if (saved?.game && !saved.room) resumeGame(saved).catch(() => { clearSave(); openStart(); });
else openStart();
document.body.classList.remove('booting'); // the play panel shows only once it is filled in
checkRejoin();
// Log in / Sign up links on the Decks and Cards pages come here as /?login or /?signup.
{
  const q = new URLSearchParams(location.search);
  if (!me && (q.has('login') || q.has('signup'))) openLogin(q.has('signup') ? 'signup' : 'login');
}

// Main-screen End turn button in the middle lane. It mirrors the side bar's End turn button.
(() => {
  const src = () => document.querySelector('#end-slot .k-end');
  const mid = document.getElementById('mid-end');
  const slot = document.getElementById('end-slot');
  if (!mid || !slot) return;
  const sync = () => {
    const b = src();
    mid.hidden = false; // always shown; dark when you cannot end the turn now
    mid.disabled = !b || b.disabled;
    mid.classList.toggle('go', !mid.disabled && !!b?.classList.contains('go'));
  };
  mid.addEventListener('click', () => src()?.click());
  new MutationObserver(sync).observe(slot, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'disabled'] });
  sync();
})();
// A big "Your turn" in the middle of the screen, shown once as your turn starts (before the draw).
function showYourTurn() {
  document.querySelector('.your-turn-banner')?.remove();
  const el = document.createElement('div');
  el.className = 'your-turn-banner';
  el.textContent = 'Your turn';
  document.body.append(el);
  setTimeout(() => el.remove(), 1400);
}

// ---------------- Comments on PoryZero's play (saved with the game log) ----------------
// A note box, bottom left of the board. Notes are kept per turn; the box empties when PoryZero's turn starts. Each game is saved to feedback/ by the server.
var fbEntries = [];   // [{ turn, text }]
var fbCurrent = null; // the entry the box is editing
var fbSaved = true;   // the current game has been written out
var fbDecks = null;
function fbActive() { return !!game && !room && !hotseat && !webOnly && !inApp; }
function fbSync() {
  const on = fbActive();
  $('#btn-comment').hidden = !on;
  if (!on) setComment(false);
}
function setComment(open) {
  $('#comment-panel').hidden = !open;
  $('#btn-comment').setAttribute('aria-pressed', String(open));
  if (open) $('#comment-text').focus();
}
$('#btn-comment').onclick = () => setComment($('#comment-panel').hidden);
$('#comment-text').addEventListener('input', () => {
  const text = $('#comment-text').value;
  if (!fbCurrent) { fbCurrent = { turn: game?.turn ?? 0, text: '' }; fbEntries.push(fbCurrent); }
  fbCurrent.text = text;
});
// PoryZero's turn starts: the box empties; what was written stays in fbEntries.
function fbNewTurn() { fbCurrent = null; $('#comment-text').value = ''; }
function fbReset() { fbEntries = []; fbCurrent = null; fbSaved = false; $('#comment-text').value = ''; setComment(false); fbSync(); }
function fbPayload(result) {
  return {
    savedAt: new Date().toISOString(),
    result,
    decks: game ? game.players.map((p) => ({ key: p.deckKey, name: DECKS[p.deckKey]?.name || p.deckKey })) : fbDecks,
    turns: game?.turn ?? 0,
    comments: fbEntries.filter((c) => c.text.trim()),
    log: logEntries.filter((e) => e.kind !== 'rule').map((e) => ({ kind: e.kind, text: t(e.key, e.params) })),
  };
}
// Write the game out once: at game over, when a new game starts, or when the page closes.
function fbFlush(result, { beacon = false } = {}) {
  if (fbSaved || !game || !fbActive()) return;
  fbSaved = true;
  const body = JSON.stringify(fbPayload(result));
  fetch('/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: beacon }).catch(() => {});
}
window.addEventListener('pagehide', () => fbFlush('quit', { beacon: true }));