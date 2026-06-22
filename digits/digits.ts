/* digit match — draw a digit (0–9); the strokes are downsampled to a 16×16
   grayscale grid, cropped to the ink, centred and scale-normalised, then scored
   by cosine similarity against a set of prototype numerals. nearest prototype
   wins. honest template matching, not a trained network — runs in-browser.

   The fix that makes it actually converge (iteration 42, P1): the prototypes
   are pushed through the EXACT SAME normalise pipeline as the drawing (crop to
   bbox → square with padding → centre in a 14×14 box), so template and input
   live in the same space — previously the templates were raw font glyphs placed
   by baseline metrics while the input was bbox-normalised, so the two never
   lined up and almost nothing matched. Each digit also carries several font
   prototypes (heavy display, mono, sans, serif) and we take the best match, so
   it tolerates the natural variation in how people draw. */
import { type Sketch, setupCanvas, readPalette, readFonts } from "../_shared/util";

const N = 16; // grid side
const INNER = N - 2; // the box the normalised glyph fills (1px breathing border)
const PAD = 1.2; // square-crop padding around the ink bbox (matches input + templates)
const INK_A = 20; // alpha threshold that counts as ink
// hard ceiling on the high-res drawing surface. normalise() scans every pixel
// of this canvas (O(side²)) on each classify(), which fires on every pointer
// move — so an uncapped padSide (driven by w/h) would make each stroke event a
// multi-megapixel scan. 700px is plenty of fidelity for a 16×16 downsample.
const MAX_PAD_PX = 700;

const mount: Sketch = (container) => {
  const stage = setupCanvas(container);
  const pal = readPalette();
  const fonts = readFonts();
  const { ctx } = stage;
  let w = 1;
  let h = 1;

  // the drawing surface (offscreen, high-res) the user paints onto
  const pad = document.createElement("canvas");
  const pctx = pad.getContext("2d", { willReadFrequently: true })!;
  // the shared 16×16 normalisation target (both templates + input land here)
  const tmp = document.createElement("canvas");
  tmp.width = N;
  tmp.height = N;
  const tctx = tmp.getContext("2d", { willReadFrequently: true })!;
  // a scratch canvas to rasterise prototype glyphs at high res before normalising
  const glyph = document.createElement("canvas");
  glyph.width = 240;
  glyph.height = 240;
  const gctx = glyph.getContext("2d", { willReadFrequently: true })!;

  let padSide = 200;
  let padX = 0;
  let padY = 0;

  /** read the alpha channel of the NxN tmp canvas into an L2-normalised vector. */
  const vecFromTmp = (): Float32Array => {
    const d = tctx.getImageData(0, 0, N, N).data;
    const v = new Float32Array(N * N);
    let s = 0;
    for (let i = 0; i < N * N; i++) {
      const a = d[i * 4 + 3] / 255;
      v[i] = a;
      s += a * a;
    }
    const n = Math.sqrt(s) || 1;
    for (let i = 0; i < v.length; i++) v[i] /= n;
    return v;
  };

  /** the ONE normalisation pipeline, used for BOTH the prototypes and the live
      drawing: find the ink bbox, square it (with PAD padding), and draw it
      centred into the inner 14×14 of the 16×16 grid → an L2-normalised vector.
      returns null when there's no ink. */
  const normalise = (
    src: HTMLCanvasElement,
    sctx: CanvasRenderingContext2D,
  ): Float32Array | null => {
    const sw = src.width;
    const sh = src.height;
    const id = sctx.getImageData(0, 0, sw, sh).data;
    let minx = sw;
    let miny = sh;
    let maxx = -1;
    let maxy = -1;
    for (let y = 0; y < sh; y++)
      for (let x = 0; x < sw; x++)
        if (id[(x + y * sw) * 4 + 3] > INK_A) {
          if (x < minx) minx = x;
          if (y < miny) miny = y;
          if (x > maxx) maxx = x;
          if (y > maxy) maxy = y;
        }
    if (maxx < 0) return null;
    const bw = maxx - minx + 1;
    const bh = maxy - miny + 1;
    const side = Math.max(bw, bh) * PAD;
    tctx.clearRect(0, 0, N, N);
    tctx.drawImage(
      src,
      minx - (side - bw) / 2,
      miny - (side - bh) / 2,
      side,
      side,
      1,
      1,
      INNER,
      INNER,
    );
    return vecFromTmp();
  };

  // several font prototypes per digit, AVERAGED into one mean template per digit
  // (nearest-centroid). Mean rather than best-of-prototype matters: a thin user
  // stroke overlaps the SOLID glyph of a fatter digit (a clean "3" sits inside
  // an "8"), so picking the single best-matching prototype biased toward fat
  // digits; the centroid keeps each digit's distinguishing mass (8's closed left
  // side, 3's open left) and discriminates them. generic sans/serif/monospace
  // always exist; the brand faces refine the means once loaded (fonts.ready).
  const protoFonts = (): string[] => [
    `700 170px ${fonts.display}`,
    `500 170px ${fonts.mono}`,
    `170px sans-serif`,
    `700 170px sans-serif`,
    `170px serif`,
    `170px monospace`,
  ];
  const templates: Float32Array[] = []; // one mean (L2-normalised) per digit
  const buildTemplates = () => {
    templates.length = 0;
    gctx.textAlign = "center";
    gctx.textBaseline = "middle";
    gctx.fillStyle = "#000";
    for (let d = 0; d < 10; d++) {
      const sum = new Float32Array(N * N);
      let count = 0;
      for (const f of protoFonts()) {
        gctx.clearRect(0, 0, glyph.width, glyph.height);
        gctx.font = f;
        gctx.fillText(String(d), glyph.width / 2, glyph.height / 2 + 6);
        const v = normalise(glyph, gctx);
        if (!v) continue;
        for (let i = 0; i < sum.length; i++) sum[i] += v[i];
        count++;
      }
      let ss = 0;
      for (let i = 0; i < sum.length; i++) ss += sum[i] * sum[i];
      const norm = Math.sqrt(ss) || 1;
      if (count) for (let i = 0; i < sum.length; i++) sum[i] /= norm;
      templates.push(sum);
    }
    classify();
    render();
  };

  const scores = new Float32Array(10);
  let best = -1;
  let hasInk = false;

  const classify = () => {
    const v = normalise(pad, pctx);
    if (!v || templates.length < 10) {
      hasInk = !!v;
      best = -1;
      scores.fill(0);
      return;
    }
    hasInk = true;
    let bi = 0;
    for (let d = 0; d < 10; d++) {
      const p = templates[d];
      let s = 0;
      for (let i = 0; i < v.length; i++) s += v[i] * p[i];
      scores[d] = Math.max(0, s);
      if (scores[d] > scores[bi]) bi = d;
    }
    best = bi;
  };

  const layout = () => {
    padSide = Math.min(h * 0.84, w * 0.5);
    padX = Math.max(10, w * 0.25 - padSide / 2);
    padY = (h - padSide) / 2;
    // displayed size follows padSide, but the offscreen pixel buffer (which
    // normalise() scans per classify) is capped so a giant card can't make each
    // stroke a multi-megapixel scan. The visible pad is still drawn at padSide.
    const px = Math.max(8, Math.min(MAX_PAD_PX, Math.round(padSide)));
    if (pad.width !== px) {
      pad.width = px;
      pad.height = px;
      pctx.lineCap = "round";
      pctx.lineJoin = "round";
    }
  };

  const render = () => {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = pal.ink18;
    ctx.lineWidth = 1;
    ctx.strokeRect(padX, padY, padSide, padSide);
    ctx.drawImage(pad, padX, padY, padSide, padSide);
    if (!hasInk) {
      ctx.fillStyle = pal.ink55;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `${padSide * 0.075}px ${fonts.mono}`;
      ctx.fillText("draw a digit", padX + padSide / 2, padY + padSide / 2);
    }
    ctx.fillStyle = pal.ink55;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.font = `${Math.max(10, padSide * 0.05)}px ${fonts.mono}`;
    ctx.fillText(
      "double-click to clear",
      padX + padSide / 2,
      padY + padSide + Math.max(16, padSide * 0.07),
    );

    // score bars
    const bx = padX + padSide + Math.max(24, w * 0.05);
    const bh = h * 0.84;
    const by = (h - bh) / 2;
    const rowH = bh / 10;
    const valW = 42;
    const labW = rowH * 0.7;
    const trackX = bx + labW;
    const trackW = Math.max(10, w - bx - labW - valW - Math.max(12, w * 0.03));
    ctx.textBaseline = "middle";
    for (let d = 0; d < 10; d++) {
      const y = by + d * rowH + rowH / 2;
      const isBest = d === best && hasInk;
      ctx.font = `${Math.min(rowH * 0.5, 18)}px ${fonts.mono}`;
      ctx.textAlign = "left";
      ctx.fillStyle = isBest ? pal.accent : pal.inkMuted;
      ctx.fillText(String(d), bx, y);
      ctx.fillStyle = pal.ghost;
      ctx.fillRect(trackX, y - rowH * 0.17, trackW, rowH * 0.34);
      const sc = hasInk ? scores[d] : 0;
      ctx.fillStyle = isBest ? pal.accent : pal.ink35;
      ctx.fillRect(trackX, y - rowH * 0.17, trackW * Math.min(1, sc), rowH * 0.34);
      ctx.textAlign = "right";
      ctx.fillStyle = isBest ? pal.accent : pal.ink55;
      ctx.font = `${Math.min(rowH * 0.42, 14)}px ${fonts.mono}`;
      ctx.fillText(sc.toFixed(2), trackX + trackW + valW, y);
    }
  };

  stage.onResize((nw, nh) => {
    w = nw;
    h = nh;
    layout();
    render();
  });
  let disposed = false;
  buildTemplates();
  // rebuild once the brand faces are ready so their prototypes use the real
  // Archivo Black / JetBrains Mono shapes, not a fallback (the generic
  // sans/serif prototypes already cover the gap until then). Guard against the
  // card being closed before fonts.ready resolves (no work on a torn-down stage).
  if (typeof document !== "undefined" && document.fonts?.ready) {
    document.fonts.ready
      .then(() => {
        if (!disposed) buildTemplates();
      })
      .catch(() => {});
  }

  let drawing = false;
  const pos = (e: PointerEvent) => {
    const r = container.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left - padX) / padSide) * pad.width,
      y: ((e.clientY - r.top - padY) / padSide) * pad.height,
      inside:
        e.clientX - r.left >= padX &&
        e.clientX - r.left <= padX + padSide &&
        e.clientY - r.top >= padY &&
        e.clientY - r.top <= padY + padSide,
    };
  };
  const down = (e: PointerEvent) => {
    const p = pos(e);
    if (!p.inside) return;
    drawing = true;
    pctx.strokeStyle = "#000";
    pctx.lineWidth = pad.width * 0.09;
    pctx.beginPath();
    pctx.moveTo(p.x, p.y);
    pctx.lineTo(p.x + 0.01, p.y + 0.01);
    pctx.stroke();
    classify();
    render();
  };
  const move = (e: PointerEvent) => {
    if (!drawing) return;
    const p = pos(e);
    pctx.lineTo(p.x, p.y);
    pctx.stroke();
    classify();
    render();
  };
  const up = () => {
    drawing = false;
  };
  const clear = () => {
    pctx.clearRect(0, 0, pad.width, pad.height);
    classify();
    render();
  };
  container.addEventListener("pointerdown", down);
  container.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  container.addEventListener("dblclick", clear);

  // dev-only test seam (stripped from production builds): lets the headless rig
  // paint a known glyph and read back the classification, so the matcher can be
  // verified end-to-end against the REAL templates/normalise/classify.
  if (import.meta.env?.DEV) {
    (container as unknown as { __digits?: unknown }).__digits = {
      paintGlyph(d: number, font: string) {
        pctx.clearRect(0, 0, pad.width, pad.height);
        pctx.fillStyle = "#000";
        pctx.textAlign = "center";
        pctx.textBaseline = "middle";
        pctx.font = font.replace(/170px/, `${Math.round(pad.width * 0.7)}px`);
        pctx.fillText(String(d), pad.width / 2, pad.height / 2);
        classify();
        render();
      },
      // paint thin strokes (the real user path) from polylines in [0,1] coords
      paintStrokes(polylines: [number, number][][]) {
        pctx.clearRect(0, 0, pad.width, pad.height);
        pctx.strokeStyle = "#000";
        pctx.lineCap = "round";
        pctx.lineJoin = "round";
        pctx.lineWidth = pad.width * 0.09;
        for (const line of polylines) {
          pctx.beginPath();
          line.forEach(([x, y], i) =>
            i ? pctx.lineTo(x * pad.width, y * pad.height) : pctx.moveTo(x * pad.width, y * pad.height),
          );
          pctx.stroke();
        }
        classify();
        render();
      },
      result: () => ({ best, hasInk, scores: Array.from(scores) }),
      clear,
    };
  }

  return () => {
    disposed = true;
    container.removeEventListener("pointerdown", down);
    container.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    container.removeEventListener("dblclick", clear);
    delete (container as unknown as { __digits?: unknown }).__digits;
    stage.destroy();
  };
};

export default mount;
