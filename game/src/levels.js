// levels.js — the four ways to play Tumbleworks: free play plus three
// challenges with budgets, goals and star ratings. A level is terrain
// (static segments), starting props, a goal test and a star rule.

import { makeSegment, makePoint, addPoint, addSegment } from './physics.js';
import { placeSpanPart, placeDotPart, tieToNearest } from './parts.js';

export const LEVEL_ORDER = ['sandbox', 'bridge', 'tower', 'flight'];

export const LEVELS = {
  sandbox: {
    id: 'sandbox',
    name: 'Free Play',
    tagline: 'Build anything, then watch it tumble.',
    hint: 'Drag a part from the toolbar onto the ground. No budget, no goal — just play. Press P to pause.',
    budget: Infinity,
    par: 0,
    buildLevel(world, parts) {
      // Flat dusk field with a little hill to roll things down.
      addSegment(world, makeSegment(0, 640, 1280, 640, { tag: 'ground' }));
      addSegment(world, makeSegment(880, 640, 1080, 560, { tag: 'hill' }));
      addSegment(world, makeSegment(1080, 560, 1280, 560, { tag: 'hilltop' }));
      // A starter cart to play with: two wheels and a beam bed.
      const w1 = placeDotPart(world, 'wheel', 220, 623);
      const w2 = placeDotPart(world, 'wheel', 300, 623);
      const bed = placeSpanPart(world, 'wood', 220, 600, 300, 600);
      tieToNearest(world, w1);
      tieToNearest(world, w2);
      parts.push(w1, w2, bed);
      return { cart: [w1, w2], flag: null, target: null };
    },
    checkGoal() { return null; },
    starsFor() { return 0; },
  },

  bridge: {
    id: 'bridge',
    name: 'Bridge the Gap',
    tagline: 'Span the chasm so the cart reaches the flag.',
    hint: 'Build a bridge across the gap with wood or steel. The cart rolls on its own when you press Play — keep it under budget!',
    budget: 12,
    par: 6, // stars: 3 if built with <= par parts, 2 if <= par+3, else 1
    buildLevel(world, parts) {
      // Two cliffs with a 300px chasm between them.
      addSegment(world, makeSegment(0, 640, 470, 640, { tag: 'ground' }));
      addSegment(world, makeSegment(770, 640, 1280, 640, { tag: 'ground' }));
      addSegment(world, makeSegment(470, 640, 470, 720, { tag: 'cliff' }));
      addSegment(world, makeSegment(770, 640, 770, 720, { tag: 'cliff' }));
      // The cart waits on the left cliff; the flag stands on the right.
      const w1 = placeDotPart(world, 'wheel', 300, 623);
      const w2 = placeDotPart(world, 'wheel', 380, 623);
      const bed = placeSpanPart(world, 'wood', 300, 600, 380, 600);
      tieToNearest(world, w1);
      tieToNearest(world, w2);
      parts.push(w1, w2, bed);
      const flag = { x: 1080, y: 640 };
      return { cart: [w1, w2], flag, target: null };
    },
    checkGoal(state) {
      // Win when either cart wheel crosses the flag's x on the right cliff.
      if (!state.cart) return null;
      for (const wheel of state.cart) {
        const p = wheel.points[0];
        if (p && p.x > 1060 && p.y < 645) return { won: true, detail: 'The cart crossed the gap!' };
      }
      return null;
    },
    starsFor(partsUsed, par) {
      if (partsUsed <= par) return 3;
      if (partsUsed <= par + 3) return 2;
      return 1;
    },
  },

  tower: {
    id: 'tower',
    name: 'Topple the Tower',
    tagline: 'Knock the golden block off its perch.',
    hint: 'You have 6 parts. Drop weights and balls, or build a beam arm to shove the tower. The golden block must fall off the perch.',
    budget: 6,
    par: 3,
    buildLevel(world, parts) {
      addSegment(world, makeSegment(0, 640, 1280, 640, { tag: 'ground' }));
      // A stone perch on the right, with a tower of blocks on it.
      addSegment(world, makeSegment(880, 520, 1080, 520, { tag: 'perch' }));
      addSegment(world, makeSegment(880, 520, 880, 640, { tag: 'perch-leg' }));
      addSegment(world, makeSegment(1080, 520, 1080, 640, { tag: 'perch-leg' }));
      const tower = [];
      const cols = [920, 960, 1000, 1040];
      // Two rows of weight blocks stacked on the perch.
      for (let row = 0; row < 2; row++) {
        for (const cx of cols) {
          const b = placeDotPart(world, 'weight', cx, 500 - row * 40);
          parts.push(b);
          tower.push(b);
        }
      }
      // The golden target block crowns the tower.
      const target = placeDotPart(world, 'weight', 980, 420);
      target.golden = true;
      target.startX = 980;
      target.startY = 420;
      parts.push(target);
      tower.push(target);
      return { cart: null, flag: null, target, targetStart: { x: 980, y: 520 } };
    },
    checkGoal(state) {
      if (!state.target) return null;
      const p = state.target.points[0];
      if (!p) return null;
      // The golden block has left the perch: fallen to the ground or shoved aside.
      if (p.y > 600 || Math.abs(p.x - 980) > 130) {
        return { won: true, detail: 'The golden block is off its perch!' };
      }
      return null;
    },
    starsFor(partsUsed, par) {
      if (partsUsed <= par) return 3;
      if (partsUsed <= par + 2) return 2;
      return 1;
    },
  },

  flight: {
    id: 'flight',
    name: 'Fly the Cart',
    tagline: 'Build a flying machine that reaches the high flag.',
    hint: 'Tie balloons and rockets to the cart (drop them close to a beam to attach). Reach the flag floating high above the field.',
    budget: 10,
    par: 5,
    buildLevel(world, parts) {
      addSegment(world, makeSegment(0, 640, 1280, 640, { tag: 'ground' }));
      // The cart starts in the middle of the field; the flag floats high up.
      const w1 = placeDotPart(world, 'wheel', 560, 623);
      const w2 = placeDotPart(world, 'wheel', 640, 623);
      const bed = placeSpanPart(world, 'wood', 560, 600, 640, 600);
      tieToNearest(world, w1);
      tieToNearest(world, w2);
      parts.push(w1, w2, bed);
      const flag = { x: 640, y: 170 };
      return { cart: [w1, w2], flag, target: null };
    },
    checkGoal(state) {
      if (!state.cart) return null;
      for (const wheel of state.cart) {
        const p = wheel.points[0];
        if (p && Math.hypot(p.x - 640, p.y - 170) < 70) {
          return { won: true, detail: 'The cart flew to the flag!' };
        }
      }
      return null;
    },
    starsFor(partsUsed, par) {
      if (partsUsed <= par) return 3;
      if (partsUsed <= par + 3) return 2;
      return 1;
    },
  },
};

/** Build a level into a fresh world; returns { level, parts, state }. */
export function loadLevel(world, levelId) {
  const level = LEVELS[levelId] ?? LEVELS.sandbox;
  const parts = [];
  const state = level.buildLevel(world, parts);
  return { level, parts, state };
}

/** How many budget units the player's placed parts cost. */
export function budgetUsed(parts, levelParts) {
  let used = 0;
  for (const part of parts) {
    if (levelParts.has(part.id)) continue; // starter props are free
    used += part.def.cost;
  }
  return used;
}

/** A small starter prop used by levels: a fixed anchor peg in the sky. */
export function addAnchorPeg(world, x, y) {
  const peg = makePoint(x, y, { fixed: true, radius: 6 });
  addPoint(world, peg);
  return peg;
}
