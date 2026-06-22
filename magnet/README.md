# letter magnet

> design · 2026 · part of the [AXLN mini projects](../README.md)

A lattice of monospace letters sitting at rest. Move your cursor near them and they get shoved away like iron filings, the push falling off to nothing at the edge of the magnet's reach. Leave, and a spring eases every letter back into its slot until the field settles. Drag the cursor around to keep pushing the field.

**Source:** [`magnet.ts`](magnet.ts) · **Run it:** see [below](#run-it).

---

## How it works

The field is built on a grid. Each cell sits `CELL = 30`px apart, centred in the box, capped at `MAX_LETTERS = 700`. Every letter `L` stores its rest slot (`rx`, `ry`), a live position (`x`, `y`), a velocity (`vx`, `vy`), and a glyph picked from `GLYPHS = "axln"` by a seeded `mulberry32` PRNG.

Each frame, two forces act on every letter:

- **Spring return** toward its rest slot: `ax = (l.rx - l.x) * K`, `ay = (l.ry - l.y) * K`, with stiffness `K = 0.06`.
- **Magnet repulsion**, only while the pointer is `active` and the letter is inside the radius `R = 110`px. With `d` the distance to the cursor and `fall = 1 - d / R`, the push is `f = (FORCE * fall * fall) / d2` (where `FORCE = 1400` and `d2` is the squared distance), added along the outward vector `dx, dy`. The `fall * fall` term means the force fades smoothly to zero at the radius edge.

Velocity is then integrated with damping: `l.vx = (l.vx + ax) * DAMP` (`DAMP = 0.82`), and `l.x += l.vx` (same for `y`). The damping bleeds off energy so the field always settles back to rest.

## How it is drawn

The whole field is repainted each frame over a `pal.bg` fill, in `FONT_PX = 17`px mono, centre-aligned. Each letter is tinted by how far it has been displaced from home (`disp = hypot(l.x - l.rx, l.y - l.ry)`): actively-shoved letters (`disp > 14`) draw in `pal.accent`, settling ones (`disp > 4`) in `pal.ink`, and letters at rest in the faint `pal.ink35`, so the force field reads at a glance.

Under `prefers-reduced-motion` (`reduced`), there is no loop and no magnet: the lattice is built and drawn as a single static frame, redrawn only when the canvas resizes.

## Run it

From the repo root:

```bash
npm install
npm run dev
```

then open `http://localhost:5173/magnet/`.

Original work, hand-written from scratch. © AXLN.
