/* drag to type — press and drag across the canvas to paint a phrase. each
   glyph is stamped where the pointer moves, rotated to follow the drag
   direction; the line loops as you keep dragging, so longer/faster drags
   write out more. releasing keeps the trail. a click on empty space clears
   and restarts. it's hand-writing words with your finger. */
import {
  type Sketch,
  setupCanvas,
  startLoop,
  readPalette,
  readFonts,
  clamp,
} from "../_shared/util";

const PHRASE = "you make it as you go — ";
const MAX_GLYPHS = 600; // ring-buffer cap — oldest fade & drop past this
const EMIT_CAP = 24; // glyphs stamped in a single frame (drag-speed guard)
const STEP = 16; // px of drag travel between glyphs
const SIZE = 18; // glyph size in css px

interface G {
  x: number;
  y: number;
  a: number; // baseline angle (drag direction)
  ch: string;
  hot: boolean; // the single accent glyph (most-recent)
}

const mount: Sketch = (container, { reduced }) => {
  const stage = setupCanvas(container);
  const pal = readPalette();
  const fonts = readFonts();
  const { ctx } = stage;
  let w = 1;
  let h = 1;

  const glyphs: G[] = []; // ring buffer (push back, shift front)
  let idx = 0; // next char in the looping phrase
  let acc = 0; // travel accumulated since last glyph
  let last = { x: 0, y: 0 }; // last sampled pointer pos
  let down = false;
  let moved = false; // distinguish a drag from a bare click

  const skip = (c: string) => c === " "; // never stamp the spaces

  const push = (x: number, y: number, a: number, ch: string) => {
    glyphs.push({ x, y, a, ch, hot: true });
    while (glyphs.length > MAX_GLYPHS) glyphs.shift();
  };

  const render = () => {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `${SIZE}px ${fonts.mono}`;
    const n = glyphs.length;
    for (let i = 0; i < n; i++) {
      const g = glyphs[i];
      // oldest glyphs fade out as the buffer fills toward its cap
      const age = (n - i) / MAX_GLYPHS;
      ctx.globalAlpha = clamp(1 - age * 0.85, 0.12, 1);
      ctx.fillStyle = g.hot ? pal.accent : i % 11 === 0 ? pal.ink55 : pal.ink;
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.rotate(g.a);
      ctx.fillText(g.ch, 0, 0);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  };

  // walk the phrase along a path, stamping at each STEP — used live (drag) and
  // for the static reduced frame (a gentle sine curve already written out).
  const stampPath = (
    pt: (s: number) => { x: number; y: number; a: number },
    count: number,
  ) => {
    for (let k = 0; k < count; k++) {
      let ch = PHRASE[idx % PHRASE.length];
      idx++;
      if (skip(ch)) continue;
      const { x, y, a } = pt(k);
      push(x, y, a, ch);
    }
  };

  const drawStatic = () => {
    glyphs.length = 0;
    idx = 0;
    const cx = w * 0.12;
    const cy = h / 2;
    const span = w * 0.76;
    const count = Math.min(MAX_GLYPHS, Math.floor(span / STEP));
    stampPath((k) => {
      const s = k * STEP;
      const x = cx + s;
      const y = cy + Math.sin(s * 0.018) * h * 0.16;
      const a = Math.atan2(Math.cos(s * 0.018) * 0.018 * h * 0.16, 1);
      return { x, y, a };
    }, count);
    for (const g of glyphs) g.hot = false; // no accent in the still frame
    render();
  };

  stage.onResize((nw, nh) => {
    w = nw;
    h = nh;
    if (reduced) drawStatic();
    else render();
  });

  if (reduced) {
    return () => stage.destroy();
  }

  const local = (e: PointerEvent) => {
    const r = container.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onDown = (e: PointerEvent) => {
    down = true;
    moved = false;
    last = local(e);
    acc = 0;
    container.setPointerCapture?.(e.pointerId);
  };

  const onMove = (e: PointerEvent) => {
    if (!down) return;
    const p = local(e);
    let dx = p.x - last.x;
    let dy = p.y - last.y;
    let dist = Math.hypot(dx, dy);
    if (dist < 0.001) return;
    moved = true;
    const a = Math.atan2(dy, dx);
    acc += dist;
    let emitted = 0;
    // clear the previous accent — only the newest glyph stays hot
    for (let i = glyphs.length - 1; i >= 0 && glyphs[i].hot; i--) glyphs[i].hot = false;
    while (acc >= STEP && emitted < EMIT_CAP) {
      acc -= STEP;
      const t = 1 - acc / dist; // fraction along this segment
      const x = last.x + dx * t;
      const y = last.y + dy * t;
      let ch = PHRASE[idx % PHRASE.length];
      idx++;
      if (!skip(ch)) push(x, y, a, ch);
      emitted++;
    }
    if (emitted >= EMIT_CAP) acc = 0; // drop overflow on a very fast flick
    last = p;
  };

  const onUp = (e: PointerEvent) => {
    if (down && !moved) {
      // a tap on empty space → clear & restart
      glyphs.length = 0;
      idx = 0;
    }
    down = false;
    container.releasePointerCapture?.(e.pointerId);
  };

  container.addEventListener("pointerdown", onDown);
  container.addEventListener("pointermove", onMove);
  container.addEventListener("pointerup", onUp);
  container.addEventListener("pointercancel", onUp);

  const stop = startLoop(() => render(), false);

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
