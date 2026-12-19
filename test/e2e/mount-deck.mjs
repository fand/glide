// Deck script for mount.md: a deck-wide `mount` with no call by hand for the first slide.
export default function (glide) {
  window.__log ??= [];
  return glide.mount(".slide", (el, { slide, index }) => {
    window.__log.push(["D", index, el === slide]);
    return () => window.__log.push(["D-", index]);
  });
}
