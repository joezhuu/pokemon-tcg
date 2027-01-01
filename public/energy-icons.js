// Special Energy icons. Rule: the icon is a plain circle cut from the card's own picture (no rim, nothing added).
// Every Special Energy gets one by itself: nothing to draw or save when a new card is made.
// Sizes are pixels on a 460x640 card picture (they scale to any picture size).
// Default circle: on the art window (x 18-440, y 88-409), 8 px below its middle, radius 154.
// It matches the game's own icons, Legacy Energy (227,252 r151) and Boomerang Energy (236,260 r158).
export const ICON_CIRCLE = { x: 231, y: 257, r: 154 };
// A card whose main symbol the default circle cuts off gets its own circle here, by card id.
export const ICON_FIT = {
  'TWM-167': { x: 227, y: 252, r: 151 }, // Legacy Energy
  'TWM-166': { x: 236, y: 260, r: 158 }, // Boomerang Energy
  'sv10-182': { x: 291, y: 262, r: 141 }, // Team Rocket's Energy: both orbs
  'swsh9-151': { x: 235, y: 253, r: 150 }, // Double Turbo Energy: both orbs
  'SSP-252': { x: 285, y: 300, r: 150 }, // Jet Energy (full art): the orb
  'base1-96': { x: 245, y: 310, r: 134 }, // Double Colorless Energy: both stars
  'base5-81': { x: 316, y: 306, r: 105 }, // Full Heal Energy: the orb
  'base5-82': { x: 144, y: 349, r: 105 }, // Potion Energy: the orb
};
const W = 460, H = 640;
export const iconCircleOf = (card) => ICON_FIT[card.id] || ICON_CIRCLE;
// The circle for a Special Energy with a picture, else null (Basic Energy uses the type icons).
export const specialIconOf = (card) => (card?.kind === 'energy' && card.special && card.img ? iconCircleOf(card) : null);
// CSS for a round box showing that circle of the card picture.
export function specialIconStyle(card) {
  const { x, y, r } = iconCircleOf(card);
  const d = 2 * r;
  const pct = (n) => +n.toFixed(3) + '%';
  return `background-image:url("${encodeURI(card.img)}");background-size:${pct((W / d) * 100)} ${pct((H / d) * 100)};`
    + `background-position:${pct(((x - r) / (W - d)) * 100)} ${pct(((y - r) / (H - d)) * 100)}`;
}
