/* gradient descent — linear regression fitted by descent, not closed form.
   each frame nudges the slope + intercept down the gradient of the
   mean-squared error; the line eases onto the data and the loss readout
   flattens. click to add a point and watch it re-fit. */
import {
  type Sketch,
  setupCanvas,
  readPalette,
  readFonts,
  startLoop,
  clamp,
  mulberry32,
  nextSeed,
  TAU,
} from "../_shared/util";

const LR = 0.08;
// hard cap on points — click adds one per click, and grad()/render() are O(pts),
// so spamming clicks must not grow the array without bound. Oldest evicted.
const MAX_PTS = 300;

const mount: Sketch = (container, { reduced }) => {
  const stage = setupCanvas(container);
  const pal = readPalette();
  const fonts = readFonts();
  const { ctx } = stage;
  let w = 1;
  let h = 1;
  let pts: { x: number; y: number }[] = [];
  let m = 0;
  let b = 0.5;
  const rand = mulberry32(nextSeed());

  const seed = () => {
    pts = [];
    const tm = rand() * 1.6 - 0.8;
    const tb = 0.25 + rand() * 0.45;
    for (let i = 0; i < 26; i++) {
      const x = rand();
      pts.push({ x, y: clamp(tm * x + tb + (rand() - 0.5) * 0.18, 0.02, 0.98) });
    }
    m = 0;
    b = 0.5;
  };

  const grad = () => {
    let dm = 0;
    let db = 0;
    let loss = 0;
    const n = pts.length || 1;
    for (const p of pts) {
      const e = m * p.x + b - p.y;
      dm += 2 * e * p.x;
      db += 2 * e;
      loss += e * e;
    }
    return { dm: dm / n, db: db / n, loss: loss / n };
  };
  const stepN = (k: number) => {
    for (let i = 0; i < k; i++) {
      const g = grad();
      m -= LR * g.dm;
      b -= LR * g.db;
    }
  };

  const X = (x: number) => x * w;
  const Y = (y: number) => (1 - y) * h; // up is positive

  const render = () => {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = pal.ink18;
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
    // residuals
    ctx.strokeStyle = pal.ink18;
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    for (const p of pts) {
      ctx.moveTo(X(p.x), Y(p.y));
      ctx.lineTo(X(p.x), Y(m * p.x + b));
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
    // points
    ctx.fillStyle = pal.ink;
    for (const p of pts) {
      ctx.beginPath();
      ctx.arc(X(p.x), Y(p.y), 3, 0, TAU);
      ctx.fill();
    }
    // the fit line
    ctx.strokeStyle = pal.accent;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(X(0), Y(b));
    ctx.lineTo(X(1), Y(m + b));
    ctx.stroke();
    // readout
    const { loss } = grad();
    ctx.fillStyle = pal.inkMuted;
    ctx.textBaseline = "top";
    ctx.font = `${Math.max(11, Math.min(w, h) * 0.032)}px ${fonts.mono}`;
    ctx.fillText(
      `the line: y = ${m.toFixed(2)}x + ${b.toFixed(2)}   ·   off by ${loss.toFixed(3)}`,
      12,
      12,
    );
  };

  seed();
  stage.onResize((nw, nh) => {
    w = nw;
    h = nh;
    render();
  });

  const onDown = (e: PointerEvent) => {
    const r = container.getBoundingClientRect();
    if (pts.length >= MAX_PTS) pts.shift(); // evict oldest — never grow past the cap
    pts.push({
      x: clamp((e.clientX - r.left) / w, 0, 1),
      y: clamp(1 - (e.clientY - r.top) / h, 0, 1),
    });
    if (reduced) {
      stepN(200);
      render();
    }
  };
  container.addEventListener("pointerdown", onDown);

  if (reduced) {
    stepN(400);
    render();
    return () => {
      container.removeEventListener("pointerdown", onDown);
      stage.destroy();
    };
  }

  const stop = startLoop(() => {
    stepN(2);
    render();
  }, false);

  return () => {
    stop();
    container.removeEventListener("pointerdown", onDown);
    stage.destroy();
  };
};

export default mount;
