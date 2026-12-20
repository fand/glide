// Deck script for wait.md: hold `glide.ready` until the test calls `window.__releaseDeck()`.
export default function (glide) {
  glide.waitFor(new Promise((r) => (window.__releaseDeck = r)));
  window.__deckRan = true;
}
