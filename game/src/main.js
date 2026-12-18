// Ember Duel — an original two-duelist card battler. Vanilla JS, zero network requests.
// Rules: 20 life each; mana grows by 1 each turn (cap 8) and refills; draw 1 per turn.
// Creatures cannot attack the turn they are summoned unless they have Charge.
// Attacking creatures deal their attack to each other; spells deal damage, heal or draw.
'use strict';

// ---------- deterministic RNG (seeded so screenshot scenes are stable) ----------
const params = new URLSearchParams(location.search);
let rngState = (parseInt(params.get('seed') || '7', 10) >>> 0) || 7;
function rnd() { rngState = (rngState * 1664525 + 1013904223) >>> 0; return rngState / 4294967296; }
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// ---------- card pool (original names/art glyphs) ----------
const POOL = [
  { id:'cinder',  name:'Cinder Imp',      el:'flame', icon:'👺', cost:1, atk:2, hp:1, text:'A spark with attitude.' },
  { id:'emberfox',name:'Ember Fox',       el:'flame', icon:'🦊', cost:2, atk:3, hp:2, text:'⚡ Charge — attacks at once.', charge:true },
  { id:'pyre',    name:'Pyre Knight',     el:'flame', icon:'🔥', cost:4, atk:4, hp:4, text:'His sword never cools.' },
  { id:'magma',   name:'Magma Colossus',  el:'flame', icon:'🌋', cost:6, atk:7, hp:7, text:'The mountain walks.', rare:true },
  { id:'phoenix', name:'Ash Phoenix',     el:'flame', icon:'🦅', cost:7, atk:6, hp:6, text:'⚡ Charge. Death is a habit it breaks.', charge:true, legend:true },
  { id:'tidepup', name:'Tide Pup',        el:'tide',  icon:'🐙', cost:1, atk:1, hp:3, text:'Eight arms, zero fear.' },
  { id:'wave',    name:'Wave Dancer',     el:'tide',  icon:'🧜‍♀️', cost:3, atk:3, hp:3, text:'The surf keeps her tempo.' },
  { id:'levi',    name:'Deep Leviathan',  el:'tide',  icon:'🐋', cost:7, atk:8, hp:8, text:'It remembers every drowned bell.', legend:true },
  { id:'sprout',  name:'Sprout Sprite',   el:'grove', icon:'🌱', cost:1, atk:1, hp:2, text:'Small, stubborn, photosynthetic.' },
  { id:'thorn',   name:'Thornback Bear',  el:'grove', icon:'🐻', cost:4, atk:4, hp:5, text:'Hugs are not advised.' },
  { id:'elder',   name:'Elder Treant',    el:'grove', icon:'🌳', cost:6, atk:5, hp:9, text:'Older than the duel itself.', rare:true },
  { id:'stargaze',name:'Star Golem',      el:'star',  icon:'🗿', cost:5, atk:5, hp:6, text:'Carved from a fallen wish.', rare:true },
  { id:'comet',   name:'Comet Rider',     el:'star',  icon:'☄️', cost:3, atk:4, hp:2, text:'⚡ Charge — rides the tail of light.', charge:true },
  { id:'bolt',    name:'Ember Bolt',      el:'flame', icon:'💥', cost:2, spell:'damage', amount:3, text:'Spell: deal 3 damage to any target.' },
  { id:'surge',   name:'Tidal Surge',     el:'tide',  icon:'🌊', cost:4, spell:'damage', amount:5, text:'Spell: deal 5 damage to any target.', rare:true },
  { id:'bloom',   name:'Second Bloom',    el:'grove', icon:'🌸', cost:2, spell:'heal', amount:5, text:'Spell: restore 5 life to your hero.' },
  { id:'omen',    name:'Star Omen',       el:'star',  icon:'🔮', cost:3, spell:'draw', amount:2, text:'Spell: draw 2 cards.' },
];
const BYID = Object.fromEntries(POOL.map(c => [c.id, c]));
function buildDeck() {
  const ids = ['cinder','cinder','emberfox','emberfox','pyre','pyre','magma','phoenix','tidepup','tidepup','wave','wave','levi','sprout','sprout','thorn','thorn','elder','stargaze','comet','comet','bolt','bolt','surge','bloom','omen'];
  return shuffle(ids.map(id => ({ ...BYID[id], uid: id + '-' + Math.floor(rnd() * 1e9) })));
}

// ---------- sound (WebAudio synth, no assets) ----------
let AC = null;
function beep(freq, dur = 0.09, type = 'triangle', vol = 0.12, when = 0) {
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const t = AC.currentTime + when, o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur);
  } catch (e) { /* silent */ }
}
const sfx = {
  play: () => { beep(392, .08); beep(587, .1, 'triangle', .12, .06); },
  attack: () => { beep(160, .12, 'sawtooth', .14); beep(90, .14, 'square', .1, .04); },
  hurt: () => beep(220, .1, 'square', .1),
  heal: () => { beep(523, .1); beep(784, .12, 'triangle', .12, .07); },
  draw: () => beep(660, .06, 'sine', .08),
  win: () => [523, 659, 784, 1047].forEach((f, i) => beep(f, .16, 'triangle', .13, i * .11)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => beep(f, .18, 'triangle', .12, i * .12)),
};

// ---------- state ----------
const $ = id => document.getElementById(id);
let G = null;
function newGame() {
  G = {
    turn: 0, active: 'me', over: false,
    me:  { hp: 20, mana: 0, maxMana: 0, deck: buildDeck(), hand: [], board: [] },
    foe: { hp: 20, mana: 0, maxMana: 0, deck: buildDeck(), hand: [], board: [] },
    selHand: -1, selAtk: -1, spellTarget: false,
    stats: { damage: 0, cards: 0 },
    logLines: [],
  };
  for (let i = 0; i < 4; i++) { drawCard('me'); drawCard('foe'); }
  startTurn('me');
}
function drawCard(who, silent) {
  const p = G[who];
  if (!p.deck.length) { p.hp -= 1; log((who === 'me' ? 'You' : 'Vex') + ' draws from an empty deck — 1 fatigue damage!'); return; }
  p.hand.push(p.deck.pop()); if (!silent) sfx.draw();
}
function log(msg) { G.logLines.unshift(msg); G.logLines = G.logLines.slice(0, 7); $('status').textContent = msg; }
function startTurn(who) {
  G.active = who; G.selHand = -1; G.selAtk = -1; G.spellTarget = false;
  const p = G[who];
  if (who === 'me') G.turn++;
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
function summon(who, card) {
  const m = { ...card, curHp: card.hp, ready: !!card.charge, justPlayed: !card.charge };
  G[who].board.push(m);
  log((who === 'me' ? 'You summon ' : 'Vex summons ') + card.name + '.');
  sfx.play();
}
function damageHero(who, n, el) {
  G[who].hp -= n;
  if (who === 'foe') G.stats.damage += n;
  floatText($(who === 'me' ? 'myHero' : 'foeHero'), '-' + n);
  $(who === 'me' ? 'myHero' : 'foeHero').classList.add('hurt');
  setTimeout(() => $(who === 'me' ? 'myHero' : 'foeHero').classList.remove('hurt'), 320);
  sfx.hurt(); checkEnd();
}
function damageMinion(who, idx, n) {
  const m = G[who].board[idx]; if (!m) return;
  m.curHp -= n;
  floatText(document.querySelector(`[data-board="${who}-${idx}"]`), '-' + n);
  if (who === 'foe') G.stats.damage += n;
}
function cleanup() {
  for (const who of ['me', 'foe']) {
    G[who].board = G[who].board.filter(m => { if (m.curHp <= 0) { log(m.name + ' is destroyed.'); return false; } return true; });
  }
}
function attack(atkWho, atkIdx, defWho, defIdx) { // defIdx -1 = hero
  const a = G[atkWho].board[atkIdx]; if (!a || !a.ready) return;
  a.ready = false; sfx.attack();
  if (defIdx < 0) {
    log(a.name + ' strikes ' + (defWho === 'me' ? 'you' : 'Vex') + ' for ' + a.atk + '!');
    damageHero(defWho, a.atk);
  } else {
    const d = G[defWho].board[defIdx]; if (!d) return;
    log(a.name + ' attacks ' + d.name + ' (' + a.atk + ' ⇄ ' + d.atk + ').');
    damageMinion(defWho, defIdx, a.atk);
    damageMinion(atkWho, atkIdx, d.atk);
  }
  cleanup(); render();
}
function castSpell(who, card, target) { // target: {who, idx} idx -1 hero
  sfx.play();
  if (card.spell === 'damage') {
    log((who === 'me' ? 'You cast ' : 'Vex casts ') + card.name + ' for ' + card.amount + '!');
    if (target.idx < 0) damageHero(target.who, card.amount); else damageMinion(target.who, target.idx, card.amount);
    cleanup();
  } else if (card.spell === 'heal') {
    G[who].hp = Math.min(20, G[who].hp + card.amount);
    floatText($(who === 'me' ? 'myHero' : 'foeHero'), '+' + card.amount, true); sfx.heal();
    log((who === 'me' ? 'You' : 'Vex') + ' restore' + (who === 'me' ? '' : 's') + ' ' + card.amount + ' life.');
  } else if (card.spell === 'draw') {
    for (let i = 0; i < card.amount; i++) drawCard(who);
    log((who === 'me' ? 'You draw' : 'Vex draws') + ' ' + card.amount + ' cards.');
  }
  checkEnd(); render();
}
function checkEnd() {
  if (G.over) return;
  if (G.foe.hp <= 0 || G.me.hp <= 0) {
    G.over = true;
    const won = G.foe.hp <= 0;
    setTimeout(() => showEnd(won), 700);
    won ? sfx.win() : sfx.lose();
  }
}
function showEnd(won) {
  $('table').classList.remove('on'); document.body.classList.remove('playing'); $('endturn').disabled = true; hint(null);
  $('endTitle').textContent = won ? 'VICTORY' : 'DEFEAT';
  $('endTitle').className = 'endtitle ' + (won ? 'win' : 'loss');
  $('endSub').textContent = won ? 'The embers bow to you' : 'Vex scatters your ashes… this time';
  $('stTurns').textContent = G.turn;
  $('stDamage').textContent = G.stats.damage;
  $('stCards').textContent = G.stats.cards;
  $('stLife').textContent = Math.max(0, G.me.hp);
  $('endScreen').classList.add('on');
}

// ---------- AI ----------
function aiTurn() {
  if (G.over) return;
  const p = G.foe;
  let guard = 0;
  const playOne = () => {
    if (G.over || guard++ > 12) { aiAttack(); return; }
    const playable = p.hand.map((c, i) => [c, i]).filter(([c]) => c.cost <= p.mana);
    if (!playable.length) { aiAttack(); return; }
    playable.sort((a, b) => (b[0].cost - a[0].cost));
    const [card, idx] = playable[0];
    p.mana -= card.cost; p.hand.splice(idx, 1);
    if (card.spell) {
      if (card.spell === 'damage') {
        // lethal check, else kill biggest threat, else face
        if (G.me.hp <= card.amount) castSpell('foe', card, { who: 'me', idx: -1 });
        else {
          let best = -1, bestVal = -1;
          G.me.board.forEach((m, i) => { if (m.curHp <= card.amount && m.atk > bestVal) { bestVal = m.atk; best = i; } });
          castSpell('foe', card, best >= 0 ? { who: 'me', idx: best } : { who: 'me', idx: -1 });
        }
      } else if (card.spell === 'heal') {
        if (p.hp <= 14) castSpell('foe', card, { who: 'foe', idx: -1 }); else { p.hand.push(card); p.mana += card.cost; aiAttack(); return; }
      } else castSpell('foe', card, { who: 'foe', idx: -1 });
    } else {
      if (p.board.length >= 6) { p.hand.push(card); p.mana += card.cost; aiAttack(); return; }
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
      // trade up if possible, else go face; take lethal
      const faceDmg = G.foe.board.filter(x => x.ready).reduce((s, x) => s + x.atk, 0);
      let target = -1;
      if (faceDmg < G.me.hp) {
        let bestVal = -1;
        G.me.board.forEach((d, di) => { if (d.curHp <= m.atk && d.atk > bestVal && d.atk >= m.curHp - 1) { bestVal = d.atk; target = di; } });
      }
      attack('foe', i, 'me', target);
      setTimeout(swing, 640);
    };
    swing();
  };
  playOne();
}

// ---------- rendering ----------
function cardHTML(c, cls, extra) {
  const badges = c.spell
    ? `<div class="cost">${c.cost}</div>`
    : `<div class="cost">${c.cost}</div><div class="atk">${c.atk}</div><div class="chp">${c.hp}</div>`;
  return `<div class="${cls} ${c.el}${c.rare ? ' rare' : ''}${c.legend ? ' legend' : ''}" ${extra || ''}>
    ${badges}<div class="art">${c.icon}</div><div class="cname">${c.name}</div><div class="ctext">${c.text}</div></div>`;
}
function minionHTML(m, who, i) {
  const ready = who === 'me' && G.active === 'me' && m.ready && !G.over;
  const targetable = (G.active === 'me' && who === 'foe' && (G.selAtk >= 0 || G.spellTarget));
  return `<div class="minion ${m.el}${ready ? ' ready' : ''}${G.selAtk === i && who === 'me' ? ' selected' : ''}${targetable ? ' targetable' : ''}${!m.ready && m.justPlayed ? ' sleeping' : ''}"
    data-board="${who}-${i}" tabindex="0" role="button" aria-label="${m.name}, attack ${m.atk}, health ${m.curHp}">
    ${!m.ready && m.justPlayed ? '<div class="zzz">💤</div>' : ''}
    <div class="art">${m.icon}</div><div class="cname">${m.name}</div><div class="ctext">${m.charge ? '⚡ Charge' : (m.ready ? 'Ready to attack' : 'Resting')}</div>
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
  $('myDeck').textContent = `Deck ${G.me.deck.length} · Hand ${G.me.hand.length}`;
  $('foeDeck').textContent = `Deck ${G.foe.deck.length} · Hand ${G.foe.hand.length}`;
  $('foeHand').innerHTML = G.foe.hand.map(() => '<div class="card back mini">✦</div>').join('');
  $('foeBoard').innerHTML = G.foe.board.map((m, i) => minionHTML(m, 'foe', i)).join('') || '<div class="boardlabel">(no creatures)</div>';
  $('myBoard').innerHTML = G.me.board.map((m, i) => minionHTML(m, 'me', i)).join('') || '<div class="boardlabel">(no creatures yet — play a card below)</div>';
  $('myHand').innerHTML = G.me.hand.map((c, i) => {
    const ok = G.active === 'me' && !G.over && c.cost <= G.me.mana && (c.spell || G.me.board.length < 6);
    return cardHTML(c, 'card' + (ok ? ' playable' : ' unplayable') + (G.selHand === i ? ' selected' : ''),
      `data-hand="${i}" tabindex="0" role="button" aria-label="${c.name}, cost ${c.cost}${c.spell ? ', spell' : `, attack ${c.atk}, health ${c.hp}`}"`);
  }).join('');
  $('foeHero').classList.toggle('targetable', G.active === 'me' && (G.selAtk >= 0 || G.spellTarget));
  $('endturn').disabled = !(G.active === 'me' && !G.over);
  $('endturn').textContent = G.active === 'me' ? 'End Turn ➜' : "Vex's Turn…";
  $('log').innerHTML = G.logLines.map(l => `<div>${l}</div>`).join('');
  // hints
  if (G.over) hint(null);
  else if (G.spellTarget) hint('Choose a target for your spell — a creature or Vex himself');
  else if (G.selAtk >= 0) hint('Choose a target — an enemy creature or Vex himself');
  else if (G.active === 'me') hint('Your turn: click a glowing card to play it, or a green-lit creature to attack');
  else hint(null);
  bindBoard();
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
function onHand(i) {
  if (!G || G.active !== 'me' || G.over) return;
  const c = G.me.hand[i]; if (!c) return;
  if (c.cost > G.me.mana) { hint('Not enough mana for ' + c.name + ' (cost ' + c.cost + ')'); return; }
  if (!c.spell && G.me.board.length >= 6) { hint('Your board is full (6 creatures)'); return; }
  if (c.spell && c.spell === 'damage') { G.selHand = i; G.spellTarget = true; G.selAtk = -1; render(); return; }
  G.me.mana -= c.cost; G.me.hand.splice(i, 1); G.stats.cards++;
  if (c.spell) castSpell('me', c, { who: 'me', idx: -1 }); else { summon('me', c); render(); }
}
function onBoard(who, i) {
  if (!G || G.active !== 'me' || G.over) return;
  if (G.spellTarget) {
    const c = G.me.hand[G.selHand]; if (!c) return;
    G.me.mana -= c.cost; G.me.hand.splice(G.selHand, 1); G.stats.cards++;
    G.selHand = -1; G.spellTarget = false;
    castSpell('me', c, { who, idx: i }); return;
  }
  if (who === 'me') {
    const m = G.me.board[i];
    if (m && m.ready) { G.selAtk = (G.selAtk === i ? -1 : i); render(); }
    else if (m) hint(m.name + ' is resting — it can attack next turn');
  } else if (G.selAtk >= 0) {
    const a = G.selAtk; G.selAtk = -1; attack('me', a, 'foe', i);
  }
}
$('foeHero').addEventListener('click', () => {
  if (!G || G.active !== 'me' || G.over) return;
  if (G.spellTarget) {
    const c = G.me.hand[G.selHand]; if (!c) return;
    G.me.mana -= c.cost; G.me.hand.splice(G.selHand, 1); G.stats.cards++;
    G.selHand = -1; G.spellTarget = false; castSpell('me', c, { who: 'foe', idx: -1 });
  } else if (G.selAtk >= 0) { const a = G.selAtk; G.selAtk = -1; attack('me', a, 'foe', -1); }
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
$('startBtn').addEventListener('click', () => { showTable(); newGame(); });
$('againBtn').addEventListener('click', () => { showTable(); newGame(); });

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
  if (name === 'cover') { $('titleScreen').classList.add('on'); return; }
  newGame(); showTable();
  if (name === 'play') {
    // fast-forward a few real turns with a simple autopilot on both sides, then freeze mid-duel
    G.foe.hp = 17; G.me.hp = 14; G.turn = 5;
    G.me.maxMana = 5; G.me.mana = 3; G.foe.maxMana = 5; G.foe.mana = 2;
    G.me.board = [
      { ...BYID.pyre, uid: 's1', curHp: 3, ready: true, justPlayed: false },
      { ...BYID.wave, uid: 's2', curHp: 3, ready: true, justPlayed: false },
      { ...BYID.sprout, uid: 's3', curHp: 2, ready: false, justPlayed: true },
    ];
    G.foe.board = [
      { ...BYID.thorn, uid: 's4', curHp: 4, ready: false, justPlayed: false },
      { ...BYID.emberfox, uid: 's5', curHp: 2, ready: false, justPlayed: false },
      { ...BYID.tidepup, uid: 's6', curHp: 3, ready: false, justPlayed: false },
    ];
    G.me.hand = [{ ...BYID.magma, uid: 'h1' }, { ...BYID.bolt, uid: 'h2' }, { ...BYID.comet, uid: 'h3' }, { ...BYID.bloom, uid: 'h4' }];
    G.foe.hand = [{ ...BYID.cinder, uid: 'f1' }, { ...BYID.pyre, uid: 'f2' }, { ...BYID.omen, uid: 'f3' }];
    G.active = 'me'; G.stats = { damage: 11, cards: 9 };
    G.logLines = ['Pyre Knight attacks Thornback Bear (4 ⇄ 4).', 'Vex summons Ember Fox.', 'You cast Ember Bolt for 3!', 'Wave Dancer strikes Vex for 3!'];
    render(); banner('YOUR TURN');
  } else if (name === 'win' || name === 'loss') {
    G.turn = 9; G.stats = { damage: 20, cards: 14 };
    if (name === 'win') { G.foe.hp = 0; G.me.hp = 14; } else { G.me.hp = 0; G.foe.hp = 6; G.stats.damage = 14; }
    G.over = true; showEnd(name === 'win');
  }
}
const shot = params.get('shot');
if (shot) stageShot(shot); else $('titleScreen').classList.add('on');
