/* ============================================================
   sketches/_util.ts — shared helpers for the MINI PROJECTS sketches.

   Every sketch is a self-contained canvas engine with the signature:
     mount(container, { reduced }) => cleanup
   It owns its canvas, its rAF loop, its DPR sizing and its pointer
   handlers; the host just gives it a box and tears it down on close.

   Hand-rolled Canvas 2D (no p5 / no framework) so the playground stays
   on-brand with the rest of the site and adds nothing to the initial
   bundle — each sketch is a lazily-imported chunk.
   ============================================================ */

export type Sketch = (
  container: HTMLElement,
  opts: { reduced: boolean },
) => () => void;

export interface Palette {
  bg: string;
  ink: string;
  accent: string;
  inkMuted: string;
  ink55: string;
  ink35: string;
  ink18: string;
  ghost: string;
}

const cssVar = (name: string, fallback: string): string => {
  const v = getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
  return v || fallback;
};

/** the resolved font-family stacks. IMPORTANT: canvas `ctx.font` does NOT
    accept CSS `var(--x)` — it's parsed as an invalid font and silently falls
    back to 10px sans-serif. So resolve the token to a concrete family list
    here and interpolate THAT into the font string (`${px}px ${fonts.mono}`). */
export function readFonts(): { mono: string; display: string } {
  return {
    mono: cssVar("--font-mono", "monospace"),
    display: cssVar("--font-display", "sans-serif"),
  };
}

/** read the brand palette from the design tokens so a token change recolours
    every sketch (and so the sketches can never drift from the site). */
export function readPalette(): Palette {
  return {
    bg: cssVar("--bg", "#fafcfd"),
    ink: cssVar("--ink", "#3e454c"),
    accent: cssVar("--accent", "#f56400"),
    inkMuted: cssVar("--ink-muted", "#4a5158"),
    ink55: cssVar("--ink-55", "#838990"),
    ink35: cssVar("--ink-35", "#abafb3"),
    ink18: cssVar("--ink-18", "#cdcfd2"),
    ghost: cssVar("--ghost", "#eef1f2"),
  };
}

export interface Stage {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  /** current CSS-pixel size + the dpr the backing store uses */
  size: () => { w: number; h: number; dpr: number };
  /** register a callback fired after every resize (and once on setup) */
  onResize: (cb: (w: number, h: number) => void) => void;
  destroy: () => void;
}

/** create a DPR-correct canvas that fills `container`, kept in sync with a
    ResizeObserver. The 2d context is pre-scaled so all drawing is in CSS px. */
export function setupCanvas(
  container: HTMLElement,
  { alpha = false }: { alpha?: boolean } = {},
): Stage {
  const canvas = document.createElement("canvas");
  canvas.className = "mini-sketch__canvas";
  container.appendChild(canvas);
  const ctx = canvas.getContext("2d", { alpha })!;
  let w = 1;
  let h = 1;
  let dpr = 1;
  const cbs: Array<(w: number, h: number) => void> = [];

  const apply = () => {
    const r = container.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = Math.max(1, Math.round(r.width));
    h = Math.max(1, Math.round(r.height));
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = w + "px";
    canvas.style.height = h + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const cb of cbs) cb(w, h);
  };

  const ro = new ResizeObserver(apply);
  ro.observe(container);
  apply();

  return {
    canvas,
    ctx,
    size: () => ({ w, h, dpr }),
    onResize: (cb) => {
      cbs.push(cb);
      cb(w, h); // fire immediately so the sketch inits at the current size
    },
    destroy: () => {
      ro.disconnect();
      canvas.remove();
    },
  };
}

/** run `fn(seconds)` every frame. Under reduced motion it fires exactly once
    (a single static composition) — no autonomous animation. */
export function startLoop(
  fn: (tSec: number) => void,
  reduced: boolean,
): () => void {
  let raf = 0;
  let start = 0;
  let stopped = false;
  if (reduced) {
    raf = requestAnimationFrame(() => {
      if (!stopped) fn(0);
    });
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
    };
  }
  const loop = (now: number) => {
    if (stopped) return;
    if (!start) start = now;
    fn((now - start) / 1000);
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
  };
}

export const TAU = Math.PI * 2;
export const clamp = (v: number, lo: number, hi: number) =>
  v < lo ? lo : v > hi ? hi : v;
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

/** deterministic, fast PRNG (mulberry32) — seedable so a sketch reproduces. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** compact 2D value-noise on a hashed lattice (smoothstep-interpolated).
    returns a function (x,y) -> [0,1]. seedable via the supplied rng. */
export function makeNoise2(rand: () => number): (x: number, y: number) => number {
  const N = 256;
  const perm = new Uint8Array(N * 2);
  const grad = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    perm[i] = i;
    grad[i] = rand();
  }
  for (let i = N - 1; i > 0; i--) {
    const j = (rand() * (i + 1)) | 0;
    const t = perm[i];
    perm[i] = perm[j];
    perm[j] = t;
  }
  for (let i = 0; i < N; i++) perm[i + N] = perm[i];
  const val = (xi: number, yi: number) =>
    grad[perm[(perm[xi & (N - 1)] + yi) & (N - 1)]];
  return (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    const a = lerp(val(xi, yi), val(xi + 1, yi), u);
    const b = lerp(val(xi, yi + 1), val(xi + 1, yi + 1), u);
    return lerp(a, b, v);
  };
}

/** track the pointer in CSS-pixel coords relative to `el`; returns a live
    object and a detach fn. starts at the centre so cursor-driven sketches
    have a sane resting state (incl. before the first move / on touch). */
export function trackPointer(el: HTMLElement): {
  p: { x: number; y: number; active: boolean };
  detach: () => void;
} {
  const p = { x: 0, y: 0, active: false };
  const r0 = el.getBoundingClientRect();
  p.x = r0.width / 2;
  p.y = r0.height / 2;
  const move = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    p.x = e.clientX - r.left;
    p.y = e.clientY - r.top;
    p.active = true;
  };
  const leave = () => {
    p.active = false;
  };
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerdown", move);
  el.addEventListener("pointerleave", leave);
  return {
    p,
    detach: () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerdown", move);
      el.removeEventListener("pointerleave", leave);
    },
  };
}

/** seconds-of-the-day-free seed source for "reshuffle on click" sketches that
    must not depend on Date in module scope. uses a mutable counter. */
let _seedTick = 0x1a2b3c;
export const nextSeed = () => (_seedTick = (_seedTick * 1664525 + 1013904223) >>> 0);
