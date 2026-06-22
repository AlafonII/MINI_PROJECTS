/* ripple — a 2D wave field (the classic height-map water sim) on a coarse
   grid, upscaled with smoothing for a soft surface. click anywhere to drop a
   wave; it spreads, reflects and decays. an idle drip keeps it alive. */
import { type Sketch, setupCanvas, readPalette, startLoop, clamp } from "../_shared/util";

// hard ceilings on the wave-field resolution. sc is derived from min(w,h) but
// cw/chh from w,h independently, so an extreme aspect ratio (e.g. 12000×300)
// could otherwise allocate hundreds of thousands of cells; step()+render() are
// O(cw*chh). Clamp both dims — only bites at extreme sizes.
const MAX_CW = 320;
const MAX_CHH = 240;

const hexToRgb = (hex: string): [number, number, number] => {
  let s = hex.replace("#", "").trim();
  if (s.length === 3) s = s.split("").map((c) => c + c).join("");
  const n = parseInt(s.slice(0, 6) || "3e454c", 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

const mount: Sketch = (container, { reduced }) => {
  const stage = setupCanvas(container);
  const pal = readPalette();
  const { ctx } = stage;
  const bg = hexToRgb(pal.bg);
  const ink = hexToRgb(pal.ink);
  const acc = hexToRgb(pal.accent);
  let w = 1;
  let h = 1;
  let sc = 4;
  let cw = 2;
  let chh = 2;
  let prev = new Float32Array(4);
  let cur = new Float32Array(4);
  const off = document.createElement("canvas");
  const octx = off.getContext("2d")!;
  let img = octx.createImageData(2, 2);

  const build = () => {
    sc = Math.max(3, Math.round(Math.min(w, h) / 200));
    cw = Math.max(2, Math.min(MAX_CW, Math.floor(w / sc)));
    chh = Math.max(2, Math.min(MAX_CHH, Math.floor(h / sc)));
    prev = new Float32Array(cw * chh);
    cur = new Float32Array(cw * chh);
    off.width = cw;
    off.height = chh;
    img = octx.createImageData(cw, chh);
  };

  const drop = (px: number, py: number, amp: number) => {
    const cx = Math.floor(px / sc);
    const cy = Math.floor(py / sc);
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x > 0 && x < cw - 1 && y > 0 && y < chh - 1)
          prev[x + y * cw] += amp * Math.exp(-(dx * dx + dy * dy) / 3);
      }
  };

  const step = () => {
    for (let y = 1; y < chh - 1; y++) {
      for (let x = 1; x < cw - 1; x++) {
        const i = x + y * cw;
        let v = (prev[i - 1] + prev[i + 1] + prev[i - cw] + prev[i + cw]) / 2 - cur[i];
        v *= 0.99;
        cur[i] = v;
      }
    }
    const t = prev;
    prev = cur;
    cur = t;
  };

  const render = () => {
    const d = img.data;
    for (let i = 0; i < cw * chh; i++) {
      const hh = prev[i];
      const t = clamp(Math.abs(hh) / 110, 0, 1) * 0.9;
      const tgt = hh > 36 ? acc : ink;
      d[i * 4] = bg[0] + (tgt[0] - bg[0]) * t;
      d[i * 4 + 1] = bg[1] + (tgt[1] - bg[1]) * t;
      d[i * 4 + 2] = bg[2] + (tgt[2] - bg[2]) * t;
      d[i * 4 + 3] = 255;
    }
    octx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(off, 0, 0, cw, chh, 0, 0, w, h);
  };

  stage.onResize((nw, nh) => {
    w = nw;
    h = nh;
    build();
  });

  const onClick = (e: PointerEvent) => {
    const r = container.getBoundingClientRect();
    drop(e.clientX - r.left, e.clientY - r.top, 320);
    if (reduced) {
      for (let k = 0; k < 70; k++) step();
      render();
    }
  };
  container.addEventListener("pointerdown", onClick);

  if (reduced) {
    // a still frame after every resize (build() zeroes the field, so re-drop)
    stage.onResize(() => {
      drop(w * 0.5, h * 0.42, 300);
      drop(w * 0.62, h * 0.6, 200);
      for (let k = 0; k < 70; k++) step();
      render();
    });
    return () => {
      container.removeEventListener("pointerdown", onClick);
      stage.destroy();
    };
  }

  let lastDrip = 0;
  const stop = startLoop((t) => {
    if (t - lastDrip > 1.6) {
      lastDrip = t;
      drop(Math.random() * w, Math.random() * h, 120);
    }
    step();
    step();
    render();
  }, false);

  return () => {
    stop();
    container.removeEventListener("pointerdown", onClick);
    stage.destroy();
  };
};

export default mount;
