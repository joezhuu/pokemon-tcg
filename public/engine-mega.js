// Cards of the newest decks (Mega Evolution Battle and League Battle Decks, Rival and Deluxe Battle Decks),
// installed on the Game class by engine.js on top of the modern rules in engine-modern.js.
// Mega Evolution Pokémon ex give up 3 Prize cards; Ancient and Future Pokémon have their own Trainers and Tools.

export function installMega(Game, { Mon, shuffle, C, isBasic, MAX_BENCH, CARDS }) {
  const basicEnergy = (x) => x.kind === 'energy' && !x.special;
  const tool = (m, k) => m.effTools.some((t) => t.card.tool === k);
  const tagged = (c, tag) => !!c?.tags?.includes(tag);
  const isEx = (c) => tagged(c, 'ex'); // Pokémon ex (Mega Evolution Pokémon ex too), not Pokémon V
  const isMega = (c) => tagged(c, 'Mega');
  const ofType = (type) => (x) => basicEnergy(x) && x.energyType === type;

  Object.assign(Game.prototype, {
    // ---------------- Passive effects ----------------
    megaAttackBonus(a, q) {
      let n = 0;
      if (q?.flags.ppp && a.card.type === 'Fighting') n += 30;          // Premium Power Pro
      if (q?.flags.heatBoost && a.card.type === 'Fire') n += 30;       // Heat Boost
      if (tool(a, 'futureBooster') && tagged(a.card, 'Future')) n += 20;
      if (a.card.powerKind === 'loseCool' && this.powerOn(a) && a.counters >= 2) n += 120; // Lose Cool (Annihilape, DRI)
      if (a.card.powerKind === 'excitedPower' && q && this.allMons(q).some((x) => isMega(x.card) && x.card.type === 'Darkness')) n += 120;
      if (q && (a.card.type === 'Grass' || a.card.type === 'Fire')) n += 20 * this.allMons(q).filter((x) => x.card.powerKind === 'sunnyDay' && this.powerOn(x)).length; // Sunny Day (Lilligant, JTG)
      if (q) n += 20 * this.allMons(q).filter((x) => x.card.powerKind === 'regalCheer' && this.powerOn(x)).length; // Regal Cheer (Serperior ex)
      if (q && a.card.type === 'Fire' && a.card.stage > 0) n += 10 * this.allMons(q).filter((x) => x.card.powerKind === 'victoryCheer' && this.powerOn(x)).length; // Victory Cheer (Victini, SSP)
      if (q && a.name.startsWith("Cynthia's")) n += 30 * this.allMons(q).filter((x) => x.card.powerKind === 'cheerOnToGlory' && this.powerOn(x)).length; // Cheer On to Glory
      if (a.card.type === 'Fighting' && q) n += 30 * this.allMons(q).filter((x) => x.card.powerKind === 'powerfulASalt' && this.powerOn(x)).length; // Powerful a-Salt
      if (q && a.card.powerKind === 'synchroPulse' && this.powerOn(a) && q.hand.length === this.opp(q).hand.length) n += 80; // Synchro Pulse (Ampharos, MEP)
      if (a.name.startsWith("Hop's") && this.stadiumIs('postwick')) n += 30; // Postwick
      if (q && tagged(a.card, 'Future') && a.name !== 'Iron Crown ex') n += 20 * this.allMons(q).filter((x) => x.card.powerKind === 'cobaltCommand' && this.powerOn(x)).length; // Cobalt Command
      if (a.name.startsWith("Hop's") && tool(a, 'hopsChoiceBand')) n += 30; // Hop's Choice Band
      if (q && a.name.startsWith("Hop's") && this.allMons(q).some((x) => x.card.powerKind === 'extraHelpings' && this.powerOn(x))) n += 30; // Extra Helpings (Hop's Snorlax): doesn't stack
      if (a.card.type === 'Lightning') n += 20 * a.energy.filter((en) => en.special === 'voltaic').length; // Voltaic Lightning Energy
      return n + this.swshAttackBonus(a, q);
    },
    megaDefense(a, d, dmg, notes) {
      const q = this.ownerOf(d);
      let cut = 0;
      if (d.card.powerKind === 'diamondCoat') cut += 30;
      if (tool(d, 'customVest') && !isMega(d.card) && a && isMega(a.card)) cut += 60; // Custom Vest
      if (q && a && this.ownerOf(a) !== q) cut += 10 * this.allMons(q).filter((x) => x.card.powerKind === 'protectiveBell' && this.powerOn(x)).length; // Protective Bell (Bronzong, PRE)
      if (q && q.active?.card.powerKind === 'protectiveArmor' && this.powerOn(q.active) && a && this.ownerOf(a) !== q) cut += 10; // Protective Armor (Antique Armor Fossil Active)
      if (q && this.allMons(q).some((x) => x.card.powerKind === 'tundraWall' && this.powerOn(x)) && d.energyTypes.some((t) => typeof t === 'string' && t.includes('Water'))) cut += 50; // Tundra Wall (Aurorus): doesn't stack
      if (q && d.energyTypes.some((t) => t === 'Metal')) cut += 20 * this.allMons(q).filter((x) => x.card.powerKind === 'gearCoating' && this.powerOn(x)).length; // Gear Coating
      if (q && q.until.ironDefender >= this.turn && q !== this.current && d.card.type === 'Metal') cut += 30; // Iron Defender
      if (q && q.until.jasmine >= this.turn && q !== this.current) cut += 30; // Jasmine's Gaze
      const steven = d.name.startsWith("Steven's");
      if (steven && q?.bench.some((x) => x.card.powerKind === 'stonePalace')) cut += 30;
      if (steven && this.stadiumIs('graniteCave')) cut += 30;
      if (this.stadiumIs('lakeAcuity') && d.energyTypes.some((t) => t === 'Water' || t === 'Fighting')) cut += 20;
      if (cut) notes.push('reduce');
      return this.swshDefense(a, d, Math.max(0, dmg - cut), notes);
    },
    megaRetreat(p, m, c) {
      if (m.card.fossil) return 99; // an Antique Fossil can't retreat
      if (tool(m, 'airBalloon')) c -= 2;
      if (m.name === 'Psyduck' && this.stadiumIs('paradiseResort')) c -= 1; // Paradise Resort
      if (tool(m, 'futureBooster') && tagged(m.card, 'Future')) c = 0;
      if (m.card.powerKind === 'voltaicFloat' && m.energyTypes.includes('Lightning')) c = 0;
      return this.swshRetreat(p, m, c);
    },
    // Special Energy that may only stay on certain Pokémon (Team Rocket's Energy) is discarded anywhere else.
    checkEnergyRules() {
      // Festival Grounds: a Pokémon with any Energy attached recovers from all Special Conditions.
      if (this.stadiumIs('festivalGrounds')) for (const q of this.players) for (const m of this.allMons(q)) if (m.energy.length && m.conditions().length) { m.status = {}; this.log('log.cured', { m: m.name }, 'heal'); }
      for (const q of this.players) for (const m of this.allMons(q)) {
        // Rapid/Single/Fusion Strike Energy: only on their own kind of Pokémon.
        const bad = m.energy.filter((en) => (en.special === 'teamRocket' && !m.name.startsWith("Team Rocket's")) || (en.needsTag && !m.card.tags?.includes(en.needsTag)));
        if (!bad.length) continue;
        m.energy = m.energy.filter((en) => !bad.includes(en));
        q.discard.push(...bad);
        this.log('log.energyRemoved', { m: m.name, c: C(bad[0]) });
      }
    },
    // Life-Locked: while the opponent has it in play, your Active Pokémon can't be healed.
    healLocked(m) {
      const q = this.ownerOf(m);
      return !!q && q.active === m && this.allMons(this.opp(q)).some((x) => x.card.powerKind === 'lifeLocked' && this.powerOn(x));
    },
    statusImmune(m) {
      return this.modern && ((this.stadiumIs('festivalGrounds') && m.energy.length) || // Festival Grounds
        m.card.fossil || (tool(m, 'ancientBooster') && tagged(m.card, 'Ancient')) || (m.card.powerKind === 'saltyBody' && this.powerOn(m)) || // Antique Fossils; Salty Body (Garganacl ex SCR)
        (m.card.type === 'Water' && m.energy.some((en) => en.special === 'bubblyWater'))); // Bubbly Water Energy
    },

    // How many Prize cards a Knock Out gives (Mega Evolution ex 3, ex/V 2; Shadowy Concealment takes 1 off).
    prizeValue(q, m) {
      let n = m.card.prizes || 1;
      const by = this.koBy;
      if (by && isEx(by.card) && m.card.type === 'Darkness' && this.allMons(q).some((x) => x.card.powerKind === 'shadowyConcealment')) n = Math.max(0, n - 1);
      if (by && m.card.type === 'Colorless' && this.stadiumIs('legendarySummit')) n = Math.max(0, n - 1); // Legendary Summit: KO by an attack
      if (by && by.card.tera && q.active === m && this.ownerOf(by) !== q && this.ownerOf(by)?.flags.briar) n += 1; // Briar
      if (by && m.card.powerKind === 'ohNoYouDont' && this.powerOn(m) && this.ownerOf(by) !== q && this.allMons(q).some((x) => x !== m && x.name === 'Pecharunt ex')) n = Math.max(0, n - 1); // Oh No You Don't (Munkidori ex)
      if (by && tool(m, 'lilliesPearl') && m.name.startsWith("Lillie's") && this.ownerOf(by) !== q) n = Math.max(0, n - 1); // Lillie's Pearl
      if (m.card.powerKind === 'illusion' && this.powerOn(m) && q.hand.length === 5) return 0; // Illusion (Ninetales M7)
      if (by && m.extraPrize) n += m.extraPrize; // Mysterious Signal (Unown)
      if (by && q.active === m && by.name.startsWith("N's") && this.ownerOf(by) !== q && this.ownerOf(by)?.flags.antheaConcordia) n += 3; // Anthea & Concordia
      if (m.effects.pollen && this.turn === m.effects.pollen.turn + 2 && this.current !== q) n += m.effects.pollen.n; // Plentiful Pollen (Ribombee): KO'd during the attacker's next turn
      if (by && n > 0 && !q.legacyUsed && m.energy.some((en) => en.special === 'legacy') && this.ownerOf(by) !== q) { n -= 1; q.legacyUsed = true; } // Legacy Energy: once per game
      if (by && isEx(by.card) && m.card.powerKind === 'fragileHusk' && this.powerOn(m)) return 0; // Fragile Husk
      if (by && this.koAtkFx?.extraPrizeOnKO && this.ownerOf(by) !== q) n += 1; // Amp You Very Much (Iron Hands ex, PRE)
      if (by && by.card.powerKind === 'greedyEater' && this.powerOn(by) && m.card.stage === 0 && this.ownerOf(by) !== q) n += 1; // Greedy Eater
      return n + this.swshPrizeBonus(q, m);
    },

    // The Active Pokémon took damage from an attack: Punk Helmet and Automated Combat hit back.
    async megaOnDamaged(q, d, attacker, dealt = 0) {
      if (!attacker || q.active !== d) return;
      if (d.card.powerKind === 'smogSignals' && this.powerOn(d) && q.bench.length < this.benchMax(q)) { // Smog Signals: up to 2 "Koffing" PokAcmon from the deck onto the Bench
        let n = 0;
        for (let k = 0; k < 2 && q.bench.length < this.benchMax(q); k++) {
          const x = await this.pickCard(q, 'search', q.deck.filter((y) => y.kind === 'pokemon' && y.stage === 0 && y.name.includes('Koffing')), 'prompt.q.callFamily', { c: d.card.power.name }, 'Choose a Koffing to put onto your Bench.', { of: 2, none: true, ai: () => 1 });
          if (!x) break;
          await this.benchFromDeck(q, x); n++;
        }
        if (n) this.plog(q, 'log.ability', { m: d.name, pw: d.card.power.name });
        this.shuffleDeck(q);
      }
      if (d.card.powerKind === 'poisonPoint' && this.powerOn(d) && this.allMons(this.opp(q)).includes(attacker)) this.applyStatus(attacker, 'poisoned'); // Poison Point
      if (d.card.powerKind === 'incandescentBody' && this.powerOn(d) && q.active === d && this.allMons(this.opp(q)).includes(attacker)) this.applyStatus(attacker, 'burned'); // Incandescent Body (Heatran TWM)
      let n = 0;
      if (tool(d, 'punkHelmet') && d.card.type === 'Darkness') n += 40;
      if (d.card.type === 'Darkness') n += 10 * this.allMons(q).filter((x) => x.card.powerKind === 'spitefulSwirl' && this.powerOn(x)).length; // Spiteful Swirl (Spiritomb, MEG)
      if (d.card.powerKind === 'explodingNeedles' && this.powerOn(d) && d.damage >= d.maxHp) n += 60; // Exploding Needles (Maractus, JTG): only when Knocked Out
      if (d.card.powerKind === 'automatedCombat') n += 30;
      if (d.card.powerKind === 'counterattackingCrest' && this.powerOn(d)) n += 50; // Mega Scrafty ex
      const tbomb = d.effTools.find((t) => t.card.tool === 'tremendousBomb'); // Tremendous Bomb: 240+ damage from a Mega Evolution Pokémon ex
      if (tbomb && !isMega(d.card) && isMega(attacker.card) && dealt >= 240) { n += 120; d.tools.splice(d.tools.indexOf(tbomb), 1); q.discard.push(tbomb.card); this.log('log.toolOff', { m: d.name, c: C(tbomb.card) }, 'status'); }
      if (d.card.powerKind === 'needlyArmor' && this.powerOn(d)) n += 30 * d.energyTypes.filter((t) => t === 'Grass').length; // Needly Armor (Chesnaught)
      if (tool(d, 'trHypnotizer') && d.name.startsWith("Team Rocket's")) this.applyStatus(attacker, 'asleep'); // Team Rocket's Hypnotizer
      if (tool(d, 'adversityPolicy') && this.weaknessOf(d) === attacker.card.type) this.plog(q, 'log.t.drewN', { n: this.draw(q, 3) }); // Adversity Policy
      n += 20 * d.energy.filter((en) => en.special === 'spiky').length; // Spiky Energy
      if (tool(d, 'luckyHelmet')) this.plog(q, 'log.t.drewN', { n: this.draw(q, 2) }); // Lucky Helmet
      const ao = this.ownerOf(attacker);
      if (tool(d, 'handheldFan') && ao && attacker.energy.length && ao.bench.length) { // Handheld Fan: an Energy from the attacker to one of its Benched Pokémon
        const en = await this.pickCard(q, 'discard', attacker.energy, 'prompt.q.oppEnergyDiscard', { c: 'Handheld Fan' }, "Which Energy moves off the Attacking Pokémon?", { unique: false, ai: (y) => (y.special ? 2 : 1) });
        const to = await this.pickMon(q, 'attachTo', ao.bench, 'prompt.q.attachTo', { c: 'Handheld Fan' }, 'Move it to which of their Benched Pokémon?', (x) => -x.card.attacks.length - (x.card.prizes || 1));
        to.energy.push(...attacker.energy.splice(attacker.energy.indexOf(en), 1));
        this.log('log.energyMoved', { a: attacker.name, b: to.name, t: { $type: en.energyType } });
      }
      const bomb = d.effTools.find((t) => t.card.tool === 'deluxeBomb'); // Deluxe Bomb: 12 damage counters, then it is discarded
      if (bomb) { n += 120; d.tools.splice(d.tools.indexOf(bomb), 1); q.discard.push(bomb.card); this.log('log.toolOff', { m: d.name, c: C(bomb.card) }, 'status'); }
      if (d.effects.repulsor) n += d.effects.repulsor.n || 80; // Repulsor Axe (Iron Boulder ex): 8 damage counters on the Attacking Pokémon
      if (d.card.powerKind === 'pummelingPayback' && this.powerOn(d)) n += 20 * d.energyTypes.filter((t) => t === 'Metal').length; // Pummeling Payback (Orthworm ex)
      if (!n) return;
      await this.spread(d, [[attacker, n]], { counters: true });
      this.log('log.counters', { n: n / 10, list: attacker.name }, 'dmg');
    },

    // A Pokémon was put onto the Bench: Risky Ruins and Gapejaw Bog put damage counters on it.
    async modernBenched(p, m, { fromHand = false } = {}) {
      let n = 0;
      if (this.stadiumIs('riskyRuins') && m.card.stage === 0 && m.card.type !== 'Darkness' && this.current === p) n += 20;
      if (this.stadiumIs('gapejawBog') && fromHand) n += 20;
      if (!n) return;
      await this.spread(null, [[m, n]], { counters: true });
      this.log('log.counters', { n: n / 10, list: m.name }, 'dmg');
    },
    benchFromDeck(p, x) {
      const m = new Mon(this.searchDeck(p, x), this.turn);
      p.bench.push(m);
      this.plog(p, 'log.bench', { c: C(x) });
      return this.modernBenched(p, m);
    },

    // A Pokémon moved from the Bench to the Active Spot on its owner's turn: Tachyon Bits.
    async becameActive(p) {
      const m = p.active;
      if (!this.modern || !m || this.current !== p) return;
      m.effects.movedActive = { expires: this.turn }; // Gale Thrust
      // Buzzing Boost (Yanmega ex): moved up from the Bench, up to 3 basic Grass Energy from the deck onto it.
      if (m.card.powerKind === 'buzzingBoost' && this.powerOn(m) && !p.flags['buzz' + m.id] && p.deck.some(ofType('Grass')) &&
        (await this.yesNo(p, 'prompt.q.buzzingBoost', { c: m.card.power.name }, `${m.card.power.name}: attach up to 3 basic Grass Energy from your deck to ${m.name}?`, 1))) {
        p.flags['buzz' + m.id] = true;
        this.plog(p, 'log.ability', { m: m.name, pw: m.card.power.name });
        for (let k = 0; k < 3; k++) {
          const en = await this.pickCard(p, 'search', p.deck.filter(ofType('Grass')), 'prompt.q.searchEnergy', { c: m.card.power.name }, 'Choose a basic Grass Energy to attach.', { of: 3, none: k > 0, ai: () => 1 });
          if (!en) break;
          await this.hooks.onAttach?.({ p: p.idx, mon: m.id, card: en });
          m.energy.push(this.searchDeck(p, en));
        }
        this.shuffleDeck(p);
      }
      // Metal Road (Cobalion ex): moved up from the Bench, move any amount of Metal Energy from your other Pokémon to it.
      if (m.card.powerKind === 'metalRoad' && this.powerOn(m) && !p.flags['mroad' + m.id] && p.bench.some((x) => x.energy.some((en) => en.energyType === 'Metal')) &&
        (await this.yesNo(p, 'prompt.q.lustrousAssist', { c: m.card.power.name }, `${m.card.power.name}: move Metal Energy from your other Pokémon to ${m.name}?`, 1))) {
        p.flags['mroad' + m.id] = true;
        this.plog(p, 'log.ability', { m: m.name, pw: m.card.power.name });
        for (let k = 0; k < 30; k++) {
          const pool = p.bench.flatMap((x) => x.energy.filter((en) => en.energyType === 'Metal').map((en) => [x, en]));
          if (!pool.length) break;
          const en = await this.pickCard(p, 'search', pool.map((e) => e[1]), 'prompt.q.energyFromHand', { c: m.card.power.name }, 'Move which Metal Energy (or none to stop)?', { none: true, unique: false, ai: () => 1 });
          if (!en) break;
          const from = pool.find((e) => e[1] === en)[0];
          m.energy.push(...from.energy.splice(from.energy.indexOf(en), 1));
          this.log('log.energyMoved', { a: from.name, b: m.name, t: { $type: 'Metal' } });
        }
      }
      // Lustrous Assist (Latios): Mega Latias ex moved up from the Bench; move any Energy from the Bench to it.
      const latios = m.name === 'Mega Latias ex' && !p.flags.lustrous && p.bench.find((x) => x.card.powerKind === 'lustrousAssist' && this.powerOn(x));
      if (latios && p.bench.some((x) => x.energy.length) &&
        (await this.yesNo(p, 'prompt.q.lustrousAssist', { c: latios.card.power.name }, `${latios.card.power.name}: move Energy from your Benched PokAcmon to ${m.name}?`, 1))) {
        p.flags.lustrous = true;
        this.plog(p, 'log.ability', { m: latios.name, pw: latios.card.power.name });
        for (let k = 0; k < 30; k++) {
          const pool = p.bench.flatMap((x) => x.energy);
          const en = await this.pickCard(p, 'discard', pool, 'prompt.q.moveFrom', { c: latios.card.power.name }, `Move which Energy to ${m.name}? (Choose nothing to stop.)`, { none: k > 0, unique: false, ai: () => 1 });
          if (!en) break;
          const from = p.bench.find((x) => x.energy.includes(en));
          m.energy.push(...from.energy.splice(from.energy.indexOf(en), 1));
          this.log('log.energyMoved', { a: from.name, b: m.name, t: { $type: en.energyType } });
        }
      }
      // Fall Back to Reload (Clawitzer): it just moved to the Bench; attach up to 2 basic Water Energy from the hand to it.
      const back = this.movedToBench?.turn === this.turn ? this.movedToBench.m : null;
      this.movedToBench = null;
      // Zero to Hero (Palafin): it just moved to the Bench; swap it for a Palafin ex from the deck (everything stays on it).
      if (back && p.bench.includes(back) && back.card.powerKind === 'zeroToHero' && this.powerOn(back) && !p.flags['hero' + back.id] && p.deck.some((x) => x.name === 'Palafin ex')) {
        if (await this.yesNo(p, 'prompt.q.zeroToHero', { c: back.card.power.name }, 'Switch this Palafin for a Palafin ex from your deck?', 1)) {
          p.flags['hero' + back.id] = true;
          const ex = this.searchDeck(p, p.deck.find((x) => x.name === 'Palafin ex'));
          const old = back.stack[back.stack.length - 1];
          back.stack[back.stack.length - 1] = ex;
          p.deck.push(old); this.shuffleDeck(p);
          this.plog(p, 'log.ogresMask', { a: old.name, b: ex.name });
        }
      }
      if (back && p.bench.includes(back) && back.card.powerKind === 'fallBackToReload' && this.powerOn(back) && !p.flags['reload' + back.id] && p.hand.some(ofType('Water'))) {
        p.flags['reload' + back.id] = true;
        let n = 0;
        for (let k = 0; k < 2; k++) {
          const en = await this.pickCard(p, 'discard', p.hand.filter(ofType('Water')), 'prompt.q.energyFromHand', { c: back.card.power.name }, `You may attach a basic Water Energy from your hand to ${back.name}.`, { of: 2, none: true, unique: false, ai: () => 1 });
          if (!en) break;
          await this.attachHandCard(p, en, back); n++;
        }
        if (n) this.plog(p, 'log.ability', { m: back.name, pw: back.card.power.name });
      }
      await this.swshBecameActive(p, m); // Libero
      if (m.card.powerKind !== 'tachyonBits' || p.flags.tachyon) return;
      p.flags.tachyon = true;
      const o = this.opp(p);
      const t = await this.pickMon(p, 'snipe', this.allMons(o), 'prompt.q.counters', { c: m.card.power.name, n: 2 }, "Put 2 damage counters on which of the opponent's Pokémon?", (x) => (x.hpLeft <= 20 ? 50 : 0) - x.hpLeft / 10);
      this.plog(p, 'log.ability', { m: m.name, pw: m.card.power.name });
      await this.spread(m, [[t, 20]], { counters: true });
      this.log('log.counters', { n: 2, list: t.name }, 'dmg');
    },

    // ---------------- Abilities ----------------
    async megaOnEvolve(p, m) {
      const k = m.card.powerKind, o = this.opp(p);
      const say = () => this.plog(p, 'log.ability', { m: m.name, pw: m.card.power.name });
      if (k === 'sandyFlapping') { this.sandyFlapping(p, m); return true; }
      if (k === 'wickedTail') { // Ambipom: 2 coins, a random card from the opponent's hand into their deck per heads
        if (!o.hand.length || !(await this.yesNo(p, 'prompt.q.wickedTail', { c: m.card.power.name }, 'Flip 2 coins for Wicked Tail?', 1))) return true;
        say();
        let heads = 0;
        for (let k2 = 0; k2 < 2; k2++) if (await this.flip('power', { pw: m.card.power.name }, [{ key: 'coin.o.shuffleIn', params: { m: '?' } }, { key: 'coin.o.nothing', params: {} }])) heads++;
        for (let k2 = 0; k2 < heads && o.hand.length; k2++) { const x = o.hand.splice(Math.floor(Math.random() * o.hand.length), 1)[0]; o.deck.push(x); this.plog(o, 'log.t.revealed', { c: C(x) }); }
        if (heads) this.shuffleDeck(o);
        return true;
      }
      if (k === 'timeToChowDown') { // Dachsbun ex: heal all damage from each Evolution Pokémon; those healed lose all their Energy
        const hurt = this.allMons(p).filter((x) => x.card.stage > 0 && x.damage && !this.healLocked(x));
        if (!hurt.length || !(await this.yesNo(p, 'prompt.q.chowDown', { c: m.card.power.name, n: hurt.length }, `Heal all damage from ${hurt.length} Evolution Pokémon (they discard all their Energy)?`, hurt.reduce((s, x) => s + x.damage, 0) >= 100 ? 1 : 0))) return true;
        say();
        for (const x of hurt) { await this.heal(x, x.damage); if (x.energy.length) { const n = x.energy.length; p.discard.push(...x.energy.splice(0)); this.log('log.discardedAll', { m: x.name, n }, 'status'); } }
        return true;
      }
      if (k === 'assembleAlloy') { // Archaludon ex: up to 2 Basic Metal Energy from the discard pile to your Metal Pokémon
        const targets = this.allMons(p).filter((x) => x.card.type === 'Metal');
        if (targets.length && p.discard.some(ofType('Metal'))) { say(); await this.attachFromDiscard(p, targets, 2, ofType('Metal'), m.card.power.name, { upTo: true }); }
        return true;
      }
      if (k === 'invitingWink') { // Lillie's Ribombee: any number of Basic Pokémon from the opponent's hand onto their Bench
        if (!o.hand.length || o.bench.length >= this.benchMax(o)) return true;
        say();
        this.plog(p, 'log.t.sawHand', { list: o.hand.map((x) => x.name).join(', ') || '-', c: m.card.power.name });
        while (o.bench.length < this.benchMax(o)) {
          const pool = o.hand.filter((y) => y.kind === 'pokemon' && y.stage === 0 && !y.fossil);
          if (!pool.length) break;
          const x = await this.pickCard(p, 'search', pool, 'prompt.q.invitingWink', { c: m.card.power.name }, "Choose a Basic Pokémon from the opponent's hand to put onto their Bench.", { none: true, look: o.hand, unique: false, ai: (y) => 100 - y.hp });
          if (!x) break;
          o.hand.splice(o.hand.indexOf(x), 1); o.bench.push(new Mon(x, this.turn)); this.plog(o, 'log.bench', { c: C(x) });
        }
        return true;
      }
      if (k === 'waftingHeal') { // Whimsicott (PRE): heal all damage from your Active Grass Pokémon, then discard all its Energy
        const t = p.active;
        if (!t || t.card.type !== 'Grass' || !t.damage || !(await this.yesNo(p, 'prompt.q.wickedTail', { c: m.card.power.name }, 'Use Wafting Heal?', t.damage >= 60 ? 1 : 0))) return true;
        say(); await this.heal(t, t.damage);
        if (t.energy.length) { const n = t.energy.length; p.discard.push(...t.energy.splice(0)); this.log('log.discardedAll', { m: t.name, n }, 'status'); }
        return true;
      }
      if (k === 'spikeClad') { // Lycanroc (JTG): up to 2 Spiky Energy from the discard pile onto this Pokémon
        if (!p.discard.some((y) => y.special === 'spiky') || !(await this.yesNo(p, 'prompt.q.wickedTail', { c: m.card.power.name }, 'Use Spike-Clad?', 1))) return true;
        say(); await this.attachFromDiscard(p, [m], 2, (y) => y.kind === 'energy' && y.special === 'spiky', m.card.power.name, { upTo: true });
        return true;
      }
      if (k === 'greedyOrder') { // Arven's Greedent: up to 2 Arven's Sandwich from the discard pile to the hand
        const got = p.discard.filter((y) => y.name === "Arven's Sandwich").slice(0, 2);
        if (got.length) { for (const y of got) p.hand.push(this.pullFromDiscard(p, y)); say(); }
        return true;
      }
      if (k === 'haphazardHammer') { // Tinkatuff (MEG): heads, discard an Energy from the opponent's Active Pok\u00e9mon
        const d = o.active;
        if (!d || !d.energy.length || !(await this.yesNo(p, 'prompt.q.wickedTail', { c: m.card.power.name }, 'Use Haphazard Hammer?', 1))) return true;
        say();
        if (await this.flip('power', { pw: m.card.power.name }, [{ key: 'coin.o.removeEnergy', params: {} }, { key: 'coin.o.nothing', params: {} }])) {
          const en = await this.chooseEnergy(p, d, d.energy, 'prompt.q.removeWhichEnergy', "Which of the opponent's Energy do you discard?");
          o.discard.push(...d.energy.splice(d.energy.indexOf(en), 1)); this.log('log.energyRemoved', { m: d.name, c: C(en) });
        }
        return true;
      }
      if (k === 'energyLeap') { // Xatu (M7): an Energy card from the opponent's hand onto one of their Pokémon
        const ens = o.hand.filter((y) => y.kind === 'energy');
        if (!ens.length || !(await this.yesNo(p, 'prompt.q.wickedTail', { c: m.card.power.name }, 'Use Energy Leap?', 1))) return true;
        say(); this.plog(p, 'log.t.sawHand', { list: o.hand.map((y) => y.name).join(', ') || '-', c: m.card.power.name });
        const en = await this.pickCard(p, 'search', ens, 'prompt.q.searchEnergy', { c: m.card.power.name }, "Choose an Energy card from the opponent's hand.", { look: o.hand, ai: () => 1 });
        const t = en && (await this.pickMon(p, 'attachTo', this.allMons(o), 'prompt.q.attachTo', { c: m.card.power.name }, `Attach ${en.name} to which of the opponent's Pokémon?`, (x) => (x === o.active ? 3 : 0)));
        if (t) { t.energy.push(...o.hand.splice(o.hand.indexOf(en), 1)); this.plog(o, 'log.energy', { c: C(en), m: t.name }); }
        return true;
      }
      if (k === 'castOffShell' || k === 'multiplyingCocoon') { // Ninjask: a Shedinja from the deck onto the Bench; Silcoon: a Silcoon or Cascoon
        const names = k === 'castOffShell' ? ['Shedinja'] : ['Silcoon', 'Cascoon'];
        const pool = p.deck.filter((y) => y.kind === 'pokemon' && names.includes(y.name));
        if (!pool.length || p.bench.length >= this.benchMax(p)) return true;
        const x = await this.pickCard(p, 'search', pool, 'prompt.q.castOffShell', { c: m.card.power.name }, 'You may put a Shedinja from your deck onto your Bench.', { none: true, ai: () => 1 });
        if (x) { say(); await this.benchFromDeck(p, x); }
        this.shuffleDeck(p);
        return true;
      }
      if (k === 'energizedSteps' || k === 'punkUp') {
        const found = k === 'punkUp' ? p.deck.filter(ofType('Darkness')).slice(0, 5) : p.deck.slice(-4).filter(basicEnergy);
        const targets = k === 'punkUp' ? this.allMons(p).filter((x) => x.name.startsWith("Marnie's")) : this.allMons(p);
        if (!found.length || !targets.length) return true;
        say();
        for (const en of found) {
          const t = await this.pickMon(p, 'attachTo', targets, 'prompt.q.attachTo', { c: m.card.power.name }, `Attach ${en.name} to which Pokémon?`, (x) => (x === m ? 3 : 0) + (x === p.active ? 2 : 0) - x.energyTypes.length * 0.5);
          await this.hooks.onAttach?.({ p: p.idx, mon: t.id, card: en });
          p.deck.splice(p.deck.indexOf(en), 1);
          t.energy.push(en);
        }
        this.shuffleDeck(p);
        this.plog(p, 'log.energiesFound', { n: found.length });
        return true;
      }
      if (k === 'heaveHoCatcher' || k === 'glitteringStar') { // Glittering Star Pattern (Ledian): only a Pokémon with 90 HP or less left
        const pool = k === 'glitteringStar' ? o.bench.filter((x) => x.hpLeft <= 90) : o.bench;
        if (!pool.length) return true;
        const t = await this.pickMonOrNone(p, 'lure', pool, 'prompt.lure.text', {}, "You may pull one of the opponent's Benched Pokémon into the Active Spot.", (x) => -x.hpLeft / 10 + (x.card.prizes ? 40 : 0) + 5);
        if (!t) return true;
        say();
        this.swapActive(o, t);
        this.log('log.lure', { m: t.name });
        return true;
      }
      return this.swshOnEvolve(p, m);
    },

    async megaOnBench(p, m) {
      const k = m.card.powerKind, o = this.opp(p);
      if (k === 'lastDitchCatch') {
        if (p.flags.lastDitch) return true;
        const x = await this.pickCard(p, 'search', p.deck.filter((y) => y.ttype === 'supporter'), 'prompt.q.searchSupporter', { c: m.card.power.name }, 'Choose a Supporter card from your deck.', { none: true, ai: (y) => (y.tkind === 'bossOrders' ? 3 : 1) });
        if (x) { p.flags.lastDitch = true; p.hand.push(this.searchDeck(p, x)); this.plog(p, 'log.ability', { m: m.name, pw: m.card.power.name }); }
        return true;
      }
      if (k === 'rulersRoar') { // look at the top 4: attach a basic Energy to this PokAcmon; the rest goes to the bottom
        if (!p.deck.length) return true;
        const top = p.deck.splice(-Math.min(4, p.deck.length));
        const en = await this.pickCard(p, 'search', top.filter(basicEnergy), 'prompt.q.searchEnergy', { c: m.card.power.name }, 'You may attach a basic Energy from the top 4 cards to this PokAcmon.', { look: top, none: true, ai: () => 1 });
        if (en) { top.splice(top.indexOf(en), 1); await this.hooks.onAttach?.({ p: p.idx, mon: m.id, card: en }); m.energy.push(en); this.plog(p, 'log.ability', { m: m.name, pw: m.card.power.name }); }
        shuffle(top);
        p.deck.unshift(...top);
        return true;
      }
      if (k === 'impromptuCarrier') { // Farfetch'd (TWM): a Pokémon Tool from the deck onto this Pokémon
        const pool = p.deck.filter((y) => y.ttype === 'tool');
        const x = !m.tools.length && pool.length ? await this.pickCard(p, 'search', pool, 'prompt.q.searchAny', { c: m.card.power.name }, 'Attach which Pokémon Tool from your deck?', { none: true, ai: () => 1 }) : null;
        if (x) { m.tools.push({ card: this.searchDeck(p, x), expires: 1e9 }); this.plog(p, 'log.ability', { m: m.name, pw: m.card.power.name }); this.plog(p, 'log.t.attach', { c: C(x), m: m.name }); }
        this.shuffleDeck(p);
        return true;
      }
      if (k === 'obligingHeal') { // Indeedee (SSP): heal 30 from the Active and cure its Special Conditions
        const a = p.active;
        if (a && (a.damage || Object.keys(a.status || {}).length) && (await this.yesNo(p, 'prompt.q.obligingHeal', { c: m.card.power.name }, `${m.card.power.name}: heal 30 damage from your Active Pokémon and cure its Special Conditions?`, 1))) {
          this.plog(p, 'log.ability', { m: m.name, pw: m.card.power.name });
          a.status = {}; await this.heal(a, 30);
        }
        return true;
      }
      if (k === 'flyingEntry') {
        const pool = [...o.bench], picked = [];
        for (let i = 0; i < 2 && pool.length; i++) {
          const t = await this.pickMon(p, 'snipe', pool, 'prompt.q.counters', { c: m.card.power.name, n: 1 }, "Put 1 damage counter on which of the opponent's Benched Pokémon?", (x) => (x.hpLeft <= 10 ? 50 : 0) - x.hpLeft / 10);
          pool.splice(pool.indexOf(t), 1);
          picked.push(t);
        }
        if (picked.length) {
          this.plog(p, 'log.ability', { m: m.name, pw: m.card.power.name });
          await this.spread(m, picked.map((x) => [x, 10]), { counters: true });
          this.log('log.counters', { n: 1, list: picked.map((x) => x.name).join(', ') }, 'dmg');
        }
        return true;
      }
      return this.swshOnBench(p, m);
    },

    megaAbilityAction(p, o, mon, kind, power, A, usable) {
      const handEnergy = (type) => p.hand.some((x) => basicEnergy(x) && (!type || x.energyType === type));
      const deckEnergy = (type) => p.deck.some((x) => basicEnergy(x) && (!type || x.energyType === type));
      switch (kind) {
        case 'lunarCycle':
          if (usable(mon) && !p.flags.lunarCycle && this.allMons(p).some((x) => x.name === 'Solrock') && handEnergy('Fighting') && p.deck.length)
            A('discard a basic Fighting Energy from your hand to draw 3 cards (you have Solrock in play). Once per turn.');
          break;
        case 'sinisterSurge':
          if (usable(mon) && deckEnergy('Darkness') && p.bench.some((x) => x.card.type === 'Darkness')) A('attach a basic Darkness Energy from your deck to one of your Benched Darkness Pokémon; it gets 2 damage counters. Once per turn.');
          break;
        case 'mortalShuriken':
          if (usable(mon) && p.active === mon && handEnergy('Water') && this.allMons(o).some((x) => !this.abilityImmune(x))) A("discard a basic Water Energy from your hand to put 6 damage counters on one of the opponent's Pokémon. Once per turn, only while Active.");
          break;
        case 'electrogenesis': if (usable(mon) && deckEnergy('Lightning')) A('attach a basic Lightning Energy from your deck to this Pokémon. Once per turn.'); break;
        case 'xBoot':
          if (usable(mon) && (deckEnergy('Psychic') || deckEnergy('Metal')) && this.allMons(p).some((x) => x.card.type === 'Psychic' || x.card.type === 'Metal'))
            A('attach a basic Psychic and/or Metal Energy from your deck to your Psychic and Metal Pokémon. Once per turn.');
          break;
        case 'bouquetMagic': if (usable(mon) && handEnergy('Grass') && o.bench.some((x) => !this.abilityImmune(x))) A("discard a basic Grass Energy from your hand to put 3 damage counters on one of the opponent's Benched Pokémon. Once per turn."); break;
        case 'magneticAbsorption': if (usable(mon) && o.prizes.length <= 4 && p.discard.some(ofType('Fighting'))) A('attach a basic Fighting Energy from your discard pile to this Pokémon. Once per turn.'); break;
        case 'heatBoost': if (usable(mon) && !p.flags.heatBoost && p.hand.some((x) => x.kind === 'energy' && x.energyType === 'Fire')) A('discard a Fire Energy from your hand: your Fire Pokémon do 30 more damage this turn. Once per turn.'); break;
        case 'painfulSpoons': if (usable(mon) && this.allMons(o).some((x) => x.damage && !this.abilityImmune(x)) && this.allMons(o).filter((x) => !this.abilityImmune(x)).length > 1) A("move up to 2 damage counters from one of the opponent's Pokémon to another of theirs. Once per turn."); break;
        case 'cottonLift': if (usable(mon) && deckEnergy()) A('take up to 2 basic Energy from your deck into your hand. Once per turn.'); break;
        case 'torridScales': if (usable(mon) && handEnergy('Fire') && o.active && !o.active.status.burned && !this.statusImmune(o.active)) A("discard a basic Fire Energy from your hand to make the opponent's Active Pok\u00e9mon Burned. Once per turn."); break;
        case 'flaringMagic': if (usable(mon) && handEnergy('Fire') && p.hand.length - 1 < 7 && p.deck.length) A(`discard a basic Fire Energy from your hand, then draw until you have 7 cards (${p.hand.length - 1} after discarding). Once per turn.`); break;
        case 'frostyFlapping':
          if (usable(mon) && handEnergy('Water') && ['Moltres', 'Zapdos'].every((n) => this.allMons(p).some((x) => x.name === n))) A('attach a basic Water Energy from your hand to this PokAcmon (you have Moltres and Zapdos in play). Once per turn.');
          break;
        case 'flashPopFlapping':
          if (usable(mon) && handEnergy('Lightning') && ['Moltres', 'Articuno'].every((n) => this.allMons(p).some((x) => x.name === n))) A('attach a basic Lightning Energy from your hand to this Pokémon (you have Moltres and Articuno in play). Once per turn.');
          break;
        case 'fieryFlapping':
          if (usable(mon) && handEnergy('Fire') && ['Articuno', 'Zapdos'].every((n) => this.allMons(p).some((x) => x.name === n))) A('attach a basic Fire Energy from your hand to this Pokémon (you have Articuno and Zapdos in play). Once per turn.');
          break;
        default: this.swshAbilityAction(p, o, mon, kind, power, A, usable);
      }
    },

    async megaUseAbility(p, o, m, act, power, { pickHand }) {
      const counters = async (t, n) => { await this.spread(m, [[t, n]], { counters: true }); this.log('log.counters', { n: n / 10, list: t.name }, 'dmg'); };
      const discardFromHand = async (type) => {
        const d = await pickHand('prompt.q.energyFromHand', (x) => basicEnergy(x) && x.energyType === type, () => 1);
        if (d) p.discard.push(this.takeFromHand(p, d));
      };
      const fromDeckTo = async (type, targets, self) => {
        const en = p.deck.find(ofType(type));
        if (!en || !targets.length) return null;
        const t = self || (await this.pickMon(p, 'attachTo', targets, 'prompt.q.attachTo', { c: power.name }, `Attach ${en.name} to which Pokémon?`, (x) => (x === p.active ? 2 : 0) - x.energyTypes.length * 0.5));
        await this.hooks.onAttach?.({ p: p.idx, mon: t.id, card: en });
        t.energy.push(this.searchDeck(p, en));
        this.plog(p, 'log.energy', { c: C(en), m: t.name });
        return t;
      };
      switch (act.pkind) {
        case 'lunarCycle': p.flags.lunarCycle = true; await discardFromHand('Fighting'); this.plog(p, 'log.t.drewN', { n: this.draw(p, 3) }); break;
        case 'sinisterSurge': { const t = await fromDeckTo('Darkness', p.bench.filter((x) => x.card.type === 'Darkness')); if (t) await counters(t, 20); break; }
        case 'mortalShuriken': {
          await discardFromHand('Water');
          const t = await this.pickMon(p, 'snipe', this.allMons(o).filter((x) => !this.abilityImmune(x)), 'prompt.q.counters', { c: power.name, n: 6 }, "Put 6 damage counters on which of the opponent's Pokémon?", (x) => (x.hpLeft <= 60 ? 80 + (x.card.prizes || 1) * 10 : 0) - x.hpLeft / 10);
          if (t) await counters(t, 60);
          break;
        }
        case 'electrogenesis': await fromDeckTo('Lightning', [m], m); break;
        case 'xBoot':
          await fromDeckTo('Psychic', this.allMons(p).filter((x) => x.card.type === 'Psychic' || x.card.type === 'Metal'));
          await fromDeckTo('Metal', this.allMons(p).filter((x) => x.card.type === 'Psychic' || x.card.type === 'Metal'));
          this.shuffleDeck(p);
          break;
        case 'bouquetMagic': {
          await discardFromHand('Grass');
          const t = await this.pickMon(p, 'snipe', o.bench.filter((x) => !this.abilityImmune(x)), 'prompt.q.counters', { c: power.name, n: 3 }, "Put 3 damage counters on which of the opponent's Benched Pokémon?", (x) => (x.hpLeft <= 30 ? 60 : 0) - x.hpLeft / 10);
          if (t) await counters(t, 30);
          break;
        }
        case 'magneticAbsorption': await this.attachFromDiscard(p, [m], 1, ofType('Fighting'), power.name); break;
        case 'heatBoost': {
          const d = await pickHand('prompt.q.energyFromHand', (x) => x.kind === 'energy' && x.energyType === 'Fire', () => 1);
          if (d) p.discard.push(this.takeFromHand(p, d));
          p.flags.heatBoost = true;
          this.plog(p, 'log.boost', { n: 30, t: { $type: 'Fire' } });
          break;
        }
        case 'painfulSpoons': {
          const from = await this.pickMon(p, 'snipe', this.allMons(o).filter((x) => x.damage && !this.abilityImmune(x)), 'prompt.q.moveCountersFrom', { c: power.name }, "Move damage counters away from which of the opponent's Pokémon?", (x) => -x.hpLeft);
          const to = await this.pickMon(p, 'snipe', this.allMons(o).filter((x) => x !== from && !this.abilityImmune(x)), 'prompt.q.moveCountersTo', { c: power.name }, "Move them onto which of the opponent's Pokémon?", (x) => (x.hpLeft <= 20 ? 60 : 0) - x.hpLeft / 10);
          const n = Math.min(20, from.damage);
          from.damage -= n;
          await this.spread(m, [[to, n]], { counters: true });
          this.log('log.countersMoved', { n: n / 10, a: from.name, b: to.name }, 'dmg');
          break;
        }
        case 'torridScales': await discardFromHand('Fire'); if (o.active) this.applyStatus(o.active, 'burned'); break; // Volcarona (BLK)
        case 'flaringMagic': await discardFromHand('Fire'); this.plog(p, 'log.t.drewN', { n: this.draw(p, Math.max(0, 7 - p.hand.length)) }); break;
        case 'frostyFlapping': {
          const en = await pickHand('prompt.q.energyFromHand', ofType('Water'), () => 1);
          if (!en) break;
          await this.attachHandCard(p, en, m);
          break;
        }
        case 'flashPopFlapping': {
          const en = await pickHand('prompt.q.energyFromHand', ofType('Lightning'), () => 1);
          if (!en) break;
          await this.attachHandCard(p, en, m);
          break;
        }
        case 'fieryFlapping': {
          const en = await pickHand('prompt.q.energyFromHand', ofType('Fire'), () => 1);
          if (!en) break;
          await this.attachHandCard(p, en, m); // Old Cemetery, Natural Cure
          break;
        }
        case 'cottonLift': {
          let n = 0;
          for (let k = 0; k < 2; k++) {
            const en = await this.pickCard(p, 'search', p.deck.filter(basicEnergy), 'prompt.q.searchEnergy', { c: power.name }, 'Choose a basic Energy from your deck.', { of: 2, none: true, ai: () => 1 });
            if (!en) break;
            p.hand.push(p.deck.splice(p.deck.indexOf(en), 1)[0]); n++;
          }
          this.shuffleDeck(p);
          this.plog(p, 'log.energiesFound', { n });
          break;
        }
        default: return this.swshUseAbility(p, o, m, act, power);
      }
    },

    // ---------------- Stadiums ----------------
    megaStadiumActions(p, S) {
      const s = this.stadium?.card.stadium;
      const psychic = this.allMons(p).filter((x) => x.card.type === 'Psychic').length;
      if (s === 'mysteryGarden' && p.hand.some((x) => x.kind === 'energy') && p.hand.length - 1 < psychic && p.deck.length)
        S('mysteryGarden', `discard an Energy card from your hand to draw until you have as many cards as your Psychic Pokémon in play (${psychic}). Once per turn.`);
      if (s === 'surfingBeach' && p.active?.card.type === 'Water' && p.bench.some((x) => x.card.type === 'Water'))
        S('surfingBeach', 'switch your Active Water Pokémon with one of your Benched Water Pokémon. Once per turn.');
      if (s === 'spikemuthGym' && p.deck.some((x) => x.kind === 'pokemon' && x.name.startsWith("Marnie's"))) S('spikemuthGym', "take a Marnie's Pokémon from your deck into your hand. Once per turn.");
      // stadium: 'jubilifeVillage' only borrows the bot's "ends your turn" score; megaUseStadium checks fanfare first.
      // stadium: 'jubilifeVillage' only borrows the bot's "when it can't attack" score; megaUseStadium checks academy first.
      if (s === 'communityCenter' && p.flags.supporter && this.allMons(p).some((x) => x.damage)) S('communityCenter', 'heal 10 damage from each of your Pokémon (you played a Supporter this turn). Once per turn.');
      if (s === 'fightingArena' && this.allMons(p).some((x) => x.damage && !x.card.ruleBox)) S('fightingArena', 'heal 20 damage from each of your Pokémon without a Rule Box. Once per turn.');
      if (s === 'fossilQuarry' && p.bench.length < this.benchMax(p) && p.deck.some((x) => x.ttype === 'item' && x.name.includes('Antique'))) S('fossilQuarry', 'put up to 2 Antique Fossil cards from your deck onto your Bench. Once per turn.');
      if (s === 'lumioseCity' && p.bench.length < this.benchMax(p) && p.deck.some((x) => x.kind === 'pokemon' && x.stage === 0 && !x.fossil)) S('lumioseCity', 'put a Basic Pokémon from your deck onto your Bench. Using this ENDS YOUR TURN. Once per turn.', { stadium: 'jubilifeVillage', lumiose: true });
      if (s === 'prismTower' && p.hand.length >= 2 && p.deck.length) S('prismTower', 'discard 2 cards from your hand to draw a card. Once per turn.', { stadium: 'jubilifeVillage', prism: true });
      if (s === 'academyAtNight' && p.hand.length) S('academyAtNight', 'put a card from your hand on top of your deck. Once per turn.', { stadium: 'jubilifeVillage', academy: true });
      if (s === 'grandTree' && this.turn > 2 && this.grandTreeTargets(p).length) S('grandTree', 'evolve one of your Basic Pokémon from your deck into a Stage 1, then maybe into a Stage 2. Once per turn.');
      if (s === 'levincia' && p.discard.some(ofType('Lightning'))) S('levincia', 'put up to 2 basic Lightning Energy from your discard pile into your hand. Once per turn.');
      if (s === 'celebratoryFanfare' && this.allMons(p).some((x) => x.damage)) S('celebratoryFanfare', 'heal 10 damage from each of your PokAcmon. Using this ENDS YOUR TURN. Once per turn.', { stadium: 'jubilifeVillage', fanfare: true });
      if (s === 'jubilifeVillage') S('jubilifeVillage', 'shuffle your hand into your deck and draw 5 cards. Using this ENDS YOUR TURN.');
      this.swshStadiumActions(p, S);
    },
    // Mentally Calm (Milotic, TWM): this player's Pokémon in play can't be put into their hand.
    noHandReturn(p) { return this.allMons(this.opp(p)).some((x) => x.card.powerKind === 'mentallyCalm' && this.powerOn(x)); },
    // Grand Tree: Basic Pokémon (not played this turn) with a Stage 1 for them in the deck.
    grandTreeTargets(p) {
      return this.allMons(p).filter((x) => x.card.stage === 0 && !x.card.fossil && x.playedTurn < this.turn && p.deck.some((y) => y.kind === 'pokemon' && y.stage === 1 && y.evolvesFrom === x.name));
    },
    async megaUseStadium(p, act) {
      const s = this.stadium.card;
      if (act.stadium === 'communityCenter') { for (const x of this.allMons(p)) if (x.damage) await this.heal(x, 10); return false; }
      if (act.stadium === 'fightingArena') { for (const x of this.allMons(p)) if (x.damage && !x.card.ruleBox) await this.heal(x, 20); return false; }
      if (act.stadium === 'fossilQuarry') { // Fossil Quarry: up to 2 Antique Items from the deck onto the Bench (as Fossils)
        for (let k = 0; k < 2 && p.bench.length < this.benchMax(p); k++) {
          const x = await this.pickCard(p, 'search', p.deck.filter((y) => y.ttype === 'item' && y.name.includes('Antique')), 'prompt.q.searchAny', { c: C(s) }, 'Put an Antique Fossil onto your Bench?', { of: 2, none: k > 0, ai: () => 1 });
          if (!x) break;
          const card = this.searchDeck(p, x); card.attacks ||= []; if (card.power?.kind) card.powerKind = card.power.kind;
          p.bench.push(new Mon(card, this.turn)); this.plog(p, 'log.bench', { c: C(card) });
        }
        this.shuffleDeck(p);
        return false;
      }
      if (act.lumiose) { // Lumiose City: a Basic Pokémon from the deck onto the Bench, then the turn ends
        const x = await this.pickCard(p, 'search', p.deck.filter((y) => y.kind === 'pokemon' && y.stage === 0 && !y.fossil), 'prompt.q.searchPokemon', { c: C(s) }, 'Choose a Basic Pokémon to put onto your Bench.', { ai: (y) => y.hp });
        if (x) await this.benchFromDeck(p, x);
        this.shuffleDeck(p);
        return true;
      }
      if (act.prism) { // Prism Tower: discard 2 cards from the hand, draw 1
        for (let k = 0; k < 2; k++) { const x = await this.pickCard(p, 'discard', p.hand, 'prompt.q.discard1', { c: C(s) }, 'Choose a card from your hand to discard.', { unique: false, ai: (y) => (y.kind === 'energy' ? 1 : 0) }); if (x) p.discard.push(this.takeFromHand(p, x)); }
        this.plog(p, 'log.t.drewN', { n: this.draw(p, 1) });
        return false;
      }
      if (act.academy) { // Academy at Night: a card from the hand on top of the deck
        const x = await this.pickCard(p, 'discard', p.hand, 'prompt.q.academy', { c: C(s) }, 'Choose a card from your hand to put on top of your deck.', { unique: false, ai: (y) => (y.kind === 'energy' ? 1 : 0) });
        if (x) { p.deck.push(this.takeFromHand(p, x)); this.plog(p, 'log.academy', { c: C(s) }); }
        return false;
      }
      if (act.stadium === 'grandTree') {
        const b = await this.pickMon(p, 'evolveWhich', this.grandTreeTargets(p), 'prompt.q.evolveWhich', { c: C(s) }, 'Which Basic Pokémon evolves from your deck?', (x) => (p.deck.some((y) => y.stage === 2 && p.deck.some((z) => z.stage === 1 && z.evolvesFrom === x.name && y.evolvesFrom === z.name)) ? 5 : 0) + (x === p.active ? 1 : 0));
        if (!b) return false;
        const pick = async (ok, en) => { const opts = p.deck.filter(ok); return opts.length > 1 ? this.pickCard(p, 'search', opts, 'prompt.q.searchPokemon', { c: C(s) }, en, { ai: (y) => y.hp + (p.deck.some((z) => z.evolvesFrom === y.name) ? 50 : 0) }) : opts[0]; };
        const s1 = await pick((y) => y.kind === 'pokemon' && y.stage === 1 && y.evolvesFrom === b.name, 'Choose the Stage 1 card.');
        if (s1) {
          await this.evolveMon(p, b, s1, { fromDeck: true });
          const s2 = p.deck.some((y) => y.kind === 'pokemon' && y.stage === 2 && y.evolvesFrom === b.name) && (await this.yesNo(p, 'prompt.q.grandTree2', { c: C(s) }, 'Also evolve it into a Stage 2 from your deck?', 1)) ? await pick((y) => y.kind === 'pokemon' && y.stage === 2 && y.evolvesFrom === b.name, 'Choose the Stage 2 card.') : null;
          if (s2) await this.evolveMon(p, b, s2, { fromDeck: true });
        }
        this.shuffleDeck(p);
        return false;
      }
      if (act.stadium === 'levincia') { // Levincia: up to 2 basic Lightning Energy from the discard pile to the hand
        let n = 0;
        for (let k = 0; k < 2; k++) {
          const x = await this.pickCard(p, 'search', p.discard.filter(ofType('Lightning')), 'prompt.q.fromDiscard', { c: C(s) }, 'Choose a basic Lightning Energy from your discard pile.', { of: 2, none: k > 0, unique: false, ai: () => 1 });
          if (!x) break;
          p.hand.push(this.pullFromDiscard(p, x)); n++;
        }
        this.plog(p, 'log.t.retrievedN', { c: C(s), n });
        return false;
      }
      if (act.fanfare) { // Celebratory Fanfare
        let n = 0;
        for (const x of this.allMons(p)) n += await this.heal(x, 10);
        return n > 0; // healing any damage ends the turn
      }
      switch (act.stadium) {
        case 'mysteryGarden': {
          const d = await this.pickCard(p, 'discard', p.hand.filter((x) => x.kind === 'energy'), 'prompt.q.energyFromHand', { c: C(s) }, 'Choose an Energy card from your hand to discard.', { unique: false, ai: () => 1 });
          if (d) p.discard.push(this.takeFromHand(p, d));
          const psychic = this.allMons(p).filter((x) => x.card.type === 'Psychic').length;
          this.plog(p, 'log.t.drewN', { n: this.draw(p, Math.max(0, psychic - p.hand.length)) });
          break;
        }
        case 'surfingBeach': {
          const t = await this.pickMon(p, 'promote', p.bench.filter((x) => x.card.type === 'Water'), 'prompt.q.switchSelf', { c: C(s) }, 'Choose which Benched Water Pokémon becomes Active.', (x) => x.hpLeft / 10 + x.energy.length * 5);
          this.swapActive(p, t);
          this.plog(p, 'log.t.switched', { m: p.active.name });
          await this.becameActive(p);
          break;
        }
        case 'spikemuthGym': {
          const x = await this.pickCard(p, 'search', p.deck.filter((y) => y.kind === 'pokemon' && y.name.startsWith("Marnie's")), 'prompt.q.searchPokemon', { c: C(s) }, "Choose a Marnie's Pokémon from your deck.", { ai: (y) => (y.prizes ? 5 : 0) + y.stage });
          if (x) { p.hand.push(this.searchDeck(p, x)); this.plog(p, 'log.t.got', { c: C(s), got: this.secret(p, C(x)) }); }
          break;
        }
        case 'celebratoryFanfare': {
          let n = 0;
          for (const x of this.allMons(p)) n += await this.heal(x, 10);
          return n > 0; // healing any damage ends the turn
        }
        case 'jubilifeVillage':
          this.shuffleHandIn(p);
          this.plog(p, 'log.t.newHand', { n: this.draw(p, 5) });
          return true; // the turn ends
        default: return this.swshUseStadium(p, act);
      }
      return false;
    },

    // ---------------- Trainer cards ----------------
    megaTrainerActions(p, o, c, once, T, monEn) {
      const mons = this.allMons(p), others = p.hand.length - 1, deckHas = (f) => p.deck.some(f);
      switch (c.tkind) {
        case 'fightingGong': if (deckHas((x) => ofType('Fighting')(x) || (isBasic(x) && x.type === 'Fighting')) && once('gong')) T('fightingGong', {}, 'take a basic Fighting Energy or a Basic Fighting Pokémon from your deck.'); break;
        case 'lilliesDetermination': if (once('lillie')) T('lilliesDetermination', {}, `shuffle your hand into your deck and draw ${p.prizes.length === 6 ? 8 : 6} cards.`); break;
        case 'megaSignal': if (deckHas((x) => isMega(x)) && once('msig')) T('megaSignal', {}, 'take a Mega Evolution Pokémon ex from your deck.'); break;
        case 'hassel': if (this.koLastTurn(p) && p.deck.length && once('hassel')) T('hassel', {}, 'look at the top 8 cards of your deck and take up to 3 of them.'); break;
        case 'hyperAroma': if (deckHas((x) => x.kind === 'pokemon' && x.stage === 1) && once('aroma')) T('hyperAroma', {}, 'take up to 3 Stage 1 Pokémon from your deck.'); break;
        case 'lanasAid': if (p.discard.some((x) => (x.kind === 'pokemon' && !x.ruleBox) || basicEnergy(x)) && once('lana')) T('lanasAid', {}, 'put up to 3 Pokémon without a Rule Box and Basic Energy from your discard pile into your hand.'); break;
        case 'loveBall': if (deckHas((x) => x.kind === 'pokemon' && this.allMons(o).some((y) => y.name === x.name)) && once('loveball')) T('loveBall', {}, "take a Pokémon with the same name as one of the opponent's Pokémon in play."); break;
        case 'lucian': if (once('lucian')) T('lucian', {}, 'each player puts their hand on the bottom of their deck and flips: heads draw 6, tails draw 3.'); break;
        case 'perrin': if (p.hand.some((x) => x.kind === 'pokemon') && once('perrin')) T('perrin', {}, 'put up to 2 Pokémon from your hand into your deck, then take that many Pokémon from your deck.'); break;
        case 'caretaker': if (p.deck.length && once('caretaker')) T('caretaker', {}, 'draw 2 cards (with Community Center in play, this card goes back into your deck).'); break;
        case 'accompanyingFlute': if (o.deck.length && o.bench.length < this.benchMax(o) && once('flute')) T('accompanyingFlute', {}, "look at the top 5 cards of the opponent's deck and put Basic Pokémon from them onto their Bench."); break;
        case 'enhancedHammer': if (this.allMons(o).some((x) => x.energy.some((en) => en.special)) && once('ehammer')) T('enhancedHammer', {}, "discard a Special Energy from one of the opponent's Pokémon."); break;
        case 'pokeVitalA': for (const m of mons) if (m.damage && once('vital' + m.id)) T('pokeVitalA', { m: m.name }, `heal 150 damage from ${monEn(m)}.`, { target: m }); break;
        case 'korrinasDetermination': if (mons.some((x) => isMega(x.card)) && once('korrinad')) T('korrinasDetermination', {}, "this turn, your Mega Evolution Pokémon ex do 20 more damage to the opponent's Active for each Prize card the opponent has taken."); break;
        case 'crasherWakesPassion': if (mons.some((x) => x.card.type === 'Water') && this.allMons(p).length > 1 && once('cwake')) T('crasherWakesPassion', {}, 'shuffle 1 of your Water Pokémon in play and all attached cards into your deck.'); break;
        case 'reporter': if (p.deck.length && once('reporter')) T('reporter', {}, "draw 2 cards; the opponent reveals their hand, and you look at the top card of their deck."); break;
        case 'jett': if (p.deck.length && this.allMons(o).some((x) => isMega(x.card)) && once('jett')) T('jett', {}, "draw a card for each of the opponent's Mega Evolution Pokémon ex in play."); break;
        case 'blowtorch': if (p.hand.some((x) => x !== c && basicEnergy(x) && x.energyType === 'Fire') && (this.stadium || this.allMons(o).some((x) => x.tools.length || x.energy.some((en) => en.special))) && once('blowtorch')) T('blowtorch', {}, "discard a Basic Fire Energy from your hand, then discard a Tool or Special Energy from one of the opponent's Pokémon, or the Stadium in play."); break;
        case 'firebreather': if (deckHas((x) => basicEnergy(x) && x.energyType === 'Fire') && once('firebreather')) T('firebreather', {}, 'take up to 7 Basic Fire Energy from your deck.'); break;
        case 'lumioseGalette': if (p.active && (p.active.damage || p.active.conditions().length) && once('galette')) T('lumioseGalette', {}, 'heal 20 damage and remove a Special Condition from your Active Pokémon.'); break;
        case 'naveen': if (p.deck.length && once('naveen')) T('naveen', {}, 'you may discard any cards from your hand, then draw until you have 5 cards.'); break;
        case 'tarragon': if (p.discard.some((x) => (x.kind === 'pokemon' && x.type === 'Fighting') || (basicEnergy(x) && x.energyType === 'Fighting')) && once('tarragon')) T('tarragon', {}, 'put up to 4 Fighting Pokémon and Basic Fighting Energy from your discard pile into your hand.'); break;
        case 'energySwatter': if (o.hand.length && once('swatter')) T('energySwatter', {}, "the opponent reveals their hand; put an Energy card from it on the bottom of their deck."); break;
        case 'holeDiggingShovel': if (p.deck.length && once('shovel')) T('holeDiggingShovel', {}, 'discard the top 2 cards of your deck.'); break;
        case 'jacinthe': if (mons.some((x) => x.card.type === 'Psychic' && x.damage) && once('jacinthe')) T('jacinthe', {}, 'heal 150 damage from 1 of your Psychic Pokémon.'); break;
        case 'darkBell': if (p.active && o.active && (p.active.card.type !== 'Darkness' || o.active.card.type !== 'Darkness') && once('dbell')) T('darkBell', {}, 'both Active non-Darkness Pokémon are now Confused.'); break;
        case 'gladionsFinalBattle': if (others === 0 && once('gladion')) T('gladionsFinalBattle', {}, "this turn, your Pokémon without a Rule Box do 80 more damage to the opponent's Active Pokémon (only as the last card in your hand)."); break;
        case 'gwynn': if (p.hand.some((x) => x.kind === 'pokemon' && !x.ruleBox) && p.deck.length && once('gwynn')) T('gwynn', {}, 'discard up to 2 Pokémon without a Rule Box from your hand, and draw 3 cards for each.'); break;
        case 'mistysVitality': if (deckHas((x) => basicEnergy(x) && x.energyType === 'Water') && once('mvital')) T('mistysVitality', {}, 'attach up to 4 Basic Water Energy from your deck to 1 of your Pokémon. Your turn ends.'); break;
        case 'rustSyndicateGrunt': if (this.koLastTurn(p) && this.allMons(o).some((x) => x.energy.length) && once('rsgrunt')) T('rustSyndicateGrunt', {}, "discard an Energy from one of the opponent's Pokémon (one of yours was Knocked Out last turn)."); break;
        case 'crushingHammer': if (this.allMons(o).some((x) => x.energy.length) && once('chammer')) T('crushingHammer', {}, "flip a coin: heads, discard an Energy from one of the opponent's Pokémon."); break;
        case 'greatHaulNet': if (p.discard.some((x) => (x.kind === 'pokemon' && x.type === 'Water') || (basicEnergy(x) && x.energyType === 'Water')) && once('haulnet')) T('greatHaulNet', {}, 'shuffle up to 3 Water Pokémon and up to 3 Basic Water Energy from your discard pile into your deck.'); break;
        case 'philippe': if (p.discard.some((x) => basicEnergy(x) && x.energyType === 'Metal') && mons.some((x) => x.card.type === 'Metal') && once('philippe')) T('philippe', {}, 'attach up to 2 Basic Metal Energy from your discard pile to 1 of your Metal Pokémon.'); break;
        case 'roxiesPerformance': if (once('roxie')) T('roxiesPerformance', {}, "during the opponent's next turn, their Poisoned Pokémon can't retreat."); break;
        case 'transformationTome': if (p.hand.filter((x) => x.tkind === 'transformationTome').length >= 2 && p.discard.some((x) => x.kind === 'pokemon' && x.stage === 0 && !x.fossil) && mons.some((x) => x.stack.length === 1 && !x.card.fossil) && once('tome')) T('transformationTome', {}, 'play 2 Transformation Tome: swap a Basic Pokémon in your discard pile with 1 of your Basic Pokémon in play (everything attached stays).'); break;
        case 'jumboIceCream': if (p.active?.damage && p.active.energy.length >= 3 && once('icecream')) T('jumboIceCream', {}, 'heal 80 damage from your Active Pokémon (it has 3 or more Energy).'); break;
        case 'azsTranquility': if (p.bench.length && once('azt')) T('azsTranquility', {}, 'switch your Active Pokémon with a Benched one; a Pokémon ex moved to the Bench heals 80.'); break;
        case 'emma': if (p.deck.length && once('emma')) T('emma', {}, "the opponent reveals their hand; draw a card for each Pokémon there."); break;
        case 'antheaConcordia': if (["N's Darmanitan", "N's Zoroark ex", "N's Vanilluxe", "N's Klinklang", "N's Reshiram", "N's Zekrom"].every((nm) => mons.some((x) => x.name === nm)) && once('anthea')) T('antheaConcordia', {}, "this turn, a Knock Out of the opponent's Active by your N's Pokémon's attack takes 3 more Prize cards."); break;
        case 'canari': if (others > 0 && deckHas((x) => x.kind === 'pokemon' && x.type === 'Lightning') && once('canari')) T('canari', {}, 'discard a card from your hand, then take up to 4 Lightning Pokémon from your deck.'); break;
        case 'urbain': if (p.deck.length && once('urbain')) T('urbain', {}, 'draw 3 cards.'); break;
        case 'waitress': if (p.deck.length && once('waitress')) T('waitress', {}, 'look at the top 6 cards of your deck and attach a Basic Energy from them to 1 of your Pokémon.'); break;
        case 'picnicker': if (p.deck.length && once('picnicker')) T('picnicker', {}, 'flip a coin: heads draw 4 cards, tails draw 2.'); break;
        case 'mortysConviction': if (others > 0 && o.bench.length && p.deck.length && once('morty')) T('mortysConviction', {}, "discard a card from your hand, then draw a card for each of the opponent's Benched Pokémon."); break;
        case 'rebootPod': if (mons.some((x) => x.card.tags?.includes('Future')) && p.discard.some(basicEnergy) && once('reboot')) T('rebootPod', {}, 'attach a Basic Energy from your discard pile to each of your Future Pokémon.'); break;
        case 'salvatore': if (mons.some((x) => p.deck.some((y) => y.kind === 'pokemon' && y.evolvesFrom === x.name && !y.power)) && once('salvatore')) T('salvatore', {}, 'evolve one of your Pokémon with a card from your deck that has no Abilities (even one put down this turn).'); break;
        case 'awakeningDrum': if (p.deck.length && mons.some((x) => x.card.tags?.includes('Ancient')) && once('adrum')) T('awakeningDrum', {}, 'draw a card for each of your Ancient Pokémon in play.'); break;
        case 'biancasDevotion': for (const m of mons) if (m.damage && m.hpLeft <= 30 && once('bianca' + m.id)) T('biancasDevotion', { m: m.name }, `heal all damage from ${monEn(m)}.`, { target: m }); break;
        case 'boxedOrder': if (deckHas((x) => x.ttype === 'item') && once('boxed')) T('boxedOrder', {}, 'take up to 2 Item cards from your deck. Your turn ends.'); break;
        case 'handTrimmer': if ((o.hand.length > 5 || p.hand.length > 6) && once('trimmer')) T('handTrimmer', {}, 'each player discards down to 5 cards in hand (the opponent first).'); break;
        case 'masterBall': if (deckHas((x) => x.kind === 'pokemon') && once('mball')) T('masterBall', {}, 'take a Pokémon from your deck.'); break;
        case 'xerosicsMachinations': if (o.hand.length > 3 && once('xerosic')) T('xerosicsMachinations', {}, 'the opponent discards cards from their hand until they have 3.'); break;
        case 'cassiopeia': if (others === 0 && p.deck.length && once('cassiopeia')) T('cassiopeia', {}, 'take up to 2 cards of your choice from your deck (only as the last card in your hand).'); break;
        case 'colresssTenacity': if (deckHas((x) => x.ttype === 'stadium' || x.kind === 'energy') && once('colress')) T('colresssTenacity', {}, 'take a Stadium card and an Energy card from your deck.'); break;
        case 'dangerousLaser': if (o.active && once('laser')) T('dangerousLaser', {}, "make the opponent's Active Pokémon Burned and Confused."); break;
        case 'kofu': if (others >= 2 && once('kofu')) T('kofu', {}, 'put 2 cards from your hand on the bottom of your deck, then draw 4 cards.'); break;
        case 'preciousTrolley': if (p.bench.length < this.benchMax(p) && deckHas(isBasic) && once('trolley')) T('preciousTrolley', {}, 'put any number of Basic Pokémon from your deck onto your Bench.'); break;
        case 'teraOrb': if (deckHas((x) => x.kind === 'pokemon' && x.tera) && once('teraorb')) T('teraOrb', {}, 'take a Tera Pokémon from your deck.'); break;
        case 'energySearchPro': if (deckHas(basicEnergy) && once('espro')) T('energySearchPro', {}, 'take Basic Energy cards of different types from your deck.'); break;
        case 'jasminesGaze': if (!(p.until.jasmine >= this.turn + 1) && once('jasmine')) T('jasminesGaze', {}, "all of your Pokémon take 30 less damage from attacks during the opponent's next turn."); break;
        case 'lisiasAppeal': if (o.bench.some((x) => x.card.stage === 0) && !this.wideWall(o) && once('lisia')) T('lisiasAppeal', {}, "switch in one of the opponent's Benched Basic Pokémon; it becomes Confused."); break;
        case 'meddlingMemo': if (o.hand.length && once('memo')) T('meddlingMemo', {}, 'the opponent puts their hand on the bottom of their deck and draws that many cards.'); break;
        case 'megatonBlower': if ((this.stadium || this.allMons(o).some((x) => x.tools.length || x.energy.some((en) => en.special))) && once('blower')) T('megatonBlower', {}, "discard all Tools and Special Energy from the opponent's Pokémon, and the Stadium in play."); break;
        case 'miracleHeadset': if (p.discard.some((x) => x.ttype === 'supporter') && once('headset')) T('miracleHeadset', {}, 'put up to 2 Supporter cards from your discard pile into your hand.'); break;
        case 'clemontsQuickWit': if (mons.some((x) => x.card.type === 'Lightning' && x.damage) && once('clemont')) T('clemontsQuickWit', {}, 'heal 60 damage from each of your Lightning Pokémon.'); break;
        case 'cyrano': if (deckHas((x) => x.kind === 'pokemon' && x.tags?.includes('ex')) && once('cyrano')) T('cyrano', {}, 'take up to 3 Pokémon ex from your deck.'); break;
        case 'deductionKit': if (p.deck.length && once('deduction')) T('deductionKit', {}, 'look at the top 3 cards of your deck: put them back in any order, or put them on the bottom.'); break;
        case 'dragonElixir': if (p.active?.card.type === 'Dragon' && p.active.damage && once('elixir')) T('dragonElixir', { m: p.active.name }, `heal 60 damage from your Active ${p.active.name}.`); break;
        case 'drasna': if (once('drasna')) T('drasna', {}, 'shuffle your hand into your deck, then flip: heads draw 8, tails draw 3.'); break;
        case 'duskBall': if (p.deck.length && once('duskball')) T('duskBall', {}, 'take a Pokémon from the bottom 7 cards of your deck.'); break;
        case 'brilliantBlender': if (p.deck.length && once('blender')) T('brilliantBlender', {}, 'discard up to 5 cards of your choice from your deck.'); break;
        case 'callBell': if (this.turn === 2 && deckHas((x) => x.ttype === 'supporter') && once('callbell')) T('callBell', {}, 'take a Supporter card from your deck (going second, first turn only).'); break;
        case 'chillTeaserToy': if (this.turn === 2 && this.allMons(o).some((x) => x.energy.length) && once('chilltoy')) T('chillTeaserToy', {}, "put an Energy attached to one of the opponent's Pokémon into their hand (going second, first turn only)."); break;
        case 'rotoStick': if (p.deck.length && once('rotostick')) T('rotoStick', {}, 'look at the top 4 cards of your deck and take any Supporter cards there.'); break;
        case 'scoopUpCyclone': if (!this.noHandReturn(p)) for (const m of mons) if ((m !== p.active || p.bench.length) && once('cyclone' + m.id)) T('scoopUpCyclone', { m: m.name }, `put ${monEn(m)} and all cards attached to it into your hand.`, { target: m }); break;
        case 'treasureTracker': if (deckHas((x) => x.ttype === 'tool') && once('tracker')) T('treasureTracker', {}, 'take up to 5 Pokémon Tool cards from your deck.'); break;
        case 'eri': if (o.hand.length && once('eri')) T('eri', {}, "look at the opponent's hand and discard up to 2 Item cards from it."); break;
        case 'tyme': if (p.hand.some((x) => x.kind === 'pokemon') && once('tyme')) T('tyme', {}, 'name a Pokémon in your hand; the opponent guesses its HP (right: they draw 4, wrong: you draw 4).'); break;
        case 'janinesSecretArt': if (mons.some((x) => x.card.type === 'Darkness') && deckHas(ofType('Darkness')) && once('janine')) T('janinesSecretArt', {}, 'attach a Basic Darkness Energy from your deck to each of up to 2 of your Darkness Pokémon (the Active one becomes Poisoned).'); break;
        case 'kieran':
          if (once('kieranBoost')) T('kieranBoost', {}, "your Pokémon do 30 more damage to the opponent's Active Pokémon ex and V this turn.", { mode: 'boost' });
          for (const b of p.bench) if (once('kieran' + b.id)) T('kieranSwitch', { m: b.name }, `switch your Active ${p.active.name} with ${monEn(b)}.`, { target: b, mode: 'switch' });
          break;
        case 'atticus': if (o.active && o.active.status.poisoned && once('atticus')) T('atticus', {}, 'shuffle your hand into your deck and draw 7 cards.'); break;
        case 'brassius': if (once('brassius')) T('brassius', {}, `shuffle your hand (${p.hand.length - 1} other cards) into your deck and draw that many plus 1.`); break;
        case 'giacomo': if (this.allMons(o).some((x) => x.energy.some((en) => en.special)) && once('giacomo')) T('giacomo', {}, "discard a Special Energy from each of the opponent's Pokémon."); break;
        case 'ortega': if (o.hand.length && once('ortega')) T('ortega', {}, "the opponent reveals their hand; put a card from it on the bottom of their deck (they may draw a card)."); break;
        case 'raifort': if (p.deck.length && once('raifort')) T('raifort', {}, 'look at the top 5 cards of your deck and discard any number of them.'); break;
        case 'lacey': if (once('lacey')) T('lacey', {}, `shuffle your hand into your deck and draw ${o.prizes.length <= 3 ? 8 : 4} cards.`); break;
        case 'larrysSkill': if (once('larry')) T('larrysSkill', {}, 'discard your hand and take a Pokémon, a Supporter and a Basic Energy from your deck.'); break;
        case 'maxRod': if (p.discard.some((x) => x.kind === 'pokemon' || basicEnergy(x)) && once('maxrod')) T('maxRod', {}, 'put up to 5 Pokémon and Basic Energy cards from your discard pile into your hand.'); break;
        case 'ogresMask': if (mons.some((x) => x.card.tags?.includes('ex') && x.name.includes('Ogerpon')) && p.discard.some((x) => x.kind === 'pokemon' && x.tags?.includes('ex') && x.name.includes('Ogerpon')) && once('ogresmask')) T('ogresMask', {}, 'swap an Ogerpon ex in play with one from your discard pile (everything stays on it).'); break;
        case 'briar': if (o.prizes.length === 2 && !p.flags.briar && once('briar')) T('briar', {}, "this turn, a Knock Out of the opponent's Active by your Tera Pokémon's attack gives 1 more Prize card."); break;
        case 'bugCatchingSet': if (p.deck.length && once('bugset')) T('bugCatchingSet', {}, 'look at the top 7 cards of your deck and take up to 2 Grass Pokémon or Basic Grass Energy.'); break;
        case 'carmine': if (once('carmine')) T('carmine', {}, 'discard your hand and draw 5 cards.'); break;
        case 'crispin': if (deckHas(basicEnergy) && once('crispin')) T('crispin', {}, 'take 2 Basic Energy of different types from your deck: one into your hand, one attached to one of your Pokémon.'); break;
        case 'friendsInPaldea': if (p.deck.length && once('paldea')) T('friendsInPaldea', {}, 'draw 3 cards.'); break;
        case 'glassTrumpet': if (mons.some((x) => x.card.tera) && p.bench.some((x) => x.card.type === 'Colorless') && p.discard.some(basicEnergy) && once('trumpet')) T('glassTrumpet', {}, 'attach a Basic Energy from your discard pile to each of up to 2 of your Benched Colorless Pokémon.'); break;
        case 'amarys': if (p.deck.length && once('amarys')) T('amarys', {}, 'draw 4 cards; at the end of this turn, if you have 5 or more cards in your hand, discard your hand.'); break;
        case 'nsPPUp': if (p.bench.some((x) => x.name.startsWith("N's")) && p.discard.some(basicEnergy) && once('ppup')) T('nsPPUp', {}, "attach a Basic Energy from your discard pile to one of your Benched N's Pokémon."); break;
        case 'redeemableTicket': if (p.prizes.length && p.deck.length >= p.prizes.length && once('ticket')) T('redeemableTicket', {}, 'put your Prize cards on the bottom of your deck and take new ones from the top.'); break;
        case 'ruffian': if (this.allMons(o).some((x) => x.tools.length || x.energy.some((en) => en.special)) && once('ruffian')) T('ruffian', {}, "discard a Pokémon Tool and a Special Energy from one of the opponent's Pokémon."); break;
        case 'billyONare': if (p.deck.length && once('billy')) T('billyONare', {}, 'draw 2 cards, then 2 more if you have 10 or more cards in your hand.'); break;
        case 'blackBeltsTraining': if (!p.flags.blackBelt && once('blackbelt')) T('blackBeltsTraining', {}, "your Pokémon do 40 more damage to the opponent's Active Pokémon ex this turn."); break;
        case 'hopsBag': if (p.bench.length < this.benchMax(p) && deckHas((x) => isBasic(x) && x.name.startsWith("Hop's")) && once('hopsbag')) T('hopsBag', {}, "put up to 2 Basic Hop's Pokémon from your deck onto your Bench."); break;
        case 'premiumPowerPro': if (!p.flags.ppp && once('ppp')) T('premiumPowerPro', {}, 'your Fighting Pokémon do 30 more damage this turn.'); break;
        case 'wallysCompassion': for (const m of mons) if (isMega(m.card) && m.damage && once('wally' + m.id)) T('wallysCompassion', { m: m.name }, `heal all damage from ${monEn(m)} and put its Energy into your hand.`, { target: m }); break;
        case 'dawn': if (once('dawn')) T('dawn', {}, 'take a Basic, a Stage 1 and a Stage 2 Pokémon from your deck.'); break;
        case 'grimsleysMove': if (this.turn > 2 && p.bench.length < this.benchMax(p) && p.deck.length && once('grim')) T('grimsleysMove', {}, 'look at the top 7 cards of your deck and put a Basic Darkness Pokémon from them onto your Bench.'); break;
        case 'wondrousPatch': if (p.bench.some((x) => x.card.type === 'Psychic') && p.discard.some(ofType('Psychic')) && once('patch')) T('wondrousPatch', {}, 'attach a basic Psychic Energy from your discard pile to one of your Benched Psychic Pokémon.'); break;
        case 'acerolasMischief': if (o.prizes.length <= 2) for (const m of mons) if (once('mischief' + m.id)) T('acerolasMischief', { m: m.name }, `${monEn(m)} is safe from damage and effects of attacks by the opponent's PokAcmon ex during their next turn.`, { target: m }); break;
        case 'ironDefender': if (!(p.until.ironDefender >= this.turn + 1) && once('irondef')) T('ironDefender', {}, "your Metal PokAcmon take 30 less damage from attacks during the opponent's next turn."); break;
        case 'ltSurgesBargain': if (once('surge')) T('ltSurgesBargain', {}, 'ask the opponent: each player takes a Prize card, or you draw 4 cards.'); break;
        case 'repel': if (o.bench.length && once('repel')) T('repel', {}, 'your opponent switches their Active PokAcmon with a Benched one (they choose).'); break;
        case 'strangeTimepiece': for (const m of mons) if (m.stack.length > 1 && m.card.type === 'Psychic' && once('timepiece' + m.id)) T('strangeTimepiece', { m: m.name }, `devolve ${monEn(m)}: its Evolution cards go back to your hand.`, { target: m }); break;
        case 'emceesHype': if (p.deck.length && once('emcee')) T('emceesHype', {}, `draw ${o.prizes.length <= 3 ? 4 : 2} cards.`); break;
        case 'grisham': if (this.players.some((q) => this.allMons(q).some((x) => x.damage)) && once('grisham')) T('grisham', {}, "heal 50 damage from each PokAcmon (both yours and your opponent's)."); break;
        case 'tastyRiceBall': if (p.active?.damage && once('rice')) T('tastyRiceBall', { m: p.active.name }, `heal ${30 * (1 + p.discard.filter((x) => x.name === c.name).length)} damage from your Active ${p.active.name}.`); break;
        case 'tateLizasTraining': if (p.deck.length && once('tateliza')) T('tateLizasTraining', {}, `draw 2 cards${this.stadium?.card.name.includes('Legendary') ? '; this card goes back to your hand (a Legendary Stadium is in play)' : ''}.`); break;
        case 'fossil': if (p.bench.length < this.benchMax(p) && once('fossil' + c.name)) T('fossil', {}, `put ${C(c).$card.name} onto your Bench as a ${c.hp}-HP Basic Colorless PokAcmon (it can't retreat).`); break;
        case 'energyCoin': if (deckHas(basicEnergy) && once('ecoin')) T('energyCoin', {}, 'flip 2 coins; if both are heads, attach a basic Energy from your deck to one of your PokAcmon.'); break;
        case 'ethansAdventure': if (once('ethanadv')) T('ethansAdventure', {}, "take up to 3 Ethan's PokAcmon and/or basic Fire Energy from your deck."); break;
        case 'sacredAsh': if (p.discard.some((x) => x.kind === 'pokemon') && once('sash')) T('sacredAsh', {}, 'shuffle up to 5 PokAcmon from your discard pile into your deck.'); break;
        case 'trGreatBall': if (once('trball')) T('trGreatBall', {}, "flip: heads, an Evolution Team Rocket's PokAcmon from your deck; tails, a Basic Team Rocket's PokAcmon."); break;
        case 'trVentureBomb': if (p.active && once('tvb')) T('trVentureBomb', {}, "flip: heads, 2 damage counters on one of the opponent's PokAcmon; tails, 2 on your Active PokAcmon."); break;
        case 'tmMachine': if (deckHas((x) => x.ttype === 'tool' && x.name.includes('Technical Machine')) && once('tmm')) T('tmMachine', {}, 'take up to 3 Technical Machine Tools from your deck.'); break;
        case 'trBotherBot': if (o.prizes.length && o.hand.length && once('bbot')) T('trBotherBot', {}, "see one of the opponent's Prize cards and a random card from their hand; you may switch them."); break;
        case 'harlequin': if (once('harlequin')) T('harlequin', {}, 'both players shuffle their hands into their decks; flip: heads you draw 5 and they draw 3, tails you draw 3 and they draw 5.'); break;
        case 'arvensSandwich': if (p.active?.damage && once('sandwich')) T('arvensSandwich', { m: p.active.name }, `heal ${p.active.name.startsWith("Arven's") ? 100 : 30} damage from your Active ${p.active.name}.`); break;
        case 'fennel': if (mons.some((x) => x.damage) && once('fennel')) T('fennel', {}, 'heal 40 damage from each of your PokAcmon.'); break;
        case 'nsPlan': if (p.active && p.bench.some((x) => x.energy.length) && once('nsplan')) T('nsPlan', {}, 'move up to 2 Energy from your Benched PokAcmon to your Active PokAcmon.'); break;
        case 'aarune': if (once('aarune')) T('aarune', {}, 'take up to 3 Supporter and/or Stadium cards from your deck.'); break;
        case 'adventureLantern': if (deckHas((x) => ofType('Fire')(x) || ofType('Lightning')(x)) && once('lantern')) T('adventureLantern', {}, 'take a basic Fire Energy and a basic Lightning Energy from your deck.'); break;
        case 'pokePad': if (deckHas((x) => x.kind === 'pokemon' && !x.ruleBox) && once('pad')) T('pokePad', {}, 'take a Pokémon without a Rule Box from your deck.'); break;
        case 'judge': if (once('judge')) T('judge', {}, 'both players shuffle their hands into their decks and draw 4 cards.'); break;
        case 'specialRedCard': if (o.prizes.length <= 3 && o.hand.length && once('src')) T('specialRedCard', {}, `the opponent puts their hand (${o.hand.length} cards) on the bottom of their deck and draws 3.`); break;
        case 'energySearch': if (deckHas(basicEnergy) && once('es')) T('energySearch', {}, 'take a basic Energy from your deck.'); break;
        case 'energyRecycler': if (p.discard.some(basicEnergy) && once('recyc')) T('energyRecycler', {}, 'shuffle up to 5 basic Energy cards from your discard pile into your deck.'); break;
        case 'sadaVitality': if (mons.some((x) => tagged(x.card, 'Ancient')) && p.discard.some(basicEnergy) && once('sada')) T('sadaVitality', {}, 'attach a basic Energy from your discard pile to up to 2 of your Ancient Pokémon, then draw 3 cards.'); break;
        case 'technoRadar': if (others >= 1 && deckHas((x) => tagged(x, 'Future')) && once('radar')) T('technoRadar', {}, 'discard another card from your hand to take up to 2 Future Pokémon from your deck.'); break;
        case 'ciphermaniac': if (p.deck.length >= 2 && once('cipher')) T('ciphermaniac', {}, 'choose 2 cards from your deck and put them on top of it.'); break;
        case 'explorersGuidance': if (p.deck.length && once('explorer')) T('explorersGuidance', {}, 'look at the top 6 cards of your deck, keep 2 and discard the rest.'); break;
        case 'cook': if (p.active?.damage && once('cook')) T('cook', { m: p.active.name }, `heal 70 damage from your Active ${p.active.name}.`); break;
        case 'secretBox': if (others >= 3 && once('sbox')) T('secretBox', {}, 'discard 3 other cards from your hand to take an Item, a Pokémon Tool, a Supporter and a Stadium from your deck.'); break;
        case 'drayton': if (p.deck.length && once('drayton')) T('drayton', {}, 'look at the top 7 cards of your deck and take a Pokémon and a Trainer from them.'); break;
        case 'zinniasTrust': if (p.bench.length && once('zinnia')) T('zinniasTrust', {}, 'switch your Active PokAcmon with a Benched one, then move an Energy from the old Active to the new one.'); break;
        case 'surfer': if (p.bench.length && once('surfer')) T('surfer', {}, 'switch your Active Pokémon with a Benched one, then draw until you have 5 cards.'); break;
        case 'brocksScouting': if (deckHas((x) => x.kind === 'pokemon') && once('scout')) T('brocksScouting', {}, 'take up to 2 Basic Pokémon or 1 Evolution Pokémon from your deck.'); break;
        case 'irisFightingSpirit': if (others >= 1 && p.deck.length && once('iris')) T('irisFightingSpirit', {}, 'discard another card from your hand, then draw until you have 6 cards.'); break;
        case 'irida': if (once('irida')) T('irida', {}, 'take a Water Pokémon and an Item card from your deck.'); break;
        case 'zisu': if (p.deck.length && p.hand.length - 1 <= o.hand.length && once('zisu')) T('zisu', {}, `draw until you have 1 more card than your opponent (${o.hand.length + 1}).`); break;
        case 'escapeRope': if ((o.bench.length || p.bench.length) && once('rope')) T('escapeRope', {}, 'each player switches their Active Pokémon with a Benched one (the opponent first).'); break;
        case 'klara': if (p.discard.some((x) => x.kind === 'pokemon' || basicEnergy(x)) && once('klara')) T('klara', {}, 'put up to 2 Pokémon and/or up to 2 basic Energy cards from your discard pile into your hand.'); break;
        case 'hilda': if (deckHas((x) => (x.kind === 'pokemon' && x.stage > 0) || x.kind === 'energy') && once('hilda')) T('hilda', {}, 'take an Evolution Pokémon and an Energy card from your deck.'); break;
        case 'rosasEncouragement':
          if (p.prizes.length > o.prizes.length && mons.some((x) => x.card.stage === 2) && p.discard.some(basicEnergy) && once('rosa'))
            T('rosasEncouragement', {}, 'attach up to 2 basic Energy from your discard pile to one of your Stage 2 Pokémon (you have more Prize cards left than the opponent).');
          break;
        default: this.swshTrainerActions(p, o, c, once, T);
      }
    },

    async playMegaTrainer(p, o, c, act, L) {
      const m = act.target;
      const pokeAi = (x) => (x.stage > 0 && this.allMons(p).some((y) => y.name === x.evolvesFrom) ? 10 : 0) + (x.prizes ? 6 : 0) + (x.stage === 0 && p.bench.length < this.benchMax(p) ? 3 : 0);
      const take = async (ok, text, en, { none = false, ai = pokeAi, of = 1 } = {}) => {
        const x = await this.pickCard(p, 'search', p.deck.filter(ok), text, { c: C(c) }, en, { none, ai, of });
        if (x) p.hand.push(p.deck.splice(p.deck.indexOf(x), 1)[0]);
        return x;
      };
      const discardOther = async (k, n) => {
        const d = await this.pickCard(p, 'discard', p.hand, n > 1 ? 'prompt.q.discardK' : 'prompt.q.discard1', { c: C(c), k, n }, 'Choose a card from your hand to discard.', { unique: false, ai: (x) => (x.kind === 'energy' ? 1 : 0) });
        if (d) p.discard.push(this.takeFromHand(p, d));
      };
      const fromDiscard = async (ok, max, text) => {
        let n = 0;
        for (let k = 0; k < max; k++) {
          const x = await this.pickCard(p, 'search', p.discard.filter(ok), text, { c: C(c) }, 'Choose a card from your discard pile.', { of: max, none: k > 0, unique: false, ai: (y) => (y.kind === 'pokemon' ? 2 : 1) });
          if (!x) break;
          p.hand.push(this.pullFromDiscard(p, x)); n++;
        }
        return n;
      };
      switch (c.tkind) {
        case 'fightingGong': { const x = await take((y) => ofType('Fighting')(y) || (isBasic(y) && y.type === 'Fighting'), 'prompt.q.searchAny', 'Choose a basic Fighting Energy or Basic Fighting Pokémon.', { ai: (y) => (y.kind === 'pokemon' ? 2 : 1) }); this.shuffleDeck(p); if (x) L('got', { got: C(x) }); break; }
        case 'lilliesDetermination': { const n = p.prizes.length === 6 ? 8 : 6; this.shuffleHandIn(p); L('drew', { n: this.draw(p, n) }); break; }
        case 'megaSignal': { const x = await take((y) => isMega(y), 'prompt.q.searchPokemon', 'Choose a Mega Evolution Pokémon ex.'); this.shuffleDeck(p); if (x) L('got', { got: C(x) }); break; }
        case 'pokeVitalA': await this.heal(m, 150); break;
        case 'antheaConcordia': p.flags.antheaConcordia = true; break;
        case 'korrinasDetermination': p.flags.korrinaDet = true; break;
        case 'crasherWakesPassion': {
          const t = await this.pickMon(p, 'promote', this.allMons(p).filter((x) => x.card.type === 'Water'), 'prompt.q.shuffleOpp', { c: C(c) }, 'Shuffle which of your Water Pokémon into your deck?', (x) => x.damage - (x === p.active ? 0 : 5));
          if (!t) break;
          p.deck.push(...this.removeFromPlay(p, t)); shuffle(p.deck); this.plog(p, 'log.shuffledIn', { m: t.name });
          if (!p.active) await this.refillActive();
          break;
        }
        case 'reporter': {
          L('drew', { n: this.draw(p, 2) });
          this.plog(o, 'log.revealHand', { list: o.hand.map((x) => x.name).join(', ') || '-' });
          if (o.deck.length) this.plog(p, 'log.t.sawHand', { list: o.deck[o.deck.length - 1].name, c: C(c) });
          break;
        }
        case 'jett': L('drew', { n: this.draw(p, this.allMons(o).filter((x) => isMega(x.card)).length) }); break;
        case 'blowtorch': {
          const fe = await this.pickCard(p, 'discard', p.hand.filter((x) => basicEnergy(x) && x.energyType === 'Fire'), 'prompt.q.discard1', { c: C(c) }, 'Discard a Basic Fire Energy from your hand.', { unique: false, ai: () => 1 });
          if (!fe) break;
          p.discard.push(this.takeFromHand(p, fe));
          const pool = this.allMons(o).filter((x) => x.tools.length || x.energy.some((en) => en.special));
          const stadiumOpt = this.stadium && (!pool.length || (await this.yesNo(p, 'prompt.q.discardStadiumBonus', { c: C(c), b: 0 }, 'Discard the Stadium in play instead?', this.stadium.owner !== p.idx ? 1 : 0)));
          if (stadiumOpt) { this.players[this.stadium.owner].discard.push(this.stadium.card); this.log('log.stadiumOff', { c: C(this.stadium.card) }); this.stadium = null; break; }
          const t = await this.pickMon(p, 'snipe', pool, 'prompt.q.chillToy', { c: C(c) }, "Discard a Tool or Special Energy from which of the opponent's Pokémon?", (x) => x.tools.length + x.energy.filter((en) => en.special).length);
          if (!t) break;
          const opts = [...t.tools.map((x) => x.card), ...t.energy.filter((en) => en.special)];
          const x = await this.pickCard(p, 'discard', opts, 'prompt.q.chillToy', { c: C(c) }, `Discard which card from ${t.name}?`, { unique: false, ai: () => 1 });
          if (!x) break;
          const ti = t.tools.findIndex((y) => y.card === x);
          if (ti >= 0) { t.tools.splice(ti, 1); this.log('log.toolOff', { m: t.name, c: C(x) }, 'status'); } else { t.energy.splice(t.energy.indexOf(x), 1); this.log('log.energyRemoved', { m: t.name, c: C(x) }); }
          o.discard.push(x);
          break;
        }
        case 'firebreather': {
          let n = 0;
          for (let k = 0; k < 7; k++) { const x = await take((y) => basicEnergy(y) && y.energyType === 'Fire', 'prompt.q.searchEnergy', 'Choose a Basic Fire Energy.', { of: 7, none: k > 0, ai: () => 1 }); if (!x) break; n++; }
          this.shuffleDeck(p); L('drew', { n });
          break;
        }
        case 'lumioseGalette': {
          const a = p.active;
          await this.heal(a, 20);
          const cond = a.conditions()[0];
          if (cond) { delete a.status[cond]; this.log('log.cured', { m: a.name }, 'heal'); }
          break;
        }
        case 'naveen': {
          for (let k = 0; k < 60 && p.hand.length; k++) {
            const x = await this.pickCard(p, 'discard', p.hand, 'prompt.q.discard1', { c: C(c) }, 'Discard a card from your hand (or none to stop).', { none: true, unique: false, ai: (y) => (p.hand.length > 3 && y.kind === 'energy' && p.hand.filter((z) => z.kind === 'energy').length > 2 ? 1 : -2) });
            if (!x) break;
            p.discard.push(this.takeFromHand(p, x));
          }
          L('drew', { n: this.draw(p, Math.max(0, 5 - p.hand.length)) });
          break;
        }
        case 'tarragon': { const n = await fromDiscard((y) => (y.kind === 'pokemon' && y.type === 'Fighting') || (basicEnergy(y) && y.energyType === 'Fighting'), 4, 'prompt.q.fromDiscard'); L('drew', { n }); break; }
        case 'energySwatter': {
          this.plog(o, 'log.revealHand', { list: o.hand.map((x) => x.name).join(', ') || '-' });
          const x = await this.pickCard(p, 'search', o.hand.filter((y) => y.kind === 'energy'), 'prompt.q.searchAny', { c: C(c) }, "Choose an Energy card from the opponent's hand.", { look: o.hand, ai: (y) => (y.special ? 2 : 1) });
          if (x) { o.deck.unshift(...o.hand.splice(o.hand.indexOf(x), 1)); this.plog(o, 'log.toBottom', { n: 1 }); }
          break;
        }
        case 'holeDiggingShovel': { const out = p.deck.splice(-Math.min(2, p.deck.length)); p.discard.push(...out); this.plog(p, 'log.milled', { n: out.length }); break; }
        case 'jacinthe': {
          const t = await this.pickMon(p, 'heal', this.allMons(p).filter((x) => x.card.type === 'Psychic' && x.damage), 'prompt.q.healWhich', { c: C(c), n: 150 }, 'Heal 150 damage from which Psychic Pokémon?', (x) => x.damage);
          if (t) await this.heal(t, 150);
          break;
        }
        case 'darkBell': for (const x of [p.active, o.active]) if (x && x.card.type !== 'Darkness') this.applyStatus(x, 'confused'); break;
        case 'gladionsFinalBattle': p.flags.gladion = true; break;
        case 'gwynn': {
          let n = 0;
          for (let k = 0; k < 2; k++) { const x = await this.pickCard(p, 'discard', p.hand.filter((y) => y.kind === 'pokemon' && !y.ruleBox), 'prompt.q.discard1', { c: C(c) }, 'Discard a Pokémon without a Rule Box (or none to stop).', { none: k > 0, unique: false, ai: () => 1 }); if (!x) break; p.discard.push(this.takeFromHand(p, x)); n++; }
          L('drew', { n: this.draw(p, 3 * n) });
          break;
        }
        case 'mistysVitality': {
          const t = await this.pickMon(p, 'attachTo', this.allMons(p), 'prompt.q.attachTo', { c: C(c) }, 'Attach the Water Energy to which Pokémon?', (x) => (x.card.type === 'Water' ? 3 : 0) + (x === p.active ? 1 : 0));
          for (let k = 0; k < 4 && t; k++) {
            const en = await take((y) => basicEnergy(y) && y.energyType === 'Water', 'prompt.q.searchEnergy', 'Choose a Basic Water Energy to attach.', { of: 4, none: k > 0, ai: () => 1 });
            if (!en) break;
            t.energy.push(this.takeFromHand(p, en)); this.plog(p, 'log.energy', { c: C(en), m: t.name });
          }
          this.shuffleDeck(p);
          p.flags.trainerEndsTurn = true;
          break;
        }
        case 'rustSyndicateGrunt': {
          const t = await this.pickMon(p, 'snipe', this.allMons(o).filter((x) => x.energy.length), 'prompt.q.chillToy', { c: C(c) }, "Discard an Energy from which of the opponent's Pokémon?", (x) => (x === o.active ? 3 : 0) + x.energy.length);
          const en = t && (await this.chooseEnergy(p, t, t.energy, 'prompt.q.moveFrom', `Discard which Energy from ${t.name}?`));
          if (en) { o.discard.push(...t.energy.splice(t.energy.indexOf(en), 1)); this.log('log.energyRemoved', { m: t.name, c: C(en) }); }
          break;
        }
        case 'crushingHammer': {
          if (!(await this.flip('trainer', { c: C(c) }, [{ key: 'coin.o.removeEnergy', params: {} }, { key: 'coin.o.nothing', params: {} }]))) break;
          const t = await this.pickMon(p, 'snipe', this.allMons(o).filter((x) => x.energy.length), 'prompt.q.chillToy', { c: C(c) }, "Discard an Energy from which of the opponent's Pokémon?", (x) => (x === o.active ? 3 : 0) + x.energy.length);
          const en = t && (await this.chooseEnergy(p, t, t.energy, 'prompt.q.moveFrom', `Discard which Energy from ${t.name}?`));
          if (en) { o.discard.push(...t.energy.splice(t.energy.indexOf(en), 1)); this.log('log.energyRemoved', { m: t.name, c: C(en) }); }
          break;
        }
        case 'greatHaulNet': {
          let n = 0;
          for (const [ok, en] of [[(x) => x.kind === 'pokemon' && x.type === 'Water', 'Choose a Water Pokémon to shuffle into your deck.'], [(x) => basicEnergy(x) && x.energyType === 'Water', 'Choose a Basic Water Energy to shuffle into your deck.']])
            for (let k = 0; k < 3; k++) { const x = await this.pickCard(p, 'search', p.discard.filter(ok), 'prompt.q.fromDiscard', { c: C(c) }, en, { of: 3, none: true, ai: () => 1 }); if (!x) break; p.deck.push(this.pullFromDiscard(p, x)); n++; }
          this.shuffleDeck(p); this.plog(p, 'log.t.shuffledBack', { c: C(c), n });
          break;
        }
        case 'philippe': {
          const t = await this.pickMon(p, 'attachTo', this.allMons(p).filter((x) => x.card.type === 'Metal'), 'prompt.q.attachTo', { c: C(c) }, 'Attach the Energy to which Metal Pokémon?', (x) => (x === p.active ? 2 : 0) - x.energy.length * 0.2);
          if (t) await this.attachFromDiscard(p, [t], 2, (x) => basicEnergy(x) && x.energyType === 'Metal', C(c), { upTo: true });
          break;
        }
        case 'roxiesPerformance': o.until.roxie = this.turn + 1; break;
        case 'transformationTome': {
          const t2 = p.hand.find((x) => x.tkind === 'transformationTome');
          if (t2) p.discard.push(this.takeFromHand(p, t2)); // the second Tome goes too
          const nb = await this.pickCard(p, 'search', p.discard.filter((x) => x.kind === 'pokemon' && x.stage === 0 && !x.fossil), 'prompt.q.fromDiscard', { c: C(c) }, 'Choose a Basic Pokémon from your discard pile.', { ai: (y) => y.hp + (y.prizes || 1) * 20 });
          const t = nb && (await this.pickMon(p, 'promote', this.allMons(p).filter((x) => x.stack.length === 1 && !x.card.fossil), 'prompt.q.switchSelf', { c: C(c) }, `Switch ${nb.name} with which of your Basic Pokémon?`, (x) => -x.card.hp));
          if (t) { const old = t.stack[0]; t.stack[0] = this.pullFromDiscard(p, nb); p.discard.push(old); this.plog(p, 'log.t.transformed', { a: old.name, b: nb.name }); }
          break;
        }
        case 'jumboIceCream': await this.heal(p.active, 80); break;
        case 'azsTranquility': {
          const old = p.active;
          const t = await this.pickMon(p, 'promote', p.bench, 'prompt.q.switchSelf', { c: C(c) }, 'Choose which Benched Pokémon becomes Active.', (x) => x.hpLeft / 10 + x.energy.length * 5);
          this.swapActive(p, t);
          L('switch', { m: p.active.name });
          await this.becameActive(p);
          if (old.card.tags?.includes('ex') && old.damage) await this.heal(old, 80);
          break;
        }
        case 'emma': {
          const n = o.hand.filter((x) => x.kind === 'pokemon').length;
          this.plog(o, 'log.revealHand', { list: o.hand.map((x) => x.name).join(', ') || '-' });
          L('drew', { n: this.draw(p, n) });
          break;
        }
        case 'canari': {
          const x = await this.pickCard(p, 'discard', p.hand, 'prompt.q.discard1', { c: C(c) }, 'Choose a card from your hand to discard.', { unique: false, ai: (y) => (y.kind === 'energy' ? 2 : y.ttype === 'supporter' ? -2 : 0) });
          if (!x) break;
          p.discard.push(this.takeFromHand(p, x));
          let n = 0;
          for (let k = 0; k < 4; k++) { const y = await take((z) => z.kind === 'pokemon' && z.type === 'Lightning', 'prompt.q.searchPokemon', 'Choose a Lightning Pokémon.', { of: 4, none: k > 0 }); if (!y) break; n++; }
          this.shuffleDeck(p); L('drew', { n });
          break;
        }
        case 'urbain': L('drew', { n: this.draw(p, 3) }); break;
        case 'waitress': {
          const top = p.deck.slice(-6);
          const en = await this.pickCard(p, 'search', top.filter(basicEnergy), 'prompt.q.searchEnergy', { c: C(c) }, 'Choose a Basic Energy to attach.', { look: top, none: true, ai: () => 1 });
          if (en) {
            const t = await this.pickMon(p, 'attachTo', this.allMons(p), 'prompt.q.attachTo', { c: C(c) }, `Attach ${en.name} to which Pokémon?`, (x) => (x === p.active ? 2 : 0) + (x.card.attacks?.some((a) => a.cost.includes(en.energyType)) ? 2 : 0));
            await this.hooks.onAttach?.({ p: p.idx, mon: t.id, card: en });
            t.energy.push(this.searchDeck(p, en)); this.plog(p, 'log.energy', { c: C(en), m: t.name });
          }
          this.shuffleDeck(p);
          break;
        }
        case 'picnicker': {
          const heads = await this.flip('trainer', { c: C(c) }, [{ key: 'coin.o.draw', params: { n: 4 } }, { key: 'coin.o.draw', params: { n: 2 } }]);
          L('drew', { n: this.draw(p, heads ? 4 : 2) });
          break;
        }
        case 'mortysConviction': {
          const x = await this.pickCard(p, 'discard', p.hand, 'prompt.q.discard1', { c: C(c) }, 'Choose a card from your hand to discard.', { unique: false, ai: (y) => (y.kind === 'energy' ? 2 : y.ttype === 'supporter' ? -2 : 0) });
          if (x) { p.discard.push(this.takeFromHand(p, x)); L('drew', { n: this.draw(p, o.bench.length) }); }
          break;
        }
        case 'rebootPod':
          for (const t of this.allMons(p).filter((x) => x.card.tags?.includes('Future'))) {
            const en = await this.pickCard(p, 'search', p.discard.filter(basicEnergy), 'prompt.q.attachWhichEnergy', { c: C(c) }, `Attach which Basic Energy from your discard pile to ${t.name}?`, { none: true, ai: () => 1 });
            if (!en) continue;
            t.energy.push(this.pullFromDiscard(p, en)); this.plog(p, 'log.energy', { c: C(en), m: t.name });
          }
          break;
        case 'salvatore': {
          const can = (x) => p.deck.some((y) => y.kind === 'pokemon' && y.evolvesFrom === x.name && !y.power);
          const t = await this.pickMon(p, 'evolveWhich', this.allMons(p).filter(can), 'prompt.q.evolveWhich', { c: C(c) }, 'Which of your Pokémon evolves (from your deck)?', (x) => (x === p.active ? 2 : 0) + x.card.stage);
          const x = t && (await this.pickCard(p, 'search', p.deck.filter((y) => y.kind === 'pokemon' && y.evolvesFrom === t.name && !y.power), 'prompt.q.searchPokemon', { c: C(c) }, 'Choose the Pokémon to evolve into.', { ai: (y) => (y.prizes || 1) }));
          if (x) await this.evolveMon(p, t, x, { fromDeck: true });
          this.shuffleDeck(p);
          break;
        }
        case 'awakeningDrum': L('drew', { n: this.draw(p, this.allMons(p).filter((x) => x.card.tags?.includes('Ancient')).length) }); break;
        case 'biancasDevotion': await this.heal(m, m.damage); break;
        case 'boxedOrder': { // up to 2 Items, then the turn ends
          let n = 0;
          for (let k = 0; k < 2; k++) { const x = await take((y) => y.ttype === 'item', 'prompt.q.searchAny', 'Choose an Item card.', { of: 2, none: k > 0, ai: () => 1 }); if (!x) break; n++; }
          this.shuffleDeck(p); L('drew', { n });
          p.flags.trainerEndsTurn = true;
          break;
        }
        case 'handTrimmer': // the opponent discards first
          for (const q of [o, p]) while (q.hand.length > 5) {
            const x = await this.pickCard(q, 'discard', q.hand, 'prompt.q.xerosic', { c: C(c) }, 'Choose a card from your hand to discard.', { unique: false, ai: (y) => (y.kind === 'energy' ? 2 : y.kind === 'pokemon' && y.stage === 0 ? 1 : y.ttype === 'supporter' ? -2 : 0) });
            q.discard.push(...q.hand.splice(q.hand.indexOf(x), 1)); this.plog(q, 'log.randomDiscard', { c: C(x) });
          }
          break;
        case 'masterBall': { const x = await take((y) => y.kind === 'pokemon', 'prompt.q.searchPokemon', 'Choose a Pokémon.'); this.shuffleDeck(p); if (x) L('got', { got: C(x) }); break; }
        case 'xerosicsMachinations': {
          while (o.hand.length > 3) {
            const x = await this.pickCard(o, 'discard', o.hand, 'prompt.q.xerosic', { c: C(c) }, 'Choose a card from your hand to discard.', { unique: false, ai: (y) => (y.kind === 'energy' ? 2 : y.kind === 'pokemon' && y.stage === 0 ? 1 : y.ttype === 'supporter' ? -2 : 0) });
            o.discard.push(...o.hand.splice(o.hand.indexOf(x), 1)); this.plog(o, 'log.randomDiscard', { c: C(x) });
          }
          break;
        }
        case 'cassiopeia': {
          let n = 0;
          for (let k = 0; k < 2 && p.deck.length; k++) {
            const x = await this.pickCard(p, 'search', p.deck, 'prompt.q.searchAny', { c: C(c) }, 'Choose any card from your deck.', { of: 2, none: k > 0, ai: (y) => (y.tkind === 'rareCandy' ? 5 : y.ttype === 'supporter' ? 4 : y.kind === 'pokemon' && y.stage > 0 ? 3 : 1) });
            if (!x) break;
            p.hand.push(this.searchDeck(p, x)); n++;
          }
          this.shuffleDeck(p); L('drew', { n });
          break;
        }
        case 'colresssTenacity': {
          const a1 = await take((y) => y.ttype === 'stadium', 'prompt.q.searchAny', 'Choose a Stadium card.', { none: true, ai: () => 1 });
          const a2 = await take((y) => y.kind === 'energy', 'prompt.q.searchEnergy', 'Choose an Energy card.', { none: true, ai: (y) => (y.special ? 2 : 1) });
          this.shuffleDeck(p); L('drew', { n: (a1 ? 1 : 0) + (a2 ? 1 : 0) });
          break;
        }
        case 'dangerousLaser': this.applyStatus(o.active, 'burned'); this.applyStatus(o.active, 'confused'); break;
        case 'kofu': {
          for (let k = 0; k < 2; k++) {
            const x = await this.pickCard(p, 'discard', p.hand, 'prompt.q.kofu', { c: C(c), k: k + 1 }, 'Choose a card from your hand to put on the bottom of your deck.', { unique: false, ai: (y) => (y.kind === 'energy' ? 2 : y.kind === 'pokemon' && y.stage === 0 ? 1 : 0) });
            p.deck.unshift(this.takeFromHand(p, x));
          }
          L('drew', { n: this.draw(p, 4) });
          break;
        }
        case 'preciousTrolley': {
          while (p.bench.length < this.benchMax(p)) {
            const x = await this.pickCard(p, 'search', p.deck.filter(isBasic), 'prompt.q.callFamily', { c: C(c) }, 'Choose a Basic Pokémon to put onto your Bench.', { of: this.benchMax(p) - p.bench.length, none: true, ai: (y) => y.hp + (y.prizes ? 50 : 0) });
            if (!x) break;
            await this.benchFromDeck(p, x);
          }
          this.shuffleDeck(p);
          break;
        }
        case 'teraOrb': { const x = await take((y) => y.kind === 'pokemon' && y.tera, 'prompt.q.searchPokemon', 'Choose a Tera Pokémon.'); this.shuffleDeck(p); if (x) L('got', { got: C(x) }); break; }
        case 'energySearchPro': {
          const used = [];
          for (;;) {
            const x = await take((y) => basicEnergy(y) && !used.includes(y.energyType), 'prompt.q.searchEnergy', 'Choose a Basic Energy of a new type.', { of: new Set(p.deck.filter(basicEnergy).map((e) => e.energyType)).size, none: true, ai: () => 1 });
            if (!x) break;
            used.push(x.energyType);
          }
          this.shuffleDeck(p); L('drew', { n: used.length });
          break;
        }
        case 'jasminesGaze': p.until.jasmine = this.turn + 1; this.plog(p, 'log.jasmine'); break;
        case 'lisiasAppeal': {
          const t = await this.pickMon(p, 'lure', o.bench.filter((x) => x.card.stage === 0), 'prompt.lure.text', {}, "Pull which of the opponent's Benched Basic Pokémon into the Active Spot?", (x) => -x.hpLeft / 10 + (x.card.prizes ? 40 : 0));
          if (t) { this.swapActive(o, t); this.log('log.lure', { m: t.name }); this.applyStatus(o.active, 'confused'); }
          break;
        }
        case 'meddlingMemo': { const n = o.hand.length; shuffle(o.hand); o.deck.unshift(...o.hand.splice(0)); this.plog(o, 'log.t.newHand', { n: this.draw(o, n) }); break; }
        case 'megatonBlower': {
          for (const x of this.allMons(o)) {
            if (x.tools.length) { o.discard.push(...x.tools.splice(0).map((t) => t.card)); this.log('log.toolsDiscarded', { m: x.name }, 'status'); }
            const sp = x.energy.filter((en) => en.special);
            if (sp.length) { x.energy = x.energy.filter((en) => !sp.includes(en)); o.discard.push(...sp); this.log('log.discardedAll', { m: x.name, n: sp.length }, 'status'); }
          }
          if (this.stadium) { this.players[this.stadium.owner].discard.push(this.stadium.card); this.log('log.stadiumOff', { c: C(this.stadium.card) }); this.stadium = null; }
          break;
        }
        case 'miracleHeadset': { const n = await fromDiscard((y) => y.ttype === 'supporter', 2, 'prompt.q.fromDiscard'); L('drew', { n }); break; }
        case 'clemontsQuickWit': for (const x of this.allMons(p)) if (x.card.type === 'Lightning' && x.damage) await this.heal(x, 60); break;
        case 'cyrano': {
          let n = 0;
          for (let k = 0; k < 3; k++) { const x = await take((y) => y.kind === 'pokemon' && y.tags?.includes('ex'), 'prompt.q.searchPokemon', 'Choose a Pokémon ex.', { of: 3, none: k > 0 }); if (!x) break; n++; }
          this.shuffleDeck(p); L('drew', { n });
          break;
        }
        case 'deductionKit': {
          const top = p.deck.splice(-3);
          this.plog(p, 'log.t.sawHand', { list: top.map((x) => x.name).reverse().join(', '), c: C(c) });
          if (await this.yesNo(p, 'prompt.q.deductionBottom', { c: C(c) }, 'Shuffle these cards and put them on the bottom of your deck? (No: put them back on top in an order you choose.)', 0)) { shuffle(top); p.deck.unshift(...top); break; }
          const order = [];
          while (top.length) { // pick the top card first
            const x = top.length === 1 ? top[0] : await this.pickCard(p, 'search', top, 'prompt.q.deductionOrder', { c: C(c), k: order.length + 1 }, 'Which card goes next from the top?', { look: top, unique: false, ai: (y) => (y.ttype === 'supporter' ? 3 : y.kind === 'energy' ? 2 : 1) });
            order.push(...top.splice(top.indexOf(x), 1));
          }
          p.deck.push(...order.reverse()); // the deck's top is its end
          break;
        }
        case 'dragonElixir': await this.heal(p.active, 60); break;
        case 'drasna': {
          this.shuffleHandIn(p);
          const heads = await this.flip('trainer', { c: C(c) }, [{ key: 'coin.o.draw', params: { n: 8 } }, { key: 'coin.o.draw', params: { n: 3 } }]);
          L('drew', { n: this.draw(p, heads ? 8 : 3) });
          break;
        }
        case 'duskBall': {
          const bottom = p.deck.slice(0, 7);
          const x = await this.pickCard(p, 'search', bottom.filter((y) => y.kind === 'pokemon'), 'prompt.q.searchPokemon', { c: C(c) }, 'Choose a Pokémon from the bottom 7 cards of your deck.', { look: bottom, none: true, ai: pokeAi });
          if (x) { p.hand.push(this.searchDeck(p, x)); L('got', { got: C(x) }); }
          this.shuffleDeck(p);
          break;
        }
        case 'brilliantBlender': {
          let n = 0;
          for (let k = 0; k < 5 && p.deck.length; k++) {
            const x = await this.pickCard(p, 'discard', p.deck, 'prompt.q.blender', { c: C(c) }, 'Choose a card from your deck to discard.', { of: 5, none: true, ai: (y) => (y.kind === 'energy' && !y.special ? 2 : y.kind === 'pokemon' ? 1 : 0) });
            if (!x) break;
            p.discard.push(this.searchDeck(p, x)); n++;
          }
          this.shuffleDeck(p);
          this.plog(p, 'log.milled', { n });
          break;
        }
        case 'callBell': { const x = await take((y) => y.ttype === 'supporter', 'prompt.q.searchAny', 'Choose a Supporter card.', { ai: () => 1 }); this.shuffleDeck(p); if (x) L('got', { got: C(x) }); break; }
        case 'chillTeaserToy': {
          const t = await this.pickMon(p, 'snipe', this.allMons(o).filter((x) => x.energy.length), 'prompt.q.chillToy', { c: C(c) }, "Put an Energy from which of the opponent's Pokémon into their hand?", (x) => (x === o.active ? 3 : 0) + x.energy.length);
          if (t) { const en = await this.pickCard(p, 'discard', t.energy, 'prompt.q.oppEnergyDiscard', { c: C(c) }, 'Which Energy goes back to their hand?', { unique: false, ai: (y) => (y.special ? 2 : 1) }); o.hand.push(...t.energy.splice(t.energy.indexOf(en), 1)); this.log('log.toolOff', { m: t.name, c: C(en) }, 'status'); }
          break;
        }
        case 'rotoStick': {
          const top = p.deck.splice(-4);
          let n = 0;
          for (;;) {
            const x = await this.pickCard(p, 'search', top.filter((y) => y.ttype === 'supporter'), 'prompt.q.searchAny', { c: C(c) }, 'Choose a Supporter card to put into your hand.', { of: top.filter((y) => y.ttype === 'supporter').length, look: top, none: true, unique: false, ai: () => 1 });
            if (!x) break;
            p.hand.push(...top.splice(top.indexOf(x), 1)); n++;
          }
          p.deck.push(...top); this.shuffleDeck(p);
          L('drew', { n });
          break;
        }
        case 'scoopUpCyclone': p.hand.push(...this.removeFromPlay(p, m)); L('scoop', { m: m.name }); await this.refillActive(); break;
        case 'treasureTracker': {
          let n = 0;
          for (let k = 0; k < 5; k++) {
            const x = await this.pickCard(p, 'search', p.deck.filter((y) => y.ttype === 'tool'), 'prompt.q.searchAny', { c: C(c) }, 'Choose a Pokémon Tool card.', { of: 5, none: k > 0, ai: () => 1 });
            if (!x) break;
            p.hand.push(this.searchDeck(p, x)); n++;
          }
          this.shuffleDeck(p);
          L('drew', { n });
          break;
        }
        case 'eri': {
          this.plog(p, 'log.t.sawHand', { list: o.hand.map((x) => x.name).join(', '), c: C(c) });
          for (let k = 0; k < 2; k++) {
            const x = await this.pickCard(p, 'search', o.hand.filter((y) => y.ttype === 'item'), 'prompt.q.oppHandDiscard', { c: C(c) }, "Choose an Item card from the opponent's hand to discard.", { look: o.hand, none: k > 0, unique: false, ai: (y) => (y.tkind === 'rareCandy' || y.tkind === 'ultraBall' ? 3 : 1) });
            if (!x) break;
            o.discard.push(...o.hand.splice(o.hand.indexOf(x), 1)); this.plog(o, 'log.randomDiscard', { c: C(x) });
          }
          break;
        }
        case 'tyme': { // name a Pokémon in hand; the opponent guesses its HP from the HPs that card name has
          const x = await this.pickCard(p, 'search', p.hand.filter((y) => y.kind === 'pokemon'), 'prompt.q.tymeName', { c: C(c) }, 'Choose a Pokémon in your hand for the opponent to guess its HP.', { unique: false, ai: (y) => { const hs = new Set(Object.values(CARDS).filter((z) => z.name === y.name).map((z) => z.hp)); return hs.size * 10 + (hs.has(y.hp) ? 0 : 1); } });
          if (!x) break;
          const hps = [...new Set([x.hp, ...Object.values(CARDS).filter((z) => z.kind === 'pokemon' && z.name === x.name).map((z) => z.hp)])].sort((a1, b1) => a1 - b1);
          const pop = (h) => Object.values(CARDS).filter((z) => z.name === x.name && z.hp === h).length;
          const id = await this.pick(o, 'tyme', 'prompt.gen.title', 'prompt.q.tymeGuess', hps.map((h) => ({ id: String(h), label: { key: 'opt.hp', params: { n: h } }, en: `${h} HP`, ai: pop(h) })), { params: { c: C(c), m: x.name }, en: `Guess the HP of the ${x.name} in the opponent's hand.` });
          const right = Number(id) === x.hp;
          this.log('log.tyme', { m: x.name, n: x.hp, g: Number(id) }, 'status');
          if (right) this.plog(o, 'log.t.drewN', { n: this.draw(o, 4) }); else L('drew', { n: this.draw(p, 4) });
          break;
        }
        case 'janinesSecretArt': {
          const used = [];
          for (let k = 0; k < 2 && p.deck.some(ofType('Darkness')); k++) {
            const pool = this.allMons(p).filter((x) => x.card.type === 'Darkness' && !used.includes(x));
            if (!pool.length) break;
            const t = await this.pickMonOrNone(p, 'attachTo', pool, 'prompt.q.attachTo', { c: C(c) }, 'Attach a Basic Darkness Energy from your deck to which Darkness Pokémon?', (x) => (x === p.active ? 1 : 2) - x.energy.length * 0.2);
            if (!t) break;
            used.push(t);
            const en = p.deck.find(ofType('Darkness'));
            await this.hooks.onAttach?.({ p: p.idx, mon: t.id, card: en });
            t.energy.push(this.searchDeck(p, en));
            this.plog(p, 'log.energy', { c: C(en), m: t.name });
          }
          this.shuffleDeck(p);
          if (p.active && used.includes(p.active)) this.applyStatus(p.active, 'poisoned');
          break;
        }
        case 'kieran':
          if (act.mode === 'switch') { this.swapActive(p, m); L('switch', { m: p.active.name }); await this.becameActive(p); }
          else { p.flags.kieran = true; this.plog(p, 'log.boostEx', { n: 30 }); }
          break;
        case 'atticus': this.shuffleHandIn(p); L('drew', { n: this.draw(p, 7) }); break;
        case 'brassius': { const n = p.hand.length + 1; this.shuffleHandIn(p); L('drew', { n: this.draw(p, n) }); break; }
        case 'giacomo': {
          for (const x of this.allMons(o)) {
            const sp = x.energy.filter((en) => en.special); if (!sp.length) continue;
            const en = sp.length > 1 ? await this.chooseEnergy(p, x, sp, 'prompt.q.removeWhichEnergy', "Which of the opponent's Special Energy do you discard?") : sp[0];
            if (!en) continue; x.energy.splice(x.energy.indexOf(en), 1); o.discard.push(en); this.log('log.discardedAll', { m: x.name, n: 1 }, 'status');
          }
          break;
        }
        case 'ortega': {
          this.plog(o, 'log.revealHand', { list: o.hand.map((x) => x.name).join(', ') || '-' });
          const x = await this.pickCard(p, 'search', o.hand, 'prompt.q.searchAny', { c: C(c) }, "Choose a card from the opponent's hand to put on the bottom of their deck.", { look: o.hand, unique: false, ai: (y) => (y.ttype === 'supporter' ? 3 : y.kind === 'energy' ? 2 : 1) });
          if (x) {
            o.deck.unshift(...o.hand.splice(o.hand.indexOf(x), 1)); this.plog(o, 'log.toBottom', { n: 1 });
            if (o.deck.length && (await this.yesNo(o, 'prompt.q.mayDraw', { c: C(c), n: 1 }, 'Draw a card?', 1))) this.plog(o, 'log.t.drewN', { n: this.draw(o, 1) });
          }
          break;
        }
        case 'raifort': {
          const top = p.deck.splice(-Math.min(5, p.deck.length)); let n = 0;
          for (let k = 0; k < 5 && top.length; k++) {
            const x = await this.pickCard(p, 'search', top, 'prompt.q.searchAny', { c: C(c) }, 'Choose a card to discard.', { look: top, of: 5, none: true, unique: false, ai: () => -2 });
            if (!x) break;
            p.discard.push(...top.splice(top.indexOf(x), 1)); n++;
          }
          p.deck.push(...top); this.plog(p, 'log.milled', { n });
          break;
        }
        case 'lacey': { const n = o.prizes.length <= 3 ? 8 : 4; this.shuffleHandIn(p); L('drew', { n: this.draw(p, n) }); break; }
        case 'larrysSkill': {
          p.discard.push(...p.hand.splice(0));
          // One box each: a Pokémon, a Supporter and a Basic Energy.
          const got = await this.pickEach(p, [
            { label: { text: 'Pokémon' }, ok: (y) => y.kind === 'pokemon', ai: (y) => (y.stage > 0 ? 2 : 1) },
            { label: { text: 'Supporter' }, ok: (y) => y.ttype === 'supporter', ai: () => 1 },
            { label: { text: 'Basic Energy' }, ok: basicEnergy, ai: () => 1 },
          ], 'prompt.q.searchAny', { c: C(c) }, 'Choose a Pokémon, a Supporter card and a Basic Energy card.');
          for (const x of got) if (x) p.hand.push(this.searchDeck(p, x));
          this.shuffleDeck(p);
          L('drew', { n: p.hand.length });
          break;
        }
        case 'maxRod': { const n = await fromDiscard((y) => y.kind === 'pokemon' || basicEnergy(y), 5, 'prompt.q.fromDiscard'); L('drew', { n }); break; }
        case 'ogresMask': {
          const inPlay = this.allMons(p).filter((x) => x.card.tags?.includes('ex') && x.name.includes('Ogerpon'));
          const t = await this.pickMon(p, 'promote', inPlay, 'prompt.q.ogresMaskFrom', { c: C(c) }, 'Swap which Ogerpon ex in play?', (x) => x.damage);
          const x = await this.pickCard(p, 'search', p.discard.filter((y) => y.kind === 'pokemon' && y.tags?.includes('ex') && y.name.includes('Ogerpon')), 'prompt.q.fromDiscard', { c: C(c) }, 'Which Ogerpon ex from your discard pile takes its place?', { ai: () => 1 });
          if (!t || !x) break;
          const old = t.stack[t.stack.length - 1];
          p.discard.splice(p.discard.indexOf(x), 1, old);
          t.stack[t.stack.length - 1] = x;
          this.plog(p, 'log.ogresMask', { a: old.name, b: x.name });
          break;
        }
        case 'briar': p.flags.briar = true; this.plog(p, 'log.briar', {}); break;
        case 'bugCatchingSet': {
          const top = p.deck.splice(-7);
          const ok = (y) => (y.kind === 'pokemon' && y.type === 'Grass') || (basicEnergy(y) && y.energyType === 'Grass');
          let n = 0;
          for (let k = 0; k < 2; k++) {
            const x = await this.pickCard(p, 'search', top.filter(ok), 'prompt.q.searchAny', { c: C(c) }, 'Choose a Grass Pokémon or Basic Grass Energy to put into your hand.', { look: top, of: 2, none: true, unique: false, ai: (y) => (y.kind === 'pokemon' ? 2 : 1) });
            if (!x) break;
            p.hand.push(...top.splice(top.indexOf(x), 1)); n++;
          }
          p.deck.push(...top); this.shuffleDeck(p);
          L('drew', { n });
          break;
        }
        case 'carmine': p.discard.push(...p.hand.splice(0)); L('drew', { n: this.draw(p, 5) }); break;
        case 'crispin': {
          const first = await this.pickCard(p, 'search', p.deck.filter(basicEnergy), 'prompt.q.crispinPick', { c: C(c) }, 'Choose 2 Basic Energy of different types. Next, you attach 1 to your Pokémon and the other goes into your hand. If you pick only 1, it goes into your hand.', { of: 2, distinct: 'energyType', ai: () => 1 });
          if (first) {
            const second = await this.pickCard(p, 'search', p.deck.filter((y) => basicEnergy(y) && y !== first && y.energyType !== first.energyType), 'prompt.q.crispinPick', { c: C(c) }, 'Choose 2 Basic Energy of different types. Next, you attach 1 to your Pokémon and the other goes into your hand. If you pick only 1, it goes into your hand.', { of: 2, distinct: 'energyType', none: true, ai: () => 1 });
            const mons = this.allMons(p);
            if (!second || !mons.length) p.hand.push(this.searchDeck(p, first)); // only 1: it goes into the hand
            else {
              // Then, on the board: which of the 2 goes onto which Pokémon (dragged there); the other goes into the hand.
              const score = (e, m) => (m === p.active ? 2 : 0) + (m.card.attacks?.some((a) => a.cost.includes(e.energyType)) ? 2 : 0);
              const opts = [first, second].flatMap((e) => mons.map((m) => ({ id: `${e.uid}:${m.id}`, card: e, mon: m, ai: score(e, m) })));
              const id = await this.pick(p, 'attachOneOf', 'prompt.gen.title', 'prompt.q.crispinAttach', opts, { params: { c: C(c) }, en: 'Drag 1 Energy onto one of your Pokémon. The other goes into your hand.' });
              const o = opts.find((x) => x.id === id) || [...opts].sort((a, b) => b.ai - a.ai)[0];
              const other = o.card === first ? second : first;
              await this.hooks.onAttach?.({ p: p.idx, mon: o.mon.id, card: o.card });
              o.mon.energy.push(this.searchDeck(p, o.card));
              this.plog(p, 'log.energy', { c: C(o.card), m: o.mon.name });
              p.hand.push(this.searchDeck(p, other));
            }
          }
          this.shuffleDeck(p);
          break;
        }
        case 'friendsInPaldea': L('drew', { n: this.draw(p, 3) }); break;
        case 'glassTrumpet': {
          // A player's screen: pick up to 2 Pokémon on the board first, then drag an Energy from the discard pile onto each.
          const ctl = this.controllers[p.idx];
          const bench = p.bench.filter((x) => x.card.type === 'Colorless');
          const max = Math.min(2, bench.length, p.discard.filter(basicEnergy).length);
          if (ctl.attachStage && max > 0) {
            const ans = (await ctl.attachStage(this, p, { title: 'prompt.gen.title', text: 'prompt.q.trumpetMons', drag: 'prompt.q.trumpetDrag',
              params: { c: C(c) }, mons: bench, energy: p.discard.filter(basicEnergy), pool: [...p.discard], max })) || [];
            const done = new Set();
            for (const { uid, to } of ans) {
              const t = bench.find((m) => String(m.id) === String(to));
              const en = p.discard.find((x) => String(x.uid) === String(uid) && basicEnergy(x));
              if (!t || !en || done.has(t) || done.size >= max) continue;
              done.add(t);
              await this.hooks.onAttach?.({ p: p.idx, mon: t.id, card: en });
              t.energy.push(this.pullFromDiscard(p, en));
              this.plog(p, 'log.energy', { c: C(en), m: t.name });
            }
            if (done.size) break; // "up to 2" from public cards means at least 1: an empty answer falls through to the forced pick below
          }
          const used = [];
          for (let k = 0; k < 2 && p.discard.some(basicEnergy); k++) {
            const pool = p.bench.filter((x) => x.card.type === 'Colorless' && !used.includes(x));
            if (!pool.length) break;
            const q = ['attachTo', pool, 'prompt.q.attachTo', { c: C(c) }, 'Attach a Basic Energy from your discard pile to which Benched Colorless Pokémon?', (x) => 5 - x.energy.length];
            const t = await this.pickMonOrNone(p, ...q); // "up to 2" on the Bench: the engine makes the first a must
            if (!t) break;
            used.push(t);
            await this.attachFromDiscard(p, [t], 1, basicEnergy, c.name);
          }
          break;
        }
        case 'amarys': p.flags.amarys = true; L('drew', { n: this.draw(p, 4) }); break;
        case 'nsPPUp': await this.attachFromDiscard(p, p.bench.filter((x) => x.name.startsWith("N's")), 1, basicEnergy, c.name); break;
        case 'redeemableTicket': { // the Prize cards go to the bottom of the deck, the same number come off the top
          const n = p.prizes.length;
          shuffle(p.prizes); p.deck.unshift(...p.prizes.splice(0));
          p.prizes = p.deck.splice(-n);
          this.plog(p, 'log.t.newPrizes', { n });
          break;
        }
        case 'ruffian': {
          const t = await this.pickMon(p, 'snipe', this.allMons(o).filter((x) => x.tools.length || x.energy.some((en) => en.special)), 'prompt.q.ruffian', { c: C(c) }, "Discard a Pokémon Tool and a Special Energy from which of the opponent's Pokémon?", (x) => x.tools.length + x.energy.filter((en) => en.special).length + (x === o.active ? 1 : 0));
          if (!t) break;
          if (t.tools.length) { const tl = t.tools.shift(); o.discard.push(tl.card); this.log('log.toolOff', { m: t.name, c: C(tl.card) }, 'status'); }
          const sp = t.energy.find((en) => en.special);
          if (sp) { t.energy.splice(t.energy.indexOf(sp), 1); o.discard.push(sp); this.log('log.toolOff', { m: t.name, c: C(sp) }, 'status'); }
          break;
        }
        case 'billyONare': { let n = this.draw(p, 2); if (p.hand.length >= 10) n += this.draw(p, 2); L('drew', { n }); break; }
        case 'blackBeltsTraining': p.flags.blackBelt = true; this.plog(p, 'log.boostEx', { n: 40 }); break;
        case 'hopsBag': {
          let n = 0;
          for (let k = 0; k < 2 && p.bench.length < this.benchMax(p); k++) {
            const x = await this.pickCard(p, 'search', p.deck.filter((y) => isBasic(y) && y.name.startsWith("Hop's")), 'prompt.q.callFamily', { c: C(c) }, "Choose a Basic Hop's Pokémon to put onto your Bench.", { of: 2, none: k > 0, ai: (y) => y.hp + (y.prizes ? 50 : 0) });
            if (!x) break;
            await this.benchFromDeck(p, x); n++;
          }
          this.shuffleDeck(p);
          break;
        }
        case 'premiumPowerPro': p.flags.ppp = true; this.plog(p, 'log.boost', { n: 30, t: { $type: 'Fighting' } }); break;
        case 'wallysCompassion': {
          // Energy goes back to the hand only if damage was healed (Life-Locked can stop that).
          const h = this.healLocked(m) ? 0 : m.damage;
          m.damage -= h;
          const n = h ? m.energy.length : 0;
          if (h) p.hand.push(...m.energy.splice(0)); else this.log('log.healLocked', { m: m.name }, 'status');
          L('wally', { m: m.name, h, n });
          break;
        }
        case 'dawn': {
          // A player's screen can show the three picks at once (Basic / Stage 1 / Stage 2); bots pick one at a time.
          const ctl = this.controllers[p.idx];
          if (ctl.chooseGroups) {
            const seen = new Set();
            const groups = [0, 1, 2].map((st) => ({ label: { key: 'stage.' + st },
              cards: p.deck.filter((y) => y.kind === 'pokemon' && y.stage === st && !seen.has(y.name) && seen.add(y.name)) }));
            const ids = await ctl.chooseGroups(this, p, { kind: 'search', title: 'prompt.gen.title', text: 'prompt.q.searchPokemon', params: { c: C(c) }, groups, show: [...p.deck] });
            for (const g of groups) {
              const x = g.cards.find((y) => ids.includes(String(y.uid)));
              if (x) p.hand.push(p.deck.splice(p.deck.indexOf(x), 1)[0]);
            }
            this.shuffleDeck(p);
            L('played');
            break;
          }
          for (const st of [0, 1, 2]) await take((y) => y.kind === 'pokemon' && y.stage === st, 'prompt.q.searchPokemon', `Choose a ${['Basic', 'Stage 1', 'Stage 2'][st]} Pokémon.`, { none: true });
          this.shuffleDeck(p);
          L('played');
          break;
        }
        case 'grimsleysMove': {
          const top = p.deck.splice(-7);
          const x = await this.pickCard(p, 'search', top.filter((y) => isBasic(y) && y.type === 'Darkness'), 'prompt.q.callFamily', { c: C(c) }, 'Choose a Basic Darkness Pokémon to put onto your Bench.', { look: top, none: true, unique: false, ai: (y) => y.hp });
          if (x) top.splice(top.indexOf(x), 1);
          shuffle(top);
          p.deck.unshift(...top);
          if (x) { const nm = new Mon(x, this.turn); p.bench.push(nm); this.plog(p, 'log.bench', { c: C(x) }); await this.modernBenched(p, nm); } else L('nothing');
          break;
        }
        case 'wondrousPatch': await this.attachFromDiscard(p, p.bench.filter((x) => x.card.type === 'Psychic'), 1, ofType('Psychic'), c.name); break;
        case 'acerolasMischief': m.effects.mischief = { expires: this.turn + 1, src: 'ability' }; this.log('log.mischief', { m: m.name }, 'status'); break; // stays if it moves (src)
        case 'ironDefender': p.until.ironDefender = this.turn + 1; this.plog(p, 'log.ironDefender'); break;
        case 'ltSurgesBargain': {
          // The opponent decides (a bot agrees when it is ahead or even on Prize cards).
          const yes = await this.yesNo(o, 'prompt.q.surgeBargain', { c: C(c) }, `${C(c).$card.name}: may each player take a Prize card? (No: your opponent draws 4 cards.)`, o.prizes.length <= p.prizes.length ? 1 : -1);
          if (yes) { for (const q of [p, o]) if (q.prizes.length) await this.takePrize(q); }
          else L('drew', { n: this.draw(p, 4) });
          break;
        }
        case 'repel': {
          const t = await this.pickMon(o, 'whirlwind', o.bench, 'prompt.q.repelOpp', { c: C(c) }, 'Your opponent played Repel: choose which of your Benched PokAcmon becomes Active.', (x) => x.hpLeft / 10);
          this.swapActive(o, t);
          this.plog(o, 'log.t.switched', { m: o.active.name });
          break;
        }
        case 'strangeTimepiece': {
          const n = m.stack.length - 1 === 1 ? 1 : await this.pickNumber(p, 'drawN', m.stack.length - 1, 'prompt.q.devolveHowMany', { c: C(c), m: m.name }, `How many Evolution cards do you take off ${m.name}?`, (k) => k);
          for (let k = 0; k < Math.max(1, n); k++) { const top = m.stack.pop(); p.hand.push(top); this.log('log.devolved', { m: top.name, to: m.name }, 'status'); }
          m.status = {};
          m.playedTurn = this.turn; // it can't evolve this turn
          break;
        }
        case 'emceesHype': L('drew', { n: this.draw(p, o.prizes.length <= 3 ? 4 : 2) }); break;
        case 'grisham': for (const q of this.players) for (const x of this.allMons(q)) await this.heal(x, 50); break;
        case 'tastyRiceBall': {
          const n = 30 * (1 + p.discard.filter((x) => x !== c && x.name === c.name).length); // the other Tasty Rice Balls in the discard pile
          L('heal', { m: p.active.name, n: await this.heal(p.active, n) });
          break;
        }
        case 'hassel': {
          const top = p.deck.splice(-8);
          let n = 0;
          for (let k = 0; k < 3 && top.length; k++) {
            const x = await this.pickCard(p, 'search', top, 'prompt.q.searchAny', { c: C(c) }, 'Choose a card to put into your hand.', { look: top, of: 3, none: k > 0, unique: false, ai: (y) => (y.ttype === 'supporter' ? 3 : y.kind === 'pokemon' && y.stage > 0 ? 2 : 1) });
            if (!x) break;
            p.hand.push(...top.splice(top.indexOf(x), 1)); n++;
          }
          p.deck.push(...top); this.shuffleDeck(p); L('drew', { n });
          break;
        }
        case 'hyperAroma': {
          let n = 0;
          for (let k = 0; k < 3; k++) { const x = await take((y) => y.kind === 'pokemon' && y.stage === 1, 'prompt.q.searchPokemon', 'Choose a Stage 1 Pokémon.', { of: 3, none: k > 0 }); if (!x) break; n++; }
          this.shuffleDeck(p); L('drew', { n });
          break;
        }
        case 'lanasAid': { const n = await fromDiscard((y) => (y.kind === 'pokemon' && !y.ruleBox) || basicEnergy(y), 3, 'prompt.q.fromDiscard'); L('drew', { n }); break; }
        case 'loveBall': { const x = await take((y) => y.kind === 'pokemon' && this.allMons(o).some((z) => z.name === y.name), 'prompt.q.searchPokemon', "Choose a Pokémon with the same name as one of the opponent's."); this.shuffleDeck(p); if (x) L('got', { got: C(x) }); break; }
        case 'lucian': {
          let any = false;
          for (const q of [p, o]) if (q.hand.length) { any = true; shuffle(q.hand); q.deck.unshift(...q.hand.splice(0)); }
          if (any) for (const q of [p, o]) { const heads = await this.flip('trainer', { c: C(c) }, [{ key: 'coin.o.draw', params: { n: 6 } }, { key: 'coin.o.draw', params: { n: 3 } }]); this.plog(q, 'log.t.newHand', { n: this.draw(q, heads ? 6 : 3) }); }
          break;
        }
        case 'perrin': {
          let n = 0;
          for (let k = 0; k < 2; k++) {
            const x = await this.pickCard(p, 'discard', p.hand.filter((y) => y.kind === 'pokemon'), 'prompt.q.perrin', { c: C(c) }, 'Choose a Pokémon from your hand to put into your deck.', { of: 2, none: k > 0, unique: false, ai: (y) => -y.stage });
            if (!x) break;
            p.deck.push(this.takeFromHand(p, x)); n++;
          }
          let got = 0;
          for (let k = 0; k < n; k++) { const x = await take((y) => y.kind === 'pokemon', 'prompt.q.searchPokemon', 'Choose a Pokémon.', { of: n, none: k > 0 }); if (!x) break; got++; }
          this.shuffleDeck(p); L('drew', { n: got });
          break;
        }
        case 'caretaker': { // Draw 2; with Community Center in play, this Caretaker goes into the deck
          const n = this.draw(p, 2);
          L('drew', { n });
          if (n && this.stadiumIs('communityCenter') && p.discard.includes(c)) { p.deck.push(this.pullFromDiscard(p, c)); this.shuffleDeck(p); }
          break;
        }
        case 'accompanyingFlute': {
          const top = o.deck.splice(-5);
          this.plog(o, 'log.t.sawHand', { list: top.map((x) => x.name).join(', '), c: C(c) });
          while (o.bench.length < this.benchMax(o)) {
            const x = await this.pickCard(p, 'search', top.filter((y) => isBasic(y)), 'prompt.q.flute', { c: C(c) }, "Choose a Basic Pokémon to put onto the opponent's Bench.", { of: this.benchMax(o) - o.bench.length, look: top, none: true, unique: false, ai: (y) => 100 - y.hp });
            if (!x) break;
            top.splice(top.indexOf(x), 1); o.bench.push(new Mon(x, this.turn)); this.plog(o, 'log.bench', { c: C(x) });
          }
          o.deck.push(...top); this.shuffleDeck(o);
          break;
        }
        case 'enhancedHammer': {
          const t = await this.pickMon(p, 'snipe', this.allMons(o).filter((x) => x.energy.some((en) => en.special)), 'prompt.q.chillToy', { c: C(c) }, "Discard a Special Energy from which of the opponent's Pokémon?", (x) => (x === o.active ? 2 : 0) + x.energy.filter((en) => en.special).length);
          if (t) { const sp = await this.pickCard(p, 'discard', t.energy.filter((en) => en.special), 'prompt.q.oppEnergyDiscard', { c: C(c) }, 'Which Special Energy?', { unique: false, ai: () => 1 }); t.energy.splice(t.energy.indexOf(sp), 1); o.discard.push(sp); this.log('log.toolOff', { m: t.name, c: C(sp) }, 'status'); }
          break;
        }
        case 'tateLizasTraining': {
          const n = this.draw(p, 2);
          L('drew', { n });
          if (n && this.stadium?.card.name.includes('Legendary') && p.discard.includes(c)) { p.hand.push(this.pullFromDiscard(p, c)); L('icePop'); }
          break;
        }
        case 'fossil': { // Antique Fossil: played as a Basic PokAcmon onto the Bench
          const card = this.pullFromDiscard(p, c);
          card.attacks ||= [];
          if (card.power?.kind) card.powerKind = card.power.kind;
          p.bench.push(new Mon(card, this.turn));
          this.plog(p, 'log.bench', { c: C(card) });
          break;
        }
        case 'energyCoin': {
          let heads = 0;
          for (let k = 0; k < 2; k++) if (await this.flip('trainer', { c: C(c) }, [{ key: 'coin.o.energyCoin', params: {} }, { key: 'coin.o.nothing', params: {} }])) heads++;
          if (heads === 2) {
            const en = await this.pickCard(p, 'search', p.deck.filter(basicEnergy), 'prompt.q.searchEnergy', { c: C(c) }, 'Choose a basic Energy to attach.', { ai: () => 1 });
            const t = en && (await this.pickMon(p, 'attachTo', this.allMons(p), 'prompt.q.attachTo', { c: C(c) }, `Attach ${en.name} to which PokAcmon?`, (x) => (x === p.active ? 2 : 0) - x.energyTypes.length * 0.3));
            if (en && t) { await this.hooks.onAttach?.({ p: p.idx, mon: t.id, card: en }); t.energy.push(this.searchDeck(p, en)); this.plog(p, 'log.energy', { c: C(en), m: t.name }); }
          }
          this.shuffleDeck(p);
          break;
        }
        case 'fennel': for (const x of this.allMons(p)) await this.heal(x, 40); break;
        case 'arvensSandwich': L('heal', { m: p.active.name, n: await this.heal(p.active, p.active.name.startsWith("Arven's") ? 100 : 30) }); break;
        case 'ethansAdventure': {
          let n = 0;
          for (let k = 0; k < 3; k++) {
            const x = await take((y) => (y.kind === 'pokemon' && y.name.startsWith("Ethan's")) || ofType('Fire')(y), 'prompt.q.searchAny', "Choose an Ethan's PokAcmon or a basic Fire Energy.", { of: 3, none: true, ai: (y) => (y.kind === 'pokemon' ? 2 + y.stage : 1) });
            if (!x) break;
            n++;
          }
          this.shuffleDeck(p);
          L('gotN', { n });
          break;
        }
        case 'sacredAsh': {
          let n = 0;
          for (let k = 0; k < 5; k++) {
            const x = await this.pickCard(p, 'search', p.discard.filter((y) => y.kind === 'pokemon'), 'prompt.q.fromDiscard', { c: C(c) }, 'Choose a PokAcmon from your discard pile to shuffle into your deck.', { of: 5, none: k > 0, unique: false, ai: (y) => y.stage + (y.prizes || 0) });
            if (!x) break;
            p.deck.push(this.pullFromDiscard(p, x)); n++;
          }
          this.shuffleDeck(p);
          L('shuffledBack', { n });
          break;
        }
        case 'trGreatBall': {
          const h = await this.flip('trainer', { c: C(c) }, [{ key: 'coin.o.trEvo', params: {} }, { key: 'coin.o.trBasic', params: {} }]);
          const ok = (y) => y.kind === 'pokemon' && y.name.startsWith("Team Rocket's") && (h ? y.stage > 0 : y.stage === 0);
          const x = await take(ok, 'prompt.q.searchPokemon', "Choose a Team Rocket's PokAcmon.");
          this.shuffleDeck(p);
          if (x) L('got', { got: C(x) });
          break;
        }
        case 'trVentureBomb': {
          const h = await this.flip('trainer', { c: C(c) }, [{ key: 'coin.o.bombOpp', params: {} }, { key: 'coin.o.bombSelf', params: {} }]);
          const t = h ? await this.pickMon(p, 'snipe', this.allMons(o), 'prompt.q.counters', { c: C(c), n: 2 }, "Put 2 damage counters on which of the opponent's PokAcmon?", (x) => (x.hpLeft <= 20 ? 50 : 0) - x.hpLeft / 10) : p.active;
          if (t) { await this.spread(null, [[t, 20]], { counters: true }); this.log('log.counters', { n: 2, list: t.name }, 'dmg'); }
          break;
        }
        case 'tmMachine': {
          let n = 0;
          for (let k = 0; k < 3; k++) {
            const x = await take((y) => y.ttype === 'tool' && y.name.includes('Technical Machine'), 'prompt.q.searchAny', 'Choose a Technical Machine.', { of: 3, none: true, ai: () => 1 });
            if (!x) break;
            n++;
          }
          this.shuffleDeck(p);
          L('gotN', { n });
          break;
        }
        case 'trBotherBot': { // look at 1 Prize card and a random hand card of the opponent; you may switch them
          const pi = Math.floor(Math.random() * o.prizes.length), hi = Math.floor(Math.random() * o.hand.length);
          const prize = o.prizes[pi], hand = o.hand[hi];
          this.plog(p, 'log.botherBot', { a: C(prize), b: C(hand) });
          if (await this.yesNo(p, 'prompt.q.botherBot', { a: C(prize), b: C(hand) }, `Switch the opponent's Prize card ${prize.name} with ${hand.name} from their hand?`, hand.ttype === 'supporter' || (hand.kind === 'pokemon' && hand.stage > 0) ? 1 : -1)) {
            o.prizes[pi] = hand; o.hand[hi] = prize;
            this.plog(o, 'log.botherBotSwap', {});
          }
          break;
        }
        case 'harlequin': {
          for (const q of [p, o]) this.shuffleHandIn(q);
          const h = await this.flip('trainer', { c: C(c) }, [{ key: 'coin.o.harlequinH', params: {} }, { key: 'coin.o.harlequinT', params: {} }]);
          this.plog(p, 'log.t.newHand', { n: this.draw(p, h ? 5 : 3) });
          this.plog(o, 'log.t.newHand', { n: this.draw(o, h ? 3 : 5) });
          break;
        }
        case 'nsPlan': {
          for (let k = 0; k < 2; k++) {
            const pool = p.bench.flatMap((x) => x.energy);
            const en = await this.pickCard(p, 'discard', pool, 'prompt.q.moveFrom', { c: C(c) }, `Move which Energy to ${p.active.name}?`, { none: k > 0, unique: false, ai: () => 1 });
            if (!en) break;
            const from = p.bench.find((x) => x.energy.includes(en));
            p.active.energy.push(...from.energy.splice(from.energy.indexOf(en), 1));
            this.log('log.energyMoved', { a: from.name, b: p.active.name, t: { $type: en.energyType } });
          }
          break;
        }
        case 'aarune': {
          let n = 0;
          for (let k = 0; k < 3; k++) {
            const x = await take((y) => y.ttype === 'supporter' || y.ttype === 'stadium', 'prompt.q.searchAny', 'Choose a Supporter or Stadium card.', { of: 3, none: true, ai: (y) => (y.ttype === 'supporter' ? 2 : 1) });
            if (!x) break;
            n++;
          }
          this.shuffleDeck(p);
          L('gotN', { n });
          break;
        }
        case 'adventureLantern': {
          let n = 0;
          for (const t of ['Fire', 'Lightning']) { const x = p.deck.find(ofType(t)); if (x) { p.hand.push(p.deck.splice(p.deck.indexOf(x), 1)[0]); n++; } }
          this.shuffleDeck(p);
          L('gotN', { n });
          break;
        }
        case 'pokePad': { const x = await take((y) => y.kind === 'pokemon' && !y.ruleBox, 'prompt.q.searchPokemon', 'Choose a Pokémon without a Rule Box.', { none: true }); this.shuffleDeck(p); if (x) L('got', { got: this.secret(p, C(x)) }); break; }
        case 'judge': for (const q of [p, o]) { this.shuffleHandIn(q); this.plog(q, 'log.t.newHand', { n: this.draw(q, 4) }); } break;
        case 'specialRedCard': { shuffle(o.hand); o.deck.unshift(...o.hand); o.hand = []; this.plog(o, 'log.t.newHand', { n: this.draw(o, 3) }); break; }
        case 'energySearch': { const x = await take(basicEnergy, 'prompt.q.searchEnergy', 'Choose a basic Energy.', { ai: () => 1 }); this.shuffleDeck(p); if (x) L('got', { got: C(x) }); break; }
        case 'energyRecycler': {
          let n = 0;
          for (let k = 0; k < 5; k++) { const en = p.discard.findLast(basicEnergy); if (!en) break; p.deck.push(this.pullFromDiscard(p, en)); n++; }
          this.shuffleDeck(p);
          L('shuffledBack', { n });
          break;
        }
        case 'sadaVitality': {
          const ancient = this.allMons(p).filter((x) => tagged(x.card, 'Ancient'));
          const done = await this.attachFromDiscard(p, ancient, Math.min(2, ancient.length), basicEnergy, c.name);
          if (done) L('drew', { n: this.draw(p, 3) });
          break;
        }
        case 'technoRadar': {
          await discardOther(1, 1);
          let n = 0;
          for (let k = 0; k < 2; k++) if (await take((y) => tagged(y, 'Future'), 'prompt.q.searchPokemon', 'Choose a Future Pokémon.', { of: 2, none: true })) n++;
          this.shuffleDeck(p);
          L('gotN', { n });
          break;
        }
        case 'ciphermaniac': {
          const picked = [];
          for (let k = 0; k < 2; k++) {
            const x = await this.pickCard(p, 'search', p.deck.filter((y) => !picked.includes(y)), 'prompt.q.searchAny', { c: C(c) }, 'Choose a card to put on top of your deck.', { of: 2, unique: false, ai: (y) => (y.ttype === 'supporter' ? 3 : y.kind === 'pokemon' ? 2 : 1) });
            if (x) picked.push(x);
          }
          for (const x of picked) p.deck.splice(p.deck.indexOf(x), 1);
          this.shuffleDeck(p);
          p.deck.push(...picked.reverse()); // the first card chosen is drawn first
          L('cipher', { n: picked.length });
          break;
        }
        case 'explorersGuidance': {
          const top = p.deck.splice(-6).reverse();
          for (let k = 0; k < 2 && top.length; k++) {
            const x = (await this.pickCard(p, 'search', top, 'prompt.q.keepK', { c: C(c), k: k + 1, n: 2 }, 'Choose a card to keep.', { of: 2, look: top, unique: false, ai: pokeAi })) || top[0];
            top.splice(top.indexOf(x), 1);
            p.hand.push(x);
          }
          p.discard.push(...top);
          L('wrath', { n: top.length });
          break;
        }
        case 'cook': L('heal', { m: p.active.name, n: await this.heal(p.active, 70) }); break;
        case 'secretBox': {
          for (let k = 0; k < 3; k++) await discardOther(k + 1, 3);
          const kinds = [['item', 'Item'], ['tool', 'Pokémon Tool'], ['supporter', 'Supporter'], ['stadium', 'Stadium']];
          const got = await this.pickEach(p, kinds.map(([tt, text]) => ({ label: { text }, ok: (y) => y.ttype === tt, ai: () => 1 })), 'prompt.q.searchEach', { c: C(c) }, 'Choose a Trainer card of each kind.');
          let n = 0;
          for (const x of got) if (x) { p.hand.push(p.deck.splice(p.deck.indexOf(x), 1)[0]); n++; }
          this.shuffleDeck(p);
          L('gotN', { n });
          break;
        }
        case 'drayton': {
          const top = p.deck.slice(-7);
          let n = 0;
          const got = await this.pickEach(p, [{ label: { text: 'Pokémon' }, ok: (y) => y.kind === 'pokemon', ai: pokeAi }, { label: { text: 'Trainer' }, ok: (y) => y.kind === 'trainer', ai: pokeAi }],
            'prompt.q.searchEach', { c: C(c) }, 'Choose a Pokémon and a Trainer from the top of your deck.', { from: top, look: top });
          for (const x of got) if (x) { p.deck.splice(p.deck.indexOf(x), 1); top.splice(top.indexOf(x), 1); p.hand.push(x); n++; }
          this.shuffleDeck(p);
          L('gotN', { n });
          break;
        }
        case 'zinniasTrust': {
          const old = p.active;
          const t = await this.pickMon(p, 'promote', p.bench, 'prompt.q.switchSelf', { c: C(c) }, 'Choose which Benched PokAcmon becomes Active.', (x) => x.hpLeft / 10 + x.energy.length * 5);
          this.swapActive(p, t);
          L('switch', { m: p.active.name });
          if (old.energy.length) { // move an Energy from the PokAcmon that went to the Bench to the new Active
            const en = await this.chooseEnergy(p, old, old.energy, 'prompt.q.moveFrom', `Move which Energy from ${old.name} to ${p.active.name}?`);
            if (en) { p.active.energy.push(...old.energy.splice(old.energy.indexOf(en), 1)); this.log('log.energyMoved', { a: old.name, b: p.active.name, t: { $type: en.energyType } }); }
          }
          await this.becameActive(p);
          break;
        }
        case 'surfer': {
          const t = await this.pickMon(p, 'promote', p.bench, 'prompt.q.switchSelf', { c: C(c) }, 'Choose which Benched Pokémon becomes Active.', (x) => x.hpLeft / 10 + x.energy.length * 5);
          this.swapActive(p, t);
          L('switch', { m: p.active.name });
          await this.becameActive(p);
          this.plog(p, 'log.t.drewN', { n: this.draw(p, Math.max(0, 5 - p.hand.length)) });
          break;
        }
        case 'brocksScouting': {
          const first = await take((y) => y.kind === 'pokemon', 'prompt.q.searchPokemon', 'Choose up to 2 Basic Pokémon, or 1 Evolution Pokémon.', { ai: pokeAi });
          if (first && first.stage === 0) await take(isBasic, 'prompt.q.searchPokemon', 'Choose another Basic Pokémon.', { none: true });
          this.shuffleDeck(p);
          L('played');
          break;
        }
        case 'irisFightingSpirit': await discardOther(1, 1); L('drew', { n: this.draw(p, Math.max(0, 6 - p.hand.length)) }); break;
        case 'irida': {
          const got = await this.pickEach(p, [{ label: { text: 'Water Pokémon' }, ok: (y) => y.kind === 'pokemon' && y.type === 'Water', ai: pokeAi },
            { label: { text: 'Item' }, ok: (y) => y.ttype === 'item', ai: (y) => (y.tkind === 'rareCandy' ? 3 : 1) }], 'prompt.q.searchEach', { c: C(c) }, 'Choose a Water Pokémon and an Item card.');
          for (const x of got) if (x) p.hand.push(p.deck.splice(p.deck.indexOf(x), 1)[0]);
          this.shuffleDeck(p);
          L('played');
          break;
        }
        case 'zisu': L('drew', { n: this.draw(p, Math.max(0, o.hand.length + 1 - p.hand.length)) }); break;
        case 'escapeRope': {
          if (o.bench.length) {
            const t = await this.pickMon(o, 'whirlwind', o.bench, 'prompt.q.warpOpp', { c: C(c) }, 'Your opponent played Escape Rope: choose which of your Benched Pokémon becomes Active.', (x) => x.hpLeft / 10);
            this.swapActive(o, t);
            this.plog(o, 'log.t.switched', { m: o.active.name });
          }
          if (p.bench.length) {
            const t = await this.pickMon(p, 'promote', p.bench, 'prompt.q.warpYou', { c: C(c) }, 'Choose which of your Benched Pokémon becomes Active.', (x) => x.hpLeft / 10 + x.energy.length * 5);
            this.swapActive(p, t);
            this.plog(p, 'log.t.switched', { m: p.active.name });
            await this.becameActive(p);
          }
          break;
        }
        case 'hilda': {
          let n = 0;
          const got = await this.pickEach(p, [{ label: { text: 'Evolution Pokémon' }, ok: (y) => y.kind === 'pokemon' && y.stage > 0, ai: pokeAi },
            { label: { text: 'Energy' }, ok: (y) => y.kind === 'energy', ai: (y) => (y.special ? 2 : 1) }], 'prompt.q.searchEach', { c: C(c) }, 'Choose an Evolution Pokémon and an Energy card.');
          for (const x of got) if (x) { p.hand.push(p.deck.splice(p.deck.indexOf(x), 1)[0]); n++; }
          this.shuffleDeck(p);
          L('gotN', { n });
          break;
        }
        case 'rosasEncouragement': {
          const stage2 = this.allMons(p).filter((x) => x.card.stage === 2);
          const t = await this.pickMon(p, 'attachTo', stage2, 'prompt.q.attachTo', { c: C(c) }, 'Attach the Energy to which Stage 2 Pokémon?', (x) => (x === p.active ? 2 : 0) + x.card.hp / 100);
          if (t) await this.attachFromDiscard(p, [t], 2, basicEnergy, c.name);
          break;
        }
        case 'klara': {
          const a = await fromDiscard((x) => x.kind === 'pokemon', 2, 'prompt.q.fromDiscard');
          const b = await fromDiscard(basicEnergy, 2, 'prompt.q.fromDiscard');
          L('gotN', { n: a + b });
          break;
        }
        default: await this.playSwshTrainer(p, o, c, act, L);
      }
    },

    // ---------------- Attack effects ----------------
    async megaPreDamage(p, a, atk, fx) {
      let bonus = 0;
      if (fx.discardSelfTimes) {
        const n = await this.pickNumber(p, 'drawN', Math.min(fx.discardSelfTimes.max, a.energy.length), 'prompt.q.discardSelfHowMany', { c: atk.name, n: fx.discardSelfTimes.n }, `How many Energy do you discard from this Pokémon (${fx.discardSelfTimes.n} damage each)?`, (k) => k);
        p.discard.push(...a.energy.splice(-n || a.energy.length, n));
        bonus += fx.discardSelfTimes.n * n;
      }
      if (fx.shuffleEnergyBonus && a.energy.length) { // Chrono Burst (Dialga, MEG): all Energy on this Pok\u00e9mon back into the deck for more damage
        const id = await this.pick(p, 'yesno', 'prompt.gen.title', 'prompt.q.shuffleEnergyBonus', [
          { id: 'yes', label: { key: 'opt.yes' }, en: `Shuffle all Energy on this Pok\u00e9mon into your deck for +${fx.shuffleEnergyBonus} damage.`, ai: 1 },
          { id: 'no', label: { key: 'opt.no' }, en: 'Keep the Energy attached.', ai: 0 }], { params: { c: atk.name, b: fx.shuffleEnergyBonus }, en: 'Shuffle all Energy into your deck for more damage?' });
        if (id === 'yes') { p.deck.push(...a.energy.splice(0)); this.shuffleDeck(p); this.log('log.shuffleEnergy', { m: a.name }, 'status'); bonus += fx.shuffleEnergyBonus; }
      }
      if (fx.returnEnergyBonus) {
        if (fx.returnEnergyBonus.all && a.energy.length) { // Jungle Whip: all Energy attached into the hand
          if (await this.yesNo(p, 'prompt.q.returnAllForBonus', { c: atk.name, b: fx.returnEnergyBonus.bonus }, `Put all Energy from this Pokémon into your hand for +${fx.returnEnergyBonus.bonus} damage?`, 1)) { p.hand.push(...a.energy.splice(0)); bonus += fx.returnEnergyBonus.bonus; }
        }
        const en = !fx.returnEnergyBonus.all && a.energy.find((x) => x.energyType === fx.returnEnergyBonus.type);
        if (en) {
          const id = await this.pick(p, 'yesno', 'prompt.gen.title', 'prompt.q.returnForBonus', [
            { id: 'yes', label: { key: 'opt.yes' }, en: `Put a ${fx.returnEnergyBonus.type} Energy into your hand for +${fx.returnEnergyBonus.bonus} damage.`, ai: 1 },
            { id: 'no', label: { key: 'opt.no' }, en: 'Keep it attached.', ai: 0 }], { params: { c: atk.name, b: fx.returnEnergyBonus.bonus, t: { $type: fx.returnEnergyBonus.type } }, en: 'Return an Energy for more damage?' });
          if (id === 'yes') { p.hand.push(...a.energy.splice(a.energy.indexOf(en), 1)); bonus += fx.returnEnergyBonus.bonus; }
        }
      }
      return bonus + (await this.swshPreDamage(p, a, atk, fx));
    },

    async megaAfter(p, o, a, d, atk, fx) {
      // Fetch and Hide: the opponent reveals their hand; one Item from it goes to the bottom of their deck.
      if (fx.fetchHide) {
        this.plog(p, 'log.t.sawHand', { list: o.hand.map((x) => x.name).join(', ') || '—', c: atk.name });
        const x = await this.pickCard(p, 'search', o.hand.filter((y) => y.ttype === 'item'), 'prompt.q.fetchHide', { c: atk.name }, "Choose an Item card from the opponent's hand to put on the bottom of their deck.", { ai: (y) => (y.tkind === 'rareCandy' || y.tkind === 'ultraBall' ? 3 : 1) });
        if (x) { o.hand.splice(o.hand.indexOf(x), 1); o.deck.unshift(x); this.log('log.fetchHide', { c: C(x), P: { $pl: o.idx } }, 'status'); }
      }
      if (fx.fetchHideAny && o.hand.length) { // Thieving Swipe: any card from the opponent's hand to the bottom of their deck
        this.plog(p, 'log.t.sawHand', { list: o.hand.map((x) => x.name).join(', '), c: atk.name });
        const x = await this.pickCard(p, 'search', o.hand, 'prompt.q.fetchHideAny', { c: atk.name }, "Choose a card from the opponent's hand to put on the bottom of their deck.", { look: o.hand, unique: false, ai: (y) => (y.ttype === 'supporter' ? 3 : y.kind === 'pokemon' && y.stage > 0 ? 2 : 1) });
        if (x) { o.hand.splice(o.hand.indexOf(x), 1); o.deck.unshift(x); this.log('log.fetchHide', { c: C(x), P: { $pl: o.idx } }, 'status'); }
      }
      if (fx.lockout) { a.effects.cooldownAll = { expires: this.turn + 2 }; this.log('log.cooldownAll', { m: a.name }, 'status'); }
      if (fx.healBenchType) {
        const hurt = p.bench.filter((x) => x.damage && x.card.type === fx.healBenchType.type);
        const t = await this.pickMon(p, 'heal', hurt, 'prompt.q.healWhich', { c: atk.name, n: fx.healBenchType.n }, `Heal ${fx.healBenchType.n} damage from which Benched Pokémon?`, (x) => x.damage);
        if (t) await this.heal(t, fx.healBenchType.n);
      }
      if (fx.searchPokemonToHand) {
        let n = 0;
        for (let k = 0; k < fx.searchPokemonToHand.n; k++) {
          const ok = (y) => y.kind === 'pokemon' && (!fx.searchPokemonToHand.resistance || y.resistance === fx.searchPokemonToHand.resistance) && (!fx.searchPokemonToHand.type || y.type === fx.searchPokemonToHand.type) && (fx.searchPokemonToHand.retreat == null || y.retreat === fx.searchPokemonToHand.retreat); // type: Summon Lightning
          const x = await this.pickCard(p, 'search', p.deck.filter(ok), 'prompt.q.searchPokemon', { c: atk.name }, 'Choose a Pokémon from your deck.', { of: fx.searchPokemonToHand.n, none: true, ai: (y) => (y.stage > 0 ? 5 : 0) + (y.prizes ? 4 : 0) });
          if (!x) break;
          p.hand.push(p.deck.splice(p.deck.indexOf(x), 1)[0]); n++;
        }
        this.shuffleDeck(p);
        this.plog(p, 'log.t.drewN', { n });
      }
      if (fx.evolveFromDeck) {
        const opts = this.allMons(p).filter((x) => p.deck.some((y) => y.kind === 'pokemon' && y.evolvesFrom === x.name));
        const t = await this.pickMon(p, 'evolveWhich', opts, 'prompt.q.evolveWhich', { c: atk.name }, 'Which of your Pokémon evolves (from your deck)?', (x) => (x.card.stage === 1 ? 3 : 1) + (x === p.active ? 1 : 0));
        if (t) await this.evolveMon(p, t, p.deck.find((y) => y.kind === 'pokemon' && y.evolvesFrom === t.name), { fromDeck: true });
        this.shuffleDeck(p);
      }
      if (fx.discardAllEnergy && a.energy.length) { const n = a.energy.length; p.discard.push(...a.energy.splice(0)); this.log('log.discardedAll', { m: a.name, n }, 'status'); }
      if (fx.returnEnergyToHand && a.energy.length) {
        const n = Math.min(fx.returnEnergyToHand, a.energy.length);
        p.hand.push(...a.energy.splice(-n));
        this.plog(p, 'log.energyToHand', { m: a.name, n });
      }
      if (fx.searchAttachTag) {
        const targets = this.allMons(p).filter((x) => tagged(x.card, fx.searchAttachTag.tag));
        for (let k = 0; k < fx.searchAttachTag.n && targets.length; k++) {
          const ok = fx.searchAttachTag.anyEnergy ? (x) => x.kind === 'energy' : basicEnergy; // Energy Mix: any Energy card
          const en = await this.pickCard(p, 'search', p.deck.filter(ok), 'prompt.q.searchEnergy', { c: atk.name }, 'Choose an Energy card to attach.', { of: fx.searchAttachTag.n, none: true, ai: (x) => (x.special ? 2 : 1) });
          if (!en) break;
          const t = await this.pickMon(p, 'attachTo', targets, 'prompt.q.attachTo', { c: atk.name }, `Attach ${en.name} to which Pokémon?`, (x) => -x.energyTypes.length);
          await this.hooks.onAttach?.({ p: p.idx, mon: t.id, card: en });
          t.energy.push(this.searchDeck(p, en));
        }
        this.shuffleDeck(p);
      }
      if (fx.selfToHandAll && this.allMons(p).includes(a) && p.bench.length && !this.noHandReturn(p)) {
        const cards = this.removeFromPlay(p, a);
        p.hand.push(...cards);
        this.plog(p, 'log.toHand', { m: a.name });
        await this.refillActive();
      }
      await this.swshAfter(p, o, a, d, atk, fx);
    },

    // When a Pokémon is Knocked Out by an attack: Exp. Share.
    // Sandy Flapping (Flygon): discard the top 2 cards of the opponent's deck.
    sandyFlapping(q, m) {
      const o = this.opp(q);
      if (!o.deck.length) return;
      this.plog(q, 'log.ability', { m: m.name, pw: m.card.power.name });
      for (const x of o.deck.splice(-Math.min(2, o.deck.length))) { o.discard.push(x); this.plog(o, 'log.milledCard', { c: C(x) }); }
    },
    megaOnKO(q, m) {
      // Diver's Catch (Huntail): a Water PokAcmon Knocked Out by the opponent's attack sends its basic Water Energy to the hand.
      if (this.koBy && this.ownerOf(this.koBy) !== q && m.card.type === 'Water' && this.allMons(q).some((x) => x.card.powerKind === 'diversCatch' && this.powerOn(x))) {
        const w = m.energy.filter(ofType('Water'));
        if (w.length) { m.energy = m.energy.filter((x) => !w.includes(x)); q.hand.push(...w); this.plog(q, 'log.energyToHand', { m: m.name, n: w.length }); }
      }
      if (q.active !== m || !this.koBy) return;
      if (m.card.powerKind === 'sandyFlapping' && this.powerOn(m) && this.ownerOf(this.koBy) !== q) this.sandyFlapping(q, m); // KO'd in the Active Spot by an attack
      const holder = q.bench.find((x) => tool(x, 'expShare'));
      const en = m.energy.find(basicEnergy);
      if (!holder || !en) return;
      holder.energy.push(...m.energy.splice(m.energy.indexOf(en), 1));
      this.log('log.expShare', { m: holder.name, from: m.name }, 'status');
    },
  });
}
