# reaction-diffusion

> both · 2026 · part of the [AXLN mini projects](../README.md)

A field of characters that grows the spots, stripes and coral that Alan Turing predicted underlie natural patterning. Two virtual chemicals diffuse across a coarse grid and react with each other: one is fed in, the other is killed off, and the balance between those rates settles into a Turing pattern. It is the Gray-Scott model run on plain typed arrays with a Laplacian stencil, no libraries, rendered as an ASCII density field.

**Source:** [`reactdiff.ts`](reactdiff.ts) · **Run it:** see [below](#run-it).

---

## The model

Gray-Scott tracks two chemical concentrations across a grid: `U` (the substrate that is fed in) and `V` (the catalyst that reacts and is killed off). Both are stored as `Float32Array`s, one cell per grid square, with a second buffer each (`U2`, `V2`) for double-buffering. A cell at `(x, y)` is reached through a flat index helper:

```ts
const idx = (x: number, y: number) => y * gw + x;
```

The grid (`gw` × `gh`) is sized to the canvas at `CELL = 9` px per cell, then clamped so a huge canvas cannot balloon the cell count:

```ts
gw = Math.max(8, Math.min(MAX_GW, Math.ceil(w / CELL))); // MAX_GW = 200
gh = Math.max(8, Math.min(MAX_GH, Math.ceil(h / CELL))); // MAX_GH = 150
```

`seed()` resets the field to `U = 1` everywhere, `V = 0` everywhere, then drops a handful (`3 + random` up to 5) of small circular blobs of `V` near the centre. Those blobs are the catalyst that the reaction needs to get going.

## The Gray-Scott update

Each call to `step()` advances the whole interior of the grid by one tick. For every cell it reads the local concentrations `u` and `v`, computes a diffusion term for each chemical (the Laplacian, see below), and applies the standard Gray-Scott equations:

```ts
const uvv = u * v * v;
U2[i] = clamp(u + (DU * lapU - uvv + F * (1 - u)), 0, 1);
V2[i] = clamp(v + (DV * lapV + uvv - (F + k) * v), 0, 1);
```

Reading those term by term:

- **Diffusion** spreads each chemical into its neighbours: `DU * lapU` and `DV * lapV`. The two diffusion rates differ, `DU = 0.16` and `DV = 0.08`, so `U` spreads twice as fast as `V`. That mismatch is what makes patterns form rather than blur into a flat wash.
- **Reaction** is the `uvv = u * v * v` term: one unit of `U` plus two units of `V` produce three units of `V` (the classic A + 2B -> 3B autocatalysis). It is subtracted from `U` and added to `V`, so the reaction consumes substrate and breeds catalyst.
- **Feed** `F * (1 - u)` tops `U` back up toward 1, replenishing the substrate the reaction eats.
- **Kill** `(F + k) * v` removes `V`, draining the catalyst so it does not run away.

Both results are passed through `clamp(..., 0, 1)` to keep concentrations in range, then the buffers are swapped so the freshly computed `U2`/`V2` become the live `U`/`V` for the next step:

```ts
[U, U2] = [U2, U];
[V, V2] = [V2, V];
```

The feed rate `F` and kill rate `k` come from the active preset, and they are the whole story: small changes in this pair tip the system into completely different Turing regimes.

## Feed/kill recipes

Four presets each grow a different pattern. The values are exactly the famous Gray-Scott coordinates:

```ts
const PRESETS = [
  { name: "coral",   F: 0.0545, k: 0.062  },
  { name: "mitosis", F: 0.0367, k: 0.0649 },
  { name: "spots",   F: 0.03,   k: 0.062  },
  { name: "maze",    F: 0.029,  k: 0.057  },
];
```

Clicking advances `preset` to the next recipe (`(preset + 1) % PRESETS.length`) and reseeds, so each click restarts the simulation in a new regime. The current recipe name is printed in the corner as `gray-scott · <name>`.

## The Laplacian stencil

Diffusion needs to know how much each cell differs from the average of its surroundings: that is the discrete Laplacian, computed by convolving a 3×3 stencil over each cell's eight neighbours. The weights are applied inline for both chemicals:

```ts
const lapU =
  U[i - 1]      * 0.2  +  // left
  U[i + 1]      * 0.2  +  // right
  U[i - gw]     * 0.2  +  // up
  U[i + gw]     * 0.2  +  // down
  U[i - gw - 1] * 0.05 +  // diagonals
  U[i - gw + 1] * 0.05 +
  U[i + gw - 1] * 0.05 +
  U[i + gw + 1] * 0.05 -
  u;                      // centre weight −1
```

So the kernel is `0.2` on the four orthogonal neighbours, `0.05` on the four diagonals, and `-1` on the centre cell itself. The weights sum to zero, which is what a Laplacian should do: in a perfectly uniform patch the term is `0` (no diffusion), and a cell only gains or loses chemical where it differs from its neighbourhood. The loop runs over `1 .. gh - 1` and `1 .. gw - 1`, leaving a one-cell border untouched so the stencil never reads off the edge of the array.

## How the graphics are made

There is no separate display buffer: `render()` walks the grid and draws one character per cell straight onto a Canvas 2D context, using the shared `setupCanvas` helper (DPR-correct sizing, all drawing in CSS pixels).

A cell's character comes from quantising the catalyst concentration `V` to a position on a 10-step ramp from sparse to dense:

```ts
const RAMP = " .:-=+*#%@";
const v = V[idx(x, y)];
if (v < 0.04) continue;                                  // skip near-empty cells
const r = Math.min(RAMP.length - 1, Math.floor(v * RAMP.length));
ctx.fillText(RAMP[r], x * CELL, y * CELL);
```

Low `V` picks a light glyph (`.` `:` `-`), high `V` picks a heavy one (`#` `%` `@`), so denser chemical reads as a darker mark. Colour is bucketed by the same value, pulling brand tokens straight from the design system via `readPalette()`:

```ts
ctx.fillStyle = v > 0.5 ? pal.accent : v > 0.28 ? pal.ink : pal.ink55;
```

Strong reaction fronts (`v > 0.5`) are tinted the accent orange, mid values are inked, and the faint trailing edges are a muted ink. The glyphs are set in the brand mono font resolved through `readFonts()` (canvas `ctx.font` cannot take a CSS `var()`, so the helper hands back a concrete family list). A small corner label names the current preset.

Per animation frame the loop runs `STEPS_PER_FRAME = 8` simulation steps before a single `render()`, so the pattern visibly evolves at roughly eight sim ticks per painted frame.

## Cursor and clicks

- **Move the cursor:** `inject()` maps the pointer to a grid cell and floods a small 2-cell radius of that cell with `V = 1`, seeding fresh catalyst. The reaction then grows new pattern outward from wherever you point.
- **Click:** cycles to the next feed/kill preset, reseeds the field, and (under reduced motion) re-runs the simulation. Each click is effectively a fresh experiment in a new pattern regime.

## Reduced motion

When `reduced` is set, the sketch does not animate. On setup (and on each resize or click) it runs a fixed batch of `600` steps from the seeded blobs and paints exactly one frame, so the pattern is fully settled and static. The cursor `inject` handler returns early under reduced motion, so there is no autonomous or pointer-driven movement.

## Run it

From the repo root:

```bash
npm install
npm run dev
```

then open `http://localhost:5173/reactdiff/`.

---

Original work, hand-written from scratch. © AXLN.
