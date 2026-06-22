/* l-system — a grammar grows into a plant. the string is expanded by a few
   rewrite rules, then a turtle walks it into branches; the drawing reveals
   itself stroke by stroke. click to grow a fresh one (new angle + seed). */
import {
  type Sketch,
  setupCanvas,
  startLoop,
  readPalette,
  mulberry32,
  nextSeed,
} from "../_shared/util";

interface Seg {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const RULES: Record<string, string> = {
  X: "F+[[X]-X]-F[-FX]+X",
  F: "FF",
};
const DEPTH = 5; // rewrite passes — fixed ceiling on recursion depth
const MAXLEN = 70000; // hard cap on total symbols (bounds the string + seg/leaf arrays)

const expand = (): string => {
  let s = "X";
  for (let i = 0; i < DEPTH; i++) {
    let o = "";
    for (const ch of s) {
      o += RULES[ch] ?? ch;
      // break mid-pass too, so a single rewrite can't briefly allocate a string
      // many times MAXLEN before the post-pass check would catch it
      if (o.length > MAXLEN) break;
    }
    s = o;
    if (s.length > MAXLEN) break;
  }
  return s;
};

const mount: Sketch = (container, { reduced }) => {
  const stage = setupCanvas(container);
  const pal = readPalette();
  const { ctx } = stage;
  let w = 1;
  let h = 1;
  let segs: Seg[] = [];
  let leaves: { x: number; y: number }[] = [];
  let rand = mulberry32(nextSeed());

  const grow = () => {
    const str = expand();
    const turn = ((18 + rand() * 16) * Math.PI) / 180;
    // two-pass: walk once at unit step to find bounds, then scale to fit
    const walk = (step: number, emit: boolean, bounds?: number[]) => {
      let x = 0;
      let y = 0;
      let a = -Math.PI / 2;
      const stack: { x: number; y: number; a: number }[] = [];
      for (const ch of str) {
        if (ch === "F") {
          const nx = x + Math.cos(a) * step;
          const ny = y + Math.sin(a) * step;
          if (emit) segs.push({ x1: x, y1: y, x2: nx, y2: ny });
          x = nx;
          y = ny;
        } else if (ch === "+") a += turn;
        else if (ch === "-") a -= turn;
        else if (ch === "[") stack.push({ x, y, a });
        else if (ch === "]") {
          const s = stack.pop();
          if (s) {
            x = s.x;
            y = s.y;
            a = s.a;
          }
        } else if (ch === "X") {
          if (emit) leaves.push({ x, y });
        }
        if (bounds) {
          if (x < bounds[0]) bounds[0] = x;
          if (y < bounds[1]) bounds[1] = y;
          if (x > bounds[2]) bounds[2] = x;
          if (y > bounds[3]) bounds[3] = y;
        }
      }
    };
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    walk(1, false, b);
    const bw = Math.max(1, b[2] - b[0]);
    const bh = Math.max(1, b[3] - b[1]);
    const scale = Math.min((w * 0.8) / bw, (h * 0.82) / bh);
    segs = [];
    leaves = [];
    walk(scale, true);
    // recentre: translate so the bounds map to a base-bottom-centred plant
    const offX = w / 2 - (b[0] + bw / 2) * scale;
    const offY = h * 0.93 - b[3] * scale;
    for (const s of segs) {
      s.x1 += offX;
      s.x2 += offX;
      s.y1 += offY;
      s.y2 += offY;
    }
    for (const l of leaves) {
      l.x += offX;
      l.y += offY;
    }
  };

  const clear = () => {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);
  };
  const drawRange = (from: number, to: number) => {
    ctx.strokeStyle = pal.ink;
    ctx.lineWidth = 1.2;
    ctx.lineCap = "round";
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    for (let i = from; i < to; i++) {
      const s = segs[i];
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  };
  const drawLeaves = () => {
    ctx.fillStyle = pal.accent;
    ctx.globalAlpha = 0.85;
    for (const l of leaves) {
      ctx.beginPath();
      ctx.arc(l.x, l.y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };

  let drawn = 0;
  const reset = () => {
    grow();
    clear();
    drawn = 0;
  };

  stage.onResize(() => {
    w = stage.size().w;
    h = stage.size().h;
    reset();
    if (reduced) {
      drawRange(0, segs.length);
      drawLeaves();
      drawn = segs.length;
    }
  });

  if (reduced) {
    return () => stage.destroy();
  }

  const onClick = () => {
    rand = mulberry32(nextSeed());
    reset();
  };
  container.addEventListener("click", onClick);

  const PER_FRAME = () => Math.max(8, Math.round(segs.length / 90));
  const stop = startLoop(() => {
    if (drawn >= segs.length) {
      if (drawn === segs.length && segs.length) {
        drawLeaves();
        drawn = segs.length + 1; // mark leaves drawn
      }
      return;
    }
    const to = Math.min(segs.length, drawn + PER_FRAME());
    drawRange(drawn, to);
    drawn = to;
  }, false);

  return () => {
    stop();
    container.removeEventListener("click", onClick);
    stage.destroy();
  };
};

export default mount;
