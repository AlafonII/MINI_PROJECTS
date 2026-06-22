# k-means

> code · 2026 · part of the [AXLN mini projects](../README.md)

A classic way to find groups in a pile of dots, running live in front of you. It plants a
few "group centres", hands each dot to its nearest centre, slides every centre to the
middle of the dots it owns, and repeats until nothing moves. This is **Lloyd's
algorithm**, the standard implementation of **k-means clustering**, and every frame is a
real step of it.

**Source:** [`kmeans.ts`](kmeans.ts) · **Run it:** see [below](#run-it).

---

## The algorithm

With `K = 4` clusters, each `step()` does two things, the two halves of Lloyd's
algorithm:

1. **Assign.** For every point, find the nearest centroid and colour the point with that
   cluster's index. "Nearest" uses **squared** Euclidean distance (`dx*dx + dy*dy`), no
   `sqrt` needed since we only compare distances:

   ```ts
   for (const p of pts) {
     let bi = 0, bd = Infinity;
     for (let k = 0; k < K; k++) {
       const d = (p.x - cents[k].x)**2 + (p.y - cents[k].y)**2;
       if (d < bd) { bd = d; bi = k; }
     }
     p.c = bi;
   }
   ```

2. **Update.** Move every centroid to the **mean** of the points assigned to it. Here the
   move is eased (`lerp(..., 0.34)`) rather than jumped, purely so you can watch the
   centroids glide; mathematically the target is the plain average.

`step()` returns how far the centroids moved in total. When that drops below `0.002` the
clustering has **converged**.

## What it teaches: initialisation matters

k-means is fast and intuitive but **sensitive to where the centroids start**, it only
finds a *local* optimum. The demo leans into this: once it has settled and held still for
~120 frames, it **reseeds the centroids at random and runs again**. Watch a few rounds
and you will see the same dots land in genuinely different groupings, sometimes a tidy one,
sometimes an obviously worse split. That is the textbook lesson in why real k-means is run
several times and the best result kept (and why smarter seeding like k-means++ exists).

You can **click anywhere** to drop a new point into the mix and watch the clusters
re-form around it.

## How the graphics are made

All Canvas 2D, world coordinates in `[0, 1]²` scaled to pixels by `X`/`Y`:

- **Membership lines.** Before the dots, a single faint `Path2D` connects every point to
  its assigned centroid, so the clusters read as four "stars" of spokes.
- **Points.** Each is drawn with a per-cluster marker and tone (filled dot, ring, square)
  drawn from the brand palette, so the four groups are distinguishable without colour
  alone.
- **Centroids.** A bold accent ring with a crosshair, drawn on top, so you can track each
  centre as it slides to the middle of its members.

Under reduced motion it runs 40 steps per click and draws the settled result, no
animation loop.

## Honest note

This genuinely runs in your browser: every frame is a real assign/update step on the
points you drop, nothing is pre-computed.

## Run it

From the repo root:

```bash
npm install
npm run dev
```

then open `http://localhost:5173/kmeans/`.

Original work, hand-written from scratch. © AXLN.
