// Modern rules (Scarlet & Violet era), installed on the Game class by engine.js.
// Supporters (1 per turn), Items, Pokémon Tools that stay attached, Stadiums (1 per turn), Abilities,
// Pokémon ex / V / VMAX (2 or 3 Prize cards), Tera Pokémon, Rare Candy and the VSTAR Power of Forest Seal Stone.
// Everything here only runs when `game.modern` is true (both players use modern decks).

export function installModern(Game, { Mon, shuffle, C, PL, isBasic, MAX_BENCH, evolvesFromOf }) {
  const TOOL_FOREVER = 1e9;
  const isTR = (m) => m.name.startsWith("Team Rocket's");
  const tool = (m, k) => m.effTools.some((t) => t.card.tool === k);
  const basicEnergy = (x) => x.kind === 'energy' && !x.special;
  const ruleBox = (c) => !!c.ruleBox;
  const typeOf = (en) => en.energyType;

  Object.assign(Game.prototype, {
    prizesTaken(p) { return 6 - p.prizes.length; },
    // Leafy Camo Poncho: a Pokémon VSTAR or VMAX wearing it ignores the effects of the opponent's Supporters.
    // Safe from the opponent's Trainer effects that pull a Benched PokAcmon up: Leafy Camo Poncho, Snow Camouflage (Cetitan ex: Items and Supporters).
    poncho(m) { return !!m && ((tool(m, 'leafyCamoPoncho') && (m.card.tags?.includes('VMAX') || m.card.tags?.includes('VSTAR'))) || (m.card.powerKind === 'snowCamouflage' && this.powerOn(m))); },
    // Wide Wall (Rhyperior SCR, Active): the opponent's Supporters can't touch this player's Pokémon (only the gust Supporters check it).
    wideWall(q) { return !!q?.active && q.active.card.powerKind === 'wideWall' && this.powerOn(q.active); },
    koLastTurn(p) { return p.koTurn === this.turn - 1; },
    hasTool(m, k) { return tool(m, k); },

    // Attack effects can't touch this Pokémon (Flare Veil, Repelling Veil, Oracle Press, and Agility / Detect / Stance:
    // "prevent all effects of attacks, including damage"). Abilities are not attacks: they check abilityImmune instead.
    effectsBlocked(m) {
      if (!m) return false;
      if (m.effects.shield?.kind === 'all') return true;
      if (!this.modern) return false;
      if (m.effects.noEffects) return true;
      if (m.card.powerKind === 'flareVeil' && this.powerOn(m)) return true;
      if (m.card.powerKind === 'protectiveCover' && this.powerOn(m)) return true; // Antique Cover Fossil
      if (m.energy.some((en) => en.special === 'mist')) return true;
      if (m.card.powerKind === 'emperorsStance' && this.powerOn(m)) return true; // Emperor's Stance (Empoleon ex)
      if (m.card.type === 'Fighting' && m.energy.some((en) => en.special === 'rockyFighting')) return true; // Rocky Fighting Energy // Mist Energy: effects of the opponent's attacks
      const q = this.ownerOf(m);
      return !!(q && m.card.stage === 0 && isTR(m) && this.allMons(q).some((x) => x.card.powerKind === 'repellingVeil' && this.powerOn(x)));
    },

    modernRetreat(p, m, c) {
      if (p.active === m && [p.active, this.opp(p).active].some((x) => x && tool(x, 'gravityGemstone'))) c += 1; // Gravity Gemstone: both Active Pokémon
      if (this.stadiumIs('beachCourt') && m.card.stage === 0) c--;
      if (this.stadiumIs('nsCastle') && m.name.startsWith("N's")) return 0; // N's Castle
      if (m.energyTypes.includes('Metal') && this.allMons(p).some((x) => x.card.powerKind === 'metalBridge' && this.powerOn(x))) return 0; // Metal Bridge (Archaludon)
      if (p.active === m) c -= 2 * p.bench.filter((b) => b.card.powerKind === 'secretForestPath' && this.powerOn(b)).length; // Toedscruel (JTG)
      if (tool(m, 'rescueBoard')) c = m.hpLeft <= 30 ? 0 : c - 1;
      if (m.card.powerKind === 'flareFloat' && m.energyTypes.includes('Fire')) c = 0;
      if (m.card.powerKind === 'hungryHurry' && !m.energy.length) c = 0;
      if (m.card.type === 'Metal' && m.energy.some((en) => en.special === 'magneticMetal')) c = 0; // Magnetic Metal Energy
      if (p.active === m) c += this.allMons(this.opp(p)).filter((x) => x.card.powerKind === 'bindingFlame' && this.powerOn(x)).length; // Binding Flame (Mega Chandelure ex)
      if (p.active === m && m.card.stage > 0) c += this.allMons(this.opp(p)).filter((x) => x.card.powerKind === 'bigNet' && this.powerOn(x)).length; // Big Net (Ariados TWM): Evolution Pokémon
      if (m.effects.drumBeat?.turn === this.turn) c += 1; // Drum Beating (Rillaboom TWM)
      if (m.card.stage === 0 && this.allMons(p).some((x) => x.card.powerKind === 'cottonyCarrier' && this.powerOn(x))) c = 0; // Cottony Carrier
      if (m.card.powerKind === 'punkOut' && this.powerOn(m) && this.allMons(this.opp(p)).some((x) => x.card.tags?.includes('ex'))) c = 0;
      return this.megaRetreat(p, m, c);
    },

    // Damage bonuses of the attacker (before Weakness and Resistance), only against the Defending Pokémon.
    modernAttackBonus(a, d) {
      const q = this.ownerOf(a), o = q && this.opp(q);
      let n = 0;
      if (tool(a, 'braveBangle') && !a.card.ruleBox && d?.card.tags?.includes('ex') && o?.active === d) n += 30; // Brave Bangle
      if (tool(a, 'vitalityBand')) n += 10;
      if (tool(a, 'defianceBand') && o && q.prizes.length > o.prizes.length) n += 30;
      if (q && a.card.stage === 0 && a.card.type === 'Lightning' && this.allMons(q).some((x) => x.card.powerKind === 'transistor' && this.powerOn(x))) n += 30;
      if (q?.flags.blackBelt && d?.card.tags?.includes('ex') && o?.active === d) n += 40; // Black Belt's Training
      if (tool(a, 'bindingMochi') && a.status.poisoned) n += 40; // Binding Mochi
      if (tool(a, 'maximumBelt') && d?.card.tags?.includes('ex') && o?.active === d) n += 50; // Maximum Belt
      if (q?.flags.gladion && !a.card.ruleBox && o?.active === d) n += 80; // Gladion's Final Battle
      if (o?.active?.card.powerKind === 'intimidatingJaw' && q.active === a && this.powerOn(o.active)) n -= 30; // Intimidating Jaw (Antique Jaw Fossil in the opponent's Active Spot)
      if (q?.flags.korrinaDet && a.card.tags?.includes('Mega') && o?.active === d) n += 20 * this.prizesTaken(o); // Korrina's Determination: the Prize cards they (the opponent) have taken
      if (tool(a, 'lightBall') && a.name === 'Pikachu ex' && d?.card.tags?.includes('ex') && o?.active === d) n += 50; // Light Ball
      if (q?.flags.kieran && (d?.card.tags?.includes('ex') || d?.card.tags?.includes('V')) && o?.active === d) n += 30; // Kieran
      if (a.card.powerKind === 'adrenaPower' && this.powerOn(a) && a.energyTypes.some((t) => t === 'Darkness' || t === 'Any')) n += 100; // Adrena-Power (Okidogi)
      if (a.card.powerKind === 'compoundEyes' && this.powerOn(a) && d && o?.active === d && d.card.power?.ability) n += 50; // Compound Eyes (Galvantula SFA)
      if (q && d && o?.active === d && d.card.stage > 0) n += 30 * this.allMons(q).filter((x) => x.card.powerKind === 'primalKnowledge' && this.powerOn(x)).length; // Primal Knowledge (Carracosta SCR): vs an Evolution Pokémon
      return n + this.megaAttackBonus(a, q);
    },
    // Damage reductions of the Defending Pokémon (after Weakness and Resistance).
    modernDefense(a, d, dmg, notes) {
      if (d.card.powerKind === 'bouffer' && this.powerOn(d)) { dmg -= 20; notes.push('reduce'); }
      if (d.card.powerKind === 'bouffer30' && this.powerOn(d)) { dmg -= 30; notes.push('reduce'); } // Bouffalant ex (WHT)
      if (d.card.powerKind === 'thicketBody' && this.powerOn(d)) { dmg -= 30; notes.push('reduce'); }
      if (tool(d, 'sacredCharm') && a?.card.power?.ability && this.ownerOf(a) !== this.ownerOf(d)) { dmg -= 30; notes.push('reduce'); } // Sacred Charm
      if (d.effects.selfVuln && dmg > 0 && a && this.ownerOf(a) !== this.ownerOf(d)) dmg += d.effects.selfVuln.n; // Plunging Headbutt
      if (tool(d, 'thickScale') && d.card.type === 'Dragon' && a && ['Grass', 'Fire', 'Water', 'Lightning'].includes(a.card.type) && this.ownerOf(a) !== this.ownerOf(d)) { dmg -= 50; notes.push('reduce'); } // Thick Scale
      if (this.stadiumIs('fullMetalLab') && d.card.type === 'Metal' && a && this.ownerOf(a) !== this.ownerOf(d)) { dmg -= 30; notes.push('reduce'); } // Full Metal Lab
      if (d.effects.screech?.turn === this.turn && dmg > 0) dmg += d.effects.screech.n; // Screech: 50 more damage this turn
      if (this.stadiumIs('neutralizationZone') && !d.card.ruleBox && (a?.card.tags?.includes('ex') || a?.card.tags?.includes('V'))) { dmg = 0; notes.push('shield'); } // Neutralization Zone
      { const cq = this.ownerOf(d); const cp = cq?.codeProtect; // C.O.D.E.: Protect (Miraidon SSP): no damage to Future Pokémon from Pokémon ex while that Miraidon stays Active
        if (cp && cp.turn === this.turn && cq.active === cp.mon && d.card.tags?.includes('Future') && a?.card.tags?.includes('ex') && this.ownerOf(a) !== cq) { dmg = 0; notes.push('shield'); } }
      { const cq = this.ownerOf(d), mons = cq ? this.allMons(cq) : []; // Curly Wall (Bouffalant SCR): with another Bouffalant in play, Basic Colorless Pokémon take 60 less (doesn't stack)
        if (d.card.stage === 0 && d.card.type === 'Colorless' && a && this.ownerOf(a) !== cq && mons.some((x) => x.card.powerKind === 'curlyWall' && this.powerOn(x) && mons.some((y) => y !== x && y.name === 'Bouffalant'))) { dmg -= 60; notes.push('reduce'); } }
      if (d.card.powerKind === 'imperviousShell' && this.powerOn(d) && dmg >= 200 && a && this.ownerOf(a) !== this.ownerOf(d)) { dmg = 0; notes.push('shield'); } // Impervious Shell (Drednaw SCR)
      if (d.card.powerKind === 'safeguard' && this.powerOn(d) && a?.card.tags?.includes('ex')) { dmg = 0; notes.push('shield'); } // Safeguard (Sylveon PRE)
      if (d.card.powerKind === 'megaProtector' && this.powerOn(d) && a?.card.tags?.includes('Mega') && this.ownerOf(a) !== this.ownerOf(d)) { dmg = 0; notes.push('shield'); } // Mega Protector (Sigilyph ex)
      if (d.card.powerKind === 'armorTail' && this.powerOn(d) && a?.card.tags?.includes('ex') && a.card.stage === 0) { dmg = 0; notes.push('shield'); } // Armor Tail (Farigiraf ex): Basic Pokémon ex
      if (d.card.powerKind === 'cornerstoneStance' && this.powerOn(d) && a?.card.power?.ability) { dmg = 0; notes.push('shield'); } // Cornerstone Stance
      if (d.card.powerKind === 'highDensityArmor' && this.powerOn(d) && d.damage === 0) { dmg -= 60; notes.push('reduce'); } // Steelix (DLR): only with full HP
      if (d.card.powerKind === 'rockArmor' && this.powerOn(d) && d.energy.length) { dmg -= 30; notes.push('reduce'); } // Regirock (JTG): only with Energy attached
      if (d.effects.shield?.kind === 'basic' && a.card.stage === 0) { dmg = 0; notes.push('shield'); }
      if (d.effects.shield?.kind === 'ancient' && a.card.tags?.includes('Ancient')) { dmg = 0; notes.push('shield'); } // Anachronism Repulsor
      if (d.effects.shield?.kind === 'basicNonC' && a.card.stage === 0 && a.card.type !== 'Colorless') { dmg = 0; notes.push('shield'); } // Crown Opal
      if (d.card.powerKind === 'plumeProtection' && this.powerOn(d) && this.ownerOf(d)?.bench.includes(d)) { dmg = 0; notes.push('shield'); } // Plume Protection (on the Bench)
      // Ancient Bulwark (Bastiodon on the Bench): no damage from attackers with 2 or fewer Energy attached.
      const dq = this.ownerOf(d);
      if (dq && a && a.energy.length <= 2 && dq.bench.some((x) => x.card.powerKind === 'ancientBulwark' && this.powerOn(x))) { dmg = 0; notes.push('shield'); }
      return this.megaDefense(a, d, Math.max(0, dmg), notes);
    },

    // ---------------- Trainer cards ----------------
    modernTrainerActions(p, o, c, once, T, monEn) {
      const mons = this.allMons(p), others = p.hand.length - 1;
      const tt = c.ttype;
      if (tt === 'supporter') {
        if (p.flags.supporter) return;
        const firstTurn = this.turn === 1;
        if (firstTurn && c.tkind !== 'trProton' && c.tkind !== 'carmine') return; // Carmine: allowed on the first player's first turn // the player who goes first can't play a Supporter on their first turn
      }
      if (tt === 'stadium' && (p.flags.stadiumPlayed || this.stadium?.card.name === c.name || p.until.noSpecialStadium === this.turn)) return; // Shadow Mist
      if ((tt === 'item' || tt === 'tool') && o.active?.card.powerKind === 'oceanicCurse' && this.powerOn(o.active)) return; // Oceanic Curse (Jellicent ex)
      if (tt === 'item' && o.active?.card.powerKind === 'dauntingGaze' && this.powerOn(o.active)) return; // Daunting Gaze (Tyranitar JTG)
      if (tt === 'item' && p.until.noItems === this.turn) return; // Itchy Pollen
      if (tt === 'supporter' && p.until.noSupporter === this.turn) return; // Scream (Scream Tail ex)
      if (c.aceSpec && this.allMons(o).some((x) => x.card.powerKind === 'aceNullifier' && x.tools.length && this.powerOn(x))) return; // ACE Nullifier (Genesect)
      const deckHas = (f) => p.deck.some(f);
      const bench = p.bench.length < this.benchMax(p);
      switch (c.tkind) {
        case 'tool':
          for (const m of mons) if (m.tools.length < (m.name.includes('Rotom') && mons.some((x) => x.card.powerKind === 'multiAdapter' && this.powerOn(x)) ? 2 : 1) && once('tool' + c.name + m.id)) { // Multi Adapter (Rotom ex): Rotom Pokémon may have 2 Tools
            if (c.tool === 'forestSealStone' && !m.card.tags?.includes('V')) continue;
            T('tool', { m: m.name }, `attach the Pokémon Tool ${c.name} to ${monEn(m)}: ${c.text}`, { target: m });
          }
          break;
        case 'stadium': if (c.stadium === 'angeFloette' && !this.stadiumIs('prismTower')) break; // Ange Floette: only by discarding a Prism Tower in play
          if (once('std' + c.name)) T('stadium', {}, `put this Stadium into play: ${c.text}`); break;
        case 'superPotion60': for (const m of mons) if (m.damage && m.energy.length && once('sp60' + m.id)) T('superPotion60', { m: m.name }, `heal 60 damage from ${monEn(m)}, then discard an Energy from it.`, { target: m }); break; // Super Potion (JTG)
        case 'potion30': for (const m of mons) if (m.damage && once('p30' + m.id)) T('potion30', { m: m.name }, `heal 30 damage from ${monEn(m)}.`, { target: m }); break;
        case 'energyRetrievalM': if (p.discard.some(basicEnergy) && once('erm')) T('energyRetrievalM', {}, 'put up to 2 basic Energy cards from your discard pile into your hand.'); break;
        case 'energySwitch':
          if (mons.length > 1 && mons.some((m) => m.energy.some(basicEnergy)) && once('esw')) T('energySwitch', {}, 'move a basic Energy from one of your Pokémon to another.');
          break;
        case 'nestBall': if (bench && deckHas(isBasic) && once('nest')) T('nestBall', {}, 'put a Basic Pokémon from your deck onto your Bench.'); break;
        case 'buddyPoffin': if (bench && deckHas((x) => isBasic(x) && x.hp <= 70) && once('poffin')) T('buddyPoffin', {}, 'put up to 2 Basic Pokémon with 70 HP or less from your deck onto your Bench.'); break;
        case 'ultraBall': if (others >= 2 && deckHas((x) => x.kind === 'pokemon') && once('ultra')) T('ultraBall', {}, 'discard 2 other cards from your hand to search your deck for any Pokémon.'); break;
        case 'greatBall': if (p.deck.length && once('great')) T('greatBall', {}, 'look at the top 7 cards of your deck and take a Pokémon from them.'); break;
        case 'pokeBall': if (deckHas((x) => x.kind === 'pokemon') && once('pb')) T('pokeBall', {}, 'flip a coin: heads, search your deck for any Pokémon.'); break;
        case 'pokegear': if (p.deck.length && once('gear')) T('pokegear', {}, 'look at the top 7 cards of your deck and take a Supporter from them.'); break;
        case 'palPad': if (p.discard.some((x) => x.ttype === 'supporter') && once('pal')) T('palPad', {}, 'shuffle up to 2 Supporter cards from your discard pile into your deck.'); break;
        case 'superRod': if (p.discard.some((x) => x.kind === 'pokemon' || basicEnergy(x)) && once('rod')) T('superRod', {}, 'shuffle up to 3 Pokémon and basic Energy cards from your discard pile into your deck.'); break;
        case 'nightStretcher': if (p.discard.some((x) => x.kind === 'pokemon' || basicEnergy(x)) && once('ns')) T('nightStretcher', {}, 'put a Pokémon or a basic Energy card from your discard pile into your hand.'); break;
        case 'energySticker': if (p.bench.length && p.discard.some(basicEnergy) && once('sticker')) T('energySticker', {}, 'flip a coin: heads, attach a basic Energy from your discard pile to one of your Benched Pokémon.'); break;
        case 'earthenVessel': if (others >= 1 && deckHas(basicEnergy) && once('vessel')) T('earthenVessel', {}, 'discard another card from your hand to take up to 2 basic Energy cards from your deck.'); break;
        case 'electricGenerator': if (p.bench.some((m) => m.card.type === 'Lightning') && p.deck.length && once('gen')) T('electricGenerator', {}, 'look at the top 5 cards of your deck and attach up to 2 basic Lightning Energy from them to your Benched Lightning Pokémon.'); break;
        case 'switch': if (p.bench.length) for (const b of p.bench) if (once('sw' + b.id)) T('switch', { m: b.name }, `switch your Active ${p.active.name} with ${monEn(b)}.`, { target: b }); break;
        case 'scrambleSwitch': if (p.bench.length) for (const b of p.bench) if (once('scr' + b.id)) T('scrambleSwitch', { m: b.name }, `switch your Active ${p.active.name} with ${monEn(b)} and move its Energy onto the new Active Pokémon.`, { target: b }); break;
        case 'counterCatcher': if (p.prizes.length > o.prizes.length) for (const b of o.bench) if (!this.poncho(b) && once('cc' + b.id)) T('counterCatcher', { m: b.name }, `pull the opponent's Benched ${monEn(b)} into the Active Spot.`, { target: b }); break;
        case 'primeCatcher': for (const b of o.bench) if (!this.poncho(b) && once('pc' + b.id)) T('primeCatcher', { m: b.name }, `pull the opponent's Benched ${monEn(b)} into the Active Spot, then switch your own Active Pokémon.`, { target: b }); break;
        case 'bossOrders': for (const b of o.bench) if (!this.poncho(b) && !this.wideWall(o) && once('boss' + b.id)) T('bossOrders', { m: b.name }, `pull the opponent's Benched ${monEn(b)} into the Active Spot.`, { target: b }); break;
        case 'rareCandy':
          if (this.turn > 2)
            for (const m of mons) if (m.card.stage === 0 && m.playedTurn < this.turn)
              for (const s2 of p.hand.filter((x) => x.stage === 2 && evolvesFromOf(x.evolvesFrom) === m.name))
                if (once('candy' + m.id + s2.name)) T('rareCandy', { m: m.name, to: s2.name }, `evolve ${monEn(m)} straight into the Stage 2 ${s2.name}, skipping Stage 1.`, { target: m, evo: s2 });
          break;
        case 'unfairStamp': if (this.koLastTurn(p) && once('stamp')) T('unfairStamp', {}, 'both players shuffle their hands into their decks; you draw 5 cards, the opponent draws 2.'); break;
        case 'trTransceiver': if (deckHas((x) => x.ttype === 'supporter' && x.name.includes('Team Rocket')) && once('trt')) T('trTransceiver', {}, "search your deck for a Team Rocket's Supporter card."); break;
        // Supporters
        case 'arven': if (once('arven')) T('arven', {}, 'search your deck for an Item card and a Pokémon Tool card.'); break;
        case 'jacq': if (once('jacq')) T('jacq', {}, 'search your deck for up to 2 Evolution Pokémon.'); break;
        case 'nemona': if (p.deck.length && once('nemona')) T('nemona', {}, 'draw 3 cards.'); break;
        case 'professorsResearch': if (p.deck.length && once('pr')) T('professorsResearch', { n: others }, `discard your hand (${others} other cards) and draw 7 cards.`); break;
        case 'youngster': if (once('young')) T('youngster', {}, 'shuffle your hand into your deck and draw 5 cards.'); break;
        case 'clavell': if (once('clavell')) T('clavell', {}, 'search your deck for up to 3 Basic Pokémon with 120 HP or less.'); break;
        case 'iono': if (once('iono')) T('iono', {}, `both players put their hand on the bottom of their deck and draw a card for each of their remaining Prize cards (you ${p.prizes.length}, opponent ${o.prizes.length}).`); break;
        case 'ryme': if (once('ryme')) T('ryme', {}, `draw 3 cards and switch the opponent's Active ${o.active.name} to their Bench (they choose the new one).`); break;
        case 'mela': if (this.koLastTurn(p) && p.discard.some((x) => basicEnergy(x) && x.energyType === 'Fire') && once('mela')) T('mela', {}, 'attach a basic Fire Energy from your discard pile to one of your Pokémon and draw until you have 6 cards.'); break;
        case 'turoScenario': for (const m of mons) if (mons.length > 1 && once('turo' + m.id)) T('turoScenario', { m: m.name }, `put ${monEn(m)} back into your hand (its attached cards are discarded).`, { target: m }); break;
        case 'rika': if (p.deck.length && once('rika')) T('rika', {}, 'look at the top 4 cards of your deck and put 2 of them into your hand.'); break;
        case 'roark': if (once('roark')) T('roark', {}, 'draw 2 cards and put a basic Energy from your discard pile into your hand.'); break;
        case 'trArcher': if (this.koLastTurn(p) && once('archer')) T('trArcher', {}, 'both players shuffle their hands into their decks; you draw 5, the opponent draws 3.'); break;
        case 'trAriana': if (once('ariana')) T('trAriana', {}, 'draw until you have 5 cards in hand (8 if all your Pokémon are Team Rocket’s).'); break;
        case 'trGiovanni': if (isTR(p.active) && p.bench.some(isTR) && o.bench.length && once('trg')) T('trGiovanni', {}, "switch your Active Team Rocket's Pokémon with a Benched one, then pull one of the opponent's Benched Pokémon into the Active Spot."); break;
        case 'trPetrel': if (deckHas((x) => x.kind === 'trainer') && once('petrel')) T('trPetrel', {}, 'search your deck for any Trainer card.'); break;
        case 'trProton': if (once('proton')) T('trProton', {}, "search your deck for up to 3 Basic Team Rocket's Pokémon."); break;
        default: this.megaTrainerActions(p, o, c, once, T, monEn);
      }
    },

    async playModernTrainer(p, o, c, act, L) {
      const m = act.target;
      const hide = (x) => (this.secret(p, C(x)));
      const pokeAi = (x) => (x.stage > 0 && this.allMons(p).some((y) => y.name === x.evolvesFrom) ? 10 : 0) + (x.prizes ? 6 : 0) + (x.stage === 0 && p.bench.length < this.benchMax(p) ? 3 : 0);
      const toHand = (x) => { p.hand.push(this.searchDeck(p, x)); };
      const benchFromDeck = (x) => this.benchFromDeck(p, x);
      if (c.ttype === 'supporter') {
        p.flags.supporter = true;
        this.learn('supporter');
        if (c.name.includes('Team Rocket')) p.flags.trSupporter = true;
        if (c.tags?.includes('Ancient') || ["Professor Sada's Vitality", "Explorer's Guidance"].includes(c.name)) p.flags.ancientSupporter = true; // Land Collapse (Great Tusk, PRE)
      }
      switch (c.tkind) {
        case 'tool':
          await this.hooks.onAttach?.({ p: p.idx, mon: m.id, card: c });
          m.tools.push({ card: this.pullFromDiscard(p, c), expires: c.tool.startsWith('tm') ? this.turn : TOOL_FOREVER });
          L('attach', { m: m.name });
          if (this.statusImmune(m) && m.conditions().length) { m.status = {}; this.log('log.cured', { m: m.name }, 'heal'); }
          this.learn('modernTool');
          break;
        case 'stadium':
          if (this.stadium) { this.players[this.stadium.owner].discard.push(this.stadium.card); this.log('log.stadiumOff', { c: C(this.stadium.card) }); }
          this.stadium = { card: this.pullFromDiscard(p, c), owner: p.idx };
          p.flags.stadiumPlayed = true;
          L('stadium');
          this.learn('stadium');
          break;
        case 'superPotion60': { const n = await this.heal(m, 60); L('heal', { m: m.name, n }); if (n && m.energy.length) { const en = await this.chooseEnergy(p, m, m.energy, 'prompt.q.removeWhichEnergy', 'Which Energy do you discard?'); p.discard.push(...m.energy.splice(m.energy.indexOf(en), 1)); this.log('log.energyRemoved', { m: m.name, c: C(en) }); } break; }
        case 'potion30': L('heal', { m: m.name, n: await this.heal(m, 30) }); break;
        case 'energyRetrievalM': {
          let n = 0;
          for (let k = 0; k < 2; k++) {
            const en = await this.pickCard(p, 'search', p.discard.filter(basicEnergy), 'prompt.q.fromDiscard', { c: C(c) }, 'Choose a basic Energy from your discard pile to put into your hand.', { of: 2, none: k > 0, ai: () => 1 });
            if (!en) break;
            p.hand.push(this.pullFromDiscard(p, en)); n++;
          }
          L('retrievedN', { n });
          break;
        }
        case 'energySwitch': {
          // One step: which basic Energy goes from which Pokémon onto which (dragged there on the board).
          const mons = this.allMons(p);
          const opts = mons.flatMap((from) => from.energy.filter(basicEnergy).flatMap((e) => mons.filter((to) => to !== from).map((to) => ({
            id: `${e.uid}:${to.id}`, card: e, from, mon: to,
            ai: (to === p.active ? 5 : 0) - (from === p.active ? 1 : 0) + (to.card.attacks?.some((a) => a.cost.includes(e.energyType)) ? 2 : 0),
          }))));
          if (!opts.length) break;
          const id = await this.pick(p, 'moveEnergy', 'prompt.gen.title', 'prompt.q.energySwitch', opts, { params: { c: C(c) }, en: 'Drag 1 basic Energy from one of your Pokémon onto another of your Pokémon.' });
          const o = opts.find((x) => x.id === id) || [...opts].sort((a, b) => b.ai - a.ai)[0];
          o.mon.energy.push(...o.from.energy.splice(o.from.energy.indexOf(o.card), 1));
          this.log('log.energyMoved', { a: o.from.name, b: o.mon.name, t: { $type: typeOf(o.card) } });
          break;
        }
        case 'nestBall': {
          const x = await this.pickCard(p, 'search', p.deck.filter(isBasic), 'prompt.q.callFamily', { c: C(c) }, 'Choose a Basic Pokémon from your deck to put onto your Bench.', { ai: pokeAi });
          if (x) await benchFromDeck(x); else this.shuffleDeck(p);
          break;
        }
        case 'buddyPoffin': {
          // A player's screen picks both at once (up to 2, any copies); bots pick one at a time below.
          const ok = (y) => isBasic(y) && y.hp <= 70;
          const room = Math.min(2, this.benchMax(p) - p.bench.length);
          const ctl = this.controllers[p.idx];
          if (ctl.chooseMany && room > 0 && p.deck.some(ok)) {
            const ids = await ctl.chooseMany(this, p, { kind: 'search', title: 'prompt.gen.title', text: 'prompt.q.callFamily', params: { c: C(c) },
              cards: p.deck.filter(ok), max: room, show: [...p.deck] });
            for (const id of ids.slice(0, room)) {
              const x = p.deck.find((y) => String(y.uid) === id && ok(y));
              if (x && p.bench.length < this.benchMax(p)) await benchFromDeck(x);
            }
            this.shuffleDeck(p);
            break;
          }
        }
        // falls through to the one-at-a-time picks
        case 'buddyPoffinBot':
          for (let k = 0; k < 2 && p.bench.length < this.benchMax(p); k++) {
            const x = await this.pickCard(p, 'search', p.deck.filter((y) => isBasic(y) && y.hp <= 70), 'prompt.q.callFamily', { c: C(c) }, 'Choose a Basic Pokémon (70 HP or less) to put onto your Bench.', { of: 2, none: true, ai: pokeAi });
            if (!x) break;
            await benchFromDeck(x);
          }
          this.shuffleDeck(p);
          break;
        case 'ultraBall': {
          for (let k = 0; k < 2; k++) {
            const d = await this.pickCard(p, 'discard', p.hand, 'prompt.q.discardK', { c: C(c), k: k + 1, n: 2 }, 'Choose 2 cards from your hand to discard.', { of: 2, window: true, min: 2, unique: false, ai: (x) => (x.kind === 'energy' ? 1 : x.ttype === 'stadium' ? 2 : x.ttype === 'supporter' && p.hand.filter((y) => y.ttype === 'supporter').length <= 1 ? -3 : 0) });
            if (d) p.discard.push(this.takeFromHand(p, d));
          }
          const x = await this.pickCard(p, 'search', p.deck.filter((y) => y.kind === 'pokemon'), 'prompt.q.searchPokemon', { c: C(c), instant: true }, 'Choose a Pokémon from your deck to put into your hand.', { ai: pokeAi });
          if (x) { toHand(x); L('got', { got: hide(x) }); }
          break;
        }
        case 'greatBall': case 'pokegear': {
          const top = p.deck.slice(-7).reverse();
          const ok = c.tkind === 'greatBall' ? (x) => x.kind === 'pokemon' : (x) => x.ttype === 'supporter';
          const x = await this.pickCard(p, 'search', top.filter(ok), c.tkind === 'greatBall' ? 'prompt.q.searchPokemon' : 'prompt.q.searchSupporter', { c: C(c) }, 'Choose a card from the top of your deck to put into your hand.', { look: top, none: true, unique: false, ai: pokeAi });
          if (x) { p.deck.splice(p.deck.indexOf(x), 1); p.hand.push(x); L('got', { got: hide(x) }); } else L('nothing');
          this.shuffleDeck(p);
          break;
        }
        case 'palPad': case 'superRod': {
          const max = c.tkind === 'palPad' ? 2 : 3;
          const ok = c.tkind === 'palPad' ? (x) => x.ttype === 'supporter' : (x) => x.kind === 'pokemon' || basicEnergy(x);
          let n = 0;
          for (let k = 0; k < max; k++) {
            const x = await this.pickCard(p, 'search', p.discard.filter(ok), 'prompt.q.toDeck', { c: C(c) }, 'Choose a card from your discard pile to shuffle into your deck.', { of: max, none: k > 0, unique: false, ai: (y) => (y.kind === 'pokemon' ? 2 : 1) });
            if (!x) break;
            p.deck.push(this.pullFromDiscard(p, x)); n++;
          }
          this.shuffleDeck(p);
          L('shuffledBack', { n });
          break;
        }
        case 'nightStretcher': {
          const x = await this.pickCard(p, 'search', p.discard.filter((y) => y.kind === 'pokemon' || basicEnergy(y)), 'prompt.q.fromDiscard', { c: C(c) }, 'Choose a Pokémon or basic Energy from your discard pile to put into your hand.', { unique: false, ai: (y) => (y.kind === 'pokemon' ? 2 + (y.prizes ? 3 : 0) : 1) });
          if (x) { p.hand.push(this.pullFromDiscard(p, x)); L('got', { got: C(x) }); }
          break;
        }
        case 'energySticker': {
          if (!(await this.flip('trainer', { c: C(c) }, [{ key: 'coin.o.attachEnergy', params: {} }, { key: 'coin.o.nothing', params: {} }]))) { L('nothing'); break; }
          await this.attachFromDiscard(p, p.bench, 1, basicEnergy, c.name);
          break;
        }
        case 'earthenVessel': {
          const d = await this.pickCard(p, 'discard', p.hand, 'prompt.q.discard1', { c: C(c) }, 'Choose 1 card from your hand to discard.', { unique: false, ai: (x) => (x.kind === 'energy' ? 1 : 0) });
          if (d) p.discard.push(this.takeFromHand(p, d));
          let n = 0;
          for (let k = 0; k < 2; k++) {
            const x = await this.pickCard(p, 'search', p.deck.filter(basicEnergy), 'prompt.q.searchEnergy', { c: C(c) }, 'Choose a basic Energy from your deck.', { of: 2, none: true, ai: () => 1 });
            if (!x) break;
            p.hand.push(p.deck.splice(p.deck.indexOf(x), 1)[0]); n++;
          }
          this.shuffleDeck(p);
          L('energiesN', { n });
          break;
        }
        case 'electricGenerator': {
          const top = p.deck.splice(-5);
          const targets = p.bench.filter((x) => x.card.type === 'Lightning');
          let n = 0;
          for (const en of top.filter((x) => basicEnergy(x) && x.energyType === 'Lightning').slice(0, 2)) {
            const t = await this.pickMon(p, 'attachTo', targets, 'prompt.q.attachTo', { c: C(c) }, 'Attach this Lightning Energy to which Benched Pokémon?', (x) => -this.energyGap(x));
            await this.hooks.onAttach?.({ p: p.idx, mon: t.id, card: en });
            top.splice(top.indexOf(en), 1);
            t.energy.push(en); n++;
          }
          p.deck.push(...top);
          this.shuffleDeck(p);
          L('energiesN', { n });
          break;
        }
        case 'switch': this.swapActive(p, m); L('switch', { m: p.active.name }); await this.becameActive(p); break;
        case 'scrambleSwitch': {
          const old = p.active;
          this.swapActive(p, m);
          const n = await this.pickNumber(p, 'drawN', old.energy.length, 'prompt.q.moveHowMany', { c: C(c), m: old.name }, `Move how many Energy from ${old.name} to ${m.name}?`, (k) => k);
          m.energy.push(...old.energy.splice(-n || old.energy.length, n));
          L('scramble', { m: m.name, n });
          await this.becameActive(p);
          break;
        }
        case 'counterCatcher': case 'bossOrders': this.swapActive(o, m); L('gust', { m: o.active.name }); break;
        case 'primeCatcher':
          this.swapActive(o, m);
          L('gust', { m: o.active.name });
          if (p.bench.length) {
            const t = await this.pickMon(p, 'promote', p.bench, 'prompt.q.switchSelf', { c: C(c) }, 'Choose which of your Benched Pokémon becomes Active.', (x) => x.hpLeft / 10 + x.energy.length * 5);
            this.swapActive(p, t);
            this.plog(p, 'log.t.switched', { m: p.active.name });
            await this.becameActive(p);
          }
          break;
        case 'rareCandy': await this.evolveMon(p, m, act.evo, { candy: true }); break;
        case 'unfairStamp': case 'trArcher': {
          const [mine, theirs] = c.tkind === 'unfairStamp' ? [5, 2] : [5, 3];
          this.shuffleHandIn(p); this.shuffleHandIn(o);
          this.plog(p, 'log.t.newHand', { n: this.draw(p, mine) });
          this.plog(o, 'log.t.newHand', { n: this.draw(o, theirs) });
          break;
        }
        case 'trTransceiver': case 'trPetrel': case 'arven': {
          const want = c.tkind === 'arven' ? [['item', (x) => x.ttype === 'item'], ['tool', (x) => x.ttype === 'tool']]
            : c.tkind === 'trPetrel' ? [['trainer', (x) => x.kind === 'trainer']] : [['supporter', (x) => x.ttype === 'supporter' && x.name.includes('Team Rocket')]];
          // Arven: one box for the Item and one for the Pokémon Tool, side by side.
          const LABEL = { item: 'Item', tool: 'Pokémon Tool', trainer: 'Trainer', supporter: 'Supporter' };
          const got = await this.pickEach(p, want.map(([k, ok]) => ({ label: { text: LABEL[k] }, ok, none: false, ai: (y) => (y.tkind === 'rareCandy' ? 3 : y.tkind === 'ultraBall' ? 2 : 1) })),
            want.length > 1 ? 'prompt.q.searchEach' : 'prompt.q.searchTrainer', { c: C(c) }, 'Choose a Trainer card from your deck to put into your hand.');
          for (const x of got) if (x) { toHand(x); L('got', { got: C(x) }); }
          this.shuffleDeck(p);
          break;
        }
        case 'jacq': case 'clavell': case 'trProton': {
          const [n, ok] = c.tkind === 'jacq' ? [2, (x) => x.kind === 'pokemon' && x.stage > 0]
            : c.tkind === 'clavell' ? [3, (x) => isBasic(x) && x.hp <= 120] : [3, (x) => isBasic(x) && isTR(x)];
          let got = 0;
          for (let k = 0; k < n; k++) {
            const x = await this.pickCard(p, 'search', p.deck.filter(ok), 'prompt.q.searchPokemon', { c: C(c) }, 'Choose a Pokémon from your deck to put into your hand.', { of: n, none: true, ai: pokeAi });
            if (!x) break;
            p.hand.push(p.deck.splice(p.deck.indexOf(x), 1)[0]); got++;
          }
          this.shuffleDeck(p);
          L('gotN', { n: got });
          break;
        }
        case 'nemona': L('drew', { n: this.draw(p, 3) }); break;
        case 'professorsResearch': p.discard.push(...p.hand); p.hand = []; L('oak', { n: this.draw(p, 7) }); break;
        case 'youngster': this.shuffleHandIn(p); L('drew', { n: this.draw(p, 5) }); break;
        case 'iono':
          for (const q of [p, o]) {
            shuffle(q.hand);
            q.deck.unshift(...q.hand); // the bottom of the deck
            q.hand = [];
            this.plog(q, 'log.t.newHand', { n: this.draw(q, q.prizes.length) });
          }
          break;
        case 'ryme': {
          L('drew', { n: this.draw(p, 3) });
          if (o.bench.length && !this.poncho(o.active)) {
            const t = await this.pickMon(o, 'whirlwind', o.bench, 'prompt.whirlwind.text', {}, 'Your Active Pokémon is sent to the Bench: choose which Benched Pokémon becomes Active.', (x) => x.hpLeft / 10);
            this.swapActive(o, t);
            this.plog(o, 'log.t.switched', { m: o.active.name });
          }
          break;
        }
        case 'mela':
          await this.attachFromDiscard(p, this.allMons(p), 1, (x) => basicEnergy(x) && x.energyType === 'Fire', c.name);
          L('drew', { n: this.draw(p, Math.max(0, 6 - p.hand.length)) });
          break;
        case 'turoScenario': {
          const tools = m.tools.map((x) => x.card), energy = [...m.energy];
          const stack = [...m.stack];
          this.removeFromPlay(p, m);
          p.hand.push(...stack);
          p.discard.push(...energy, ...tools);
          L('turo', { m: m.name });
          await this.refillActive();
          break;
        }
        case 'rika': {
          const top = p.deck.splice(-4).reverse();
          for (let k = 0; k < 2 && top.length; k++) {
            const x = (await this.pickCard(p, 'search', top, 'prompt.q.keepK', { c: C(c), k: k + 1, n: 2 }, 'Choose a card to put into your hand.', { of: 2, look: top, unique: false, ai: pokeAi })) || top[0];
            top.splice(top.indexOf(x), 1);
            p.hand.push(x);
          }
          shuffle(top);
          p.deck.unshift(...top);
          L('rika');
          break;
        }
        case 'roark': {
          L('drew', { n: this.draw(p, 2) });
          const en = p.discard.findLast(basicEnergy);
          if (en) { p.hand.push(this.pullFromDiscard(p, en)); L('got', { got: C(en) }); }
          break;
        }
        case 'trAriana': {
          const all = this.allMons(p).every(isTR);
          L('drew', { n: this.draw(p, Math.max(0, (all ? 8 : 5) - p.hand.length)) });
          break;
        }
        case 'trGiovanni': {
          const t = await this.pickMon(p, 'promote', p.bench.filter(isTR), 'prompt.q.switchSelf', { c: C(c) }, "Choose which Benched Team Rocket's Pokémon becomes Active.", (x) => x.hpLeft / 10 + x.energy.length * 5);
          this.swapActive(p, t);
          const g = await this.pickMon(p, 'lure', o.bench.filter((x) => !this.poncho(x)), 'prompt.lure.text', {}, "Choose one of the opponent's Benched Pokémon to pull into the Active Spot.", (x) => -x.hpLeft);
          if (g) { this.swapActive(o, g); L('gust', { m: o.active.name }); }
          await this.becameActive(p);
          break;
        }
        default: await this.playMegaTrainer(p, o, c, act, L);
      }
    },

    // How far a Pokémon is from its strongest attack (for the AI's choices).
    energyGap(m) { return Math.max(0, ...m.card.attacks.map((a) => a.cost.length)) - m.energyTypes.length; },

    // Attach N (or "up to N": the player may stop) Energy from the discard pile; the player picks which when they differ.
    async attachFromDiscard(p, targets, n, ok, source, { upTo = false, instant = false } = {}) {
      let done = 0;
      if (instant && upTo) {
        // Pick the Energy cards first (up to n), then click a PokAcmon once per card: each click attaches one.
        const pool0 = p.discard.filter(ok);
        const k0 = Math.min(n, pool0.length);
        const chosen = [];
        if (targets.length) {
          for (let k = 0; k < k0; k++) {
            const pool = pool0.filter((x) => !chosen.includes(x));
            if (!pool.length) break;
            const en = await this.pickCard(p, 'search', pool, 'prompt.q.attachWhichEnergy', { c: source }, 'Which Energy from your discard pile do you attach?', { of: k0, none: true, ai: () => 1 });
            if (!en) break;
            chosen.push(en);
          }
        }
        for (const en of chosen) {
          const t = await this.pickMon(p, 'attachTo', targets, 'prompt.q.attachTo', { c: source, instant: true }, `Attach ${en.name} from your discard pile to which PokAcmon?`, (x) => (x === p.active ? 2 : 0) - this.energyGap(x) * -1);
          await this.hooks.onAttach?.({ p: p.idx, mon: t.id, card: en });
          t.energy.push(this.pullFromDiscard(p, en));
          this.plog(p, 'log.energy', { c: C(en), m: t.name });
          done++;
        }
        return done;
      }
      for (let k = 0; k < n; k++) {
        const pool = p.discard.filter(ok);
        if (!pool.length || !targets.length) break;
        const en = upTo || new Set(pool.map((x) => x.name)).size > 1
          ? await this.pickCard(p, 'search', pool, 'prompt.q.attachWhichEnergy', { c: source }, 'Which Energy from your discard pile do you attach?', { of: n, none: upTo, ai: () => 1 })
          : pool.at(-1);
        if (!en) break;
        const t = await this.pickMon(p, 'attachTo', targets, 'prompt.q.attachTo', { c: source }, `Attach ${en.name} from your discard pile to which Pokémon?`, (x) => (x === p.active ? 2 : 0) - this.energyGap(x) * -1);
        await this.hooks.onAttach?.({ p: p.idx, mon: t.id, card: en });
        t.energy.push(this.pullFromDiscard(p, en));
        this.plog(p, 'log.energy', { c: C(en), m: t.name });
        done++;
      }
      return done;
    },

    // Evolving (from the hand, with Rare Candy, or straight from the deck), with the "when you evolve" Abilities.
    async evolveMon(p, m, card, { candy = false, fromDeck = false } = {}) {
      if (!card || !(fromDeck ? p.deck : p.hand).includes(card)) return; // nothing (left) to evolve into
      await this.hooks.onEvolve?.({ p: p.idx, mon: m.id, from: m.card, to: card });
      const from = m.name;
      m.stack.push(fromDeck ? this.searchDeck(p, card) : this.takeFromHand(p, card));
      m.playedTurn = this.turn;
      m.status = this.stadiumIs('dizzyingValley') && m.status.confused ? { confused: true } : {}; // Dizzying Valley
      // Evolving ends the effects of attacks; an Ability's (Stance) and "moved to the Active Spot this turn" (Gale Thrust) stay.
      const kept = Object.entries(m.effects).filter(([k, v]) => v?.src === 'ability' || k === 'movedActive');
      m.effects = { ...Object.fromEntries(kept), evolvedNow: { expires: this.turn } }; // Raid: "if this Pokémon evolved during this turn"
      this.plog(p, candy ? 'log.candy' : 'log.evolve', { from, to: m.name });
      this.learn(candy ? 'rareCandy' : 'evolve');
      if (!fromDeck) await this.onEvolveAbility(p, m);
      // Darkest Impulse (the opponent's Team Rocket's Ampharos): 4 damage counters when evolving from the hand (doesn't stack).
      if (!fromDeck && this.allMons(this.opp(p)).some((x) => x.card.powerKind === 'darkestImpulse' && this.powerOn(x)) && this.allMons(p).includes(m)) {
        await this.spread(null, [[m, 40]], { counters: true });
        this.log('log.counters', { n: 4, list: m.name }, 'dmg');
      }
    },

    async onEvolveAbility(p, m) {
      const k = m.card.powerKind, o = this.opp(p);
      if (!k || !this.powerOn(m)) return;
      if (await this.megaOnEvolve(p, m)) return;
      const say = () => this.plog(p, 'log.ability', { m: m.name, pw: m.card.power.name });
      const counters = async (targets, n) => {
        await this.spread(m, targets.map((x) => [x, n]), { counters: true });
        this.log('log.counters', { n: n / 10, list: targets.map((x) => x.name).join(', ') }, 'dmg');
      };
      switch (k) {
        case 'enrichingOil': {
          const hurt = this.allMons(p).filter((x) => x.damage);
          if (!hurt.length) return;
          say();
          const t = await this.pickMon(p, 'heal', hurt, 'prompt.q.healAll', { c: m.card.power.name }, 'Heal all damage from which Pokémon?', (x) => x.damage);
          await this.heal(t, t.damage);
          break;
        }
        case 'sneakyBite': {
          say();
          const t = await this.pickMon(p, 'snipe', this.allMons(o).filter((x) => !this.abilityImmune(x)), 'prompt.q.counters', { c: m.card.power.name, n: 2 }, 'Put 2 damage counters on which of the opponent’s Pokémon?', (x) => (x.hpLeft <= 20 ? 50 : 0) - x.hpLeft / 10);
          if (t) await counters([t], 20);
          break;
        }
        case 'bitingSpree': {
          say();
          const pool = this.allMons(o).filter((x) => !this.abilityImmune(x)), picked = [];
          for (let i = 0; i < 2 && pool.length; i++) {
            const t = await this.pickMon(p, 'snipe', pool, 'prompt.q.counters', { c: m.card.power.name, n: 2 }, 'Put 2 damage counters on which of the opponent’s Pokémon?', (x) => (x.hpLeft <= 20 ? 50 : 0) - x.hpLeft / 10);
            pool.splice(pool.indexOf(t), 1);
            picked.push(t);
          }
          if (picked.length) await counters(picked, 20);
          break;
        }
        case 'infernalReign': {
          const fires = p.deck.filter((x) => basicEnergy(x) && x.energyType === 'Fire').slice(0, 3);
          if (!fires.length) return;
          say();
          for (const en of fires) {
            const t = await this.pickMon(p, 'attachTo', this.allMons(p), 'prompt.q.attachTo', { c: m.card.power.name }, 'Attach a Fire Energy from your deck to which Pokémon?', (x) => (x === m ? 3 : 0) + (x.card.type === 'Fire' ? 2 : 0));
            await this.hooks.onAttach?.({ p: p.idx, mon: t.id, card: en });
            t.energy.push(p.deck.splice(p.deck.indexOf(en), 1)[0]);
          }
          this.shuffleDeck(p);
          this.plog(p, 'log.energiesFound', { n: fires.length });
          break;
        }
        case 'fullyBlooming': {
          const top = p.deck.splice(-8);
          const found = top.filter(basicEnergy);
          say();
          for (const en of found) {
            const t = await this.pickMon(p, 'attachTo', this.allMons(p), 'prompt.q.attachTo', { c: m.card.power.name }, `Attach ${en.name} to which Pokémon?`, (x) => (x === p.active ? 2 : 0) + (x.card.attacks.some((a) => a.cost.includes(en.energyType)) ? 2 : 0));
            await this.hooks.onAttach?.({ p: p.idx, mon: t.id, card: en });
            top.splice(top.indexOf(en), 1);
            t.energy.push(en);
          }
          p.deck.push(...top);
          this.shuffleDeck(p);
          this.plog(p, 'log.energiesFound', { n: found.length });
          break;
        }
      }
    },

    async onBenchAbility(p, m) {
      const k = m.card.powerKind;
      if (!k || !this.powerOn(m)) return;
      if (await this.megaOnBench(p, m)) return;
      if (k === 'rapidVernier' && p.active) {
        const id = await this.pick(p, 'yesno', 'prompt.gen.title', 'prompt.q.rapidVernier', [
          { id: 'yes', label: { key: 'opt.yes' }, en: `Switch ${m.name} into the Active Spot and move Energy onto it.`, ai: 2 },
          { id: 'no', label: { key: 'opt.no' }, en: 'Leave it on the Bench.', ai: 0 }], { params: { c: m.card.power.name }, en: 'Use Rapid Vernier?' });
        if (id !== 'yes') return;
        this.plog(p, 'log.ability', { m: m.name, pw: m.card.power.name });
        this.swapActive(p, m);
        let moved = 0;
        // A player's screen: click a Pokémon to lay its Energy out, then drag what to move onto this one. One answer:
        // the Energy cards moved (any number, from any of your other Pokémon). Bots answer one Pokémon at a time below.
        const sources = this.allMons(p).filter((x) => x !== m && x.energy.length);
        const ctl = this.controllers[p.idx];
        if (sources.length && ctl.energyStage) {
          const ans = (await ctl.energyStage(this, p, { mode: 'move', title: m.card.power.name, text: 'prompt.es.moveTo', params: { m: m.name },
            sources, targets: [m], energy: sources.flatMap((x) => x.energy) })) || [];
          for (const { uid, to } of ans) {
            if (String(to) !== String(m.id)) continue;
            const x = sources.find((y) => y.energy.some((c) => String(c.uid) === String(uid)));
            if (!x) continue;
            m.energy.push(...x.energy.splice(x.energy.findIndex((c) => String(c.uid) === String(uid)), 1));
            moved++;
          }
          if (moved) this.plog(p, 'log.energyMovedN', { n: moved, m: m.name });
          return;
        }
        for (const x of this.allMons(p)) if (x !== m && x.energy.length) {
          const n = await this.pickNumber(p, 'drawN', x.energy.length, 'prompt.q.moveHowMany', { c: m.card.power.name, m: x.name }, `Move how many Energy from ${x.name} to ${m.name}?`, (k) => k);
          moved += n;
          m.energy.push(...x.energy.splice(-n || x.energy.length, n));
        }
        if (moved) this.plog(p, 'log.energyMovedN', { n: moved, m: m.name });
      }
      if (k === 'luminousSign') {
        const x = await this.pickCard(p, 'search', p.deck.filter((y) => y.ttype === 'supporter'), 'prompt.q.searchSupporter', { c: m.card.power.name }, 'Choose a Supporter card from your deck.', { none: true, ai: (y) => (y.tkind === 'bossOrders' ? 3 : y.tkind === 'arven' ? 2 : 1) });
        if (x) { p.hand.push(this.searchDeck(p, x)); this.plog(p, 'log.ability', { m: m.name, pw: m.card.power.name }); }
      }
    },

    // ---------------- Abilities used as an action ----------------
    abilityActions(p, o, add, lbl, monEn) {
      const usable = (m) => !p.flags.powers[m.id];
      for (const m of this.allMons(p)) {
        const k = m.card.powerKind;
        const sources = [[m, k, m.card.power]];
        // Forest Seal Stone gives a Pokémon V the VSTAR Power Star Alchemy (once per game).
        for (const tl of m.effTools) if (tl.card.power?.vstar) sources.push([m, tl.card.power.kind, tl.card.power]);
        for (const [mon, kind, power] of sources) {
          if (!kind || !this.powerOn(mon)) continue;
          const A = (detail, extra = {}) => add('power', lbl('ability', { m: mon.name, pw: power.name }), `Ability ${power.name} of ${mon.name}: ${detail}`, { target: mon, pkind: kind, ...extra });
          const handEnergy = (type) => p.hand.some((x) => basicEnergy(x) && (!type || x.energyType === type));
          switch (kind) {
            case 'rumblingEngine': if (usable(mon) && handEnergy() && p.hand.length - 1 < 6 && p.deck.length) A('discard an Energy card from your hand, then draw until you have 6 cards. Once per turn.'); break;
            case 'energyCarnival': if (usable(mon) && handEnergy()) A('attach a basic Energy from your hand to one of your Pokémon. Once per turn.'); break;
            case 'tandemUnit': if (usable(mon) && p.bench.length < this.benchMax(p) && p.deck.some((x) => isBasic(x) && x.type === 'Lightning')) A('put up to 2 Basic Lightning Pokémon from your deck onto your Bench. Once per turn.'); break;
            case 'psychicEmbrace': if (p.discard.some((x) => basicEnergy(x) && x.energyType === 'Psychic') && this.allMons(p).some((x) => x.card.type === 'Psychic' && x.hpLeft > 20)) A('attach a basic Psychic Energy from your discard pile to one of your Psychic Pokémon and put 2 damage counters on it. As often as you like.'); break;
            case 'chargingUp': if (usable(mon) && p.discard.some(basicEnergy)) A('attach a basic Energy from your discard pile to this Pokémon. Once per turn.'); break;
            case 'electricStreamer': if (handEnergy('Lightning') && this.allMons(p).some((x) => x.name.startsWith("Iono's"))) A("attach a basic Lightning Energy from your hand to one of your Iono's PokAcmon. As often as you like."); break; // Iono's Bellibolt ex
            case 'flashingDraw': if (usable(mon) && mon.energy.some((en) => basicEnergy(en) && en.energyType === 'Lightning') && p.hand.length < 6 && p.deck.length) A('discard a basic Lightning Energy from this PokAcmon to draw until you have 6 cards. Once per turn.'); break;
            case 'infernoFandango': if (handEnergy('Fire')) A('attach a basic Fire Energy from your hand to one of your PokAcmon. As often as you like.'); break; // Emboar
            case 'superCold': if (handEnergy('Water')) A('attach a basic Water Energy from your hand to one of your Pokémon. As often as you like.'); break;
            case 'quickSearch': if (usable(mon) && !p.flags.quickSearch && p.deck.length) A('search your deck for any card and put it into your hand. Once per turn.'); break;
            case 'restart': if (usable(mon) && p.hand.length < 3 && p.deck.length) A('draw until you have 3 cards in your hand. Once per turn.'); break;
            case 'solarTransfer': if ((p.flags.solar?.[mon.id] || 0) < 10 && this.allMons(p).length > 1 && this.allMons(p).some((x) => x.energy.some((en) => basicEnergy(en) && en.energyType === 'Grass'))) A('move a basic Grass Energy from one of your PokAcmon to another. As often as you like.'); break;
            case 'showtime': if (usable(mon) && p.bench.includes(mon)) A(`switch ${mon.name} with your Active PokAcmon. Once per turn, only from the Bench.`, { pkind: 'weedOut', showtime: true }); break; // bot: weedOut's low score
            case 'generatorsTouch': if (usable(mon) && p.discard.some((x) => basicEnergy(x) && x.energyType === 'Lightning')) A('attach a basic Lightning Energy from your discard pile to one of your Pok\u00e9mon. Once per turn.'); break;
            case 'seethingSpirit': if (usable(mon) && p.discard.some(basicEnergy)) A('attach a basic Energy from your discard pile to one of your PokAcmon. Once per turn.'); break;
            case 'acidTrap': if (usable(mon) && this.stadium && o.active && !this.abilityImmune(o.active)) A("make the opponent's Active Pokémon Poisoned and Burned (a Stadium is in play). Once per turn."); break; // Victreebel (M7)
            case 'scaldingSteam': if (usable(mon) && p.active === mon && o.active && !o.active.status[mon.card.power?.status || 'burned'] && !this.abilityImmune(o.active)) A(mon.card.power?.status ? `make the opponent's Active Pokémon ${mon.card.power.status === 'asleep' ? 'Asleep' : mon.card.power.status}. Once per turn, only while Active.` : "make the opponent's Active PokAcmon Burned. Once per turn, only while Active."); break;
            case 'reconstitute': if (usable(mon) && p.hand.length >= 2 && p.deck.length) A('discard 2 cards from your hand to draw a card. Once per turn.', { pkind: 'weedOut', reconstitute: true }); break; // bot: weedOut's low score
            case 'championsCall': if (usable(mon) && p.deck.some((x) => x.kind === 'pokemon' && x.name.startsWith("Cynthia's"))) A("take a Cynthia's PokAcmon from your deck. Once per turn."); break;
            case 'goldenFlame': if (usable(mon) && handEnergy('Fire') && p.bench.some((x) => x.name.startsWith("Ethan's"))) A("attach up to 2 basic Fire Energy from your hand to one of your Benched Ethan's PokAcmon. Once per turn."); break;
            case 'bondedJourney': if (usable(mon) && p.deck.some((x) => x.name === "Ethan's Adventure")) A("take an Ethan's Adventure card from your deck. Once per turn."); break;
            case 'lookForPrey': if (usable(mon) && o.hand.length && o.bench.length < this.benchMax(o)) A("look at the opponent's hand and put a Basic PokAcmon with 70 HP or less from it onto their Bench. Once per turn."); break;
            case 'distortedFuture': if (usable(mon) && p.active === mon) A('the opponent shuffles their hand into their deck and draws 3 cards. Once per turn, only while Active.'); break;
            case 'beckoningTail': if (usable(mon) && p.hand.some((x) => x.name === 'Chill Teaser Toy') && o.bench.some((b) => !this.poncho(b))) A("discard a Chill Teaser Toy from your hand to switch in one of the opponent's Benched Pokémon to the Active Spot. Once per turn."); break;
        case 'ancientWing': if (usable(mon) && p.active === mon && this.allMons(o).some((x) => x.stack.length > 1 && !this.abilityImmune(x))) A("devolve one of the opponent's evolved PokAcmon: its top Evolution card goes to their hand. Once per turn, only while Active."); break;
            case 'healingLeaves': if (usable(mon) && p.active?.damage) A(`heal 20 damage from your Active ${p.active.name}. Once per turn.`); break;
            case 'mammothHauler': if (usable(mon) && p.deck.some((x) => x.kind === 'pokemon')) A('search your deck for a Pokémon and put it into your hand. Once per turn.'); break;
            case 'teleporter': if (usable(mon) && p.active === mon && p.bench.length) A('shuffle this Pokémon and all attached cards into your deck (only while Active). Once per turn.'); break;
        case 'snackSeek': if (usable(mon) && p.deck.length) A('look at the top card of your deck; you may discard it. Once per turn.'); break;
        case 'alluringLight': if (usable(mon) && (p.deck.length || o.deck.length)) A('each player draws a card. Once per turn.'); break;
        case 'boomBoomGroove': if (usable(mon) && p.active?.card.power?.name === 'Festival Lead' && p.deck.length) A('take any card from your deck (your Active has Festival Lead). Once per turn.'); break;
        case 'shadowyEnvoy': if (usable(mon) && p.flags.played?.includes("Janine's Secret Art") && p.hand.length < 8 && p.deck.length) A('draw until you have 8 cards in your hand (you played Janine\'s Secret Art this turn). Once per turn.'); break;
        case 'tranquilFlower': if (usable(mon) && p.active === mon && this.allMons(p).some((x) => x.damage)) A('heal 60 damage from 1 of your Pokémon. Once per turn, only while Active.'); break;
        case 'confectionaryGift': if (usable(mon) && this.allMons(p).some((x) => x.damage)) A('heal 30 damage from 1 of your Pokémon. Once per turn.'); break;
            case 'metallicSignal': if (usable(mon) && p.deck.some((x) => x.kind === 'pokemon' && x.stage > 0 && x.type === 'Metal')) A('take up to 2 Evolution Metal PokAcmon from your deck. Once per turn.'); break;
            case 'gentleFin': if (usable(mon) && p.active === mon && p.bench.length < this.benchMax(p) && p.discard.some((x) => isBasic(x) && x.hp <= 70)) A('put a Basic PokAcmon with 70 HP or less from your discard pile onto your Bench. Once per turn, only while Active.'); break;
            case 'skyTransport': if (usable(mon) && p.bench.length) A('switch your Active PokAcmon with one of your Benched PokAcmon. Once per turn.'); break;
            case 'stoneArms': if (usable(mon) && handEnergy('Fighting') && this.allMons(p).some((x) => x.card.type === 'Fighting')) A('attach a basic Fighting Energy from your hand to one of your Fighting PokAcmon. Once per turn.'); break;
            case 'excitedTurbo':
              if (handEnergy('Fire') && p.bench.some((x) => x.card.type === 'Fire') && this.allMons(p).some((x) => x.card.tags?.includes('Mega') && x.card.type === 'Fire'))
                A('attach a basic Fire Energy from your hand to one of your Benched Fire PokAcmon (you have a Fire Mega ex in play). As often as you like.');
              break;
            case 'runErrand': if (usable(mon) && !p.flags.runErrand && p.active === mon && p.deck.length) A('draw 2 cards. Once per turn, only while Active (only 1 Run Errand each turn).'); break;
            case 'deepSeaDraw': if (usable(mon) && p.deck.length) A('draw a card, then you may put a card from your hand on the bottom of your deck. Once per turn.'); break;
            case 'torrentialHeart': if (usable(mon) && p.active === mon && mon.hpLeft > 50 && !mon.effects.boost) A('put 5 damage counters on this Pokémon: its attacks do 120 more damage to the Active Pokémon this turn. Once per turn.'); break; // Feraligatr (offered only while Active)
            case 'unitySquad': if (usable(mon) && p.active === mon && p.bench.some((x) => x.name.includes('Falinks')) && p.deck.some((x) => basicEnergy(x) && x.energyType === 'Fighting')) A('attach a Basic Fighting Energy from your deck to each of your Benched Falinks. Once per turn, only while Active.'); break; // Falinks (M7)
            case 'aerialDraw': if (usable(mon) && p.deck.length) A('draw a card. Once per turn.'); break; // Toucannon
            case 'buddyBoost': if (usable(mon) && p.hand.some((x) => basicEnergy(x) && (x.energyType === 'Fire' || x.energyType === 'Lightning'))) A('attach a Basic Fire and/or a Basic Lightning Energy from your hand to your Electivire and Magmortar. Once per turn.'); break; // Magmortar (DLR)
            case 'torrentialWhirlpool': if (usable(mon) && p.bench.length) A("switch your Active Pok\u00e9mon with a Benched one; then the opponent's Active is switched out (they choose). Once per turn."); break; // Samurott (WHT)
            case 'flusteredLeap': if (usable(mon) && p.bench.includes(mon) && p.deck.length) A('discard the bottom card of your deck, then put this Pok\u00e9mon on top of your deck (its attached cards are discarded). Once per turn.'); break; // Misty\'s Psyduck (DRI)
            case 'slipperyOil': if (usable(mon) && o.active && o.bench.length) A("switch out the opponent's Active Pokémon to the Bench (they choose the new Active). Once per turn."); break; // Arboliva (DLR)
            case 'bigBonus': if (usable(mon) && p.deck.length && this.allMons(p).filter((x) => this.attacksOf(x).some((a) => a.name === 'Pay Day')).length >= 2) A('draw 2 cards (2 or more of your Pokémon have Pay Day). Once per turn.'); break; // Persian (M7)
        case 'waveSeeker': if (usable(mon) && p.active === mon && p.deck.some((x) => x.ttype === 'supporter')) A('take a Supporter card from your deck. Once per turn, only while Active.'); break; // Mega Lucario Z ex (M7)
            case 'callABuddy': if (usable(mon) && !p.hand.length && p.deck.some((x) => x.ttype === 'supporter')) A('take a Supporter card from your deck (your hand is empty). Once per turn.'); break; // Silvally
            case 'washOut': if (p.active && p.bench.some((x) => x.energy.some((en) => en.energyType === 'Water'))) A('move a Water Energy from one of your Benched Pokémon to your Active Pokémon. As often as you like.'); break; // Dewgong
            case 'bubbleGathering': if (this.allMons(p).some((x) => x !== mon && x.energy.length)) A('move an Energy from one of your other Pokémon to this Pokémon. As often as you like.'); break; // Azumarill ex
            case 'destructiveHeadbutting': if (usable(mon) && p.active === mon && o.active?.energy.length && !this.abilityImmune(o.active)) A("flip a coin: heads, discard an Energy from the opponent's Active Pokémon. Once per turn, only while Active."); break; // Rampardos ex
            case 'boisterousWind': if (usable(mon) && o.active?.energy.length && !this.abilityImmune(o.active)) A("flip a coin: heads, put an Energy from the opponent's Active Pokémon into their hand. Once per turn."); break; // Dustox
            case 'lethargicCharge': if (usable(mon) && p.bench.includes(mon) && p.active?.name.startsWith("Larry's") && p.hand.some((x) => x.kind === 'energy')) A("attach an Energy card from your hand to your Active Larry's Pokémon. Once per turn, only from the Bench."); break; // Larry's Komala
            case 'evolutionaryGuidance': if (usable(mon) && mon.energy.length && p.deck.some((x) => x.kind === 'pokemon' && x.stage > 0)) A('search your deck for an Evolution Pokémon and put it into your hand. Once per turn, needs Energy attached.'); break; // Dragonair
            case 'lovelyFragrance': if (usable(mon) && this.allMons(p).some((x) => x.damage)) A('heal 30 damage from each of your Pokémon. Once per turn.'); break;
            case 'oceanicGain': if (usable(mon) && p.active === mon && mon.damage) A('heal 50 damage from this PokAcmon. Once per turn, only while Active.'); break;
            case 'happySwitch': if (usable(mon) && this.allMons(p).length > 1 && this.allMons(p).some((x) => x.energy.some(basicEnergy))) A('move a Basic Energy from one of your Pokémon to another. Once per turn.', { pkind: 'weedOut', happySwitch: true }); break; // bot: weedOut's low score
            case 'nighttimeManeuvers': if (usable(mon) && p.active === mon && p.deck.length) A('search your deck for a card and put it on top of your deck. Once per turn.'); break;
            case 'energizingPresent': if (usable(mon) && p.active === mon && p.deck.length) A('look at the top 6 cards of your deck and put an Energy card from them into your hand. Once per turn.'); break;
            case 'fermentedJuice': if (usable(mon) && this.countType(mon, 'Grass') > 0 && this.allMons(p).some((x) => x.damage)) A('heal 30 damage from 1 of your Pok\u00e9mon. Once per turn.'); break;
            case 'beatScales': if (usable(mon) && p.deck.length && this.allMons(p).some((x) => x.card.type === 'Dragon')) A('look at the top 6 cards of your deck and attach Basic Energy from them to your Dragon Pok\u00e9mon. Once per turn.'); break;
            case 'maternalCall': if (usable(mon) && o.bench.length) A("flip a coin; if heads, switch in one of the opponent's Benched Pok\u00e9mon. Once per turn."); break;
            case 'captivatingInvitation': if (usable(mon) && o.bench.length) A("flip a coin; if heads, switch in one of the opponent's Benched Pokémon, and it becomes Confused. Once per turn."); break;
            case 'pyroDance': if (usable(mon) && (handEnergy('Fire') || handEnergy('Fighting'))) A('attach a basic Fire Energy, a basic Fighting Energy, or one of each from your hand to your Pokémon. Once per turn.'); break;
            case 'selectiveSlime': if (usable(mon) && o.active) A("flip a coin; if heads, make the opponent's Active Pokémon Burned, Confused or Poisoned (your choice). Once per turn."); break;
            case 'subjugatingChains': if (usable(mon) && !p.flags.chains && p.bench.some((x) => x.card.type === 'Darkness' && x.name !== 'Pecharunt ex')) A('switch a Benched Darkness Pokémon (not Pecharunt ex) into the Active Spot; it becomes Poisoned.', { pkind: 'weedOut', chains: true }); break; // bot: weedOut's low score
            case 'runAwayDraw': if (usable(mon) && p.deck.length && (mon !== p.active || p.bench.length)) A('draw 3 cards, then shuffle this Pokémon and its cards into your deck.'); break;
            case 'fanCall': if (usable(mon) && this.turn <= 2 && !p.flags.fanCall && p.deck.some((x) => x.kind === 'pokemon' && x.type === 'Colorless' && x.hp <= 100)) A('take up to 3 Colorless Pokémon with 100 HP or less from your deck (first turn only).'); break;
            case 'adrenaBrain': if (usable(mon) && mon.energyTypes.some((t) => t === 'Darkness' || t === 'Any') && this.allMons(p).some((x) => x.damage)) A("move up to 3 damage counters from one of your Pokémon to one of the opponent's Pokémon. Once per turn."); break;
            case 'ripeningCharge': if (usable(mon) && handEnergy('Grass')) A('attach a basic Grass Energy from your hand to one of your Pokémon and heal 30 damage from it. Once per turn.'); break;
            case 'tealDance': if (usable(mon) && handEnergy('Grass')) A('attach a basic Grass Energy from your hand to this Pokémon, then draw a card. Once per turn.'); break;
            case 'clairvoyantSense': if (usable(mon) && p.bench.length && handEnergy('Psychic')) A('attach a basic Psychic Energy from your hand to one of your Benched Pokémon, then draw 2 cards. Once per turn.'); break;
            case 'reconDirective': if (usable(mon) && p.deck.length) A('look at the top 2 cards of your deck, put 1 into your hand and the other on the bottom. Once per turn.'); break;
            case 'attractCustomers': if (usable(mon) && p.active === mon && p.deck.length) A('look at the top 6 cards of your deck and take a Supporter from them. Once per turn, only while Active.'); break;
            case 'flipTheScript': if (usable(mon) && !p.flags.flipScript && this.koLastTurn(p) && p.deck.length) A('draw 3 cards (one of your Pokémon was Knocked Out last turn). Once per turn.'); break;
            case 'shiveryChill': if (usable(mon) && p.active === mon && p.deck.some((x) => basicEnergy(x) && x.energyType === 'Water')) A('take up to 2 basic Water Energy from your deck into your hand. Once per turn, only while Active.'); break;
            case 'concealedCards': if (usable(mon) && handEnergy() && p.deck.length) A('discard an Energy card from your hand to draw 2 cards. Once per turn.'); break;
            case 'refinement': if (usable(mon) && p.hand.length && p.deck.length) A('discard a card from your hand to draw 2 cards. Once per turn.'); break;
            case 'industriousIncisors': if (mon.card.power?.upTempo ? usable(mon) && p.hand.length >= 1 && p.hand.length <= 5 : usable(mon) && p.hand.length < 5 && p.deck.length) A(mon.card.power?.upTempo ? 'put a card from your hand on the bottom of your deck, then draw until you have 5 cards. Once per turn.' : 'draw until you have 5 cards in your hand. Once per turn.'); break;
            case 'starAlchemy': if (!p.vstarUsed && p.deck.length) A('VSTAR Power: search your deck for any card and put it into your hand. Only once per game.', { vstar: true }); break;
            default: this.megaAbilityAction(p, o, mon, kind, power, A, usable);
          }
        }
      }
      // Rocket Brain (Team Rocket's Orbeetle): move 1 damage counter from a Team Rocket's PokAcmon to another of yours, as often as you like.
      // (pkind weedOut only borrows the bot's "rarely worth it" score, so a bot can't loop; useAbility checks rocketBrain first.)
      // Cursed Blast (Dusclops, Dusknoir PRE): pkind weedOut borrows the bot's low score, so the bot rarely Knocks Out its own Pokémon.
      for (const m of this.allMons(p)) if (m.card.powerKind === 'cursedBlast' && this.powerOn(m) && !p.flags.powers?.[m.id] && this.allMons(this.opp(p)).some((x) => !this.abilityImmune(x)))
        add('power', lbl('ability', { m: m.name, pw: m.card.power.name }), `Ability ${m.card.power.name} of ${m.name}: put ${m.card.power.counters} damage counters on 1 of the opponent's Pokémon; then ${m.name} is Knocked Out.`, { target: m, pkind: 'weedOut', cursedBlast: true });
      // Overvolt Discharge (Magneton, SSP): up to 3 Basic Energy from the discard pile to your Lightning Pokémon, then this Pokémon is Knocked Out.
      for (const m of this.allMons(p)) if (m.card.powerKind === 'overvoltDischarge' && this.powerOn(m) && !p.flags.powers?.[m.id] && p.discard.some(basicEnergy) && this.allMons(p).some((x) => x.card.type === 'Lightning'))
        add('power', lbl('ability', { m: m.name, pw: m.card.power.name }), `Ability ${m.card.power.name} of ${m.name}: attach up to 3 Basic Energy from your discard pile to your Lightning Pokémon; then ${m.name} is Knocked Out.`, { target: m, pkind: 'weedOut', overvolt: true });
      for (const m of this.allMons(p)) if (m.card.powerKind === 'rocketBrain' && this.powerOn(m) && this.allMons(p).some((x) => x.damage && x.name.startsWith("Team Rocket's")) && this.allMons(p).length > 1) {
        add('power', lbl('ability', { m: m.name, pw: m.card.power.name }), `Ability ${m.card.power.name} of ${m.name}: move 1 damage counter from one of your Team Rocket's PokAcmon to another of your PokAcmon. As often as you like.`, { target: m, pkind: 'weedOut', rocketBrain: true });
        break;
      }
      // An Antique Fossil in play may be discarded at any time during your turn.
      // (pkind weedOut only borrows the bot's "rarely worth it" score; useAbility checks fossilDiscard first.)
      for (const m of this.allMons(p)) if (m.card.fossil) add('power', lbl('fossilDiscard', { m: m.name }), `Discard ${m.name} (and its attached cards) from play. This is not a Knock Out.`, { target: m, pkind: 'weedOut', fossilDiscard: true });
      // Excited Dive: used from the hand (with a Colorless Mega Evolution PokAcmon ex in play), it puts this PokAcmon onto the Bench.
      const seen = new Set();
      for (const c of p.hand)
        if ((c.powerKind === 'excitedDive' || c.powerKind === 'emergencyRotation') && !seen.has(c.name) && seen.add(c.name) && p.bench.length < this.benchMax(p) && !p.flags['dive' + c.uid] &&
          (c.powerKind === 'excitedDive' ? this.allMons(p).some((x) => x.card.tags?.includes('Mega') && x.card.type === 'Colorless') : this.allMons(this.opp(p)).some((x) => x.card.stage === 2))) // Emergency Rotation (Klinklang SCR): the opponent has a Stage 2
          add('power', lbl('ability', { m: c.name, pw: c.power.name }), `Ability ${c.power.name} of ${c.name} (in your hand): put it onto your Bench. Once per turn.`, { card: c, pkind: 'excitedDive' });
    },

    async useAbility(p, act) {
      if (act.happySwitch) { // Happy Switch (Blissey ex): a Basic Energy from 1 of your Pokémon to another
        const m = act.target;
        p.flags.powers[m.id] = true;
        this.plog(p, 'log.ability', { m: m.name, pw: m.card.power.name });
        const from = await this.pickMon(p, 'discardFrom', this.allMons(p).filter((x) => x.energy.some(basicEnergy)), 'prompt.q.moveFrom', { c: m.card.power.name }, 'Move a Basic Energy from which Pokémon?', (x) => (x === p.active ? 0 : 2));
        const en = await this.pickCard(p, 'discard', from.energy.filter(basicEnergy), 'prompt.q.energyFromHand', { c: m.card.power.name }, 'Which Energy?', { unique: false, ai: () => 1 });
        const to = await this.pickMon(p, 'attachTo', this.allMons(p).filter((x) => x !== from), 'prompt.q.attachTo', { c: m.card.power.name }, 'Move it to which Pokémon?', (x) => (x === p.active ? 3 : 0) - this.energyGap(x) * -1);
        to.energy.push(...from.energy.splice(from.energy.indexOf(en), 1));
        this.log('log.energyMoved', { a: from.name, b: to.name, t: { $type: en.energyType } });
        return;
      }
      if (act.chains) { // Subjugating Chains (Pecharunt ex): a Benched Darkness Pokémon into the Active Spot, then Poisoned
        const m = act.target;
        p.flags.powers[m.id] = true; p.flags.chains = true;
        this.plog(p, 'log.ability', { m: m.name, pw: m.card.power.name });
        const t = await this.pickMon(p, 'promote', p.bench.filter((x) => x.card.type === 'Darkness' && x.name !== 'Pecharunt ex'), 'prompt.q.switchSelf', { c: m.card.power.name }, 'Which Benched Darkness Pokémon becomes Active?', (x) => x.energy.length * 5 + x.hpLeft / 10);
        if (!t) return;
        this.swapActive(p, t);
        this.plog(p, 'log.t.switched', { m: p.active.name });
        await this.becameActive(p);
        this.applyStatus(p.active, 'poisoned');
        return;
      }
      if (act.showtime) { // Showtime (Meowscarada): from the Bench into the Active Spot
        const m = act.target;
        p.flags.powers[m.id] = true;
        this.plog(p, 'log.ability', { m: m.name, pw: m.card.power.name });
        this.swapActive(p, m);
        this.plog(p, 'log.t.switched', { m: p.active.name });
        await this.becameActive(p);
        return;
      }
      if (act.reconstitute) { // Reconstitute (Team Rocket's Porygon-Z)
        const m = act.target;
        p.flags.powers[m.id] = true;
        this.plog(p, 'log.ability', { m: m.name, pw: m.card.power.name });
        for (let k = 0; k < 2; k++) { const y = await this.pickCard(p, 'discard', p.hand, 'prompt.q.discard1', { c: m.card.power.name }, 'Choose a card from your hand to discard.', { unique: false, ai: (z) => (z.kind === 'energy' ? 1 : 0) }); if (y) p.discard.push(this.takeFromHand(p, y)); }
        this.plog(p, 'log.t.drewN', { n: this.draw(p, 1) });
        return;
      }
      if (act.overvolt) {
        const m = act.target, power = m.card.power;
        p.flags.powers[m.id] = true;
        this.plog(p, 'log.ability', { m: m.name, pw: power.name });
        await this.attachFromDiscard(p, this.allMons(p).filter((x) => x.card.type === 'Lightning'), 3, basicEnergy, power.name, { upTo: true, instant: true });
        m.damage = Math.max(m.damage, m.maxHp);
        await this.handleKOs(p);
        return;
      }
      if (act.cursedBlast) {
        const m = act.target, o = this.opp(p), power = m.card.power;
        p.flags.powers[m.id] = true;
        this.plog(p, 'log.ability', { m: m.name, pw: power.name });
        const n = 10 * (power.counters || 5);
        const t = await this.pickMon(p, 'snipe', this.allMons(o).filter((x) => !this.abilityImmune(x)), 'prompt.q.counters', { c: power.name, n: n / 10 }, "Put damage counters on which of the opponent's Pokémon?", (x) => (x.hpLeft <= n ? 80 + (x.card.prizes || 1) * 10 : 0) - x.hpLeft / 10);
        if (t) { await this.spread(m, [[t, n]], { counters: true }); this.log('log.counters', { n: n / 10, list: t.name }, 'dmg'); }
        m.damage = Math.max(m.damage, m.maxHp);
        await this.handleKOs(p);
        return;
      }
      if (act.rocketBrain) {
        const m = act.target, pw = m.card.power.name;
        const from = await this.pickMon(p, 'heal', this.allMons(p).filter((x) => x.damage && x.name.startsWith("Team Rocket's")), 'prompt.q.moveCountersFrom', { c: pw }, 'Move 1 damage counter from which Team Rocket\'s PokAcmon?', (x) => x.damage);
        const to = from && (await this.pickMon(p, 'heal', this.allMons(p).filter((x) => x !== from), 'prompt.q.moveCountersTo', { c: pw }, 'Put it on which of your PokAcmon?', (x) => x.hpLeft));
        if (from && to) { from.damage -= 10; to.damage += 10; this.plog(p, 'log.ability', { m: m.name, pw }); this.log('log.counters', { n: 1, list: to.name }, 'dmg'); }
        return;
      }
      if (act.fossilDiscard) {
        const m = act.target;
        p.discard.push(...this.removeFromPlay(p, m));
        this.plog(p, 'log.fossilDiscarded', { m: m.name });
        await this.refillActive();
        return;
      }
      if (act.pkind === 'excitedDive') {
        const c = act.card;
        p.flags['dive' + c.uid] = true;
        this.plog(p, 'log.ability', { m: c.name, pw: c.power.name });
        this.hooks.onBench?.({ p: p.idx, card: c });
        p.bench.push(new Mon(this.takeFromHand(p, c), this.turn));
        this.plog(p, 'log.bench', { c: C(c) });
        return;
      }
      const m = act.target, o = this.opp(p);
      const power = act.vstar ? m.effTools.find((x) => x.card.power?.vstar).card.power : m.card.power;
      p.flags.powers[m.id] = true;
      this.plog(p, 'log.ability', { m: m.name, pw: power.name });
      this.learn('ability');
      const pickHand = (text, ok, ai) => this.pickCard(p, 'discard', p.hand.filter(ok), text, { c: power.name }, 'Choose a card from your hand.', { unique: false, ai });
      const attachFromHand = async (type, targets) => {
        const en = await pickHand('prompt.q.energyFromHand', (x) => basicEnergy(x) && (!type || x.energyType === type), () => 1);
        const t = await this.pickMon(p, 'attachTo', targets, 'prompt.q.attachTo', { c: power.name, instant: true }, `Attach ${en.name} to which Pokémon?`, (x) => (x === p.active ? 2 : 0) + (x.card.attacks.some((a) => a.cost.includes(en.energyType)) ? 2 : 0) - (x.energyTypes.length > 4 ? 3 : 0));
        await this.hooks.onAttach?.({ p: p.idx, mon: t.id, card: en });
        t.energy.push(this.takeFromHand(p, en));
        this.plog(p, 'log.energy', { c: C(en), m: t.name });
        await this.oldCemetery(t);
        return t;
      };
      const anyCard = async (kind) => {
        const x = await this.pickCard(p, 'search', p.deck, 'prompt.q.searchAny', { c: power.name }, 'Choose any card from your deck to put into your hand.', { ai: (y) => (y.tkind === 'rareCandy' ? 5 : y.ttype === 'supporter' ? 4 : y.kind === 'pokemon' && y.stage > 0 ? 3 : 1) });
        if (x) { p.hand.push(this.searchDeck(p, x)); this.plog(p, 'log.t.got', { c: power.name, got: this.secret(p, C(x)) }); }
      };
      switch (act.pkind) {
        case 'rumblingEngine': case 'concealedCards': case 'refinement': {
          const ok = act.pkind === 'refinement' ? () => true : basicEnergy;
          const d = await pickHand('prompt.q.discard1', ok, (x) => (x.kind === 'energy' ? 1 : 0));
          if (d) p.discard.push(this.takeFromHand(p, d));
          const n = act.pkind === 'rumblingEngine' ? Math.max(0, 6 - p.hand.length) : 2;
          this.plog(p, 'log.t.drewN', { n: this.draw(p, n) });
          break;
        }
        case 'energyCarnival': await attachFromHand(null, this.allMons(p)); break;
        case 'superCold': await attachFromHand('Water', this.allMons(p)); p.flags.powers[m.id] = false; break;
        case 'infernoFandango': await attachFromHand('Fire', this.allMons(p)); p.flags.powers[m.id] = false; break;
        case 'electricStreamer': await attachFromHand('Lightning', this.allMons(p).filter((x) => x.name.startsWith("Iono's"))); p.flags.powers[m.id] = false; break;
        case 'flashingDraw': { const en = m.energy.find((y) => basicEnergy(y) && y.energyType === 'Lightning'); p.discard.push(...m.energy.splice(m.energy.indexOf(en), 1)); this.plog(p, 'log.t.drewN', { n: this.draw(p, Math.max(0, 6 - p.hand.length)) }); break; }
        case 'nighttimeManeuvers': { // Crobat (MEP): a card from the deck goes on top after the shuffle
          const x = await this.pickCard(p, 'search', p.deck, 'prompt.q.searchAny', { c: power.name }, 'Choose a card to put on top of your deck.', { ai: (y) => (y.ttype === 'supporter' ? 4 : y.kind === 'pokemon' && y.stage > 0 ? 3 : 1) });
          if (x) { p.deck.splice(p.deck.indexOf(x), 1); this.shuffleDeck(p); p.deck.push(x); this.plog(p, 'log.smoothOver', { c: power.name }); }
          break;
        }
        case 'energizingPresent': { // Delibird (DLR): an Energy from the top 6 into the hand, the rest to the bottom
          const top = p.deck.splice(-6).reverse();
          const x = await this.pickCard(p, 'search', top.filter((y) => y.kind === 'energy'), 'prompt.q.searchEnergy', { c: power.name }, 'Choose an Energy card to put into your hand.', { of: 1, look: top, none: true, unique: false, ai: () => 1 });
          if (x) { top.splice(top.indexOf(x), 1); p.hand.push(x); this.plog(p, 'log.t.got', { c: power.name, got: C(x) }); }
          shuffle(top); p.deck.unshift(...top);
          break;
        }
        case 'fermentedJuice': { // Shuckle (MEG): heal 30 damage from 1 of your Pok\u00e9mon
          const t = await this.pickMon(p, 'heal', this.allMons(p).filter((x) => x.damage), 'prompt.q.healWhich', { c: power.name, n: 30 }, 'Heal 30 damage from which Pok\u00e9mon?', (x) => x.damage);
          if (t) await this.heal(t, 30);
          break;
        }
        case 'beatScales': { // Kommo-o (DLR): Basic Energy from the top 6 onto your Dragon Pok\u00e9mon
          const top = p.deck.splice(-6);
          const dragons = this.allMons(p).filter((x) => x.card.type === 'Dragon');
          for (;;) {
            const en = await this.pickCard(p, 'search', top.filter(basicEnergy), 'prompt.q.searchEnergy', { c: power.name }, 'Choose an Energy card to attach (or none to stop).', { of: top.filter(basicEnergy).length, look: top, none: true, unique: false, ai: () => 1 });
            if (!en) break;
            const t = await this.pickMon(p, 'attachTo', dragons, 'prompt.q.attachTo', { c: power.name }, `Attach ${en.name} to which Pok\u00e9mon?`, (x) => (x.card.attacks.some((y) => y.cost.includes(en.energyType)) ? 2 : 0) + (x === p.active ? 1 : 0) - x.energy.length * 0.2);
            await this.hooks.onAttach?.({ p: p.idx, mon: t.id, card: en });
            t.energy.push(...top.splice(top.indexOf(en), 1));
            this.plog(p, 'log.energy', { c: C(en), m: t.name });
          }
          p.deck.push(...top); this.shuffleDeck(p);
          break;
        }
        case 'maternalCall': { // Nidoqueen (DLR): heads, a Benched opposing Pok\u00e9mon comes in
          if (!(await this.flip('power', { pw: power.name }, [{ key: 'coin.o.lure', params: {} }, { key: 'coin.o.nothing', params: {} }]))) break;
          const t = await this.pickMon(p, 'lure', o.bench, 'prompt.lure.text', {}, "Pull which of the opponent's Benched Pok\u00e9mon into the Active Spot?", (x) => -x.hpLeft / 10 + (x.card.prizes ? 40 : 0));
          if (t) { this.swapActive(o, t); this.log('log.lure', { m: t.name }); }
          break;
        }
        case 'captivatingInvitation': { // Florges: heads, a Benched opposing Pokémon comes in Confused
          if (!(await this.flip('power', { pw: power.name }, [{ key: 'coin.o.lure', params: {} }, { key: 'coin.o.nothing', params: {} }]))) break;
          const t = await this.pickMon(p, 'lure', o.bench, 'prompt.lure.text', {}, "Pull which of the opponent's Benched Pokémon into the Active Spot?", (x) => -x.hpLeft / 10 + (x.card.prizes ? 40 : 0));
          if (t) { this.swapActive(o, t); this.log('log.lure', { m: t.name }); if (!this.abilityImmune(o.active)) this.applyStatus(o.active, 'confused'); }
          break;
        }
        case 'pyroDance': // Infernape: a basic Fire, a basic Fighting, or one of each from the hand
          for (const ty of ['Fire', 'Fighting']) if (p.hand.some((x) => basicEnergy(x) && x.energyType === ty)) await attachFromHand(ty, this.allMons(p));
          break;
        case 'selectiveSlime': { // Cradily: heads, a Special Condition of your choice on the opponent's Active Pokémon
          if (!(await this.flip('power', { pw: power.name }, [{ key: 'coin.o.slime', params: {} }, { key: 'coin.o.nothing', params: {} }]))) break;
          const has = o.active.status;
          const opts = ['burned', 'confused', 'poisoned'];
          const id = await this.pick(p, 'status', 'prompt.gen.title', 'prompt.q.selectiveSlime', opts.map((s) => ({ id: s, label: { key: 'st.' + s }, en: s, ai: has[s] ? 0 : s === 'confused' && (has.asleep || has.paralyzed) ? 0 : s === 'poisoned' ? 3 : s === 'burned' ? 2 : 1 })), { params: { c: power.name }, en: 'Which Special Condition?' });
          if (!this.abilityImmune(o.active)) this.applyStatus(o.active, id || 'poisoned');
          break;
        }
        case 'runAwayDraw': { // Dudunsparce: draw 3, then this Pokémon and its cards go into the deck
          const n = this.draw(p, 3);
          this.plog(p, 'log.t.drewN', { n });
          if (n) { p.deck.push(...this.removeFromPlay(p, m)); this.shuffleDeck(p); this.plog(p, 'log.s.fuchsia', { m: m.name, c: power.name }); await this.refillActive(); }
          break;
        }
        case 'fanCall': { // Fan Rotom: up to 3 Colorless Pokémon with 100 HP or less into the hand
          p.flags.fanCall = true;
          let n = 0;
          for (let k = 0; k < 3; k++) {
            const x = await this.pickCard(p, 'search', p.deck.filter((y) => y.kind === 'pokemon' && y.type === 'Colorless' && y.hp <= 100), 'prompt.q.searchPokemon', { c: power.name }, 'Choose a Colorless Pokémon with 100 HP or less.', { of: 3, none: k > 0, ai: (y) => y.stage * 2 + 1 });
            if (!x) break;
            p.hand.push(this.searchDeck(p, x)); n++;
          }
          this.shuffleDeck(p);
          if (n) this.plog(p, 'log.t.drewN', { n });
          break;
        }
        case 'adrenaBrain': { // Munkidori: up to 3 damage counters from 1 of your Pokémon to 1 of the opponent's
          const from = await this.pickMon(p, 'heal', this.allMons(p).filter((x) => x.damage), 'prompt.q.adrenaFrom', { c: power.name }, 'Move damage counters from which of your Pokémon?', (x) => x.damage);
          if (!from) break;
          const to = await this.pickMon(p, 'snipe', this.allMons(o), 'prompt.q.adrenaTo', { c: power.name }, "Move them to which of the opponent's Pokémon?", (x) => (x.hpLeft <= 30 ? 50 : 0) + (x.card.prizes || 1) * 5);
          const n = Math.min(30, from.damage);
          from.damage -= n; to.damage += n;
          this.log('log.movedCounters', { n: n / 10, from: from.name, to: to.name }, 'dmg');
          break;
        }
        case 'ripeningCharge': { const t = await attachFromHand('Grass', this.allMons(p)); if (t?.damage) await this.heal(t, 30); break; } // Hydrapple ex
        case 'tealDance': await attachFromHand('Grass', [m]); this.plog(p, 'log.t.drewN', { n: this.draw(p, 1) }); break; // Teal Mask Ogerpon ex
        case 'clairvoyantSense': await attachFromHand('Psychic', p.bench); this.plog(p, 'log.t.drewN', { n: this.draw(p, 2) }); break;
        case 'tandemUnit':
          for (let k = 0; k < 2 && p.bench.length < this.benchMax(p); k++) {
            const x = await this.pickCard(p, 'search', p.deck.filter((y) => isBasic(y) && y.type === 'Lightning'), 'prompt.q.callFamily', { c: power.name }, 'Choose a Basic Lightning Pokémon to put onto your Bench.', { of: 2, none: true, ai: (y) => y.hp });
            if (!x) break;
            p.bench.push(new Mon(this.searchDeck(p, x), this.turn));
            this.plog(p, 'log.bench', { c: C(x) });
          }
          this.shuffleDeck(p);
          break;
        case 'psychicEmbrace': {
          const en = p.discard.findLast((x) => basicEnergy(x) && x.energyType === 'Psychic');
          const t = await this.pickMon(p, 'attachTo', this.allMons(p).filter((x) => x.card.type === 'Psychic' && x.hpLeft > 20), 'prompt.q.attachTo', { c: power.name, instant: true }, 'Attach a Psychic Energy from your discard pile to which Psychic Pokémon (it takes 2 damage counters)?', (x) => (x.card.name.includes('Gardevoir') ? 3 : 0) + (x === p.active ? 2 : 0) + x.hpLeft / 100);
          await this.hooks.onAttach?.({ p: p.idx, mon: t.id, card: en });
          t.energy.push(this.pullFromDiscard(p, en));
          await this.spread(m, [[t, 20]], { counters: true });
          this.log('log.counters', { n: 2, list: t.name }, 'dmg');
          p.flags.powers[m.id] = false; // as often as you like
          break;
        }
        case 'chargingUp': await this.attachFromDiscard(p, [m], 1, basicEnergy, power.name); break;
        case 'quickSearch': p.flags.quickSearch = true; await anyCard(); break;
        case 'starAlchemy': p.vstarUsed = true; await anyCard(); break;
        case 'restart': this.plog(p, 'log.t.drewN', { n: this.draw(p, Math.max(0, 3 - p.hand.length)) }); break;
        case 'solarTransfer': {
          p.flags.powers[m.id] = false; // as often as you like (capped at 10 a turn so a bot can't loop)
          const g = (en) => basicEnergy(en) && en.energyType === 'Grass';
          const ctl = this.controllers[p.idx];
          if (ctl.energyStage) {
            // A player's screen: drag Grass Energy between your Pokémon, as many moves as you like, then Confirm.
            const used = p.flags.solar?.[m.id] || 0, left = Math.max(1, 10 - used);
            const srcs = this.allMons(p).filter((x) => x.energy.some(g));
            const ans = (await ctl.energyStage(this, p, { mode: 'move', title: power.name, text: 'prompt.es.moveAny', params: { t: { $type: 'Grass' } },
              sources: srcs, targets: this.allMons(p), energy: srcs.flatMap((x) => x.energy.filter(g)), max: left })) || [];
            let n = 0;
            for (const { uid, to } of ans.slice(0, left)) {
              const from = this.allMons(p).find((x) => x.energy.some((c) => String(c.uid) === String(uid)));
              const dest = this.allMons(p).find((x) => String(x.id) === String(to));
              const i = from ? from.energy.findIndex((c) => String(c.uid) === String(uid)) : -1;
              if (!from || !dest || from === dest || i < 0 || !g(from.energy[i])) continue;
              dest.energy.push(...from.energy.splice(i, 1));
              n++;
              this.log('log.energyMoved', { a: from.name, b: dest.name, t: { $type: 'Grass' } });
            }
            (p.flags.solar ||= {})[m.id] = used + Math.max(1, n);
            break;
          }
          (p.flags.solar ||= {})[m.id] = (p.flags.solar[m.id] || 0) + 1;
          const from = await this.pickMon(p, 'chargeFrom', this.allMons(p).filter((x) => x.energy.some(g)), 'prompt.q.moveFrom', { c: power.name }, 'Move a basic Grass Energy away from which PokAcmon?', (x) => (x === p.active ? -1 : 1));
          const to = await this.pickMon(p, 'sabrinaTo', this.allMons(p).filter((x) => x !== from), 'prompt.q.moveTo', { c: power.name }, 'Move it onto which PokAcmon?', (x) => (x === p.active ? 5 : 0));
          if (!from || !to) break;
          to.energy.push(...from.energy.splice(from.energy.findIndex(g), 1));
          this.log('log.energyMoved', { a: from.name, b: to.name, t: { $type: 'Grass' } });
          break;
        }
        case 'reconstitute': {
          for (let k = 0; k < 2; k++) { const y = await pickHand('prompt.q.discard1', () => true, (z) => (z.kind === 'energy' ? 1 : 0)); if (y) p.discard.push(this.takeFromHand(p, y)); }
          this.plog(p, 'log.t.drewN', { n: this.draw(p, 1) });
          break;
        }
        case 'generatorsTouch': await this.attachFromDiscard(p, this.allMons(p), 1, (x) => basicEnergy(x) && x.energyType === 'Lightning', power.name); break;
        case 'seethingSpirit': await this.attachFromDiscard(p, this.allMons(p), 1, basicEnergy, power.name); break;
        case 'scaldingSteam': this.applyStatus(o.active, m.card.power?.status || 'burned'); break; // Calming Light: Asleep
        case 'acidTrap': { const oo = this.opp(p); this.applyStatus(oo.active, 'poisoned'); this.applyStatus(oo.active, 'burned'); break; }
        case 'championsCall': {
          const x = await this.pickCard(p, 'search', p.deck.filter((y) => y.kind === 'pokemon' && y.name.startsWith("Cynthia's")), 'prompt.q.searchPokemon', { c: power.name }, "Choose a Cynthia's PokAcmon.", { ai: (y) => y.stage + (y.prizes || 0) });
          if (x) { p.hand.push(this.searchDeck(p, x)); this.plog(p, 'log.t.got', { c: power.name, got: C(x) }); }
          this.shuffleDeck(p);
          break;
        }
        case 'goldenFlame': {
          const t = await this.pickMon(p, 'attachTo', p.bench.filter((x) => x.name.startsWith("Ethan's")), 'prompt.q.attachTo', { c: power.name }, "Attach Fire Energy to which Benched Ethan's PokAcmon?", (x) => x.card.attacks.length - x.energy.length * 0.3);
          for (let k = 0; k < 2 && t; k++) {
            const en = await this.pickCard(p, 'discard', p.hand.filter((y) => basicEnergy(y) && y.energyType === 'Fire'), 'prompt.q.energyFromHand', { c: power.name }, `You may attach a basic Fire Energy from your hand to ${t.name}.`, { of: 2, none: k > 0, unique: false, ai: () => 1 });
            if (!en) break;
            await this.attachHandCard(p, en, t);
          }
          break;
        }
        case 'bondedJourney': { const x = p.deck.find((y) => y.name === "Ethan's Adventure"); if (x) { p.hand.push(this.searchDeck(p, x)); this.plog(p, 'log.t.got', { c: power.name, got: C(x) }); } this.shuffleDeck(p); break; }
        case 'lookForPrey': { // Mandibuzz: a Basic PokAcmon with 70 HP or less from the opponent's hand onto their Bench
          this.plog(p, 'log.t.sawHand', { list: o.hand.map((x) => x.name).join(', ') || '-', c: power.name });
          const x = await this.pickCard(p, 'search', o.hand.filter((y) => isBasic(y) && y.hp <= 70), 'prompt.q.darkInvitation', { c: power.name }, "Choose a Basic PokAcmon (70 HP or less) from the opponent's hand to put onto their Bench.", { look: o.hand, unique: false, ai: (y) => -y.hp });
          if (x) { o.hand.splice(o.hand.indexOf(x), 1); o.bench.push(new Mon(x, this.turn)); this.plog(o, 'log.bench', { c: C(x) }); }
          break;
        }
        case 'distortedFuture': this.shuffleHandIn(o); this.plog(o, 'log.t.newHand', { n: this.draw(o, 3) }); break;
        case 'beckoningTail': { // Meowstic (SSP): discard a Chill Teaser Toy, then gust
          const toy = p.hand.find((x) => x.name === 'Chill Teaser Toy'); if (!toy) break;
          p.discard.push(this.takeFromHand(p, toy));
          const t = await this.pickMon(p, 'snipe', o.bench.filter((b) => !this.poncho(b)), 'prompt.q.beckoningTail', { c: power.name }, "Switch in which of the opponent's Benched Pokémon?", (x) => (x.hpLeft <= 100 ? 50 : 0) + (x.card.prizes || 1) * 10 - x.hpLeft / 10);
          if (t) { this.swapActive(o, t); this.plog(o, 'log.t.switched', { m: o.active.name }); }
          break;
        }
        case 'ancientWing': {
          const t = await this.pickMon(p, 'snipe', this.allMons(o).filter((x) => x.stack.length > 1 && !this.abilityImmune(x)), 'prompt.q.devolveWhich', { c: power.name }, "Devolve which of the opponent's PokAcmon?", (x) => x.card.stage * 10 + (x.card.prizes || 1) * 5);
          if (t) { const top = t.stack.pop(); o.hand.push(top); t.status = {}; this.log('log.devolved', { m: top.name, to: t.name }, 'status'); }
          break;
        }
        case 'healingLeaves': await this.heal(p.active, 20); break;
        case 'lethargicCharge': { // Larry's Komala: an Energy card from the hand to the Active Larry's Pokémon
          const t = p.active;
          const en = await this.pickCard(p, 'search', p.hand.filter((x) => x.kind === 'energy'), 'prompt.q.energyFromHand', { c: power.name }, `Attach which Energy card to ${t.name}?`, { unique: false, ai: (x) => (t.card.attacks.some((a) => a.cost.includes(x.energyType)) ? 2 : 1) });
          if (en) { await this.hooks.onAttach?.({ p: p.idx, mon: t.id, card: en }); t.energy.push(this.takeFromHand(p, en)); this.plog(p, 'log.energy', { c: C(en), m: t.name }); await this.oldCemetery(t); }
          break;
        }
        case 'evolutionaryGuidance': { // Dragonair: an Evolution Pokémon from the deck into the hand
          const x = await this.pickCard(p, 'search', p.deck.filter((y) => y.kind === 'pokemon' && y.stage > 0), 'prompt.q.searchPokemon', { c: power.name }, 'Choose an Evolution Pokémon from your deck.', { ai: (y) => (this.allMons(p).some((z) => z.name === y.evolvesFrom) ? 5 : 0) + (y.prizes ? 4 : 0) });
          if (x) { p.hand.push(this.searchDeck(p, x)); this.plog(p, 'log.t.got', { c: power.name, got: C(x) }); }
          this.shuffleDeck(p);
          break;
        }
        case 'mammothHauler': { // Mamoswine ex: a Pokémon from the deck into the hand
          const x = await this.pickCard(p, 'search', p.deck.filter((y) => y.kind === 'pokemon'), 'prompt.q.searchPokemon', { c: power.name }, 'Choose a Pokémon from your deck.', { ai: (y) => (y.stage > 0 ? 5 : 0) + (y.prizes ? 4 : 0) });
          if (x) { p.hand.push(this.searchDeck(p, x)); this.plog(p, 'log.t.got', { c: power.name, got: C(x) }); }
          this.shuffleDeck(p);
          break;
        }
        case 'teleporter': { // Abra (TWM): from the Active Spot into the deck; then a new Active
          p.deck.push(...this.removeFromPlay(p, m)); this.shuffleDeck(p); this.plog(p, 'log.shuffledSelf', { m: m.name });
          await this.refillActive();
          break;
        }
        case 'snackSeek': { // Morpeko (TWM): look at the top card; you may discard it
          const top = p.deck.at(-1); if (!top) break;
          this.plog(p, 'log.t.sawHand', { list: this.secret(p, top.name), c: power.name });
          const x = await this.pickCard(p, 'discard', [top], 'prompt.q.discardTop', { c: power.name }, 'You may discard the top card of your deck.', { none: true, look: [top], ai: (y) => (y.kind === 'energy' ? 0 : -1) });
          if (x) { p.discard.push(p.deck.pop()); this.plog(p, 'log.milledCard', { c: C(x) }); }
          break;
        }
        case 'alluringLight': this.plog(p, 'log.t.drewN', { n: this.draw(p, 1) }); this.plog(o, 'log.t.drewN', { n: this.draw(o, 1) }); break; // Chandelure (TWM)
        case 'boomBoomGroove': { // Thwackey (TWM): any card from the deck
          const x = await this.pickCard(p, 'search', p.deck, 'prompt.q.searchAny', { c: power.name }, 'Choose a card from your deck.', { ai: (y) => (y.ttype === 'supporter' ? 3 : y.kind === 'pokemon' && y.stage > 0 ? 2 : 1) });
          if (x) { p.hand.push(this.searchDeck(p, x)); this.plog(p, 'log.tookCard', { c: power.name, got: this.secret(p, C(x)) }); }
          this.shuffleDeck(p); break;
        }
        case 'shadowyEnvoy': this.plog(p, 'log.t.drewN', { n: this.draw(p, Math.max(0, 8 - p.hand.length)) }); break; // Crobat (SFA)
        case 'tranquilFlower': { // Venusaur ex (SCR): heal 60 damage from 1 of your Pokémon
          const t = await this.pickMon(p, 'heal', this.allMons(p).filter((x) => x.damage), 'prompt.q.healWhich', { c: power.name, n: 60 }, 'Heal 60 damage from which Pokémon?', (x) => x.damage);
          if (t) await this.heal(t, 60);
          break;
        }
        case 'confectionaryGift': { // Alcremie ex: heal 30 damage from 1 of your Pokémon
          const t = await this.pickMon(p, 'heal', this.allMons(p).filter((x) => x.damage), 'prompt.q.healWhich', { c: power.name, n: 30 }, 'Heal 30 damage from which Pokémon?', (x) => x.damage);
          if (t) await this.heal(t, 30);
          break;
        }
        case 'metallicSignal': {
          let n = 0;
          for (let k = 0; k < 2; k++) {
            const x = await this.pickCard(p, 'search', p.deck.filter((y) => y.kind === 'pokemon' && y.stage > 0 && y.type === 'Metal'), 'prompt.q.searchPokemon', { c: power.name }, 'Choose an Evolution Metal PokAcmon.', { of: 2, none: k > 0, ai: (y) => y.stage });
            if (!x) break;
            p.hand.push(this.searchDeck(p, x)); n++;
          }
          this.shuffleDeck(p);
          this.plog(p, 'log.t.drewN', { n });
          break;
        }
        case 'gentleFin': {
          const x = await this.pickCard(p, 'search', p.discard.filter((y) => isBasic(y) && y.hp <= 70), 'prompt.q.fromDiscard', { c: power.name }, 'Choose a Basic PokAcmon with 70 HP or less from your discard pile.', { ai: (y) => y.hp });
          if (x) { p.bench.push(new Mon(this.pullFromDiscard(p, x), this.turn)); this.plog(p, 'log.bench', { c: C(x) }); }
          break;
        }
        case 'skyTransport': {
          const t = await this.pickMon(p, 'promote', p.bench, 'prompt.q.switchSelf', { c: power.name }, 'Choose which Benched PokAcmon becomes Active.', (x) => x.hpLeft / 10 + x.energy.length * 5);
          this.swapActive(p, t);
          this.plog(p, 'log.t.switched', { m: p.active.name });
          await this.becameActive(p);
          break;
        }
        case 'stoneArms': await attachFromHand('Fighting', this.allMons(p).filter((x) => x.card.type === 'Fighting')); break;
        case 'excitedTurbo': {
          p.flags.powers[m.id] = false; // as often as you like
          await attachFromHand('Fire', p.bench.filter((x) => x.card.type === 'Fire'));
          break;
        }
        case 'runErrand': p.flags.runErrand = true; this.plog(p, 'log.t.drewN', { n: this.draw(p, 2) }); break;
        case 'deepSeaDraw': {
          this.plog(p, 'log.t.drewN', { n: this.draw(p, 1) });
          const x = await this.pickCard(p, 'discard', p.hand, 'prompt.q.deepSeaBottom', { c: power.name }, 'You may put a card from your hand on the bottom of your deck.', { none: true, unique: false, ai: () => -2 });
          if (x) { p.deck.unshift(this.takeFromHand(p, x)); this.plog(p, 'log.toBottom', { n: 1 }); }
          break;
        }
        case 'oceanicGain': await this.heal(m, 50); break;
        case 'unitySquad': // Falinks: a Basic Fighting Energy from the deck onto each Benched Falinks
          for (const t of p.bench.filter((x) => x.name.includes('Falinks'))) { const en = p.deck.find((x) => basicEnergy(x) && x.energyType === 'Fighting'); if (!en) break; await this.hooks.onAttach?.({ p: p.idx, mon: t.id, card: en }); t.energy.push(this.searchDeck(p, en)); this.plog(p, 'log.energy', { c: C(en), m: t.name }); }
          shuffle(p.deck); break;
        case 'aerialDraw': this.plog(p, 'log.t.drewN', { n: this.draw(p, 1) }); break;
        case 'buddyBoost': { // Magmortar (DLR): a Basic Fire and/or a Basic Lightning Energy from the hand to Electivire / Magmortar
          const targets = this.allMons(p).filter((x) => x.name === 'Electivire' || x.name === 'Magmortar');
          for (const ty of ['Fire', 'Lightning']) {
            const en = await this.pickCard(p, 'discard', p.hand.filter((x) => basicEnergy(x) && x.energyType === ty), 'prompt.q.energyFromHand', { c: power.name }, `Attach a Basic ${ty} Energy from your hand?`, { none: true, unique: false, ai: () => 1 });
            if (!en) continue;
            const t = await this.pickMon(p, 'attachTo', targets, 'prompt.q.attachTo', { c: power.name }, `Attach ${en.name} to which Pokémon?`, (x) => (x === p.active ? 2 : 0) + (x.card.type === ty ? 1 : 0));
            if (t) await this.attachHandCard(p, en, t);
          }
          break;
        }
        case 'torrentialWhirlpool': { // Samurott (WHT): switch your Active, then the opponent switches theirs out
          const mine = await this.pickMon(p, 'promote', p.bench, 'prompt.q.switchSelf', { c: power.name }, 'Switch your Active Pok\u00e9mon with which Benched Pok\u00e9mon?', (x) => x.energy.length * 10 + x.hpLeft / 10);
          if (!mine) break;
          this.swapActive(p, mine); this.plog(p, 'log.t.switched', { m: mine.name }); await this.becameActive(p);
          const oo = this.opp(p), d = oo.active;
          if (d && oo.bench.length) {
            const t = await this.pickMon(oo, 'whirlwind', oo.bench, 'prompt.whirlwind.text', {}, 'Your Active Pok\u00e9mon is switched out: choose which Benched Pok\u00e9mon becomes Active.', (x) => x.hpLeft / 10);
            if (t) { this.swapActive(oo, t); this.log('log.whirlwind', { m: d.name, to: t.name }); }
          }
          break;
        }
        case 'cursedBlast': { // Dusclops / Dusknoir (PRE): damage counters on 1 of the opponent's Pokémon, then this Pokémon is Knocked Out
          const n = 10 * (m.card.power.counters || 5);
          const t = await this.pickMon(p, 'snipe', this.allMons(o).filter((x) => !this.abilityImmune(x)), 'prompt.q.counters', { c: power.name, n: n / 10 }, "Put damage counters on which of the opponent's Pokémon?", (x) => (x.hpLeft <= n ? 80 + (x.card.prizes || 1) * 10 : 0) - x.hpLeft / 10);
          if (t) { await this.spread(m, [[t, n]], { counters: true }); this.log('log.counters', { n: n / 10, list: t.name }, 'dmg'); }
          m.damage = Math.max(m.damage, m.maxHp);
          await this.handleKOs(p);
          break;
        }
        case 'flusteredLeap': { // Misty's Psyduck (DRI): bottom card discarded, this Pokémon goes on top of the deck
          const bottom = p.deck.shift(); if (!bottom) break;
          p.discard.push(bottom); this.plog(p, 'log.milledCard', { c: C(bottom) });
          const tools = m.tools.map((x) => x.card), energy = [...m.energy], stack = [...m.stack];
          this.removeFromPlay(p, m);
          const top = stack.pop();
          p.discard.push(...stack, ...energy, ...tools);
          p.deck.push(top);
          this.plog(p, 'log.t.onTop', { m: top.name });
          break;
        }
        case 'slipperyOil': { // Arboliva: the opponent picks their new Active
          const oo = this.opp(p), d = oo.active;
          const t = await this.pickMon(oo, 'whirlwind', oo.bench, 'prompt.whirlwind.text', {}, 'Your Active Pokémon is switched out: choose which Benched Pokémon becomes Active.', (x) => x.hpLeft / 10);
          if (t) { this.swapActive(oo, t); this.log('log.whirlwind', { m: d.name, to: t.name }); }
          break;
        }
        case 'bigBonus': this.plog(p, 'log.t.drewN', { n: this.draw(p, 2) }); break;
        case 'waveSeeker':
        case 'callABuddy': {
          const x = await this.pickCard(p, 'search', p.deck.filter((y) => y.ttype === 'supporter'), 'prompt.q.searchAny', { c: power.name }, 'Choose a Supporter card from your deck.', { ai: () => 1 });
          if (x) { p.hand.push(this.searchDeck(p, x)); this.plog(p, 'log.t.got', { c: power.name, got: C(x) }); }
          this.shuffleDeck(p);
          break;
        }
        case 'washOut': { // Dewgong: a Water Energy from a Benched Pokémon to the Active, as often as you like
          p.flags.powers[m.id] = false;
          const from = await this.pickMon(p, 'discardFrom', p.bench.filter((x) => x.energy.some((en) => en.energyType === 'Water')), 'prompt.q.moveFrom', { c: power.name }, 'Move a Water Energy from which Benched Pokémon?', (x) => x.energy.length);
          const en = from && from.energy.find((e) => e.energyType === 'Water');
          if (en) { p.active.energy.push(...from.energy.splice(from.energy.indexOf(en), 1)); this.log('log.energyMoved', { a: from.name, b: p.active.name, t: { $type: 'Water' } }); }
          break;
        }
        case 'bubbleGathering': { // Azumarill ex: an Energy from another of your Pokémon to this one, as often as you like
          p.flags.powers[m.id] = false;
          const from = await this.pickMon(p, 'discardFrom', this.allMons(p).filter((x) => x !== m && x.energy.length), 'prompt.q.moveFrom', { c: power.name }, 'Move an Energy from which Pokémon?', (x) => (x === p.active ? 0 : 2));
          const en = from && (await this.pickCard(p, 'discard', from.energy, 'prompt.q.energyFromHand', { c: power.name }, 'Which Energy?', { unique: false, ai: () => 1 }));
          if (en) { m.energy.push(...from.energy.splice(from.energy.indexOf(en), 1)); this.log('log.energyMoved', { a: from.name, b: m.name, t: { $type: en.energyType } }); }
          break;
        }
        case 'destructiveHeadbutting': { // Rampardos ex: heads, discard an Energy from the opponent's Active
          const o = this.opp(p), t = o.active;
          if (!t?.energy.length || !(await this.flip('power', { pw: power.name }, [{ key: 'coin.o.removeEnergy', params: {} }, { key: 'coin.o.nothing', params: {} }]))) break;
          const en = await this.pickCard(p, 'discard', t.energy, 'prompt.q.chillToy', { c: power.name }, `Discard which Energy from ${t.name}?`, { unique: false, ai: (x) => (x.special ? 2 : 1) });
          if (en) { o.discard.push(...t.energy.splice(t.energy.indexOf(en), 1)); this.log('log.energyRemoved', { m: t.name, c: C(en) }); }
          break;
        }
        case 'boisterousWind': { // Dustox: heads, an Energy from the opponent's Active into their hand
          const o = this.opp(p), t = o.active;
          if (!t?.energy.length || !(await this.flip('power', { pw: power.name }, [{ key: 'coin.o.removeEnergy', params: {} }, { key: 'coin.o.nothing', params: {} }]))) break;
          const en = await this.pickCard(p, 'discard', t.energy, 'prompt.q.chillToy', { c: power.name }, `Put which Energy from ${t.name} into the opponent's hand?`, { unique: false, ai: (x) => (x.special ? 2 : 1) });
          if (en) { o.hand.push(...t.energy.splice(t.energy.indexOf(en), 1)); this.log('log.energyToHand', { m: t.name, n: 1 }, 'status'); }
          break;
        }
        case 'lovelyFragrance': for (const x of this.allMons(p)) if (x.damage) await this.heal(x, 30); break; // Erika's Vileplume ex
        case 'torrentialHeart': // Feraligatr: 5 damage counters on itself, +120 to the opponent's Active this turn
          m.damage += 50; this.log('log.counters', { n: 5, list: m.name }, 'dmg');
          m.effects.boost = { atk: null, n: 120, expires: this.turn + 1 };
          break;
        case 'industriousIncisors': {
          if (m.card.power?.upTempo) { // Up-Tempo (Quaquaval): put a card from the hand on the bottom of the deck first
            const x = await this.pickCard(p, 'discard', p.hand, 'prompt.q.deepSeaBottom', { c: m.card.power.name }, 'Put a card from your hand on the bottom of your deck.', { unique: false, ai: (y) => (y.kind === 'energy' ? 2 : y.kind === 'pokemon' ? 1 : 0) });
            if (!x) break;
            p.deck.unshift(this.takeFromHand(p, x)); this.plog(p, 'log.toBottom', { n: 1 });
          }
          this.plog(p, 'log.t.drewN', { n: this.draw(p, Math.max(0, 5 - p.hand.length)) }); break;
        }
        case 'flipTheScript': p.flags.flipScript = true; this.plog(p, 'log.t.drewN', { n: this.draw(p, 3) }); break;
        case 'reconDirective': {
          const top = p.deck.splice(-2).reverse();
          const x = (await this.pickCard(p, 'search', top, 'prompt.q.keepOne', { c: power.name }, 'Choose the card to put into your hand; the other goes to the bottom of your deck.', { look: top, unique: false, ai: (y) => (y.kind === 'trainer' ? 2 : 1) })) || top[0];
          p.hand.push(x);
          p.deck.unshift(...top.filter((y) => y !== x));
          this.plog(p, 'log.t.drewN', { n: 1 });
          break;
        }
        case 'attractCustomers': {
          const top = p.deck.slice(-6);
          const x = await this.pickCard(p, 'search', top.filter((y) => y.ttype === 'supporter'), 'prompt.q.searchSupporter', { c: power.name }, 'Choose a Supporter from the top of your deck.', { look: top, none: true, unique: false, ai: () => 1 });
          if (x) { p.deck.splice(p.deck.indexOf(x), 1); p.hand.push(x); this.plog(p, 'log.t.got', { c: power.name, got: C(x) }); }
          this.shuffleDeck(p);
          break;
        }
        case 'shiveryChill': {
          let n = 0;
          for (let k = 0; k < 2; k++) {
            const en = p.deck.find((x) => basicEnergy(x) && x.energyType === 'Water');
            if (!en) break;
            p.hand.push(p.deck.splice(p.deck.indexOf(en), 1)[0]); n++;
          }
          this.shuffleDeck(p);
          this.plog(p, 'log.energiesFound', { n });
          break;
        }
        default: return this.megaUseAbility(p, o, m, act, power, { pickHand });
      }
    },

    // Stadium actions (Artazon, Team Rocket's Factory).
    modernStadiumActions(p, add, lbl) {
      const s = this.stadium?.card;
      if (!s || p.flags.stadiumUsed) return;
      const S = (key, detail, extra = {}) => add('stadium', lbl('s.' + key, { c: C(s) }), `Stadium ${s.name}: ${detail}`, { stadium: key, ...extra });
      if (s.stadium === 'artazon' && p.bench.length < this.benchMax(p) && p.deck.some((x) => isBasic(x) && !ruleBox(x))) S('artazon', 'put a Basic Pokémon without a Rule Box from your deck onto your Bench. Once per turn.');
      if (s.stadium === 'trFactory' && p.flags.trSupporter && p.deck.length) S('trFactory', "draw 2 cards (you played a Team Rocket's Supporter this turn). Once per turn.");
      this.megaStadiumActions(p, S);
    },
    async useModernStadium(p, act) {
      const s = this.stadium.card;
      p.flags.stadiumUsed = true;
      if (act.stadium === 'artazon') {
        const x = await this.pickCard(p, 'search', p.deck.filter((y) => isBasic(y) && !ruleBox(y)), 'prompt.q.callFamily', { c: C(s) }, 'Choose a Basic Pokémon to put onto your Bench.', { ai: (y) => y.hp });
        if (x) { p.bench.push(new Mon(this.searchDeck(p, x), this.turn)); this.plog(p, 'log.bench', { c: C(x) }); }
        else this.shuffleDeck(p);
      }
      if (act.stadium === 'trFactory') this.plog(p, 'log.t.drewN', { n: this.draw(p, 2) });
      return this.megaUseStadium(p, act); // true when the Stadium ends the turn (Jubilife Village)
    },

    // ---------------- Attack effects of modern cards ----------------
    // Choices made before the damage (they add to it).
    async modernPreDamage(p, a, atk, fx) {
      let bonus = 0;
      if (fx.selfCountersTimes) { // Undulating Slice: up to N damage counters on this Pokémon, damage for each
        const k = await this.pickNumber(p, 'drawN', fx.selfCountersTimes.max, 'prompt.q.selfCounters', { c: atk.name }, `How many damage counters do you put on this Pokémon (${fx.selfCountersTimes.n} damage each)?`, (x) => (x * 10 < a.hpLeft ? x : -10));
        if (k) { a.damage += k * 10; this.log('log.counters', { n: k, list: a.name }, 'dmg'); }
        bonus += fx.selfCountersTimes.n * k;
      }
      if (fx.needsOwnTool) { // Reforged Axe: discard all Tools from this Pokémon first; none means the attack does nothing
        if (!a.tools.length) { this.log('log.failed', { atk: atk.name }); return -1e9; }
        p.discard.push(...a.tools.splice(0).map((t) => t.card)); this.log('log.toolsDiscarded', { m: a.name }, 'status');
      }
      if (fx.discardAllTypeSelf) { const out = a.energy.filter((en) => en.energyType === fx.discardAllTypeSelf); if (out.length) { a.energy = a.energy.filter((en) => !out.includes(en)); p.discard.push(...out); this.log('log.discardedAll', { m: a.name, n: out.length }, 'status'); } } // Crimson Blaster
      if (fx.discardAllIfDefEvolved && this.opp(p).active?.card.stage > 0 && a.energy.length) { const n = a.energy.length; p.discard.push(...a.energy.splice(0)); this.log('log.discardedAll', { m: a.name, n }, 'status'); } // Dynamic Blaze
      if (fx.optionalDiscardBonus && a.energy.filter((en) => !fx.optionalDiscardBonus.type || en.energyType === fx.optionalDiscardBonus.type).length >= fx.optionalDiscardBonus.n) { // type: Darkness Brothers
        const id = await this.pick(p, 'yesno', 'prompt.gen.title', 'prompt.q.discardForBonus', [
          { id: 'yes', label: { key: 'opt.yes' }, en: `Discard ${fx.optionalDiscardBonus.n} Energy for +${fx.optionalDiscardBonus.bonus} damage.`, ai: 1 },
          { id: 'no', label: { key: 'opt.no' }, en: 'Keep the Energy.', ai: 0 }], { params: { c: atk.name, n: fx.optionalDiscardBonus.n, b: fx.optionalDiscardBonus.bonus }, en: 'Discard Energy for more damage?' });
        if (id === 'yes') { const t = fx.optionalDiscardBonus.type; for (let k = 0; k < fx.optionalDiscardBonus.n; k++) { const i = t ? a.energy.findLastIndex((en) => en.energyType === t) : a.energy.length - 1; if (i >= 0) p.discard.push(...a.energy.splice(i, 1)); } bonus += fx.optionalDiscardBonus.bonus; }
      }
      if (fx.hailBlade) {
        const fits = (en) => (fx.hailBlade.type ? en.energyType === fx.hailBlade.type : !en.special);
        const all = this.allMons(p).flatMap((m) => m.energy.filter(fits).map((en) => [m, en]));
        const cap = Math.min(all.length, fx.hailBlade.max ?? 99);
        const ctl = this.controllers[p.idx];
        // A player's screen: drag the Energy to discard from your Pokémon into the boxes, then Confirm.
        const staged = cap && ctl.energyStage ? (await ctl.energyStage(this, p, { mode: 'discard', title: atk.name,
          text: fx.hailBlade.type ? 'prompt.es.discardType' : 'prompt.es.discardBasic', params: { t: { $type: fx.hailBlade.type || 'Colorless' }, n: fx.hailBlade.n },
          sources: this.allMons(p).filter((m) => m.energy.some(fits)), energy: all.map(([, en]) => en), max: cap })) || [] : null;
        const n = staged ? 0 : await this.pickNumber(p, 'drawN', cap, fx.hailBlade.type ? 'prompt.q.discardHowMany' : 'prompt.q.discardHowManyBasic', { c: atk.name, t: { $type: fx.hailBlade.type || 'Colorless' } }, `How many ${fx.hailBlade.type || 'Basic'} Energy do you discard (${fx.hailBlade.n} damage each)?`, (k) => k);
        let done = 0;
        for (const id of (staged || []).slice(0, cap)) {
          const m = this.allMons(p).find((x) => x.energy.some((c) => String(c.uid) === String(id) && fits(c)));
          if (!m) continue;
          p.discard.push(...m.energy.splice(m.energy.findIndex((c) => String(c.uid) === String(id)), 1));
          done++;
        }
        // The player picks where each one comes from (the AI takes them from the Bench first, keeping the attacker's).
        for (let k = 0; k < n; k++) {
          const from = this.allMons(p).filter((m) => m.energy.some((en) => (fx.hailBlade.type ? en.energyType === fx.hailBlade.type : !en.special)));
          const m = await this.pickMon(p, 'discardFrom', from, 'prompt.q.discardFromWhich', { c: atk.name, t: { $type: fx.hailBlade.type } }, `Discard a ${fx.hailBlade.type} Energy from which Pokémon?`, (x) => (x === a ? 0 : 2) + x.energy.length / 10);
          if (!m) break;
          const en = m.energy.findLast((y) => (fx.hailBlade.type ? y.energyType === fx.hailBlade.type : !y.special));
          p.discard.push(...m.energy.splice(m.energy.indexOf(en), 1));
        }
        bonus += fx.hailBlade.n * (n + done);
      }
      if (fx.discardBenchEnergyBonus) {
        const all = p.bench.flatMap((m) => m.energy.filter((en) => !fx.discardBenchEnergyBonus.basic || basicEnergy(en)).map((en) => [m, en])); // basic: Flashing Spear (Basic Energy only)
        const n = await this.pickNumber(p, 'drawN', Math.min(fx.discardBenchEnergyBonus.max, all.length), 'prompt.q.discardHowManyBench', { c: atk.name }, `How many Energy from your Benched Pokémon do you discard (+${fx.discardBenchEnergyBonus.n} damage each)?`, (k) => k);
        // The player picks each Energy (which Benched Pokémon, then which card), and the log names it and where it came from.
        const ok = (en) => !fx.discardBenchEnergyBonus.basic || basicEnergy(en);
        for (let k = 0; k < n; k++) {
          const m = await this.pickMon(p, 'discardFrom', p.bench.filter((x) => x.energy.some(ok)), 'prompt.q.discardEnergyFromWhich', { c: atk.name }, `${atk.name}: discard an Energy from which Benched Pokémon?`, (x) => x.energy.length);
          if (!m) break;
          const en = await this.chooseEnergy(p, m, m.energy.filter(ok), 'prompt.q.discardWhichEnergy', 'Which Energy do you discard from this Pokémon?');
          p.discard.push(...m.energy.splice(m.energy.indexOf(en), 1));
          this.plog(p, 'log.discardedFromMon', { m: m.name, c: C(en) });
        }
        bonus += fx.discardBenchEnergyBonus.n * n;
      }
      if (fx.flipUntilTailsBonus) {
        let heads = 0;
        while (heads < 20 && (await this.flip('untilTails', { atk: atk.name, so: heads }, [{ key: 'coin.o.plus', params: { n: fx.flipUntilTailsBonus } }, { key: 'coin.o.stop', params: {} }]))) heads++;
        bonus += fx.flipUntilTailsBonus * heads;
      }
      if (fx.optionalDiscardAllBonus && a.energy.length &&
        (await this.yesNo(p, 'prompt.q.discardAllForBonus', { c: atk.name, b: fx.optionalDiscardAllBonus }, `Discard all Energy from this PokAcmon for +${fx.optionalDiscardAllBonus} damage?`, 1))) {
        p.discard.push(...a.energy.splice(0)); // Riotous Blasting
        bonus += fx.optionalDiscardAllBonus;
      }
      if (fx.zapTools) { // Zapping Short: discard the Defending PokAcmon's Tools first; if any, it is Paralyzed afterwards
        const d = this.opp(p).active;
        this.zapped = false;
        if (d?.tools.length && !this.effectsBlocked(d)) { const n = d.tools.length; this.opp(p).discard.push(...d.tools.splice(0).map((t) => t.card)); this.log('log.toolsDiscarded', { m: d.name, n }, 'status'); this.zapped = true; }
      }
      if (fx.flipPerOppBenchTails) { // Bench Manipulation: the opponent flips for each of their Benched PokAcmon; damage per tails
        const o = this.opp(p);
        let tails = 0;
        for (let k = 0; k < o.bench.length; k++) if (!(await this.flip('multi', { atk: atk.name, i: k + 1, n: o.bench.length, so: k - tails }, [{ key: 'coin.o.nothing', params: {} }, { key: 'coin.o.plus', params: { n: fx.flipPerOppBenchTails } }]))) tails++;
        bonus += fx.flipPerOppBenchTails * tails;
      }
      if (fx.crescendo) { // Crescendo Wave: first attach any number of basic Water Energy from the hand, then count
        for (let k = 0; k < 20; k++) {
          const en = await this.pickCard(p, 'discard', p.hand.filter((y) => basicEnergy(y) && y.energyType === fx.crescendo.type), 'prompt.q.energyFromHand', { c: atk.name }, `You may attach a basic ${fx.crescendo.type} Energy from your hand to ${a.name}.`, { none: true, unique: false, ai: () => 1 });
          if (!en) break;
          await this.attachHandCard(p, en, a);
        }
        bonus += fx.crescendo.n * a.energyTypes.filter((t) => t === fx.crescendo.type || t.split('|').includes(fx.crescendo.type)).length;
      }
      if (fx.optionalDiscardHandBonus && p.hand.length &&
        (await this.yesNo(p, 'prompt.q.discardHandBonus', { c: atk.name, b: fx.optionalDiscardHandBonus }, `Discard your hand (${p.hand.length} cards) for +${fx.optionalDiscardHandBonus} damage?`, p.hand.length <= 2 ? 1 : -1))) {
        p.discard.push(...p.hand.splice(0)); // Purging Strike
        bonus += fx.optionalDiscardHandBonus;
      }
      if (fx.optionalDiscardStadiumBonus && this.stadium &&
        (await this.yesNo(p, 'prompt.q.discardStadiumBonus', { c: atk.name, b: fx.optionalDiscardStadiumBonus }, `Discard the Stadium in play for +${fx.optionalDiscardStadiumBonus} damage?`, 1))) {
        this.players[this.stadium.owner].discard.push(this.stadium.card); this.log('log.stadiumOff', { c: C(this.stadium.card) }); this.stadium = null; // Crushing Press
        bonus += fx.optionalDiscardStadiumBonus;
      }
      if (fx.mayBoostRecoil && (await this.yesNo(p, 'prompt.q.mayBoostRecoil', { c: atk.name, b: fx.mayBoostRecoil }, `Do ${fx.mayBoostRecoil} more damage? This Pokémon also takes ${fx.mayBoostRecoil} damage.`, a.hpLeft > fx.mayBoostRecoil * 2 ? 1 : 0))) { // Superpower (Gurdurr TWM)
        bonus += fx.mayBoostRecoil; a.effects.recoilNow = fx.mayBoostRecoil;
      }
      if (fx.mayBoostShuffle && (await this.yesNo(p, 'prompt.q.mayBoostShuffle', { c: atk.name, b: fx.mayBoostShuffle }, `Do ${fx.mayBoostShuffle} more damage? This Pokémon and its cards are shuffled into your deck after.`, a.hpLeft <= 100 ? 1 : 0))) { // Jumping Uppercut (Poliwrath TWM)
        bonus += fx.mayBoostShuffle; a.effects.shuffleAfterAtk = true;
      }
      if (fx.mayBoostLockout && (await this.yesNo(p, 'prompt.q.mayBoostLockout', { c: atk.name, b: fx.mayBoostLockout }, `Do ${fx.mayBoostLockout} more damage? This Pokémon can't attack during your next turn.`, 1))) { // Nasal Lariat (Copperajah SFA)
        bonus += fx.mayBoostLockout;
        a.effects.cooldownAll = { expires: this.turn + 2 }; this.log('log.cooldownAll', { m: a.name }, 'status');
      }
      if (fx.faceUpPrizeBonus && p.prizes.length > (p.prizesUp || 0) && // Crescent Purge (Cresselia SFA): turn a face-down Prize card face up for more damage
        (await this.yesNo(p, 'prompt.q.faceUpPrize', { c: atk.name, b: fx.faceUpPrizeBonus }, `Turn 1 of your face-down Prize cards face up for +${fx.faceUpPrizeBonus} damage?`, 1))) {
        p.prizesUp = (p.prizesUp || 0) + 1;
        this.plog(p, 'log.prizeFaceUp', { c: C(p.prizes[p.prizes.length - p.prizesUp]) });
        bonus += fx.faceUpPrizeBonus;
      }
      if (fx.revealHandNamed) { // reveal matching cards from the hand: more damage each (shuffle: they go into the deck)
        const sp = fx.revealHandNamed, got = p.hand.filter((y) => y.name === sp.name).slice(0, sp.max || 99);
        if (got.length) { this.plog(p, 'log.revealHand', { list: got.map((y) => y.name).join(', ') }); bonus += sp.n * got.length;
          if (sp.shuffle) { for (const y of got) p.deck.push(this.takeFromHand(p, y)); shuffle(p.deck); } }
      }
      if (fx.optMillBonus && p.deck.length && (await this.yesNo(p, 'prompt.q.optDiscardStatus', { c: atk.name, n: fx.optMillBonus.n }, 'Discard the top cards of your deck for more damage?', p.deck.length > 20 ? 1 : 0))) { // Iron Hammer of Destruction
        const out = p.deck.splice(-Math.min(fx.optMillBonus.n, p.deck.length)); p.discard.push(...out); this.plog(p, 'log.milled', { n: out.length }); bonus += fx.optMillBonus.per * out.length;
      }
      if (fx.stadiumBonusDiscard && this.stadium) { // Somersault Dive: more damage if a Stadium is in play, then it is discarded
        bonus += fx.stadiumBonusDiscard;
        this.players[this.stadium.owner].discard.push(this.stadium.card); this.log('log.stadiumOff', { c: C(this.stadium.card) }); this.stadium = null;
      }
      if (fx.discardHandNamedTimes) { // Rocket Feathers: discard any number of matching cards from the hand, damage for each
        const sp = fx.discardHandNamedTimes, ok = (y) => y.name.includes(sp.match) && (!sp.ttype || y.ttype === sp.ttype);
        const have = p.hand.filter(ok);
        const n = await this.pickNumber(p, 'drawN', have.length, 'prompt.q.discardHandHowMany', { c: atk.name, n: sp.n }, `How many cards do you discard from your hand (${sp.n} damage each)?`, (k) => k);
        for (let k = 0; k < n; k++) {
          const y = await this.pickCard(p, 'discard', p.hand.filter(ok), 'prompt.q.discard1', { c: atk.name }, 'Choose a card to discard.', { unique: false, ai: () => 1 });
          if (!y) break;
          p.discard.push(this.takeFromHand(p, y));
          bonus += sp.n;
        }
      }
      if (fx.discardHandEnergyBonus) { // Shooting Moons: up to N Energy cards from the hand, more damage each
        const eok = (y) => (fx.discardHandEnergyBonus.basic ? basicEnergy(y) : y.kind === 'energy') && (!fx.discardHandEnergyBonus.type || y.energyType === fx.discardHandEnergyBonus.type); // Twin Cannons: Basic Water only // Make It Rain: Basic Energy only
        const have = p.hand.filter(eok);
        const n = await this.pickNumber(p, 'drawN', Math.min(fx.discardHandEnergyBonus.max, have.length), 'prompt.q.discardHandEnergyHowMany', { c: atk.name, n: fx.discardHandEnergyBonus.n }, `How many Energy cards do you discard from your hand (+${fx.discardHandEnergyBonus.n} each)?`, (k) => k);
        for (let k = 0; k < n; k++) {
          const y = await this.pickCard(p, 'discard', p.hand.filter(eok), 'prompt.q.discard1', { c: atk.name }, 'Choose an Energy card to discard.', { unique: false, ai: () => 1 });
          if (!y) break;
          p.discard.push(this.takeFromHand(p, y));
          bonus += fx.discardHandEnergyBonus.n;
        }
      }
      if (fx.flipEachOpp) { // Nullifying Zero: a coin for each of the opponent's PokAcmon (the Active's damage goes through W/R here)
        const o = this.opp(p);
        this.flipEachHits = [];
        for (const m of this.allMons(o)) {
          const h = await this.flip('flipEach', { atk: atk.name, m: m.name }, [{ key: 'coin.o.hit150', params: {} }, { key: 'coin.o.nothing', params: {} }]);
          if (!h) continue;
          if (m === o.active) bonus += fx.flipEachOpp; else this.flipEachHits.push(m);
        }
      }
      if (fx.frenziedGouging) { // Frenzied Gouging: Knock Out the opponent's Active; if it is Knocked Out, 200 damage to itself
        const d = this.opp(p).active;
        if (d && !this.effectsBlocked(d)) { d.damage = Math.max(d.damage, d.maxHp); this.log('log.hydraBreath', { m: d.name }, 'dmg'); if (p.active) p.active.damage += fx.frenziedGouging; }
      }
      if (fx.discardHandEnergyOrFail) { // Infernal Slash: discard N basic Energy of the type from the hand, or the attack does nothing
        const { type, n } = fx.discardHandEnergyOrFail;
        const have = p.hand.filter((y) => basicEnergy(y) && y.energyType === type);
        if (have.length < n) { this.plog(p, 'log.attackFails', { atk: atk.name }); return -1e9; }
        for (const y of have.slice(0, n)) p.discard.push(this.takeFromHand(p, y));
        const d = this.opp(p).active; // Hydra Breath: then Knock Out the opponent's Active
        if (fx.koActiveAfter && d && !this.effectsBlocked(d)) { d.damage = Math.max(d.damage, d.maxHp); this.log('log.hydraBreath', { m: d.name }, 'dmg'); }
      }
      if (fx.millTimes) { // Hammer-lanche: discard the top N cards, damage for each basic Energy of the type among them
        const out = p.deck.splice(-Math.min(fx.millTimes.n, p.deck.length));
        p.discard.push(...out);
        const hit = out.filter((y) => (fx.millTimes.prefix ? y.kind === 'pokemon' && y.name.startsWith(fx.millTimes.prefix) : fx.millTimes.anyEnergy ? y.kind === 'energy' : basicEnergy(y) && y.energyType === fx.millTimes.type)).length; // prefix: Splashing Panic (Misty's PokAcmon)
        this.plog(p, 'log.milled', { n: out.length });
        bonus += fx.millTimes.per * hit;
      }
      if (fx.bugOut) {
        // Reveal the bottom 7: each PokAcmon with the Bug Out attack adds damage and goes back; the rest is discarded.
        const low = p.deck.splice(0, Math.min(7, p.deck.length));
        const bugs = low.filter((y) => y.kind === 'pokemon' && y.attacks?.some((x) => x.name === 'Bug Out'));
        p.discard.push(...low.filter((y) => !bugs.includes(y)));
        p.deck.push(...bugs);
        this.shuffleDeck(p);
        this.plog(p, 'log.bugOut', { list: low.map((y) => y.name).join(', ') || '-', n: bugs.length });
        bonus += fx.bugOut * bugs.length;
      }
      if (fx.futurePress) { // Destructo-Press: reveal the top N, damage per Future card; those are discarded, the rest shuffled back
        const top = p.deck.splice(-Math.min(fx.futurePress.look, p.deck.length));
        const fut = top.filter((y) => y.tags?.includes('Future') || y.tag === 'Future');
        p.discard.push(...fut);
        p.deck.push(...top.filter((y) => !fut.includes(y)));
        this.shuffleDeck(p);
        this.plog(p, 'log.futurePress', { list: top.map((y) => y.name).join(', ') || '-', n: fut.length });
        bonus += fx.futurePress.n * fut.length;
      }
      bonus += await this.megaPreDamage(p, a, atk, fx);
      return bonus;
    },

    // Everything after the damage.
    async modernAfter(p, o, a, d, atk, fx, dealt) {
      const names = (l) => l.map((x) => x.name).join(', ');
      if (fx.lureOut && o.deck.length) { // Sableye (DLR): Basic Pok\u00e9mon from the top 5 of the opponent's deck onto their Bench
        const top = o.deck.splice(-5);
        this.plog(o, 'log.t.sawHand', { list: names(top), c: atk.name });
        while (o.bench.length < this.benchMax(o)) {
          const x = await this.pickCard(p, 'search', top.filter((y) => isBasic(y)), 'prompt.q.flute', { c: atk.name }, "Choose a Basic Pok\u00e9mon to put onto the opponent's Bench.", { of: this.benchMax(o) - o.bench.length, look: top, none: true, unique: false, ai: (y) => 100 - y.hp });
          if (!x) break;
          top.splice(top.indexOf(x), 1); o.bench.push(new Mon(x, this.turn)); this.plog(o, 'log.bench', { c: C(x) });
        }
        o.deck.push(...top); this.shuffleDeck(o);
      }
      if (fx.scorchingEarth && this.stadium && this.stadium.owner === o.idx) { // Chi-Yu (MEG): discard the opponent's Stadium; no Stadiums for them next turn
        o.discard.push(this.stadium.card); this.log('log.stadiumOff', { c: C(this.stadium.card) }); this.stadium = null;
        o.until.noStadium = this.turn + 1;
      }
      if (fx.topSupporter && p.deck.length) { // Supernatural Shapeshifter (Ninetales, MEG): a Supporter from the top of the deck gives its effect
        const top = p.deck.pop(); p.discard.push(top); this.plog(p, 'log.milledCard', { c: C(top) });
        if (top.ttype === 'supporter') {
          const copy = { ...top, uid: -1 }, saved = p.flags.supporter, savedTurn = this.turn;
          p.hand.push(copy); p.flags.supporter = false; if (this.turn === 1) this.turn = 3;
          const act = this.legalActions(p).find((x) => x.kind === 'trainer' && x.card === copy);
          this.turn = savedTurn; p.hand.splice(p.hand.indexOf(copy), 1);
          if (act) { this.plog(p, 'log.stunningLikeness', { c: C(top) }); await this.playTrainer(p, act); }
          p.flags.supporter = saved;
        }
      }
      if (fx.onyx && this.allMons(p).includes(a)) { // Onyx (Umbreon ex, PRE): discard all Energy from this Pokémon and take a Prize card
        if (a.energy.length) { const n = a.energy.length; p.discard.push(...a.energy.splice(0)); this.log('log.discardedAll', { m: a.name, n }, 'status'); }
        if (p.prizes.length) { await this.takePrize(p); if (!p.prizes.length) this.setWinner(p, 'reason.prizes', { P: PL(p), L: PL(o) }); }
      }
      if (fx.snipeAnySelfCounters && this.allMons(p).includes(a) && a.counters) { // Roaring Scream (Scream Tail, PRE): per damage counter on this Pokémon
        const n0 = fx.snipeAnySelfCounters * a.counters;
        const t = await this.pickMon(p, 'snipe', this.allMons(o), 'prompt.q.snipeAny', { c: atk.name, n: n0 }, `Choose any of the opponent's Pokémon to take ${n0} damage.`, (x) => (x.hpLeft <= n0 ? 50 : 0) - x.hpLeft / 10);
        if (t) { const n = t === o.active ? this.finalDamage(a, t, n0).dmg : n0; await this.spread(a, [[t, n]]); this.log('log.benchSnipe', { n, list: t.name }, 'dmg'); }
      }
      if (fx.peekTopMayDiscard && p.deck.length) { // Brighten and Burn (Litwick, WHT)
        const top = p.deck.at(-1);
        this.plog(p, 'log.t.sawHand', { list: this.secret(p, top.name), c: atk.name });
        const x = await this.pickCard(p, 'discard', [top], 'prompt.q.discardTop', { c: atk.name }, 'You may discard the top card of your deck.', { none: true, look: [top], ai: (y) => (y.kind === 'energy' ? 0 : -1) });
        if (x) { p.discard.push(p.deck.pop()); this.plog(p, 'log.milledCard', { c: C(x) }); }
      }
      if (fx.cureSelf && a.conditions().length) { a.status = {}; this.log('log.cured', { m: a.name }, 'heal'); }
      if (fx.dmgEachOppEx) { // Severe Squall: damage to each of the opponent's Pokémon ex (no Weakness or Resistance)
        const hits = this.allMons(o).filter((x) => x.card.tags?.includes('ex'));
        if (hits.length) { await this.spread(a, hits.map((x) => [x, fx.dmgEachOppEx])); this.log('log.benchSnipe', { n: fx.dmgEachOppEx, list: names(hits) }, 'dmg'); }
      }
      if (fx.chillCounters && d && o.active === d && !this.effectsBlocked(d)) { d.effects.chill = { n: fx.chillCounters, expires: this.turn + 1 }; this.log('log.chill', { m: d.name, n: fx.chillCounters / 10 }, 'status'); } // Permeating Chill
      if (fx.flipAllHeadsKO) { // Tri Kinesis: N coins, all heads Knock Out 1 of the opponent's Pokémon
        let heads = 0;
        for (let k = 0; k < fx.flipAllHeadsKO; k++) if (await this.flip('multi', { atk: atk.name, i: k + 1, n: fx.flipAllHeadsKO, so: heads }, [{ key: 'coin.o.nothing', params: {} }, { key: 'coin.o.nothing', params: {} }])) heads++;
        const pool = heads === fx.flipAllHeadsKO ? this.allMons(o).filter((x) => !this.effectsBlocked(x)) : [];
        const t = pool.length && (await this.pickMon(p, 'snipe', pool, 'prompt.q.euclase', { c: atk.name }, "Knock Out which of the opponent's Pokémon?", (x) => (x.card.prizes || 1) * 10 + (x === o.active ? 1 : 0)));
        if (t) { t.damage = Math.max(t.damage, t.maxHp); this.log('log.terminalPeriod', { m: t.name }, 'dmg'); }
      }
      if (fx.optDiscardStatus && d && o.active === d) { // Disaster Shock: may discard N Energy of a type to apply a status
        const sp = fx.optDiscardStatus, mine = a.energy.filter((en) => en.energyType === sp.type);
        if (mine.length >= sp.n && !this.effectsBlocked(d) && (await this.yesNo(p, 'prompt.q.optDiscardStatus', { c: atk.name, n: sp.n }, `Discard ${sp.n} Energy to make the opponent's Active Pokémon ${sp.status}?`, 1))) {
          for (const en of mine.slice(0, sp.n)) p.discard.push(...a.energy.splice(a.energy.indexOf(en), 1));
          this.applyStatus(d, sp.status);
        }
      }
      if (fx.koOneWithCounters) { // Euclase: Knock Out 1 of the opponent's Pokémon with exactly N damage counters
        const t = await this.pickMon(p, 'snipe', this.allMons(o).filter((x) => x.counters === fx.koOneWithCounters), 'prompt.q.euclase', { c: atk.name }, 'Knock Out which of the opponent\'s Pokémon?', (x) => (x.card.prizes || 1) * 10 + (x === o.active ? 1 : 0));
        if (t) { t.damage = Math.max(t.damage, t.maxHp); this.log('log.terminalPeriod', { m: t.name }, 'dmg'); }
      }
      if (fx.pumpShuffle && a.energy.length >= fx.pumpShuffle.n && o.bench.length && (await this.yesNo(p, 'prompt.q.pumpShuffle', { c: atk.name, n: fx.pumpShuffle.n }, `Shuffle ${fx.pumpShuffle.n} Energy from this Pokémon into your deck to do ${fx.pumpShuffle.snipe} damage to a Benched Pokémon?`, 1))) { // Torrential Pump
        for (let k = 0; k < fx.pumpShuffle.n; k++) {
          const en = await this.pickCard(p, 'discard', a.energy, 'prompt.q.energyToDeck', { c: atk.name }, 'Choose an Energy to shuffle into your deck.', { unique: false, ai: (x) => (x.special ? -1 : 0) });
          p.deck.push(...a.energy.splice(a.energy.indexOf(en), 1));
        }
        this.shuffleDeck(p);
        const t = await this.pickMon(p, 'snipe', o.bench, 'prompt.q.snipe', { c: atk.name, n: fx.pumpShuffle.snipe }, `Do ${fx.pumpShuffle.snipe} damage to which Benched Pokémon?`, (x) => (x.hpLeft <= fx.pumpShuffle.snipe ? 50 : 0) + (x.card.prizes || 1) * 5);
        if (t) { await this.spread(a, [[t, fx.pumpShuffle.snipe]]); this.log('log.benchSnipe', { n: fx.pumpShuffle.snipe, list: t.name }, 'dmg'); }
      }
      if (fx.benchSnipeIfDeckLE && p.deck.length <= fx.benchSnipeIfDeckLE.max && o.bench.length) { // Hazardous Greed: 3 or fewer cards in your deck
        const picked = [];
        for (let k = 0; k < fx.benchSnipeIfDeckLE.count; k++) {
          const pool = o.bench.filter((x) => !picked.includes(x));
          if (!pool.length) break;
          picked.push(await this.pickMon(p, 'snipe', pool, 'prompt.q.snipe', { c: atk.name, n: fx.benchSnipeIfDeckLE.n }, `Which Benched Pokémon takes ${fx.benchSnipeIfDeckLE.n} damage?`, (x) => (x.hpLeft <= fx.benchSnipeIfDeckLE.n ? 50 : 0) + (x.card.prizes || 1) * 5));
        }
        await this.spread(a, picked.map((x) => [x, fx.benchSnipeIfDeckLE.n]));
        this.log('log.benchSnipe', { n: fx.benchSnipeIfDeckLE.n, list: names(picked) }, 'dmg');
      }
      if (fx.returnCharge && p.active === a && p.bench.length) { // Return Charge: switch, then up to 2 Basic Energy from the hand onto this Pokémon
        const t = await this.pickMon(p, 'promote', p.bench, 'prompt.q.switchSelf', { c: atk.name }, 'Choose which Benched Pokémon switches in.', (x) => x.hpLeft / 10 + x.energy.length * 5);
        this.swapActive(p, t); this.plog(p, 'log.t.switched', { m: p.active.name }); await this.becameActive(p);
        if (fx.returnCharge.fromDiscard) await this.attachFromDiscard(p, [a], fx.returnCharge.n, (x) => basicEnergy(x) && x.energyType === fx.returnCharge.type, atk.name); // Dive and Resupply
        else for (let k = 0; k < fx.returnCharge.n; k++) {
          const en = await this.pickCard(p, 'discard', p.hand.filter((x) => basicEnergy(x) && x.energyType === fx.returnCharge.type), 'prompt.q.energyFromHand', { c: atk.name }, `You may attach a Basic ${fx.returnCharge.type} Energy from your hand to ${a.name}.`, { of: fx.returnCharge.n, none: true, unique: false, ai: () => 1 });
          if (!en) break;
          await this.attachHandCard(p, en, a);
        }
      }
      if (fx.attachFromTop && p.deck.length) { // Larimar Rain: any Energy cards from the top N onto your Pokémon
        const top = p.deck.splice(-fx.attachFromTop);
        for (;;) {
          const en = await this.pickCard(p, 'search', top.filter((y) => y.kind === 'energy'), 'prompt.q.searchEnergy', { c: atk.name }, 'Choose an Energy card to attach (or none to stop).', { of: top.filter((y) => y.kind === 'energy').length, look: top, none: true, unique: false, ai: () => 1 });
          if (!en) break;
          const t = await this.pickMon(p, 'attachTo', this.allMons(p), 'prompt.q.attachTo', { c: atk.name }, `Attach ${en.name} to which Pokémon?`, (x) => (x.card.attacks.some((y) => y.cost.includes(en.energyType)) ? 2 : 0) + (x === a ? 1 : 0) - x.energy.length * 0.2);
          await this.hooks.onAttach?.({ p: p.idx, mon: t.id, card: en });
          t.energy.push(...top.splice(top.indexOf(en), 1));
          this.plog(p, 'log.energy', { c: C(en), m: t.name });
        }
        p.deck.push(...top); this.shuffleDeck(p);
      }
      if (fx.defToHp && d && o.active === d && d.hpLeft > fx.defToHp && !this.effectsBlocked(d)) { const n = d.hpLeft - fx.defToHp; await this.spread(a, [[d, n]], { counters: true }); this.log('log.counters', { n: n / 10, list: d.name }, 'dmg'); } // Chi-Atsu
      if (fx.snipePerEnergy) { // Thunderburst Storm: 30 per Energy on this Pokémon to 1 of the opponent's Pokémon
        const n = fx.snipePerEnergy * a.energyTypes.length;
        const t = await this.pickMon(p, 'snipe', this.allMons(o), 'prompt.q.snipeAny', { c: atk.name, n }, `Choose an opponent's Pokémon to take ${n} damage.`, (x) => (x.hpLeft <= n ? 60 : 0) + (x.card.prizes ? 10 : 0) - x.hpLeft / 10);
        if (t && n) { await this.spread(a, [[t, t === o.active ? this.finalDamage(a, t, n).dmg : n]]); this.log('log.benchSnipe', { n, list: t.name }, 'dmg'); }
      }
      if (fx.discardSelfAll && this.allMons(p).includes(a)) { p.discard.push(...this.removeFromPlay(p, a)); this.plog(p, 'log.fossilDiscarded', { m: a.name }); } // Shattering Speed
      if (fx.stadiumBenchSpread && this.stadium) { // Ground Crasher: with a Stadium in play, damage to each Benched Pokémon, then discard the Stadium
        if (o.bench.length) { await this.spread(a, o.bench.map((x) => [x, fx.stadiumBenchSpread])); this.log('log.benchSnipe', { n: fx.stadiumBenchSpread, list: names(o.bench) }, 'dmg'); }
        this.players[this.stadium.owner].discard.push(this.stadium.card); this.log('log.stadiumOff', { c: C(this.stadium.card) }); this.stadium = null;
      }
      if (fx.noHeadsConfuse && this.multiHeads === 0 && d && o.active === d && !this.effectsBlocked(d)) this.applyStatus(d, 'confused'); // Slurp Slurp: both tails
      if (fx.oppNoSupporter) { o.until.noSupporter = this.turn + 1; this.log('log.noSupporter', { P: PL(o) }, 'status'); } // Scream
      if (fx.shuffleOwnBench && p.bench.length) { // Homeward Chime: 1 of your Benched Pokémon and its cards into your deck
        const t = await this.pickMon(p, 'promote', p.bench, 'prompt.q.shuffleOwn', { c: atk.name }, 'Shuffle which of your Benched Pokémon into your deck?', (x) => x.damage - x.energy.length * 5);
        if (t) { p.deck.push(...this.removeFromPlay(p, t)); this.shuffleDeck(p); this.plog(p, 'log.shuffledIn', { m: t.name }); }
      }
      if (fx.reBrew) { // Re-Brew: 2 damage counters per Basic Grass Energy in the discard pile on 1 Pokémon, then those Energy go into the deck
        const ens = p.discard.filter((x) => basicEnergy(x) && x.energyType === 'Grass');
        if (ens.length) {
          const n = ens.length * 20;
          const t = await this.pickMon(p, 'snipe', this.allMons(o).filter((x) => !this.effectsBlocked(x)), 'prompt.q.counters', { c: atk.name, n: n / 10 }, `Put ${n / 10} damage counters on which of the opponent's Pokémon?`, (x) => (x.hpLeft <= n ? 60 : 0) + (x.card.prizes ? 10 : 0) - x.hpLeft / 10);
          if (t) { await this.spread(a, [[t, n]], { counters: true }); this.log('log.counters', { n: n / 10, list: t.name }, 'dmg'); }
          for (const x of ens) p.deck.push(this.pullFromDiscard(p, x));
          this.shuffleDeck(p);
        }
      }
      if (fx.angelite) p.angeliteTurn = this.turn;
      for (let k = 0; fx.shuffleOppBench && o.bench.length && k < (typeof fx.shuffleOppBench === 'number' ? fx.shuffleOppBench : 1); k++) { // Slowing Perfume: 1 of the opponent's Benched Pokémon and its cards into their deck; a number: Angelite (2)
        const t = await this.pickMon(p, 'snipe', o.bench, 'prompt.q.shuffleOpp', { c: atk.name }, "Shuffle which of the opponent's Benched Pokémon into their deck?", (x) => (x.card.prizes || 1) * 10 + x.energy.length * 5 + x.card.stage * 3);
        if (t) { o.deck.push(...this.removeFromPlay(o, t)); this.shuffleDeck(o); this.plog(o, 'log.shuffledIn', { m: t.name }); }
      }
      if (fx.selfNamesDamage) { // Everyone Explode Now: damage to each of your Pokémon with these names
        const hits = this.allMons(p).filter((x) => fx.selfNamesDamage.names.includes(x.name));
        if (hits.length) { await this.spread(a, hits.map((x) => [x, fx.selfNamesDamage.n])); this.log('log.counters', { n: fx.selfNamesDamage.n / 10, list: names(hits) }, 'dmg'); }
      }
      if (fx.colorfulConfection) { // Colorful Confection (Alcremie SCR): Pokémon of the types of this Pokémon's Basic Energy
        const types = new Set(a.energy.filter((en) => basicEnergy(en)).map((en) => en.energyType));
        let n = 0;
        for (let k = 0; k < fx.colorfulConfection && types.size; k++) {
          const x = await this.pickCard(p, 'search', p.deck.filter((y) => y.kind === 'pokemon' && types.has(y.type)), 'prompt.q.searchPokemon', { c: atk.name }, 'Choose a Pokémon from your deck.', { of: fx.colorfulConfection, none: k > 0, unique: false, ai: (y) => y.stage + 1 });
          if (!x) break;
          p.hand.push(this.searchDeck(p, x)); n++;
        }
        this.shuffleDeck(p); this.plog(p, 'log.pokemonFound', { c: atk.name, n });
      }
      if (fx.pokemonFromDiscard) { // Recovery Net: up to N Pokémon from the discard pile into the hand
        let n = 0;
        for (let k = 0; k < fx.pokemonFromDiscard; k++) {
          const x = await this.pickCard(p, 'search', p.discard.filter((y) => y.kind === 'pokemon'), 'prompt.q.fromDiscard', { c: atk.name }, 'Choose a Pokémon from your discard pile.', { of: fx.pokemonFromDiscard, none: k > 0, unique: false, ai: (y) => y.stage * 2 + (y.prizes ? 3 : 0) });
          if (!x) break;
          p.hand.push(this.pullFromDiscard(p, x)); n++;
        }
        this.plog(p, 'log.t.retrievedN', { c: atk.name, n });
      }
      if (fx.bothDraw) { this.plog(p, 'log.t.drewN', { n: this.draw(p, fx.bothDraw) }); this.plog(o, 'log.t.drewN', { n: this.draw(o, fx.bothDraw) }); } // Flower Shower
      if (fx.healAllTera) for (const x of this.allMons(p)) if (x.card.tera && x.damage) await this.heal(x, x.damage); // Fluorite
      if (fx.mayDraw && p.deck.length && (await this.yesNo(p, 'prompt.q.mayDraw', { c: atk.name, n: fx.mayDraw }, `Draw ${fx.mayDraw} cards?`, p.deck.length > 10 ? 1 : 0))) this.plog(p, 'log.t.drewN', { n: this.draw(p, fx.mayDraw) }); // Zircon Road
      if (fx.prismCharge && this.allMons(p).some((x) => x.card.tera)) { // Prism Charge: up to 3 Basic Energy of different types onto your Tera Pokémon
        const used = [];
        for (let k = 0; k < 3; k++) {
          const en = await this.pickCard(p, 'search', p.deck.filter((y) => basicEnergy(y) && !used.includes(y.energyType)), 'prompt.q.searchEnergy', { c: atk.name }, 'Choose a Basic Energy of a new type.', { of: 3, none: true, ai: () => 1, batch: false });
          if (!en) break;
          used.push(en.energyType);
          const t = await this.pickMon(p, 'attachTo', this.allMons(p).filter((x) => x.card.tera), 'prompt.q.attachTo', { c: atk.name }, `Attach ${en.name} to which Tera Pokémon?`, (x) => (x.card.attacks.some((y) => y.cost.includes(en.energyType)) ? 2 : 0) - x.energy.length * 0.2);
          await this.hooks.onAttach?.({ p: p.idx, mon: t.id, card: en });
          t.energy.push(this.searchDeck(p, en));
          this.plog(p, 'log.energy', { c: C(en), m: t.name });
        }
        this.shuffleDeck(p);
      }
      if (fx.benchFromTop && p.deck.length && p.bench.length < this.benchMax(p)) { // Cinnabar Lure: any number of Basic Pokémon from the top N onto the Bench
        const top = p.deck.splice(-fx.benchFromTop);
        while (p.bench.length < this.benchMax(p)) {
          const x = await this.pickCard(p, 'search', top.filter((y) => isBasic(y)), 'prompt.q.callFamily', { c: atk.name }, 'Choose a Basic Pokémon to put onto your Bench.', { of: this.benchMax(p) - p.bench.length, look: top, none: true, unique: false, ai: (y) => y.hp });
          if (!x) break;
          top.splice(top.indexOf(x), 1);
          const nm = new Mon(x, this.turn); p.bench.push(nm); this.plog(p, 'log.bench', { c: C(x) }); await this.modernBenched(p, nm);
        }
        p.deck.push(...top); this.shuffleDeck(p);
      }
      if (fx.benchNamed && p.bench.length < this.benchMax(p)) { // Familial March: Maushold / Maushold ex from the deck straight onto the Bench
        for (let k = 0; k < fx.benchNamed.n && p.bench.length < this.benchMax(p); k++) {
          const x = await this.pickCard(p, 'search', p.deck.filter((y) => y.kind === 'pokemon' && fx.benchNamed.names.includes(y.name)), 'prompt.q.callFamily', { c: atk.name }, 'Choose a Pokémon to put onto your Bench.', { of: fx.benchNamed.n, none: k > 0, ai: (y) => y.hp });
          if (!x) break;
          await this.benchFromDeck(p, x);
        }
        this.shuffleDeck(p);
      }
      if (fx.noWeaknessNext && this.allMons(p).includes(a)) a.effects.noWeakness = { expires: this.turn + 1 }; // Metal Defender
      if (fx.swingingSphene) { // heads: KO the opponent's Active Basic; tails: KO 1 of their Benched Basic
        const heads = await this.flip('attack', { atk: atk.name }, [{ key: 'coin.o.koActiveBasic', params: {} }, { key: 'coin.o.koBenchBasic', params: {} }]);
        const pool = heads ? (o.active && o.active.card.stage === 0 ? [o.active] : []) : o.bench.filter((x) => x.card.stage === 0);
        const t = await this.pickMon(p, 'snipe', pool.filter((x) => !this.effectsBlocked(x)), 'prompt.q.euclase', { c: atk.name }, "Knock Out which of the opponent's Basic Pokémon?", (x) => (x.card.prizes || 1) * 10 + x.energy.length);
        if (t) { t.damage = Math.max(t.damage, t.maxHp); this.log('log.terminalPeriod', { m: t.name }, 'dmg'); }
      }
      if (fx.noEnergyNext && d && o.active === d && !this.effectsBlocked(d)) { d.effects.noEnergy = { expires: this.turn + 1 }; this.log('log.noEnergy', { m: d.name }, 'status'); } // Corrosive Shards
      if (fx.screech && d && o.active === d && !this.effectsBlocked(d)) { d.effects.screech = { n: fx.screech, turn: this.turn + 2 }; this.log('log.screech', { m: d.name, n: fx.screech }, 'status'); } // Screech
      if (fx.dmgEachOppExV) { // Sonic Peridot: each of the opponent's Pokémon ex and Pokémon V (no Weakness or Resistance)
        const hits = this.allMons(o).filter((x) => x.card.tags?.includes('ex') || x.card.tags?.includes('V'));
        if (hits.length) { await this.spread(a, hits.map((x) => [x, fx.dmgEachOppExV])); this.log('log.benchSnipe', { n: fx.dmgEachOppExV, list: names(hits) }, 'dmg'); }
      }
      if (fx.oppDiscardEnergyToOpp && o.discard.some((x) => x.kind === 'energy')) { // Mischievous Painting (Grafaiai SSP): up to 3 Energy from the opponent's discard pile onto their Pokémon
        for (let k = 0; k < fx.oppDiscardEnergyToOpp; k++) {
          const en = await this.pickCard(p, 'search', o.discard.filter((x) => x.kind === 'energy'), 'prompt.q.attachWhichEnergy', { c: atk.name }, "Which Energy from the opponent's discard pile do you attach?", { none: true, unique: false, ai: () => 0 });
          if (!en) break;
          const t = await this.pickMon(p, 'attachTo', this.allMons(o), 'prompt.q.attachTo', { c: atk.name }, "Attach it to which of the opponent's Pokémon?", (x) => (x === o.active ? 2 : 0));
          if (!t) break;
          t.energy.push(...o.discard.splice(o.discard.indexOf(en), 1)); this.plog(o, 'log.energy', { c: C(en), m: t.name });
        }
      }
      if (fx.searchTool && p.deck.some((y) => y.ttype === 'tool')) { // Knickknack Carrying (Meltan SCR): a Pokémon Tool from the deck
        const x = await this.pickCard(p, 'search', p.deck.filter((y) => y.ttype === 'tool'), 'prompt.q.searchAny', { c: atk.name }, 'Choose a Pokémon Tool card.', { ai: () => 1 });
        if (x) { p.hand.push(this.searchDeck(p, x)); this.plog(p, 'log.tookCard', { c: atk.name, got: C(x) }); }
        this.shuffleDeck(p);
      }
      if (fx.daydream && d && o.active === d && !this.effectsBlocked(d)) d.effects.daydream = { turn: this.turn + 1 }; // Daydream (Hypno SFA)
      if (fx.teamLockout) p.until.teamNoAttack = this.turn + 2; // Unleash Lightning: during your next turn, your Pokémon can't attack
      if (fx.confuseHeavy && d && o.active === d && !this.effectsBlocked(d)) { this.applyStatus(d, 'confused'); if (d.status.confused) d.status.confused = fx.confuseHeavy; } // Disorienting Flash: 8 counters instead of 3
      if (fx.statusIfPrizes && d && o.active === d && !this.effectsBlocked(d) && p.prizes.length === fx.statusIfPrizes.n) this.applyStatus(d, fx.statusIfPrizes.status); // Electrifying Chance (Togedemaru SCR)
      if (fx.searchToTop && p.deck.length) { // Time Manipulation (Dialga SSP): N cards from the deck go on top after a shuffle; the first pick is drawn first
        const got = [];
        for (let k = 0; k < fx.searchToTop && p.deck.length; k++) {
          const x = await this.pickCard(p, 'search', p.deck, 'prompt.q.searchAny', { c: atk.name }, 'Choose a card to put on top of your deck.', { of: fx.searchToTop, unique: false, ai: (y) => (y.ttype === 'supporter' ? 3 : y.kind === 'pokemon' ? 2 : 1) });
          if (!x) break;
          got.push(p.deck.splice(p.deck.indexOf(x), 1)[0]);
        }
        this.shuffleDeck(p); p.deck.push(...got.reverse());
        if (got.length) this.plog(p, 'log.stackedTop', { n: got.length });
      }
      if (fx.bothKO) { // Destined Fight (Annihilape SSP): both Active Pokémon are Knocked Out
        if (o.active && !this.effectsBlocked(o.active)) o.active.damage = Math.max(o.active.damage, o.active.maxHp);
        a.damage = Math.max(a.damage, a.maxHp);
      }
      if (a.effects.recoilNow) { const n = a.effects.recoilNow; delete a.effects.recoilNow; if (this.allMons(p).includes(a)) { a.damage += n; this.log('log.recoil', { m: a.name, n }, 'dmg'); } } // Superpower: damage to itself
      if (fx.drumBeat && d && o.active === d && !this.effectsBlocked(d)) d.effects.drumBeat = { turn: this.turn + 1 }; // Drum Beating
      if (fx.energyDiscardToHand && p.discard.some((x) => basicEnergy(x) && (!fx.energyDiscardToHand.type || x.energyType === fx.energyDiscardToHand.type))) { // Tea Server (Poltchageist TWM)
        const x = await this.pickCard(p, 'search', p.discard.filter((y) => basicEnergy(y) && (!fx.energyDiscardToHand.type || y.energyType === fx.energyDiscardToHand.type)), 'prompt.q.fromDiscard', { c: atk.name }, 'Choose a Basic Energy from your discard pile.', { ai: () => 1 });
        if (x) { p.hand.push(this.pullFromDiscard(p, x)); this.plog(p, 'log.t.retrievedN', { c: atk.name, n: 1 }); }
      }
      if (fx.doomDef && d && o.active === d && !this.effectsBlocked(d)) { d.effects.doom = { expires: this.turn + 1 }; this.log('log.doomSet', { m: d.name }, 'status'); } // Slow Crunch (Pinsir TWM)
      if (fx.toHp10 && d && o.active === d && !this.effectsBlocked(d) && d.hpLeft > 10) { const n = d.hpLeft - 10; await this.spread(a, [[d, n]], { counters: true }); this.log('log.counters', { n: n / 10, list: d.name }, 'dmg'); } // Dastardly Jab (Scolipede TWM)
      if (fx.koIfDefSpecial && d && o.active === d && !this.effectsBlocked(d) && d.energy.some((en) => en.special)) { d.damage = Math.max(d.damage, d.maxHp); this.log('log.hydraBreath', { m: d.name }, 'dmg'); } // Bring Down the Axe (Haxorus SFA)
      if (fx.moveOppCounters && this.allMons(o).length > 1) { // Strange Hacking (Alakazam TWM): move damage counters among the opponent's Pokémon (the bot skips it)
        for (let k = 0; k < 40 && this.allMons(o).some((x) => x.damage); k++) {
          if (!(await this.yesNo(p, 'prompt.q.moveOppCounter', { c: atk.name }, "Move a damage counter between the opponent's Pokémon?", -1))) break;
          const from = await this.pickMon(p, 'snipe', this.allMons(o).filter((x) => x.damage), 'prompt.q.moveCountersFrom', { c: atk.name }, 'Move a damage counter from which Pokémon?', (x) => x.damage);
          const to = from && (await this.pickMon(p, 'snipe', this.allMons(o).filter((x) => x !== from), 'prompt.q.moveCountersTo', { c: atk.name }, 'Put it on which Pokémon?', (x) => -x.hpLeft));
          if (!from || !to) break;
          from.damage -= 10; to.damage += 10; this.log('log.counterMoved', { a: from.name, b: to.name }, 'dmg');
        }
      }
      if (fx.countersOnDamaged) { // Corrosive Winds (Yveltal SFA): damage counters on each of the opponent's damaged Pokémon
        const hits = this.allMons(o).filter((x) => x.damage && !this.effectsBlocked(x));
        if (hits.length) { await this.spread(a, hits.map((x) => [x, fx.countersOnDamaged * 10]), { counters: true }); this.log('log.counters', { n: fx.countersOnDamaged, list: names(hits) }, 'dmg'); }
      }
      if (fx.countersEachAbility) { // Law of the Underworld: damage counters on each Pokémon with an Ability (both sides)
        const hits = [...this.allMons(p), ...this.allMons(o).filter((x) => !this.effectsBlocked(x))].filter((x) => x.card.power?.ability);
        if (hits.length) { await this.spread(a, hits.map((x) => [x, fx.countersEachAbility * 10]), { counters: true }); this.log('log.counters', { n: fx.countersEachAbility, list: names(hits) }, 'dmg'); }
      }
      if (fx.countersEachOpp) { // Painful Memories: damage counters on each of the opponent's Pokémon
        const hits = this.allMons(o).filter((x) => !this.effectsBlocked(x));
        if (hits.length) { await this.spread(a, hits.map((x) => [x, fx.countersEachOpp * 10]), { counters: true }); this.log('log.counters', { n: fx.countersEachOpp, list: names(hits) }, 'dmg'); }
      }
      if (fx.benchToHp) { // Barite Jail: counters on each Benched Pokémon until it has N HP left
        const hits = o.bench.filter((x) => x.hpLeft > fx.benchToHp && !this.effectsBlocked(x));
        if (hits.length) { await this.spread(a, hits.map((x) => [x, x.hpLeft - fx.benchToHp]), { counters: true }); this.log('log.benchToHp', { n: fx.benchToHp, list: names(hits) }, 'dmg'); }
      }
      if (fx.attachHandTypeN) { // Full Heart: up to N Basic Energy of a type from the hand to your Pokémon in any way
        for (let k = 0; k < fx.attachHandTypeN.n; k++) {
          const en = await this.pickCard(p, 'discard', p.hand.filter((x) => basicEnergy(x) && (!fx.attachHandTypeN.type || x.energyType === fx.attachHandTypeN.type)), 'prompt.q.energyFromHand', { c: atk.name }, `You may attach a Basic ${fx.attachHandTypeN.type || ''} Energy from your hand.`, { of: fx.attachHandTypeN.n, none: true, unique: false, ai: () => 1 });
          if (!en) break;
          const t = await this.pickMon(p, 'attachTo', this.allMons(p), 'prompt.q.attachTo', { c: atk.name }, `Attach ${en.name} to which Pokémon?`, (x) => (x.card.attacks.some((y) => y.cost.includes(en.energyType)) ? 2 : 0) - x.energy.length * 0.3);
          await this.attachHandCard(p, en, t);
        }
      }
      if (fx.attachHandSelfHeal && p.hand.some((x) => x.kind === 'energy') && this.allMons(p).includes(a)) { // But First, Food (Snorlax TWM): an Energy card from the hand onto this Pokémon; then heal
        const en = await this.pickCard(p, 'discard', p.hand.filter((x) => x.kind === 'energy'), 'prompt.q.energyFromHand', { c: atk.name }, 'Attach an Energy card from your hand to this Pokémon.', { unique: false, ai: () => 1 });
        if (en) { await this.attachHandCard(p, en, a); if (a.damage) await this.heal(a, fx.attachHandSelfHeal); }
      }
      if (fx.frigidFangs) { o.until.frigidFangs = this.turn + 1; this.log('log.frigidFangs', { P: PL(o) }, 'status'); } // Frigid Fangs
      if (fx.statusIfDefType && d && o.active === d && d.card.type === fx.statusIfDefType.type && !this.effectsBlocked(d)) this.applyStatus(d, fx.statusIfDefType.s); // Ice Age
      if (fx.handDiscardDraw) { p.discard.push(...p.hand.splice(0)); this.plog(p, 'log.t.newHand', { n: this.draw(p, fx.handDiscardDraw) }); } // Burst Roar
      if (fx.oppNoItems) { o.until.noItems = this.turn + 1; this.log('log.noItems', { P: PL(o) }, 'status'); } // Itchy Pollen
      if (fx.healBenchEach) for (const x of p.bench) if (x.damage) await this.heal(x, fx.healBenchEach); // Moss Agate
      if (fx.attachHandBenchHeal && p.bench.length) { // Leaflet Blessings: a Basic Energy from the hand onto a Benched Pokémon, then heal all its damage
        const en = await this.pickCard(p, 'discard', p.hand.filter((x) => basicEnergy(x) && x.energyType === fx.attachHandBenchHeal.type), 'prompt.q.energyFromHand', { c: atk.name }, `You may attach a Basic ${fx.attachHandBenchHeal.type} Energy from your hand to a Benched Pokémon.`, { none: true, unique: false, ai: () => 1 });
        if (en) {
          const t = await this.pickMon(p, 'attachTo', p.bench, 'prompt.q.attachTo', { c: atk.name }, 'Attach it to which Benched Pokémon?', (x) => x.damage);
          await this.attachHandCard(p, en, t);
          if (t.damage) await this.heal(t, t.damage);
        }
      }
      const okE = (y) => basicEnergy(y) && (!fx.searchAttachOneMon?.type || y.energyType === fx.searchAttachOneMon.type);
      if (fx.searchAttachOneMon && p.deck.some(okE) && (!fx.searchAttachOneMon.bench || p.bench.length) && this.allMons(p).some((x) => !fx.searchAttachOneMon.targetType || x.card.type === fx.searchAttachOneMon.targetType)) { // bench/type: Delightful Kiss // Burning Charge: up to N Basic Energy from the deck onto 1 of your Pokémon
        const t = await this.pickMon(p, 'attachTo', (fx.searchAttachOneMon.bench ? p.bench : this.allMons(p)).filter((x) => !fx.searchAttachOneMon.targetType || x.card.type === fx.searchAttachOneMon.targetType), 'prompt.q.attachTo', { c: atk.name }, 'Attach the Energy to which Pokémon?', (x) => (x === a ? 1 : 0) + (x.card.prizes ? 1 : 0));
        for (let k = 0; k < fx.searchAttachOneMon.n; k++) {
          const en = await this.pickCard(p, 'search', p.deck.filter(okE), 'prompt.q.searchEnergy', { c: atk.name }, 'Choose a basic Energy to attach.', { of: fx.searchAttachOneMon.n, none: true, ai: () => 1 });
          if (!en) break;
          await this.hooks.onAttach?.({ p: p.idx, mon: t.id, card: en });
          t.energy.push(this.searchDeck(p, en));
          this.plog(p, 'log.energy', { c: C(en), m: t.name });
        }
        this.shuffleDeck(p);
      }
      if (fx.flipSearchAttachAny) { // Kaleidowaltz: N coins, up to K Basic Energy from the deck per heads, onto your Pokémon in any way
        const sp = fx.flipSearchAttachAny;
        let heads = 0;
        for (let k = 0; k < sp.coins; k++) if (await this.flip('multi', { atk: atk.name, i: k + 1, n: sp.coins, so: heads }, [{ key: 'coin.o.nothing', params: {} }, { key: 'coin.o.nothing', params: {} }])) heads++;
        for (let k = 0; k < heads * sp.per; k++) {
          const en = await this.pickCard(p, 'search', p.deck.filter(basicEnergy), 'prompt.q.searchEnergy', { c: atk.name }, 'Choose a basic Energy to attach.', { of: heads * sp.per, none: true, ai: () => 1 });
          if (!en) break;
          const t = await this.pickMon(p, 'attachTo', this.allMons(p), 'prompt.q.attachTo', { c: atk.name }, `Attach ${en.name} to which Pokémon?`, (x) => (x === p.active ? 1 : 0) + (x.card.attacks?.some((a2) => a2.cost.includes(en.energyType)) ? 2 : 0) - x.energyTypes.length * 0.3);
          await this.hooks.onAttach?.({ p: p.idx, mon: t.id, card: en });
          t.energy.push(this.searchDeck(p, en));
          this.plog(p, 'log.energy', { c: C(en), m: t.name });
        }
        this.shuffleDeck(p);
      }
      if (fx.winIfOnePrize && p.prizes.length === 1) return this.setWinner(p, 'reason.victorySymbol', { P: PL(p) }); // Victory Symbol
      if (fx.oppShuffleFromHand && o.hand.length) { // Cursed Words: the opponent chooses cards from their hand and shuffles them into their deck
        const val = (y) => (y.kind === 'energy' ? -1 : y.kind === 'pokemon' && y.stage > 0 ? -2 : y.ttype === 'supporter' ? -4 : -3);
        let n = 0;
        for (let k = 0; k < fx.oppShuffleFromHand && o.hand.length; k++) {
          const x = await this.pickCard(o, 'search', o.hand, 'prompt.q.shuffleFromHand', { c: atk.name }, 'Choose a card from your hand to shuffle into your deck.', { unique: false, ai: val });
          if (!x) break;
          o.deck.push(...o.hand.splice(o.hand.indexOf(x), 1)); n++;
        }
        this.shuffleDeck(o);
        this.plog(o, 'log.shuffledFromHand', { n });
      }
      if (fx.tailsCooldown && !(await this.flip('attack', { atk: atk.name }, [{ key: 'coin.o.nothing', params: {} }, { key: 'coin.o.cooldown', params: {} }]))) {
        a.effects.cooldownAll = { expires: this.turn + 2 };
        this.log('log.cooldownAll', { m: a.name }, 'status');
      }
      if (fx.bonusIfKOLastTurn?.status && this.koLastTurn(p) && d && o.active === d && !this.effectsBlocked(d)) this.applyStatus(d, fx.bonusIfKOLastTurn.status);
      if (fx.noAttackIfBasic && d && this.allMons(o).includes(d) && d.card.stage === 0 && !this.effectsBlocked(d)) { d.effects.noAttackAll = { expires: this.turn + 1 }; this.log('log.noAttackAll', { m: d.name }, 'status'); }
      if (fx.flipUntilTailsSearch && p.deck.length) { // All-You-Can-Grab: up to 1 card from the deck per heads
        let heads = 0;
        while (heads < 20 && (await this.flip('untilTails', { atk: atk.name, so: heads }, [{ key: 'coin.o.plusCard', params: {} }, { key: 'coin.o.stop', params: {} }]))) heads++;
        let n = 0;
        for (let k = 0; k < heads && p.deck.length; k++) {
          const x = await this.pickCard(p, 'search', p.deck, 'prompt.q.searchAny', { c: atk.name }, 'Choose a card from your deck.', { of: heads, none: true, unique: false, ai: (y) => (y.ttype === 'supporter' ? 3 : y.kind === 'pokemon' && y.stage > 0 ? 2 : 1) });
          if (!x) break;
          p.hand.push(this.searchDeck(p, x)); n++;
        }
        this.shuffleDeck(p);
        this.plog(p, 'log.t.drewN', { n });
      }
      if (fx.bothHeadsHealAll) { // Bellyful of Milk: 2 coins; both heads heal all damage from 1 of your PokAcmon
        let heads = 0;
        for (let k = 0; k < 2; k++) if (await this.flip('multi', { atk: atk.name, i: k + 1, n: 2, so: heads }, [{ key: 'coin.o.healAll', params: {} }, { key: 'coin.o.nothing', params: {} }])) heads++;
        const hurt = this.allMons(p).filter((x) => x.damage);
        if (heads === 2 && hurt.length) {
          const t = await this.pickMon(p, 'heal', hurt, 'prompt.q.healWhich', { c: atk.name }, 'Heal all damage from which PokAcmon?', (x) => x.damage);
          if (t) { const n = t.damage; t.damage = 0; this.log('log.heal', { m: t.name, n }, 'heal'); }
        }
      }
      if (fx.koIfCounters && d && o.active === d && d.counters === fx.koIfCounters && !this.effectsBlocked(d)) { d.damage = Math.max(d.damage, d.maxHp); this.log('log.terminalPeriod', { m: d.name }, 'dmg'); } // Terminal Period
      if (fx.discardFromOppHand && o.hand.length) { // Claw of Darkness: the opponent reveals their hand; discard 1 card from it
        const x = await this.pickCard(p, 'search', o.hand, 'prompt.q.oppHandDiscard', { c: atk.name }, "Choose a card from the opponent's hand to discard.", { look: o.hand, unique: false, ai: (y) => (y.ttype === 'supporter' ? 3 : y.kind === 'pokemon' && y.stage > 0 ? 2 : 1) });
        if (x) { o.discard.push(...o.hand.splice(o.hand.indexOf(x), 1)); this.plog(o, 'log.randomDiscard', { c: C(x) }); }
      }
      if (fx.flipEachOpp && this.flipEachHits?.length) { // Nullifying Zero: the Benched PokAcmon that got heads (no W/R)
        const hits = this.flipEachHits.filter((m) => o.bench.includes(m));
        this.flipEachHits = null;
        if (hits.length) { await this.spread(a, hits.map((m) => [m, fx.flipEachOpp])); this.log('log.benchSnipe', { n: fx.flipEachOpp, list: hits.map((m) => m.name).join(', ') }, 'dmg'); }
      }
      if (fx.moveBenchCountersToOpp && p.bench.some((x) => x.damage && (!fx.moveBenchCountersToOpp.prefix || x.name.startsWith(fx.moveBenchCountersToOpp.prefix)) && (!fx.moveBenchCountersToOpp.tag || x.card.tags?.includes(fx.moveBenchCountersToOpp.tag))) && o.active) { // Extended Damagriiigus
        const mcOpt = typeof fx.moveBenchCountersToOpp === 'object' ? fx.moveBenchCountersToOpp : {}; // Rocket Mirror: from a Team Rocket's PokAcmon, onto the Active only
        const from = await this.pickMon(p, 'heal', p.bench.filter((x) => x.damage && (!mcOpt.prefix || x.name.startsWith(mcOpt.prefix)) && (!mcOpt.tag || x.card.tags?.includes(mcOpt.tag))), 'prompt.q.moveCountersFrom', { c: atk.name }, 'Move all damage counters from which of your Benched PokAcmon?', (x) => x.damage);
        const to = from && (await this.pickMon(p, 'snipe', mcOpt.activeOnly ? [o.active] : this.allMons(o), 'prompt.q.moveCountersTo', { c: atk.name }, "Put them on which of the opponent's PokAcmon?", (x) => (x.hpLeft <= from.damage ? 50 : 0) + (x.card.prizes || 1) * 5));
        if (from && to) {
          const n = from.damage;
          from.damage = 0;
          await this.spread(a, [[to, n]], { counters: true });
          this.log('log.counters', { n: n / 10, list: to.name }, 'dmg');
        }
      }
      if (fx.reorderOppTop && o.deck.length) { // Disruptive Radar: look at the top N of the opponent's deck, put them back in any order
        const top = o.deck.splice(-Math.min(fx.reorderOppTop, o.deck.length));
        const order = [];
        while (top.length > 1) {
          const x = await this.pickCard(p, 'search', top, 'prompt.q.reorderTop', { c: atk.name, k: order.length + 1 }, 'Choose the card to put back next (the last one you choose ends up on top).', { look: top, unique: false, ai: (y) => (y.kind === 'energy' ? 2 : y.ttype === 'supporter' ? 0 : 1) });
          order.push(...top.splice(top.indexOf(x || top[0]), 1));
        }
        order.push(...top);
        o.deck.push(...order);
        this.plog(p, 'log.reordered', { n: order.length });
      }
      if (fx.moveOppActiveEnergyToBench && o.active?.energy.length && o.bench.length && !this.effectsBlocked(o.active) &&
        (await this.yesNo(p, 'prompt.q.jammingWing', { c: atk.name }, "Move an Energy from the opponent's Active PokAcmon to one of their Benched PokAcmon?", 1))) { // Jamming Wing
        const from = o.active;
        const en = await this.chooseEnergy(p, from, from.energy, 'prompt.q.moveFrom', `Move which Energy from ${from.name}?`);
        const to = await this.pickMon(p, 'sabrinaTo', o.bench, 'prompt.q.moveTo', { c: atk.name }, 'Move it onto which of their Benched PokAcmon?', (x) => -x.card.attacks.length);
        if (en && to) { to.energy.push(...from.energy.splice(from.energy.indexOf(en), 1)); this.log('log.energyMoved', { a: from.name, b: to.name, t: { $type: en.energyType } }); }
      }
      if (fx.evilIncineration && this.allMons(p).includes(a)) { // discard a Team Rocket's Energy; if you do, the opponent's Active and its cards go to the discard pile
        const tr = a.energy.find((en) => en.special === 'teamRocket');
        if (tr) {
          p.discard.push(...a.energy.splice(a.energy.indexOf(tr), 1));
          const t = o.active;
          if (t && !this.effectsBlocked(t)) { o.discard.push(...this.removeFromPlay(o, t)); this.plog(o, 'log.fossilDiscarded', { m: t.name }); await this.refillActive(); }
        }
      }
      if (fx.peekOppPrize && o.prizes.length) { // Searching Eyes: look at 1 of the opponent's face-down Prize cards
        const x = o.prizes[Math.floor(Math.random() * o.prizes.length)];
        this.plog(p, 'log.peekPrize', { c: this.secret(p, C(x)) });
      }
      if (fx.drawBottom && p.deck.length) { // Upside-Down Draw: from the bottom of the deck
        const got = p.deck.splice(0, Math.min(fx.drawBottom, p.deck.length));
        p.hand.push(...got);
        this.plog(p, 'log.t.drewN', { n: got.length });
      }
      if (fx.snipeSplit && this.allMons(o).length) { // Oil Salvo: choose N times (repeats allowed), damage each time, no W/R
        const plan = new Map();
        for (let k = 0; k < fx.snipeSplit.times; k++) {
          const t = await this.pickMon(p, 'snipe', this.allMons(o), 'prompt.q.snipeSplit', { c: atk.name, k: k + 1, n: fx.snipeSplit.times }, `Choice ${k + 1} of ${fx.snipeSplit.times}: which of the opponent's PokAcmon takes ${fx.snipeSplit.n} damage?`, (x) => (x.hpLeft - (plan.get(x) || 0) <= fx.snipeSplit.n ? 50 : 0) + (x.card.prizes || 1) * 5 - (plan.get(x) || 0) / 100);
          if (t) plan.set(t, (plan.get(t) || 0) + fx.snipeSplit.n);
        }
        if (plan.size) { await this.spread(a, [...plan]); this.log('log.benchSnipe', { n: fx.snipeSplit.n, list: [...plan.keys()].map((x) => x.name).join(', ') }, 'dmg'); }
      }
      if (fx.moveEnergyToBenchN && p.bench.length && this.allMons(p).includes(a) && a.energy.length) { // Jet Cyclone: N Energy to 1 Benched PokAcmon
        const t = await this.pickMon(p, 'sabrinaTo', p.bench, 'prompt.q.moveTo', { c: atk.name }, 'Move the Energy onto which Benched PokAcmon?', (x) => x.card.attacks.length - x.energy.length * 0.1);
        for (let k = 0; k < fx.moveEnergyToBenchN && a.energy.length && t; k++) {
          const en = a.energy.length === 1 ? a.energy[0] : await this.chooseEnergy(p, a, a.energy, 'prompt.q.moveFrom', `Move which Energy to ${t.name}?`);
          t.energy.push(...a.energy.splice(a.energy.indexOf(en), 1));
          this.log('log.energyMoved', { a: a.name, b: t.name, t: { $type: en.energyType } });
        }
      }
      if (fx.nextBaseFor) { a.effects.nextBase = { ...fx.nextBaseFor, from: this.turn, expires: this.turn + 2 }; this.log('log.focusBase', { m: a.name, atk: fx.nextBaseFor.atk, n: fx.nextBaseFor.n }, 'status'); } // Focus Energy
      if (fx.searchTType && p.deck.some((y) => y.ttype === fx.searchTType)) { // Procurement: an Item card from the deck
        const x = await this.pickCard(p, 'search', p.deck.filter((y) => y.ttype === fx.searchTType), 'prompt.q.searchAny', { c: atk.name }, 'Choose a card from your deck.', { ai: () => 1 });
        if (x) { p.hand.push(this.searchDeck(p, x)); this.plog(p, 'log.t.got', { c: atk.name, got: C(x) }); }
        this.shuffleDeck(p);
      }
      if (fx.statusIfHeadsAtLeast && this.multiHeads >= fx.statusIfHeadsAtLeast.n && d && o.active === d && !this.effectsBlocked(d)) this.applyStatus(d, fx.statusIfHeadsAtLeast.s); // Scale Hurricane (Butterfree, JTG)
      if (fx.statusIfAnyHeads && this.multiHeads > 0 && d && o.active === d && !this.effectsBlocked(d)) this.applyStatus(d, fx.statusIfAnyHeads); // Double Freeze
      if (fx.scoopBench && p.bench.length) { // Happy Return: a Benched PokAcmon and its cards back to the hand
        const t = await this.pickMon(p, 'promote', p.bench, 'prompt.q.scoopBench', { c: atk.name }, 'Put which Benched PokAcmon (and its cards) into your hand?', (x) => x.damage - x.energy.length * 5);
        if (t) { p.hand.push(...this.removeFromPlay(p, t)); this.plog(p, 'log.toHand', { m: t.name }); }
      }
      if (fx.zapTools && this.zapped && d && o.active === d && !this.effectsBlocked(d)) { this.applyStatus(d, 'paralyzed'); this.zapped = false; }
      if (fx.selfDamageFlipKO && this.allMons(p).includes(a)) { // Thump-Thump Boom: this PokAcmon takes the damage, then a coin: heads KOs the opponent's Active
        await this.hit(null, a, fx.selfDamageFlipKO); a.damage += fx.selfDamageFlipKO; this.log('log.recoil', { m: a.name, n: fx.selfDamageFlipKO }, 'dmg');
        const t = o.active;
        if (t && (await this.flip('attack', { atk: atk.name }, [{ key: 'coin.o.koActive', params: {} }, { key: 'coin.o.nothing', params: {} }])) && !this.effectsBlocked(t)) { t.damage = Math.max(t.damage, t.maxHp); this.log('log.hydraBreath', { m: t.name }, 'dmg'); }
      }
      if (fx.discardOwnThenOpp && p.hand.length) { // Hacking: discard a card from your hand; if you do, the opponent discards one of theirs
        const mine = await this.pickCard(p, 'discard', p.hand, 'prompt.q.discard1', { c: atk.name }, 'Choose a card from your hand to discard.', { none: true, unique: false, ai: (y) => (y.kind === 'energy' ? 1 : 0) });
        if (mine) {
          p.discard.push(this.takeFromHand(p, mine));
          const x = o.hand.length && (await this.pickCard(o, 'discard', o.hand, 'prompt.q.discard1', { c: atk.name }, 'Your opponent made you discard: choose a card from your hand.', { unique: false, ai: (y) => (y.kind === 'energy' ? 1 : 0) }));
          if (x) { o.discard.push(this.takeFromHand(o, x)); this.plog(o, 'log.randomDiscard', { c: C(x) }); }
        }
      }
      if (fx.randomOppHandToDeck && o.hand.length) { // Paw-cket Pilfer
        const x = o.hand.splice(Math.floor(Math.random() * o.hand.length), 1)[0];
        o.deck.push(x); this.shuffleDeck(o);
        this.plog(o, 'log.handShuffled', { n: 1 });
      }
      if (fx.bothTailsSelf && this.allMons(p).includes(a)) { // Reckless Abandon: 2 coins, both tails hurts this PokAcmon
        let tails = 0;
        for (let k = 0; k < 2; k++) if (!(await this.flip('multi', { atk: atk.name, i: k + 1, n: 2, so: k - tails }, [{ key: 'coin.o.nothing', params: {} }, { key: 'coin.o.self', params: { m: a.name, n: fx.bothTailsSelf } }]))) tails++;
        if (tails === 2) { await this.hit(null, a, fx.bothTailsSelf); a.damage += fx.bothTailsSelf; this.log('log.recoil', { m: a.name, n: fx.bothTailsSelf }, 'dmg'); }
      }
      if (fx.moveTypeEnergyFree && this.allMons(p).length > 1) { // Iron Shake-Up: move any amount of Energy of the type among your PokAcmon
        for (let k = 0; k < 30; k++) {
          const pool = this.allMons(p).flatMap((x) => x.energy.filter((en) => en.energyType === fx.moveTypeEnergyFree));
          const en = await this.pickCard(p, 'discard', pool, 'prompt.q.moveFrom', { c: atk.name }, `Move which ${fx.moveTypeEnergyFree} Energy? (Choose nothing to stop.)`, { none: true, unique: false, ai: () => -2 });
          if (!en) break;
          const from = this.allMons(p).find((x) => x.energy.includes(en));
          const to = await this.pickMon(p, 'sabrinaTo', this.allMons(p).filter((x) => x !== from), 'prompt.q.moveTo', { c: atk.name }, 'Move it onto which PokAcmon?', (x) => (x === p.active ? 2 : 0));
          if (!to) break;
          to.energy.push(...from.energy.splice(from.energy.indexOf(en), 1));
          this.log('log.energyMoved', { a: from.name, b: to.name, t: { $type: en.energyType } });
        }
      }
      if (fx.corrosive && d && o.active === d && !this.effectsBlocked(d)) { d.effects.corrosive = { expires: this.turn + 1 }; this.log('log.corrosive', { m: d.name }, 'status'); } // Corrosive Sludge
      if (fx.snipeBenchPerCounters && o.bench.some((x) => x.damage)) { // Strike the Sleeper: 20 per damage counter on that Benched PokAcmon
        const t = await this.pickMon(p, 'snipe', o.bench.filter((x) => x.damage && !this.effectsBlocked(x)), 'prompt.q.snipeAny', { c: atk.name, n: fx.snipeBenchPerCounters }, "Choose one of the opponent's damaged Benched PokAcmon.", (x) => (x.hpLeft <= x.counters * fx.snipeBenchPerCounters ? 50 : 0) + x.counters);
        if (t) { const n = fx.snipeBenchPerCounters * t.counters; await this.spread(a, [[t, n]]); this.log('log.benchSnipe', { n, list: t.name }, 'dmg'); }
      }
      if (fx.evolveTypeFromDeck) { // Dark Awakening: up to N of your PokAcmon of a type evolve from the deck
        const done = new Set();
        for (let k = 0; k < fx.evolveTypeFromDeck.n; k++) {
          const pool = this.allMons(p).filter((x) => !done.has(x) && x.card.type === fx.evolveTypeFromDeck.type && p.deck.some((y) => y.kind === 'pokemon' && y.evolvesFrom === x.name));
          if (!pool.length) break;
          const b = await this.pickMonOrNone(p, 'evolveWhich', pool, 'prompt.q.evolveWhich', { c: atk.name }, 'Which Pokémon evolves from your deck?', (x) => x.card.stage + 2, -1, { may: true }); // a deck search may fail
          if (!b) break;
          done.add(b);
          const options = p.deck.filter((x) => x.kind === 'pokemon' && x.evolvesFrom === b.name);
          const evo = options.length > 1 ? await this.pickCard(p, 'search', options, 'prompt.q.searchPokemon', { c: atk.name }, 'Choose the Evolution card.', { ai: (y) => y.hp }) : options[0];
          await this.evolveMon(p, b, evo, { fromDeck: true });
        }
        this.shuffleDeck(p);
      }
      if (fx.attachDiscardSelf && this.allMons(p).includes(a)) await this.attachFromDiscard(p, [a], fx.attachDiscardSelf.n, (y) => basicEnergy(y) && y.energyType === fx.attachDiscardSelf.type, atk.name, { upTo: true }); // Regi Charge
      if (fx.healOwnAll) for (const x of this.allMons(p)) await this.heal(x, fx.healOwnAll); // Shining Feathers
      if (fx.searchPrefix) { // Swim Together: up to N PokAcmon whose name starts with the prefix
        let n = 0;
        for (let k = 0; k < fx.searchPrefix.n; k++) {
          const x = await this.pickCard(p, 'search', p.deck.filter((y) => y.kind === 'pokemon' && y.name.startsWith(fx.searchPrefix.prefix)), 'prompt.q.searchPokemon', { c: atk.name }, 'Choose a PokAcmon from your deck.', { of: fx.searchPrefix.n, none: k > 0, ai: (y) => y.stage + 1 });
          if (!x) break;
          p.hand.push(this.searchDeck(p, x)); n++;
        }
        this.shuffleDeck(p);
        this.plog(p, 'log.t.drewN', { n });
      }
      if (fx.healOwnBasics) for (const x of this.allMons(p).filter((y) => y.card.stage === 0)) await this.heal(x, fx.healOwnBasics); // Healing Wrapping
      if (fx.oppDiscardHand && o.hand.length) { // Tighten Up: the opponent chooses which cards to discard
        for (let k = 0; k < fx.oppDiscardHand + (fx.oppDiscardEvolvedBonus && a.effects.evolvedNow ? fx.oppDiscardEvolvedBonus : 0) && o.hand.length; k++) { // Sudden Scorching (Salazzle SCR): more if it evolved this turn
          const x = await this.pickCard(o, 'discard', o.hand, 'prompt.q.discard1', { c: atk.name }, 'Your opponent made you discard: choose a card from your hand.', { unique: false, ai: (y) => (y.kind === 'energy' ? 1 : 0) });
          if (!x) break;
          o.discard.push(this.takeFromHand(o, x));
          this.plog(o, 'log.randomDiscard', { c: C(x) });
        }
      }
      if (fx.searchNamedAll) { // Dream Calling: any number of cards with that name
        const got = p.deck.filter((y) => y.name === fx.searchNamedAll);
        for (const y of got) p.hand.push(this.searchDeck(p, y));
        this.shuffleDeck(p);
        this.plog(p, 'log.t.drewN', { n: got.length });
      }
      if (fx.moveOppEnergy && this.allMons(o).length > 1 && this.allMons(o).some((x) => x.energy.length)) { // Slight Shift
        const from = await this.pickMon(p, 'chargeFrom', this.allMons(o).filter((x) => x.energy.length), 'prompt.q.moveFrom', { c: atk.name }, "Move an Energy away from which of the opponent's PokAcmon?", (x) => (x === o.active ? 3 : 0) + x.energy.length);
        const to = await this.pickMon(p, 'sabrinaTo', this.allMons(o).filter((x) => x !== from), 'prompt.q.moveTo', { c: atk.name }, 'Move it onto which of their PokAcmon?', (x) => (x === o.active ? -5 : 0) - x.energy.length);
        if (from && to) {
          const en = await this.chooseEnergy(p, from, from.energy, 'prompt.q.moveFrom', `Move which Energy from ${from.name}?`);
          if (en) { to.energy.push(...from.energy.splice(from.energy.indexOf(en), 1)); this.log('log.energyMoved', { a: from.name, b: to.name, t: { $type: en.energyType } }); }
        }
      }
      if (fx.benchPerOppPrizes && o.bench.length) { // Blizzard Burst: 10 to each Benched PokAcmon per Prize card the opponent has taken
        const n = fx.benchPerOppPrizes * this.prizesTaken(o);
        if (n) { await this.spread(a, o.bench.map((x) => [x, n])); this.log('log.benchSnipe', { n, list: o.bench.map((x) => x.name).join(', ') }, 'dmg'); }
      }
      if (fx.bringDown) { // Inteleon (MEG): the Pok\u00e9mon in play with the least HP remaining (not this one) is Knocked Out
        const pool = [...this.allMons(p), ...this.allMons(o)].filter((x) => x !== a && x.hpLeft > 0);
        const low = pool.length ? Math.min(...pool.map((x) => x.hpLeft)) : 0;
        const tied = pool.filter((x) => x.hpLeft === low);
        const t = tied.length > 1 ? await this.pickMon(p, 'snipe', tied, 'prompt.q.bringDown', { c: atk.name }, 'Which Pok\u00e9mon with the least HP remaining is Knocked Out?', (x) => (this.allMons(o).includes(x) ? 10 + (x.card.prizes || 1) : -10)) : tied[0];
        if (t && !(this.allMons(o).includes(t) && this.effectsBlocked(t))) { t.damage = Math.max(t.damage, t.maxHp); this.log('log.bringDown', { m: t.name }, 'dmg'); }
      }
      if (fx.koIfDefBasic && d && o.active === d && d.card.stage === 0 && !this.effectsBlocked(d)) { d.damage = Math.max(d.damage, d.maxHp); this.log('log.axeBlast', { m: d.name }, 'dmg'); } // Axe Blast
      if (fx.koIfDefCondition && d && o.active === d && d.conditions().length && !this.effectsBlocked(d)) { d.damage = Math.max(d.damage, d.maxHp); this.log('log.abyssEye', { m: d.name }, 'dmg'); } // Abyss Eye
      if (fx.dittoTransform && this.allMons(p).includes(a) && p.deck.some((y) => y.kind === 'pokemon') &&
        (await this.flip('attack', { atk: atk.name }, [{ key: 'coin.o.transform', params: {} }, { key: 'coin.o.nothing', params: {} }]))) {
        // Surprisingly Transform: a PokAcmon from the deck takes Ditto's place; everything on Ditto stays; Ditto goes into the deck.
        const x = await this.pickCard(p, 'search', p.deck.filter((y) => y.kind === 'pokemon'), 'prompt.q.searchPokemon', { c: atk.name }, 'Choose a PokAcmon from your deck to switch with Ditto.', { ai: (y) => (y.hp || 0) + (y.prizes ? 50 : 0) });
        if (x) {
          const old = a.stack.splice(0, a.stack.length, this.searchDeck(p, x));
          p.deck.push(...old);
          this.shuffleDeck(p);
          this.log('log.transformed', { m: old.at(-1).name, to: a.name }, 'status');
        }
      }
      if (fx.flipUntilTailsRemoveEnergy && d && o.active === d && d.energy.length) { // Hyper Whirlpool: an Energy from the Defending Pokémon per heads
        let heads = 0;
        while (heads < 20 && (await this.flip('untilTails', { atk: atk.name, so: heads }, [{ key: 'coin.o.removeEnergy', params: {} }, { key: 'coin.o.stop', params: {} }]))) heads++;
        for (let k = 0; k < heads && d.energy.length && !this.effectsBlocked(d); k++) {
          const x = await this.pickCard(p, 'discard', d.energy, 'prompt.q.oppEnergyDiscard', { c: atk.name }, "Choose an Energy to discard from the opponent's Active Pokémon.", { unique: false, ai: (y) => (y.special ? 2 : 1) });
          o.discard.push(...d.energy.splice(d.energy.indexOf(x), 1)); this.log('log.toolOff', { m: d.name, c: C(x) }, 'status');
        }
      }
      if (fx.flipMillOpp && o.deck.length) { // Snip Snip (Crawdaunt TWM): N coins, the top card of the opponent's deck per heads
        let heads = 0;
        for (let k = 0; k < fx.flipMillOpp; k++) if (await this.flip('multi', { atk: atk.name, i: k + 1, n: fx.flipMillOpp, so: heads }, [{ key: 'coin.o.millOpp', params: {} }, { key: 'coin.o.nothing', params: {} }])) heads++;
        if (heads) for (const x of o.deck.splice(-Math.min(heads, o.deck.length))) { o.discard.push(x); this.plog(o, 'log.milledCard', { c: C(x) }); }
      }
      if (fx.flipUntilTailsMillOpp && o.deck.length) { // Wreak Havoc: the top card of the opponent's deck per heads
        let heads = 0;
        while (heads < 20 && (await this.flip('untilTails', { atk: atk.name, so: heads }, [{ key: 'coin.o.millOpp', params: {} }, { key: 'coin.o.stop', params: {} }]))) heads++;
        if (heads) for (const x of o.deck.splice(-Math.min(heads, o.deck.length))) { o.discard.push(x); this.plog(o, 'log.milledCard', { c: C(x) }); }
      }
      if (fx.flipUntilTailsHandShuffle && o.hand.length) { // Horrifying Bite: a random card from the opponent's hand into their deck per heads
        let heads = 0;
        while (heads < 20 && (await this.flip('untilTails', { atk: atk.name, so: heads }, [{ key: 'coin.o.handShuffle', params: {} }, { key: 'coin.o.stop', params: {} }]))) heads++;
        let n = 0;
        for (let k = 0; k < heads && o.hand.length; k++) { o.deck.push(...o.hand.splice(Math.floor(Math.random() * o.hand.length), 1)); n++; }
        if (n) { this.shuffleDeck(o); this.plog(o, 'log.handShuffled', { n }); }
      }
      if (fx.incisors && d && this.allMons(o).includes(d) && !this.effectsBlocked(d)) d.effects.incisors = { expires: this.turn + 1 }; // Electrified Incisors
      if (fx.countersPerHand && o.active && !this.effectsBlocked(o.active)) { // Powerful Hand: damage counters, not damage
        const n = fx.countersPerHand * p.hand.length;
        if (n) { await this.spread(a, [[o.active, n * 10]], { counters: true }); this.log('log.counters', { n, list: o.active.name }, 'dmg'); }
      }
      if (fx.searchAttachEachBench) { // Overflowing Wishes: a basic Energy of the type for each Benched PokAcmon
        for (const m of [...p.bench]) {
          const en = p.deck.find((x) => basicEnergy(x) && x.energyType === fx.searchAttachEachBench);
          if (!en) break;
          await this.hooks.onAttach?.({ p: p.idx, mon: m.id, card: en });
          m.energy.push(this.searchDeck(p, en));
          this.plog(p, 'log.energy', { c: C(en), m: m.name });
        }
        this.shuffleDeck(p);
      }
      if (fx.searchCombo) { // Traverse Time: up to N cards, any mix of PokAcmon of a type and Stadiums
        const ok = (y) => (y.kind === 'pokemon' && y.type === fx.searchCombo.type) || (fx.searchCombo.stadium && y.ttype === 'stadium') || (fx.searchCombo.energy && basicEnergy(y) && y.energyType === fx.searchCombo.type); // energy: Licking Catch (Heatmor, WHT)
        let n = 0;
        for (let k = 0; k < fx.searchCombo.n; k++) {
          const x = await this.pickCard(p, 'search', p.deck.filter(ok), 'prompt.q.searchAny', { c: atk.name }, 'Choose a card from your deck.', { of: fx.searchCombo.n, none: true, ai: (y) => (y.kind === 'pokemon' ? 2 + y.stage : 1) });
          if (!x) break;
          p.hand.push(this.searchDeck(p, x)); n++;
        }
        this.shuffleDeck(p);
        this.plog(p, 'log.t.drewN', { n });
      }
      if (fx.flipShuffleOpp && this.allMons(o).length && (await this.flip('attack', { atk: atk.name }, [{ key: 'coin.o.shuffleOpp', params: {} }, { key: 'coin.o.nothing', params: {} }]))) {
        // Reversing Gust: one of the opponent's PokAcmon and all attached cards go back into their deck.
        const t = await this.pickMon(p, 'snipe', this.allMons(o), 'prompt.q.shuffleOpp', { c: atk.name }, "Shuffle which of the opponent's PokAcmon into their deck?", (x) => (x.card.prizes || 1) * 10 + x.energy.length * 5 + x.card.stage * 3);
        if (t) {
          o.deck.push(...this.removeFromPlay(o, t));
          this.shuffleDeck(o);
          this.plog(o, 'log.shuffledIn', { m: t.name });
          await this.refillActive();
        }
      }
      if (fx.deltaGift) { // Delta Gift: a basic Energy from the deck for each of your PokAcmon with a Mega Rayquaza Cap
        for (const m of this.allMons(p).filter((x) => tool(x, fx.deltaGift))) {
          const en = await this.pickCard(p, 'search', p.deck.filter(basicEnergy), 'prompt.q.searchEnergy', { c: atk.name }, `Choose a basic Energy to attach to ${m.name}.`, { none: true, ai: () => 1 });
          if (!en) break;
          await this.hooks.onAttach?.({ p: p.idx, mon: m.id, card: en });
          m.energy.push(this.searchDeck(p, en));
          this.plog(p, 'log.energy', { c: C(en), m: m.name });
        }
        this.shuffleDeck(p);
      }
      if (fx.rewarm) { // Rewarm: the counted Energy go back into the deck
        const back = p.discard.filter((x) => basicEnergy(x) && x.energyType === fx.rewarm.type);
        if (back.length) { for (const x of back) p.discard.splice(p.discard.indexOf(x), 1); p.deck.push(...back); this.shuffleDeck(p); this.plog(p, 'log.rewarm', { n: back.length }); }
      }
      if (fx.flipNoAttackDef && d && this.allMons(o).includes(d) && !this.effectsBlocked(d) && (await this.flip('attack', { atk: atk.name }, [{ key: 'coin.o.noAttack', params: {} }, { key: 'coin.o.nothing', params: {} }]))) { d.effects.noAttackAll = { expires: this.turn + 1 }; this.log('log.noAttackAll', { m: d.name }, 'status'); } // Aromatic Stomps (Oinkologne, JTG)
      if (fx.noAttackDef && d && this.allMons(o).includes(d) && !this.effectsBlocked(d)) { d.effects.noAttackAll = { expires: this.turn + 1 }; this.log('log.noAttackAll', { m: d.name }, 'status'); }
      if (fx.shieldEffects) { a.effects.noEffects = { expires: this.turn + 1 }; this.log('log.noEffectsOn', { m: a.name }, 'status'); }
      if (fx.callAny && p.bench.length < this.benchMax(p)) {
        for (let k = 0; k < fx.callAny.n && p.bench.length < this.benchMax(p); k++) {
          const ok = (y) => isBasic(y) && (!fx.callAny.prefix || y.name.startsWith(fx.callAny.prefix)) && (!fx.callAny.tag || y.tags?.includes(fx.callAny.tag)) && (!fx.callAny.type || y.type === fx.callAny.type) && (!fx.callAny.name || y.name === fx.callAny.name); // type: Geo Gate (Psychic) // Summoning Sign: Steven's Pokémon only; Keep Calling: Rapid Strike
          const x = await this.pickCard(p, 'search', p.deck.filter(ok), 'prompt.q.callFamily', { c: atk.name }, 'Choose a Basic Pokémon to put onto your Bench.', { of: fx.callAny.n, none: true, ai: (y) => y.hp + (y.prizes ? 50 : 0) });
          if (!x) break;
          await this.benchFromDeck(p, x);
          p.flags.calledNow = true; // Strike and Run: switch only if Pokémon were benched
          if (fx.callAny.moveEnergy && a.energy.length && this.allMons(p).includes(a)) { // Inviting Kiss (Jynx TWM): an Energy from this Pokémon to the new one
            const nb = p.bench[p.bench.length - 1], en = await this.chooseEnergy(p, a, a.energy, 'prompt.q.removeWhichEnergy', 'Which Energy do you move to the new Benched Pokémon?');
            if (en && nb) { nb.energy.push(...a.energy.splice(a.energy.indexOf(en), 1)); this.log('log.energyMoved', { a: a.name, b: nb.name, t: { $type: en.energyType } }); }
          }
        }
        this.shuffleDeck(p);
      }
      if (fx.healAny) {
        const hurt = this.allMons(p).filter((x) => x.damage);
        const t = await this.pickMon(p, 'heal', hurt, 'prompt.q.healWhich', { c: atk.name, n: fx.healAny }, `Heal ${fx.healAny} damage from which Pokémon?`, (x) => x.damage);
        if (t) await this.heal(t, fx.healAny);
      }
      if (fx.discardOppToolsSpecial) for (const x of this.allMons(o).filter((y) => !this.effectsBlocked(y))) { // Corrosive Liquid
        if (x.tools.length) { o.discard.push(...x.tools.splice(0).map((t) => t.card)); this.log('log.toolsDiscarded', { m: x.name }, 'status'); }
        const sp = x.energy.filter((en) => en.special);
        if (sp.length) { x.energy = x.energy.filter((en) => !sp.includes(en)); o.discard.push(...sp); this.log('log.discardedAll', { m: x.name, n: sp.length }, 'status'); }
      }
      if (fx.topBenchAny) { // Trick Portal: look at the top N, put any number of Basic Pokémon from them onto the Bench
        const top = p.deck.slice(-fx.topBenchAny);
        for (let k = 0; k < top.length && p.bench.length < this.benchMax(p); k++) {
          const x = await this.pickCard(p, 'search', top.filter((y) => y.kind === 'pokemon' && y.stage === 0 && !y.fossil && p.deck.includes(y)), 'prompt.q.searchPokemon', { c: atk.name }, 'Put a Basic Pokémon onto your Bench (or none to stop)?', { of: this.benchMax(p) - p.bench.length, look: top, none: true, ai: () => 1 });
          if (!x) break;
          await this.benchFromDeck(p, x);
        }
        this.shuffleDeck(p);
      }
      if (fx.oppHandBasicsToBench && o.hand.length) { // Welcome Dance: up to N Basic Pokémon from the opponent's hand onto their Bench
        this.plog(p, 'log.t.sawHand', { list: o.hand.map((x) => x.name).join(', ') || '-', c: atk.name });
        for (let k = 0; k < fx.oppHandBasicsToBench && o.bench.length < MAX_BENCH; k++) {
          const x = await this.pickCard(p, 'search', o.hand.filter((y) => isBasic(y)), 'prompt.q.darkInvitation', { c: atk.name }, "Put a Basic Pokémon from the opponent's hand onto their Bench?", { none: true, look: o.hand, ai: (y) => -y.hp });
          if (!x) break;
          o.hand.splice(o.hand.indexOf(x), 1); const nm = new Mon(x, this.turn); o.bench.push(nm); this.plog(o, 'log.bench', { c: C(x) }); await this.modernBenched(o, nm);
        }
      }
      if (fx.reorderEitherTop) { // Future Sight: the top N of either deck, put back in any order
        const q = (await this.yesNo(p, 'prompt.q.futureSightOwn', { c: atk.name }, "Look at your own deck? (No: the opponent's deck)", 1)) ? p : o;
        const top = q.deck.splice(-Math.min(fx.reorderEitherTop, q.deck.length)), order = [];
        while (top.length > 1) { const x = await this.pickCard(p, 'search', top, 'prompt.q.reorderTop', { c: atk.name, k: order.length + 1 }, 'Choose the card to put back next (the last one you choose ends up on top).', { look: top, unique: false, ai: () => 1 }); order.push(...top.splice(top.indexOf(x || top[0]), 1)); }
        order.push(...top); q.deck.push(...order);
      }
      if (fx.optDiscardBenchAll && o.bench.length && this.allMons(p).includes(a)) { // Surging Strikes: may discard an Energy of a type to hit each Benched Pokémon
        const sp = fx.optDiscardBenchAll, i = a.energy.findLastIndex((en) => en.energyType === sp.type);
        if (i >= 0 && (await this.yesNo(p, 'prompt.q.optDiscardStatus', { c: atk.name, n: 1 }, `Discard a ${sp.type} Energy to do ${sp.n} damage to each Benched Pokémon?`, 1))) {
          p.discard.push(...a.energy.splice(i, 1));
          await this.spread(a, o.bench.map((x) => [x, sp.n])); this.log('log.benchSnipe', { n: sp.n, list: o.bench.map((x) => x.name).join(', ') }, 'dmg');
        }
      }
      if (fx.twoToHp) { // Toxic Gem: counters on 2 of the opponent's Pokémon until N HP is left
        const pool = this.allMons(o).filter((x) => x.hpLeft > fx.twoToHp && !this.effectsBlocked(x));
        for (let k = 0; k < 2 && pool.length; k++) {
          const t = await this.pickMon(p, 'snipe', pool, 'prompt.q.counters', { c: atk.name, n: 0 }, `Put damage counters on which Pokémon (until ${fx.twoToHp} HP is left)?`, (x) => x.hpLeft + (x.card.prizes || 1) * 20);
          if (!t) break; pool.splice(pool.indexOf(t), 1);
          const n = t.hpLeft - fx.twoToHp; await this.spread(a, [[t, n]], { counters: true }); this.log('log.counters', { n: n / 10, list: t.name }, 'dmg');
        }
      }
      if (fx.shuffleDefEnergyMay && d && o.active === d && d.energy.length && !this.effectsBlocked(d) && (await this.yesNo(p, 'prompt.q.optDiscardStatus', { c: atk.name, n: fx.shuffleDefEnergyMay }, "Shuffle Energy from the opponent's Active Pokémon into their deck?", 1))) { // Desert Wind
        for (let k = 0; k < fx.shuffleDefEnergyMay && d.energy.length; k++) { const en = await this.chooseEnergy(p, d, d.energy, 'prompt.q.moveFrom', `Shuffle which Energy from ${d.name}?`); if (!en) break; o.deck.push(...d.energy.splice(d.energy.indexOf(en), 1)); }
        shuffle(o.deck); this.log('log.energyRemoved', { m: d.name, c: C(o.deck[o.deck.length - 1]) });
      }
      if (fx.koOppHpLE) for (const x of this.allMons(o).filter((y) => y.hpLeft <= fx.koOppHpLE && !this.effectsBlocked(y))) { x.damage = Math.max(x.damage, x.maxHp); this.log('log.terminalPeriod', { m: x.name }, 'dmg'); } // Soul Destroyer
      if (fx.shuffleAllEnergySelf && this.allMons(p).includes(a) && a.energy.length) { const n = a.energy.length; p.deck.push(...a.energy.splice(0)); this.shuffleDeck(p); this.plog(p, 'log.t.shuffledBack', { c: atk.name, n }); } // Sonic Ripper
      if (fx.koExtraPrize && d && d.damage >= d.maxHp) d.extraPrize = fx.koExtraPrize; // Mysterious Signal: KO'd by this attack's damage
      if (fx.devolveOppOne) { // Mystical Eyes (Espathra SSP): devolve 1 of the opponent's evolved Pokémon
        const t = await this.pickMon(p, 'snipe', this.allMons(o).filter((y) => y.stack.length > 1 && !this.effectsBlocked(y)), 'prompt.q.devolveWhich', { c: atk.name }, "Devolve which of the opponent's Pokémon?", (x) => x.card.stage * 10 + (x.card.prizes || 1) * 5);
        if (t) { const top = t.stack.pop(); o.hand.push(top); t.status = {}; this.log('log.devolved', { m: top.name, to: t.name }, 'status'); }
      }
      if (fx.devolveOppAll) for (const x of this.allMons(o).filter((y) => y.stack.length > 1 && !this.effectsBlocked(y))) { // Miraculous Shine
        const top = x.stack.pop(); x.status = {};
        if (fx.devolveOppAll === 'deck') { o.deck.push(top); this.log('log.devolvedDeck', { m: top.name, to: x.name }, 'status'); } else { o.hand.push(top); this.log('log.devolved', { m: top.name, to: x.name }, 'status'); }
      }
      if (fx.devolveOppAll === 'deck') this.shuffleDeck(o); // Amazez (Espeon ex, PRE)
      if (fx.healAllBoth) for (const x of this.players.flatMap((q) => this.allMons(q))) if (x.damage) await this.heal(x, fx.healAllBoth); // Gentle Light
      if (fx.healBenchTag) { // Supportive Singing: heal 1 of your Benched Pokémon with the tag (Ancient)
        const hurt = p.bench.filter((x) => x.damage && x.card.tags?.includes(fx.healBenchTag.tag));
        const t = await this.pickMon(p, 'heal', hurt, 'prompt.q.healWhich', { c: atk.name, n: fx.healBenchTag.n }, `Heal ${fx.healBenchTag.n} damage from which Pokémon?`, (x) => x.damage);
        if (t) await this.heal(t, fx.healBenchTag.n);
      }
      if (fx.doubleOppCounters) { // Snow Coating: double the damage counters on each of the opponent's Pokémon
        const hits = this.allMons(o).filter((x) => x.counters && !this.effectsBlocked(x)).map((x) => [x, x.counters * 10]);
        if (hits.length) { await this.spread(a, hits, { counters: true }); this.log('log.counters', { n: hits.reduce((s, h) => s + h[1] / 10, 0), list: hits.map((h) => h[0].name).join(', ') }, 'dmg'); }
      }
      if (fx.selfVuln && this.allMons(p).includes(a)) a.effects.selfVuln = { n: fx.selfVuln, expires: this.turn + 2 }; // Plunging Headbutt
      if (fx.repulsorAxe && this.allMons(p).includes(a)) a.effects.repulsor = { expires: this.turn + 2, n: fx.repulsorAxe === true ? 80 : fx.repulsorAxe }; // Repulsor Axe: during the opponent's next turn
      if (fx.pollenPrizes && d && o.active === d && this.allMons(o).includes(d)) d.effects.pollen = { turn: this.turn, n: fx.pollenPrizes, expires: this.turn + 3 }; // Plentiful Pollen
      if (fx.attachDiscardAny) await this.attachFromDiscard(p, this.allMons(p), fx.attachDiscardAny.n, (x) => basicEnergy(x) && (!fx.attachDiscardAny.type || x.energyType === fx.attachDiscardAny.type), atk.name, { upTo: /up to/i.test(atk.text || '') });
      if (fx.attachDiscardBench && p.bench.length) await this.attachFromDiscard(p, fx.attachDiscardBench.one && p.bench.length > 1 && p.discard.some((x) => basicEnergy(x)) ? [await this.pickMon(p, 'attachTo', p.bench, 'prompt.q.attachTo', { c: atk.name }, 'Attach them to which Benched Pokémon?', (x) => x.card.hp)].filter(Boolean) : p.bench, fx.attachDiscardBench.n || 1, (x) => basicEnergy(x) && (!fx.attachDiscardBench.type || x.energyType === fx.attachDiscardBench.type), atk.name, { upTo: !!fx.attachDiscardBench.n, instant: true });
      if (fx.searchBasicEnergy) {
        let n = 0;
        const taken = new Set(); // distinct: Colorful Catch (Eevee SFA), different types
        for (let k = 0; k < fx.searchBasicEnergy.n; k++) {
          const ok0 = fx.searchBasicEnergy.any ? (x) => x.kind === 'energy' : fx.searchBasicEnergy.type ? (x) => x.kind === 'energy' && x.energyType === fx.searchBasicEnergy.type : basicEnergy; // any: Parabolic Charge (Heliolisk SSP), Special Energy too
          const ok = (x) => ok0(x) && !(fx.searchBasicEnergy.distinct && taken.has(x.energyType)); // Water Reserve: "Water Energy cards"
          const en = await this.pickCard(p, 'search', p.deck.filter(ok), 'prompt.q.searchEnergy', { c: atk.name }, 'Choose a basic Energy from your deck.', { of: fx.searchBasicEnergy.n, none: true, ai: () => 1 });
          if (!en) break;
          taken.add(en.energyType);
          p.hand.push(p.deck.splice(p.deck.indexOf(en), 1)[0]); n++;
        }
        this.shuffleDeck(p);
        this.plog(p, 'log.energiesFound', { n });
      }
      if (fx.searchAttach && typeof fx.searchAttach === 'object') {
        let n = 0;
        for (let k = 0; k < fx.searchAttach.n; k++) {
          const ok = fx.searchAttach.any ? (x) => x.kind === 'energy' : fx.searchAttach.basic ? basicEnergy : (x) => basicEnergy(x) && x.energyType === fx.searchAttach.type; // any: "an Energy card"
          const en = await this.pickCard(p, 'search', p.deck.filter(ok), 'prompt.q.searchEnergy', { c: atk.name }, 'Choose an Energy to attach.', { of: fx.searchAttach.n, none: true, ai: (x) => (x.special ? 2 : 1) });
          if (!en) break;
          await this.hooks.onAttach?.({ p: p.idx, mon: a.id, card: en });
          a.energy.push(this.searchDeck(p, en)); n++;
        }
        this.plog(p, 'log.energiesFound', { n });
        if (n && fx.searchAttach.poisonSelf && this.allMons(p).includes(a)) this.applyStatus(a, 'poisoned'); // Poisonous Musculature
      }
      if (fx.searchAttachBench && p.bench.length) {
        for (let k = 0; k < fx.searchAttachBench.n; k++) {
          // Helping Hand: any basic Energy (the player chooses which).
          const en = fx.searchAttachBench.type ? p.deck.find((x) => basicEnergy(x) && x.energyType === fx.searchAttachBench.type)
            : await this.pickCard(p, 'search', p.deck.filter(fx.searchAttachBench.any ? (x) => x.kind === 'energy' : basicEnergy), 'prompt.q.searchEnergy', { c: atk.name }, 'Choose an Energy to attach.', { of: fx.searchAttachBench.n, ai: (x) => (x.special ? 2 : 1) }); // any: "an Energy card"
          if (!en) break;
          const t = await this.pickMon(p, 'attachTo', p.bench, 'prompt.q.attachTo', { c: atk.name }, 'Attach the Energy to which Benched Pokémon?', (x) => -this.energyGap(x) * -1);
          await this.hooks.onAttach?.({ p: p.idx, mon: t.id, card: en });
          t.energy.push(this.searchDeck(p, en));
        }
      }
      if (fx.coordinatedPack) {
        for (const b of p.bench.filter((x) => x.name === 'Houndour')) {
          const en = p.deck.find((x) => basicEnergy(x) && x.energyType === 'Darkness');
          if (!en) break;
          await this.hooks.onAttach?.({ p: p.idx, mon: b.id, card: en });
          b.energy.push(this.searchDeck(p, en));
        }
        this.shuffleDeck(p);
      }
      if (fx.moveEnergyToBench && p.bench.length && this.allMons(p).includes(a)) {
        const pick = fx.moveEnergyToBench.all ? [...a.energy] : a.energy.filter((en) => !fx.moveEnergyToBench.type || en.energyType === fx.moveEnergyToBench.type).slice(0, fx.moveEnergyToBench.n);
        // Energy Slap: "you may move all Energy" — keep them when the attacker should stay powered up.
        const move = pick.length && (!fx.moveEnergyToBench.may || (await this.yesNo(p, 'prompt.q.moveAllEnergy', { c: atk.name, m: a.name }, `Move all Energy from ${a.name} to one of your Benched Pokémon?`, a.hpLeft <= 60 ? 1 : -1)));
        if (move) {
          const t = await this.pickMon(p, 'attachTo', p.bench, 'prompt.q.attachTo', { c: atk.name }, 'Move the Energy onto which Benched Pokémon?', (x) => -this.energyGap(x) * -1);
          for (const en of pick) a.energy.splice(a.energy.indexOf(en), 1);
          t.energy.push(...pick);
          this.plog(p, 'log.energyMovedN', { n: pick.length, m: t.name });
        }
      }
      if (fx.attachFromHand && p.hand.some((x) => x.kind === 'energy')) {
        const en = await this.pickCard(p, 'discard', p.hand.filter((x) => x.kind === 'energy'), 'prompt.q.energyFromHand', { c: atk.name }, 'Choose an Energy card from your hand to attach.', { unique: false, ai: () => 1 });
        const t = await this.pickMon(p, 'attachTo', this.allMons(p), 'prompt.q.attachTo', { c: atk.name }, 'Attach it to which Pokémon?', (x) => -this.energyGap(x) * -1);
        await this.hooks.onAttach?.({ p: p.idx, mon: t.id, card: en });
        t.energy.push(this.takeFromHand(p, en));
        await this.oldCemetery(t);
      }
      if (fx.drawToMatch) this.plog(p, 'log.t.drewN', { n: this.draw(p, Math.max(0, o.hand.length - p.hand.length)) });
      if (fx.trainerFromDiscard) {
        const x = await this.pickCard(p, 'search', p.discard.filter((y) => y.kind === 'trainer'), 'prompt.q.fromDiscard', { c: atk.name }, 'Choose a Trainer card from your discard pile.', { ai: (y) => (y.ttype === 'supporter' ? 2 : 1) });
        if (x) { p.hand.push(this.pullFromDiscard(p, x)); this.plog(p, 'log.t.got', { c: atk.name, got: C(x) }); }
      }
      if (fx.discardStadium && this.stadium) {
        const mine = this.stadium.owner === p.idx;
        let go = !fx.discardStadium.may;
        if (!go) {
          const id = await this.pick(p, 'yesno', 'prompt.gen.title', 'prompt.q.discardStadium', [
            { id: 'yes', label: { key: 'opt.yes' }, en: 'Discard the Stadium in play.', ai: mine ? 0 : 1 },
            { id: 'no', label: { key: 'opt.no' }, en: 'Keep it.', ai: mine ? 1 : 0 }], { params: { c: C(this.stadium.card) }, en: 'Discard the Stadium in play?' });
          go = id === 'yes';
        }
        if (go) { this.players[this.stadium.owner].discard.push(this.stadium.card); this.log('log.stadiumOff', { c: C(this.stadium.card) }); this.stadium = null; }
      }
      if (fx.placeCounters) {
        const pool = (fx.placeCounters.bench ? o.bench : this.allMons(o)).filter((x) => !this.effectsBlocked(x));
        const plan = new Map();
        for (let k = 0; k < fx.placeCounters.n && pool.length; k++) {
          const left = (x) => x.hpLeft - (plan.get(x) || 0);
          const live = pool; // counters may go past the HP left (only the Knock Out matters)
          const t = await this.pickMon(p, 'counter', live, 'prompt.q.counterK', { c: atk.name, k: k + 1, n: fx.placeCounters.n }, `Place damage counter ${k + 1} of ${fx.placeCounters.n} on which of the opponent's Pokémon?`,
            (x) => (left(x) <= 0 ? -1000 : left(x) <= 10 ? 100 : 0) + (x.card.prizes ? 20 : 0) - left(x) / 10);
          plan.set(t, (plan.get(t) || 0) + 10);
        }
        if (plan.size) {
          await this.spread(a, [...plan], { counters: true });
          this.log('log.countersMany', { list: [...plan].map(([x, n]) => `${x.name} ×${n / 10}`).join(', ') }, 'dmg');
        }
      }
      if (fx.snipeMulti) {
        const pool = [...this.allMons(o)], picked = [];
        for (let k = 0; k < fx.snipeMulti.count && pool.length; k++) {
          const t = await this.pickMon(p, 'snipe', pool, 'prompt.q.snipeAny', { c: atk.name, n: fx.snipeMulti.n }, `Choose an opponent's Pokémon to take ${fx.snipeMulti.n} damage.`, (x) => (x.hpLeft <= fx.snipeMulti.n ? 60 : 0) + (x.card.prizes ? 10 : 0) - x.hpLeft / 10);
          pool.splice(pool.indexOf(t), 1);
          picked.push(t);
        }
        await this.spread(a, picked.map((x) => [x, x === o.active && !fx.snipeMulti.noWR ? this.finalDamage(a, x, fx.snipeMulti.n).dmg : fx.snipeMulti.n]));
        this.log('log.benchSnipe', { n: fx.snipeMulti.n, list: names(picked) }, 'dmg');
      }
      if (fx.moonglowReverse) {
        const mine = this.allMons(p).filter((x) => x.damage);
        const t = await this.pickMon(p, 'snipe', this.allMons(o).filter((x) => !this.effectsBlocked(x)), 'prompt.q.counters', { c: atk.name, n: 2 * mine.length }, "Move the damage counters onto which of the opponent's Pokémon?", (x) => -x.hpLeft);
        let n = 0;
        for (const x of mine) { const k = Math.min(20, x.damage); x.damage -= k; n += k; }
        if (t && n) { await this.spread(a, [[t, n]], { counters: true }); this.log('log.counters', { n: n / 10, list: t.name }, 'dmg'); }
      }
      if (fx.tmEvolution) {
        // Up to 2 Benched Pokémon evolve straight from the deck.
        const done = new Set();
        for (let k = 0; k < (fx.tmEvolution === true ? 2 : fx.tmEvolution); k++) { // a number: up to that many (Cellular Ascension: each Benched one)
          // Recomputed each time: the first evolution may have used the only matching card in the deck.
          const pool = p.bench.filter((x) => !done.has(x) && p.deck.some((y) => y.kind === 'pokemon' && y.evolvesFrom === x.name));
          if (!pool.length) break;
          const b = await this.pickMonOrNone(p, 'evolveWhich', pool, 'prompt.q.evolveWhich', { c: atk.name }, 'Which Benched Pokémon evolves from your deck?', (x) => x.card.stage + 2, -1, { may: true }); // a deck search may fail
          if (!b) break;
          done.add(b);
          const options = p.deck.filter((x) => x.kind === 'pokemon' && x.evolvesFrom === b.name);
          const evo = options.length > 1 ? await this.pickCard(p, 'search', options, 'prompt.q.searchPokemon', { c: atk.name }, 'Choose the Evolution card.', { ai: (y) => y.hp }) : options[0];
          await this.evolveMon(p, b, evo, { fromDeck: true });
        }
        this.shuffleDeck(p);
      }
      if (fx.tmDevolution) {
        for (const x of this.allMons(o)) {
          if (x.stack.length < 2 || this.effectsBlocked(x)) continue;
          const top = x.stack.pop();
          o.hand.push(top);
          x.status = {};
          this.log('log.devolved', { m: top.name, to: x.name }, 'status');
        }
      }
      if (fx.switchSelfMay || fx.switchSelfMust) {
        if (p.bench.length && p.active === a) {
          let go = !!fx.switchSelfMust;
          if (!go) {
            const id = await this.pick(p, 'yesno', 'prompt.gen.title', 'prompt.q.switchMay', [
              { id: 'yes', label: { key: 'opt.yes' }, en: 'Switch with a Benched Pokémon.', ai: a.hpLeft < 60 ? 2 : 0 },
              { id: 'no', label: { key: 'opt.no' }, en: 'Stay Active.', ai: 1 }], { params: { c: atk.name }, en: 'Switch this Pokémon with one of your Benched Pokémon?' });
            go = id === 'yes';
          }
          if (go) {
            const t = await this.pickMon(p, 'promote', p.bench, 'prompt.q.switchSelf', { c: atk.name }, 'Choose which Benched Pokémon switches in.', (x) => x.hpLeft / 10 + x.energy.length * 5);
            this.swapActive(p, t);
            this.plog(p, 'log.t.switched', { m: p.active.name });
            await this.becameActive(p);
          }
        }
      }
      if (fx.selfToHand && this.allMons(p).includes(a) && p.bench.length) {
        const id = await this.pick(p, 'yesno', 'prompt.gen.title', 'prompt.q.selfToHand', [
          { id: 'yes', label: { key: 'opt.yes' }, en: 'Put this Pokémon into your hand.', ai: a.damage > 60 ? 2 : 0 },
          { id: 'no', label: { key: 'opt.no' }, en: 'Leave it in play.', ai: 1 }], { params: { c: atk.name, m: a.name }, en: 'Put this Pokémon back into your hand (its attached cards are discarded)?' });
        if (id === 'yes') {
          const stack = [...a.stack], rest = [...a.energy, ...a.tools.map((x) => x.card)];
          this.removeFromPlay(p, a);
          p.hand.push(...stack);
          p.discard.push(...rest);
          this.plog(p, 'log.toHand', { m: a.name });
        }
      }
      await this.megaAfter(p, o, a, d, atk, fx, dealt);
    },

    // When a Pokémon is Knocked Out by an attack: Electrical Grounding.
    async modernOnKO(q, m) {
      if (this.koBy && this.ownerOf(this.koBy) !== q && tool(m, 'bondingSash') && m.card.tags?.includes('Mega') && q.deck.length) { // Bonding Sash: any card from the deck into the hand
        const x = await this.pickCard(q, 'search', q.deck, 'prompt.q.searchAny', { c: 'Bonding Sash' }, 'Choose any card from your deck to put into your hand.', { ai: (y) => (y.ttype === 'supporter' ? 4 : y.kind === 'pokemon' ? 3 : 1) });
        if (x) { q.hand.push(this.searchDeck(q, x)); this.plog(q, 'log.t.got', { c: 'Bonding Sash', got: this.secret(q, C(x)) }); }
        shuffle(q.deck);
      }
      if (this.koBy && this.ownerOf(this.koBy) !== q && q.active === m && tool(m, 'heavyBaton') && this.retreatCost(q, m) === 4 && q.bench.length) { // Heavy Baton: up to 3 Basic Energy to the Bench
        for (const en of m.energy.filter(basicEnergy).slice(0, 3)) {
          const t = await this.pickMonOrNone(q, 'attachTo', q.bench, 'prompt.q.attachTo', { c: 'Heavy Baton' }, `Move ${en.name} to which Benched Pokémon?`, (x) => 5 - x.energy.length, -1, { may: true }); // Heavy Baton: "you may"
          if (!t) break;
          t.energy.push(...m.energy.splice(m.energy.indexOf(en), 1));
          this.log('log.energyMoved', { a: m.name, b: t.name, t: { $type: en.energyType } });
        }
      }
      if (this.koBy && this.ownerOf(this.koBy) !== q && q.active === m && m.card.powerKind === 'photonCord' && this.powerOn(m) && q.bench.length && m.energy.some((en) => basicEnergy(en) && en.energyType === 'Lightning')) { // Photon Cord (Miraidon, MEP): up to 2 Basic Lightning Energy to 1 Benched Pokémon
        const t = await this.pickMonOrNone(q, 'attachTo', q.bench, 'prompt.q.attachTo', { c: m.card.power.name }, 'Move up to 2 Basic Lightning Energy to which Benched Pokémon?', (x) => 5 - x.energy.length, -1, { may: true });
        if (t) for (const en of m.energy.filter((y) => basicEnergy(y) && y.energyType === 'Lightning').slice(0, 2)) {
          t.energy.push(...m.energy.splice(m.energy.indexOf(en), 1));
          this.log('log.energyMoved', { a: m.name, b: t.name, t: { $type: en.energyType } });
        }
      }
      if (this.koBy && this.ownerOf(this.koBy) !== q && tool(m, 'amuletOfHope') && q.deck.length) { // Amulet of Hope: up to 3 cards from the deck into the hand
        let n = 0;
        for (let k = 0; k < 3 && q.deck.length; k++) {
          const x = await this.pickCard(q, 'search', q.deck, 'prompt.q.searchAny', { c: 'Amulet of Hope' }, 'Choose any card from your deck to put into your hand.', { of: 3, none: k > 0, ai: (y) => (y.tkind === 'rareCandy' ? 5 : y.ttype === 'supporter' ? 4 : y.kind === 'pokemon' && y.stage > 0 ? 3 : 1) });
          if (!x) break;
          q.hand.push(this.searchDeck(q, x)); n++;
        }
        this.shuffleDeck(q);
        if (n) this.plog(q, 'log.t.drewN', { n });
      }
      this.megaOnKO(q, m);
      await this.smOnKO(q, m); // Wishful Baton, Energy Grounding
      if (!m.energy.some((en) => en.energyType === 'Lightning')) return;
      const r = q.bench.find((x) => x !== m && x.card.powerKind === 'electricalGrounding' && this.powerOn(x));
      if (!r) return;
      const i = m.energy.findIndex((en) => en.energyType === 'Lightning');
      r.energy.push(...m.energy.splice(i, 1));
      this.log('log.grounding', { m: r.name, from: m.name }, 'status');
    },
  });
}
