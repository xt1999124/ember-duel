// Vex Ashcaller's AI for Ember Duel. Three difficulties:
//  squire  — plays loosely, sometimes picks a random line (a gentle first duel)
//  knight  — greedy curve play, trades up, takes lethal when it sees it
//  warlord — counts lethal across board, Charge and spells, removes Guard first,
//            holds removal for real threats, and trades for value
'use strict';

export function createAi(api) {
  const { getG, getDiff, attack, castSpell, summon, render, startTurn, rnd } = api;

  function guardsUp(who) { return getG()[who].board.some(m => m.guard); }

  // Damage Vex can deal to the player's face this turn if everything goes face.
  function faceDamageAvailable() {
    const G = getG(), p = G.foe;
    let dmg = p.board.filter(m => m.ready).reduce((s, m) => s + m.atk, 0);
    let mana = p.mana;
    const hand = [...p.hand].sort((a, b) => a.cost - b.cost);
    for (const c of hand) {
      if (c.cost > mana) continue;
      if (c.charge && p.board.length < 6) { dmg += c.atk; mana -= c.cost; }
      else if (c.spell === 'damage') { dmg += c.amount; mana -= c.cost; }
    }
    return dmg;
  }

  function aiTurn() {
    const G = getG();
    if (G.over) return;
    const p = G.foe, diff = getDiff();
    const lethal = diff !== 'squire' && !guardsUp('me') && faceDamageAvailable() >= G.me.hp;
    let guard = 0;

    const playOne = () => {
      if (G.over || guard++ > 14) { aiAttack(); return; }
      const playable = p.hand.map((c, i) => [c, i]).filter(([c]) => c.cost <= p.mana);
      if (!playable.length) { aiAttack(); return; }
      // Squire sometimes just plays something random.
      if (diff === 'squire' && rnd() < 0.35) playable.sort(() => rnd() - 0.5);
      else playable.sort((a, b) => (b[0].cost - a[0].cost));
      // Warlord on a lethal turn: Charge and burn first, everything else later.
      if (lethal) playable.sort((a, b) => ((b[0].charge || b[0].spell === 'damage') ? 1 : 0) - ((a[0].charge || a[0].spell === 'damage') ? 1 : 0));
      const [card, idx] = playable[0];

      if (card.spell === 'heal' && p.hp > 14 && !lethal) { aiAttack(); return; } // hold the heal
      if (card.spell === 'buff' && !p.board.length) { aiAttack(); return; } // nothing to bless yet
      if (!card.spell && p.board.length >= 6) { aiAttack(); return; }

      p.mana -= card.cost; p.hand.splice(idx, 1);
      if (card.spell) {
        if (card.spell === 'damage') {
          if (G.me.hp <= card.amount || lethal) castSpell('foe', card, { who: 'me', idx: -1 });
          else {
            // Kill the best target it can: a Guard blocking lethal first, else the biggest threat.
            let best = -1, bestVal = -1;
            G.me.board.forEach((m, i) => {
              if (m.curHp <= card.amount && !m.shield) {
                const val = m.atk + (m.guard ? 4 : 0) + (m.charge ? 1 : 0);
                if (val > bestVal) { bestVal = val; best = i; }
              }
            });
            // Warlord holds burn rather than wasting it on a 1-attack creature.
            if (diff === 'warlord' && best >= 0 && bestVal < 3 && G.me.hp > 10) { p.hand.push(card); p.mana += card.cost; aiAttack(); return; }
            castSpell('foe', card, best >= 0 ? { who: 'me', idx: best } : { who: 'me', idx: -1 });
          }
        } else if (card.spell === 'aoe') {
          const kills = G.me.board.filter(m => m.curHp <= card.amount && !m.shield).length;
          if (kills >= 2 || (kills >= 1 && diff !== 'warlord')) castSpell('foe', card, { who: 'me', idx: -1 });
          else { p.hand.push(card); p.mana += card.cost; aiAttack(); return; }
        } else if (card.spell === 'buff') {
          let best = 0, bestVal = -1;
          p.board.forEach((m, i) => { const v = m.atk + m.curHp + (m.guard ? 3 : 0); if (v > bestVal) { bestVal = v; best = i; } });
          castSpell('foe', card, { who: 'foe', idx: best });
        } else if (card.spell === 'heal') castSpell('foe', card, { who: 'foe', idx: -1 });
        else castSpell('foe', card, { who: 'foe', idx: -1 }); // draw
      } else {
        summon('foe', card); render();
      }
      setTimeout(playOne, 620);
    };

    const aiAttack = () => {
      let step = 0;
      const swing = () => {
        if (G.over) return;
        const ready = G.foe.board.map((m, i) => [m, i]).filter(([m]) => m.ready);
        if (!ready.length || step++ > 8) { setTimeout(() => { if (!G.over) startTurn('me'); }, 500); return; }
        const [m, i] = ready[0];
        let target = -1;
        const guardIdxs = G.me.board.map((d, di) => [d, di]).filter(([d]) => d.guard).map(([, di]) => di);
        if (guardIdxs.length) {
          // Must attack a Guard: pick the one this attacker trades with best.
          target = guardIdxs.sort((a, b) => (G.me.board[a].curHp - G.me.board[b].curHp))[0];
        } else if (lethal) {
          target = -1; // everything goes face
        } else if (diff === 'squire' && rnd() < 0.3 && G.me.board.length) {
          target = Math.floor(rnd() * G.me.board.length);
        } else {
          // Trade up: kill something worth at least as much, ideally surviving.
          let bestScore = -1;
          G.me.board.forEach((d, di) => {
            const kills = d.curHp <= m.atk && !d.shield;
            const survives = m.curHp > d.atk;
            if (kills && (survives || d.atk >= m.atk)) {
              const score = d.atk * 2 + (survives ? 3 : 0) + (d.charge ? 1 : 0);
              if (score > bestScore) { bestScore = score; target = di; }
            }
          });
          // Warlord also pops shields with its smallest attacker when it unlocks a kill.
          if (target < 0 && diff === 'warlord') {
            const shielded = G.me.board.findIndex(d => d.shield && d.curHp <= m.atk + 2);
            if (shielded >= 0 && m.atk <= 3) target = shielded;
          }
        }
        attack('foe', i, 'me', target);
        setTimeout(swing, 640);
      };
      swing();
    };

    playOne();
  }

  return { aiTurn };
}
