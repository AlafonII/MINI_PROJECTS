# ascii clock

> both · 2026 · part of the [AXLN mini projects](../README.md)

A working analogue clock built from nothing but glyphs and a little trigonometry. It reads your real local time once per frame, then draws three hands as lines anchored at the centre of the canvas, ringed by a circle of monospace tick marks and finished with a digital `HH:MM:SS` readout. The second hand sweeps smoothly; under reduced motion it ticks once a second instead.

**Source:** [`clock.ts`](clock.ts) · **Run it:** see [below](#run-it).

---

## How it reads the time

The clock never stores or simulates time, it just asks the system clock. Each frame the loop calls `render(new Date())`, so `now` is a fresh `Date` snapshot of your actual local time. The three time values are pulled straight off it:

```ts
const ms = now.getMilliseconds() / 1000;
const s = now.getSeconds() + (reduced ? 0 : ms);
const m = now.getMinutes() + s / 60;
const hr = (now.getHours() % 12) + m / 60;
```

A few things worth noting:

- `s` adds the fractional `ms` so the second hand sweeps continuously between ticks (under reduced motion `ms` is dropped, leaving whole-second steps).
- `m` carries `s / 60`, so the minute hand drifts smoothly as the seconds advance rather than jumping once a minute.
- `hr` uses `now.getHours() % 12` to fold 24-hour time onto a 12-hour dial, and adds `m / 60` so the hour hand creeps forward as the minutes pass (at half past, the hour hand sits halfway between two hours, like a real clock).

The digital readout at the bottom is built from the raw integer getters, zero-padded by the `pad` helper (`String(n).padStart(2, "0")`):

```ts
`${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
```

## How an angle becomes a hand

Each hand's value is normalised to a fraction of its period, multiplied by `TAU` (a full turn, `Math.PI * 2` from the shared helpers), and offset by `-Math.PI / 2` so that zero points straight up at the 12 o'clock position instead of to the right:

```ts
hand(cx, cy, -Math.PI / 2 + (hr / 12) * TAU, R * 0.5, 3.4, pal.ink);
hand(cx, cy, -Math.PI / 2 + (m / 60) * TAU, R * 0.72, 2.2, pal.inkMuted);
hand(cx, cy, -Math.PI / 2 + (s / 60) * TAU, R * 0.82, 1.2, pal.accent);
```

So the period is the denominator: `hr / 12` for the hour hand, `m / 60` for the minute hand, `s / 60` for the second hand. The hands also differ in reach and weight: the hour hand is shortest and thickest (`R * 0.5`, width `3.4`, `pal.ink`), the minute hand is longer and lighter (`R * 0.72`, `pal.inkMuted`), and the second hand is longest and thinnest in the accent colour (`R * 0.82`, `pal.accent`). `R` is the dial radius, derived from the smaller canvas dimension: `Math.min(w, h) * 0.36`.

## How the graphics are made

Everything is drawn with hand-rolled Canvas 2D (see `_shared/util.ts`), no framework. The canvas is set up by `setupCanvas`, which keeps a DPR-correct backing store in sync with a `ResizeObserver`; colours come from `readPalette()` and the monospace family from `readFonts()`, both read from the site's design tokens so the sketch can never drift from the brand.

**The hands.** The `hand` helper turns an angle into a stroked line from the centre `(cx, cy)` out to a point on the dial, using cosine for the x step and sine for the y step:

```ts
ctx.moveTo(cx, cy);
ctx.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
```

A small accent dot (`ctx.arc(cx, cy, 3.5, 0, TAU)`) caps the hub where the hands meet.

**The tick ring.** The face is a loop of 60 glyphs placed around a circle. For each index `i`, the angle is `-Math.PI / 2 + (i / 60) * TAU` (the same up-is-zero convention as the hands), and the glyph position is found with `cos`/`sin` scaled by `R`:

```ts
const a = -Math.PI / 2 + (i / 60) * TAU;
const tx = cx + Math.cos(a) * R;
const ty = cy + Math.sin(a) * R;
const major = i % 5 === 0;
ctx.fillText(major ? "+" : "·", tx, ty);
```

Every fifth tick (`i % 5 === 0`) is a major mark drawn as `+`; the rest are faint `·` middots in `pal.ink35`. The four quarter marks (`i % 15 === 0`) are picked out in the accent colour, while the other majors use `pal.ink`. Text is centred on each point with `textAlign = "center"` and `textBaseline = "middle"`, and the glyph size scales with the dial via `Math.max(8, R * 0.08)`.

## Reduced motion

When `reduced` is true the sketch skips the animation loop entirely. Instead of a smooth sweep it renders once immediately, redraws on resize so the clock survives the ResizeObserver's first fire, and sets a `window.setInterval(..., 1000)` to redraw once a second. Because the fractional milliseconds are dropped from `s`, the hands advance in discrete one-second steps with no continuous motion. The cleanup function clears the interval and tears down the canvas.

## Run it

From the repo root:

```bash
npm install
npm run dev
```

then open `http://localhost:5173/clock/`.

---

Original work, hand-written from scratch. © AXLN.
