/* letter magnet — a lattice of mono letters at rest. the cursor is a magnet:
   letters within its radius get shoved away like iron filings, then spring
   back to their slot when it leaves. drag it around to push the field. */
import {
  type Sketch,
  setupCanvas,
  startLoop,
  readPalette,
  readFonts,
  trackPointer,
  mulberry32,
  nextSeed,
} from "../_shared/util";

interface L {
  rx: number; // rest position
  ry: number;
  x: number; // live position
  y: number;
  vx: number;
  vy: number;
  ch: string;
}

const CELL = 30; // lattice spacing (px)
const FONT_PX = 17;
const MAX_LETTERS = 700; // hard safety cap on the field size
const R = 110; // magnet radius (px)
const FORCE = 1400; // repulsion strength
const K = 0.06; // spring stiffness toward rest
const DAMP = 0.82; // velocity damping per frame
const GLYPHS = "axln";

const mount: Sketch = (container, { reduced }) => {
  const stage = setupCanvas(container);
  const pal = readPalette();
  const fonts = readFonts();
  const { ctx } = stage;
  const ptr = trackPointer(container);
  let w = 1;
  let h = 1;
  let cells: L[] = [];

  const build = () => {
    const cols = Math.max(1, Math.floor(w / CELL));
    const rows = Math.max(1, Math.floor(h / CELL));
    // centre the lattice in the box
    const offX = (w - (cols - 1) * CELL) / 2;
    const offY = (h - (rows - 1) * CELL) / 2;
    const rand = mulberry32(nextSeed());
    cells = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (cells.length >= MAX_LETTERS) break;
        const rx = offX + c * CELL;
        const ry = offY + r * CELL;
        cells.push({
          rx,
          ry,
          x: rx,
          y: ry,
          vx: 0,
          vy: 0,
          ch: GLYPHS[(rand() * GLYPHS.length) | 0],
        });
      }
    }
  };

  const clear = () => {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);
  };

  // draw every letter at its current live position; tint the ones the magnet
  // is actively shoving so the force field reads.
  const draw = () => {
    clear();
    ctx.font = `${FONT_PX}px ${fonts.mono}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const l of cells) {
      const dx = l.x - l.rx;
      const dy = l.y - l.ry;
      const disp = Math.hypot(dx, dy);
      ctx.fillStyle = disp > 14 ? pal.accent : disp > 4 ? pal.ink : pal.ink35;
      ctx.fillText(l.ch, l.x, l.y);
    }
  };

  stage.onResize((nw, nh) => {
    w = nw;
    h = nh;
    build();
    if (reduced) draw(); // single static frame, redrawn after every resize
  });

  if (reduced) {
    return () => {
      ptr.detach();
      stage.destroy();
    };
  }

  const stop = startLoop(() => {
    const px = ptr.p.x;
    const py = ptr.p.y;
    const on = ptr.p.active;
    for (const l of cells) {
      // spring pull toward the rest slot
      let ax = (l.rx - l.x) * K;
      let ay = (l.ry - l.y) * K;
      // magnet repulsion: push away, falling off to zero at the radius edge
      if (on) {
        const dx = l.x - px;
        const dy = l.y - py;
        const d2 = dx * dx + dy * dy;
        if (d2 < R * R) {
          const d = Math.sqrt(d2) || 0.001;
          const fall = 1 - d / R;
          const f = (FORCE * fall * fall) / d2;
          ax += dx * f;
          ay += dy * f;
        }
      }
      l.vx = (l.vx + ax) * DAMP;
      l.vy = (l.vy + ay) * DAMP;
      l.x += l.vx;
      l.y += l.vy;
    }
    draw();
  }, false);

  return () => {
    stop();
    ptr.detach();
    stage.destroy();
  };
};

export default mount;
