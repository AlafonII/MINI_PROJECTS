# digit match

> code · 2026 · part of the [AXLN mini projects](../README.md)

Draw a number from 0 to 9 with your finger and it guesses which digit you drew,
instantly, in the page, with **no trained model and no download**. It compares your
drawing to a clean example of each of the ten digits and picks the closest match. This is
honest **template matching**, not a neural network, and that limit is half the fun.

**Source:** [`digits.ts`](digits.ts) · **Run it:** see [below](#run-it).

---

## How it guesses, in one line

Shrink your drawing down to a tiny **16×16** grid, line it up in the middle, and compare
it against an averaged example ("template") of each digit. Whichever template looks most
like your drawing wins. No training, no big model, just matching.

## The normalisation pipeline (the bit that makes it work)

The trick to matching is that the drawing and the templates must live in **exactly the
same space**. One function, `normalise()`, does that for both:

1. **Find the ink.** Scan the source canvas's alpha channel for the bounding box of
   everything you drew (`minx..maxx`, `miny..maxy`).
2. **Square it.** Take the larger side, pad it (`PAD = 1.2`) so the glyph does not touch
   the edges, and treat that square as the crop region. This makes a tall "1" and a wide
   "0" both fill the frame the same way.
3. **Centre and downsample.** `drawImage` that square into the inner **14×14** of a 16×16
   canvas (a 1px breathing border), letting the browser do the high-quality downscale.
4. **Vectorise.** Read the 256 alpha values into a `Float32Array` and **L2-normalise** it
   (divide by its own length) so brightness/stroke-weight no longer matters, only shape.

An earlier version matched almost nothing because the templates were placed by font
baseline metrics while the input was bbox-normalised, so the two never lined up. Pushing
**both** through this identical pipeline is what makes it converge.

## The templates: averaged, not single

For each digit 0–9, the code rasterises the numeral in **several fonts** (heavy display,
mono, sans, bold sans, serif, monospace), normalises each, and **averages them into one
mean template** (a centroid), then L2-normalises the mean:

```
template[d] = normalise( each font's glyph for d ),  averaged,  then L2-normalised
```

Averaging matters. A thin user stroke overlaps the solid glyph of a fatter digit (a clean
"3" sits inside an "8"), so picking the single best-matching prototype biased everything
toward the fat digits. The centroid keeps each digit's *distinguishing* mass, the 8's
closed left side, the 3's open one, so they stay tellable apart. When the brand web fonts
finish loading (`document.fonts.ready`), the templates are rebuilt with the real Archivo
Black / JetBrains Mono shapes.

## The match: cosine similarity

Because every vector is L2-normalised, the **dot product is the cosine of the angle**
between your drawing and each template, a similarity score in `[0, 1]`:

```ts
let s = 0;
for (let i = 0; i < v.length; i++) s += v[i] * template[d][i];   // cosine similarity
```

The digit with the highest score is the guess. This is **nearest-centroid
classification** under cosine distance.

## How the graphics are made

Plain Canvas 2D, three offscreen canvases plus the visible one:

- a high-res **drawing pad** you paint onto (round-cap strokes, capped at 700px so each
  pointer move's pixel scan stays cheap),
- the shared **16×16** normalisation target,
- a scratch canvas for rasterising the font prototypes.

The visible canvas draws the pad on the left and, on the right, a row of **score bars**
for all ten digits, the best match highlighted in accent, its bar and number filled to
its cosine score. Double-click clears. Classification re-runs on every pointer move, so
the bars update live as you draw.

## Honest note

This matches your drawing to ten example digits; it is not a trained AI, so messy writing
fools it easily, and that is the point.

## Run it

From the repo root:

```bash
npm install
npm run dev
```

then open `http://localhost:5173/digits/`.

Original work, hand-written from scratch. © AXLN.
