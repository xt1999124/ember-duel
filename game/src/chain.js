// Element Chain: playing a card whose element matches the previous card you
// played this turn "Ignites" the chain. Each Ignite deals 1 damage to the enemy
// hero and raises the chain count shown on the table (🔥×1, 🔥×2, …). The chain
// resets when your turn ends, so the order you play your hand in is a decision:
// hold a same-element pair to Ignite, or spend the card now and break the chain.
'use strict';

export function createChain() {
  let lastElement = null;
  let count = 0;

  function resetChain() { lastElement = null; count = 0; }

  // Register a card being played. Returns the Ignite damage (0 when the card
  // starts a fresh chain instead of extending one).
  function playElement(element) {
    if (element && element === lastElement) {
      count++;
      return 1;
    }
    lastElement = element;
    count = 0;
    return 0;
  }

  function chainCount() { return count; }
  function chainElement() { return lastElement; }

  // Would playing this element Ignite right now? (Used by hints and the AI.)
  function wouldIgnite(element) { return !!element && element === lastElement; }

  return { resetChain, playElement, chainCount, chainElement, wouldIgnite };
}
