/* game of life — conway's cellular automaton on a toroidal grid. drag to
   paint living cells into the soup; newborns flash in the accent for a
   generation before settling to ink. */
import {
  type Sketch,
  setupCanvas,
  startLoop,
  readPalette,
} from "../_shared/util";

const STEP = 0.09; // seconds between generations
// hard ceilings on the grid — step() is O(cols*rows*9) per generation, so a
// huge canvas must not explode the cell count. Only clamp at extreme sizes.
const MAX_COLS = 200;
const MAX_ROWS = 150;

const mount: Sketch = (container, { reduced }) => {
  const stage = setupCanvas(container);
  const pal = readPalette();
  const { ctx } = stage;
  let w = 1;
  let h = 1;
  let cp = 10;
  let cols = 1;
  let rows = 1;
  let cur = new Uint8Array(1);
  let nxt = new Uint8Array(1);
  let age = new Uint8Array(1);

  const idx = (c: number, r: number) =>
    ((c + cols) % cols) + ((r + rows) % rows) * cols;

  const seed = () => {
    for (let i = 0; i < cur.length; i++) {
      cur[i] = Math.random() < 0.16 ? 1 : 0;
      age[i] = cur[i];
    }
  };
  const build = () => {
    cp = Math.max(7, Math.min(14, Math.round(Math.min(w, h) / 52)));
    cols = Math.max(1, Math.min(MAX_COLS, Math.floor(w / cp)));
    rows = Math.max(1, Math.min(MAX_ROWS, Math.floor(h / cp)));
    cur = new Uint8Array(cols * rows);
    nxt = new Uint8Array(cols * rows);
    age = new Uint8Array(cols * rows);
    seed();
  };

  const step = () => {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        let n = 0;
        for (let dr = -1; dr <= 1; dr++)
          for (let dc = -1; dc <= 1; dc++)
            if (dc || dr) n += cur[idx(c + dc, r + dr)];
        const i = c + r * cols;
        nxt[i] = cur[i] ? (n === 2 || n === 3 ? 1 : 0) : n === 3 ? 1 : 0;
      }
    }
    const t = cur;
    cur = nxt;
    nxt = t;
    for (let i = 0; i < cur.length; i++) age[i] = cur[i] ? Math.min(255, age[i] + 1) : 0;
  };

  const render = () => {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);
    const s = Math.max(2, cp - 1);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = c + r * cols;
        if (!cur[i]) continue;
        ctx.fillStyle = age[i] <= 1 ? pal.accent : age[i] < 5 ? pal.ink : pal.inkMuted;
        ctx.fillRect(c * cp, r * cp, s, s);
      }
    }
  };

  stage.onResize((nw, nh) => {
    w = nw;
    h = nh;
    build();
    render();
  });

  let drawing = false;
  const paint = (e: PointerEvent) => {
    const r = container.getBoundingClientRect();
    const c = Math.floor((e.clientX - r.left) / cp);
    const rr = Math.floor((e.clientY - r.top) / cp);
    if (c >= 0 && c < cols && rr >= 0 && rr < rows) {
      const i = idx(c, rr);
      cur[i] = 1;
      age[i] = 1;
      if (reduced) render();
    }
  };
  const down = (e: PointerEvent) => {
    drawing = true;
    paint(e);
  };
  const move = (e: PointerEvent) => {
    if (drawing) paint(e);
  };
  const up = () => {
    drawing = false;
  };
  container.addEventListener("pointerdown", down);
  container.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);

  const teardown = () => {
    container.removeEventListener("pointerdown", down);
    container.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    stage.destroy();
  };

  if (reduced) {
    return teardown;
  }

  let last = 0;
  const stop = startLoop((t) => {
    if (t - last >= STEP) {
      last = t;
      step();
    }
    render();
  }, false);

  return () => {
    stop();
    teardown();
  };
};

export default mount;
