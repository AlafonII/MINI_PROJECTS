# l-system

> both · 2026 · part of the [AXLN mini projects](../README.md)

An L-system (Lindenmayer system) is a tiny grammar that grows. You start with a single symbol, rewrite it over and over with a couple of fixed rules until you have a long string, then hand that string to a turtle: each character is a move (draw forward, turn, branch). The result is a fractal plant that draws itself stroke by stroke. Click to grow a fresh one with a new branch angle and a new random seed.

**Source:** [`lsystem.ts`](lsystem.ts) · **Run it:** see [below](#run-it).

---

## What an L-system is

An L-system has two parts: an *axiom* (the starting string) and a set of *production rules* (how each symbol is replaced on every pass). Here the axiom is the single symbol `"X"`, and there are exactly two rules:

```ts
const RULES: Record<string, string> = {
  X: "F+[[X]-X]-F[-FX]+X",
  F: "FF",
};
```

`X` rewrites into a whole branching template, and `F` doubles itself (`FF`). Any symbol with no rule, like `+`, `-`, `[`, and `]`, is left untouched. This is the classic Lindenmayer "fractal plant", and the magic is that the same handful of rules, applied repeatedly, produce all the structure: no plant shape is described directly, it only emerges from the rewriting.

## How the string is expanded

Expansion is pure string substitution, repeated `DEPTH` times:

```ts
const DEPTH = 5; // rewrite passes — fixed ceiling on recursion depth

const expand = (): string => {
  let s = "X";
  for (let i = 0; i < DEPTH; i++) {
    let o = "";
    for (const ch of s) {
      o += RULES[ch] ?? ch;
      if (o.length > MAXLEN) break;
    }
    s = o;
    if (s.length > MAXLEN) break;
  }
  return s;
};
```

Each pass walks the current string character by character, replaces every symbol with `RULES[ch]` (or keeps the character as-is via `?? ch`), and the concatenated result becomes the input for the next pass. Starting from `"X"` and running `5` passes turns one symbol into many thousands, and the string grows roughly exponentially, which is why there is a guard: `MAXLEN = 70000` caps the total number of symbols. The check runs both mid-pass (so a single rewrite cannot momentarily allocate a string many times larger than the cap) and after each pass, which bounds the string and the segment/leaf arrays built from it.

## How the turtle reads the string

The expanded string is a sequence of turtle commands. A turtle is just a position and a heading; it walks the string left to right and each symbol tells it what to do. The handling lives in `walk`:

```ts
let x = 0;
let y = 0;
let a = -Math.PI / 2; // heading: straight up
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
    if (s) { x = s.x; y = s.y; a = s.a; }
  } else if (ch === "X") {
    if (emit) leaves.push({ x, y });
  }
  // ...track bounds...
}
```

The alphabet, and what each symbol means to the turtle:

- **`F`** — draw forward one `step` in the current heading. The turtle advances from its position to `(x + cos(a)·step, y + sin(a)·step)` and records that line as a segment.
- **`+`** — turn left (counter-clockwise) by the branch angle: `a += turn`.
- **`-`** — turn right (clockwise) by the branch angle: `a -= turn`.
- **`[`** — push the current state `{ x, y, a }` onto the stack. This remembers where a branch started.
- **`]`** — pop the stack and restore that saved position and heading, so the turtle jumps back to where the branch forked and carries on. This is what lets one trunk sprout many sub-branches.
- **`X`** — does not move the turtle; it marks a growth tip, recorded as a *leaf* point and later drawn as a small accent dot.

The state **stack** is the key to branching. Without it the turtle would trace one continuous line; with `[` and `]` it can dive into a side branch, draw it, then rewind exactly to the fork and continue, which is precisely how a plant's recursive structure appears.

## Randomness and variation between plants

The grammar is fixed, but two things vary per plant. The branch angle is randomised each time:

```ts
const turn = ((18 + rand() * 16) * Math.PI) / 180;
```

so `turn` lands somewhere between 18° and 34°, which alone changes the silhouette quite a lot (tight and upright versus wide and sprawling). The randomness comes from `mulberry32`, a small deterministic seeded PRNG from the shared helpers, seeded via `nextSeed()`. On every click the sketch reseeds (`rand = mulberry32(nextSeed())`) and regrows, so each plant is reproducible from its seed but different from the last.

## How the graphics are made

The drawing is a hand-rolled Canvas 2D engine (no framework) built on the shared `_shared/util.ts` helpers: `setupCanvas` for a DPR-correct canvas, `readPalette` for the brand colours, and `startLoop` for the animation frame loop.

**Fit and centring.** The turtle walks the string twice. The first pass uses a unit `step` and only measures the bounding box of the whole plant (`emit` is false). From those bounds the code computes a `scale` so the plant fills about 80% of the width and 82% of the height:

```ts
const scale = Math.min((w * 0.8) / bw, (h * 0.82) / bh);
```

The second pass walks again at that real `step`, this time emitting the line segments and leaf points. Every point is then translated so the plant sits base-bottom-centred: horizontally centred, with its lowest tip near `h * 0.93`.

**Progressive draw.** Rather than dump the whole plant at once, the loop reveals it stroke by stroke. Each frame draws a slice of segments, with the slice size scaled to the plant's complexity so big and small plants finish in about the same time:

```ts
const PER_FRAME = () => Math.max(8, Math.round(segs.length / 90));
```

Segments are stroked in the ink colour (`pal.ink`) at `lineWidth = 1.2`, round caps, slightly translucent (`globalAlpha = 0.7`) so overlapping branches read softly. Once every segment is drawn, the leaf dots are filled in the accent colour (`pal.accent`) as small `2.2px` circles, giving the plant its tips.

**Reduced motion.** The sketch respects `prefers-reduced-motion`. When `reduced` is true it skips the click handler and the animation loop entirely: on the resize/setup callback it grows the plant and draws every segment and leaf in a single static pass (no stroke-by-stroke reveal, no autonomous animation), then returns a cleanup that just tears down the canvas.

## Run it

From the repo root:

```bash
npm install
npm run dev
```

then open `http://localhost:5173/lsystem/`.

Original work, hand-written from scratch. © AXLN.
