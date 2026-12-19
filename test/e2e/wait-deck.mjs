// Deck script for wait.md: hold `deck.ready` until the test calls `window.__releaseDeck()`.
export default function (deck) {
  deck.waitFor(new Promise((r) => (window.__releaseDeck = r)));
  window.__deckRan = true;
}
