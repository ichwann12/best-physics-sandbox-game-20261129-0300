// main.js — Tumbleworks' game loop, modes and UI wiring. Owns the world, the
// placed parts, the undo stack, the budget, the timer, win checks and the
// ?shot= screenshot presets. Everything else lives in its own module.

import { createWorld, stepWorld, removeGroups } from './physics.js';
import { LEVELS, LEVEL_ORDER, loadLevel, budgetUsed } from './levels.js';
import { PART_DEFS, placeSpanPart, placeRope, placeDotPart, tieToNearest, updatePartBehaviours } from './parts.js';
import { drawSky, drawTerrain, drawPart, drawFlag, drawGhost, drawParticles, burst, confetti, updateParticles } from './render.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { buildShot } from './shots.js';

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const W = 1280;
const H = 720;

const audio = createAudio();

const game = {
  canvas,
  audio,
  mode: 'sandbox',
  world: null,
  level: null,
  parts: [],
  state: null,
  starterIds: new Set(),
  particles: [],
  undoStack: [],
  paused: false,
  slowMo: false,
  won: false,
  winStars: 0,
  playTime: 0,
  shake: 0,
  bestStars: {},
  input: null,
};

try {
  game.bestStars = JSON.parse(localStorage.getItem('tumbleworks-stars') || '{}');
} catch {
  game.bestStars = {};
}

/** Snapshot the world so undo can restore it (points, constraints, parts). */
function snapshotWorld() {
  const pointIndex = new Map(game.world.points.map((p, i) => [p, i]));
  return {
    points: game.world.points.map((p) => ({
      x: p.x, y: p.y, px: p.px, py: p.py,
      invMass: p.invMass, radius: p.radius, fixed: p.fixed,
      group: p.group, groups: [...(p.groups || [])],
      partType: p.partType || null, tag: p.tag,
    })),
    constraints: game.world.constraints.map((c) => ({
      a: pointIndex.get(c.a), b: pointIndex.get(c.b),
      rest: c.rest, stiffness: c.stiffness, kind: c.kind,
      breakStrain: c.breakStrain, broken: c.broken, group: c.group,
    })),
    parts: game.parts.map((part) => ({
      id: part.id, type: part.type,
      fuel: part.fuel ?? null, golden: !!part.golden,
    })),
    cartIds: game.state && game.state.cart ? game.state.cart.map((p) => p.id) : null,
    targetId: game.state && game.state.target ? game.state.target.id : null,
    flag: game.state ? game.state.flag : null,
  };
}

function restoreWorld(snap) {
  const world = createWorld({ width: W, height: H, groundY: 640 });
  world.gravityFlip = game.world.gravityFlip;
  world.onBreak = game.world.onBreak;
  world.onImpact = game.world.onImpact;
  const points = snap.points.map((d) => {
    const p = {
      x: d.x, y: d.y, px: d.px, py: d.py,
      invMass: d.invMass, radius: d.radius, fixed: d.fixed,
      group: d.group, groups: new Set(d.groups || [d.group]),
      partType: d.partType, tag: d.tag,
      links: new Set(),
    };
    world.points.push(p);
    return p;
  });
  for (const d of snap.constraints) {
    const a = points[d.a];
    const b = points[d.b];
    a.links.add(b);
    b.links.add(a);
    world.constraints.push({
      a, b, rest: d.rest, stiffness: d.stiffness, kind: d.kind,
      breakStrain: d.breakStrain, broken: d.broken, strain: 0, group: d.group,
    });
  }
  // Terrain segments are rebuilt from the level definition.
  game.level.buildLevelSegments?.(world);
  game.world = world;
  // Rebuild part records and re-link their points by group.
  const byId = new Map();
  game.parts = snap.parts.map((d) => {
    const part = {
      id: d.id, type: d.type, def: PART_DEFS[d.type],
      points: points.filter((p) => p.group === d.id),
      constraints: world.constraints.filter((c) => c.group === d.id),
      fuel: d.fuel, golden: d.golden,
    };
    byId.set(d.id, part);
    return part;
  });
  game.state = {
    cart: snap.cartIds ? snap.cartIds.map((id) => byId.get(id)).filter(Boolean) : null,
    target: snap.targetId ? byId.get(snap.targetId) : null,
    flag: snap.flag,
  };
  updateHud();
}

function pushUndo() {
  game.undoStack.push(snapshotWorld());
  if (game.undoStack.length > 50) game.undoStack.shift();
}

function setHint(text) {
  document.getElementById('hintBar').textContent = text;
}

function updateHud() {
  const used = budgetUsed(game.parts, game.starterIds);
  const budget = game.level.budget;
  document.getElementById('scoreText').textContent =
    `Parts: ${game.parts.length} · Used: ${used}${Number.isFinite(budget) ? ` / ${budget}` : ''}`;
  const stars = game.bestStars[game.mode] || 0;
  document.getElementById('starText').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  document.getElementById('budgetPill').textContent =
    Number.isFinite(budget) ? `Budget ${used}/${budget}` : 'Budget ∞';
  const t = Math.floor(game.playTime);
  document.getElementById('timerPill').textContent =
    `⏱ ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  document.getElementById('playBtn').querySelector('.name').textContent = game.paused ? 'Play' : 'Pause';
  document.getElementById('playBtn').querySelector('.glyph').textContent = game.paused ? '▶️' : '⏸️';
  document.getElementById('slowBtn').classList.toggle('active', game.slowMo);
  document.getElementById('gravBtn').classList.toggle('active', game.world.gravityFlip < 0);
}

function showResult(won, detail, stars) {
  const card = document.getElementById('resultCard');
  document.getElementById('resultTitle').textContent = won ? `${game.level.name} complete!` : 'So close!';
  document.getElementById('resultStars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  document.getElementById('resultText').textContent =
    `${detail} Built with ${budgetUsed(game.parts, game.starterIds)} budget in ${document.getElementById('timerPill').textContent.replace('⏱ ', '')}.`;
  document.getElementById('resultNext').style.display = game.mode === 'sandbox' ? 'none' : '';
  card.classList.add('show');
}

function hideResult() {
  document.getElementById('resultCard').classList.remove('show');
}

function onWin(detail, stars) {
  game.won = true;
  game.winStars = stars;
  const best = Math.max(game.bestStars[game.mode] || 0, stars);
  game.bestStars[game.mode] = best;
  try { localStorage.setItem('tumbleworks-stars', JSON.stringify(game.bestStars)); } catch { /* private mode */ }
  confetti(game.particles, 640, 240, 120);
  audio.chime();
  game.shake = Math.max(game.shake, 6);
  showResult(true, detail, stars);
  updateHud();
}

/** (Re)build the world for a mode. `segments` keeps terrain for undo restores. */
function setMode(modeId) {
  const level = LEVELS[modeId] ?? LEVELS.sandbox;
  game.mode = modeId;
  game.world = createWorld({ width: W, height: H, groundY: 640 });
  game.particles = [];
  game.undoStack = [];
  game.paused = false;
  game.slowMo = false;
  game.won = false;
  game.winStars = 0;
  game.playTime = 0;
  game.shake = 0;
  hideResult();

  // Terrain segments are rebuilt by the level; stash the builder for undo.
  const loaded = loadLevel(game.world, modeId);
  game.level = loaded.level;
  game.parts = loaded.parts;
  game.state = loaded.state;
  game.starterIds = new Set(loaded.parts.map((p) => p.id));
  game.level.buildLevelSegments = (world) => {
    // Re-run the level builder into a throwaway parts list to recreate terrain.
    const scratch = [];
    loaded.level.buildLevel(world, scratch);
    // Remove the scratch starter parts; only the terrain stays.
    for (const part of scratch) removeGroups(world, [part.id]);
  };

  game.world.onBreak = (c) => {
    burst(game.particles, (c.a.x + c.b.x) / 2, (c.a.y + c.b.y) / 2, 14, { color: '#b07a3e', kind: 'spark', speed: 220 });
    audio.snap();
    game.shake = Math.max(game.shake, 5);
  };
  game.world.onImpact = (x, y, strength) => {
    if (strength > 16) {
      burst(game.particles, x, y, 5, { color: '#d9b380', speed: 110 });
      audio.thud(Math.min(1, strength / 40));
      game.shake = Math.max(game.shake, Math.min(7, strength / 6));
    }
  };

  document.querySelectorAll('#modeTabs .tab').forEach((el) => {
    el.classList.toggle('active', el.dataset.mode === modeId);
  });
  const banner = document.getElementById('goalBanner');
  banner.innerHTML = `${level.name} — ${level.tagline}<small>${level.hint}</small>`;
  setHint(level.hint);
  updateHud();
}

// ---- player actions (called by input.js) ----

game.setMode = setMode;
game.onHint = setHint;

game.placeSpan = (type, x1, y1, x2, y2) => {
  const cost = PART_DEFS[type].cost;
  const used = budgetUsed(game.parts, game.starterIds);
  if (used + cost > game.level.budget) {
    setHint(`Over budget! ${game.level.name} allows ${game.level.budget} budget and you have used ${used}. Erase something first.`);
    return;
  }
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 18 || len > 260) {
    setHint('That span is too short or too long — drag between 18 and 260 px.');
    return;
  }
  pushUndo();
  const part = type === 'rope'
    ? placeRope(game.world, x1, y1, x2, y2)
    : placeSpanPart(game.world, type, x1, y1, x2, y2);
  if (!part) {
    // Both ends landed on the same joint: nothing to place; drop the undo.
    game.undoStack.pop();
    setHint('That span is too short — drag a longer line.');
    return;
  }
  game.parts.push(part);
  audio.pop();
  updateHud();
};

game.placeDot = (type, x, y) => {
  const cost = PART_DEFS[type].cost;
  const used = budgetUsed(game.parts, game.starterIds);
  if (used + cost > game.level.budget) {
    setHint(`Over budget! ${game.level.name} allows ${game.level.budget} budget and you have used ${used}. Erase something first.`);
    return;
  }
  pushUndo();
  const part = placeDotPart(game.world, type, x, y);
  game.parts.push(part);
  // Dropping a wheel, balloon or rocket near a beam ties it on, so vehicles work.
  if (type === 'wheel' || type === 'balloon' || type === 'rocket') tieToNearest(game.world, part);
  audio.pop();
  updateHud();
};

game.eraseAt = (x, y, radius) => {
  const hit = [];
  for (const part of game.parts) {
    if (game.starterIds.has(part.id)) continue; // starter props stay
    for (const p of part.points) {
      if (Math.hypot(p.x - x, p.y - y) < radius + p.radius) { hit.push(part); break; }
    }
    if (hit.includes(part)) continue;
    for (const c of part.constraints) {
      if (c.broken) continue;
      const dx = c.b.x - c.a.x;
      const dy = c.b.y - c.a.y;
      const len2 = dx * dx + dy * dy;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - c.a.x) * dx + (y - c.a.y) * dy) / len2));
      const cx = c.a.x + dx * t;
      const cy = c.a.y + dy * t;
      if (Math.hypot(cx - x, cy - y) < 14) { hit.push(part); break; }
    }
  }
  if (hit.length === 0) return;
  pushUndo();
  const ids = hit.map((p) => p.id);
  removeGroups(game.world, ids);
  game.parts = game.parts.filter((p) => !ids.includes(p.id));
  audio.click();
  updateHud();
};

game.undo = () => {
  const snap = game.undoStack.pop();
  if (!snap) { setHint('Nothing to undo yet.'); return; }
  restoreWorld(snap);
  audio.click();
};

game.togglePause = () => {
  game.paused = !game.paused;
  audio.click();
  updateHud();
};

game.toggleSlowMo = () => {
  game.slowMo = !game.slowMo;
  audio.click();
  updateHud();
};

game.flipGravity = () => {
  game.world.gravityFlip *= -1;
  audio.whoosh();
  setHint(game.world.gravityFlip < 0 ? 'Gravity flipped! Everything falls up now. Press G again to flip back.' : 'Gravity is normal again.');
  updateHud();
};

game.clearBuild = () => {
  if (game.parts.length === game.starterIds.size) { setHint('Nothing of yours to clear — the starter props stay.'); return; }
  pushUndo();
  const playerIds = game.parts.filter((p) => !game.starterIds.has(p.id)).map((p) => p.id);
  removeGroups(game.world, playerIds);
  game.parts = game.parts.filter((p) => game.starterIds.has(p.id));
  game.won = false;
  hideResult();
  audio.click();
  updateHud();
};

// ---- the loop ----

let lastTime = performance.now();
let fixedTime = 0; // time used by sky/flag animation (frozen in shot mode)

function frame(now) {
  requestAnimationFrame(frame);
  const rawDt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  const dt = game.slowMo ? rawDt * 0.35 : rawDt;

  if (!game.paused && !game.shotMode) {
    // Fixed-step physics so the sim is stable at any frame rate.
    let steps = 0;
    let acc = dt;
    while (acc >= 1 / 60 && steps < 5) {
      updatePartBehaviours(game.world, game.parts, game.input, 1 / 60, (x, y) => {
        burst(game.particles, x, y, 2, { color: '#ffb347', kind: 'flame', speed: 60, life: 0.35 });
      });
      // The bridge cart rolls on its own: nudge its wheels toward cruising speed.
      // (x - px) is one substep's displacement, so px/s is (x - px) * 180.
      if (game.mode === 'bridge' && !game.won && game.state.cart) {
        for (const wheel of game.state.cart) {
          const p = wheel.points[0];
          if (!p) continue;
          const vx = (p.x - p.px) * 180;
          if (vx < 130) p.px -= (130 - vx) * (1 / 180) * 0.06;
        }
      }
      stepWorld(game.world, 1 / 60);
      updateParticles(game.particles, 1 / 60);
      game.playTime += 1 / 60;
      acc -= 1 / 60;
      steps++;
    }
    // Win check after stepping.
    if (!game.won && game.level.checkGoal) {
      const result = game.level.checkGoal(game.state);
      if (result && result.won) {
        const stars = game.level.starsFor(budgetUsed(game.parts, game.starterIds), game.level.par);
        onWin(result.detail, stars);
      }
    }
    fixedTime += dt;
  }

  // Render. The sky is a full-canvas backdrop; the world below it is drawn
  // through the camera (zoomed in on the action for screenshot scenes).
  ctx.save();
  if (game.shake > 0.2) {
    ctx.translate((Math.random() - 0.5) * game.shake, (Math.random() - 0.5) * game.shake);
    game.shake *= 0.88;
  }
  drawSky(ctx, W, H, fixedTime);
  if (game.shotMode) {
    const cam = game.camera || { x: 640, y: 540, scale: 1.2 };
    ctx.translate(W / 2, H / 2);
    ctx.scale(cam.scale, cam.scale);
    ctx.translate(-cam.x, -cam.y);
  }
  drawTerrain(ctx, game.world);
  drawFlag(ctx, game.state ? game.state.flag : null, fixedTime);
  for (const part of game.parts) drawPart(ctx, part);
  drawParticles(ctx, game.particles);
  if (!game.shotMode && game.input) drawGhost(ctx, game.input.ghost);
  ctx.restore();
  if (Math.floor(fixedTime * 2) !== Math.floor((fixedTime - dt) * 2)) updateHud();
}

// ---- boot ----

window.addEventListener('error', (event) => {
  document.title = `Tumbleworks ERROR: ${event.message}`;
});

const params = new URLSearchParams(window.location.search);
const shotParam = params.get('shot');
if (shotParam) {
  // Screenshot mode: build a deterministic scene and hold it still.
  const shotNumber = Math.max(1, Math.min(4, parseInt(shotParam, 10) || 1));
  const shot = buildShot(shotNumber);
  game.shotMode = true;
  game.mode = shot.levelId;
  game.level = shot.level;
  game.world = shot.world;
  game.parts = shot.parts;
  game.state = shot.state;
  game.particles = shot.particles;
  game.starterIds = new Set(shot.starterIds || []);
  game.camera = shot.camera || null;
  fixedTime = 2.5;
  document.querySelectorAll('#modeTabs .tab').forEach((el) => {
    el.classList.toggle('active', el.dataset.mode === shot.levelId);
  });
  const banner = document.getElementById('goalBanner');
  banner.innerHTML = `${shot.level.name} — ${shot.level.tagline}<small>${shot.level.hint}</small>`;
  setHint(shot.level.hint);
  if (shot.win) {
    game.won = true;
    game.winStars = shot.winStars;
    document.getElementById('resultTitle').textContent = `${shot.level.name} complete!`;
    document.getElementById('resultStars').textContent = '★'.repeat(shot.winStars) + '☆'.repeat(3 - shot.winStars);
    document.getElementById('resultText').textContent =
      `${shot.win.detail} Built with ${budgetUsed(game.parts, game.starterIds)} budget.`;
    document.getElementById('resultCard').classList.add('show');
  }
  updateHud();
  document.title = 'Tumbleworks';
  // Debug hook for play-testing: ?shot=N&debug=1 dumps part positions.
  if (params.get('debug') === '1') {
    const lines = game.parts.map((part) => {
      const c = part.points.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(' ');
      const broken = part.constraints.some((cc) => cc.broken) ? ' BROKEN' : '';
      return `${part.type} #${part.id} [${c}]${broken}`;
    });
    const pre = document.createElement('pre');
    pre.id = 'shotDebug';
    pre.textContent = lines.join('\n');
    document.body.appendChild(pre);
  }
} else {
  setMode('sandbox');
  game.input = createInput(game);
  document.title = 'Tumbleworks';
  // Self-test hook for play-testing: ?selftest=1 drives the game's own
  // actions (place, undo, mode switch, clear) and reports the result.
  if (params.get('selftest') === '1') {
    const lines = [];
    try {
      game.placeSpan('wood', 200, 600, 300, 600);
      lines.push(`wood beam placed, parts=${game.parts.length}`);
      game.placeSpan('steel', 300, 600, 400, 600);
      game.placeDot('wheel', 500, 623);
      game.placeDot('ball', 600, 500);
      game.placeDot('balloon', 700, 500);
      lines.push(`after dots, parts=${game.parts.length}`);
      game.undo();
      lines.push(`after undo, parts=${game.parts.length}`);
      game.setMode('bridge');
      game.placeSpan('wood', 470, 640, 570, 640);
      lines.push(`bridge mode, parts=${game.parts.length}, budget=${budgetUsed(game.parts, game.starterIds)}`);
      game.togglePause();
      game.togglePause();
      game.flipGravity();
      game.flipGravity();
      game.clearBuild();
      lines.push(`after clear, parts=${game.parts.length}`);
      game.setMode('sandbox');
      lines.push('SELFTEST OK');
    } catch (err) {
      lines.push(`SELFTEST FAIL: ${err.message}`);
    }
    const pre = document.createElement('pre');
    pre.id = 'selftest';
    pre.textContent = lines.join('\n');
    document.body.appendChild(pre);
    document.title = lines.includes('SELFTEST OK') ? 'Tumbleworks SELFTEST OK' : 'Tumbleworks SELFTEST FAIL';
  }
}

requestAnimationFrame(frame);
