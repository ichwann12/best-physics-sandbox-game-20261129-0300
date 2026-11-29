// parts.js — every buildable part in Tumbleworks: what it is made of (points and
// constraints in the verlet world) and what it does (thrust, lift, bounce).
// A "part" is a group id shared by its points and constraints, so erase/undo can
// remove the whole part at once. Costs are in budget units per challenge.

import { makePoint, makeConstraint, addPoint, addConstraint } from './physics.js';

export const PART_DEFS = {
  wood:   { name: 'Wood Beam',   cost: 1, kind: 'beam',   glyph: '🪵', hint: 'Drag to lay a wooden beam. Light, flexes, snaps under strain.' },
  steel:  { name: 'Steel Beam',  cost: 2, kind: 'beam',   glyph: '🔩', hint: 'Drag to lay a steel beam. Heavy and strong, costs 2 budget.' },
  wheel:  { name: 'Wheel',       cost: 1, kind: 'circle', glyph: '🛞', hint: 'Click to drop a wheel. It rolls — bolt beams to it for a cart.' },
  spring: { name: 'Spring',      cost: 1, kind: 'beam',   glyph: '〰️', hint: 'Drag to place a spring. Stretches and bounces back.' },
  rope:   { name: 'Rope',        cost: 1, kind: 'beam',   glyph: '🪢', hint: 'Drag from a high point to hang a rope. Swings, never snaps.' },
  balloon:{ name: 'Balloon',     cost: 2, kind: 'circle', glyph: '🎈', hint: 'Click to drop a balloon. It lifts whatever it is tied to.' },
  rocket: { name: 'Rocket',      cost: 2, kind: 'circle', glyph: '🚀', hint: 'Click to drop a rocket. Hold SPACE to ignite it.' },
  weight: { name: 'Weight Block',cost: 1, kind: 'circle', glyph: '🧱', hint: 'Click to drop a heavy block. Great for smashing towers.' },
  ball:   { name: 'Ball',        cost: 1, kind: 'circle', glyph: '⚽', hint: 'Click to drop a bouncy ball. Knock things over with it.' },
};

let nextGroupId = 1;
export function freshGroupId() { return nextGroupId++; }

/**
 * A nearby existing point to share as a joint, so beams that meet at a point
 * become one connected structure instead of coincident points that explode
 * apart. Returns null when nothing is close enough.
 */
function findJointPoint(world, x, y) {
  let best = null;
  let bestDist = 9;
  for (const p of world.points) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestDist) { best = p; bestDist = d; }
  }
  return best;
}

/** Take an existing joint point, or create a fresh point owned by `group`. */
function jointPoint(world, x, y, radius, group) {
  const shared = findJointPoint(world, x, y);
  if (shared) {
    shared.groups.add(group);
    return shared;
  }
  const p = makePoint(x, y, { radius, id: group });
  p.group = group;
  p.groups.add(group);
  addPoint(world, p);
  return p;
}

/**
 * Place a two-point part (beam / spring / rope) between two world positions.
 * Returns the part record { id, type, points, constraints }.
 */
export function placeSpanPart(world, type, x1, y1, x2, y2) {
  const group = freshGroupId();
  const def = PART_DEFS[type];
  // Both ends on the same joint is a zero-length span: refuse before creating points.
  const j1 = findJointPoint(world, x1, y1);
  const j2 = findJointPoint(world, x2, y2);
  if (j1 && j1 === j2) return null;
  const p1 = jointPoint(world, x1, y1, type === 'rope' ? 3 : 5, group);
  const p2 = jointPoint(world, x2, y2, type === 'rope' ? 3 : 5, group);
  if (p1 === p2) return null; // a zero-length span is no part at all
  let constraint;
  if (type === 'wood') {
    constraint = makeConstraint(p1, p2, { kind: 'beam', stiffness: 1, breakStrain: 0.06, group });
  } else if (type === 'steel') {
    // Steel is heavier (points carry more mass) and far harder to snap.
    // A shared joint keeps its mass when it is fixed; otherwise steel wins.
    if (!p1.fixed) p1.invMass = 0.55;
    if (!p2.fixed) p2.invMass = 0.55;
    constraint = makeConstraint(p1, p2, { kind: 'beam', stiffness: 1, breakStrain: 0.22, group });
  } else if (type === 'spring') {
    constraint = makeConstraint(p1, p2, { kind: 'spring', stiffness: 0.55, breakStrain: null, group });
  } else { // rope
    constraint = makeConstraint(p1, p2, { kind: 'rope', stiffness: 1, breakStrain: null, group });
  }
  addConstraint(world, constraint);
  return { id: group, type, def, points: [p1, p2], constraints: [constraint], x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
}

/** Place a rope as a chain of small segments so it can drape and swing. */
export function placeRope(world, x1, y1, x2, y2) {
  const group = freshGroupId();
  const length = Math.hypot(x2 - x1, y2 - y1);
  const links = Math.max(2, Math.min(10, Math.round(length / 18)));
  // Both ends on the same joint is a zero-length rope: refuse up front.
  const j1 = findJointPoint(world, x1, y1);
  const j2 = findJointPoint(world, x2, y2);
  if (j1 && j1 === j2) return null;
  const points = [];
  for (let i = 0; i <= links; i++) {
    const t = i / links;
    const p = (i === 0 || i === links)
      ? jointPoint(world, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 3, group)
      : makePoint(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, { radius: 3, id: group });
    if (i !== 0 && i !== links) {
      p.group = group;
      p.groups.add(group);
      addPoint(world, p);
    }
    points.push(p);
  }
  if (points[0] === points[points.length - 1]) return null; // zero-length rope
  const constraints = [];
  for (let i = 0; i < links; i++) {
    const c = makeConstraint(points[i], points[i + 1], { kind: 'rope', stiffness: 1, breakStrain: null, group });
    addConstraint(world, c);
    constraints.push(c);
  }
  return { id: group, type: 'rope', def: PART_DEFS.rope, points, constraints, x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
}

/**
 * Place a single-point part (wheel / balloon / rocket / weight / ball).
 * Returns the part record. `anchor` optionally ties it to a nearby point.
 */
export function placeDotPart(world, type, x, y) {
  const group = freshGroupId();
  const def = PART_DEFS[type];
  let point;
  if (type === 'wheel') {
    point = makePoint(x, y, { radius: 17, invMass: 0.8, id: group });
  } else if (type === 'balloon') {
    point = makePoint(x, y, { radius: 15, invMass: 1.6, id: group });
  } else if (type === 'rocket') {
    point = makePoint(x, y, { radius: 13, invMass: 0.9, id: group });
  } else if (type === 'weight') {
    point = makePoint(x, y, { radius: 19, invMass: 0.28, id: group });
  } else { // ball
    point = makePoint(x, y, { radius: 13, invMass: 1, id: group });
  }
  point.group = group;
  point.groups.add(group);
  point.partType = type;
  addPoint(world, point);
  const part = { id: group, type, def, points: [point], constraints: [], x, y };
  if (type === 'rocket') part.fuel = 100;
  if (type === 'balloon') part.lift = true;
  return part;
}

/**
 * Tie a dot part to the nearest free point within reach (used when a player
 * drops a wheel/balloon/rocket onto an existing beam end, to build vehicles).
 * Returns the new constraint or null.
 */
export function tieToNearest(world, part, maxDist = 90) {
  const p = part.points[0];
  // Prefer tying to a beam end (a point with no partType): a balloon dropped
  // next to another balloon should tie to the build, not to the balloon.
  // Fall back to any nearby point when no beam end is in reach.
  let best = null;
  let bestDist = maxDist;
  for (const q of world.points) {
    if (q === p || q.group === part.id || q.partType) continue;
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d < bestDist) { best = q; bestDist = d; }
  }
  if (!best) {
    for (const q of world.points) {
      if (q === p || q.group === part.id) continue;
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < bestDist) { best = q; bestDist = d; }
    }
  }
  if (!best) return null;
  const kind = part.type === 'balloon' ? 'rope' : 'rod';
  const c = makeConstraint(p, best, {
    kind,
    stiffness: 1,
    breakStrain: part.type === 'balloon' ? null : 0.3,
    // The tie must be at least as long as the two circles' radii, or the
    // circles overlap and fight the tie until it snaps.
    rest: Math.max(bestDist, p.radius + best.radius + 2),
    group: part.id,
  });
  addConstraint(world, c);
  part.constraints.push(c);
  return c;
}

/**
 * Per-frame part behaviours: balloon lift and rocket thrust. Both steer the
 * part's own point AND the points it is tied to toward a target vertical
 * speed (capped, so a balloon rises gently and a rocket climbs fast). Lifting
 * the tied neighbours directly is what lets a balloon carry a cart: the tie
 * alone would leave the load behind. Returns nothing; `emitFlame` gets
 * rocket exhaust.
 */
export function updatePartBehaviours(world, parts, input, dt, emitFlame) {
  // (x - px) is one substep's displacement (3 substeps a frame), so a speed
  // in px/s is (x - px) / (dt / 3), and a velocity change is applied in
  // substep units: dv * (dt / 3).
  const h = dt / 3;
  const steer = (p, target, gain) => {
    if (!p || p.fixed) return;
    const vy = (p.y - p.py) / h;
    const dv = (target - vy) * gain;
    p.py -= dv * h;
  };
  const liftAssembly = (part, target, gain, neighbourGain) => {
    const p = part.points[0];
    if (!p || p.fixed) return;
    steer(p, target, gain);
    for (const q of p.links) steer(q, target, neighbourGain);
  };
  for (const part of parts) {
    const p = part.points[0];
    if (!p || p.fixed) continue;
    if (part.type === 'balloon') {
      // A balloon rises gently and carries whatever it is tied to.
      liftAssembly(part, -120 * world.gravityFlip, 0.25, 0.15);
    }
    if (part.type === 'rocket' && part.fuel > 0 && input.ignite) {
      part.fuel -= dt * 34;
      // A rocket climbs hard, with a little sideways wobble.
      liftAssembly(part, -380 * world.gravityFlip, 0.4, 0.25);
      const wobble = Math.sin(world.time * 9 + part.id) * 60;
      p.px -= wobble * h * h;
      if (emitFlame) emitFlame(p.x, p.y + p.radius + 2, part.id);
    }
  }
}

/** A part's centre, for the renderer and for goal checks. */
export function partCenter(part) {
  let x = 0;
  let y = 0;
  for (const p of part.points) { x += p.x; y += p.y; }
  const n = Math.max(1, part.points.length);
  return { x: x / n, y: y / n };
}
