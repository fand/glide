import { ShaderTransition, VFX, supportsHtmlInCanvas, type TransitionClass } from "@vfx-js/core";
import type { Glide, GlideEvents, StepContext } from "./glide.ts";
import type { Emitter } from "./events.ts";
import { staticClone } from "./clone.ts";
import { parseTransition, type Transition } from "./frontmatter.ts";
import { parseStep } from "./steps.ts";
import { expandTransition } from "./parse.ts";
import { resolveTransition, type ResolvedTransition, type TransitionMap } from "./transitions/index.ts";
import { Region, regionRects, type ShaderClass } from "./transitions/region.ts";
import { createHook, type OnAnimate } from "./transitions/hooked.ts";

export type Transitions = { destroy(): void };

/** Content that keeps changing on its own, so the slide needs a capture every frame. */
const MOVING =
  "video, canvas, iframe, img[src$='.gif' i], animate, animateTransform, animateMotion";

function wantsFrames(section: HTMLElement, glide: Glide, hic: boolean): boolean {
  const live = glide.slides[Number(section.dataset.index)]?.live;
  if (live !== undefined) {
    return live;
  }
  // dom-to-canvas draws only the first GIF frame, so skip the cost there.
  if (hic && section.querySelector(MOVING)) {
    return true;
  }
  return section.getAnimations({ subtree: true }).some((a) => a.playState === "running");
}

function isCrossOrigin(src: string | null): boolean {
  if (!src) {
    return false;
  }
  try {
    return new URL(src, document.baseURI).origin !== location.origin;
  } catch {
    return true;
  }
}

/** Move `node` to the end of `parent`, keeping iframe, video and scroll state when the browser can. */
function moveNode(parent: Element, node: Element): void {
  const p = parent as Element & { moveBefore?: (node: Node, child: Node | null) => void };
  if (typeof p.moveBefore === "function") {
    try {
      p.moveBefore(node, null);
      return;
    } catch {
      // Fall through: a plain move reloads iframes and resets scroll.
    }
  }
  parent.appendChild(node);
}

/** Content the user clicks, types into or drags. */
const INTERACTIVE =
  "input, button, select, textarea, details, label, iframe, audio, video[controls], embed, object, [contenteditable], [data-glide-interactive], [onclick]";

/**
 * Slides the GPU stage cannot show, so they mount as plain DOM:
 * - cross-origin iframes (never captured);
 * - without HTML-in-Canvas, dom-to-canvas cannot draw video, canvas, iframes,
 *   GIF frames or SMIL, and scripts may add a canvas later;
 * - when the browser does not hit-test inside the capture canvas, or in the
 *   fallback, anything interactive.
 */
function needsPlainDom(html: string, hic: boolean, hitTest: boolean): boolean {
  const tpl = document.createElement("template");
  tpl.innerHTML = html;
  const doc = tpl.content;
  for (const f of doc.querySelectorAll("iframe[src]")) {
    if (isCrossOrigin(f.getAttribute("src"))) {
      return true;
    }
  }
  if (
    !hic &&
    doc.querySelector(
      "video, canvas, iframe, script, embed, object, img[src$='.gif' i], animate, animateTransform, animateMotion",
    )
  ) {
    return true;
  }
  // Without hit testing, pointer events never reach a canvas or a
  // script-built element in the stage; we can't tell which ones listen, so
  // park them all. Parked slides still animate their transitions.
  if (!hitTest && doc.querySelector("canvas, script")) {
    return true;
  }
  // dom-to-canvas also loses typed values, scroll positions and toggles.
  return (!hitTest || !hic) && doc.querySelector(INTERACTIVE) !== null;
}

/** Whether clicks reach elements inside the capture canvas (needs Chrome's experimental platform features). */
function probeHitTest(stage: HTMLElement): boolean {
  const probe = document.createElement("div");
  probe.style.cssText = "position:absolute;left:0;top:0;width:4px;height:4px;z-index:2147483647";
  stage.appendChild(probe);
  const r = probe.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + 2, r.top + 2);
  probe.remove();
  return hit === probe;
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

const isShaderClass = (cls: TransitionClass<any>): cls is ShaderClass =>
  cls.prototype instanceof ShaderTransition;

/** Load a resolved transition's class; null (logged) if it fails. */
async function loadClass(resolved: ResolvedTransition): Promise<TransitionClass<any> | null> {
  try {
    return await resolved.def.load();
  } catch (e) {
    console.error(`glide: transition "${resolved.def.name}" failed to load.`, e);
    return null;
  }
}

const stepWarned = new Set<string>();

/**
 * The transition for a step: the first changing element whose `data-step`
 * names one, else the deck's `stepTransition`. Duration: the first `Ds` in
 * `data-step`, then the transition's own, then the deck's `stepDuration`.
 */
function stepTransition(glide: Glide, els: HTMLElement[]): { t: Transition; duration: number } {
  const values = els.map((e) => parseStep(e.getAttribute("data-step")));
  const name = values.find((v) => v.transition)?.transition;
  const t = name ? expandTransition(parseTransition(name), glide.meta.transitionDefs) : glide.stepDefaults.transition;
  const duration = values.find((v) => v.duration !== undefined)?.duration ?? t.duration ?? glide.stepDefaults.duration;
  return { t, duration };
}

/**
 * Run slide transitions on `glide.stage` with `vfx.addTransition`.
 * The stage is plain DOM until the first run wraps it with HTML-in-Canvas,
 * and stays wrapped after that. Without HTML-in-Canvas, vfx-js falls back
 * to dom-to-canvas capture.
 */
export async function attachTransitions(
  glide: Glide,
  emit: Emitter<GlideEvents>["emit"],
  local: TransitionMap = new Map(),
): Promise<Transitions> {
  const hic = supportsHtmlInCanvas();
  if (!hic) {
    console.info(
      "glide: HTML-in-Canvas is not available, using a slower fallback. Use Chrome 157+ for full transitions.",
    );
  }

  const vfx = new VFX({ scrollPadding: false, wrapper: glide.el, zIndex: 0 });
  const stage = glide.stage;
  const transition = vfx.addTransition(stage, { keepWrapped: true });
  // Fires `transition` on the first animated frame of a slide change. Steps stay silent.
  const hook = createHook();
  /** Set after the first run wraps the stage. Until then it is plain DOM. */
  let wrapped = false;

  let destroyed = false;
  let updating = false;
  /** Ask for a new capture. Resolves once it has landed (best effort). */
  async function recapture(): Promise<void> {
    if (destroyed || !wrapped) {
      return;
    }
    if (hic) {
      await vfx.update(stage);
    } else {
      // dom-to-canvas is slow; skip if one is in flight.
      if (updating) {
        return;
      }
      updating = true;
      try {
        await vfx.update(stage);
      } finally {
        updating = false;
      }
    }
  }

  // Plain DOM gets every click, so this only turns false once the stage is wrapped.
  let hitTest = true;

  // `gpu: false` slides always live in the plain-DOM layer (cut transitions).
  // Slides the stage cannot show live (cross-origin iframes, interactive
  // content without hit testing, ...) are "parked": they sit in the GPU
  // stage while a transition runs and move to the plain-DOM layer when idle.
  const isPlain = (i: number) => glide.slides[i]?.gpu === false;
  let parks: boolean[] = [];
  const parksIdle = (i: number) => parks[i] ?? false;

  /** Called once the first run has wrapped the stage. */
  function onWrapped(): void {
    wrapped = true;
    hitTest = !hic || probeHitTest(stage);
    if (!hitTest) {
      console.info(
        "glide: this browser does not send clicks into HTML-in-Canvas, so interactive slides show as plain DOM while idle.",
      );
    }
    parks = glide.slides.map(
      (s) => s.gpu === undefined && needsPlainDom(s.html + (s.htmlRight ?? ""), hic, hitTest),
    );
  }
  glide.setPlainDom(isPlain);
  const first = stage.firstElementChild;
  if (first && isPlain(glide.current)) {
    glide.domLayer.replaceChildren(first);
    glide.domLayer.classList.add("active");
  }

  /** Move the idle slide to the plain-DOM layer, above the GPU output. */
  function park(id: number): void {
    const section = stage.firstElementChild;
    if (!section || id !== seq) {
      return;
    }
    moveNode(glide.domLayer, section);
    glide.domLayer.classList.add("active");
  }

  /**
   * Bring a parked slide back into the GPU stage and wait for its capture.
   * Until that capture is on screen the GPU output may not show the slide,
   * so a still copy of it covers the GPU output in the plain-DOM layer.
   * The next mount clears that layer.
   */
  async function unpark(): Promise<void> {
    const parked = glide.domLayer.querySelector<HTMLElement>(":scope > section:not([data-glide-clone])");
    if (!parked || !parksIdle(Number(parked.dataset.index))) {
      return;
    }
    // In a rAF after the page's own, so WebGL canvases still hold their frame.
    await nextFrame();
    if (parked.parentElement !== glide.domLayer) {
      return;
    }
    const copy = staticClone(parked, isCrossOrigin);
    glide.domLayer.appendChild(copy.el);
    copy.restoreScroll();
    moveNode(stage, parked);
    onMounted();
    await recapture();
  }

  // Without hit testing, links inside the capture canvas would turn the page; open them by hand.
  const onLinkClick = (e: MouseEvent) => {
    if (hitTest || e.button !== 0 || !(e.target instanceof HTMLCanvasElement)) {
      return;
    }
    for (const a of stage.querySelectorAll<HTMLAnchorElement>("a[href]")) {
      for (const r of a.getClientRects()) {
        if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
          e.stopImmediatePropagation();
          if (a.target && a.target !== "_self") {
            window.open(a.href, a.target, a.rel.includes("noopener") ? "noopener" : undefined);
          } else {
            location.href = a.href;
          }
          return;
        }
      }
    }
  };
  glide.el.addEventListener("click", onLinkClick, true);

  // Re-capture every frame while the slide moves: `live` slides, slides with
  // video / canvas / iframe / GIF / SMIL, running CSS animations, and for a
  // short while after any user input.
  let kickUntil = 0;
  const kick = () => {
    kickUntil = performance.now() + 250;
  };
  const KICK_EVENTS = [
    "pointermove",
    "pointerdown",
    "pointerup",
    "pointerleave",
    "input",
    "change",
    "focusin",
    "focusout",
    "keydown",
    "keyup",
    "toggle",
  ];
  for (const t of KICK_EVENTS) {
    stage.addEventListener(t, kick, true);
  }
  let pumpRaf = 0;
  const pump = () => {
    pumpRaf = requestAnimationFrame(pump);
    const section = stage.firstElementChild as HTMLElement | null;
    if (section && (performance.now() < kickUntil || wantsFrames(section, glide, hic))) {
      void recapture();
    }
  };
  pumpRaf = requestAnimationFrame(pump);

  // Off screen (an iframe scrolled out of a page), stop capturing.
  const io = new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(pumpRaf);
    if (entry?.isIntersecting) {
      pumpRaf = requestAnimationFrame(pump);
    }
  });
  io.observe(glide.el);

  // Re-capture when late content (images, fonts) lands.
  function onMounted(): void {
    const section = stage.firstElementChild;
    if (!section) {
      return;
    }
    // A cross-origin iframe is captured blank; show black there, not the slide behind.
    for (const f of section.querySelectorAll("iframe")) {
      if (isCrossOrigin(f.getAttribute("src"))) {
        f.dataset.glideXo = "";
      }
    }
    for (const m of section.querySelectorAll<HTMLImageElement | HTMLVideoElement>("img, video")) {
      const ready = m instanceof HTMLImageElement ? m.complete : m.readyState >= 2;
      if (!ready) {
        m.addEventListener(m instanceof HTMLImageElement ? "load" : "loadeddata", () => void recapture(), {
          once: true,
        });
      }
    }
  }
  onMounted();
  // Scrolling a tall slide changes what is painted.
  const onScroll = () => void recapture();
  stage.addEventListener("scroll", onScroll, true);
  void document.fonts?.ready.then(() => recapture());
  void recapture();

  let seq = 0;
  glide.setSwapHandler(async (ctx) => {
    const id = ++seq;
    const leaving = glide.slides[ctx.from];
    const entering = glide.slides[ctx.to];
    // Forward: the entering slide's transition. Back: the leaving slide's back
    // transition, else its forward one in reverse.
    const back = ctx.direction === -1;
    const t = back ? (leaving.transitionBack ?? leaving.transition) : entering.transition;
    const duration = back ? leaving.durationBack : entering.duration;
    const resolved = resolveTransition(t, local);

    let cls: TransitionClass<any> | null = null;
    // `gpu: false` slides are never captured, so there is nothing to animate.
    if (resolved && duration > 0 && !ctx.cut && !isPlain(ctx.from) && !isPlain(ctx.to)) {
      try {
        cls = await resolved.def.load();
      } catch (e) {
        console.error(`glide: transition "${resolved.def.name}" failed to load; cutting to the next slide.`, e);
      }
      if (id !== seq) {
        return;
      }
    }

    if (!cls || !resolved) {
      transition.cancel();
      ctx.mount();
      onMounted();
      await recapture();
      if (id === seq && parksIdle(ctx.to)) {
        park(id);
      }
      return;
    }

    await unpark();
    if (id !== seq) {
      return;
    }
    const reverse = back && !leaving.transitionBack;
    // Set right before `run()`, in the same task, so an older run can't take it.
    const onAnimate: OnAnimate = (ease, d) =>
      emit("transition", {
        from: ctx.from,
        to: ctx.to,
        direction: ctx.direction,
        name: resolved.def.name,
        duration: d,
        ease: t.ease ?? ease,
        reverse,
      });
    const clearHook = hook.set(onAnimate);
    try {
      await transition.run(
        () => {
          // The duration the run took in `start()`: 0 when vfx-js cuts
          // instead (reduced motion, a failed wrap or snapshot, a newer run).
          ctx.mount(hook.started(onAnimate) ?? 0);
          onMounted();
        },
        {
          transition: hook.hooked(cls),
          params: resolved.params,
          duration,
          ease: t.ease,
          reverse,
        },
      );
    } finally {
      clearHook();
    }
    if (!wrapped && !vfx.reducedMotion) {
      onWrapped();
    }
    if (id === seq && parksIdle(ctx.to)) {
      park(id);
    }
  });

  /**
   * Run a step change through `Region`, so the shader runs only over the
   * changing elements. Instant when the stage can't show it.
   */
  async function onStep(ctx: StepContext): Promise<void> {
    const instant = async () => {
      ctx.apply();
      await recapture();
    };
    if (
      !hic ||
      vfx.reducedMotion ||
      isPlain(ctx.slide) ||
      parksIdle(ctx.slide) ||
      ctx.els.length === 0
    ) {
      return instant();
    }
    // Bump only here: a parked slide's swap must still park it after an instant step.
    const id = ++seq;

    const { t, duration } = stepTransition(glide, ctx.els);
    let resolved = resolveTransition(t, local);
    if (!resolved || duration <= 0) {
      return instant();
    }
    let cls = await loadClass(resolved);
    if (!cls || !isShaderClass(cls)) {
      const name = resolved.def.name;
      if (!stepWarned.has(name)) {
        stepWarned.add(name);
        console.warn(`glide: step transition "${name}" can't run on a part of the slide; using crossfade.`);
      }
      resolved = resolveTransition({ name: "crossfade", args: [] }, local);
      cls = resolved && (await loadClass(resolved));
    }
    if (id !== seq || !resolved || !cls || !isShaderClass(cls)) {
      return instant();
    }

    // Hidden elements keep their box (`visibility: hidden`), so measure before the change.
    const rects = regionRects(stage, ctx.els);
    await transition.run(() => ctx.apply(), {
      transition: Region,
      params: { inner: cls, innerParams: resolved.params, rects },
      duration,
      ease: t.ease,
      reverse: ctx.direction === -1,
    });
    // As in the swap handler: the first run wraps the stage.
    if (!wrapped && !vfx.reducedMotion) {
      onWrapped();
    }
    if (id === seq && parksIdle(ctx.slide)) {
      park(id);
    }
  }
  glide.setStepHandler(onStep);

  return {
    destroy() {
      destroyed = true;
      stage.removeEventListener("scroll", onScroll, true);
      cancelAnimationFrame(pumpRaf);
      io.disconnect();
      glide.el.removeEventListener("click", onLinkClick, true);
      for (const t of KICK_EVENTS) {
        stage.removeEventListener(t, kick, true);
      }
      glide.setSwapHandler(null);
      glide.setStepHandler(null);
      glide.setPlainDom(null);
      transition.destroy();
      vfx.destroy();
    },
  };
}
