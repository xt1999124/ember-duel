// Ember Duel card pool and deck building. Original names and glyphs; four elements
// (flame, tide, grove, star). Keywords: Charge (attacks at once), Guard (enemy
// creatures must attack it first), Shield (ignores the first damage it takes).
'use strict';

// ---------- deterministic RNG (seeded so screenshot scenes are stable) ----------
const params = new URLSearchParams(location.search);
let rngState = (parseInt(params.get('seed') || '7', 10) >>> 0) || 7;
export function rnd() { rngState = (rngState * 1664525 + 1013904223) >>> 0; return rngState / 4294967296; }
export function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// ---------- card pool ----------
export const POOL = [
  { id:'cinder',  name:'Cinder Imp',      el:'flame', icon:'👺', cost:1, atk:2, hp:1, text:'A spark with attitude.' },
  { id:'emberfox',name:'Ember Fox',       el:'flame', icon:'🦊', cost:2, atk:3, hp:2, text:'⚡ Charge — attacks at once.', charge:true },
  { id:'pyre',    name:'Pyre Knight',     el:'flame', icon:'🔥', cost:4, atk:4, hp:4, text:'His sword never cools.' },
  { id:'magma',   name:'Magma Colossus',  el:'flame', icon:'🌋', cost:6, atk:7, hp:7, text:'The mountain walks.', rare:true },
  { id:'phoenix', name:'Ash Phoenix',     el:'flame', icon:'🦅', cost:7, atk:6, hp:6, text:'⚡ Charge. Death is a habit it breaks.', charge:true, legend:true },
  { id:'tidepup', name:'Tide Pup',        el:'tide',  icon:'🐙', cost:1, atk:1, hp:3, text:'Eight arms, zero fear.' },
  { id:'bulwark', name:'Tide Bulwark',    el:'tide',  icon:'🐢', cost:3, atk:2, hp:5, text:'🛡 Guard — enemies must attack it first.', guard:true },
  { id:'wave',    name:'Wave Dancer',     el:'tide',  icon:'🧜‍♀️', cost:3, atk:3, hp:3, text:'The surf keeps her tempo.' },
  { id:'levi',    name:'Deep Leviathan',  el:'tide',  icon:'🐋', cost:7, atk:8, hp:8, text:'It remembers every drowned bell.', legend:true },
  { id:'sprout',  name:'Sprout Sprite',   el:'grove', icon:'🌱', cost:1, atk:1, hp:2, text:'Small, stubborn, photosynthetic.' },
  { id:'thorn',   name:'Thornback Bear',  el:'grove', icon:'🐻', cost:4, atk:4, hp:5, text:'Hugs are not advised.' },
  { id:'thornwall',name:'Thornwall',      el:'grove', icon:'🌵', cost:5, atk:3, hp:7, text:'🛡 Guard. The grove says no.', guard:true, rare:true },
  { id:'elder',   name:'Elder Treant',    el:'grove', icon:'🌳', cost:6, atk:5, hp:9, text:'Older than the duel itself.', rare:true },
  { id:'scribe',  name:'Star Scribe',     el:'star',  icon:'📜', cost:3, atk:2, hp:3, text:'On summon: draw a card.', drawOnSummon:1 },
  { id:'sentinel',name:'Dawn Sentinel',   el:'star',  icon:'🦉', cost:4, atk:3, hp:4, text:'✦ Shield — ignores the first damage it takes.', shield:true },
  { id:'stargaze',name:'Star Golem',      el:'star',  icon:'🗿', cost:5, atk:5, hp:6, text:'Carved from a fallen wish.', rare:true },
  { id:'comet',   name:'Comet Rider',     el:'star',  icon:'☄️', cost:3, atk:4, hp:2, text:'⚡ Charge — rides the tail of light.', charge:true },
  { id:'bolt',    name:'Ember Bolt',      el:'flame', icon:'💥', cost:2, spell:'damage', amount:3, text:'Spell: deal 3 damage to any target.' },
  { id:'nova',    name:'Ember Nova',      el:'flame', icon:'✴️', cost:5, spell:'aoe', amount:2, text:'Spell: deal 2 damage to all enemy creatures.', rare:true },
  { id:'surge',   name:'Tidal Surge',     el:'tide',  icon:'🌊', cost:4, spell:'damage', amount:5, text:'Spell: deal 5 damage to any target.', rare:true },
  { id:'bloom',   name:'Second Bloom',    el:'grove', icon:'🌸', cost:2, spell:'heal', amount:5, text:'Spell: restore 5 life to your hero.' },
  { id:'blessing',name:'Grove Blessing',  el:'grove', icon:'🌿', cost:2, spell:'buff', amount:2, text:'Spell: give a friendly creature +2/+2.' },
  { id:'omen',    name:'Star Omen',       el:'star',  icon:'🔮', cost:3, spell:'draw', amount:2, text:'Spell: draw 2 cards.' },
];
export const BYID = Object.fromEntries(POOL.map(c => [c.id, c]));

// 30-card deck, same list for both duelists.
export function buildDeck() {
  const ids = ['cinder','cinder','emberfox','emberfox','pyre','pyre','magma','phoenix',
    'tidepup','tidepup','bulwark','wave','wave','levi',
    'sprout','sprout','thorn','thorn','thornwall','elder',
    'scribe','sentinel','stargaze','comet','comet',
    'bolt','bolt','nova','surge','bloom','blessing','omen'];
  return shuffle(ids.map(id => ({ ...BYID[id], uid: id + '-' + Math.floor(rnd() * 1e9) })));
}

export function keywordBadges(c) {
  const kws = [];
  if (c.charge) kws.push('⚡ Charge');
  if (c.guard) kws.push('🛡 Guard');
  if (c.shield) kws.push('✦ Shield');
  if (c.drawOnSummon) kws.push('✎ Draw');
  return kws;
}
