/* draw to fill — drag a freehand blob and, on release, its enclosed area
   floods with mono type. the live stroke trails the finger; let go and the
   closed region fills with the cycled letters of a word (one orange glyph
   per row for a little heat). draw again to add another — the three most
   recent shapes are kept, oldest evicted. */
import {
  type Sketch,
  setupCanvas,
  readPalette,
  readFonts,
  type Palette,
} from "../_shared/util";

interface Pt {
  x: number;
  y: number;
}
interface Shape {
  pts: Pt[];
}

const WORD = "AXLN ";
const MAX_PTS = 800; // cap path length — stop adding beyond this
const MIN_CELL = 12; // floor on fill cell size (px)
const MAX_CELLS = 6000; // hard cap on glyphs per shape
const MAX_SHAPES = 3; // retained filled shapes, oldest evicted
const STEP = 6; // min px between decimated points

// even-odd point-in-polygon ray test (O(points) per cell)
const inside = (pts: Pt[], x: number, y: number): boolean => {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].x,
      yi = pts[i].y,
      xj = pts[j].x,
      yj = pts[j].y;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
      hit = !hit;
  }
  return hit;
};

const mount: Sketch = (container, { reduced }) => {
  const stage = setupCanvas(container);
  const pal = readPalette();
  const fonts = readFonts();
  const { ctx } = stage;
  let w = 1;
  let h = 1;
  const shapes: Shape[] = [];
  let live: Pt[] | null = null;

  const clear = () => {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);
  };

  // flood a closed polygon's bounding box with cycled mono glyphs
  const fillShape = (pts: Pt[], p: Palette) => {
    if (pts.length < 3) return;
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const q of pts) {
      if (q.x < minX) minX = q.x;
      if (q.x > maxX) maxX = q.x;
      if (q.y < minY) minY = q.y;
      if (q.y > maxY) maxY = q.y;
    }
    const bw = maxX - minX;
    const bh = maxY - minY;
    // pick a cell size that keeps total cells under the cap (and ≥ MIN_CELL)
    let cell = MIN_CELL;
    while ((bw / cell) * (bh / cell) > MAX_CELLS) cell += 2;

    // faint closed outline left behind the fill
    ctx.strokeStyle = p.ink18;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `${Math.round(cell * 0.92)}px ${fonts.mono}`;
    let k = 0;
    let row = 0;
    for (let cy = minY + cell / 2; cy < maxY; cy += cell, row++) {
      const hot = row % 4 === 0; // one orange row in four
      for (let cx = minX + cell / 2; cx < maxX; cx += cell) {
        if (!inside(pts, cx, cy)) continue;
        const ch = WORD[k++ % WORD.length];
        if (ch === " ") continue;
        ctx.fillStyle = hot ? p.accent : pal.ink;
        ctx.globalAlpha = hot ? 0.95 : 0.82;
        ctx.fillText(ch, cx, cy);
      }
    }
    ctx.globalAlpha = 1;
  };

  const render = () => {
    clear();
    for (const s of shapes) fillShape(s.pts, pal);
    if (live && live.length > 1) {
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 2;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(live[0].x, live[0].y);
      for (let i = 1; i < live.length; i++) ctx.lineTo(live[i].x, live[i].y);
      ctx.stroke();
    }
  };

  // reduced motion: a pre-defined blob, already filled, drawn in onResize so
  // the ResizeObserver's first fire can't wipe a one-shot static frame.
  const drawStatic = () => {
    clear();
    const cx = w / 2;
    const cy = h / 2;
    const R = Math.min(w, h) * 0.34;
    const blob: Pt[] = [];
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const r = R * (0.82 + 0.18 * Math.sin(a * 3) + 0.1 * Math.cos(a * 5));
      blob.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r });
    }
    fillShape(blob, pal);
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

  const pos = (e: PointerEvent): Pt => {
    const r = container.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onDown = (e: PointerEvent) => {
    container.setPointerCapture?.(e.pointerId);
    live = [pos(e)];
    render();
  };
  const onMove = (e: PointerEvent) => {
    if (!live || live.length >= MAX_PTS) return;
    const q = pos(e);
    const last = live[live.length - 1];
    if (Math.hypot(q.x - last.x, q.y - last.y) < STEP) return;
    live.push(q);
    render();
  };
  const onUp = () => {
    if (live && live.length >= 3) {
      shapes.push({ pts: live });
      while (shapes.length > MAX_SHAPES) shapes.shift(); // evict oldest
    }
    live = null;
    render();
  };

  container.addEventListener("pointerdown", onDown);
  container.addEventListener("pointermove", onMove);
  container.addEventListener("pointerup", onUp);
  container.addEventListener("pointercancel", onUp);

  return () => {
    container.removeEventListener("pointerdown", onDown);
    container.removeEventListener("pointermove", onMove);
    container.removeEventListener("pointerup", onUp);
    container.removeEventListener("pointercancel", onUp);
    stage.destroy();
  };
};

export default mount;
