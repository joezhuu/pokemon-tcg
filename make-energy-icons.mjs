// Draws the round Basic Energy icons into public/img/energy/<type>.svg.
// Style: a glossy disc in the type colour, a dark symbol, a shine on top and a white rim.
// Run: node make-energy-icons.mjs
import { writeFileSync, mkdirSync } from 'node:fs';

const INK = '#151515';
const mix = (hex, to, k) => '#' + [1, 3, 5].map((i) => {
  const a = parseInt(hex.slice(i, i + 2), 16), b = parseInt(to.slice(i, i + 2), 16);
  return Math.round(a + (b - a) * k).toString(16).padStart(2, '0');
}).join('');
const pt = (x, y) => `${x.toFixed(1)} ${y.toFixed(1)}`;
const lerp = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];

// Six-point star (Colorless).
const star6 = (() => {
  let d = '';
  for (let k = 0; k < 12; k++) {
    const r = k % 2 ? 6.5 : 18, a = (-90 + k * 30) * Math.PI / 180;
    d += (k ? 'L' : 'M') + pt(32 + r * Math.cos(a), 32 + r * Math.sin(a));
  }
  return d + 'Z';
})();

// Metal: a down triangle inside three corner brackets of a hexagon.
const metal = (() => {
  const v = [...Array(6)].map((_, k) => { const a = (-90 + k * 60) * Math.PI / 180; return [32 + 19 * Math.cos(a), 32 + 19 * Math.sin(a)]; });
  const br = (i) => { const p = v[i], a = lerp(p, v[(i + 5) % 6], 0.42), b = lerp(p, v[(i + 1) % 6], 0.42); return `M${pt(...a)}L${pt(...p)}L${pt(...b)}`; };
  return `<path d="${br(5)} ${br(1)} ${br(3)}" fill="none" stroke="${INK}" stroke-width="4.2" stroke-linejoin="miter"/>`
    + `<path d="M23.5 25.5L40.5 25.5L32 40Z" fill="${INK}" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>`;
})();

const TYPES = {
  fire: ['#dc2a2a', `<path d="M32 11C36 19 46 23 46 36C46 45 40 52 32 52C24 52 18 45 18 37C18 30 21 27 24 21C25 27 28 30 30.5 30.5C28 24 29 17 32 11Z" fill="${INK}"/>
    <path d="M32 33C35 37 38.5 40 38.5 44.5C38.5 48 35.5 50 32 50C28.5 50 25.5 48 25.5 44.5C25.5 41 29 38.5 32 33Z" fill="#f0502e"/>`],
  water: ['#1f82d6', `<path d="M48 12C43 21 31 20 23 29C16 37 19 50 31.5 51.5C44 53 51 42 48.5 32C47 25 44 20 48 12Z" fill="${INK}"/>
    <ellipse cx="33" cy="45.5" rx="7" ry="2.8" fill="#6cc3f2" transform="rotate(-8 33 45.5)"/>`],
  // Grass: a big round black leaf tilted right, with a short stem point, and soft yellow-green feather veins in the middle.
  grass: ['#3aae3e', `<g transform="rotate(26 32 33)">
    <path d="M32 8C37 13 51 19 51 34.5C51 46 42 52.5 34 53.5L32 58L30 53.5C22 52.5 13 46 13 34.5C13 19 27 13 32 8Z" fill="${INK}"/>
    <path d="M32 51V19M32 25C30 23.5 28.5 22.5 27 21.5M32 25C34 23.5 35.5 22.5 37 21.5M32 31C29 28.5 26.5 27.5 24 26.5M32 31C35 28.5 37.5 27.5 40 26.5M32 37C28.5 34.5 25.5 33.5 22.5 33M32 37C35.5 34.5 38.5 33.5 41.5 33M32 43C29 41 26.5 40 24 39.5M32 43C35 41 37.5 40 40 39.5" fill="none" stroke="#cfe85c" stroke-width="2.2" stroke-linecap="round"/>
  </g>`],
  lightning: ['#f6d80c', `<path d="M38 11L20 35H30.5L25 53L45 27H34.5L41 11Z" fill="${INK}" stroke="${INK}" stroke-width="1" stroke-linejoin="round"/>`],
  psychic: ['#8e48ad', `<path d="M8 32C17 18 47 18 56 32C47 46 17 46 8 32Z" fill="${INK}"/>
    <circle cx="32" cy="32" r="10.5" fill="#a865c6"/><circle cx="32" cy="32" r="7.5" fill="${INK}"/>
    <circle cx="33.5" cy="30.5" r="4" fill="#e29af2"/><circle cx="31.5" cy="32.5" r="3.4" fill="${INK}"/>`],
  fighting: ['#c4461f', `<g fill="${INK}"><rect x="17" y="14" width="6.6" height="15" rx="1.6"/><rect x="24.6" y="12" width="6.6" height="17" rx="1.6"/>
    <rect x="32.2" y="12" width="6.6" height="17" rx="1.6"/><rect x="39.8" y="14" width="6.6" height="15" rx="1.6"/>
    <path d="M17 30H46.4V44C46.4 48 43 51 39 51H24C20 51 17 48 17 44Z"/></g>
    <path d="M17 36.5H29L31 42.5H40" fill="none" stroke="#e0642f" stroke-width="1.8" stroke-linejoin="round"/>`],
  colorless: ['#cdcac3', `<path d="${star6}" fill="${INK}"/>`],
  metal: ['#aaa69d', metal],
  darkness: ['#173b47', `<circle cx="32" cy="34.5" r="18" fill="${INK}"/><ellipse cx="32" cy="19.5" rx="4.6" ry="3.6" fill="#5ea7cf"/>`],
  dragon: ['#b38b28', `<path d="M42 13C27 12 16 22 16 34C16 44 23 51 33 51H46L38.5 44.5L47 40C41 44.5 34.5 44.5 30 41.5C24 37.5 24 28.5 30 24.5C34 21.5 40 21.5 45 24Z" fill="${INK}"/>`],
  fairy: ['#e2568f', `<path d="M17 20C13 34 20 46 32 51C25 44 21.5 36 23.5 27Z M47 20C51 34 44 46 32 51C39 44 42.5 36 40.5 27Z" fill="${INK}"/>
    <path d="M32 12L35.5 25.5L45 29L35.5 32.5L32 45L28.5 32.5L19 29L28.5 25.5Z" fill="${INK}"/>`],
};

// These types are cut from the middle of the real Basic Energy cards by cut-energy-icons.ps1, so they are not drawn here.
const CUT = new Set(['grass', 'fire', 'water', 'lightning', 'psychic', 'fighting', 'darkness', 'metal', 'fairy']);
mkdirSync('public/img/energy', { recursive: true });
for (const [name, [c, glyph]] of Object.entries(TYPES)) {
  if (CUT.has(name)) continue;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <!-- ${name[0].toUpperCase() + name.slice(1)} Energy. Made by make-energy-icons.mjs. -->
  <defs>
    <radialGradient id="g" cx="38%" cy="32%" r="75%">
      <stop offset="0" stop-color="${mix(c, '#ffffff', 0.35)}"/>
      <stop offset=".65" stop-color="${c}"/>
      <stop offset="1" stop-color="${mix(c, '#000000', 0.4)}"/>
    </radialGradient>
  </defs>
  <circle cx="32" cy="32" r="30" fill="url(#g)"/>
  ${glyph}
  <ellipse cx="23" cy="14" rx="9" ry="4" fill="#fff" opacity=".45" transform="rotate(-28 23 14)"/>
  <circle cx="32" cy="32" r="30" fill="none" stroke="#fff" stroke-width="3.5"/>
</svg>
`;
  writeFileSync(`public/img/energy/${name}.svg`, svg);
}
console.log('wrote', Object.keys(TYPES).length - CUT.size, 'icons');
