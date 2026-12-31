// Text lookup. English only: the strings live in i18n/en.js.
// Templates use {param}; special params ($card, $pl, ...) are resolved here in t().
// Card, attack, Ability and deck names stay as printed on the card images.

import * as en from './i18n/en.js';

const EN = en.STRINGS;
export const LANGS = ['en'];
export const CARD_TEXT_TR = {};
export const RULES_HTML = { en: en.RULES };

export const getLang = () => 'en';
export function setLang() { /* English only */ }

export function cardName(c) {
  if (c.kind === 'energy' && !c.special) return t('energy', { t: t('type.' + c.energyType) });
  return c.name;
}

function resolve(v) {
  if (v == null) return '';
  if (typeof v !== 'object') return v;
  if (v.$t) return t(v.$t.key, v.$t.params);
  if (v.$card) return cardName(v.$card);
  if ('$pl' in v) return NAMES ? NAMES[v.$pl] : t('pl.' + v.$pl);
  if (v.$st) return t('st.' + v.$st);
  if ('$coin' in v) return t(v.$coin ? 'coin.h' : 'coin.t');
  if (v.$type) return t('type.' + v.$type);
  if (v.$slot) return t('slot.' + v.$slot[0], { n: v.$slot[1] });
  if (v.$hidden) return t('hidden');
  // Hidden cards show in a game against PoryZero (the log tells everything). Online, only the owner sees them.
  if ('$secret' in v) return !NAMES || v.$secret === SEAT ? resolve(v.v) : t('hidden');
  if (v.$parts) return v.$parts.map((x) => (v.lead ? ', ' : '') + t('detail.' + x.k, { l: { $list: x.cards } })).join(v.lead ? '' : ', ');
  if (v.$list) { // "A and B", "A, B and C", "Fighting Energy x2"
    const names = [], count = {};
    for (const c of v.$list) { const n = String(resolve(c)); if (!(n in count)) { count[n] = 0; names.push(n); } count[n]++; }
    const items = names.map((n) => (count[n] > 1 ? `${n} x${count[n]}` : n));
    return items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items[0] || '';
  }
  if (Array.isArray(v)) return v.length ? ` (${v.map((n) => t('note.' + n.$note)).join(', ')})` : '';
  return String(v);
}

// Online games: the two seats get real names (['You', 'Ash'] or ['Ash', 'You']), and 'PoryZero' in the texts becomes the friend.
let NAMES = null, SEAT = 0;
export function setPlayerNames(n, seat = 0) { NAMES = n; SEAT = seat; }

export function t(key, params = {}) {
  if (key === 'log.prizeCard' && NAMES && params.c && '$secret' in params.c && params.c.$secret !== SEAT) key = 'log.prize';
  let s = EN[key] ?? key;
  if (NAMES) s = s.replace(/PoryZero/g, NAMES[0] === 'You' ? NAMES[1] : NAMES[0]);
  return s.replace(/\{(\w+)\}/g, (_, k) => resolve(params[k]));
}
