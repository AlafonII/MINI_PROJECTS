/* reaction-diffusion — the Gray-Scott model on a coarse grid, rendered as an
   ASCII density field. two virtual "chemicals" diffuse and react (a feed rate
   adds one, a kill rate removes the other); the balance grows the spots,
   stripes and coral-like fronts that Alan Turing predicted as the basis of
   natural patterns. pure typed arrays + a Laplacian stencil, no libraries.

   move the cursor to inject chemical and grow new pattern; click to cycle the
   feed/kill preset and reseed. reduced motion runs a fixed number of steps from
   a seeded blob and paints one frame. (iteration 42, P3) */
import { type Sketch, setupCanvas, readPalette, readFonts, clamp } from "../_shared/util";

const CELL = 9; // px per sim cell + per glyph
// hard ceilings on the sim grid — step() runs the Gray-Scott stencil over the
// whole grid STEPS_PER_FRAME times per frame (O(gw*gh*8)), so a huge canvas
// must not balloon the cell count. Only bites at extreme sizes.
const MAX_GW = 200;
const MAX_GH = 150;
const RAMP = " .:-=+*#%@";
const DU = 0.16;
const DV = 0.08;
const STEPS_PER_FRAME = 8;

// feed (F) / kill (k) presets — each grows a different Turing pattern
const PRESETS: { name: string; F: number; k: number }[] = [
  { name: "coral", F: 0.0545, k: 0.062 },
  { name: "mitosis", F: 0.0367, k: 0.0649 },
  { name: "spots", F: 0.03, k: 0.062 },
  { name: "maze", F: 0.029, k: 0.057 },
];

const mount: Sketch = (container, { reduced }) => {
  const stage = setupCanvas(container);
  const pal = readPalette();
  const fonts = readFonts();
  const { ctx } = stage;
  let w = 1;
  let h = 1;
  let gw = 1;
  let gh = 1;
  let U = new Float32Array(1);
  let V = new Float32Array(1);
  let U2 = new Float32Array(1);
  let V2 = new Float32Array(1);
  let preset = 0;

  const idx = (x: number, y: number) => y * gw + x;

  const seed = () => {
    U.fill(1);
    V.fill(0);
    // a few seed blobs of chemical V near the centre
    const blobs = 3 + Math.floor(Math.random() * 3);
    for (let bI = 0; bI < blobs; bI++) {
      const bx = Math.floor(gw * (0.3 + Math.random() * 0.4));
      const by = Math.floor(gh * (0.3 + Math.random() * 0.4));
      const r = 2 + Math.floor(Math.random() * 3);
      for (let y = -r; y <= r; y++)
        for (let x = -r; x <= r; x++) {
          const gx = bx + x;
          const gy = by + y;
          if (gx > 0 && gx < gw - 1 && gy > 0 && gy < gh - 1 && x * x + y * y <= r * r)
            V[idx(gx, gy)] = 1;
        }
    }
  };

  const alloc = () => {
    gw = Math.max(8, Math.min(MAX_GW, Math.ceil(w / CELL)));
    gh = Math.max(8, Math.min(MAX_GH, Math.ceil(h / CELL)));
    U = new Float32Array(gw * gh);
    V = new Float32Array(gw * gh);
    U2 = new Float32Array(gw * gh);
    V2 = new Float32Array(gw * gh);
    seed();
  };

  const step = () => {
    const { F, k } = PRESETS[preset];
    for (let y = 1; y < gh - 1; y++)
      for (let x = 1; x < gw - 1; x++) {
        const i = idx(x, y);
        const u = U[i];
        const v = V[i];
        // 3×3 Laplacian (orthogonal 0.2, diagonal 0.05, centre −1)
        const lapU =
          U[i - 1] * 0.2 +
          U[i + 1] * 0.2 +
          U[i - gw] * 0.2 +
          U[i + gw] * 0.2 +
          U[i - gw - 1] * 0.05 +
          U[i - gw + 1] * 0.05 +
          U[i + gw - 1] * 0.05 +
          U[i + gw + 1] * 0.05 -
          u;
        const lapV =
          V[i - 1] * 0.2 +
          V[i + 1] * 0.2 +
          V[i - gw] * 0.2 +
          V[i + gw] * 0.2 +
          V[i - gw - 1] * 0.05 +
          V[i - gw + 1] * 0.05 +
          V[i + gw - 1] * 0.05 +
          V[i + gw + 1] * 0.05 -
          v;
        const uvv = u * v * v;
        U2[i] = clamp(u + (DU * lapU - uvv + F * (1 - u)), 0, 1);
        V2[i] = clamp(v + (DV * lapV + uvv - (F + k) * v), 0, 1);
      }
    [U, U2] = [U2, U];
    [V, V2] = [V2, V];
  };

  const render = () => {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.font = `${CELL}px ${fonts.mono}`;
    for (let y = 0; y < gh; y++)
      for (let x = 0; x < gw; x++) {
        const v = V[idx(x, y)];
        if (v < 0.04) continue;
        const r = Math.min(RAMP.length - 1, Math.floor(v * RAMP.length));
        // strong fronts tinted accent, the rest ink
        ctx.fillStyle = v > 0.5 ? pal.accent : v > 0.28 ? pal.ink : pal.ink55;
        ctx.fillText(RAMP[r], x * CELL, y * CELL);
      }
    // label
    ctx.fillStyle = pal.inkMuted;
    ctx.textBaseline = "bottom";
    ctx.font = `${Math.max(10, Math.min(w, h) * 0.026)}px ${fonts.mono}`;
    ctx.fillText(`gray-scott · ${PRESETS[preset].name}`, 12, h - 12);
  };

  const inject = (cx: number, cy: number) => {
    const gx = Math.floor((cx / w) * gw);
    const gy = Math.floor((cy / h) * gh);
    const r = 2;
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++) {
        const ix = gx + x;
        const iy = gy + y;
        if (ix > 0 && ix < gw - 1 && iy > 0 && iy < gh - 1) V[idx(ix, iy)] = 1;
      }
  };

  stage.onResize((nw, nh) => {
    w = nw;
    h = nh;
    alloc();
    if (reduced) {
      for (let i = 0; i < 600; i++) step();
    }
    render();
  });

  const onMove = (e: PointerEvent) => {
    if (reduced) return;
    const r = container.getBoundingClientRect();
    inject(e.clientX - r.left, e.clientY - r.top);
  };
  const onDown = (e: PointerEvent) => {
    preset = (preset + 1) % PRESETS.length;
    seed();
    if (reduced) {
      for (let i = 0; i < 600; i++) step();
      render();
    }
    onMove(e);
  };
  container.addEventListener("pointermove", onMove);
  container.addEventListener("pointerdown", onDown);

  if (reduced) {
    return () => {
      container.removeEventListener("pointermove", onMove);
      container.removeEventListener("pointerdown", onDown);
      stage.destroy();
    };
  }

  let raf = 0;
  const loop = () => {
    for (let i = 0; i < STEPS_PER_FRAME; i++) step();
    render();
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  return () => {
    cancelAnimationFrame(raf);
    container.removeEventListener("pointermove", onMove);
    container.removeEventListener("pointerdown", onDown);
    stage.destroy();
  };
};

export default mount;
