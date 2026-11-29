// shots.js — deterministic screenshot scenes for Tumbleworks, built by the
// game's own code (no hand-drawn mockups). ?shot=1..4 in the URL picks one:
// the page builds the scene, steps the simulation a fixed number of frames
// with a seeded random source, then holds it for the screenshot.
// Shot 1 is the cover: a bridge mid-collapse, toolbar visible.

import { createWorld, stepWorld } from './physics.js';
import { loadLevel } from './levels.js';
import { placeSpanPart, placeDotPart, placeRope, tieToNearest, updatePartBehaviours } from './parts.js';
import { burst, confetti, updateParticles } from './render.js';

/** Tiny seeded RNG so every screenshot run looks the same. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Build one shot scene into a fresh world. Returns
 * { world, parts, state, level, particles, levelId, win, winStars }.
 * The scene is fully deterministic: fixed steps, seeded particles.
 * `trace` (optional) is called every 15 simulated steps with
 * (stepIndex, world, parts) for play-testing.
 */
export function buildShot(shotNumber, trace = null) {
  const rng = mulberry32(20261129 + shotNumber * 7919);
  const world = createWorld({ width: 1280, height: 720, groundY: 640 });
  const particles = [];
  let levelId = 'bridge';
  let win = null;
  let winStars = 0;

  const onBreak = (c) => {
    burst(particles, (c.a.x + c.b.x) / 2, (c.a.y + c.b.y) / 2, 14, { color: '#b07a3e', kind: 'spark', speed: 220 });
  };
  const onImpact = (x, y, strength) => {
    if (strength > 13) burst(particles, x, y, 4, { color: '#ffd682', kind: 'spark', speed: 150 });
  };

  if (shotNumber === 1) {
    // COVER — Bridge the Gap mid-collapse: a wooden truss bridge spans the
    // chasm, the cart is halfway across, and the middle deck beam has just
    // snapped under the load, planks and the cart tipping into the gap.
    const { level, parts, state } = loadLevel(world, 'bridge');
    const starterIds = parts.map((p) => p.id);
    const beams = [];
    // A proper truss UNDER the deck: the roadway stays clear for the cart,
    // and the structure hangs below it in the chasm. Every beam end lands
    // on a shared joint, so the bridge is one connected structure.
    // Deck, overlapping the cliff tops to rest on them.
    beams.push(placeSpanPart(world, 'wood', 450, 640, 560, 640));
    beams.push(placeSpanPart(world, 'wood', 560, 640, 660, 640));
    beams.push(placeSpanPart(world, 'wood', 660, 640, 790, 640));
    // Bottom chord and hangers.
    beams.push(placeSpanPart(world, 'wood', 560, 680, 660, 680));
    beams.push(placeSpanPart(world, 'wood', 560, 640, 560, 680));
    beams.push(placeSpanPart(world, 'wood', 660, 640, 660, 680));
    // Diagonal braces in the lower bays.
    beams.push(placeSpanPart(world, 'wood', 450, 640, 560, 680));
    beams.push(placeSpanPart(world, 'wood', 560, 680, 660, 640));
    beams.push(placeSpanPart(world, 'wood', 560, 640, 660, 680));
    beams.push(placeSpanPart(world, 'wood', 660, 680, 790, 640));
    parts.push(...beams);
    // Pin the truss ends to the cliffs: the bridge is anchored where it
    // meets solid ground, so it holds its height instead of floating.
    pinPoint(beams[0].points[0]);
    pinPoint(beams[2].points[1]);
    // The cart rolls onto the bridge on its own.
    for (const wheel of state.cart) {
      const p = wheel.points[0];
      p.px = p.x - 3.0; // rolling speed: 540 px/s (per-substep units)
    }
    // A weight dropped on the middle span to overload it.
    const weight = placeDotPart(world, 'weight', 620, 300);
    parts.push(weight);
    world.onBreak = onBreak;
    world.onImpact = onImpact;
    // The cart reaches mid-bridge around step 90; then the overloaded middle
    // deck beam snaps and the collapse plays out honestly from there.
    let step = runSteps(world, parts, 90, particles, { ignite: false }, trace, 0);
    const midDeck = beams[1];
    if (midDeck && midDeck.constraints[0]) {
      midDeck.constraints[0].broken = true;
      burst(particles, 610, 640, 18, { color: '#b07a3e', kind: 'spark', speed: 240 });
    }
    runSteps(world, parts, 45, particles, { ignite: false }, trace, step);
    return { world, parts, state, level, particles, levelId, win, winStars, rng, starterIds, camera: { x: 620, y: 600, scale: 1.2 } };
  }

  if (shotNumber === 2) {
    // Tower mid-topple: a heavy ball smashes into the tower, blocks flying.
    const { level, parts, state } = loadLevel(world, 'tower');
    const starterIds = parts.map((p) => p.id);
    const ball = placeDotPart(world, 'ball', 700, 470);
    ball.points[0].px = 700 - 2.2; // fast throw: 400 px/s (per-substep units)
    ball.points[0].py = 470 + 0.3;
    parts.push(ball);
    const weight = placeDotPart(world, 'weight', 760, 420);
    weight.points[0].px = 760 - 2; // 360 px/s
    parts.push(weight);
    world.onBreak = onBreak;
    world.onImpact = onImpact;
    runSteps(world, parts, 95, particles, { ignite: false });
    return { world, parts, state, level, particles, levelId: 'tower', win, winStars, rng, starterIds, camera: { x: 900, y: 500, scale: 1.2 } };
  }

  if (shotNumber === 3) {
    // Rocket cart mid-flight: balloons and a burning rocket lift the cart
    // toward the high flag, flame trail and dust below.
    const { level, parts, state } = loadLevel(world, 'flight');
    const starterIds = parts.map((p) => p.id);
    const balloon1 = placeDotPart(world, 'balloon', 560, 520);
    const balloon2 = placeDotPart(world, 'balloon', 640, 520);
    const rocket = placeDotPart(world, 'rocket', 600, 545);
    parts.push(balloon1, balloon2, rocket);
    tieToNearest(world, balloon1);
    tieToNearest(world, balloon2);
    tieToNearest(world, rocket);
    // A rope dangling from the cart for good measure.
    const rope = placeRope(world, 600, 600, 600, 655);
    parts.push(rope);
    world.onImpact = onImpact;
    // The rocket burns for the first part of the flight; balloons lift throughout.
    for (let i = 0; i < 170; i++) {
      const burning = i < 120;
      updatePartBehaviours(world, parts, { ignite: burning }, 1 / 60, (x, y) => {
        burst(particles, x, y, 2, { color: i % 2 ? '#ffb347' : '#ff6b35', kind: 'flame', speed: 60, life: 0.35 });
      });
      stepWorld(world, 1 / 60);
      updateParticles(particles, 1 / 60);
    }
    return { world, parts, state, level, particles, levelId: 'flight', win, winStars, rng, starterIds, camera: { x: 620, y: 300, scale: 1.2 } };
  }

  // Shot 4 — challenge complete: the bridge held, the cart reached the flag,
  // three stars and confetti over the finished structure.
  const { level, parts, state } = loadLevel(world, 'bridge');
  const starterIds = parts.map((p) => p.id);
  const beams = [];
  // Steel deck on a wooden truss hung below it: the roadway stays clear.
  beams.push(placeSpanPart(world, 'steel', 450, 640, 560, 640));
  beams.push(placeSpanPart(world, 'steel', 560, 640, 660, 640));
  beams.push(placeSpanPart(world, 'steel', 660, 640, 790, 640));
  beams.push(placeSpanPart(world, 'wood', 560, 680, 660, 680));
  beams.push(placeSpanPart(world, 'wood', 560, 640, 560, 680));
  beams.push(placeSpanPart(world, 'wood', 660, 640, 660, 680));
  beams.push(placeSpanPart(world, 'wood', 450, 640, 560, 680));
  beams.push(placeSpanPart(world, 'wood', 660, 680, 790, 640));
  parts.push(...beams);
  // Pin the truss ends to the cliffs, as in shot 1.
  pinPoint(beams[0].points[0]);
  pinPoint(beams[2].points[1]);
  // The whole cart — bed and wheels together — has arrived at the flag.
  const bed = parts.find((p) => p.type === 'wood' && p.points.length === 2 && p.points[0].x === 300);
  const bedPoints = bed ? bed.points : [];
  const moveCart = (dx) => {
    for (const wheel of state.cart) {
      const p = wheel.points[0];
      p.x += dx; p.px = p.x;
      p.y = 623; p.py = p.y; // resting on the ground by the flag
    }
    for (const p of bedPoints) {
      p.x += dx; p.px = p.x;
      p.y = 600; p.py = p.y;
    }
  };
  moveCart(700); // cart bed 300..380 -> 1000..1080, wheels onto the right cliff
  runSteps(world, parts, 60, particles, { ignite: false });
  confetti(particles, 640, 220, 110);
  confetti(particles, 420, 260, 50);
  confetti(particles, 880, 260, 50);
  updateParticles(particles, 0.4);
  win = { won: true, detail: 'The cart crossed the gap!' };
  winStars = 3;
  return { world, parts, state, level, particles, levelId, win, winStars, rng, starterIds, camera: { x: 700, y: 550, scale: 1.15 } };
}

/** Pin a point in place: it becomes a fixed anchor (a bridge end on a cliff). */
function pinPoint(p) {
  if (!p) return;
  p.fixed = true;
  p.invMass = 0;
  p.px = p.x;
  p.py = p.y;
}

/** Step the world N fixed frames, driving part behaviours and particles. */
function runSteps(world, parts, steps, particles, input, trace = null, stepBase = 0) {
  for (let i = 0; i < steps; i++) {
    updatePartBehaviours(world, parts, input, 1 / 60, null);
    stepWorld(world, 1 / 60);
    updateParticles(particles, 1 / 60);
    if (trace && (i % 15 === 0 || i === steps - 1)) trace(stepBase + i, world, parts);
  }
  return stepBase + steps;
}
