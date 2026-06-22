# AXLN — mini projects

The fun corner of [axln.studio](https://www.axln.studio): a set of small, original,
in-browser experiments. Live creative-coding sketches, a few type toys, and some
honest code / data toys (clustering, regression, a perceptron, a neural net you
train yourself). Each one is hand-rolled **Canvas 2D, no framework**, loaded as a
single lazy module, and runs entirely client-side.

This repo is the published source behind the "see the code" buttons on the site's
[mini projects](https://www.axln.studio/mini) page. One folder per project, each
with its own README.

- **Live:** https://www.axln.studio/mini
- **Built by:** Alexandre Lafon (AXLN)

---

## How this repo is organised

```
MINI_PROJECTS/
├── README.md            ← you are here
├── index.html           ← landing page: links every project (also the dev home)
├── package.json         ← Vite + TensorFlow.js (the one project that needs it)
├── vite.config.js       ← multi-page build, one entry per project
├── _shared/
│   ├── util.ts          ← the shared engine: DPR canvas, rAF loop, palette/font
│   │                       readers, PRNG + value-noise, pointer tracking
│   ├── tokens.css       ← brand design tokens (colours, type scale) + web fonts
│   └── sketch.css       ← the page shell + the neural-net trainer's control CSS
└── <project>/           ← one folder per project (18 of them)
    ├── <project>.ts     ← the sketch: a self-contained mount() engine
    ├── index.html       ← a runnable page that mounts the sketch full-screen
    └── README.md        ← how that project works (detailed for the code ones)
```

Every sketch is one module exporting a single function:

```ts
mount(container: HTMLElement, { reduced: boolean }) => cleanup: () => void
```

It owns its own canvas, its `requestAnimationFrame` loop, its high-DPI sizing and
its pointer handlers. `reduced` is `true` when the visitor prefers reduced motion,
in which case the sketch renders one static frame (or trains in a single bounded
burst) instead of animating forever. The shared helpers in
[`_shared/util.ts`](_shared/util.ts) are the only dependency the sketches share;
the colours and fonts come from [`_shared/tokens.css`](_shared/tokens.css).

## Running it

You need [Node](https://nodejs.org) 18+.

```bash
npm install        # vite + @tensorflow/tfjs
npm run dev        # start the dev server, then open the printed http://localhost URL
```

The landing page lists every project; click one, or go straight to a folder, e.g.
`http://localhost:5173/torus/`. Vite transpiles the TypeScript on the fly, so there
is no build step while you explore.

To produce a static bundle (one page per project under `dist/`):

```bash
npm run build
npm run preview    # serve the built bundle
```

## The projects

### Code & data toys
Real algorithms, running live in the browser. The READMEs go into the math and the
rendering in detail.

| project | what it is |
| --- | --- |
| [neural net](nntrainer/) | a multilayer perceptron trained live with TensorFlow.js, with a self-scoring run |
| [perceptron](perceptron/) | the 1958 Rosenblatt perceptron, and an honest demo of what one line can't do |
| [digit match](digits/) | draw 0–9, matched to ten averaged templates by cosine similarity (no trained model) |
| [k-means](kmeans/) | Lloyd's clustering algorithm, assign-and-move, every frame |
| [gradient descent](regression/) | a straight line fitted by gradient descent rather than a closed-form formula |

### Creative-coding sketches
Classic graphics and simulation pieces, rebuilt from scratch.

| project | what it is |
| --- | --- |
| [ascii torus](torus/) | the spinning ASCII donut: surface luminance mapped onto a glyph ramp |
| [reaction-diffusion](reactdiff/) | the Gray-Scott model drawn as a field of characters |
| [ripple](ripple/) | the 2-D wave equation solved on a grid in real time |
| [l-system](lsystem/) | grammar rules rewritten into a string, read as turtle moves, a fractal plant |
| [game of life](life/) | Conway's Game of Life, four rules, paint cells to seed it |
| [ascii sand](sand/) | a falling-sand cellular automaton that heaps up at its angle of repose |
| [warp](warp/) | a starfield you fly through: the cursor steers the vanishing point, stars streak by speed |
| [ascii clock](clock/) | your real local time drawn as three glyph hands with trigonometry |
| [drag to type](dragtype/) | a phrase that types itself out along your drag, faster as you move |
| [draw to fill](inkfill/) | draw a closed shape and release: the inside floods with type |

### Type toys
Tactile typography you can push around.

| project | what it is |
| --- | --- |
| [warp type](typebend/) | a wall of type that bulges toward the cursor like a lens |
| [letter magnet](magnet/) | a field of letters that scatters from the cursor, then settles back |
| [elastic type](springword/) | the letters of a word hang on springs you can grab and twang |

---

## Notes

- **No build step is baked into the source.** The `.ts` files are the exact modules
  that ship on the site; the only change made when publishing here is the shared
  import path (`./_util` becomes `../_shared/util`). Vite handles the TypeScript.
- **One real dependency:** TensorFlow.js, used only by the
  [neural net](nntrainer/). Everything else is plain Canvas 2D and standard browser
  APIs.
- **Light only, on brand:** `#FAFCFD` / `#3E454C` / `#F56400`, JetBrains Mono +
  Archivo Black. The sketches read those tokens at runtime, so editing
  `_shared/tokens.css` recolours all of them.

Original work, hand-written from scratch. © AXLN.
