// input.js — mouse and keyboard for the dockyard. The pointer builds: drag
// a beam between two points, click to drop a crate or a ball, drag a rope
// between two parts, drag the wrecking ball back and let go. The keyboard
// drives the crane (A/D trolley, W/S hook, Space release) and the tools
// (1–0), pause (P), gravity (G) and reset (R).

import { nearestParticle, snapPoint } from './tools.js';

export function toWorld(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = 1280 / rect.width;
  const scaleY = 720 / rect.height;
  return {
    x: (clientX - rect.left) * scaleX,
    y: (clientY - rect.top) * scaleY,
  };
}

export function attachInput(canvas, game, actions) {
  const pointer = { down: false, startX: 0, startY: 0, x: 0, y: 0, moved: 0 };
  game.keys = new Set();

  canvas.addEventListener('pointerdown', (event) => {
    const p = toWorld(canvas, event.clientX, event.clientY);
    pointer.down = true;
    pointer.startX = p.x;
    pointer.startY = p.y;
    pointer.x = p.x;
    pointer.y = p.y;
    pointer.moved = 0;
    canvas.setPointerCapture(event.pointerId);
    const tool = game.activeTool;
    if (tool === 'crate' || tool === 'ball') {
      actions.spawnAt(tool, p.x, p.y);
    } else if (tool === 'cannon') {
      actions.fireCannon(p.x, p.y);
    } else if (tool === 'erase') {
      actions.eraseAt(p.x, p.y);
    } else if (tool === 'grab' || tool === 'wreck') {
      game.grabbed = nearestParticle(game.physics, p.x, p.y, tool === 'wreck' ? 60 : 40);
      if (tool === 'wreck' && !game.grabbed) game.grabbed = game.wrecking.ball;
    }
  });

  canvas.addEventListener('pointermove', (event) => {
    const p = toWorld(canvas, event.clientX, event.clientY);
    pointer.x = p.x;
    pointer.y = p.y;
    pointer.moved += Math.abs(p.x - pointer.startX) + Math.abs(p.y - pointer.startY);
    game.mouse = p;
    const tool = game.activeTool;
    if (!pointer.down) return;
    if (tool === 'beam' || tool === 'wood' || tool === 'rope') {
      const a = snapPoint(game.physics, pointer.startX, pointer.startY);
      game.dragPreview = {
        x1: a.x,
        y1: a.y,
        x2: p.x,
        y2: p.y,
        length: Math.hypot(p.x - a.x, p.y - a.y),
      };
    }
    if (game.grabbed) {
      game.grabbed.x = p.x;
      game.grabbed.y = p.y;
      game.grabbed.px = p.x;
      game.grabbed.py = p.y;
    }
  });

  canvas.addEventListener('pointerup', (event) => {
    const p = toWorld(canvas, event.clientX, event.clientY);
    pointer.down = false;
    const tool = game.activeTool;
    if ((tool === 'beam' || tool === 'wood' || tool === 'rope') && game.dragPreview) {
      const length = game.dragPreview.length;
      if (length > 24) {
        if (tool === 'rope') actions.placeRope(pointer.startX, pointer.startY, p.x, p.y);
        else actions.placeBeam(tool, pointer.startX, pointer.startY, p.x, p.y);
      }
      game.dragPreview = null;
    }
    game.grabbed = null;
  });

  window.addEventListener('keydown', (event) => {
    if (event.target && (event.target.tagName === 'INPUT' || event.target.tagName === 'TEXTAREA')) return;
    const key = event.key.toLowerCase();
    game.keys.add(key);
    if (key === ' ') {
      event.preventDefault();
      actions.releaseHook();
    }
    if (key === 'p') actions.togglePause();
    if (key === 'g') actions.toggleGravity();
    if (key === 'r') actions.resetYard();
    const toolIndex = '1234567890'.indexOf(key);
    if (toolIndex !== -1) actions.selectTool(toolIndex);
  });

  window.addEventListener('keyup', (event) => {
    game.keys.delete(event.key.toLowerCase());
  });
}
