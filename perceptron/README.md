# perceptron

> code · 2026 · part of the [AXLN mini projects](../README.md)

A single **Rosenblatt perceptron** from **1958**, hand-rolled with no library. It learns
**one straight line** to separate two groups of dots, by the original rule: for every dot
on the wrong side of the line, nudge the line a little toward fixing it. Drop dots that
two groups genuinely overlap and it can't win, and instead of thrashing forever it admits
it: **"no clean separation possible, disqualified."**

**Source:** [`perceptron.ts`](perceptron.ts) · **Run it:** see [below](#run-it).

---

## The idea

A perceptron is the simplest possible classifier: a weighted sum of the inputs, passed
through a step. With two inputs `x, y` and a bias `b`:

```
score = w0·x + w1·y + b
class = score > 0  ?  1  :  0
```

The equation `w0·x + w1·y + b = 0` is a straight line, and the perceptron's whole job is
to find weights that put one colour on each side of it.

## The learning rule

This is the part that was revolutionary in 1958, and it is two lines of code. For each
training point, compute the error (what it should be minus what we predicted), and if it
is wrong, move the weights in the direction that reduces it:

```ts
const err = p.c - predict(w0, w1, b, p.x, p.y);   // -1, 0, or +1
if (err !== 0) {
  w0 += LR * err * p.x;   // LR = 0.04, the learning rate
  w1 += LR * err * p.y;
  b  += LR * err;
}
```

That is the **perceptron update rule**. A misclassified class-1 point (`err = +1`) pulls
the weights so the line tilts toward including it; a misclassified class-0 point
(`err = -1`) pushes the other way. Correct points cause no change. The code sweeps a
handful of points per pass (`trainPass`), so you watch the line ease into place.

## Convergence, and honest failure

The **perceptron convergence theorem** guarantees that *if* the two classes can be split
by a straight line, this rule will find one in finite steps. The demo watches for that:

- **Separated.** As soon as `missCount(...) === 0`, the status flips to `separated ✓` and
  training stops.
- **Disqualified.** If the classes overlap, no line ever reaches zero misses, and a naive
  perceptron oscillates forever. So the code keeps the **best line seen so far** (fewest
  misclassified, in `bestW`) and, after a budget of passes with no improvement
  (`PASS_BUDGET = 240`, `STALL_PASSES = 80`), it gives up gracefully, snaps back to that
  best attempt, and says so. This is the famous limitation that XOR exposed in 1969 and
  that motivated stacking layers, exactly what the [neural net](../nntrainer/) next door
  does.

## How the graphics are made

Everything is Canvas 2D, with the world in normalised `[-1, 1]²` coordinates mapped to
pixels by `PX`/`PY`:

- **Half-plane shading.** A coarse `44×44` grid is sampled; every cell whose centre lands
  on the class-1 side of the line gets a faint accent fill. That paints the "decision
  region" cheaply.
- **The line.** Drawn by solving the line equation for whichever axis it is more vertical
  or horizontal along (`yAt(x)` or `xAt(y)`), so it never blows up to infinite slope.
  It is **eased**, not snapped: a displayed copy of the weights (`dw0, dw1, db`) is
  `lerp`-ed toward the real trained weights each frame (`EASE = 0.12`), so the line glides
  instead of jittering.
- **The dots.** Class 0 is a filled ink dot, class 1 an orange ring; any dot currently on
  the wrong side gets a second outer ring so you can see what the line still gets wrong.
- **The readout.** Plain-language status (`searching… 3/40 on the wrong side`,
  `separated ✓`, or the disqualified message with the best score it managed).

Left-click drops a class-0 dot, **shift-click** (or right-click) drops a class-1 dot, and
each new dot resets the search so the line re-fits with it in play. Under reduced motion
the whole thing solves in one bounded burst and draws the final line.

## Honest note

It can only ever draw a single straight line, so it genuinely cannot solve a mixed-up
problem. Rather than hide that, the demo shows you the exact moment it gives up.

## Run it

From the repo root:

```bash
npm install
npm run dev
```

then open `http://localhost:5173/perceptron/`.

Original work, hand-written from scratch. © AXLN.
