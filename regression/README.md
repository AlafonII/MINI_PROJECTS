# gradient descent

> code · 2026 · part of the [AXLN mini projects](../README.md)

The simplest kind of learning: find the straight line that best fits a cloud of dots.
Instead of jumping to the answer with a formula, this one **learns it step by step**, you
watch the line feel its way toward the dots until it cannot do any better. It is linear
regression fitted by **gradient descent**, not closed form.

**Source:** [`regression.ts`](regression.ts) · **Run it:** see [below](#run-it).

---

## What it is fitting

A line has two numbers, slope `m` and intercept `b`:

```
y = m·x + b
```

"Best fit" means the line that makes the **mean squared error** (MSE) as small as
possible, the average of the squared vertical gaps between each dot and the line:

```
loss = mean( (m·xᵢ + b − yᵢ)² )
```

A stats course would solve this in one shot with the normal equations. This demo instead
*descends* to the answer, which is exactly how real models with millions of parameters are
trained, just with two parameters so you can see it.

## Gradient descent

Each tiny step measures which way is "downhill" on the error surface, the gradient, and
nudges `m` and `b` against it. The gradient of the MSE is, by the chain rule:

```
∂loss/∂m = mean( 2·(m·xᵢ + b − yᵢ)·xᵢ )
∂loss/∂b = mean( 2·(m·xᵢ + b − yᵢ) )
```

which is precisely what `grad()` computes (`e` is the residual `m·x + b − y`):

```ts
for (const p of pts) {
  const e = m * p.x + b - p.y;
  dm += 2 * e * p.x;
  db += 2 * e;
  loss += e * e;
}
return { dm: dm / n, db: db / n, loss: loss / n };
```

Then `stepN` takes the step, `m -= LR * dm`, with learning rate `LR = 0.08`. The animation
loop runs two steps per frame, so the line visibly slides into place and the loss readout
flattens out.

## The one dial: learning rate

`LR` is how big each adjustment is. Too big and the line overshoots the minimum and
wobbles or diverges; too small and it crawls. `0.08` is tuned to glide in smoothly on this
data. Click anywhere to **add a dot** and watch the line re-settle around the new point;
under reduced motion it takes a few hundred steps at once and draws the settled fit.

## How the graphics are made

Plain Canvas 2D, data in `[0, 1]²` with `Y` flipped so up is positive:

- **Residuals.** A faint vertical line from each dot to the current line, these are the
  errors being squared and minimised, so the picture *is* the loss.
- **Points.** Filled ink dots.
- **The fit line.** A single accent stroke from `x = 0` to `x = 1`.
- **Readout.** The live equation and current error, e.g. `y = 0.42x + 0.31 · off by 0.004`.

## Honest note

The line really is fitted live on the dots you add, one small step at a time, nothing here
is pre-computed.

## Run it

From the repo root:

```bash
npm install
npm run dev
```

then open `http://localhost:5173/regression/`.

Original work, hand-written from scratch. © AXLN.
