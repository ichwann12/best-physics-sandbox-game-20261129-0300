// render.js — everything Tumbleworks draws: the dusk sky, terrain, materials
// with texture and weight (wood grain, steel rivets, rope), parts, particles
// and screen shake. All canvas 2D, all drawn by hand, no images.

/** One dust/impact/spark particle. */
export function makeParticle(x, y, options = {}) {
  return {
    x, y,
    vx: options.vx ?? (Math.random() - 0.5) * 120,
    vy: options.vy ?? -Math.random() * 120,
    life: options.life ?? 0.7,
    maxLife: options.life ?? 0.7,
    size: options.size ?? 4,
    color: options.color ?? '#d9b380',
    gravity: options.gravity ?? 500,
    kind: options.kind ?? 'dust',
  };
}

export function burst(particles, x, y, count, options = {}) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = (options.speed ?? 140) * (0.4 + Math.random() * 0.8);
    particles.push(makeParticle(x, y, {
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - (options.up ?? 40),
      life: 0.4 + Math.random() * 0.6,
      size: 2 + Math.random() * (options.size ?? 4),
      color: options.color ?? '#d9b380',
      kind: options.kind ?? 'dust',
    }));
  }
}

export function updateParticles(particles, dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    p.vy += p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
}

/** Draw the dusk sky: gradient, low sun, drifting clouds, far hills. */
export function drawSky(ctx, w, h, time) {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#2c2150');
  sky.addColorStop(0.45, '#5b3463');
  sky.addColorStop(0.75, '#b45a4a');
  sky.addColorStop(1, '#e8734a');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Low sun with a warm halo.
  const sunX = 1060;
  const sunY = 210;
  const halo = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 180);
  halo.addColorStop(0, 'rgba(255, 214, 130, 0.9)');
  halo.addColorStop(0.4, 'rgba(255, 170, 90, 0.35)');
  halo.addColorStop(1, 'rgba(255, 170, 90, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(sunX - 190, sunY - 190, 380, 380);
  ctx.fillStyle = '#ffd682';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 42, 0, Math.PI * 2);
  ctx.fill();

  // Slow clouds.
  ctx.fillStyle = 'rgba(255, 220, 190, 0.28)';
  for (let i = 0; i < 4; i++) {
    const cx = ((i * 340 + time * 12) % (w + 260)) - 130;
    const cy = 70 + i * 46;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 90, 18, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 55, cy + 8, 60, 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Far hills, two layers.
  ctx.fillStyle = '#4a2c55';
  ctx.beginPath();
  ctx.moveTo(0, 560);
  ctx.quadraticCurveTo(300, 470, 640, 545);
  ctx.quadraticCurveTo(980, 610, 1280, 520);
  ctx.lineTo(1280, 720);
  ctx.lineTo(0, 720);
  ctx.fill();
  ctx.fillStyle = '#3a2347';
  ctx.beginPath();
  ctx.moveTo(0, 600);
  ctx.quadraticCurveTo(420, 540, 820, 600);
  ctx.quadraticCurveTo(1080, 630, 1280, 590);
  ctx.lineTo(1280, 720);
  ctx.lineTo(0, 720);
  ctx.fill();
}

/** Draw terrain segments: ground with a grassy top, cliffs and perches. */
export function drawTerrain(ctx, world) {
  for (const s of world.segments) {
    const dx = s.x2 - s.x1;
    const dy = s.y2 - s.y1;
    const len = Math.hypot(dx, dy);
    const nx = len === 0 ? 0 : -dy / len;
    const ny = len === 0 ? 0 : dx / len;
    ctx.strokeStyle = '#5a3a22';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(s.x1, s.y1);
    ctx.lineTo(s.x2, s.y2);
    ctx.stroke();
    // Grassy top edge on near-horizontal ground.
    if (Math.abs(dy) < 4) {
      ctx.strokeStyle = '#6f9e4f';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1 - 6);
      ctx.lineTo(s.x2, s.y2 - 6);
      ctx.stroke();
    }
    // Stone hatch marks on the perch legs.
    if (s.tag === 'perch-leg' || s.tag === 'cliff') {
      ctx.strokeStyle = 'rgba(255, 230, 180, 0.35)';
      ctx.lineWidth = 2;
      for (let t = 0.15; t < 1; t += 0.2) {
        const px = s.x1 + dx * t;
        const py = s.y1 + dy * t;
        ctx.beginPath();
        ctx.moveTo(px - nx * 5, py - ny * 5);
        ctx.lineTo(px + nx * 5, py + ny * 5);
        ctx.stroke();
      }
    }
  }
}

/** Draw one part: beams with grain/rivets, circles with faces and rims. */
export function drawPart(ctx, part) {
  if (part.type === 'wood' || part.type === 'steel' || part.type === 'spring' || part.type === 'rope') {
    drawSpanPart(ctx, part);
    return;
  }
  const p = part.points[0];
  if (!p) return;
  if (part.type === 'wheel') {
    ctx.fillStyle = '#3a2a1c';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8a6a45';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius - 5, 0, Math.PI * 2);
    ctx.fill();
    // Spokes, rotating with the wheel's roll.
    ctx.strokeStyle = '#3a2a1c';
    ctx.lineWidth = 3;
    const spin = p.x * 0.05;
    for (let i = 0; i < 3; i++) {
      const a = spin + (i * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(p.x - Math.cos(a) * (p.radius - 5), p.y - Math.sin(a) * (p.radius - 5));
      ctx.lineTo(p.x + Math.cos(a) * (p.radius - 5), p.y + Math.sin(a) * (p.radius - 5));
      ctx.stroke();
    }
    ctx.fillStyle = '#ffd682';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
    ctx.fill();
  } else if (part.type === 'balloon') {
    // String down to the tie point, then the balloon itself.
    const c = part.constraints[0];
    if (c) {
      const other = c.a === p ? c.b : c.a;
      ctx.strokeStyle = '#e8dcc0';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y + p.radius);
      ctx.lineTo(other.x, other.y);
      ctx.stroke();
    }
    const grad = ctx.createRadialGradient(p.x - 5, p.y - 6, 2, p.x, p.y, p.radius + 6);
    grad.addColorStop(0, '#ff8fa3');
    grad.addColorStop(1, '#d6336c');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, p.radius, p.radius + 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath();
    ctx.ellipse(p.x - 5, p.y - 7, 4, 6, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d6336c';
    ctx.beginPath();
    ctx.moveTo(p.x - 4, p.y + p.radius + 4);
    ctx.lineTo(p.x + 4, p.y + p.radius + 4);
    ctx.lineTo(p.x, p.y + p.radius + 10);
    ctx.closePath();
    ctx.fill();
  } else if (part.type === 'rocket') {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = '#e8e8e8';
    ctx.beginPath();
    ctx.moveTo(0, -p.radius - 6);
    ctx.quadraticCurveTo(p.radius * 0.8, -p.radius * 0.4, p.radius * 0.7, p.radius * 0.6);
    ctx.lineTo(p.radius * 0.7, p.radius);
    ctx.lineTo(-p.radius * 0.7, p.radius);
    ctx.lineTo(-p.radius * 0.7, p.radius * 0.6);
    ctx.quadraticCurveTo(-p.radius * 0.8, -p.radius * 0.4, 0, -p.radius - 6);
    ctx.fill();
    ctx.fillStyle = '#e8734a';
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c0392b';
    ctx.beginPath();
    ctx.moveTo(-p.radius * 0.7, p.radius * 0.5);
    ctx.lineTo(-p.radius - 5, p.radius + 8);
    ctx.lineTo(-p.radius * 0.4, p.radius);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(p.radius * 0.7, p.radius * 0.5);
    ctx.lineTo(p.radius + 5, p.radius + 8);
    ctx.lineTo(p.radius * 0.4, p.radius);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    if (part.fuel !== undefined && part.fuel < 100) {
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.fillRect(p.x - 14, p.y + p.radius + 12, 28, 4);
      ctx.fillStyle = part.fuel > 25 ? '#7ed957' : '#e8734a';
      ctx.fillRect(p.x - 14, p.y + p.radius + 12, 28 * (part.fuel / 100), 4);
    }
  } else if (part.type === 'weight') {
    ctx.save();
    ctx.translate(p.x, p.y);
    if (part.golden) {
      const g = ctx.createLinearGradient(-p.radius, -p.radius, p.radius, p.radius);
      g.addColorStop(0, '#ffe27a');
      g.addColorStop(1, '#e8a100');
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = '#7d7468';
    }
    ctx.fillRect(-p.radius, -p.radius, p.radius * 2, p.radius * 2);
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(-p.radius, -p.radius, p.radius * 2, p.radius * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.font = 'bold 15px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(part.golden ? '★' : '10t', 0, 1);
    ctx.restore();
  } else if (part.type === 'ball') {
    const grad = ctx.createRadialGradient(p.x - 4, p.y - 5, 2, p.x, p.y, p.radius + 2);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.5, '#e8734a');
    grad.addColorStop(1, '#b34a2e');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius - 3, 0.6, 2.4);
    ctx.stroke();
  }
}

function drawSpanPart(ctx, part) {
  const pts = part.points;
  if (part.type === 'rope') {
    // A rope drapes as a polyline through its chain of points.
    ctx.strokeStyle = '#c9a06a';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    return;
  }
  const a = pts[0];
  const b = pts[1];
  if (!a || !b) return;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  // A snapped beam draws as two stubs with a gap, so the break reads clearly.
  const broken = part.constraints.length > 0 && part.constraints[0].broken;
  const spans = broken ? [[0, len * 0.42], [len * 0.58, len]] : [[0, len]];
  ctx.save();
  ctx.translate(a.x, a.y);
  ctx.rotate(angle);
  if (part.type === 'wood') {
    for (const [x0, x1] of spans) {
      const w = x1 - x0;
      ctx.fillStyle = '#b07a3e';
      ctx.fillRect(x0, -5, w, 10);
      ctx.fillStyle = '#96622c';
      ctx.fillRect(x0, -5, w, 3);
      // Wood grain lines.
      ctx.strokeStyle = 'rgba(90, 50, 10, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x0 + 4, -1);
      ctx.lineTo(x1 - 4, -1);
      ctx.moveTo(x0 + 6, 2);
      ctx.lineTo(x1 - 8, 2);
      ctx.stroke();
    }
    // End caps and a bolt at each joint.
    ctx.fillStyle = '#7a4a1c';
    ctx.fillRect(0, -5, 3, 10);
    ctx.fillRect(len - 3, -5, 3, 10);
    ctx.fillStyle = '#3a2a1c';
    ctx.beginPath();
    ctx.arc(6, 0, 2.5, 0, Math.PI * 2);
    ctx.arc(len - 6, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (part.type === 'steel') {
    for (const [x0, x1] of spans) {
      const w = x1 - x0;
      ctx.fillStyle = '#8d99ae';
      ctx.fillRect(x0, -4, w, 8);
      ctx.fillStyle = '#6c7a8f';
      ctx.fillRect(x0, -4, w, 2.5);
      ctx.fillStyle = '#e8ecf1';
      ctx.fillRect(x0, 2, w, 1.5);
    }
    // Rivets along the beam.
    ctx.fillStyle = '#3d4451';
    const n = Math.max(2, Math.floor(len / 24));
    for (let i = 0; i <= n; i++) {
      ctx.beginPath();
      ctx.arc((len * i) / n, 0, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (part.type === 'spring') {
    // A coil drawn as a zigzag between the two ends.
    ctx.strokeStyle = '#e8e8e8';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    const coils = 6;
    ctx.moveTo(0, 0);
    for (let i = 1; i < coils * 2; i++) {
      const x = (len * i) / (coils * 2);
      const y = i % 2 === 1 ? -9 : 9;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(len, 0);
    ctx.stroke();
    ctx.fillStyle = '#e8734a';
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.arc(len, 0, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** The flag at the end of a challenge: pole, waving pennant, glow. */
export function drawFlag(ctx, flag, time) {
  if (!flag) return;
  ctx.strokeStyle = '#3a2a1c';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(flag.x, flag.y);
  ctx.lineTo(flag.x, flag.y - 90);
  ctx.stroke();
  const wave = Math.sin(time * 4) * 5;
  ctx.fillStyle = '#3f9e57';
  ctx.beginPath();
  ctx.moveTo(flag.x, flag.y - 90);
  ctx.quadraticCurveTo(flag.x + 22, flag.y - 86 + wave, flag.x + 42, flag.y - 78 + wave);
  ctx.quadraticCurveTo(flag.x + 22, flag.y - 70 + wave, flag.x, flag.y - 62);
  ctx.closePath();
  ctx.fill();
  const glow = ctx.createRadialGradient(flag.x, flag.y - 60, 4, flag.x, flag.y - 60, 60);
  glow.addColorStop(0, 'rgba(255, 230, 130, 0.35)');
  glow.addColorStop(1, 'rgba(255, 230, 130, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(flag.x - 60, flag.y - 120, 120, 120);
}

/** Ghost preview while the player drags a new part into place. */
export function drawGhost(ctx, ghost) {
  if (!ghost) return;
  ctx.save();
  ctx.globalAlpha = 0.65;
  ctx.setLineDash([6, 5]);
  if (ghost.kind === 'span') {
    ctx.strokeStyle = ghost.valid ? '#7ed957' : '#e84a3a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ghost.x1, ghost.y1);
    ctx.lineTo(ghost.x2, ghost.y2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = ghost.valid ? '#7ed957' : '#e84a3a';
    ctx.beginPath();
    ctx.arc(ghost.x1, ghost.y1, 5, 0, Math.PI * 2);
    ctx.arc(ghost.x2, ghost.y2, 5, 0, Math.PI * 2);
    ctx.fill();
    const len = Math.hypot(ghost.x2 - ghost.x1, ghost.y2 - ghost.y1);
    ctx.fillStyle = '#2b1e14';
    ctx.font = 'bold 12px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(len)}px`, (ghost.x1 + ghost.x2) / 2, (ghost.y1 + ghost.y2) / 2 - 12);
  } else {
    ctx.strokeStyle = ghost.valid ? '#7ed957' : '#e84a3a';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(ghost.x, ghost.y, ghost.radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#2b1e14';
    ctx.font = 'bold 12px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(ghost.label, ghost.x, ghost.y - ghost.radius - 8);
  }
  ctx.restore();
}

/** Dust, sparks and flame particles. */
export function drawParticles(ctx, particles) {
  for (const p of particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.globalAlpha = alpha;
    if (p.kind === 'flame') {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * alpha + 1, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'spark') {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
      ctx.stroke();
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * alpha, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

/** Confetti burst for a win. */
export function confetti(particles, x, y, count = 90) {
  const colors = ['#ffd682', '#e8734a', '#7ed957', '#6fb7ff', '#ff8fa3'];
  for (let i = 0; i < count; i++) {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
    const speed = 180 + Math.random() * 320;
    particles.push(makeParticle(x, y, {
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 1.2 + Math.random() * 1.2,
      size: 3 + Math.random() * 4,
      color: colors[i % colors.length],
      gravity: 320,
      kind: 'dust',
    }));
  }
}
