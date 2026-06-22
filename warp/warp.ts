/* warp — a starfield flying past the viewer; the cursor steers the vanishing
   point, a click kicks the speed. trails fade against the page. */
import {
  type Sketch,
  setupCanvas,
  startLoop,
  readPalette,
  trackPointer,
} from "../_shared/util";

interface Star {
  x: number;
  y: number;
  z: number;
  pz: number;
  hot: boolean;
}

// hard ceiling on the starfield — the per-frame loop strokes one line per star,
// and the count is area-scaled (w*h), so a huge canvas must not spawn tens of
// thousands. Only bites past ~7.8M px of canvas; normal sizes stay under it.
const MAX_STARS = 1500;

const mount: Sketch = (container, { reduced }) => {
  const stage = setupCanvas(container);
  const pal = readPalette();
  const { ctx } = stage;
  const ptr = trackPointer(container);
  let w = 1;
  let h = 1;
  let stars: Star[] = [];
  let boost = 0;

  const reset = (s: Star): Star => {
    s.x = (Math.random() - 0.5) * 1.2;
    s.y = (Math.random() - 0.5) * 1.2;
    s.z = 0.2 + Math.random() * 0.8;
    s.pz = s.z;
    s.hot = Math.random() < 0.1;
    return s;
  };
  const spawn = () => {
    const n = Math.min(MAX_STARS, Math.max(140, Math.round((w * h) / 5200)));
    stars = Array.from({ length: n }, () => reset({ x: 0, y: 0, z: 1, pz: 1, hot: false }));
  };

  stage.onResize((nw, nh) => {
    w = nw;
    h = nh;
    spawn();
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);
  });

  const K = () => Math.min(w, h) * 0.9;

  if (reduced) {
    // a still field, redrawn after every resize (incl. the RO's initial fire)
    stage.onResize(() => {
      ctx.fillStyle = pal.bg;
      ctx.fillRect(0, 0, w, h);
      const k = K();
      for (const s of stars) {
        const sx = w / 2 + (s.x / s.z) * k;
        const sy = h / 2 + (s.y / s.z) * k;
        if (sx < 0 || sx > w || sy < 0 || sy > h) continue;
        const r = Math.max(0.5, (1 - s.z) * 3.4);
        ctx.fillStyle = s.hot ? pal.accent : pal.ink;
        ctx.globalAlpha = 0.3 + (1 - s.z) * 0.7;
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    });
    return () => {
      ptr.detach();
      stage.destroy();
    };
  }

  const onDown = () => {
    boost = 1;
  };
  container.addEventListener("pointerdown", onDown);

  let prevT = 0;
  const stop = startLoop((t) => {
    const dt = Math.min(0.05, t - prevT || 0.016);
    prevT = t;
    boost *= 0.9;
    const vpx = ptr.p.active ? ptr.p.x : w / 2;
    const vpy = ptr.p.active ? ptr.p.y : h / 2;
    const k = K();
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;
    const speed = (0.28 + boost * 1.1) * dt;
    for (const s of stars) {
      s.pz = s.z;
      s.z -= speed;
      if (s.z <= 0.02) {
        reset(s);
        continue;
      }
      const sx = vpx + (s.x / s.z) * k;
      const sy = vpy + (s.y / s.z) * k;
      if (sx < -20 || sx > w + 20 || sy < -20 || sy > h + 20) {
        reset(s);
        continue;
      }
      const psx = vpx + (s.x / s.pz) * k;
      const psy = vpy + (s.y / s.pz) * k;
      const lw = Math.max(0.6, (1 - s.z) * 3);
      ctx.strokeStyle = s.hot ? pal.accent : pal.ink;
      ctx.globalAlpha = 0.35 + (1 - s.z) * 0.6;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(psx, psy);
      ctx.lineTo(sx, sy);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }, false);

  return () => {
    stop();
    ptr.detach();
    container.removeEventListener("pointerdown", onDown);
    stage.destroy();
  };
};

export default mount;
