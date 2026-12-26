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
  if ('$pl' in v) return t('pl.' + v.$pl);
  if (v.$st) return t('st.' + v.$st);
  if ('$coin' in v) return t(v.$coin ? 'coin.h' : 'coin.t');
  if (v.$type) return t('type.' + v.$type);
  if (v.$slot) return t('slot.' + v.$slot[0], { n: v.$slot[1] });
  if (v.$hidden) return t('hidden');
  if (Array.isArray(v)) return v.length ? ` (${v.map((n) => t('note.' + n.$note)).join(', ')})` : '';
  return String(v);
}

export function t(key, params = {}) {
  return (EN[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => resolve(params[k]));
}
