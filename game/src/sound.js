// WebAudio-synthesized sound effects for Ember Duel. No audio assets, no network.
'use strict';

let AC = null;
let muted = false;
export function setMuted(m) { muted = !!m; }
export function isMuted() { return muted; }

function beep(freq, dur = 0.09, type = 'triangle', vol = 0.12, when = 0) {
  if (muted) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const t = AC.currentTime + when, o = AC.createOscillator(), g = AC.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur);
  } catch (e) { /* silent */ }
}

export const sfx = {
  play: () => { beep(392, .08); beep(587, .1, 'triangle', .12, .06); },
  attack: () => { beep(160, .12, 'sawtooth', .14); beep(90, .14, 'square', .1, .04); },
  hurt: () => beep(220, .1, 'square', .1),
  shield: () => { beep(880, .07, 'sine', .1); beep(1175, .09, 'sine', .08, .05); },
  heal: () => { beep(523, .1); beep(784, .12, 'triangle', .12, .07); },
  draw: () => beep(660, .06, 'sine', .08),
  buff: () => { beep(440, .08); beep(660, .09, 'triangle', .1, .06); beep(880, .1, 'triangle', .1, .12); },
  nova: () => { beep(120, .2, 'sawtooth', .15); beep(70, .25, 'square', .12, .05); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => beep(f, .16, 'triangle', .13, i * .11)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => beep(f, .18, 'triangle', .12, i * .12)),
};
