// physics.js — Tumbleworks' own small verlet particle/constraint engine.
// Points carry position and previous position (that is the velocity); constraints
// pull pairs of points toward their rest length; circles collide with static
// segments and with each other. No library, plain arithmetic only.

export const GRAVITY = 900; // px / s^2, dusk-world gravity

/** One simulated point: a dot of mass that constraints and collisions move. */
export function makePoint(x, y, options = {}) {
  return {
    x, y,
    px: x, py: y, // previous position: velocity is (x - px) per substep
    invMass: options.fixed ? 0 : (options.invMass ?? 1),
    radius: options.radius ?? 4,
    fixed: !!options.fixed,
    id: options.id ?? -1,
    tag: options.tag ?? '',
    links: new Set(), // points this one is constrained to (for beam collision)
    groups: new Set(), // part groups that own this point (a shared joint has several)
  };
}

/**
 * One distance constraint between two points.
 * kind: 'beam' (rigid, may snap), 'spring' (soft, bouncy), 'rope' (pulls only
 * when stretched, goes slack otherwise), 'rod' (rigid, never snaps).
 * stiffness 1 = fully rigid per iteration; breakStrain null = unbreakable.
 */
export function makeConstraint(a, b, options = {}) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const rest = options.rest ?? Math.hypot(dx, dy);
  // Record the link both ways so beam collision can skip tied-together points.
  a.links.add(b);
  b.links.add(a);
  return {
    a, b,
    rest,
    stiffness: options.stiffness ?? 1,
    kind: options.kind ?? 'beam',
    breakStrain: options.breakStrain ?? null,
    broken: false,
    strain: 0, // last measured stretch, for snap checks and sound
    group: options.group ?? 0, // which placed part owns this constraint
  };
}

/** One static terrain segment (ground, cliff edge, perch). */
export function makeSegment(x1, y1, x2, y2, options = {}) {
  return { x1, y1, x2, y2, tag: options.tag ?? '', bouncy: options.bouncy ?? 0 };
}

/** An empty world: points, constraints, static segments and event hooks. */
export function createWorld(options = {}) {
  return {
    points: [],
    constraints: [],
    segments: [],
    gravity: options.gravity ?? GRAVITY,
    gravityFlip: 1, // 1 = down, -1 = up (the G key flips it)
    airDrag: options.airDrag ?? 0.999,
    groundY: options.groundY ?? 640,
    width: options.width ?? 1280,
    height: options.height ?? 720,
    onBreak: null, // called with (constraint) when a beam snaps
    onImpact: null, // called with (x, y, strength) on hard collisions
    time: 0,
  };
}

export function addPoint(world, point) {
  world.points.push(point);
  return point;
}

export function addConstraint(world, constraint) {
  world.constraints.push(constraint);
  return constraint;
}

export function addSegment(world, segment) {
  world.segments.push(segment);
  return segment;
}

/**
 * Remove every constraint whose group id is in `groups`. A point is removed
 * only when none of its owning groups remain: a joint shared by two parts
 * survives until its last part is erased.
 */
export function removeGroups(world, groups) {
  const set = new Set(groups);
  world.constraints = world.constraints.filter((c) => !set.has(c.group));
  for (const p of world.points) {
    for (const g of set) p.groups.delete(g);
  }
  const referenced = new Set();
  for (const c of world.constraints) {
    referenced.add(c.a);
    referenced.add(c.b);
  }
  world.points = world.points.filter((p) => p.groups.size > 0 || referenced.has(p));
}

/** Verlet integration: move each point by its velocity, then add gravity. */
function integrate(world, dt) {
  const g = world.gravity * world.gravityFlip * dt * dt;
  for (const p of world.points) {
    if (p.fixed || p.invMass === 0) continue;
    const vx = (p.x - p.px) * world.airDrag;
    const vy = (p.y - p.py) * world.airDrag;
    p.px = p.x;
    p.py = p.y;
    p.x += vx;
    p.y += vy + g;
  }
}

/** Solve one constraint: pull its points toward (or away from) rest length. */
function solveConstraint(c) {
  if (c.broken) return;
  const a = c.a;
  const b = c.b;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  if (dist === 0) return;
  const strain = (dist - c.rest) / c.rest;
  c.strain = strain;
  if (c.breakStrain !== null && Math.abs(strain) > c.breakStrain) {
    c.broken = true;
    return;
  }
  // Ropes only pull when stretched; slack rope does nothing.
  if (c.kind === 'rope' && dist <= c.rest) return;
  const diff = (dist - c.rest) / dist;
  const totalInv = a.invMass + b.invMass;
  if (totalInv === 0) return;
  const k = c.stiffness * (c.kind === 'spring' ? 0.35 : 1);
  const ax = dx * diff * k * (a.invMass / totalInv);
  const ay = dy * diff * k * (a.invMass / totalInv);
  const bx = dx * diff * k * (b.invMass / totalInv);
  const by = dy * diff * k * (b.invMass / totalInv);
  a.x += ax;
  a.y += ay;
  b.x -= bx;
  b.y -= by;
}

/** Push a point out of a static segment; returns impact strength or 0. */
function collidePointSegment(p, s) {
  if (p.fixed) return 0;
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((p.x - s.x1) * dx + (p.y - s.y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = s.x1 + dx * t;
  const cy = s.y1 + dy * t;
  const ox = p.x - cx;
  const oy = p.y - cy;
  const dist = Math.hypot(ox, oy);
  const minDist = p.radius;
  if (dist >= minDist) return 0;
  // Push-out direction: from the side the point came from (its previous
  // position), so a point resting on the ground is pushed up onto it, never
  // through it to the far side. When the previous position is exactly on the
  // line, use the opposite of the point's velocity (the side it came from).
  let nx, ny;
  const pdx = p.px - cx;
  const pdy = p.py - cy;
  const pd = Math.hypot(pdx, pdy);
  if (pd > 0.001) { nx = pdx / pd; ny = pdy / pd; }
  else {
    const vx0 = p.x - p.px;
    const vy0 = p.y - p.py;
    const vd = Math.hypot(vx0, vy0);
    if (vd > 0.001) { nx = -vx0 / vd; ny = -vy0 / vd; }
    else if (dist > 0.0001) { nx = ox / dist; ny = oy / dist; }
    else { nx = 0; ny = -1; }
  }
  const push = minDist - dist;
  p.x += nx * push;
  p.y += ny * push;
  // Velocity-neutral: the push-out is a positional correction, not a launch.
  p.px += nx * push;
  p.py += ny * push;
  // Kill the velocity component into the surface, with a little bounce.
  // The slide along the surface is kept: damping the whole velocity here
  // would stop every rolling wheel in a few steps.
  const vx = p.x - p.px;
  const vy = p.y - p.py;
  const vn = vx * nx + vy * ny;
  if (vn < 0) {
    const bounce = s.bouncy;
    p.px = p.x - (vx - nx * vn * (1 + bounce));
    p.py = p.y - (vy - ny * vn * (1 + bounce));
    return -vn;
  }
  return 0;
}

/** Push a point out of a live beam/rod segment so carts can roll on bridges. */
function collidePointBeam(p, c) {
  if (p.fixed) return 0;
  if (c.broken || (c.kind !== 'beam' && c.kind !== 'rod')) return 0;
  // Never collide with a beam you are tied to, or with one of its own ends.
  if (p === c.a || p === c.b || p.links.has(c.a) || p.links.has(c.b)) return 0;
  const dx = c.b.x - c.a.x;
  const dy = c.b.y - c.a.y;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((p.x - c.a.x) * dx + (p.y - c.a.y) * dy) / len2;
  // Near a joint, beams meet end to end: leave that to the constraints.
  if (t < 0.12 || t > 0.88) return 0;
  t = Math.max(0, Math.min(1, t));
  const cx = c.a.x + dx * t;
  const cy = c.a.y + dy * t;
  const ox = p.x - cx;
  const oy = p.y - cy;
  const dist = Math.hypot(ox, oy);
  const minDist = p.radius + 5; // beam half-thickness
  if (dist >= minDist) return 0;
  // Push-out direction from the side the point came from (its previous
  // position), so a cart resting on a beam stays on top of it. When the
  // previous position is exactly on the beam, use the opposite of the
  // point's velocity (the side it came from).
  let nx, ny;
  const pdx = p.px - cx;
  const pdy = p.py - cy;
  const pd = Math.hypot(pdx, pdy);
  if (pd > 0.001) { nx = pdx / pd; ny = pdy / pd; }
  else {
    const vx0 = p.x - p.px;
    const vy0 = p.y - p.py;
    const vd = Math.hypot(vx0, vy0);
    if (vd > 0.001) { nx = -vx0 / vd; ny = -vy0 / vd; }
    else if (dist > 0.0001) { nx = ox / dist; ny = oy / dist; }
    else { nx = 0; ny = -1; }
  }
  const push = minDist - dist;
  p.x += nx * push;
  p.y += ny * push;
  // Velocity-neutral: the push-out is a positional correction, not a launch.
  p.px += nx * push;
  p.py += ny * push;
  const vx = p.x - p.px;
  const vy = p.y - p.py;
  const vn = vx * nx + vy * ny;
  if (vn < 0) {
    // Bounce off the beam along its normal; the slide along it is kept.
    p.px = p.x - (vx - nx * vn * 1.25);
    p.py = p.y - (vy - ny * vn * 1.25);
    return -vn;
  }
  return 0;
}

/** Keep points inside the world; the floor is the world's bottom edge.
 * The ground itself is made of terrain segments (so a chasm is a real hole:
 * no invisible floor holds a cart up where the level has no ground). */
function collidePointBounds(world, p) {
  if (p.fixed) return 0;
  let impact = 0;
  const r = p.radius;
  if (p.x < r) { p.x = r; p.px = p.x; }
  if (p.x > world.width - r) { p.x = world.width - r; p.px = p.x; }
  if (p.y < r) { p.y = r; p.py = p.y; }
  if (p.y > world.height - r) {
    const vy = p.y - p.py;
    p.y = world.height - r;
    p.px = p.x - (p.x - p.px) * 0.999;
    if (vy > 6) {
      impact = vy;
      p.py = p.y - vy * -0.28; // small bounce
    } else {
      p.py = p.y;
    }
  }
  return impact;
}

/** Circle-vs-circle push-apart for overlapping points with radius. */
function collidePointPoint(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const minDist = a.radius + b.radius;
  const dist2 = dx * dx + dy * dy;
  if (dist2 >= minDist * minDist || dist2 === 0) return;
  const dist = Math.sqrt(dist2);
  const nx = dx / dist;
  const ny = dy / dist;
  const overlap = (minDist - dist) / 2;
  const totalInv = a.invMass + b.invMass;
  if (totalInv === 0) return;
  a.x -= nx * overlap * (a.invMass / totalInv) * 2;
  a.y -= ny * overlap * (a.invMass / totalInv) * 2;
  b.x += nx * overlap * (b.invMass / totalInv) * 2;
  b.y += ny * overlap * (b.invMass / totalInv) * 2;
}

/**
 * Advance the world one fixed step (dt seconds), with substeps for stability.
 * Fires onBreak for snapped constraints and onImpact for hard hits.
 */
export function stepWorld(world, dt) {
  const substeps = 3;
  const h = dt / substeps;
  for (let s = 0; s < substeps; s++) {
    integrate(world, h);
    for (let iter = 0; iter < 8; iter++) {
      for (const c of world.constraints) {
        const wasBroken = c.broken;
        solveConstraint(c);
        if (!wasBroken && c.broken && world.onBreak) world.onBreak(c);
      }
    }
    for (const p of world.points) {
      for (const seg of world.segments) {
        const hit = collidePointSegment(p, seg);
        if (hit > 9 && world.onImpact) world.onImpact(p.x, p.y, hit);
      }
      for (const c of world.constraints) {
        const hit = collidePointBeam(p, c);
        if (hit > 9 && world.onImpact) world.onImpact(p.x, p.y, hit);
      }
      const floorHit = collidePointBounds(world, p);
      if (floorHit > 9 && world.onImpact) world.onImpact(p.x, p.y, floorHit);
    }
    // Pairwise circle collisions, cheap enough at sandbox scale.
    const pts = world.points;
    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        collidePointPoint(pts[i], pts[j]);
      }
    }
  }
  world.time += dt;
}

/** A point's speed in px/s. (x - px) is the displacement of one substep. */
export function pointSpeed(p, dt) {
  const h = (dt || 1 / 60) / 3;
  return Math.hypot(p.x - p.px, p.y - p.py) / h;
}
