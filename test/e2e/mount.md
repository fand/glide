---
transition: none
script: mount-deck.mjs
---

# Zero

---

<!-- transition: fade -->

# One

<p class="m">a</p>
<p class="m">b</p>

---

# Two

<div id="x"></div>

<script>
glide.mount("#x", (el, { index }) => {
  window.__log.push(["x", index]);
  return () => window.__log.push(["x-", index]);
});
</script>

---

# Three

<div id="x"></div>

---

# Four

<div id="y"></div>

<script type="module">
const n = (window.__n4 = (window.__n4 ?? 0) + 1);
await window.__hold("y" + n);
glide.mount("#y", () => {
  window.__log.push(["y", n]);
});
window.__log.push(["y-ran", n]);
</script>

---

# Five

<div id="y"></div>

---

# Six

<div id="z"></div>

<script>
glide.mount("#z", async () => {
  const k = "z" + (window.__nz = (window.__nz ?? 0) + 1);
  window.__log.push(["z", k]);
  await window.__hold(k);
  return () => window.__log.push(["z-", k]);
});
</script>
