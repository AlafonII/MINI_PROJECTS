/* ascii torus — the classic spinning donut, computed from surface luminance
   and rendered as monospace glyphs (a z-buffer per character cell). */
import {
  type Sketch,
  setupCanvas,
  startLoop,
  readPalette,
  readFonts,
} from "../_shared/util";

const RAMP = ".,-~:;=!*#$@";
// hard ceilings on the glyph grid so a giant canvas can't allocate / iterate
// millions of cells (render + z-buffer are O(cols*rows)). Only bite at extreme
// sizes; at normal sizes cols/rows stay well under these.
const MAX_COLS = 220;
const MAX_ROWS = 160;

const mount: Sketch = (container, { reduced }) => {
  const stage = setupCanvas(container);
  const pal = readPalette();
  const fonts = readFonts();
  const { ctx } = stage;
  let w = 1;
  let h = 1;
  let cs = 12;
  let cols = 1;
  let rows = 1;
  let K1 = 30;
  let zbuf = new Float32Array(1);
  let cbuf = new Int8Array(1);

  stage.onResize((nw, nh) => {
    w = nw;
    h = nh;
    cs = Math.max(8, Math.min(15, Math.round(Math.min(w, h) / 42)));
    cols = Math.max(1, Math.min(MAX_COLS, Math.floor(w / cs)));
    rows = Math.max(1, Math.min(MAX_ROWS, Math.floor(h / cs)));
    K1 = (cols * 5 * 3) / (8 * 3); // R1+R2 = 3
    zbuf = new Float32Array(cols * rows);
    cbuf = new Int8Array(cols * rows);
  });

  const render = (A: number, B: number) => {
    zbuf.fill(0);
    cbuf.fill(-1);
    const cA = Math.cos(A);
    const sA = Math.sin(A);
    const cB = Math.cos(B);
    const sB = Math.sin(B);
    for (let th = 0; th < 6.283; th += 0.07) {
      const ct = Math.cos(th);
      const st = Math.sin(th);
      for (let ph = 0; ph < 6.283; ph += 0.02) {
        const cp = Math.cos(ph);
        const sp = Math.sin(ph);
        const ox = 2 + ct; // R2=2, R1=1
        const x3 = ox * cp;
        const y3 = ox * sp;
        const z3 = st;
        // rotate around the x-axis by A, then around the z-axis by B
        const px = x3;
        const py = y3 * cA - z3 * sA;
        const pz = y3 * sA + z3 * cA;
        const rx = px * cB - py * sB;
        const ry = px * sB + py * cB;
        const ooz = 1 / (pz + 5); // K2 = 5
        const sxp = Math.floor(cols / 2 + K1 * ooz * rx);
        const syp = Math.floor(rows / 2 - (K1 * 0.5) * ooz * ry);
        if (sxp < 0 || sxp >= cols || syp < 0 || syp >= rows) continue;
        // luminance from the surface normal · light(0,1,-1)
        const ny = ct * sp * cA - st * sA;
        const nz = ct * sp * sA + st * cA;
        const lum = (ny - nz) * 0.7071;
        const idx = sxp + syp * cols;
        if (ooz > zbuf[idx]) {
          zbuf[idx] = ooz;
          const li = Math.max(0, Math.min(RAMP.length - 1, Math.floor(lum * (RAMP.length - 1)) + 2));
          cbuf[idx] = li;
        }
      }
    }
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);
    ctx.font = `${cs}px ${fonts.mono}`;
    ctx.textBaseline = "top";
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const li = cbuf[c + r * cols];
        if (li < 0) continue;
        ctx.fillStyle = li >= RAMP.length - 3 ? pal.accent : li <= 2 ? pal.ink35 : pal.ink;
        ctx.fillText(RAMP[li], c * cs, r * cs);
      }
    }
  };

  if (reduced) {
    // redraw the static frame after every resize (incl. the ResizeObserver's
    // initial fire, which would otherwise leave the recomputed grid blank)
    stage.onResize(() => render(0.7, 1.3));
    return () => stage.destroy();
  }

  const stop = startLoop((t) => {
    render(t * 0.9, t * 0.55);
  }, false);

  return () => {
    stop();
    stage.destroy();
  };
};

export default mount;
