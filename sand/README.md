# ascii sand

> both · 2026 · part of the [AXLN mini projects](../README.md)

A falling-sand toy played out on a coarse ASCII grid. Press and hold (or drag) to pour a stream of characters from your cursor: each grain falls under gravity and heaps up against the grains below it, finding its own slope. Tap without dragging to cycle the glyph you are pouring; double-click to wipe the field. Most grains are ink, a sparse few are accent, so the heaps shimmer a little as they settle.

**Source:** [`sand.ts`](sand.ts) · **Run it:** see [below](#run-it).

---

## The cell grid

The world is a single flat `Uint8Array` called `grid`, indexed by `at(c, r) = c + r * cols`. Each cell holds one of three states: `EMPTY` (`0`), `INK` (`1`), or `HOT` (`2`). `HOT` is just an `INK` grain that draws in the accent colour.

`build()` decides how coarse the grid is. It aims for cells around `Math.min(w, h) / 48` CSS pixels (floored at 6px), works out `cols` and `rows` from the box size, and clamps them to `MAX_COLS` (140) and `MAX_ROWS` (110) so the simulation stays bounded (it is O(cols·rows) per frame). After the clamp it re-derives `cell` as `Math.max(w / cols, h / rows)` so the grid still fills the box exactly, even when a cap kicked in.

## The falling-sand rule

The whole simulation is `step()`, one tick of the classic falling-sand rule applied to every non-empty cell. For a grain at `(c, r)`:

1. **Straight down.** Look at the cell directly below (`below = at(c, r + 1)`). If it is `EMPTY`, move the grain there and clear the old cell. Done.
2. **Slip diagonally.** If straight down is blocked, the grain tries to slide one step down and to the side. The order is randomized per grain so heaps do not lean: `const left = Math.random() < 0.5` picks whether to try down-left or down-right *first*, into `a` and `b`:

   ```ts
   const left = Math.random() < 0.5;
   const a = left ? c - 1 : c + 1;
   const b = left ? c + 1 : c - 1;
   if (a >= 0 && a < cols && grid[at(a, r + 1)] === EMPTY) {
     grid[at(a, r + 1)] = v;
     grid[i] = EMPTY;
   } else if (b >= 0 && b < cols && grid[at(b, r + 1)] === EMPTY) {
     grid[at(b, r + 1)] = v;
     grid[i] = EMPTY;
   }
   ```

   It moves into `a` if that diagonal is in bounds and empty, otherwise `b`, otherwise the grain stays put (it is at rest, resting on its neighbours).

That single down-else-diagonal rule is what produces a heap and its **angle of repose**: a grain only keeps sliding sideways while there is open space below and to the side, so the pile naturally settles into a stable slope instead of a vertical column or a flat puddle.

## Scan order

The grid is scanned **bottom-up**: the row loop runs `for (let r = rows - 2; r >= 0; r--)` (starting one row above the floor, since the bottom row can never fall further), and within each row columns go left to right. Scanning from the bottom means a grain that moves down this tick is not visited again the same tick, so each grain moves at most one cell per frame and grains do not "teleport" down a whole open column in a single step.

## Pouring from the cursor

While the pointer is held, the loop calls `pour(pourX, pourY)` every frame. `pour()` converts the pointer position to a cell, then sprays a small brush of radius `BRUSH` (2 cells) around it. The brush is deliberately loose: each candidate cell is skipped 55% of the time (`if (Math.random() < 0.55) continue`) so the stream looks grainy rather than a solid block, it never overwrites a cell that is already filled, and it stops once `added` hits `POUR_PER_FRAME` (46 grains/frame) so a fast machine cannot dump an unbounded amount at once. Each new grain is `HOT` with 12% probability, otherwise `INK`.

Pointer handling is plain: `pointerdown` sets `pouring = true` and resets a `moved` counter, `pointermove` increments `moved` and updates `pourX` / `pourY`, and `pointerup` ends the pour.

## Tap to change the grain

`up()` watches that `moved` counter to tell a *tap* from a *drag*: if the pointer went down and up with `moved < 3`, it treats it as a tap and advances the glyph, `glyph = (glyph + 1) % GLYPHS.length`. The glyphs cycle through `GLYPHS = ["▓", "#", "@", "o", "."]`, so each tap changes the character every grain is drawn with. A genuine pour (with movement) just stops pouring and leaves the glyph alone. A `dblclick` clears everything with `grid.fill(EMPTY)`.

## How the graphics are made

Rendering is one pass in `render()` over the whole grid. The canvas is filled with `pal.bg`, then the font is set once to `${Math.round(cell * 1.04)}px ${fonts.mono}` (the brand mono family, resolved by `readFonts()` because `ctx.font` cannot take a CSS `var()`), with `textAlign` / `textBaseline` both centered so each glyph sits in the middle of its cell.

Then it walks every cell: `EMPTY` cells are skipped, and any filled cell is drawn as the *current* glyph `ch = GLYPHS[glyph]` at its cell centre (`c * cell + half`, `r * cell + half`). The colour is the only thing that varies per grain, `ctx.fillStyle = v === HOT ? pal.accent : pal.ink`, so the heap reads as mostly ink with the occasional accent fleck. Because the glyph is read fresh from `GLYPHS[glyph]` each frame, changing the grain with a tap instantly re-skins every existing grain too. The palette comes from `readPalette()`, which pulls the brand design tokens, so the sketch always matches the site.

## Reduced motion

The sketch respects `prefers-reduced-motion`. When `reduced` is true it never starts the animation loop: instead the resize handler calls `fillHeap()` once to seed a static, rounded heap (column heights follow a `0.62 - d*d*0.5` profile from centre to edge, sprinkled with `HOT` grains) and renders a single frame. There is no pouring and no simulation, just one calm picture.

## Run it

From the repo root:

```bash
npm install
npm run dev
```

then open `http://localhost:5173/sand/`.

Original work, hand-written from scratch. © AXLN.
