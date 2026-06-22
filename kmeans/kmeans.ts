/* k-means — lloyd's algorithm, watchable. points sit in a few blobs; k
   centroids assign-and-move each step until the clusters stop shifting, then
   it reseeds the centroids to show how initialisation changes the result.
   click to drop a new point. genuinely runs every frame. */
import {
  type Sketch,
  setupCanvas,
  readPalette,
  startLoop,
  lerp,
  clamp,
  mulberry32,
  nextSeed,
  TAU,
} from "../_shared/util";

const K = 4;
// hard cap on points — click adds one per click, and step()/render() are O(pts),
// so spamming clicks must not grow the array without bound. Oldest evicted.
const MAX_PTS = 300;

const mount: Sketch = (container, { reduced }) => {
  const stage = setupCanvas(container);
  const pal = readPalette();
  const { ctx } = stage;
  let w = 1;
  let h = 1;
  let rand = mulberry32(nextSeed());
  let pts: { x: number; y: number; c: number }[] = [];
  let cents: { x: number; y: number }[] = [];
  const tones = [pal.ink, pal.inkMuted, pal.ink55, pal.accent];

  const seedPoints = () => {
    pts = [];
    for (let bl = 0; bl < 4; bl++) {
      const bx = 0.16 + rand() * 0.68;
      const by = 0.16 + rand() * 0.68;
      const n = 18 + ((rand() * 16) | 0);
      for (let i = 0; i < n; i++)
        pts.push({
          x: clamp(bx + (rand() - 0.5) * 0.22, 0.02, 0.98),
          y: clamp(by + (rand() - 0.5) * 0.22, 0.02, 0.98),
          c: 0,
        });
    }
  };
  const seedCents = () => {
    cents = Array.from({ length: K }, () => ({ x: 0.1 + rand() * 0.8, y: 0.1 + rand() * 0.8 }));
  };

  const step = (): number => {
    for (const p of pts) {
      let bi = 0;
      let bd = Infinity;
      for (let k = 0; k < K; k++) {
        const dx = p.x - cents[k].x;
        const dy = p.y - cents[k].y;
        const d = dx * dx + dy * dy;
        if (d < bd) {
          bd = d;
          bi = k;
        }
      }
      p.c = bi;
    }
    let moved = 0;
    for (let k = 0; k < K; k++) {
      let sx = 0;
      let sy = 0;
      let n = 0;
      for (const p of pts)
        if (p.c === k) {
          sx += p.x;
          sy += p.y;
          n++;
        }
      if (n) {
        const tx = sx / n;
        const ty = sy / n;
        moved += Math.abs(tx - cents[k].x) + Math.abs(ty - cents[k].y);
        cents[k].x = lerp(cents[k].x, tx, 0.34);
        cents[k].y = lerp(cents[k].y, ty, 0.34);
      }
    }
    return moved;
  };

  const X = (x: number) => x * w;
  const Y = (y: number) => y * h;
  const marker = (m: number, px: number, py: number, color: string) => {
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    if (m === 1) {
      ctx.beginPath();
      ctx.arc(px, py, 3.4, 0, TAU);
      ctx.stroke();
    } else if (m === 2) {
      ctx.fillRect(px - 2.8, py - 2.8, 5.6, 5.6);
    } else {
      ctx.beginPath();
      ctx.arc(px, py, 3.2, 0, TAU);
      ctx.fill();
    }
  };

  const render = () => {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = pal.ink18;
    ctx.globalAlpha = 0.4;
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    for (const p of pts) {
      ctx.moveTo(X(p.x), Y(p.y));
      ctx.lineTo(X(cents[p.c].x), Y(cents[p.c].y));
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
    for (const p of pts) marker(p.c, X(p.x), Y(p.y), tones[p.c]);
    for (let k = 0; k < K; k++) {
      const px = X(cents[k].x);
      const py = Y(cents[k].y);
      ctx.strokeStyle = pal.accent;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, 9, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(px - 12, py);
      ctx.lineTo(px + 12, py);
      ctx.moveTo(px, py - 12);
      ctx.lineTo(px, py + 12);
      ctx.stroke();
    }
  };

  // seed BEFORE registering onResize — onResize fires render() immediately, and
  // render() reads cents[], which must exist by then
  seedPoints();
  seedCents();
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
      y: clamp((e.clientY - r.top) / h, 0, 1),
      c: 0,
    });
    if (reduced) {
      for (let i = 0; i < 40; i++) step();
      render();
    }
  };
  container.addEventListener("pointerdown", onDown);

  if (reduced) {
    for (let i = 0; i < 40; i++) step();
    render();
    return () => {
      container.removeEventListener("pointerdown", onDown);
      stage.destroy();
    };
  }

  let settle = 0;
  const stop = startLoop(() => {
    const moved = step();
    render();
    if (moved < 0.002) {
      if (++settle > 120) {
        rand = mulberry32(nextSeed());
        seedCents();
        settle = 0;
      }
    } else settle = 0;
  }, false);

  return () => {
    stop();
    container.removeEventListener("pointerdown", onDown);
    stage.destroy();
  };
};

export default mount;
