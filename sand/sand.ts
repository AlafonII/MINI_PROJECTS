/* ascii sand — a falling-sand toy on a coarse ASCII grid. PRESS / HOLD / DRAG
   to pour grains from the cursor; they fall under gravity and pile into heaps
   (down, else down-left / down-right, order randomized so the slopes don't
   lean). Most grains are ink, a sparse few are accent. CLICK with no drag
   cycles the grain glyph; double-click clears the field. */
import {
  type Sketch,
  setupCanvas,
  startLoop,
  readPalette,
  readFonts,
  clamp,
} from "../_shared/util";

const MAX_COLS = 140; // hard caps — sim is O(cols*rows) per frame, bounded
const MAX_ROWS = 110;
const TARGET_CELL = 9; // aim for ~9 CSS-px cells (clearly "ASCII", stays fast)
const POUR_PER_FRAME = 46; // grains added per frame while pouring (capped)
const BRUSH = 2; // pour-brush radius in cells
const GLYPHS = ["▓", "#", "@", "o", "."]; // click cycles through these

const EMPTY = 0;
const INK = 1;
const HOT = 2;

const mount: Sketch = (container, { reduced }) => {
  const stage = setupCanvas(container);
  const pal = readPalette();
  const fonts = readFonts();
  const { ctx } = stage;
  let w = 1;
  let h = 1;
  let cell = TARGET_CELL;
  let cols = 1;
  let rows = 1;
  let grid = new Uint8Array(1);
  let glyph = 0;

  const at = (c: number, r: number) => c + r * cols;

  const build = () => {
    cell = Math.max(6, Math.round(Math.min(w, h) / 48)) || TARGET_CELL;
    cols = clamp(Math.floor(w / cell), 1, MAX_COLS);
    rows = clamp(Math.floor(h / cell), 1, MAX_ROWS);
    // re-derive cell so the grid fills the box even after the cap clamps dims
    cell = Math.max(w / cols, h / rows);
    grid = new Uint8Array(cols * rows);
  };

  // fill the bottom of the column-stack with a rounded heap (static / seed)
  const fillHeap = () => {
    grid.fill(EMPTY);
    const mid = (cols - 1) / 2;
    for (let c = 0; c < cols; c++) {
      const d = Math.abs(c - mid) / (mid + 1); // 0 centre → 1 edge
      const colH = Math.round(rows * (0.62 - d * d * 0.5));
      for (let k = 0; k < colH; k++) {
        const r = rows - 1 - k;
        if (r < 0) break;
        grid[at(c, r)] = Math.random() < 0.14 ? HOT : INK;
      }
    }
  };

  const render = () => {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);
    ctx.font = `${Math.round(cell * 1.04)}px ${fonts.mono}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const ch = GLYPHS[glyph];
    const half = cell / 2;
    for (let r = 0; r < rows; r++) {
      const y = r * cell + half;
      for (let c = 0; c < cols; c++) {
        const v = grid[at(c, r)];
        if (v === EMPTY) continue;
        ctx.fillStyle = v === HOT ? pal.accent : pal.ink;
        ctx.fillText(ch, c * cell + half, y);
      }
    }
  };

  // one tick of the falling-sand rule, scanned bottom-up so a grain only moves
  // once per frame. randomize the diagonal order each row to avoid a bias.
  const step = () => {
    for (let r = rows - 2; r >= 0; r--) {
      for (let c = 0; c < cols; c++) {
        const i = at(c, r);
        const v = grid[i];
        if (v === EMPTY) continue;
        const below = at(c, r + 1);
        if (grid[below] === EMPTY) {
          grid[below] = v;
          grid[i] = EMPTY;
          continue;
        }
        const left = Math.random() < 0.5;
        const a = left ? c - 1 : c + 1;
        const b = left ? c + 1 : c - 1;
        if (a >= 0 && a < cols && grid[at(a, r + 1)] === EMPTY) {
          grid[at(a, r + 1)] = v;
          grid[i] = EMPTY;
        } else if (b >= 0 && b < cols && grid[at(b, r + 1)] === EMPTY) {
          grid[at(b, r + 1)] = v;
          grid[i] = EMPTY;
        }
      }
    }
  };

  // drop a capped brush of grains around the pointer cell
  const pour = (px: number, py: number) => {
    const cc = Math.floor(px / cell);
    const cr = Math.floor(py / cell);
    let added = 0;
    for (let dr = -BRUSH; dr <= BRUSH && added < POUR_PER_FRAME; dr++) {
      for (let dc = -BRUSH; dc <= BRUSH && added < POUR_PER_FRAME; dc++) {
        const c = cc + dc;
        const r = cr + dr;
        if (c < 0 || c >= cols || r < 0 || r >= rows) continue;
        if (Math.random() < 0.55) continue; // loose, grainy brush
        const i = at(c, r);
        if (grid[i] !== EMPTY) continue;
        grid[i] = Math.random() < 0.12 ? HOT : INK;
        added++;
      }
    }
  };

  stage.onResize((nw, nh) => {
    w = nw;
    h = nh;
    build();
    if (reduced) {
      fillHeap();
      render();
    } else {
      render();
    }
  });

  let pouring = false;
  let pourX = 0;
  let pourY = 0;
  let moved = 0;
  const local = (e: PointerEvent) => {
    const rect = container.getBoundingClientRect();
    pourX = e.clientX - rect.left;
    pourY = e.clientY - rect.top;
  };
  const down = (e: PointerEvent) => {
    container.setPointerCapture?.(e.pointerId);
    pouring = true;
    moved = 0;
    local(e);
  };
  const move = (e: PointerEvent) => {
    if (!pouring) return;
    moved++;
    local(e);
  };
  const up = () => {
    if (pouring && moved < 3) glyph = (glyph + 1) % GLYPHS.length; // tap = cycle
    pouring = false;
  };
  const onDbl = () => {
    grid.fill(EMPTY);
  };
  container.addEventListener("pointerdown", down);
  container.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  container.addEventListener("dblclick", onDbl);

  const teardown = () => {
    container.removeEventListener("pointerdown", down);
    container.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    container.removeEventListener("dblclick", onDbl);
    stage.destroy();
  };

  if (reduced) {
    return teardown; // static heap only — no simulation under reduced motion
  }

  const stop = startLoop(() => {
    if (pouring) pour(pourX, pourY);
    step();
    render();
  }, false);

  return () => {
    stop();
    teardown();
  };
};

export default mount;
