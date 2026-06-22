/* neural net — a small multilayer perceptron trained LIVE in the browser with
   tensorflow.js. pick a 2-D toy problem, shape the network (layers / neurons /
   activation / learning rate), and press train: the decision boundary, the loss
   curve and the weight diagram all update epoch by epoch. genuinely training —
   every epoch is a real gradient step, not a canned animation.

   tf.js is dynamically imported INSIDE mount so it never touches the initial
   bundle (its own lazy chunk, fetched only when this card opens). mount stays
   synchronous (SketchHost expects a sync cleanup) and loads tf in the
   background, drawing a status line until the backend is ready. reduced motion
   never auto-loops: it renders one static frame and trains in a single bounded
   burst when the user clicks train. (iteration 42, P3) */
import type * as TF from "@tensorflow/tfjs";
import { type Sketch, setupCanvas, readPalette, readFonts, clamp, mulberry32, nextSeed } from "../_shared/util";

type Problem = "moons" | "circles" | "xor" | "spiral";
type Activation = "relu" | "tanh" | "sigmoid";

const PROBLEMS: Problem[] = ["moons", "circles", "xor", "spiral"];
/* plain-language button labels — no bare jargon (P3). "checker" reads clearer to
   a non-coder than "xor" (the pattern is opposite corners sharing a colour). */
const PROBLEM_LABEL: Record<Problem, string> = {
  moons: "moons",
  circles: "rings",
  xor: "checker",
  spiral: "spiral",
};
/* how hard each shape is for a small net to separate — drives the plain "why" */
const PROBLEM_HARD: Record<Problem, number> = { moons: 1, circles: 2, xor: 2, spiral: 3 };
const ACTS: Activation[] = ["relu", "tanh", "sigmoid"];
const LRS = [0.003, 0.01, 0.03, 0.1, 0.3]; // log-ish presets the speed stepper cycles
const N_TRAIN = 240;
const N_TEST = 120;
const NOISE = 0.12;
const BATCH = 16;
const GRID = 40; // decision-boundary resolution (GRID×GRID predict)
const MAX_EPOCHS = 400; // hard epoch cap (secondary to the 30s wall-clock limit)
const TIME_LIMIT_MS = 30000; // P3 — training auto-stops after 30s, then scores itself
const K_STEPS = 2; // micro-batches per animation frame
const NEURON_MIN = 2; // per-layer neuron bounds for the diagram's +/- controls (P3)
const NEURON_MAX = 12;
const LAYER_MIN = 1;
const LAYER_MAX = 4;
const DEFAULT_W = 6; // width a freshly-added layer starts at
const MAX_DATAPTS = 1200; // P5 — hard ceiling on click-dropped points (oldest evicted)

const cfg = {
  problem: "moons" as Problem,
  hidden: [6, 6], // per-layer hidden widths (length = #hidden layers; each tunable)
  activation: "relu" as Activation,
  lrIndex: 2, // → LRS[2] = 0.03
};

/* ---- the toy datasets: 2-D points in [-1,1]², binary labels ---- */
function makeData(problem: Problem, n: number, rand: () => number) {
  const xs = new Float32Array(n * 2);
  const ys = new Float32Array(n);
  const g = () => (rand() + rand() + rand() - 1.5) * 0.9; // ~gaussian
  for (let i = 0; i < n; i++) {
    let x = 0;
    let y = 0;
    let label = 0;
    if (problem === "moons") {
      const upper = i % 2 === 0;
      const t = rand() * Math.PI;
      if (upper) {
        x = Math.cos(t) - 0.5;
        y = Math.sin(t) - 0.2;
        label = 0;
      } else {
        x = Math.cos(t) + 0.0;
        y = -Math.sin(t) + 0.2;
        label = 1;
      }
      x += g() * NOISE;
      y += g() * NOISE;
    } else if (problem === "circles") {
      const inner = i % 2 === 0;
      const a = rand() * Math.PI * 2;
      const r = inner ? rand() * 0.4 : 0.62 + rand() * 0.32;
      x = Math.cos(a) * r + g() * NOISE * 0.5;
      y = Math.sin(a) * r + g() * NOISE * 0.5;
      label = inner ? 0 : 1;
    } else if (problem === "xor") {
      const qx = rand() < 0.5 ? -1 : 1;
      const qy = rand() < 0.5 ? -1 : 1;
      x = qx * (0.25 + rand() * 0.45) + g() * NOISE;
      y = qy * (0.25 + rand() * 0.45) + g() * NOISE;
      label = qx * qy > 0 ? 0 : 1;
    } else {
      // spiral — two arms 180° apart
      const arm = i % 2;
      const t = (i / n) * Math.PI * 2.2 + 0.4;
      const r = 0.18 + t * 0.12;
      const a = t + arm * Math.PI;
      x = Math.cos(a) * r + g() * NOISE * 0.7;
      y = Math.sin(a) * r + g() * NOISE * 0.7;
      label = arm;
    }
    xs[i * 2] = clamp(x, -1, 1);
    xs[i * 2 + 1] = clamp(y, -1, 1);
    ys[i] = label;
  }
  return { xs, ys };
}

const mount: Sketch = (container, { reduced }) => {
  const stage = setupCanvas(container);
  const pal = readPalette();
  const fonts = readFonts();
  const { ctx } = stage;
  // the boundary heatmap endpoints, parsed ONCE (palette is read once, light
  // only) — never re-parse a hex string on the 60fps render path
  const bgRGB = hexRGB(pal.bg);
  const accRGB = hexRGB(pal.accent);
  let w = 1;
  let h = 1;

  // regions, recomputed on resize
  let barH = 0;
  let bound = { x: 0, y: 0, s: 1 }; // square decision-boundary region
  let diag = { x: 0, y: 0, w: 1, h: 1 }; // network-diagram region
  let lossR = { x: 0, y: 0, w: 1, h: 1 }; // loss strip

  /* ---- the control bar (real DOM, brand-styled in MiniProjectView.css) ---- */
  const bar = document.createElement("div");
  bar.className = "nnt__bar";
  container.appendChild(bar);
  const offs: Array<() => void> = [];

  // status line shown while tf.js loads / if it fails
  const status = document.createElement("p");
  status.className = "nnt__status mono-code lit";
  status.innerHTML = `<span class="nnt__dollar">$</span> loading tensorflow.js…`;
  container.appendChild(status);

  // the independent scorecard (P5) — a solid DOM panel, brand-styled in
  // MiniProjectView.css; hidden until a run finishes and is scored.
  const scoreEl = document.createElement("div");
  scoreEl.className = "nnt__score";
  container.appendChild(scoreEl);

  // ---- tf state (filled once the backend is ready) ----
  let tf: typeof TF | null = null;
  let model: TF.LayersModel | null = null;
  let optimizer: TF.Optimizer | null = null;
  let xsT: TF.Tensor2D | null = null;
  let ysT: TF.Tensor2D | null = null;
  let testXsT: TF.Tensor2D | null = null;
  let testYsT: TF.Tensor2D | null = null;
  let gridT: TF.Tensor2D | null = null;

  let dataPts: { x: number; y: number; c: number }[] = [];
  let seed = nextSeed();
  let running = false;
  let disposed = false;
  let epoch = 0;
  let step = 0;
  let order: number[] = [];
  let cursor = 0;
  const history: { loss: number; acc: number }[] = [];
  let kernels: { d: Float32Array | Int32Array | Uint8Array; inN: number; outN: number }[] = [];
  let curLoss = 0;
  let curAcc = 0;
  let backend = "";
  let probs: Float32Array | null = null; // GRID×GRID decision field
  let inflight = false;
  let lastPredict = 0;
  let trainStartMs = 0; // wall-clock training start (drives the 30s limit, P3)
  // the diagram's per-layer +/- hit targets, recomputed each draw (P3)
  let pmHits: { x: number; y: number; r: number; layer: number; delta: number }[] = [];

  // a tiny offscreen canvas for the upscaled boundary heatmap
  const heat = document.createElement("canvas");
  heat.width = GRID;
  heat.height = GRID;
  const hctx = heat.getContext("2d")!;

  const layersArr = () => [2, ...cfg.hidden, 1];

  /* ---- layout ---- */
  const relayout = () => {
    barH = bar.offsetHeight || 0;
    status.style.top = `${barH + 8}px`;
    const top = barH;
    const innerH = Math.max(1, h - top);
    const lossH = clamp(Math.round(innerH * 0.18), 52, 92);
    const midH = innerH - lossH;
    const stack = midH < 220 || w < 560;
    if (stack) {
      const half = midH / 2;
      const s = Math.min(half, w) * 0.96;
      bound = { x: (w - s) / 2, y: top, s };
      diag = { x: 0, y: top + half, w, h: half };
    } else {
      const bs = Math.min(midH, w * 0.54) * 0.96;
      bound = { x: 8, y: top + (midH - bs) / 2, s: bs };
      const dx = bound.x + bs + 8;
      diag = { x: dx, y: top, w: w - dx, h: midH };
    }
    lossR = { x: 0, y: top + midH, w, h: lossH };
  };

  /* ---- network diagram ---- */
  const drawDiagram = () => {
    const layers = layersArr();
    const { x, y, w: rw, h: rh } = diag;
    const padX = Math.min(34, rw * 0.12);
    const ctrlBand = clamp(rh * 0.16, 18, 30); // reserved top/bottom rows for the +/- (P3)
    const padY = ctrlBand + 4;
    const cols = layers.length;
    const colX = (i: number) => x + padX + (i * (rw - 2 * padX)) / (cols - 1);
    const maxNodes = Math.max(...layers);
    const gap = Math.min(30, (rh - 2 * padY) / Math.max(1, maxNodes - 1) || rh);
    const nodeY = (n: number, j: number) => y + rh / 2 + (j - (n - 1) / 2) * gap;
    const r = clamp(gap * 0.3, 3, 7);

    // edges first (coloured by weight sign; alpha by |w| against a running scale)
    if (kernels.length) {
      let wmax = 0.5;
      for (const k of kernels) for (let i = 0; i < k.d.length; i++) wmax = Math.max(wmax, Math.abs(k.d[i]));
      for (let L = 0; L < layers.length - 1; L++) {
        const k = kernels[L];
        if (!k) continue;
        const nIn = layers[L];
        const nOut = layers[L + 1];
        for (let a = 0; a < nIn; a++)
          for (let b = 0; b < nOut; b++) {
            const wv = k.d[a * k.outN + b] ?? 0;
            const alpha = clamp(Math.abs(wv) / wmax, 0.04, 1);
            if (alpha < 0.05) continue;
            ctx.globalAlpha = alpha;
            ctx.strokeStyle = wv >= 0 ? pal.accent : pal.ink;
            ctx.lineWidth = 0.4 + 1.6 * alpha;
            ctx.beginPath();
            ctx.moveTo(colX(L), nodeY(nIn, a));
            ctx.lineTo(colX(L + 1), nodeY(nOut, b));
            ctx.stroke();
          }
      }
      ctx.globalAlpha = 1;
    } else {
      // pre-train: a faint even web so the structure still reads
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = pal.ink18;
      ctx.lineWidth = 0.6;
      for (let L = 0; L < layers.length - 1; L++)
        for (let a = 0; a < layers[L]; a++)
          for (let b = 0; b < layers[L + 1]; b++) {
            ctx.beginPath();
            ctx.moveTo(colX(L), nodeY(layers[L], a));
            ctx.lineTo(colX(L + 1), nodeY(layers[L + 1], b));
            ctx.stroke();
          }
      ctx.globalAlpha = 1;
    }

    // nodes
    for (let L = 0; L < layers.length; L++) {
      const n = layers[L];
      for (let j = 0; j < n; j++) {
        ctx.beginPath();
        ctx.arc(colX(L), nodeY(n, j), r, 0, Math.PI * 2);
        ctx.fillStyle = pal.bg;
        ctx.fill();
        ctx.strokeStyle = pal.ink;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }
    // per-layer neuron +/- (P3): a ＋ (top band) and − (bottom band) centred on
    // each HIDDEN column — input (2 coords) + output (1) are fixed, so no controls.
    pmHits = [];
    const hitR = clamp(Math.min(padX, ctrlBand) * 0.62, 9, 13);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `${Math.round(hitR * 1.8)}px ${fonts.mono}`;
    for (let L = 1; L < layers.length - 1; L++) {
      const cxp = colX(L);
      const targets: [number, string, number][] = [
        [y + ctrlBand * 0.5, "+", +1],
        [y + rh - ctrlBand * 0.5, "–", -1],
      ];
      for (const [gy, glyph, delta] of targets) {
        ctx.beginPath();
        ctx.arc(cxp, gy, hitR, 0, Math.PI * 2);
        ctx.fillStyle = pal.ghost;
        ctx.fill();
        ctx.strokeStyle = pal.ink18;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = pal.inkMuted;
        ctx.fillText(glyph, cxp, gy + 0.5);
        pmHits.push({ x: cxp, y: gy, r: hitR, layer: L - 1, delta });
      }
    }
    // tiny layer-shape caption, tucked in the top-left reserved band (no overlap)
    ctx.fillStyle = pal.ink35;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = `${Math.max(8, rh * 0.034)}px ${fonts.mono}`;
    ctx.fillText(layers.join("-"), x + 2, y + ctrlBand * 0.5);
  };

  /* ---- decision boundary + points ---- */
  const drawBoundary = () => {
    const { x, y, s } = bound;
    if (probs) {
      // heatmap: bg → accent across the 0.5 contour, upscaled with one drawImage
      const img = hctx.createImageData(GRID, GRID);
      const bg = bgRGB;
      const ac = accRGB;
      for (let i = 0; i < GRID * GRID; i++) {
        const p = probs[i];
        const t = Math.min(1, smooth(0.5 - 0.2, 0.5 + 0.2, p) * 0.62);
        img.data[i * 4] = bg.r + (ac.r - bg.r) * t;
        img.data[i * 4 + 1] = bg.g + (ac.g - bg.g) * t;
        img.data[i * 4 + 2] = bg.b + (ac.b - bg.b) * t;
        img.data[i * 4 + 3] = 255;
      }
      hctx.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(heat, 0, 0, GRID, GRID, x, y, s, s);
    } else {
      ctx.fillStyle = pal.bg;
      ctx.fillRect(x, y, s, s);
    }
    // points (class 0 = ink dot, class 1 = accent ring)
    const PX = (vx: number) => x + ((vx + 1) / 2) * s;
    const PY = (vy: number) => y + ((1 - (vy + 1) / 2)) * s;
    for (const p of dataPts) {
      ctx.beginPath();
      ctx.arc(PX(p.x), PY(p.y), 3, 0, Math.PI * 2);
      if (p.c === 0) {
        ctx.fillStyle = pal.ink;
        ctx.fill();
      } else {
        ctx.strokeStyle = pal.accent;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
    ctx.strokeStyle = pal.ink18;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);
    // readout top-left
    ctx.fillStyle = pal.inkMuted;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.font = `${Math.max(10, s * 0.04)}px ${fonts.mono}`;
    const ep = String(epoch).padStart(3, "0");
    let line = `round ${ep} · error ${curLoss.toFixed(2)} · ${Math.round(curAcc * 100)}% correct`;
    if (running) {
      const left = Math.max(0, Math.ceil((TIME_LIMIT_MS - (performance.now() - trainStartMs)) / 1000));
      line += `  ·  ${left}s left`;
    }
    ctx.fillText(line, x + 8, y + 8);
  };

  /* ---- loss / accuracy strip ---- */
  const drawLoss = () => {
    const { x, y, w: rw, h: rh } = lossR;
    ctx.strokeStyle = pal.ink18;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, rw - 1, rh - 1);
    const padL = 52;
    const plotX = x + padL;
    const plotW = rw - padL - 64;
    if (history.length > 1) {
      let maxLoss = 0.01;
      for (const hh of history) maxLoss = Math.max(maxLoss, hh.loss);
      const PX = (i: number) => plotX + (i / (history.length - 1)) * plotW;
      // loss (ink)
      ctx.strokeStyle = pal.ink;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      history.forEach((hh, i) => {
        const py = y + rh - 6 - (hh.loss / maxLoss) * (rh - 12);
        i ? ctx.lineTo(PX(i), py) : ctx.moveTo(PX(i), py);
      });
      ctx.stroke();
      // acc (accent)
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 1;
      ctx.beginPath();
      history.forEach((hh, i) => {
        const py = y + rh - 6 - hh.acc * (rh - 12);
        i ? ctx.lineTo(PX(i), py) : ctx.moveTo(PX(i), py);
      });
      ctx.stroke();
    }
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.font = `${Math.max(9, rh * 0.16)}px ${fonts.mono}`;
    ctx.fillStyle = pal.ink;
    ctx.fillText("error", x + 8, y + rh * 0.36);
    ctx.fillStyle = pal.accent;
    ctx.fillText("correct", x + 8, y + rh * 0.66);
    ctx.textAlign = "right";
    ctx.fillStyle = pal.inkMuted;
    ctx.fillText(`${curLoss.toFixed(2)} · ${Math.round(curAcc * 100)}%`, x + rw - 8, y + rh / 2);
  };

  const render = () => {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);
    drawBoundary();
    drawDiagram();
    drawLoss();
  };

  /* ---- helpers ---- */
  function smooth(e0: number, e1: number, x: number) {
    const t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function hexRGB(s: string) {
    const c = document.createElement("canvas").getContext("2d")!;
    c.fillStyle = s;
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(c.fillStyle);
    return m
      ? { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) }
      : { r: 250, g: 252, b: 253 };
  }

  /* ---- score the finished run out of 100, EFFICIENCY-AWARE (P5) ----
     accuracy is the base, but the architecture is judged too: a correct answer
     reached with a bloated network scores LOWER than the same answer from a
     lean one. 100 is reserved for a (near-)perfect prediction on a RIGHT-SIZED
     network, so it's genuinely hard to get. there's always a short plain "why",
     including when the prediction is perfect but the network is wasteful. */
  function computeVerdict(): { score: number; text: string; sub: string } {
    const acc = clamp(curAcc, 0, 1);
    const depth = cfg.hidden.length;
    const total = cfg.hidden.reduce((a, b) => a + b, 0);
    const hard = PROBLEM_HARD[cfg.problem]; // 1 easy … 3 hard
    const lr = LRS[cfg.lrIndex];
    const shape = PROBLEM_LABEL[cfg.problem];

    // what this shape actually NEEDS — a rough minimal budget (neurons / layers)
    const idealN = hard === 1 ? 6 : hard === 2 ? 10 : 18;
    const idealL = hard === 1 ? 1 : 2;
    // "waste" = how far OVER budget you went (excess only; under budget is free)
    const sizeRatio = total / idealN;
    const depthRatio = depth / idealL;
    const waste = Math.max(0, sizeRatio - 1) + 0.6 * Math.max(0, depthRatio - 1);
    // efficiency multiplier: 1.0 when right-sized, decaying smoothly with waste
    const eff = 1 / (1 + 0.5 * waste); // waste 0→1.0, 1→0.67, 3→0.40, 8→0.20
    // accuracy dominates; efficiency modulates the top half of the score so a
    // perfect-but-bloated net lands ~50–75, never a clean 100.
    const score = Math.round(acc * 100 * (0.5 + 0.5 * eff));

    const wasteful = waste >= 0.9; // notably over-built for this shape
    const veryWasteful = waste >= 2.5;
    const undersized = sizeRatio < 0.8 || depthRatio < 1;
    // was the error still dropping when it stopped? (just needed more time)
    let improving = false;
    if (history.length > 8)
      improving = history[history.length - 1].loss < history[history.length - 9].loss - 0.02;

    let text: string;
    if (acc >= 0.9) {
      if (veryWasteful)
        text = `great prediction — but you used far more layers and neurons than the ${shape} shape needs. the same result on a smaller network would score higher.`;
      else if (wasteful)
        text = "great prediction — though a leaner network would do the same job here and score better.";
      else text = "nailed it — a clean, right-sized network for this shape. that's the top score.";
    } else if (acc >= 0.75) {
      if (improving)
        text = "almost — it was still improving when the 30 seconds ran out. press train again to finish it off.";
      else if (undersized && hard >= 2)
        text = `close — the ${shape} shape is twisty and this network is a little small. add a few neurons and try again.`;
      else if (wasteful)
        text = "close, and the network is already big — try another round, or trim it and retrain.";
      else text = "close — a few points on the wrong side. another round usually clinches it.";
    } else if (lr >= 0.3) {
      text = "the learning speed is high, so it keeps overshooting and bouncing around. turn it down a notch.";
    } else if (lr <= 0.003 && improving) {
      text = "the learning speed is tiny, so it barely moved in 30 seconds. raise it, then train again.";
    } else if (hard >= 3 && undersized) {
      text = "the spiral is genuinely hard — it needs more brain. add neurons and another layer, then train again.";
    } else if (hard >= 2 && undersized) {
      text = `the ${shape} shape is tricky and this network is small — give it more neurons, or another layer.`;
    } else if (veryWasteful) {
      text = "that's a lot of network for this shape, and big networks are harder to train. try fewer layers.";
    } else {
      text = "it couldn't cleanly split the two colours. try more neurons, another layer, or a different learning speed.";
    }

    // a one-line breakdown: accuracy + how the architecture was judged
    const fit = undersized
      ? "under-sized"
      : veryWasteful
        ? "over-built"
        : wasteful
          ? "a bit heavy"
          : "right-sized";
    const sub = `${Math.round(acc * 100)}% correct · ${depth}L·${total}n · ${fit}`;
    return { score, text, sub };
  }

  // the scorecard is an INDEPENDENT, solid DOM element (P5) — not a translucent
  // card painted over the boundary. it's clearly readable on its own: a label,
  // the big number /100, a one-line breakdown, and the plain why.
  const showScore = () => {
    const v = computeVerdict();
    scoreEl.classList.toggle("is-low", v.score < 70);
    scoreEl.innerHTML =
      `<span class="nnt__score-label mono-label">your score</span>` +
      `<span class="nnt__score-num"><b>${v.score}</b><i>/100</i></span>` +
      `<span class="nnt__score-sub mono-label">${v.sub}</span>` +
      `<p class="nnt__score-why">${v.text}</p>`;
    scoreEl.classList.add("is-shown");
  };
  const hideScore = () => {
    scoreEl.classList.remove("is-shown");
  };

  /* ---- tf: data, model, train ---- */
  const buildData = () => {
    if (!tf) return;
    xsT?.dispose();
    ysT?.dispose();
    testXsT?.dispose();
    testYsT?.dispose();
    const rTr = mulberry32(seed);
    const rTe = mulberry32(seed + 9973);
    const tr = makeData(cfg.problem, N_TRAIN, rTr);
    const te = makeData(cfg.problem, N_TEST, rTe);
    xsT = tf.tensor2d(tr.xs, [N_TRAIN, 2]);
    ysT = tf.tensor2d(tr.ys, [N_TRAIN, 1]);
    testXsT = tf.tensor2d(te.xs, [N_TEST, 2]);
    testYsT = tf.tensor2d(te.ys, [N_TEST, 1]);
    dataPts = [];
    for (let i = 0; i < N_TRAIN; i++) dataPts.push({ x: tr.xs[i * 2], y: tr.xs[i * 2 + 1], c: tr.ys[i] });
    order = Array.from({ length: N_TRAIN }, (_, i) => i);
    cursor = 0;
  };

  const buildModel = () => {
    if (!tf) return;
    model?.dispose();
    optimizer?.dispose();
    const m = tf.sequential();
    m.add(tf.layers.dense({ inputShape: [2], units: cfg.hidden[0], activation: cfg.activation }));
    for (let i = 1; i < cfg.hidden.length; i++)
      m.add(tf.layers.dense({ units: cfg.hidden[i], activation: cfg.activation }));
    m.add(tf.layers.dense({ units: 1 })); // linear logits (stable with sigmoidCrossEntropy)
    model = m;
    optimizer = tf.train.adam(LRS[cfg.lrIndex]);
    epoch = 0;
    step = 0;
    history.length = 0;
    curLoss = 0;
    curAcc = 0;
    cacheWeights();
  };

  const cacheWeights = () => {
    if (!tf || !model) return;
    kernels = tf.tidy(() =>
      model!
        .getWeights()
        .filter((_, i) => i % 2 === 0)
        .map((t) => ({ d: t.dataSync() as Float32Array, inN: t.shape[0]!, outN: t.shape[1]! })),
    );
  };

  const nextBatch = (): number[] => {
    const idx: number[] = [];
    for (let i = 0; i < BATCH; i++) {
      if (cursor >= order.length) {
        // reshuffle at the epoch boundary
        for (let j = order.length - 1; j > 0; j--) {
          const k = Math.floor(Math.random() * (j + 1));
          [order[j], order[k]] = [order[k], order[j]];
        }
        cursor = 0;
      }
      idx.push(order[cursor++]);
    }
    return idx;
  };

  const trainStep = () => {
    if (!tf || !model || !optimizer || !xsT || !ysT) return;
    tf.tidy(() => {
      const idx = tf!.tensor1d(nextBatch(), "int32");
      const bx = xsT!.gather(idx);
      const by = ysT!.gather(idx);
      optimizer!.minimize(() => tf!.losses.sigmoidCrossEntropy(by, model!.apply(bx) as TF.Tensor) as TF.Scalar, false);
    });
    step++;
  };

  const stepsPerEpoch = () => Math.ceil(N_TRAIN / BATCH);

  const evalEpoch = () => {
    if (!tf || !model || !testXsT || !testYsT) return;
    const { loss, acc } = tf.tidy(() => {
      const logits = model!.apply(testXsT!) as TF.Tensor;
      const l = (tf!.losses.sigmoidCrossEntropy(testYsT!, logits) as TF.Scalar).dataSync()[0];
      const pred = tf!.sigmoid(logits).greater(0.5).cast("float32");
      const a = pred.equal(testYsT!).mean().dataSync()[0];
      return { loss: l, acc: a };
    });
    curLoss = loss;
    curAcc = acc;
    history.push({ loss, acc });
    if (history.length > 600) history.shift();
    cacheWeights();
    schedulePredict();
  };

  const schedulePredict = async () => {
    if (!tf || !model || !gridT || inflight) return;
    const now = performance.now();
    if (now - lastPredict < 33) return;
    inflight = true;
    lastPredict = now;
    try {
      const t = tf.tidy(() => tf!.sigmoid(model!.apply(gridT!) as TF.Tensor));
      const data = (await t.data()) as Float32Array;
      t.dispose();
      if (disposed) return;
      probs = data;
    } finally {
      inflight = false;
    }
  };

  // build the GRID×GRID input plane once (row-major; +y is up on screen)
  const buildGrid = () => {
    if (!tf) return;
    const arr = new Float32Array(GRID * GRID * 2);
    let p = 0;
    for (let gy = 0; gy < GRID; gy++)
      for (let gx = 0; gx < GRID; gx++) {
        arr[p++] = (gx / (GRID - 1)) * 2 - 1;
        arr[p++] = 1 - (gy / (GRID - 1)) * 2;
      }
    gridT = tf.tensor2d(arr, [GRID * GRID, 2]);
  };

  let raf = 0;
  const loop = () => {
    if (!running || disposed) return;
    // P3 — hard 30-second limit: stop and score whatever it reached
    if (performance.now() - trainStartMs >= TIME_LIMIT_MS) {
      finishTraining();
      return;
    }
    for (let i = 0; i < K_STEPS; i++) {
      trainStep();
      if (step % stepsPerEpoch() === 0) {
        epoch++;
        evalEpoch();
        if (epoch >= MAX_EPOCHS) {
          finishTraining();
          return;
        }
      }
    }
    render();
    raf = requestAnimationFrame(loop);
  };

  const startTraining = () => {
    if (running || !model) return;
    running = true;
    hideScore(); // clear last result when a fresh run begins (P3)
    trainStartMs = performance.now();
    setTrainLabel();
    setControlsDisabled(true);
    raf = requestAnimationFrame(loop);
  };
  // pure stop (used by rebuild/reset/unmount) — no scoring
  const stopTraining = () => {
    running = false;
    cancelAnimationFrame(raf);
    setTrainLabel();
    setControlsDisabled(false);
  };
  // stop AND score the run (the 30s cap, the epoch cap, or the user pressing stop) — P3
  const finishTraining = () => {
    if (!running) return;
    stopTraining();
    if (epoch > 0) showScore();
    render();
  };
  // reduced motion: one bounded synchronous burst, then score + a single render
  const burstTrain = () => {
    if (!model) return;
    hideScore();
    const target = Math.min(MAX_EPOCHS, 70);
    for (let e = 0; e < target; e++) {
      for (let s = 0; s < stepsPerEpoch(); s++) trainStep();
      epoch++;
      evalEpoch();
    }
    // the boundary predict is async; force a synchronous one for the final frame
    if (tf && model && gridT) {
      const t = tf.tidy(() => tf!.sigmoid(model!.apply(gridT!) as TF.Tensor));
      probs = t.dataSync() as Float32Array;
      t.dispose();
    }
    showScore(); // P3 — score the burst too
    render();
  };

  const rebuild = () => {
    if (!tf) return;
    stopTraining();
    hideScore(); // a changed network invalidates the last score (P3)
    buildModel();
    buildData();
    probs = null;
    schedulePredict();
    render();
  };
  const reset = () => {
    stopTraining();
    hideScore();
    seed = nextSeed();
    rebuild();
  };

  /* ---- controls ---- */
  let trainBtn!: HTMLButtonElement;
  const ctrlEls: HTMLElement[] = [];
  const setTrainLabel = () => {
    if (!trainBtn) return;
    trainBtn.innerHTML = running
      ? `<span class="nnt__glyph">■</span> stop`
      : `<span class="nnt__glyph">▶</span> train`;
    trainBtn.classList.toggle("is-on", running);
  };
  const setControlsDisabled = (d: boolean) => {
    for (const el of ctrlEls) el.classList.toggle("is-disabled", d);
  };

  const mkBtn = (label: string, cls: string, on: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = `nnt__btn ${cls}`;
    b.innerHTML = label;
    const h = (e: Event) => {
      e.preventDefault();
      on();
    };
    b.addEventListener("click", h);
    offs.push(() => b.removeEventListener("click", h));
    return b;
  };

  const mkGroup = (label: string) => {
    const g = document.createElement("div");
    g.className = "nnt__group";
    const l = document.createElement("span");
    l.className = "nnt__label";
    l.textContent = label;
    g.appendChild(l);
    return g;
  };

  const mkStepper = (
    label: string,
    get: () => number,
    fmt: (v: number) => string,
    dec: () => void,
    inc: () => void,
  ) => {
    const g = mkGroup(label);
    const minus = mkBtn("−", "nnt__pm", () => {
      dec();
      val.textContent = fmt(get());
    });
    const val = document.createElement("span");
    val.className = "nnt__val";
    val.textContent = fmt(get());
    const plus = mkBtn("+", "nnt__pm", () => {
      inc();
      val.textContent = fmt(get());
    });
    g.append(minus, val, plus);
    ctrlEls.push(g);
    return g;
  };

  const mkSeg = <T extends string>(
    label: string,
    opts: T[],
    get: () => T,
    set: (v: T) => void,
    labelOf?: (v: T) => string,
  ) => {
    const g = mkGroup(label);
    const wrap = document.createElement("div");
    wrap.className = "nnt__seg";
    wrap.setAttribute("role", "radiogroup");
    const btns = opts.map((o) => {
      const b = mkBtn(labelOf ? labelOf(o) : o, "nnt__opt", () => {
        set(o);
        btns.forEach((bb, i) => bb.classList.toggle("is-sel", opts[i] === get()));
      });
      b.setAttribute("role", "radio");
      b.setAttribute("aria-label", o);
      b.classList.toggle("is-sel", o === get());
      return b;
    });
    wrap.append(...btns);
    g.appendChild(wrap);
    ctrlEls.push(g);
    return g;
  };

  const buildBar = () => {
    trainBtn = mkBtn("", "nnt__train", () => {
      if (reduced) {
        burstTrain();
        return;
      }
      running ? finishTraining() : startTraining();
    });
    setTrainLabel();
    const resetBtn = mkBtn(`<span class="nnt__glyph">↺</span> reset`, "nnt__reset", reset);
    bar.append(trainBtn, resetBtn);
    bar.appendChild(
      mkSeg(
        "shape", // the data pattern to separate — plain labels, no "xor" (P3)
        PROBLEMS,
        () => cfg.problem,
        (v) => {
          cfg.problem = v;
          rebuild();
        },
        (v) => PROBLEM_LABEL[v],
      ),
    );
    bar.appendChild(
      mkStepper(
        "layers",
        () => cfg.hidden.length,
        (v) => String(v),
        () => {
          if (cfg.hidden.length > LAYER_MIN) {
            cfg.hidden.pop();
            rebuild();
          }
        },
        () => {
          if (cfg.hidden.length < LAYER_MAX) {
            cfg.hidden.push(cfg.hidden[cfg.hidden.length - 1] ?? DEFAULT_W);
            rebuild();
          }
        },
      ),
    );
    // (per-layer neuron counts are tuned with the +/- on the diagram itself — P3)
    bar.appendChild(
      mkSeg("neuron style", ACTS, () => cfg.activation, (v) => {
        cfg.activation = v;
        rebuild();
      }),
    );
    bar.appendChild(
      mkStepper(
        "learn speed",
        () => LRS[cfg.lrIndex],
        (v) => v.toFixed(3),
        () => {
          cfg.lrIndex = Math.max(0, cfg.lrIndex - 1);
          if (tf) {
            optimizer?.dispose(); // free the old optimizer's moment slots
            optimizer = tf.train.adam(LRS[cfg.lrIndex]);
          }
        },
        () => {
          cfg.lrIndex = Math.min(LRS.length - 1, cfg.lrIndex + 1);
          if (tf) {
            optimizer?.dispose();
            optimizer = tf.train.adam(LRS[cfg.lrIndex]);
          }
        },
      ),
    );
    relayout();
  };

  /* ---- pointer: drop a point of the toggled class ---- */
  const onDown = (e: PointerEvent) => {
    if (!tf || !xsT || !ysT) return;
    const r = container.getBoundingClientRect();
    const cx = e.clientX - r.left;
    const cy = e.clientY - r.top;
    // per-layer neuron +/- on the diagram (P3) — handle these first
    for (const hit of pmHits) {
      if (Math.hypot(cx - hit.x, cy - hit.y) <= hit.r + 5) {
        const cur = cfg.hidden[hit.layer] ?? DEFAULT_W;
        const next = clamp(cur + hit.delta, NEURON_MIN, NEURON_MAX);
        if (next !== cur) {
          cfg.hidden[hit.layer] = next;
          rebuild();
        }
        return;
      }
    }
    if (cx < bound.x || cx > bound.x + bound.s || cy < bound.y || cy > bound.y + bound.s) return;
    const vx = ((cx - bound.x) / bound.s) * 2 - 1;
    const vy = 1 - ((cy - bound.y) / bound.s) * 2;
    const c = e.shiftKey || e.button === 2 ? 1 : 0;
    if (dataPts.length >= MAX_DATAPTS) dataPts.shift(); // P5 — never grow without bound
    dataPts.push({ x: vx, y: vy, c });
    // grow the training tensors with the new point
    const nx = new Float32Array((dataPts.length) * 2);
    const ny = new Float32Array(dataPts.length);
    dataPts.forEach((p, i) => {
      nx[i * 2] = p.x;
      nx[i * 2 + 1] = p.y;
      ny[i] = p.c;
    });
    xsT.dispose();
    ysT.dispose();
    xsT = tf.tensor2d(nx, [dataPts.length, 2]);
    ysT = tf.tensor2d(ny, [dataPts.length, 1]);
    order = Array.from({ length: dataPts.length }, (_, i) => i);
    cursor = 0;
    if (!running) render();
  };

  /* ---- init ---- */
  stage.onResize((nw, nh) => {
    w = nw;
    h = nh;
    relayout();
    render();
  });

  (async () => {
    try {
      tf = await import("@tensorflow/tfjs");
      if (disposed) return;
      try {
        await tf.setBackend("webgl");
      } catch {
        await tf.setBackend("cpu");
      }
      await tf.ready();
      if (disposed) return;
      backend = tf.getBackend();
      status.remove();
      buildBar();
      buildGrid();
      buildData();
      buildModel();
      await schedulePredict();
      if (disposed) return;
      relayout();
      render();
      container.addEventListener("pointerdown", onDown);
      container.addEventListener("contextmenu", (e) => e.preventDefault());
      offs.push(() => container.removeEventListener("pointerdown", onDown));
      void backend;
    } catch {
      if (!disposed) status.innerHTML = `<span class="nnt__dollar">$</span> tensorflow.js failed to load`;
    }
  })();

  return () => {
    disposed = true;
    running = false;
    cancelAnimationFrame(raf);
    offs.forEach((f) => f());
    model?.dispose();
    optimizer?.dispose();
    xsT?.dispose();
    ysT?.dispose();
    testXsT?.dispose();
    testYsT?.dispose();
    gridT?.dispose();
    bar.remove();
    status.remove();
    scoreEl.remove();
    stage.destroy();
  };
};

export default mount;
