# neural net

> code · 2026 · part of the [AXLN mini projects](../README.md)

A small **multilayer perceptron** you build and train **live in the browser** with
[TensorFlow.js](https://www.tensorflow.org/js). Pick a 2-D toy problem, shape the
network (layers, neurons, activation, learning rate), press **train**, and watch the
decision boundary, the loss curve and the weight diagram update epoch by epoch. When
the 30-second clock runs out it **scores itself out of 100**. Every epoch is a real
gradient step, not a canned animation.

**Source:** [`nntrainer.ts`](nntrainer.ts) · **Run it:** see [below](#run-it).

---

## What you are looking at

Three panels share the canvas, all redrawn every frame:

1. **The decision boundary** (left square). The dots are the two classes the network
   must separate (a filled ink dot vs. an orange ring). The orange shading is the
   network's current guess for "which class belongs here" across the whole plane. When
   the orange wraps neatly around one colour, it has learned the pattern.
2. **The network diagram** (right). Circles are neurons, lines are weights. Each line is
   coloured by the **sign** of its weight (orange positive, ink negative) and its
   opacity tracks the weight's **magnitude** relative to the largest weight in the net,
   so you literally watch the wiring light up as it learns. The little `2-6-6-1` caption
   is the layer shape; the `+`/`–` on each hidden column add or remove neurons.
3. **The loss strip** (bottom). Two traces over time: **error** (the loss, ink) falling
   and **correct** (test accuracy, orange) rising.

## The architecture

A standard feed-forward classifier built with `tf.sequential()`:

- **Input:** 2 numbers, the point's `(x, y)` in `[-1, 1]²`.
- **Hidden layers:** `cfg.hidden` (default `[6, 6]`), each a `tf.layers.dense` with the
  chosen activation (`relu` / `tanh` / `sigmoid`). You can have 1–4 hidden layers of
  2–12 neurons each.
- **Output:** one `dense` unit with **no activation**, i.e. a raw logit. Keeping the
  output linear and pairing it with `sigmoidCrossEntropy` is numerically stabler than a
  `sigmoid` layer plus binary cross-entropy.
- **Loss:** `tf.losses.sigmoidCrossEntropy(labels, logits)`, the standard loss for
  binary classification.
- **Optimizer:** **Adam** (`tf.train.adam(lr)`), with `lr` chosen from the presets
  `[0.003, 0.01, 0.03, 0.1, 0.3]`. Changing the learn-speed disposes the old optimizer
  (freeing its moment slots) and builds a fresh one.

## The data

`makeData(problem, n, rand)` synthesises four classic 2-D toy datasets, each a binary
label over points in `[-1, 1]²`, with a little gaussian noise (the `g()` helper sums
three uniforms for a cheap bell curve):

- **moons** — two interleaving half-circles. Easy: nearly separable with one bend.
- **rings** (`circles`) — an inner disc inside an outer annulus. Needs a curved boundary.
- **checker** (`xor`) — opposite quadrants share a colour. The classic XOR problem: no
  straight line works, you need a hidden layer.
- **spiral** — two arms 180° apart. The hardest: a long, twisting boundary.

240 training points and 120 held-out test points are generated from two different PRNG
seeds, so accuracy is measured on data the net did not train on. You can also **click**
to drop your own points (left = class 0, shift/right-click = class 1); the training
tensors are rebuilt to include them.

## The training loop

Training is driven by `requestAnimationFrame`, doing a little work per frame so the UI
stays responsive:

```
each frame:
  if 30s elapsed → stop and score
  repeat K_STEPS (=2) times:
     trainStep()                       # one mini-batch gradient step
     if a full epoch of batches passed:
        epoch++; evalEpoch()           # measure loss/acc on the TEST set
  render()
```

`trainStep()` gathers a batch of 16 points (an index cursor that reshuffles at each
epoch boundary), then:

```ts
optimizer.minimize(() =>
  tf.losses.sigmoidCrossEntropy(batchLabels, model.apply(batchInputs)));
```

`optimizer.minimize` runs the forward pass, backpropagates the gradient of the loss
with respect to every weight, and takes one Adam step. Everything is wrapped in
`tf.tidy()` so intermediate tensors are freed immediately, no leaks across thousands of
steps.

`evalEpoch()` runs the model on the test set, records `{loss, acc}` into a history
buffer (for the loss strip) and calls `cacheWeights()`, which pulls the dense layers'
kernels back to the CPU (`dataSync`) so the diagram can draw them.

**Reduced motion** never auto-loops: pressing train runs one bounded synchronous burst
(70 epochs), scores it, and renders a single final frame.

## How the graphics are made

All three panels are hand-drawn with the Canvas 2D API, no chart library:

- **Boundary heatmap.** A `GRID×GRID` (40×40) plane of input points is built once
  (`buildGrid`) as a tensor. Every ~33 ms (`schedulePredict`, throttled and
  single-flighted) the model predicts a sigmoid probability for all 1600 cells at once.
  Those probabilities are written into a tiny offscreen 40×40 `ImageData`, each pixel
  lerped between the background colour and accent across the `0.5` contour, then
  `drawImage` upscales that little canvas to the full square with smoothing on, a free,
  GPU-accelerated bilinear blur that turns 1600 samples into a smooth field.
- **Weight diagram.** Node positions are laid out per column; edges are drawn first
  (so nodes sit on top), each `strokeStyle` set by weight sign and `globalAlpha` by
  `|w| / wmax`. The colours come straight from the brand palette read off the CSS tokens.
- **Loss strip.** Two polylines plotted from the history buffer, auto-scaled to the
  running max loss.

The control bar and the final scorecard are real DOM elements (styled by
`_shared/sketch.css`), layered over the canvas, so the buttons get native hit-testing
and accessibility while the visualisation stays pure canvas.

## The score (efficiency-aware)

When a run ends, `computeVerdict()` grades it out of 100. Accuracy is the base, but the
**architecture is judged too**: each shape has a rough "ideal budget" of neurons/layers
(`idealN`, `idealL`), and going *over* budget is penalised as waste:

```
waste = max(0, totalNeurons/idealN − 1) + 0.6·max(0, depth/idealL − 1)
eff   = 1 / (1 + 0.5·waste)            # 1.0 right-sized, decaying with waste
score = round(accuracy·100 · (0.5 + 0.5·eff))
```

So a perfect-but-bloated network lands around 50–75, never a clean 100, that top score
is reserved for a near-perfect prediction on a right-sized net. The verdict also writes
a plain-language "why" (too small for the spiral? learning rate too high and
overshooting? still improving when time ran out?) so the number tells you what to try
next.

## Honest note

This really is a neural network training on your machine, not a recording. It is a small
one, so it can score low if you give it too little or too much to work with, and that is
the point: the score explains, in plain words, what to change.

## Run it

From the repo root:

```bash
npm install      # pulls in @tensorflow/tfjs (only this project needs it)
npm run dev
```

then open `http://localhost:5173/nntrainer/`. TensorFlow.js is imported lazily inside
`mount`, tries the WebGL backend first and falls back to CPU.

Original work, hand-written from scratch. © AXLN.
