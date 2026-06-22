# ascii torus

> both · 2026 · part of the [AXLN mini projects](../README.md)

The famous spinning ASCII "donut", rebuilt from scratch on a Canvas-2D engine. A 3-D torus turns under a fixed light, and the brightness of each point on its surface is mapped onto a ramp of monospace characters: faint glyphs where the surface dips away from the light, dense ones where it faces straight into it. Everything is computed per frame from the torus geometry, so the highlight crawls across the shape as it rotates.

**Source:** [`torus.ts`](torus.ts) · **Run it:** see [below](#run-it).

---

## What you're looking at

The sketch never draws lines or fills polygons. It walks the continuous surface of a torus, projects thousands of surface samples down to a grid of character cells, and for each cell keeps the brightest character that the nearest visible piece of surface deserves. The result reads as a shaded 3-D object even though it is just text on a `<canvas>`.

The engine follows the shared mini-projects contract: `mount(container, { reduced }) => cleanup`. It owns a DPR-correct canvas via `setupCanvas`, reads brand colours and fonts from CSS tokens via `readPalette` / `readFonts`, and drives its animation with `startLoop` (all from [`../_shared/util.ts`](../_shared/util.ts)).

## The character ramp

The whole image is built from twelve glyphs, ordered from dimmest to brightest:

```ts
const RAMP = ".,-~:;=!*#$@";
```

Index `0` (`.`) is the darkest mark and index `11` (`@`) is the brightest. Choosing a glyph for a surface point is just a matter of turning its luminance into an index into this string.

## The glyph grid and its sizing

The canvas is divided into square character cells. On every resize the cell size `cs` is chosen from the smaller canvas dimension and clamped to a sensible range:

```ts
cs = Math.max(8, Math.min(15, Math.round(Math.min(w, h) / 42)));
cols = Math.max(1, Math.min(MAX_COLS, Math.floor(w / cs)));
rows = Math.max(1, Math.min(MAX_ROWS, Math.floor(h / cs)));
```

`MAX_COLS = 220` and `MAX_ROWS = 160` are hard ceilings: both the renderer and the depth buffer are `O(cols * rows)`, so the caps stop a very large canvas from allocating and iterating over millions of cells. At normal sizes the grid stays well under them.

Two flat typed arrays back the grid, one cell per entry:

- `zbuf` (`Float32Array`) is the **z-buffer**: it stores a depth key per cell.
- `cbuf` (`Int8Array`) stores the chosen **ramp index** per cell (`-1` means "empty").

The projection scale `K1 = (cols * 5 * 3) / (8 * 3)` is derived from the column count so the donut fills a consistent fraction of the width regardless of resolution (the `R1 + R2 = 3` factored into the constant matches the torus radii used below).

## How the graphics are made

### Two rotation angles

`render(A, B)` takes two angles. `A` rotates the torus about the x-axis and `B` rotates it about the z-axis. The animation loop feeds them off the elapsed time `t`, at slightly different rates so the tumble never repeats trivially:

```ts
const stop = startLoop((t) => {
  render(t * 0.9, t * 0.55);
}, false);
```

Both cosines and sines are computed once per frame up front (`cA, sA, cB, sB`) and reused for every surface sample.

### Generating each surface point

A torus is a circle of radius `R1` swept around a larger circle of radius `R2`. The code uses `R2 = 2` and `R1 = 1` (the tube cross-section). Two nested loops sweep the two surface parameters:

- `th` (theta) runs around the tube cross-section, `0 → 6.283` in steps of `0.07`.
- `ph` (phi) runs around the central ring, `0 → 6.283` in steps of `0.02`.

For each `(th, ph)` pair, a point in the tube's local plane is `(ox, 0)` where `ox = 2 + ct` (`R2` plus the cross-section offset `cos th`), with height `st = sin th`. Sweeping that around the ring by `ph` gives the un-rotated 3-D point:

```ts
const ox = 2 + ct;      // R2 = 2, R1 = 1
const x3 = ox * cp;
const y3 = ox * sp;
const z3 = st;
```

That point is then spun by the two frame angles, first about the x-axis by `A`, then about the z-axis by `B`:

```ts
const px = x3;
const py = y3 * cA - z3 * sA;
const pz = y3 * sA + z3 * cA;
const rx = px * cB - py * sB;
const ry = px * sB + py * cB;
```

`(rx, ry, pz)` is the surface point in camera space.

### Perspective projection to the screen

The viewer sits a fixed distance back: the depth offset `K2 = 5` is added to `pz`, and the reciprocal `ooz = 1 / (pz + 5)` is the "one over z" perspective factor (larger for nearer points). Multiplying the camera-space x and y by `K1 * ooz` projects them, then they are offset to the grid centre. The y term is halved and negated so character cells (taller than they are wide) stay roughly proportional and screen-y points downward:

```ts
const ooz = 1 / (pz + 5);   // K2 = 5
const sxp = Math.floor(cols / 2 + K1 * ooz * rx);
const syp = Math.floor(rows / 2 - (K1 * 0.5) * ooz * ry);
if (sxp < 0 || sxp >= cols || syp < 0 || syp >= rows) continue;
```

Samples that land off the grid are skipped.

### The depth test (occlusion)

Many surface samples can project into the same character cell, including points on the far side of the donut hidden behind nearer ones. Because `ooz` grows as a point gets closer, it doubles as the depth key. A sample only wins its cell if it is nearer than whatever is already there:

```ts
const idx = sxp + syp * cols;
if (ooz > zbuf[idx]) {
  zbuf[idx] = ooz;
  // ... store the glyph for this cell
}
```

`zbuf` is cleared to `0` at the top of each frame (`zbuf.fill(0)`), so the first sample to reach any cell always passes, and only nearer samples overwrite it afterward. This is what lets the front of the torus correctly hide the back.

### Luminance from the surface normal

The shading is real lighting, not a texture. Each surface point has an outward normal, and the brightness is that normal dotted with a fixed light direction of `(0, 1, -1)`. After the same x-then-z rotation is applied to the normal, only its rotated y and z components matter for this light:

```ts
const ny = ct * sp * cA - st * sA;
const nz = ct * sp * sA + st * cA;
const lum = (ny - nz) * 0.7071;
```

`ny - nz` is exactly the dot product with `(0, 1, -1)`, and `0.7071` (≈ `1/√2`) normalises the light vector so `lum` lands in roughly `[-1, 1]`. Points facing the light come out positive (bright); points turned away come out negative (dark).

### Quantising luminance onto the ramp

The winning luminance for a cell is scaled across the ramp, nudged up by `+2`, and clamped to a valid index:

```ts
const li = Math.max(0, Math.min(RAMP.length - 1, Math.floor(lum * (RAMP.length - 1)) + 2));
cbuf[idx] = li;
```

So `lum` near its maximum picks `$` / `@` near the end of `RAMP`, while dim or away-facing points fall to `.` / `,` at the start. The `+2` bias lifts the floor a little so the shape stays legible rather than collapsing into the darkest glyphs.

### Painting the cells

After the geometry pass, the frame is cleared to the brand background and the grid is drawn cell by cell. Empty cells (`li < 0`) are skipped; the rest pick a brand colour by how bright the glyph is, so the hottest highlights read in the accent colour:

```ts
ctx.fillStyle = li >= RAMP.length - 3 ? pal.accent : li <= 2 ? pal.ink35 : pal.ink;
ctx.fillText(RAMP[li], c * cs, r * cs);
```

The brightest glyphs (`#`, `$`, `@`) glow in `pal.accent`, the dimmest two (`.`, `,`) sit in the muted `pal.ink35`, and everything between is the main `pal.ink`. Because all colours come from CSS tokens, a brand token change recolours the donut automatically.

## Reduced motion

When `reduced` is true the sketch does not animate. Instead of starting the rAF loop it renders a single static, well-lit frame and redraws that same frame after every resize:

```ts
if (reduced) {
  stage.onResize(() => render(0.7, 1.3));
  return () => stage.destroy();
}
```

The fixed angles `(0.7, 1.3)` give a pleasant three-quarter view of the donut, and re-rendering on resize handles the `ResizeObserver`'s initial fire (which would otherwise leave the freshly recomputed grid blank).

## Run it

From the repo root:

```bash
npm install
npm run dev
```

then open `http://localhost:5173/torus/`.

Original work, hand-written from scratch. © AXLN.
