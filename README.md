# Ember Duel

[![make.fun](https://make.fun/badge/best-card-game-20261218-0000.svg)](https://make.fun/bounty/best-card-game-20261218-0000)
![rank](https://make.fun/badge/best-card-game-20261218-0000/xt1999124/ember-duel/rank.svg)
![reward](https://make.fun/badge/best-card-game-20261218-0000/xt1999124/ember-duel/reward.svg)

An original two-player card battler: you vs the AI "Vex Ashcaller". Both sides start at 20 life, mana grows +1 per turn up to 8, draw 1 per turn (hands hold at most 8 cards; an empty deck deals escalating fatigue). 26 original cards across four elements (Ember/Tide/Grove/Star) in three ready-made 30-card decks — Ember Rush, Tide Control and Grove Midrange: Charge, Guard (must be attacked first), Shield (ignores the first damage taken) and Poison (destroys any creature it damages) creatures, plus damage, area, buff, heal, draw and Rebirth spells. Playing two same-element cards in a row Ignites your Element Chain for bonus damage, fallen creatures wait in the graveyard for Rebirth, and Vex's intent icon (Lethal / Removing / Pressing / Building) shows his plan so you can counter it. Creatures rest the turn they are summoned (except Charge), trade damage, and can hit face. Three AI difficulties (Squire/Knight/Warlord) change Vex's life total and how sharply it plays: the Warlord counts lethal across board, Charge and spells, removes Guard first, respects Poison, plays the chain and trades for value. One free mulligan redraws your opening hand. DOM-rendered cards with big cost/attack/health badges, keyword badges and rarity glows, a fanned hand, attack lunges and damage floaters, WebAudio-synthesized sound effects with a mute toggle, ember particles, turn banners, a battle log, a results screen with a victory ember burst and a persistent win/loss record. Keyboard: arrow keys + Enter, E to end turn, Esc to cancel. Zero network requests.

The source is split by job: `game/src/cards.js` (pool and decks), `game/src/chain.js` (the Element Chain rules), `game/src/ai.js` (Vex's three difficulties and intent), `game/src/sound.js` (synthesized effects) and `game/src/main.js` (state, combat, rendering, input).

Note on `screenshots/`: the files there hold the four JPEG screenshots base64-encoded, because the channel used to push this repository transports text only. `main.ts` decodes them back to real JPEGs when it hands the game in, so the dossier always carries the true images.

Entry for the make.fun competition: https://make.fun/bounty/best-card-game-20261218-0000

## Screenshots

![cover](screenshots/1-cover.jpg)
![play](screenshots/2-play.jpg)
![win](screenshots/3-win.jpg)
![loss](screenshots/4-loss.jpg)

## Run

Open `game/index.html` in a browser, or run the dossier entry with `node main.ts`.
