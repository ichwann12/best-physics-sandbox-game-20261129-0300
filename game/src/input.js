// input.js — mouse and keyboard build controls for Tumbleworks.
// Drag to place beams/springs/ropes (with grid snap and a rotatable ghost),
// click to drop wheels, balloons, rockets, weights and balls, erase and undo.

import { PART_DEFS } from './parts.js';

export const GRID = 10; // snap step in px

export function snap(value) {
  return Math.round(value / GRID) * GRID;
}

/**
 * Wire the canvas and toolbar to the game. `game` is the object main.js owns:
 * it must expose selectPart, placeSpan, placeDot, eraseAt, undo, togglePause,
 * toggleSlowMo, flipGravity, clearBuild, ignite state and the canvas.
 * Returns a controller with the current ghost preview and input state.
 */
export function createInput(game) {
  const canvas = game.canvas;
  const state = {
    selectedPart: 'wood',
    eraseMode: false,
    dragging: false,
    dragStart: null, // {x, y} world coords where the drag began
    mouse: { x: 0, y: 0, inside: false },
    ghostAngle: 0, // radians, rotated with R while dragging a span part
    ghostLength: 90, // default span length for keyboard-placed parts
    ignite: false, // held SPACE
    ghost: null, // preview shape the renderer draws
  };

  function canvasPos(event) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  }

  function isSpanPart(type) {
    return type === 'wood' || type === 'steel' || type === 'spring' || type === 'rope';
  }

  function updateGhost() {
    const { x, y } = state.mouse;
    if (!state.mouse.inside || state.dragging) {
      // While dragging, the ghost is the live drag line; compute it in main's render.
      if (!state.dragging) state.ghost = null;
      return;
    }
    const type = state.selectedPart;
    if (state.eraseMode) {
      state.ghost = { kind: 'dot', x: snap(x), y: snap(y), radius: 26, label: 'erase', valid: true };
      return;
    }
    if (isSpanPart(type)) {
      const len = state.ghostLength;
      const x2 = x + Math.cos(state.ghostAngle) * len;
      const y2 = y + Math.sin(state.ghostAngle) * len;
      state.ghost = {
        kind: 'span',
        x1: snap(x), y1: snap(y),
        x2: snap(x2), y2: snap(y2),
        valid: len >= 20 && len <= 220,
      };
    } else {
      const radius = type === 'wheel' ? 17 : type === 'weight' ? 19 : type === 'balloon' ? 15 : 13;
      state.ghost = { kind: 'dot', x: snap(x), y: snap(y), radius, label: PART_DEFS[type].name, valid: true };
    }
  }

  function beginDrag(pos) {
    state.dragging = true;
    state.dragStart = { x: snap(pos.x), y: snap(pos.y) };
  }

  function endDrag(pos) {
    if (!state.dragging) return;
    state.dragging = false;
    const start = state.dragStart;
    const end = { x: snap(pos.x), y: snap(pos.y) };
    state.dragStart = null;
    const type = state.selectedPart;
    if (state.eraseMode) {
      game.eraseAt(end.x, end.y, 30);
      return;
    }
    if (isSpanPart(type)) {
      const len = Math.hypot(end.x - start.x, end.y - start.y);
      if (len < 18) {
        // A click, not a drag: place a default-length span at the ghost angle.
        const x2 = start.x + Math.cos(state.ghostAngle) * state.ghostLength;
        const y2 = start.y + Math.sin(state.ghostAngle) * state.ghostLength;
        game.placeSpan(type, start.x, start.y, snap(x2), snap(y2));
      } else {
        game.placeSpan(type, start.x, start.y, end.x, end.y);
      }
    } else {
      game.placeDot(type, end.x, end.y);
    }
    updateGhost();
  }

  canvas.addEventListener('pointerdown', (event) => {
    game.audio.unlock();
    const pos = canvasPos(event);
    state.mouse.x = pos.x;
    state.mouse.y = pos.y;
    state.mouse.inside = true;
    canvas.setPointerCapture(event.pointerId);
    beginDrag(pos);
  });

  canvas.addEventListener('pointermove', (event) => {
    const pos = canvasPos(event);
    state.mouse.x = pos.x;
    state.mouse.y = pos.y;
    state.mouse.inside = true;
    if (state.dragging && state.dragStart) {
      const type = state.selectedPart;
      if (isSpanPart(type) && !state.eraseMode) {
        const end = { x: snap(pos.x), y: snap(pos.y) };
        const len = Math.hypot(end.x - state.dragStart.x, end.y - state.dragStart.y);
        state.ghost = {
          kind: 'span',
          x1: state.dragStart.x, y1: state.dragStart.y,
          x2: end.x, y2: end.y,
          valid: len >= 18 && len <= 260,
        };
      } else if (state.eraseMode) {
        game.eraseAt(pos.x, pos.y, 30);
        state.ghost = { kind: 'dot', x: snap(pos.x), y: snap(pos.y), radius: 26, label: 'erase', valid: true };
      }
    } else {
      updateGhost();
    }
  });

  canvas.addEventListener('pointerup', (event) => {
    endDrag(canvasPos(event));
  });

  canvas.addEventListener('pointerleave', () => {
    state.mouse.inside = false;
    if (!state.dragging) state.ghost = null;
  });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  // Toolbar: part buttons, erase, undo, play, slow-mo, gravity, clear.
  document.querySelectorAll('#toolbar .tool[data-part]').forEach((el) => {
    el.addEventListener('click', () => {
      game.audio.unlock();
      game.audio.click();
      selectPart(el.dataset.part);
    });
  });

  function selectPart(type) {
    state.selectedPart = type;
    state.eraseMode = false;
    document.querySelectorAll('#toolbar .tool[data-part]').forEach((el) => {
      el.classList.toggle('active', el.dataset.part === type);
    });
    document.getElementById('eraseBtn').classList.remove('active');
    game.onHint(PART_DEFS[type].hint);
    updateGhost();
  }

  document.getElementById('eraseBtn').addEventListener('click', () => {
    game.audio.unlock();
    state.eraseMode = !state.eraseMode;
    document.getElementById('eraseBtn').classList.toggle('active', state.eraseMode);
    if (state.eraseMode) game.onHint('Erase mode: click or drag over parts to remove them. Click Erase again to go back to building.');
    updateGhost();
  });
  document.getElementById('undoBtn').addEventListener('click', () => { game.audio.unlock(); game.undo(); });
  document.getElementById('playBtn').addEventListener('click', () => { game.audio.unlock(); game.togglePause(); });
  document.getElementById('slowBtn').addEventListener('click', () => { game.audio.unlock(); game.toggleSlowMo(); });
  document.getElementById('gravBtn').addEventListener('click', () => { game.audio.unlock(); game.flipGravity(); });
  document.getElementById('clearBtn').addEventListener('click', () => { game.audio.unlock(); game.clearBuild(); });

  document.getElementById('soundBtn').addEventListener('click', (event) => {
    const audio = game.audio;
    audio.unlock();
    audio.setEnabled(!audio.isEnabled());
    event.target.textContent = audio.isEnabled() ? '🔊 Sound on' : '🔇 Sound off';
    if (audio.isEnabled()) audio.click();
  });

  // Keyboard shortcuts.
  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    const key = event.key.toLowerCase();
    if (key === ' ') {
      event.preventDefault();
      state.ignite = true;
      game.audio.unlock();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && key === 'z') {
      event.preventDefault();
      game.undo();
      return;
    }
    if (key === 'p') game.togglePause();
    else if (key === 's') game.toggleSlowMo();
    else if (key === 'g') game.flipGravity();
    else if (key === 'e') document.getElementById('eraseBtn').click();
    else if (key === 'c') game.clearBuild();
    else if (key === 'r') {
      // Rotate the ghost by 15 degrees for precise angled placement.
      state.ghostAngle += Math.PI / 12;
      state.ghostLength = state.ghostLength;
      updateGhost();
    } else if (key === '1') selectPart('wood');
    else if (key === '2') selectPart('steel');
    else if (key === '3') selectPart('wheel');
    else if (key === '4') selectPart('spring');
    else if (key === '5') selectPart('rope');
    else if (key === '6') selectPart('balloon');
    else if (key === '7') selectPart('rocket');
    else if (key === '8') selectPart('weight');
    else if (key === '9') selectPart('ball');
  });

  window.addEventListener('keyup', (event) => {
    if (event.key === ' ') state.ignite = false;
  });

  // Mode tabs.
  document.querySelectorAll('#modeTabs .tab').forEach((el) => {
    el.addEventListener('click', () => {
      game.audio.unlock();
      game.setMode(el.dataset.mode);
    });
  });

  document.getElementById('resultRetry').addEventListener('click', () => {
    game.audio.unlock();
    game.setMode(game.mode);
  });
  document.getElementById('resultNext').addEventListener('click', () => {
    game.audio.unlock();
    const order = ['sandbox', 'bridge', 'tower', 'flight'];
    const next = order[(order.indexOf(game.mode) + 1) % order.length];
    game.setMode(next === 'sandbox' ? 'bridge' : next);
  });

  updateGhost();
  return state;
}
