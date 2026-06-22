# elastic type

> design · 2026 · part of the [AXLN mini projects](../README.md)

The word `stretch` hangs in the display face, each letter strung from its own rest slot by a spring. Press on (or near) a letter and drag: it chases your finger, the whole word bows like rubber as its neighbours get tugged along, and the moment you let go it springs back, overshoots, and wobbles to rest. Pull one out far and it twangs home.

**Source:** [`springword.ts`](springword.ts) · **Run it:** see [below](#run-it).

---

## The spring-mass model

Every glyph is an `L` carrying a live position (`x`, `y`), a velocity (`vx`, `vy`), and a fixed rest slot (`rx`, `ry`) laid out along the horizontal centre line in `layout()`. Each frame, `step()` integrates a tiny bit of physics per letter:

- **Hooke's law toward home:** the acceleration starts as `(rx - x) * K` and `(ry - y) * K`, a spring force proportional to displacement, with stiffness `K = 0.05`.
- **Neighbour coupling:** each letter also feels its left and right neighbour's displacement via `COUPLE = 0.012`, so a hard pull on one bows the whole word instead of plucking a single character.
- **Grabbing:** while a letter is held (`i === grabbed`), it gets a strong extra pull toward the pointer `tip`, scaled by `PULL = 0.32`, which pins it to your finger while the rest react through the coupling.
- **Damping:** velocity is multiplied by `DAMP = 0.86` each substep, bleeding energy so the wobble settles cleanly rather than ringing forever.

Integration is semi-implicit Euler: `vx = (vx + ax) * DAMP`, then `x += vx`. It runs `SUBSTEPS = 4` substeps per frame (hard-capped at `MAX_SUBSTEPS = 8`), and as anti-explosion guards each velocity is clamped to `±VMAX` (90) and each position to the canvas inflated by `MARGIN` (40). Grabbing in `onDown` picks the nearest glyph whose box, inflated by `GRAB_PAD = 26`, contains the pointer.

## How it is drawn

`draw()` repaints the brand background and renders each glyph with `fillText` at its live `x, y` in `fonts.display`, sized in `layout()` to fill about 84% of the width. The single most-displaced letter (beyond a small threshold) tints to `pal.accent`; the rest stay `pal.ink`. Colours and the font come straight from the site's design tokens via `readPalette()` / `readFonts()`. Under reduced motion the engine skips the loop entirely and paints one undistorted, motionless frame (redrawn on resize).

## Run it

From the repo root:

```bash
npm install
npm run dev
```

then open `http://localhost:5173/springword/`.

Original work, hand-written from scratch. © AXLN.
