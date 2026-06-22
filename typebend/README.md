# warp type

> design · 2026 · part of the [AXLN mini projects](../README.md)

A wall of mono glyphs (the word `axln` tiled across a grid) that swells wherever you point, like a magnifying lens you slide around. Move the cursor over it and the type bulges: cells near the pointer push outward and grow, falling off smoothly with distance, so dragging makes a travelling lens roll across the letters. It is type you can push on.

**Source:** [`typebend.ts`](typebend.ts) · **Run it:** see [below](#run-it).

---

## How it is drawn

`build()` lays out a bounded grid of glyph cells, tiling the phrase `WORD = "axln "` continuously across rows (the space is skipped, so no glyph is drawn for it). The cell size starts at `CELL` (26 css px, floored by `MIN_CELL = 18`) and grows by 2px at a time until the total cell count fits under `MAX_CELLS = 2500`, which keeps the per-frame cost bounded no matter how large the canvas is. Each `Cell` stores its resting centre (`cx`, `cy`) and its character.

## The lens

Every frame, `render(lx, ly)` recentres the bulge on the lens point. For each cell it measures the distance `d` from the pointer (`d = Math.hypot(dx, dy)`) and computes a falloff:

```js
const R = cell * 5.5;          // lens radius (css px)
const f = 1 - smoothstep(0, R, d);
```

`f` is the smoothstep-based lens weight: 1 right at the pointer, easing smoothly to 0 at the rim `R`. It drives three effects together. The glyph is shoved radially outward by `shove = f * PUSH * cell` (with `PUSH = 0.55`, the displacement is added along `dx/d`, `dy/d`), it is swelled from `BASE = 15` px toward `BASE * SWELL` (`SWELL = 1.9`) via `size = BASE * (1 + (SWELL - 1) * f)`, and it is tinted: the hottest glyphs (`f > 0.72`) take `pal.accent`, mid weights take `pal.ink`, and the rest fade to `pal.ink55`, with alpha rising from 0.45 toward 1 as `f` grows. Cells outside the radius (`f` near 0) stay at their resting size, position and muted colour.

When the pointer is not active the lens rests at the canvas centre (`w / 2`, `h / 2`). Under reduced motion the live loop is skipped entirely: a single frozen frame is rendered with the bulge parked off-centre at `(w * 0.5, h * 0.42)`, so the still image still shows the lens without any animation.

## Run it

From the repo root:

```bash
npm install
npm run dev
```

then open `http://localhost:5173/typebend/`.

Original work, hand-written from scratch. © AXLN.
