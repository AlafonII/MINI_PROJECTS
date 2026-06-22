/* warp type — a field of mono glyphs (the word "axln" tiled across a grid).
   move the cursor over it and the type BULGES: cells inside a radius push
   outward from the pointer and swell, falling off smoothly with distance, so
   dragging makes a travelling lens roll across the text. the most-magnified
   glyphs tint accent. it's pushing a magnifier over a wall of letters. */
import {
  type Sketch,
  setupCanvas,
  startLoop,
  readPalette,
  readFonts,
  trackPointer,
  clamp,
  smoothstep,
} from "../_shared/util";

const WORD = "axln ";
const CELL = 26; // target glyph cell size (css px)
const MIN_CELL = 18; // floor so huge canvases can't explode the cell count
const MAX_CELLS = 2500; // HARD cap on total glyph cells (never hang)
const BASE = 15; // resting glyph size (css px)
const PUSH = 0.55; // how far cells shove outward (× cell, at the centre)
const SWELL = 1.9; // peak size multiplier under the lens

interface Cell {
  cx: number; // resting centre x (css px)
  cy: number; // resting centre y
  ch: string;
}

const mount: Sketch = (container, { reduced }) => {
  const stage = setupCanvas(container);
  const pal = readPalette();
  const fonts = readFonts();
  const { ctx } = stage;
  const ptr = trackPointer(container);
  let w = 1;
  let h = 1;
  let cells: Cell[] = [];
  let cell = CELL;

  // lay out a bounded grid of glyph cells, capping the total so the per-frame
  // cost stays O(cells) with a fixed ceiling regardless of canvas size.
  const build = () => {
    cell = Math.max(MIN_CELL, CELL);
    // grow the cell size until the grid fits under the cap.
    for (;;) {
      const cols = Math.ceil(w / cell);
      const rows = Math.ceil(h / cell);
      if (cols * rows <= MAX_CELLS || cell >= Math.max(w, h)) break;
      cell += 2;
    }
    const cols = Math.ceil(w / cell);
    const rows = Math.ceil(h / cell);
    const ox = (w - cols * cell) / 2 + cell / 2;
    const oy = (h - rows * cell) / 2 + cell / 2;
    cells = [];
    let i = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        // tile the phrase continuously across rows (skip the spaces' glyphs).
        const ch = WORD[i % WORD.length];
        i++;
        if (ch !== " ")
          cells.push({ cx: ox + c * cell, cy: oy + r * cell, ch });
      }
    }
  };

  // render one frame with the lens centred at (lx, ly). reduced motion passes a
  // fixed point; the live loop passes the pointer. R/strength scale with cell.
  const render = (lx: number, ly: number) => {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const R = cell * 5.5; // lens radius (css px)
    for (const c of cells) {
      const dx = c.cx - lx;
      const dy = c.cy - ly;
      const d = Math.hypot(dx, dy);
      // 1 at the pointer, easing to 0 at the rim — drives push + swell + tint.
      const f = 1 - smoothstep(0, R, d);
      let x = c.cx;
      let y = c.cy;
      let size = BASE;
      if (f > 0.001 && d > 0.001) {
        const shove = f * PUSH * cell;
        x += (dx / d) * shove;
        y += (dy / d) * shove;
        size = BASE * (1 + (SWELL - 1) * f);
      }
      ctx.font = `${size}px ${fonts.mono}`;
      ctx.fillStyle =
        f > 0.72 ? pal.accent : f > 0.3 ? pal.ink : pal.ink55;
      ctx.globalAlpha = clamp(0.45 + f * 0.55, 0.45, 1);
      ctx.fillText(c.ch, x, y);
    }
    ctx.globalAlpha = 1;
  };

  stage.onResize((nw, nh) => {
    w = nw;
    h = nh;
    build();
    // a frozen bulge sitting off-centre, so the still frame still shows the lens.
    if (reduced) render(w * 0.5, h * 0.42);
  });

  if (reduced) {
    return () => {
      ptr.detach();
      stage.destroy();
    };
  }

  const stop = startLoop(() => {
    // rest the lens at the centre until the pointer engages, then track it.
    const lx = ptr.p.active ? ptr.p.x : w / 2;
    const ly = ptr.p.active ? ptr.p.y : h / 2;
    render(lx, ly);
  }, false);

  return () => {
    stop();
    ptr.detach();
    stage.destroy();
  };
};

export default mount;
