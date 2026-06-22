# ripple

> both · 2026 · part of the [AXLN mini projects](../README.md)

A real-time 2-D water surface. Every click drops a wave that spreads out, bounces off the edges and interferes with the others, all by solving the wave equation on a coarse grid frame by frame. The grid is rendered as a soft height-map (low areas sit at the background colour, peaks light up), and a slow idle drip keeps the surface alive when you leave it alone.

**Source:** [`ripple.ts`](ripple.ts) · **Run it:** see [below](#run-it).

---

## The physics: a discrete 2-D wave equation

The surface is a height field sampled on a grid of `cw × chh` cells. Two snapshots of that field are kept as typed arrays, the previous frame and the current frame:

```ts
let prev = new Float32Array(cw * chh);
let cur  = new Float32Array(cw * chh);
```

The continuous wave equation says a point's acceleration is proportional to how much it differs from the average of its neighbours (its Laplacian). Discretised on the grid and integrated with one step of finite differences, the new height at a cell becomes the average of its four neighbours minus its own value one frame ago. That is exactly the inner loop of `step()`:

```ts
let v = (prev[i - 1] + prev[i + 1] + prev[i - cw] + prev[i + cw]) / 2 - cur[i];
v *= 0.99;
cur[i] = v;
```

The four reads `prev[i - 1]`, `prev[i + 1]`, `prev[i - cw]` and `prev[i + cw]` are the left, right, up and down neighbours (one row is `cw` cells apart in the flat array). Dividing their sum by `2` instead of `4` is the standard wave-update gain: it keeps the scheme energetic rather than just diffusing to a flat blur. Subtracting `cur[i]` is the "minus the previous height" term that turns a smoothing pass into an oscillation, so disturbances travel as waves instead of just spreading and dying.

### Damping

A perfectly conservative scheme would ring forever. Multiplying every updated cell by a damping factor bleeds a little energy out each frame so ripples fade:

```ts
v *= 0.99;
```

Losing 1% per step is gentle enough that waves cross the field several times before settling, which is why clicks keep interfering for a while.

### Reflecting edges

The update loop runs only over the interior:

```ts
for (let y = 1; y < chh - 1; y++)
  for (let x = 1; x < cw - 1; x++)
```

The one-cell border (`x = 0`, `x = cw - 1`, `y = 0`, `y = chh - 1`) is never written, so it stays pinned at height 0. A neighbour that sits against a fixed-zero wall acts as a hard boundary: incoming waves bounce back off it rather than leaking away, which gives the closed, sloshing-in-a-tank feel.

### Ping-pong buffers

After the interior is updated into `cur`, the two arrays are swapped so the freshly computed frame becomes the "previous" frame for next time, with no reallocation:

```ts
const t = prev;
prev = cur;
cur = t;
```

So `prev` always holds the most recent field, which is also what `render()` reads.

### Dropping a wave

A click (or the idle drip) calls `drop(px, py, amp)`. It converts the pixel coordinate to a cell with `Math.floor(px / sc)`, then stamps a small Gaussian bump (a 5×5 patch, `dx`/`dy` from `-2` to `2`) into `prev`:

```ts
prev[x + y * cw] += amp * Math.exp(-(dx * dx + dy * dy) / 3);
```

Writing the displacement into `prev` (the position one frame back) means the very next `step()` sees a sudden height that wasn't there before, and the wave equation does the rest, spreading it outward as a ring. Amplitudes differ by source: a click injects `320`, the idle auto-drip injects `120`, and the reduced-motion still frame uses `300` and `200`.

The drop guards `x > 0 && x < cw - 1 && y > 0 && y < chh - 1`, so it never writes into the fixed border, keeping the reflecting boundary intact.

### Grid sizing

The simulation runs at a fraction of screen resolution. The scale `sc` is derived from the smaller screen dimension, and the cell counts are clamped so an extreme aspect ratio can't allocate a runaway number of cells (`step()` and `render()` are both `O(cw * chh)`):

```ts
sc  = Math.max(3, Math.round(Math.min(w, h) / 200));
cw  = Math.max(2, Math.min(MAX_CW,  Math.floor(w / sc)));
chh = Math.max(2, Math.min(MAX_CHH, Math.floor(h / sc)));
```

with `MAX_CW = 320` and `MAX_CHH = 240`. `build()` (re)allocates `prev`, `cur` and the offscreen image buffer whenever the size changes, which also zeroes the field.

## How the graphics are made

`render()` turns the height field into pixels by writing straight into an `ImageData` the size of the grid (`cw × chh`), one cell to one pixel. For each cell it reads the height from `prev`, maps its magnitude to an interpolation factor, and blends between the background colour and a target colour:

```ts
const hh  = prev[i];
const t   = clamp(Math.abs(hh) / 110, 0, 1) * 0.9;
const tgt = hh > 36 ? acc : ink;
d[i * 4]     = bg[0] + (tgt[0] - bg[0]) * t;
d[i * 4 + 1] = bg[1] + (tgt[1] - bg[1]) * t;
d[i * 4 + 2] = bg[2] + (tgt[2] - bg[2]) * t;
d[i * 4 + 3] = 255;
```

The ramp is the key bit. `Math.abs(hh) / 110` means a height of about `110` (either sign, since troughs read as visible as crests) reaches full strength; `clamp(..., 0, 1)` caps it and the `* 0.9` holds the darkest cells just shy of solid ink so the surface stays soft. Flat water at height 0 gives `t = 0`, which is exactly the background. The target colour switches with sign and size: tall positive crests above `36` blend toward the accent (`acc`), everything else toward the ink (`ink`), so the brightest peaks pick up a warm highlight while the body of the wave is drawn in ink.

The colours come from the brand design tokens via `readPalette()` (`--bg`, `--ink`, `--accent`), parsed once to `[r, g, b]` triples by the local `hexToRgb` helper, so retheming the site retheme the sketch.

Drawing happens in two stages. The grid-sized `ImageData` is pushed into a small **offscreen canvas** (`off`, the one DOM-detached element the engine creates besides its main canvas) with `octx.putImageData(img, 0, 0)`. Then that tiny canvas is scaled up to fill the visible canvas:

```ts
ctx.imageSmoothingEnabled = true;
ctx.fillStyle = pal.bg;
ctx.fillRect(0, 0, w, h);
ctx.drawImage(off, 0, 0, cw, chh, 0, 0, w, h);
```

Because `imageSmoothingEnabled` is on, the browser bilinearly interpolates the upscale for free, turning the coarse `cw × chh` field into a smooth, continuous-looking surface. Computing physics and colour at low resolution and letting the GPU smooth it up is what keeps the whole thing cheap.

### The loop and the idle drip

Outside reduced motion, the engine runs through `startLoop`. Each frame steps the simulation twice (so waves travel at a lively speed) and renders once, and roughly every `1.6` seconds it drops a small random wave to keep the surface from ever going fully flat:

```ts
if (t - lastDrip > 1.6) {
  lastDrip = t;
  drop(Math.random() * w, Math.random() * h, 120);
}
step();
step();
render();
```

### Reduced motion

The sketch is honest about `prefers-reduced-motion`. When `reduced` is set there is no animation loop at all: it seeds a couple of fixed drops, runs `70` settling steps and renders a single still frame after each resize. Clicking still works, but instead of animating it fast-forwards `70` steps and draws one frame, so you get a static snapshot of the interference pattern rather than motion. Cleanup detaches the `pointerdown` listener and tears down the canvas via `stage.destroy()`.

## Run it

From the repo root:

```bash
npm install
npm run dev
```

then open `http://localhost:5173/ripple/`.

---

Original work, hand-written from scratch. © AXLN.
