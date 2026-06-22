# game of life

> both · 2026 · part of the [AXLN mini projects](../README.md)

Conway's Game of Life, running as a Canvas-2D sketch. The grid starts as a random soup, and every generation each cell lives, dies, or is born from four simple rules about how many of its eight neighbours are alive. Click or drag anywhere to paint living cells in and watch the patterns spread, collide, and settle. Newborn cells flash in the accent colour for a generation before cooling to ink.

**Source:** [`life.ts`](life.ts) · **Run it:** see [below](#run-it).

---

## The grid

The board is a flat typed array, not a 2D matrix. `build()` works out the cell pitch `cp` from the canvas size (clamped to 7-14 px), derives the column and row counts (`cols`, `rows`, each capped at `MAX_COLS = 200` / `MAX_ROWS = 150` so a huge canvas can never explode the cell count), then allocates three `Uint8Array`s of `cols * rows` bytes:

- `cur` holds the current generation (1 = alive, 0 = dead).
- `nxt` is the scratch buffer the next generation is written into.
- `age` counts how many generations each live cell has survived, used purely for colour.

`seed()` fills `cur` with a sparse random soup (`Math.random() < 0.16`, so roughly 16% of cells start alive) and copies that into `age`.

A single helper maps a 2D cell coordinate to a flat index and makes the world toroidal at the same time:

```ts
const idx = (c, r) => ((c + cols) % cols) + ((r + rows) % rows) * cols;
```

The `% cols` / `% rows` wrap means the grid has no edges: a glider that slides off the right comes back on the left, and the top and bottom wrap the same way. The `+ cols` / `+ rows` before the modulo keeps negative coordinates positive.

## The generation step

`step()` is where the rules live. For every cell it counts the eight surrounding neighbours by looping over the 3x3 block of offsets and skipping the centre (`if (dc || dr)`), summing the live cells through the wrapping `idx`:

```ts
let n = 0;
for (let dr = -1; dr <= 1; dr++)
  for (let dc = -1; dc <= 1; dc++)
    if (dc || dr) n += cur[idx(c + dc, r + dr)];
```

Because the cells are 0/1 bytes, adding them up *is* the live-neighbour count. The next state for cell `i` is then a direct transcription of Conway's rules:

```ts
nxt[i] = cur[i] ? (n === 2 || n === 3 ? 1 : 0) : n === 3 ? 1 : 0;
```

Read it as two cases:

- **A live cell** (`cur[i]` is 1) stays alive only with `n === 2 || n === 3` neighbours. Otherwise it dies, from loneliness (fewer than 2) or overcrowding (more than 3).
- **A dead cell** (`cur[i]` is 0) is born only with exactly `n === 3` neighbours, and stays dead otherwise.

Once the whole `nxt` buffer is filled, the two buffers are swapped by reference rather than copied:

```ts
const t = cur;
cur = nxt;
nxt = t;
```

`nxt` now holds the old generation and gets overwritten on the next step, so the two `Uint8Array`s ping-pong forever with zero allocation per frame. Finally `age` is updated: surviving cells increment their age (clamped to 255), and dead cells reset to 0.

The loop only advances a generation when `STEP = 0.09` seconds have passed since the last one, so the simulation ticks at a readable speed regardless of frame rate.

## Painting

Pointer handling lets you draw into the soup. `paint()` converts the event's client coordinates into a cell using the same `cp` pitch, and if it lands inside the grid it sets that cell alive (`cur[i] = 1`) and resets its `age` to 1 so it renders as a fresh newborn. `pointerdown` starts a `drawing` stroke, `pointermove` keeps painting while the button is held, and `pointerup` (on `window`, so releasing outside the canvas still counts) ends it. Click for a single cell, drag for a line of them.

## How the graphics are made

Each frame `render()` repaints the background with the brand `pal.bg`, then walks every cell in `cur` and draws only the live ones as filled squares:

```ts
const s = Math.max(2, cp - 1);
...
ctx.fillStyle = age[i] <= 1 ? pal.accent : age[i] < 5 ? pal.ink : pal.inkMuted;
ctx.fillRect(c * cp, r * cp, s, s);
```

A cell sits at `c * cp, r * cp` and is drawn at size `s` (one pixel smaller than the pitch), which leaves a thin gap between squares and gives the board its grid-of-dots look. The fill colour is driven by `age`: a cell on its first generation (`age <= 1`) glows in `pal.accent`, a young cell (`age < 5`) is solid `pal.ink`, and anything older settles to the quieter `pal.inkMuted`. The palette itself comes from `readPalette()`, which reads the site's design tokens, so the sketch always matches the brand colours.

## Reduced motion

The sketch respects `prefers-reduced-motion`. When `reduced` is true it never starts the animation loop: it sets up the canvas and pointer handlers, then returns early. The grid stays frozen on its seeded soup, and painting still works (each `paint()` calls `render()` itself so the cell you draw appears immediately), but generations do not advance on their own.

## Run it

From the repo root:

```bash
npm install
npm run dev
```

then open `http://localhost:5173/life/`.

Original work, hand-written from scratch. © AXLN.
