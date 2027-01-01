// Special Energy icons: one round icon per card, drawn from the card's art (public/img/energy/).
// An attached Special Energy shows this one icon instead of the type icons it provides.
// The card batch adds a line here each time it makes a new Special Energy.
export const ENERGY_ICONS = {
  "Boomerang Energy": 'img/energy/boomerang-energy.svg',
  "Legacy Energy": 'img/energy/legacy-energy.svg',
  "Team Rocket's Energy": 'img/energy/team-rockets-energy.svg',
};
export const specialIconOf = (card) => (card?.kind === 'energy' && ENERGY_ICONS[card.name]) || null;
