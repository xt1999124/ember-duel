// Ember Duel — an original two-duelist card battler. Vanilla JS modules, zero network requests.
// Rules: 20 life each (Vex has 18 on Squire, 22 on Warlord); mana grows by 1 each turn
// (cap 8) and refills; draw 1 per turn; hands hold at most 8 cards; drawing from an
// empty deck deals escalating fatigue damage (1, then 2, then 3…).
// Creatures cannot attack the turn they are summoned unless they have Charge.
// Guard creatures must be attacked first; Shield ignores the first damage taken;
// Poison destroys any creature it damages. Attacking creatures deal their attack to
// each other; spells deal damage (single target or all enemy creatures), heal, buff,
// draw, or Rebirth a fallen creature from the graveyard back to hand.
// Element Chain: playing a card of the same element as your previous card this turn
// Ignites it — 1 damage to the enemy hero and a rising 🔥 chain count on the table.
// Pick one of three decks before the duel; Vex's intent icon shows his plan each turn.
// One free mulligan opens the duel.
import { BYID, DECKS, buildDeck, keywordBadges, rnd } from './cards.js';
import { sfx, setMuted, isMuted } from './sound.js';
import { createAi } from './ai.js';
import { createChain } from './chain.js';

const params = new URLSearchParams(location.search);
const HAND_LIMIT = 8;
const DIFFS = {
  squire:  { label: 'Squire',  foeHp: 18 },
  knight:  { label: 'Knight',  foeHp: 20 },
  warlord: { label: 'Warlord', foeHp: 22 },
};
let difficulty = 'knight';
let selectedDeck = 'ember';

// ---------- state ----------
const $ = id => document.getElementById(id);
let G = null;
function newGame() {
  G = {
    turn: 0, active: 'me', over: false, mulliganUsed: false, actedThisDuel: false,
    me:  { hp: 20, mana: 0, maxMana: 0, fatigue: 0, deck: buildDeck(selectedDeck), hand: [], board: [], grave: [], chain: createChain() },
    foe: { hp: DIFFS[difficulty].foeHp, mana: 0, maxMana: 0, fatigue: 0, deck: buildDeck('ember'), hand: [], board: [], grave: [], chain: createChain() },
    selHand: -1, selAtk: -1, spellTarget: false, spellKind: null,
    stats: { damage: 0, cards: 0 },
    logLines: [],
  };
  for (let i = 0; i < 4; i++) { drawCard('me', true); drawCard('foe', true); }
  startTurn('me');
}
function drawCard(who, silent) {
  const p = G[who];
  if (!p.deck.length) {
    p.fatigue++;
    p.hp -= p.fatigue;
    log((who === 'me' ? 'You draw' : 'Vex draws') + ' from an empty deck — ' + p.fatigue + ' fatigue damage!');
    floatText($(who === 'me' ? 'myHero' : 'foeHero'), '-' + p.fatigue);
    checkEnd();
    return;
  }
  const card = p.deck.pop();
  if (p.hand.length >= HAND_LIMIT) { log((who === 'me' ? 'Your' : "Vex's") + ' hand is full — ' + card.name + ' burns away!'); return; }
  p.hand.push(card); if (!silent) sfx.draw();
}
function mulligan() {
  if (!G || G.over || G.mulliganUsed || G.actedThisDuel || G.active !== 'me') return;
  G.mulliganUsed = true;
  const p = G.me;
  p.deck.push(...p.hand); p.hand = [];
  // reshuffle the returned cards back in, then draw a fresh hand of 4
  for (let i = p.deck.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [p.deck[i], p.deck[j]] = [p.deck[j], p.deck[i]]; }
  for (let i = 0; i < 4; i++) drawCard('me', true);
  log('You mulligan — a fresh opening hand.');
  render();
}
function log(msg) { G.logLines.unshift(msg); G.logLines = G.logLines.slice(0, 7); $('status').textContent = msg; }
function startTurn(who) {
  G.active = who; G.selHand = -1; G.selAtk = -1; G.spellTarget = false; G.spellKind = null;
  const p = G[who];
  if (who === 'me') G.turn++;
  p.chain.resetChain(); // a fresh turn starts a fresh element chain
  p.maxMana = Math.min(8, p.maxMana + 1); p.mana = p.maxMana;
  p.board.forEach(m => { m.ready = true; });
  drawCard(who);
  banner(who === 'me' ? 'YOUR TURN' : "VEX'S TURN");
  render();
  if (who === 'foe' && !G.over) setTimeout(aiTurn, 850);
}
function banner(txt) { const b = $('banner'); b.textContent = txt; b.classList.add('show'); setTimeout(() => b.classList.remove('show'), 1100); }
function hint(txt) { const h = $('hint'); if (!txt) { h.style.display = 'none'; return; } h.textContent = txt; h.style.display = 'block'; }

// ---------- combat ----------
// Element Chain: a card played right after a same-element card Ignites for 1
// damage to the enemy hero (see chain.js). Applies to summons and spells alike.
function applyChain(who, card) {
  const ignite = G[who].chain.playElement(card.el);
  if (ignite > 0 && !G.over) {
    const enemy = who === 'me' ? 'foe' : 'me';
    log('🔥 Ignite ×' + G[who].chain.chainCount() + ' — ' + card.name + ' chains ' + card.el + ' for 1 damage!');
    damageHero(enemy, ignite);
  }
}
function summon(who, card) {
  const m = { ...card, curHp: card.hp, ready: !!card.charge, justPlayed: !card.charge, shieldUp: !!card.shield, fresh: true };
  G[who].board.push(m);
  log((who === 'me' ? 'You summon ' : 'Vex summons ') + card.name + '.');
  sfx.play();
  if (card.drawOnSummon) { drawCard(who); log(card.name + ' scribes a new card.'); }
  applyChain(who, card);
}
function guardsUp(who) { return G[who].board.some(m => m.guard); }
function damageHero(who, n, el) {
  G[who].hp -= n;
  if (who === 'foe') G.stats.damage += n;
  floatText($(who === 'me' ? 'myHero' : 'foeHero'), '-' + n);
  $(who === 'me' ? 'myHero' : 'foeHero').classList.add('hurt');
  setTimeout(() => $(who === 'me' ? 'myHero' : 'foeHero').classList.remove('hurt'), 320);
  sfx.hurt(); checkEnd();
}
function damageMinion(who, idx, n, poison) {
  const m = G[who].board[idx]; if (!m) return;
  const el = document.querySelector(`[data-board="${who}-${idx}"]`);
  if (m.shieldUp && n > 0) {
    m.shieldUp = false;
    floatText(el, '✦ blocked', true);
    log(m.name + "'s shield absorbs the blow!");
    sfx.shield();
    return; // a shielded blow never lands, so Poison does not trigger
  }
  m.curHp -= n;
  m.hit = true;
  floatText(el, '-' + n);
  if (poison && n > 0 && m.curHp > 0) {
    m.curHp = 0;
    floatText(el, '☠ poisoned');
    log('☠ Poison destroys ' + m.name + '!');
  }
  if (who === 'foe') G.stats.damage += n;
}
function lunge(atkWho, atkIdx, defWho, defIdx) {
  // Visual only: a clone of the attacker lunges at its target; the rules resolve at once.
  const aEl = document.querySelector(`[data-board="${atkWho}-${atkIdx}"]`);
  const dEl = defIdx < 0 ? $(defWho === 'me' ? 'myHero' : 'foeHero') : document.querySelector(`[data-board="${defWho}-${defIdx}"]`);
  if (!aEl || !dEl) return;
  const a = aEl.getBoundingClientRect(), d = dEl.getBoundingClientRect();
  const clone = aEl.cloneNode(true);
  clone.classList.add('lungeclone');
  clone.style.left = a.left + 'px'; clone.style.top = a.top + 'px';
  clone.style.width = a.width + 'px'; clone.style.height = a.height + 'px';
  document.body.appendChild(clone);
  requestAnimationFrame(() => {
    clone.style.transform = `translate(${(d.left + d.width / 2 - a.left - a.width / 2) * 0.72}px, ${(d.top + d.height / 2 - a.top - a.height / 2) * 0.72}px) scale(1.08)`;
  });
  setTimeout(() => clone.remove(), 260);
}
function cleanup() {
  for (const who of ['me', 'foe']) {
    G[who].board = G[who].board.filter(m => {
      if (m.curHp <= 0) {
        log(m.name + ' is destroyed.');
        G[who].grave.push({ ...BYID[m.id], uid: m.id + '-g' + Math.floor(rnd() * 1e9) }); // to the graveyard, for Rebirth
        return false;
      }
      return true;
    });
  }
}
function attack(atkWho, atkIdx, defWho, defIdx) { // defIdx -1 = hero
  const a = G[atkWho].board[atkIdx]; if (!a || !a.ready) return;
  a.ready = false; sfx.attack();
  lunge(atkWho, atkIdx, defWho, defIdx);
  if (defIdx < 0) {
    log(a.name + ' strikes ' + (defWho === 'me' ? 'you' : 'Vex') + ' for ' + a.atk + '!');
    damageHero(defWho, a.atk);
  } else {
    const d = G[defWho].board[defIdx]; if (!d) return;
    log(a.name + ' attacks ' + d.name + ' (' + a.atk + ' ⇄ ' + d.atk + ').');
    damageMinion(defWho, defIdx, a.atk, a.poison);
    damageMinion(atkWho, atkIdx, d.atk, d.poison);
  }
  cleanup(); render();
}
function castSpell(who, card, target) { // target: {who, idx} idx -1 hero
  sfx.play();
  if (card.spell === 'damage') {
    log((who === 'me' ? 'You cast ' : 'Vex casts ') + card.name + ' for ' + card.amount + '!');
    if (target.idx < 0) damageHero(target.who, card.amount); else damageMinion(target.who, target.idx, card.amount);
    cleanup();
  } else if (card.spell === 'aoe') {
    const enemy = who === 'me' ? 'foe' : 'me';
    log((who === 'me' ? 'You unleash ' : 'Vex unleashes ') + card.name + ' — ' + card.amount + ' damage to all ' + (enemy === 'me' ? 'your' : "Vex's") + ' creatures!');
    sfx.nova();
    G[enemy].board.forEach((m, i) => damageMinion(enemy, i, card.amount));
    cleanup();
  } else if (card.spell === 'buff') {
    const m = G[target.who].board[target.idx];
    if (m) {
      m.atk += card.amount; m.hp += card.amount; m.curHp += card.amount; m.hit = true;
      floatText(document.querySelector(`[data-board="${target.who}-${target.idx}"]`), '+' + card.amount + '/+' + card.amount, true);
      log((who === 'me' ? 'You bless ' : 'Vex blesses ') + m.name + ' (+' + card.amount + '/+' + card.amount + ').');
      sfx.buff();
    }
  } else if (card.spell === 'heal') {
    G[who].hp = Math.min(20, G[who].hp + card.amount);
    floatText($(who === 'me' ? 'myHero' : 'foeHero'), '+' + card.amount, true); sfx.heal();
    log((who === 'me' ? 'You' : 'Vex') + ' restore' + (who === 'me' ? '' : 's') + ' ' + card.amount + ' life.');
  } else if (card.spell === 'draw') {
    for (let i = 0; i < card.amount; i++) drawCard(who);
    log((who === 'me' ? 'You draw' : 'Vex draws') + ' ' + card.amount + ' cards.');
  } else if (card.spell === 'rebirth') {
    const grave = G[who].grave;
    if (grave.length) {
      let best = 0;
      grave.forEach((c, i) => { if (c.cost > grave[best].cost) best = i; });
      const back = grave.splice(best, 1)[0];
      if (G[who].hand.length < HAND_LIMIT) G[who].hand.push(back);
      floatText($(who === 'me' ? 'myHero' : 'foeHero'), '🕊️ ' + back.name, true);
      log('🕊️ Rebirth — ' + back.name + ' returns to ' + (who === 'me' ? 'your' : "Vex's") + ' hand!');
      sfx.heal();
    }
  }
  applyChain(who, card);
  checkEnd(); render();
}
function checkEnd() {
  if (G.over) return;
  if (G.foe.hp <= 0 || G.me.hp <= 0) {
    G.over = true;
    const won = G.foe.hp <= 0;
    saveRecord(won);
    setTimeout(() => showEnd(won), 700);
    won ? sfx.win() : sfx.lose();
  }
}
// ---------- duel record (best-effort local storage) ----------
function loadRecord() {
  try { return JSON.parse(localStorage.getItem('ember-duel-record')) || { wins: 0, losses: 0, bestTurns: null }; }
  catch (e) { return { wins: 0, losses: 0, bestTurns: null }; }
}
function saveRecord(won) {
  const r = loadRecord();
  if (won) { r.wins++; if (r.bestTurns === null || G.turn < r.bestTurns) r.bestTurns = G.turn; }
  else r.losses++;
  try { localStorage.setItem('ember-duel-record', JSON.stringify(r)); } catch (e) { /* storage unavailable */ }
  renderRecord();
}
function renderRecord() {
  const r = loadRecord();
  const txt = (r.wins + r.losses) === 0 ? 'No duels yet — the embers await.' :
    `Record: ${r.wins}W – ${r.losses}L` + (r.bestTurns ? ` · fastest win ${r.bestTurns} turns` : '');
  const el = $('record'); if (el) el.textContent = txt;
  const el2 = $('endRecord'); if (el2) el2.textContent = txt;
}
function showEnd(won) {
  $('table').classList.remove('on'); document.body.classList.remove('playing'); $('endturn').disabled = true; hint(null);
  $('mulligan').style.display = 'none'; $('banner').classList.remove('show');
  $('endTitle').textContent = won ? 'VICTORY' : 'DEFEAT';
  $('endTitle').className = 'endtitle ' + (won ? 'win' : 'loss');
  $('endSub').textContent = won ? 'The embers bow to you' : 'Vex scatters your ashes… this time';
  $('stTurns').textContent = G.turn;
  $('stDamage').textContent = G.stats.damage;
  $('stCards').textContent = G.stats.cards;
  $('stLife').textContent = Math.max(0, G.me.hp);
  $('endScreen').classList.add('on');
  if (won) { // victory ember burst: a ring of sparks off the title
    for (let i = 0; i < 26; i++) {
      const s = document.createElement('div'); s.className = 'burst';
      const ang = (i / 26) * Math.PI * 2, dist = 130 + rnd() * 190;
      s.style.setProperty('--dx', Math.cos(ang) * dist + 'px');
      s.style.setProperty('--dy', Math.sin(ang) * dist * 0.62 + 'px');
      $('endScreen').appendChild(s);
      setTimeout(() => s.remove(), 1500);
    }
  }
}

// ---------- AI (see ai.js: squire / knight / warlord) ----------
const { aiTurn, computeIntent } = createAi({
  getG: () => G,
  getDiff: () => difficulty,
  attack, castSpell, summon, render, startTurn, rnd,
});

// ---------- rendering ----------
function cardHTML(c, cls, extra) {
  const badges = c.spell
    ? `<div class="cost">${c.cost}</div>`
    : `<div class="cost">${c.cost}</div><div class="atk">${c.atk}</div><div class="chp">${c.hp}</div>`;
  const kws = keywordBadges(c);
  const kwHTML = kws.length ? `<div class="kws">${kws.map(k => `<span class="kw">${k}</span>`).join('')}</div>` : '';
  return `<div class="${cls} ${c.el}${c.rare ? ' rare' : ''}${c.legend ? ' legend' : ''}" ${extra || ''}>
    ${badges}<div class="art">${c.icon}</div><div class="cname">${c.name}</div>${kwHTML}<div class="ctext">${c.text}</div></div>`;
}
function minionHTML(m, who, i) {
  const ready = who === 'me' && G.active === 'me' && m.ready && !G.over;
  // Creature attacks must go through Guard; damage spells may pick any target;
  // a buff spell targets friendly creatures only.
  let targetable = false;
  if (G.active === 'me' && !G.over) {
    if (G.spellTarget && G.spellKind === 'buff') targetable = who === 'me';
    else if (G.spellTarget) targetable = who === 'foe';
    else if (G.selAtk >= 0 && who === 'foe') targetable = !guardsUp('foe') || !!m.guard;
  }
  const kws = keywordBadges(m);
  const kwHTML = kws.length ? `<div class="kws">${kws.map(k => `<span class="kw">${k}</span>`).join('')}</div>` : '';
  const status = m.shieldUp ? '✦ Shield up' : (m.poison ? '☠ Poison' : (m.ready ? 'Ready to attack' : 'Resting'));
  return `<div class="minion ${m.el}${ready ? ' ready' : ''}${G.selAtk === i && who === 'me' ? ' selected' : ''}${targetable ? ' targetable' : ''}${!m.ready && m.justPlayed ? ' sleeping' : ''}${m.guard ? ' guardm' : ''}${m.shieldUp ? ' shieldm' : ''}${m.poison ? ' poisonm' : ''}${m.legend ? ' legendm' : ''}${m.fresh ? ' summoned' : ''}${m.hit ? ' hit' : ''}"
    data-board="${who}-${i}" tabindex="0" role="button" aria-label="${m.name}, attack ${m.atk}, health ${m.curHp}${m.guard ? ', Guard' : ''}${m.shieldUp ? ', Shield up' : ''}">
    ${!m.ready && m.justPlayed ? '<div class="zzz">💤</div>' : ''}
    <div class="art">${m.icon}</div><div class="cname">${m.name}</div>${kwHTML}<div class="ctext">${status}</div>
    <div class="atk">${m.atk}</div><div class="chp${m.curHp < m.hp ? ' hurt' : ''}">${m.curHp}</div></div>`;
}
function manaHTML(p) {
  let s = '';
  for (let i = 0; i < 8; i++) s += `<div class="crystal${i < p.mana ? ' full' : ''}"></div>`;
  return s + `<span class="manatext">${p.mana}/${p.maxMana}</span>`;
}
function floatText(el, txt, heal) {
  if (!el) return;
  const r = el.getBoundingClientRect(), d = document.createElement('div');
  d.className = 'dmgfloat' + (heal ? ' healfloat' : ''); d.textContent = txt;
  d.style.left = (r.left + r.width / 2 - 16) + 'px'; d.style.top = (r.top + 6) + 'px';
  document.body.appendChild(d); setTimeout(() => d.remove(), 950);
}
function render() {
  if (!G) return;
  $('myHp').textContent = Math.max(0, G.me.hp);
  $('foeHp').textContent = Math.max(0, G.foe.hp);
  $('myMana').innerHTML = manaHTML(G.me);
  $('foeMana').innerHTML = manaHTML(G.foe);
  $('myDeck').textContent = `Deck ${G.me.deck.length} · Hand ${G.me.hand.length} · ⚰ ${G.me.grave.length}`;
  $('foeDeck').textContent = `Deck ${G.foe.deck.length} · Hand ${G.foe.hand.length} · ⚰ ${G.foe.grave.length}`;
  // Vex's readable intent + the live element-chain counter
  const intent = computeIntent();
  $('intent').textContent = intent.icon + ' ' + intent.label;
  $('intent').title = intent.detail;
  const chainN = G.me.chain.chainCount();
  const chainEl = $('chainBadge');
  chainEl.textContent = chainN > 0 ? '🔥 Chain ×' + chainN : (G.me.chain.chainElement() ? 'Chain: play ' + G.me.chain.chainElement() + ' to Ignite' : 'Chain: play two same-element cards to Ignite');
  chainEl.classList.toggle('lit', chainN > 0);
  $('foeHand').innerHTML = G.foe.hand.map(() => '<div class="card back mini">✦</div>').join('');
  $('foeBoard').innerHTML = G.foe.board.map((m, i) => minionHTML(m, 'foe', i)).join('') || '<div class="boardlabel">(no creatures)</div>';
  $('myBoard').innerHTML = G.me.board.map((m, i) => minionHTML(m, 'me', i)).join('') || '<div class="boardlabel">(no creatures yet — play a card below)</div>';
  $('myHand').innerHTML = G.me.hand.map((c, i) => {
    const ok = G.active === 'me' && !G.over && c.cost <= G.me.mana && (c.spell || G.me.board.length < 6);
    const ignites = ok && G.me.chain.wouldIgnite(c.el); // this card would Ignite the chain
    return cardHTML(c, 'card' + (ok ? ' playable' : ' unplayable') + (G.selHand === i ? ' selected' : '') + (ignites ? ' ignite' : ''),
      `data-hand="${i}" tabindex="0" role="button" aria-label="${c.name}, cost ${c.cost}${c.spell ? ', spell' : `, attack ${c.atk}, health ${c.hp}`}${ignites ? ', would Ignite the chain' : ''}"`);
  }).join('');
  // Vex himself can be targeted by spells always, by creatures only when no Guard stands.
  const heroTargetable = G.active === 'me' && !G.over &&
    ((G.spellTarget && G.spellKind === 'damage') || (G.selAtk >= 0 && !guardsUp('foe')));
  $('foeHero').classList.toggle('targetable', heroTargetable);
  $('myHero').classList.toggle('lowhp', G.me.hp <= 6 && !G.over);
  $('foeHero').classList.toggle('lowhp', G.foe.hp <= 6 && !G.over);
  $('endturn').disabled = !(G.active === 'me' && !G.over);
  $('endturn').textContent = G.active === 'me' ? 'End Turn ➜' : "Vex's Turn…";
  const mull = $('mulligan');
  if (mull) mull.style.display = (!G.over && !G.mulliganUsed && !G.actedThisDuel && G.active === 'me') ? 'block' : 'none';
  $('log').innerHTML = G.logLines.map(l => `<div>${l}</div>`).join('');
  // hints
  if (G.over) hint(null);
  else if (G.spellTarget && G.spellKind === 'buff') hint('Choose one of your creatures to bless (+2/+2)');
  else if (G.spellTarget) hint('Choose a target for your spell — a creature or Vex himself');
  else if (G.selAtk >= 0 && guardsUp('foe')) hint('A Guard stands in the way — your creature must attack it first');
  else if (G.selAtk >= 0) hint('Choose a target — an enemy creature or Vex himself');
  else if (G.active === 'me' && G.me.chain.wouldIgnite((G.me.hand.find(c => c.cost <= G.me.mana) || {}).el)) hint('🔥 A glowing card would Ignite your chain — 1 damage to Vex!');
  else if (G.active === 'me') hint('Your turn: click a glowing card to play it, or a green-lit creature to attack');
  else hint(null);
  bindBoard();
  // one-shot animation flags clear after the frame that used them
  for (const who of ['me', 'foe']) G[who].board.forEach(m => { m.fresh = false; m.hit = false; });
}
function bindBoard() {
  document.querySelectorAll('[data-hand]').forEach(el => {
    el.addEventListener('click', () => onHand(+el.dataset.hand));
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onHand(+el.dataset.hand); } });
  });
  document.querySelectorAll('[data-board]').forEach(el => {
    const [who, i] = el.dataset.board.split('-');
    el.addEventListener('click', () => onBoard(who, +i));
    el.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onBoard(who, +i); } });
  });
}
function playFromHand(i, target) {
  const c = G.me.hand[i]; if (!c) return;
  G.me.mana -= c.cost; G.me.hand.splice(i, 1); G.stats.cards++; G.actedThisDuel = true;
  G.selHand = -1; G.spellTarget = false; G.spellKind = null;
  if (c.spell) castSpell('me', c, target); else { summon('me', c); render(); }
}
function onHand(i) {
  if (!G || G.active !== 'me' || G.over) return;
  const c = G.me.hand[i]; if (!c) return;
  if (c.cost > G.me.mana) { hint('Not enough mana for ' + c.name + ' (cost ' + c.cost + ')'); return; }
  if (!c.spell && G.me.board.length >= 6) { hint('Your board is full (6 creatures)'); return; }
  if (c.spell === 'damage') { G.selHand = i; G.spellTarget = true; G.spellKind = 'damage'; G.selAtk = -1; render(); return; }
  if (c.spell === 'buff') {
    if (!G.me.board.length) { hint('Grove Blessing needs one of your creatures on the board'); return; }
    G.selHand = i; G.spellTarget = true; G.spellKind = 'buff'; G.selAtk = -1; render(); return;
  }
  if (c.spell === 'rebirth' && !G.me.grave.length) { hint('Rebirth needs a fallen creature in your graveyard'); return; }
  playFromHand(i, { who: 'me', idx: -1 });
}
function onBoard(who, i) {
  if (!G || G.active !== 'me' || G.over) return;
  if (G.spellTarget) {
    if (G.spellKind === 'buff' && who !== 'me') { hint('Grove Blessing targets your own creature'); return; }
    playFromHand(G.selHand, { who, idx: i }); return;
  }
  if (who === 'me') {
    const m = G.me.board[i];
    if (m && m.ready) { G.selAtk = (G.selAtk === i ? -1 : i); render(); }
    else if (m) hint(m.name + ' is resting — it can attack next turn');
  } else if (G.selAtk >= 0) {
    const d = G.foe.board[i];
    if (guardsUp('foe') && d && !d.guard) { hint('A Guard stands in the way — attack the Guard first'); return; }
    const a = G.selAtk; G.selAtk = -1; G.actedThisDuel = true; attack('me', a, 'foe', i);
  }
}
$('foeHero').addEventListener('click', () => {
  if (!G || G.active !== 'me' || G.over) return;
  if (G.spellTarget) {
    if (G.spellKind === 'buff') { hint('Grove Blessing targets your own creature'); return; }
    playFromHand(G.selHand, { who: 'foe', idx: -1 });
  } else if (G.selAtk >= 0) {
    if (guardsUp('foe')) { hint('A Guard stands in the way — your creature must attack it first'); return; }
    const a = G.selAtk; G.selAtk = -1; G.actedThisDuel = true; attack('me', a, 'foe', -1);
  }
});
$('endturn').addEventListener('click', () => { if (G && G.active === 'me' && !G.over) { G.me.board.forEach(m => m.justPlayed = false); startTurn('foe'); } });
document.addEventListener('keydown', e => {
  if (!G || G.over) return;
  if (e.key === 'e' || e.key === 'E') { if (G.active === 'me') { G.me.board.forEach(m => m.justPlayed = false); startTurn('foe'); } }
  if (e.key === 'Escape') { G.selAtk = -1; G.selHand = -1; G.spellTarget = false; render(); }
});

// ---------- screens ----------
function showTable() {
  $('titleScreen').classList.remove('on'); $('endScreen').classList.remove('on');
  $('table').classList.add('on'); document.body.classList.add('playing');
}
document.querySelectorAll('[data-diff]').forEach(btn => {
  btn.addEventListener('click', () => {
    difficulty = btn.dataset.diff;
    document.querySelectorAll('[data-diff]').forEach(b => b.classList.toggle('picked', b === btn));
    sfx.play();
  });
});
document.querySelectorAll('[data-deck]').forEach(btn => {
  btn.addEventListener('click', () => {
    selectedDeck = btn.dataset.deck;
    document.querySelectorAll('[data-deck]').forEach(b => b.classList.toggle('picked', b === btn));
    sfx.play();
  });
});
// Cover fan: one signature card per element, rendered with the real card faces
// so the title screen itself shows costs, attack/health and element colours.
function renderCoverFan() {
  const fan = $('coverFan');
  if (!fan) return;
  fan.innerHTML = ['phoenix', 'levi', 'elder', 'scorpion'].map((id, i) =>
    cardHTML(BYID[id], 'card fancard fan' + i)).join('');
}
renderCoverFan();
$('startBtn').addEventListener('click', () => { showTable(); newGame(); });
$('againBtn').addEventListener('click', () => { showTable(); newGame(); });
$('mulligan').addEventListener('click', mulligan);
$('soundBtn').addEventListener('click', () => {
  setMuted(!isMuted());
  $('soundBtn').textContent = isMuted() ? '🔇' : '🔊';
  if (!isMuted()) sfx.play();
});
renderRecord();

// ember particles
for (let i = 0; i < 22; i++) {
  const e = document.createElement('div'); e.className = 'ember';
  const s = 3 + rnd() * 6; e.style.width = e.style.height = s + 'px';
  e.style.left = (rnd() * 100) + '%'; e.style.bottom = '-10px';
  e.style.animationDuration = (5 + rnd() * 7) + 's'; e.style.animationDelay = (-rnd() * 8) + 's';
  $('app').appendChild(e);
}

// ---------- screenshot scenes (?shot=cover|play|win|loss) — staged through real rules ----------
function stageShot(name) {
  if (name === 'cover') { $('titleScreen').classList.add('on'); $('record').textContent = 'Record: 3W – 1L · fastest win 8 turns'; return; }
  newGame(); showTable();
  if (name === 'play') {
    // freeze a rich mid-duel board: 4v4 with a legend, Guard, Shield, Charge and
    // Poison on show, a live 🔥 chain, Vex's intent, and a damage floater mid-flight
    G.foe.hp = 16; G.me.hp = 14; G.turn = 6; G.actedThisDuel = true; G.mulliganUsed = true;
    G.me.maxMana = 6; G.me.mana = 3; G.foe.maxMana = 6; G.foe.mana = 2;
    G.me.board = [
      { ...BYID.pyre, uid: 's1', curHp: 3, ready: true, justPlayed: false, shieldUp: false },
      { ...BYID.sentinel, uid: 's2', curHp: 4, ready: true, justPlayed: false, shieldUp: true },
      { ...BYID.venom, uid: 's3', curHp: 2, ready: true, justPlayed: false, shieldUp: false },
      { ...BYID.phoenix, uid: 's4', curHp: 6, ready: true, justPlayed: false, shieldUp: false },
    ];
    G.foe.board = [
      { ...BYID.bulwark, uid: 's5', curHp: 2, ready: false, justPlayed: false, shieldUp: false },
      { ...BYID.emberfox, uid: 's6', curHp: 2, ready: false, justPlayed: false, shieldUp: false },
      { ...BYID.scorpion, uid: 's7', curHp: 3, ready: false, justPlayed: false, shieldUp: false },
      { ...BYID.levi, uid: 's8', curHp: 8, ready: false, justPlayed: false, shieldUp: false },
    ];
    G.me.hand = [{ ...BYID.magma, uid: 'h1' }, { ...BYID.bolt, uid: 'h2' }, { ...BYID.rebirth, uid: 'h3' }, { ...BYID.blessing, uid: 'h4' }];
    G.foe.hand = [{ ...BYID.cinder, uid: 'f1' }, { ...BYID.pyre, uid: 'f2' }, { ...BYID.surge, uid: 'f3' }];
    G.me.grave = [{ ...BYID.thorn, uid: 'g1' }];
    G.foe.grave = [{ ...BYID.sprout, uid: 'g2' }, { ...BYID.tidepup, uid: 'g3' }];
    // a live chain: two flame cards already played this turn, Ember Bolt would Ignite again
    G.me.chain.playElement('flame'); G.me.chain.playElement('flame'); G.me.chain.playElement('flame');
    G.selAtk = 0; // Pyre Knight selected: the Guard lights up as the legal target
    G.active = 'me'; G.stats = { damage: 13, cards: 11 };
    G.logLines = ['🔥 Ignite ×2 — Ember Fox chains flame for 1 damage!', '☠ Poison destroys Thornback Bear!', 'Pyre Knight attacks Tide Bulwark (4 ⇄ 2).', "Dawn Sentinel's shield absorbs the blow!"];
    render();
    banner('YOUR TURN');
    // a damage floater frozen mid-flight over the Guard for the shot
    const target = document.querySelector('[data-board="foe-0"]');
    if (target) {
      const r = target.getBoundingClientRect(), d = document.createElement('div');
      d.className = 'dmgfloat'; d.textContent = '-4';
      d.style.left = (r.left + r.width / 2 - 16) + 'px'; d.style.top = (r.top - 18) + 'px';
      d.style.animation = 'none'; d.style.opacity = '1';
      document.body.appendChild(d);
    }
  } else if (name === 'win' || name === 'loss') {
    G.turn = 9; G.stats = { damage: 20, cards: 14 };
    if (name === 'win') { G.foe.hp = 0; G.me.hp = 14; } else { G.me.hp = 0; G.foe.hp = 6; G.stats.damage = 14; }
    G.over = true; showEnd(name === 'win');
    $('endRecord').textContent = name === 'win' ? 'Record: 3W – 1L · fastest win 8 turns' : 'Record: 3W – 2L · fastest win 8 turns';
  }
}
const shot = params.get('shot');
if (shot) stageShot(shot); else $('titleScreen').classList.add('on');
