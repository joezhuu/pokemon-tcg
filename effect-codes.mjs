// Effect codes: each known effect sentence from the card text, written as a structured step.
// Key: the sentence as printed (English). Value: the code. Written by the AI for the common effects.
// A sentence not in this list stays "unknown" and the card goes to review.
export const CODED = {
  [`Then, shuffle your deck.`]: { op: 'shuffle', who: 'self' },
  [`Then, shuffle those cards into your deck.`]: { op: 'shuffle_into_deck', who: 'self' },
  [`Then, shuffle any revealed Pokémon back into your deck.`]: { op: 'shuffle_revealed' },
  [`Flip a coin.`]: { op: 'flip', n: 1 },
  [`Flip 2 coins.`]: { op: 'flip', n: 2 },
  [`(Don't apply Weakness and Resistance for Benched Pokémon.)`]: { op: 'rule', rule: 'no_weakness_resistance_to_bench' },
  [`If heads, this attack does 20 more damage.`]: { op: 'if_heads', do: { op: 'bonus_damage', n: 20 } },
  [`If heads, this attack does 10 more damage.`]: { op: 'if_heads', do: { op: 'bonus_damage', n: 10 } },
  [`If heads, discard an Energy from your opponent's Active Pokémon.`]: { op: 'if_heads', do: { op: 'discard_energy', target: 'opp_active', n: 1 } },
  [`If heads, your opponent's Active Pokémon is now Paralyzed.`]: { op: 'if_heads', do: { op: 'status', status: 'Paralyzed' } },
  [`If tails, this attack does nothing.`]: { op: 'if_tails', do: { op: 'no_damage' } },
  [`If both of them are heads, this attack does 150 more damage.`]: { op: 'bonus_if_heads_both', n: 150 },
  [`This attack does 70 damage for each heads.`]: { op: 'damage_per_heads', n: 70 },
  [`Your opponent's Active Pokémon is now Poisoned.`]: { op: 'status', status: 'Poisoned' },
  [`Your opponent's Active Pokémon is now Burned.`]: { op: 'status', status: 'Burned' },
  [`Your opponent's Active Pokémon is now Asleep.`]: { op: 'status', status: 'Asleep' },
  [`Your opponent's Active Pokémon is now Confused.`]: { op: 'status', status: 'Confused' },
  [`During your opponent's next turn, the Defending Pokémon can't retreat.`]: { op: 'next_turn', who: 'opp', do: { op: 'cant_retreat' } },
  [`During your opponent's next turn, the Defending Pokémon can't use attacks.`]: { op: 'next_turn', who: 'opp', do: { op: 'cant_attack' } },
  [`During your opponent's next turn, this Pokémon takes 30 less damage from attacks (after applying Weakness and Resistance) .`]: { op: 'next_turn', who: 'self', do: { op: 'reduce_damage', n: 30 } },
  [`During your opponent's next turn, prevent all damage from attacks done to this Pokémon.`]: { op: 'next_turn', who: 'self', do: { op: 'prevent_attack_damage' } },
  [`During your opponent's next turn, prevent all damage done to this Pokémon by attacks from Basic Pokémon.`]: { op: 'next_turn', who: 'self', do: { op: 'prevent_damage_from', from: 'basic' } },
  [`If heads, during your opponent's next turn, prevent all damage from and effects of attacks done to this Pokémon.`]: { op: 'if_heads', do: { op: 'next_turn', who: 'self', do: { op: 'prevent_all_attack' } } },
  [`During your next turn, this Pokémon can't use attacks.`]: { op: 'next_turn', who: 'self', do: { op: 'cant_attack' } },
  [`If tails, during your next turn, this Pokémon can't use attacks.`]: { op: 'if_tails', do: { op: 'next_turn', who: 'self', do: { op: 'cant_attack' } } },
  [`During your next turn, this Pokémon can't use Combustion Blast.`]: { op: 'next_turn', who: 'self', do: { op: 'cant_use_attack', name: 'Combustion Blast' } },
  [`During your next turn, this Pokémon can't use Flashing Bolt.`]: { op: 'next_turn', who: 'self', do: { op: 'cant_use_attack', name: 'Flashing Bolt' } },
  [`During your next turn, this Pokémon can't use Slashing Strike.`]: { op: 'next_turn', who: 'self', do: { op: 'cant_use_attack', name: 'Slashing Strike' } },
  [`If 1 of your Pokémon used Chaos Crawler during your last turn, this attack can't be used.`]: { op: 'rule', rule: 'blocked_if_attack_used_last_turn', name: 'Chaos Crawler' },
  [`Switch out your opponent's Active Pokémon to the Bench.`]: { op: 'switch', who: 'opp', target: 'active', to: 'bench' },
  [`(Your opponent chooses the new Active Pokémon.)`]: { op: 'rule', rule: 'opp_chooses_new_active' },
  [`Switch in 1 of your opponent's Benched Pokémon to the Active Spot.`]: { op: 'switch_in', who: 'opp', n: 1 },
  [`Switch this Pokémon with 1 of your Benched Pokémon.`]: { op: 'switch', who: 'self', target: 'self', to: 'bench' },
  [`Put this Pokémon and all attached cards into your hand.`]: { op: 'return_to_hand', target: 'self' },
  [`Discard all Energy from this Pokémon.`]: { op: 'discard_energy', target: 'self', n: 'all' },
  [`Discard 2 Energy from this Pokémon.`]: { op: 'discard_energy', target: 'self', n: 2 },
  [`Discard any amount of Basic Energy from this Pokémon, and this attack does 60 damage for each card you discarded in this way.`]: { op: 'discard_energy_damage', target: 'self', n: 'any', per_card: 60 },
  [`Discard the top card of your opponent's deck.`]: { op: 'deck_mill', who: 'opp', n: 1 },
  [`Discard the other cards.`]: { op: 'discard_other' },
  [`Discard a random card from your opponent's hand.`]: { op: 'discard_random', who: 'opp', n: 1 },
  [`Discard a Stadium in play.`]: { op: 'discard_stadium' },
  [`Reveal the top 5 cards of your opponent's deck.`]: { op: 'reveal', who: 'opp', n: 5 },
  [`Reveal the bottom 7 cards of your deck, and this attack does 50 damage for each Pokémon you find there that has the Bug Out attack.`]: { op: 'reveal_bottom_damage', n: 7, per: 50, filter: 'attack:Bug Out' },
  [`Reveal any number of Pokémon from your hand, and this attack does 30 damage for each different type of Pokémon you revealed in this way.`]: { op: 'reveal_damage_types', per: 30 },
  [`Your opponent shuffles the other cards back into their deck.`]: { op: 'opp_shuffle_others' },
  [`Each player shuffles their hand into their deck and draws 4 cards.`]: { op: 'each_player_shuffle_draw', n: 4 },
  [`You may draw cards until you have 6 cards in your hand.`]: { op: 'draw_until', n: 6, optional: true },
  [`Place 5 damage counters on 1 of your opponent's Pokémon.`]: { op: 'place_counters', n: 5, target: 'opp_pokemon_1' },
  [`During Pokémon Checkup, place 4 damage counters on that Pokémon instead of 1.`]: { op: 'rule', rule: 'checkup_counters', n: 4 },
  [`This attack does 30 damage to 1 of your opponent's Pokémon.`]: { op: 'damage', n: 30, target: 'opp_pokemon_1' },
  [`This attack does 40 damage to the new Active Pokémon.`]: { op: 'damage', n: 40, target: 'new_active' },
  [`This attack also does 20 damage to 1 of your opponent's Benched Pokémon.`]: { op: 'bench_damage', n: 20, count: 1 },
  [`This attack also does 30 damage to 1 of your opponent's Benched Pokémon.`]: { op: 'bench_damage', n: 30, count: 1 },
  [`This attack also does 120 damage to 1 of your opponent's Benched Pokémon that has any damage counters on it.`]: { op: 'bench_damage', n: 120, count: 1, condition: 'has_damage' },
  [`This attack does 70 damage for each of your opponent's Benched Pokémon.`]: { op: 'damage_per', n: 70, per: 'opp_benched' },
  [`This attack does 20 damage for each damage counter on your opponent's Active Pokémon.`]: { op: 'damage_per', n: 20, per: 'damage_counter_opp_active' },
  [`This attack does 10 more damage for each damage counter on this Pokémon.`]: { op: 'damage_per_bonus', n: 10, per: 'damage_counter_self' },
  [`This attack does 20 damage for each Energy attached to all of your opponent's Pokémon.`]: { op: 'damage_per', n: 20, per: 'energy_opp_all' },
  [`This attack does 20 damage for each card in your opponent's hand.`]: { op: 'damage_per', n: 20, per: 'opp_hand' },
  [`This attack does 20 damage for each of your Pokémon in play.`]: { op: 'damage_per', n: 20, per: 'own_pokemon_in_play' },
  [`This attack does 30 damage for each Basic [ R ] Energy card in your discard pile.`]: { op: 'damage_per', n: 30, per: 'basic_R_in_discard' },
  [`This attack does 50 damage for each [ R ] Energy and each [ L ] Energy attached to all of your Pokémon.`]: { op: 'damage_per', n: 50, per: 'R_or_L_energy_own_all' },
  [`This attack's damage isn't affected by any effects on your opponent's Active Pokémon.`]: { op: 'rule', rule: 'ignore_defender_effects' },
  [`This attack's damage isn't affected by Resistance.`]: { op: 'rule', rule: 'ignore_resistance' },
  [`If your opponent's Active Pokémon is an Evolution Pokémon, this attack does 80 more damage.`]: { op: 'bonus_if', n: 80, if: 'opp_active_evolution' },
  [`If your opponent's Active Pokémon is a Pokémon ex, this attack does 100 more damage.`]: { op: 'bonus_if', n: 100, if: 'opp_active_ex' },
  [`If your opponent's Active Pokémon already has any damage counters on it, this attack does 160 more damage.`]: { op: 'bonus_if', n: 160, if: 'opp_active_has_damage' },
  [`If your opponent has 4 or fewer Prize cards remaining, this attack does 90 more damage.`]: { op: 'bonus_if', n: 90, if: 'opp_prizes_le_4' },
  [`This attack does 50 more damage for each of your opponent's Pokémon in play that has an Ability.`]: { op: 'bonus_per', n: 50, per: 'opp_pokemon_with_ability' },
  [`If a Stadium that has "Legendary" in its name is in play, this attack does 170 more damage.`]: { op: 'bonus_if', n: 170, if: 'stadium_legendary' },
  [`If a Stadium that has "Legendary" in its name is in play, this attack also does 50 damage to each of your opponent's Benched Pokémon.`]: { op: 'bench_damage_if', n: 50, if: 'stadium_legendary' },
  [`If this Pokémon evolved from Wattrel during this turn, this attack does 90 more damage.`]: { op: 'bonus_if', n: 90, if: 'evolved_from_Wattrel_this_turn' },
  [`If you go first, you can use this attack during your first turn.`]: { op: 'rule', rule: 'first_turn_if_first_player' },
  [`Search your deck for up to 2 Basic Pokémon and put them onto your Bench.`]: { op: 'search', n: 2, filter: 'basic_pokemon', to: 'bench' },
  [`Search your deck for up to 2 Surskit and put them onto your Bench.`]: { op: 'search', n: 2, filter: { name: 'Surskit' }, to: 'bench' },
  [`Search your deck for up to 2 Basic Energy cards, reveal them, and put them into your hand.`]: { op: 'search', n: 2, filter: 'basic_energy', to: 'hand' },
  [`Search your deck for a Pokémon, reveal it, and put it into your hand.`]: { op: 'search', n: 1, filter: 'pokemon', to: 'hand' },
  [`You may search your deck for up to 2 cards and put them into your hand.`]: { op: 'search', n: 2, filter: 'any', to: 'hand', optional: true },
  [`Search your deck for an Energy card and attach it to this Pokémon.`]: { op: 'search_attach', n: 1, filter: 'energy', target: 'self' },
  [`Search your deck for an Energy card and attach it to 1 of your Benched Pokémon.`]: { op: 'search_attach', n: 1, filter: 'energy', target: 'bench_1' },
  [`Search your deck for up to 2 Basic [ D ] Energy cards and attach them to this Pokémon.`]: { op: 'search_attach', n: 2, filter: 'basic_energy_D', target: 'self' },
  [`For each of your Pokémon that has a Mega Rayquaza Cap attached, search your deck for a Basic Energy card and attach it to that Pokémon.`]: { op: 'search_attach_each', filter: 'basic_energy', condition: 'has_Mega_Rayquaza_Cap' },
  [`Search your deck for a card that evolves from this Pokémon and put it onto this Pokémon to evolve it.`]: { op: 'evolve_from_deck', target: 'self' },
};

// Ability codes: the Ability text as printed, and its code. Abilities are always reviewed.
export const ABILITY_CODED = {
  [`If your opponent has any Pokémon ex in play, this Pokémon has no Retreat Cost.`]: { op: 'no_retreat_cost', if: { op: 'opp_has_in_play', filter: 'pokemon_ex' } },
};

// Ability codes for the pending review cards (written by the AI, for the admin to check).
Object.assign(ABILITY_CODED, {
  [`Once during your turn, you may use this Ability. Switch out your opponent's Active Pokémon to the Bench. (Your opponent chooses the new Active Pokémon.)`]: { op: 'once_per_turn', optional: true, do: { op: 'switch', who: 'opp', target: 'active', to: 'bench' } },
  [`Once during your turn, you may use this Ability. Attach a Basic [ R ] Energy card, a Basic [ L ] Energy card, or 1 of each from your hand to your Electivire and Magmortar in any way you like.`]: { op: 'once_per_turn', optional: true, do: { op: 'attach_from_hand', filter: 'basic_R_or_L_energy', targets: ['Electivire', 'Magmortar'], n: 'any' } },
  [`Once during your turn, you may use this Ability. Draw a card. If you do, you may put a card from your hand on the bottom of your deck.`]: { op: 'once_per_turn', optional: true, do: [{ op: 'draw', n: 1 }, { op: 'if_did', optional: true, do: { op: 'hand_to_deck_bottom', n: 1 } }] },
  [`Once during your turn, if this Pokémon is in the Active Spot, you may use this Ability. Heal 50 damage from this Pokémon.`]: { op: 'once_per_turn', optional: true, condition: { op: 'in_active_spot', target: 'self' }, do: { op: 'heal_self', n: 50 } },
  [`If you have Tornadus, Thundurus, Landorus, and Enamorus in play, ignore all [ C ] Energy in the costs of attacks used by this Pokémon.`]: { op: 'cost_modifier', condition: { op: 'in_play_all', names: ['Tornadus', 'Thundurus', 'Landorus', 'Enamorus'] }, do: { op: 'ignore_cost', symbol: 'C' } },
  [`Once during your turn, you may use this Ability. Attach a Basic [ L ] Energy card from your discard pile to 1 of your Pokémon.`]: { op: 'once_per_turn', optional: true, do: { op: 'attach_from_discard', filter: 'basic_L_energy', n: 1, target: 'own_pokemon_1' } },
  [`This Pokémon can't use attacks unless you have 10 or more cards in your hand.`]: { op: 'restriction', do: { op: 'cant_attack' }, unless: { op: 'hand_size_ge', n: 10 } },
  [`If this Pokémon is in the Active Spot and is damaged by an attack from your opponent's Pokémon (even if this Pokémon is Knocked Out) , place 3 damage counters on the Attacking Pokémon.`]: { op: 'on_damaged', condition: { op: 'in_active_spot', target: 'self' }, do: { op: 'place_counters', n: 3, target: 'attacker' }, even_if_knocked_out: true },
  [`If this Pokémon has full HP, it takes 60 less damage from attacks from your opponent's Pokémon (after applying Weakness and Resistance) .`]: { op: 'damage_reduction', condition: { op: 'full_hp', target: 'self' }, n: 60, after: 'weakness_resistance' },
  [`Once during your turn, you may use this Ability. Flip a coin. If heads, switch in 1 of your opponent's Benched Pokémon to the Active Spot.`]: { op: 'once_per_turn', optional: true, do: { op: 'flip', n: 1, if_heads: { op: 'switch_in', who: 'opp', n: 1 } } },
  [`Once during your turn, you may use this Ability. Look at the top 6 cards of your deck and attach any number of Basic Energy cards you find there to your [ N ] Pokémon in any way you like. Shuffle the other cards back into your deck.`]: { op: 'once_per_turn', optional: true, do: { op: 'look_top_attach', n: 6, filter: 'basic_energy', targets: 'N_pokemon', rest: 'shuffle_into_deck' } },
  [`Once during your turn, if this Pokémon is in the Active Spot, you may use this Ability. Look at the top 6 cards of your deck, reveal an Energy card you find there, and put it into your hand. Shuffle the other cards and put them on the bottom of your deck.`]: { op: 'once_per_turn', optional: true, condition: { op: 'in_active_spot', target: 'self' }, do: { op: 'look_top_to_hand', n: 6, filter: 'energy', take: 1, rest: 'bottom_of_deck' } },
  [`Your Basic Pokémon in play have no Retreat Cost.`]: { op: 'static', do: { op: 'no_retreat_cost', filter: 'own_basic_pokemon_in_play' } },
  [`Once during your turn, when you play this Pokémon from your hand onto your Bench, you may use this Ability. Look at the top 4 cards of your deck and attach a Basic Energy card you find there to this Pokémon. Shuffle the other cards and put them on the bottom of your deck.`]: { op: 'once_per_turn', optional: true, on: 'played_to_bench_from_hand', do: { op: 'look_top_attach', n: 4, filter: 'basic_energy', take: 1, target: 'self', rest: 'bottom_of_deck' } },
  [`Once during your turn, if this Pokémon is in your hand, and if you have any [ C ] Mega Evolution Pokémon ex in play, you may use this Ability. Put this Pokémon onto your Bench.`]: { op: 'once_per_turn', optional: true, from: 'hand', condition: { op: 'own_in_play', filter: 'mega_pokemon_ex_C' }, do: { op: 'hand_to_bench', target: 'self' } },
});
Object.assign(CODED, {
  [`You may choose any number of Basic Pokémon you find there and put those Pokémon onto their Bench.`]: { op: 'choose_from_revealed', filter: 'basic_pokemon', n: 'any', to: 'their_bench' },
});

// Effects added by the effect maker (2026-12-29). Numbers are expanded for common values.
{
  const add = (k, v) => { if (!(k in CODED)) CODED[k] = v; };
  const dmg = []; for (let n = 10; n <= 300; n += 10) dmg.push(n);
  for (const n of dmg) {
    add(`This attack does ${n} damage for each heads.`, { op: 'damage_per_heads', n });
    add(`If heads, this attack does ${n} more damage.`, { op: 'if_heads', do: { op: 'bonus_damage', n } });
    add(`This attack does ${n} more damage for each heads.`, { op: 'bonus_per_heads', n });
    add(`This attack does ${n} damage to 1 of your opponent's Pokémon.`, { op: 'damage', n, target: 'opp_pokemon_1' });
    add(`This attack does ${n} damage to 2 of your opponent's Pokémon.`, { op: 'damage', n, target: 'opp_pokemon_2' });
    add(`This attack also does ${n} damage to each of your Benched Pokémon.`, { op: 'bench_damage_self', n });
    add(`This attack does ${n} more damage for each Energy attached to your opponent's Active Pokémon.`, { op: 'damage_per_bonus', n, per: 'energy_opp_active' });
    add(`This attack does ${n} more damage for each damage counter on your opponent's Active Pokémon.`, { op: 'damage_per_bonus', n, per: 'damage_counter_opp_active' });
    add(`This attack does ${n} damage for each damage counter on this Pokémon.`, { op: 'damage_per', n, per: 'damage_counter_self' });
    add(`This attack does ${n} more damage for each of your opponent's Benched Pokémon.`, { op: 'damage_per_bonus', n, per: 'opp_benched' });
    add(`If your opponent's Active Pokémon is a Pokémon ex or Pokémon V, this attack does ${n} more damage.`, { op: 'bonus_if', n, if: 'opp_active_ex_or_v' });
    add(`During your opponent's next turn, this Pokémon takes ${n} less damage from attacks (after applying Weakness and Resistance) .`, { op: 'next_turn', who: 'self', do: { op: 'reduce_damage', n } });
    add(`Heal ${n} damage from 1 of your Pokémon.`, { op: 'heal', n, target: 'own_pokemon_1' });
    add(`Heal ${n} damage from this Pokémon.`, { op: 'heal_self', n });
  }
  for (let k = 2; k <= 10; k++) {
    add(`Flip ${k} coins.`, { op: 'flip', n: k });
    add(`Discard the top ${k} cards of your opponent's deck.`, { op: 'deck_mill', who: 'opp', n: k });
    add(`Discard ${k} Energy from this Pokémon.`, { op: 'discard_energy', target: 'self', n: k });
  }
  add(`Discard an Energy from this Pokémon.`, { op: 'discard_energy', target: 'self', n: 1 });
  add(`Discard an Energy from your opponent's Active Pokémon.`, { op: 'discard_energy', target: 'opp_active', n: 1 });
  add(`During your next turn, this Pokémon can't attack.`, { op: 'next_turn', who: 'self', do: { op: 'cant_attack' } });
  add(`During your opponent's next turn, the Defending Pokémon can't attack.`, { op: 'next_turn', who: 'opp', do: { op: 'cant_attack' } });
  add(`During your opponent's next turn, that Pokémon can't retreat.`, { op: 'next_turn', who: 'opp', do: { op: 'cant_retreat' } });
  add(`During your opponent's next turn, they can't play any Item cards from their hand.`, { op: 'next_turn', who: 'opp', do: { op: 'cant_play_items' } });
  add(`If heads, during your opponent's next turn, prevent all damage done to this Pokémon by attacks.`, { op: 'if_heads', do: { op: 'next_turn', who: 'self', do: { op: 'prevent_attack_damage' } } });
  add(`Flip a coin until you get tails.`, { op: 'flip_until_tails' });
  add(`Draw a card.`, { op: 'draw', n: 1 });
  add(`Your opponent reveals their hand.`, { op: 'reveal_hand', who: 'opp' });
  add(`Search your deck for a Basic Pokémon and put it onto your Bench.`, { op: 'search', n: 1, filter: 'basic_pokemon', to: 'bench' });
  add(`Before doing damage, discard all Pokémon Tools from your opponent's Active Pokémon.`, { op: 'discard_tools', target: 'opp_active', before_damage: true });
  add(`This attack's damage isn't affected by Weakness or Resistance.`, { op: 'rule', rule: 'ignore_weakness_resistance' });
  add(`This attack's damage isn't affected by Weakness or Resistance, or by any effects on your opponent's Active Pokémon.`, { op: 'rule', rule: 'ignore_weakness_resistance_and_effects' });
  add(`You may switch this Pokémon with 1 of your Benched Pokémon.`, { op: 'switch', who: 'self', target: 'self', to: 'bench', optional: true });
  add(`Move an Energy from this Pokémon to 1 of your Benched Pokémon.`, { op: 'move_energy', from: 'self', to: 'bench_1', n: 1 });
  add(`You may discard a Stadium in play.`, { op: 'discard_stadium', optional: true });
  add(`Put an Energy attached to this Pokémon into your hand.`, { op: 'return_energy_to_hand', target: 'self', n: 1 });
  add(`Heal from this Pokémon the same amount of damage you did to your opponent's Active Pokémon.`, { op: 'heal_self_equal_damage_done' });
  for (const s of ['Asleep', 'Confused', 'Poisoned', 'Burned', 'Paralyzed']) add(`This Pokémon is now ${s}.`, { op: 'status', status: s, target: 'self' });
  add(`Your opponent's Active Pokémon is now Confused and Poisoned.`, { op: 'status', status: ['Confused', 'Poisoned'] });
  // The same sentences with a curly apostrophe.
  for (const k of Object.keys(CODED)) { const c = k.replace(/'/g, '’'); if (c !== k && !(c in CODED)) CODED[c] = CODED[k]; }
}