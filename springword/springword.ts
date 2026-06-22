/* elastic type — one big word in the display face, each letter hung from its
   rest slot by a spring. grab a letter (press on/near it) and drag: it chases
   your finger and the word stretches like rubber, tugging its neighbours via
   a soft coupling. let go and it springs back, overshoots and wobbles to rest.
   pull one out far and watch it snap home. */
import {
  type Sketch,
  setupCanvas,
  startLoop,
  readPalette,
  readFonts,
  clamp,
} from "../_shared/util";

interface L {
  ch: string;
  rx: number; // rest position (centre of glyph)
  ry: number;
  x: number; // live position
  y: number;
  vx: number;
  vy: number;
  half: number; // half advance width (for hit-testing / layout)
}

const WORD = "stretch";
const K = 0.05; // spring stiffness toward rest slot
const DAMP = 0.86; // velocity damping per substep (rubbery, settles clean)
const COUPLE = 0.012; // soft pull from a neighbour's displacement
const SUBSTEPS = 4; // physics substeps per frame (capped for stability)
const MAX_SUBSTEPS = 8; // hard cap — must never exceed this
const GRAB_PAD = 26; // extra px around a glyph that still "grabs" it
const PULL = 0.32; // how hard a grabbed letter chases the pointer
const MARGIN = 40; // live pos clamp = canvas inflated by this (anti-explosion)
const VMAX = 90; // per-substep velocity clamp (anti-explosion)

const mount: Sketch = (container, { reduced }) => {
  const stage = setupCanvas(container);
  const pal = readPalette();
  const fonts = readFonts();
  const { ctx } = stage;
  let w = 1;
  let h = 1;
  let fontPx = 80;
  let letters: L[] = [];

  let grabbed = -1; // index of the held letter, or -1
  const tip = { x: 0, y: 0 }; // pointer target while dragging

  // lay the word along the horizontal centre line, sized to fill ~84% of the
  // width, and seat every letter at (and resting on) its slot.
  const layout = () => {
    fontPx = clamp(Math.min(w / (WORD.length * 0.72), h * 0.5), 22, 220);
    ctx.font = `${fontPx}px ${fonts.display}`;
    const adv = WORD.split("").map((c) => ctx.measureText(c).width);
    const total = adv.reduce((s, a) => s + a, 0);
    const cy = h / 2;
    let x = (w - total) / 2;
    letters = WORD.split("").map((ch, i) => {
      const half = adv[i] / 2;
      const rx = x + half;
      x += adv[i];
      return { ch, rx, ry: cy, x: rx, y: cy, vx: 0, vy: 0, half };
    });
  };

  const clear = () => {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);
  };

  const draw = () => {
    clear();
    ctx.font = `${fontPx}px ${fonts.display}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    // find the most-displaced letter so a single one tints accent
    let hot = -1;
    let hotD = fontPx * 0.18; // only tint once it's meaningfully pulled
    for (let i = 0; i < letters.length; i++) {
      const l = letters[i];
      const d = Math.hypot(l.x - l.rx, l.y - l.ry);
      if (d > hotD) {
        hotD = d;
        hot = i;
      }
    }
    for (let i = 0; i < letters.length; i++) {
      const l = letters[i];
      ctx.fillStyle = i === hot ? pal.accent : pal.ink;
      ctx.fillText(l.ch, l.x, l.y);
    }
  };

  stage.onResize((nw, nh) => {
    w = nw;
    h = nh;
    grabbed = -1;
    layout();
    draw(); // seat the word at rest; also paints the reduced static frame
  });

  if (reduced) {
    // motionless: one undistorted frame, redrawn on every resize. no loop.
    return () => stage.destroy();
  }

  const local = (e: PointerEvent) => {
    const r = container.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onDown = (e: PointerEvent) => {
    const p = local(e);
    // grab the nearest letter whose box (inflated by GRAB_PAD) contains p
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < letters.length; i++) {
      const l = letters[i];
      const dx = Math.max(0, Math.abs(p.x - l.x) - (l.half + GRAB_PAD));
      const dy = Math.max(0, Math.abs(p.y - l.y) - (fontPx * 0.5 + GRAB_PAD));
      const d = Math.hypot(dx, dy);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best >= 0 && bestD < 1) {
      grabbed = best;
      tip.x = p.x;
      tip.y = p.y;
      container.setPointerCapture?.(e.pointerId);
    }
  };

  const onMove = (e: PointerEvent) => {
    if (grabbed < 0) return;
    const p = local(e);
    tip.x = p.x;
    tip.y = p.y;
  };

  const onUp = (e: PointerEvent) => {
    grabbed = -1; // release → spring/wobble back
    container.releasePointerCapture?.(e.pointerId);
  };

  container.addEventListener("pointerdown", onDown);
  container.addEventListener("pointermove", onMove);
  container.addEventListener("pointerup", onUp);
  container.addEventListener("pointercancel", onUp);

  const lo = -MARGIN;
  const hiX = () => w + MARGIN;
  const hiY = () => h + MARGIN;

  const step = () => {
    const n = letters.length;
    for (let i = 0; i < n; i++) {
      const l = letters[i];
      // spring toward rest slot
      let ax = (l.rx - l.x) * K;
      let ay = (l.ry - l.y) * K;
      // soft coupling: each neighbour's displacement tugs this letter along,
      // so a hard pull on one bows the whole word.
      if (i > 0) {
        const o = letters[i - 1];
        ax += (o.x - o.rx) * COUPLE;
        ay += (o.y - o.ry) * COUPLE;
      }
      if (i < n - 1) {
        const o = letters[i + 1];
        ax += (o.x - o.rx) * COUPLE;
        ay += (o.y - o.ry) * COUPLE;
      }
      // the held letter also chases the pointer (a strong extra pull)
      if (i === grabbed) {
        ax += (tip.x - l.x) * PULL;
        ay += (tip.y - l.y) * PULL;
      }
      l.vx = clamp((l.vx + ax) * DAMP, -VMAX, VMAX);
      l.vy = clamp((l.vy + ay) * DAMP, -VMAX, VMAX);
      l.x = clamp(l.x + l.vx, lo, hiX());
      l.y = clamp(l.y + l.vy, lo, hiY());
    }
  };

  const subs = Math.min(SUBSTEPS, MAX_SUBSTEPS);
  const stop = startLoop(() => {
    for (let s = 0; s < subs; s++) step();
    draw();
  }, false);

  return () => {
    stop();
    container.removeEventListener("pointerdown", onDown);
    container.removeEventListener("pointermove", onMove);
    container.removeEventListener("pointerup", onUp);
    container.removeEventListener("pointercancel", onUp);
    stage.destroy();
  };
};

export default mount;
