/* perceptron — a single Rosenblatt perceptron, hand-rolled (no library). it
   learns ONE straight line to separate two groups of dots by the classic 1958
   rule: for every dot on the wrong side, nudge the line toward fixing it.

   iteration 43 (P4) — smooth + honest about failure:
   • the drawn line EASES toward its target each frame, so it glides instead of
     snapping back and forth.
   • on dots a line CAN split, it converges, says "separated ✓", and stops.
   • on dots a line CANNOT split (overlapping groups), no line ever works — so
     instead of thrashing forever it settles on its best attempt and says
     plainly: "no clean separation possible — disqualified".

   left-click drops a class-0 dot, shift- / right-click drops a class-1 dot.
   reduced motion solves it in one bounded burst and draws the final line. */
import {
  type Sketch,
  setupCanvas,
  readPalette,
  readFonts,
  startLoop,
  clamp,
  lerp,
  mulberry32,
  nextSeed,
  TAU,
} from "../_shared/util";

const LR = 0.04;
const SHADE = 44; // half-plane shading grid resolution
const MAX_PTS = 120; // P5 — hard cap on dots (oldest evicted; no unbounded growth)
const PASS_BUDGET = 240; // P4 — passes before we're allowed to judge "can't separate"
const STALL_PASSES = 80; // P4 — no improvement for this many passes ⇒ disqualified
const EASE = 0.12; // P4 — how fast the drawn line glides toward its target

type Status = "training" | "separated" | "stuck";

const mount: Sketch = (container, { reduced }) => {
  const stage = setupCanvas(container);
  const pal = readPalette();
  const fonts = readFonts();
  const { ctx } = stage;
  let w = 1;
  let h = 1;
  const rand = mulberry32(nextSeed());

  let pts: { x: number; y: number; c: number }[] = [];
  // the perceptron's real (trained) line …
  let w0 = rand() - 0.5;
  let w1 = rand() - 0.5;
  let b = 0;
  // … and the displayed line, eased toward the target each frame (smooth)
  let dw0 = w0;
  let dw1 = w1;
  let db = b;
  let passes = 0;
  let cursor = 0;
  let misses = 0;
  let best = Infinity; // fewest misclassified ever seen
  let bestAt = 0; // the pass it was seen on
  let bestW: [number, number, number] = [w0, w1, b];
  let status: Status = "training";

  const resetLearning = (fresh: boolean) => {
    if (fresh) {
      w0 = rand() - 0.5;
      w1 = rand() - 0.5;
      b = 0;
    }
    passes = 0;
    cursor = 0;
    best = Infinity;
    bestAt = 0;
    bestW = [w0, w1, b];
    status = "training";
  };

  const seed = () => {
    pts = [];
    // two roughly linearly-separable gaussian blobs (the default: separable)
    const blob = (cx: number, cy: number, c: number, n: number) => {
      for (let i = 0; i < n; i++)
        pts.push({
          x: clamp(cx + (rand() + rand() + rand() - 1.5) * 0.3, -0.98, 0.98),
          y: clamp(cy + (rand() + rand() + rand() - 1.5) * 0.3, -0.98, 0.98),
          c,
        });
    };
    blob(-0.45, -0.35, 0, 20);
    blob(0.45, 0.4, 1, 20);
    resetLearning(true);
  };

  const predict = (W0: number, W1: number, B: number, x: number, y: number) =>
    W0 * x + W1 * y + B > 0 ? 1 : 0;
  const missCount = (W0: number, W1: number, B: number) => {
    let m = 0;
    for (const p of pts) if (predict(W0, W1, B, p.x, p.y) !== p.c) m++;
    return m;
  };

  const trainPass = () => {
    if (!pts.length || status !== "training") {
      misses = pts.length ? missCount(...bestW) : 0;
      return;
    }
    // one online sweep over a handful of dots
    const k = Math.min(pts.length, 8);
    for (let i = 0; i < k; i++) {
      const p = pts[cursor % pts.length];
      cursor++;
      const err = p.c - predict(w0, w1, b, p.x, p.y);
      if (err !== 0) {
        w0 += LR * err * p.x;
        w1 += LR * err * p.y;
        b += LR * err;
      }
    }
    misses = missCount(w0, w1, b);
    passes++;
    if (misses < best) {
      best = misses;
      bestAt = passes;
      bestW = [w0, w1, b];
    }
    if (misses === 0) {
      status = "separated";
      bestW = [w0, w1, b];
    } else if (passes > PASS_BUDGET && passes - bestAt > STALL_PASSES) {
      // long search, no improvement ⇒ not linearly separable: settle on the best
      status = "stuck";
      [w0, w1, b] = bestW;
    }
  };

  const targetW = (): [number, number, number] =>
    status === "training" ? [w0, w1, b] : bestW;

  const PX = (x: number) => ((x + 1) / 2) * w;
  const PY = (y: number) => (1 - (y + 1) / 2) * h;

  const render = () => {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);
    const failed = status === "stuck";
    // faint half-plane shading (class-1 side), via the DISPLAYED line
    const cw = w / SHADE;
    const chh = h / SHADE;
    ctx.fillStyle = failed ? pal.ink : pal.accent;
    ctx.globalAlpha = failed ? 0.05 : 0.08;
    for (let gy = 0; gy < SHADE; gy++)
      for (let gx = 0; gx < SHADE; gx++) {
        const x = ((gx + 0.5) / SHADE) * 2 - 1;
        const y = 1 - ((gy + 0.5) / SHADE) * 2;
        if (dw0 * x + dw1 * y + db > 0) ctx.fillRect(gx * cw, gy * chh, cw + 1, chh + 1);
      }
    ctx.globalAlpha = 1;

    // the decision line (greyed out when it gave up)
    ctx.strokeStyle = failed ? pal.ink55 : pal.accent;
    ctx.lineWidth = 2.4;
    ctx.setLineDash(failed ? [6, 6] : []);
    ctx.beginPath();
    if (Math.abs(dw1) > Math.abs(dw0)) {
      const yAt = (x: number) => -(dw0 * x + db) / (dw1 || 1e-6);
      ctx.moveTo(PX(-1), PY(clamp(yAt(-1), -4, 4)));
      ctx.lineTo(PX(1), PY(clamp(yAt(1), -4, 4)));
    } else {
      const xAt = (y: number) => -(dw1 * y + db) / (dw0 || 1e-6);
      ctx.moveTo(PX(clamp(xAt(-1), -4, 4)), PY(-1));
      ctx.lineTo(PX(clamp(xAt(1), -4, 4)), PY(1));
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // dots (class 0 = ink dot, class 1 = accent ring); ring the wrong-side ones
    const [tw0, tw1, tb] = targetW();
    for (const p of pts) {
      const px = PX(p.x);
      const py = PY(p.y);
      const wrong = predict(tw0, tw1, tb, p.x, p.y) !== p.c;
      ctx.beginPath();
      ctx.arc(px, py, 3.4, 0, TAU);
      if (p.c === 0) {
        ctx.fillStyle = pal.ink;
        ctx.fill();
      } else {
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
      if (wrong) {
        ctx.strokeStyle = failed ? pal.ink : pal.ink55;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(px, py, 6.5, 0, TAU);
        ctx.stroke();
      }
    }

    // readout — plain words about what's happening
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    const big = `${Math.max(11, Math.min(w, h) * 0.032)}px ${fonts.mono}`;
    ctx.font = big;
    if (status === "separated") {
      ctx.fillStyle = pal.inkMuted;
      ctx.fillText("separated ✓ — one line splits them", 12, 12);
    } else if (status === "stuck") {
      ctx.fillStyle = pal.ink;
      ctx.fillText("no clean separation possible — disqualified", 12, 12);
      ctx.fillStyle = pal.ink55;
      ctx.font = `${Math.max(10, Math.min(w, h) * 0.026)}px ${fonts.mono}`;
      ctx.fillText(`a straight line can't split these — best it managed: ${best}/${pts.length} wrong`, 12, 12 + Math.max(16, Math.min(w, h) * 0.04));
    } else {
      ctx.fillStyle = pal.inkMuted;
      ctx.fillText(`searching… ${misses}/${pts.length} on the wrong side`, 12, 12);
    }

    ctx.fillStyle = pal.ink55;
    ctx.textBaseline = "bottom";
    ctx.font = `${Math.max(10, Math.min(w, h) * 0.026)}px ${fonts.mono}`;
    ctx.fillText("click: class 0   ·   shift-click: class 1", 12, h - 12);
  };

  const ease = () => {
    const [t0, t1, tb] = targetW();
    dw0 = lerp(dw0, t0, EASE);
    dw1 = lerp(dw1, t1, EASE);
    db = lerp(db, tb, EASE);
  };

  seed();
  stage.onResize((nw, nh) => {
    w = nw;
    h = nh;
    render();
  });

  const addPoint = (e: PointerEvent) => {
    const r = container.getBoundingClientRect();
    const x = ((e.clientX - r.left) / w) * 2 - 1;
    const y = 1 - ((e.clientY - r.top) / h) * 2;
    const c = e.shiftKey || e.button === 2 ? 1 : 0;
    if (pts.length >= MAX_PTS) pts.shift(); // P5 — evict oldest, never grow past the cap
    pts.push({ x: clamp(x, -1, 1), y: clamp(y, -1, 1), c });
    resetLearning(false); // resume the search with the new dot in play
  };

  const burst = () => {
    for (let i = 0; i < 600 && status === "training"; i++) trainPass();
    const [t0, t1, tb] = targetW();
    dw0 = t0;
    dw1 = t1;
    db = tb;
    render();
  };

  const onDown = (e: PointerEvent) => {
    addPoint(e);
    if (reduced) burst();
  };
  container.addEventListener("pointerdown", onDown);
  const onMenu = (e: Event) => e.preventDefault();
  container.addEventListener("contextmenu", onMenu);

  if (reduced) {
    burst();
    return () => {
      container.removeEventListener("pointerdown", onDown);
      container.removeEventListener("contextmenu", onMenu);
      stage.destroy();
    };
  }

  const stop = startLoop(() => {
    if (status === "training") trainPass();
    ease();
    render();
  }, false);

  return () => {
    stop();
    container.removeEventListener("pointerdown", onDown);
    container.removeEventListener("contextmenu", onMenu);
    stage.destroy();
  };
};

export default mount;
