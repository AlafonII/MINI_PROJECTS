/* ascii clock — your actual local time. a ring of monospace ticks, three
   hands, and a digital readout. the second hand sweeps smoothly (discrete
   ticks under reduced motion). */
import { type Sketch, setupCanvas, readPalette, readFonts, startLoop, TAU } from "../_shared/util";

const pad = (n: number) => String(n).padStart(2, "0");

const mount: Sketch = (container, { reduced }) => {
  const stage = setupCanvas(container);
  const pal = readPalette();
  const fonts = readFonts();
  const { ctx } = stage;
  let w = 1;
  let h = 1;

  stage.onResize((nw, nh) => {
    w = nw;
    h = nh;
  });

  const hand = (cx: number, cy: number, ang: number, len: number, lw: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
    ctx.stroke();
  };

  const render = (now: Date) => {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    const R = Math.min(w, h) * 0.36;

    // tick ring
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `${Math.max(8, R * 0.08)}px ${fonts.mono}`;
    for (let i = 0; i < 60; i++) {
      const a = -Math.PI / 2 + (i / 60) * TAU;
      const tx = cx + Math.cos(a) * R;
      const ty = cy + Math.sin(a) * R;
      const major = i % 5 === 0;
      ctx.fillStyle = major ? (i % 15 === 0 ? pal.accent : pal.ink) : pal.ink35;
      ctx.fillText(major ? "+" : "·", tx, ty);
    }

    const ms = now.getMilliseconds() / 1000;
    const s = now.getSeconds() + (reduced ? 0 : ms);
    const m = now.getMinutes() + s / 60;
    const hr = (now.getHours() % 12) + m / 60;
    hand(cx, cy, -Math.PI / 2 + (hr / 12) * TAU, R * 0.5, 3.4, pal.ink);
    hand(cx, cy, -Math.PI / 2 + (m / 60) * TAU, R * 0.72, 2.2, pal.inkMuted);
    hand(cx, cy, -Math.PI / 2 + (s / 60) * TAU, R * 0.82, 1.2, pal.accent);

    ctx.fillStyle = pal.accent;
    ctx.beginPath();
    ctx.arc(cx, cy, 3.5, 0, TAU);
    ctx.fill();

    // digital readout
    ctx.fillStyle = pal.ink;
    ctx.font = `${Math.max(12, R * 0.16)}px ${fonts.mono}`;
    ctx.fillText(
      `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`,
      cx,
      cy + R + Math.max(20, R * 0.26),
    );
  };

  if (reduced) {
    // redraw on resize so the clock survives the RO's initial fire; the ticking
    // is a discrete once-a-second redraw (no smooth hand sweep)
    stage.onResize(() => render(new Date()));
    const id = window.setInterval(() => render(new Date()), 1000);
    return () => {
      window.clearInterval(id);
      stage.destroy();
    };
  }

  const stop = startLoop(() => render(new Date()), false);
  return () => {
    stop();
    stage.destroy();
  };
};

export default mount;
