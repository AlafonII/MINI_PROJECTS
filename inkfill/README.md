# draw to fill

> both · 2026 · part of the [AXLN mini projects](../README.md)

Scribble any closed shape with your finger (or mouse) and let go: the inside floods with mono type. Draw a blob, a heart, your initials, whatever outline you make gets packed full of characters. The live stroke trails the pointer in accent orange while you draw, and on release the enclosed region fills with the cycled letters of `WORD` (`"AXLN "`). The three most recent shapes are kept (`MAX_SHAPES`), with the oldest evicted as you add more.

**Source:** [`inkfill.ts`](inkfill.ts) · **Run it:** see [below](#run-it).

---

## How it is drawn

While you drag, `onMove` records the pointer path into `live`, a `Pt[]` polygon. Points are decimated (a new point is only pushed once you have moved at least `STEP` px from the last one) and the path is capped at `MAX_PTS`. On `pointerup`, `onUp` commits the path as a `Shape` if it has at least 3 points, then `fillShape` floods it.

The interior test is an even-odd (ray-casting) point-in-polygon function, `inside(pts, x, y)`: for each candidate point it counts polygon-edge crossings and toggles a `hit` flag, returning true when the point is enclosed. `fillShape` computes the polygon's bounding box, picks a grid `cell` size that keeps the total cell count under `MAX_CELLS` (and at least `MIN_CELL` px), then scans that grid: for every cell centre `(cx, cy)` it calls `inside`, and where the centre is inside it stamps the next glyph from `WORD` (cycled via `k++ % WORD.length`, spaces skipped). One row in four is drawn in `accent` orange (`row % 4 === 0`) for a little heat; a faint closed outline (`ink18`) is left behind the fill.

## Reduced motion

When `reduced` is set, the sketch skips all pointer handlers and instead calls `drawStatic` once: a pre-defined wobbly blob is generated and run through the same `fillShape`, so you see a single filled composition with no interaction or animation.

## Run it

From the repo root:

```bash
npm install
npm run dev
```

then open `http://localhost:5173/inkfill/`.

Original work, hand-written from scratch. © AXLN.
