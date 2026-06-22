# drag to type

> both · 2026 · part of the [AXLN mini projects](../README.md)

Press and drag anywhere on the canvas and a phrase types itself out wherever your pointer goes, quicker as you move. Let go and the words stay put. It is writing made physical: you paint with letters instead of a brush, and each glyph rotates to follow the direction of your drag. A bare tap on empty space clears the canvas and starts the phrase over.

**Source:** [`dragtype.ts`](dragtype.ts) · **Run it:** see [below](#run-it).

---

## How it works

The phrase is a single string, `PHRASE = "you make it as you go — "`, consumed one character at a time. An index `idx` walks through it (`PHRASE[idx % PHRASE.length]`), so when the text runs out it simply loops back to the start and keeps going: the longer or faster you drag, the more of the phrase gets written.

Placement is driven by distance, not time. On every `pointermove` the travel since the last sample is added to an accumulator `acc`, and a glyph is stamped each time `acc` crosses `STEP` (16 px of drag travel). So a slow drag lays down tight, evenly spaced letters; a fast drag spreads them out and consumes the phrase quicker. Each stamp records its position and a baseline angle `a` (the drag direction), then pushes onto the `glyphs` ring buffer. `EMIT_CAP` (24) limits how many glyphs a single frame can emit so a fast flick cannot dump the whole phrase at once. Spaces are skipped (`skip`) rather than stamped, and the newest glyph is flagged `hot` so it draws in the accent colour.

Letters persist once placed: the buffer holds up to `MAX_GLYPHS` (600), and only when it overflows do the oldest entries `shift` off the front (they also fade with `age` as the buffer fills). Lifting the pointer keeps the trail; tapping without moving (`down && !moved`) clears `glyphs` and resets `idx` to 0.

## How it is drawn

Every frame `render` repaints the background (`pal.bg`) and redraws each glyph with hand-rolled Canvas 2D: `ctx.translate` to its `x, y`, `ctx.rotate(g.a)` to tilt it along the drag, then `fillText`. Colour comes from the brand palette read via `readPalette` (accent for the `hot` glyph, a muted `ink55` every 11th letter, plain `ink` otherwise), at `SIZE` (18 px) in the monospace family from `readFonts`. Under reduced motion no live loop runs: `drawStatic` writes the phrase once along a gentle sine curve and leaves it as a still frame.

## Run it

From the repo root:

```bash
npm install
npm run dev
```

then open `http://localhost:5173/dragtype/`.

Original work, hand-written from scratch. © AXLN.
