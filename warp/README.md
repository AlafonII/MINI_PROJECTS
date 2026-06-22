# warp

> both · 2026 · part of the [AXLN mini projects](../README.md)

A starfield rushing toward you. Every star streaks out from a vanishing point and stretches into a speed-trail as it flies past, and the whole field fades against the page so the trails leave soft contrails behind them. Move the cursor to steer: the vanishing point follows your pointer, so the flight banks and the stars fan out from wherever you're looking. Click to kick the throttle.

**Source:** [`warp.ts`](warp.ts) · **Run it:** see [below](#run-it).

---

## What you're looking at

Each star is a tiny point floating in front of you with a depth value `z`. Every frame that depth shrinks (the star drifts toward the viewer), and a perspective projection divides its position by `z` so near stars sweep outward fast and far stars barely move. When a star passes you (or flies off the edge), it respawns far away again, so the field never empties.

Two things are under your control:

- **Steering** — the projection centre (the vanishing point) tracks the cursor, so moving the pointer swings where the stars stream from.
- **Throttle** — a click sets `boost = 1`, briefly multiplying the flight speed, then it decays back down.

## How the stars are stored

A `Star` is a small bag of numbers:

```ts
interface Star {
  x: number;   // lateral offset in projection space
  y: number;   // vertical offset in projection space
  z: number;   // depth: smaller = closer to the viewer
  pz: number;  // previous-frame depth, for the trail
  hot: boolean; // a few stars are accent-coloured
}
```

`x` and `y` are not pixels. They live in a small normalised space centred on zero, and the perspective divide turns them into screen pixels each frame. `reset(s)` (re)places a star far away with a fresh random position:

```ts
s.x = (Math.random() - 0.5) * 1.2;   // roughly -0.6 .. 0.6
s.y = (Math.random() - 0.5) * 1.2;
s.z = 0.2 + Math.random() * 0.8;     // 0.2 .. 1.0, far end
s.pz = s.z;
s.hot = Math.random() < 0.1;         // ~10% are accent-coloured
```

How many stars? The count is scaled to the canvas area so a big window gets a denser field and a small one stays light:

```ts
const n = Math.min(MAX_STARS, Math.max(140, Math.round((w * h) / 5200)));
```

`MAX_STARS = 1500` is a hard ceiling. The per-frame loop strokes one line per star, so on a very large canvas the area scaling is clamped to keep the frame budget sane (the comment notes it only bites past ~7.8M px).

## How the graphics are made

The engine is hand-rolled Canvas 2D (no framework), and the look comes from three ingredients: a perspective divide, a per-frame speed-trail, and a translucent fade that lets the trails linger.

**Perspective projection.** A single scale factor sets how wide the field fans out, tied to the smaller screen dimension:

```ts
const K = () => Math.min(w, h) * 0.9;
```

Each frame a star's depth decreases, then its on-screen position is its `x`/`y` divided by `z` and pushed out from the vanishing point `(vpx, vpy)`:

```ts
s.pz = s.z;
s.z -= speed;
if (s.z <= 0.02) { reset(s); continue; }

const sx = vpx + (s.x / s.z) * k;
const sy = vpy + (s.y / s.z) * k;
```

Dividing by `z` is the whole trick: as `z` falls toward zero the `1/z` term grows, so a star accelerates outward from the centre as it approaches, giving the rushing-past feel. Stars that project off the edge are recycled with a margin:

```ts
if (sx < -20 || sx > w + 20 || sy < -20 || sy > h + 20) { reset(s); continue; }
```

**Steering the vanishing point.** The projection centre is the pointer position when the pointer is active, otherwise the canvas centre:

```ts
const vpx = ptr.p.active ? ptr.p.x : w / 2;
const vpy = ptr.p.active ? ptr.p.y : h / 2;
```

`trackPointer` (from `_shared/util.ts`) reports pointer coordinates in CSS pixels relative to the canvas and starts at the centre, so before you ever move the mouse the field flies straight at the middle of the box.

**Speed-trails.** This is why each star keeps a previous depth `pz`. The same projection is run twice, once at the current depth and once at last frame's depth, and a line is stroked between them. A star moving fast (its `z` changed a lot) draws a long streak; a slow far star draws almost a dot:

```ts
const psx = vpx + (s.x / s.pz) * k;
const psy = vpy + (s.y / s.pz) * k;
const lw  = Math.max(0.6, (1 - s.z) * 3);   // nearer = thicker

ctx.strokeStyle = s.hot ? pal.accent : pal.ink;
ctx.globalAlpha = 0.35 + (1 - s.z) * 0.6;    // nearer = brighter
ctx.lineWidth = lw;
ctx.beginPath();
ctx.moveTo(psx, psy);
ctx.lineTo(sx, sy);
ctx.stroke();
```

Both the line width and the opacity scale with `1 - z`, so stars brighten and thicken as they close in, then snap back to faint when they respawn far away.

**The fade.** The canvas is never fully cleared. Instead each frame paints a translucent page-coloured rectangle over everything before drawing the new streaks:

```ts
ctx.globalAlpha = 0.25;
ctx.fillStyle = pal.bg;
ctx.fillRect(0, 0, w, h);
ctx.globalAlpha = 1;
```

At 25% opacity the previous frame is only partly erased, so the streaks leave fading contrails behind them. That accumulating, decaying trail is what reads as motion blur.

**The throttle.** A `pointerdown` sets `boost = 1`; every frame it decays (`boost *= 0.9`) and feeds the speed, which is also scaled by the frame delta so the flight runs at a consistent rate regardless of frame rate:

```ts
const speed = (0.28 + boost * 1.1) * dt;
```

`dt` is clamped to `0.05s` so a stalled tab can't teleport every star in one jump.

## Colour

There's no hard-coded palette. `readPalette()` pulls the brand tokens (`--bg`, `--ink`, `--accent`, …) straight off the document, so the field always matches the site: most stars stroke in `pal.ink`, the ~10% `hot` ones in `pal.accent`, and the fade uses `pal.bg`.

## Reduced motion

When the host requests reduced motion, `warp` does not animate at all. Instead of the rAF loop it draws a single still field once (and redraws it on resize): the same perspective divide places each star, but it's rendered as a small filled dot rather than a streak, with no trail, no fade, and no pointer steering:

```ts
const sx = w / 2 + (s.x / s.z) * k;
const sy = h / 2 + (s.y / s.z) * k;
const r  = Math.max(0.5, (1 - s.z) * 3.4);
ctx.fillStyle = s.hot ? pal.accent : pal.ink;
ctx.globalAlpha = 0.3 + (1 - s.z) * 0.7;
ctx.arc(sx, sy, r, 0, Math.PI * 2);
```

So you get a frozen snapshot of the starfield, vanishing-point centred, with no autonomous movement.

## Run it

From the repo root:

```bash
npm install
npm run dev
```

then open `http://localhost:5173/warp/`.

---

Original work, hand-written from scratch. © AXLN.
