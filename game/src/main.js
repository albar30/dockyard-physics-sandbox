// main.js — the dockyard's front desk: builds the yard, wires the tools,
// drives the crane and the cannon, watches challenges, and runs the loop.
// The game plays at a fixed 60 Hz step so a scene replays the same way
// every time, which is what makes the screenshots reproducible.

import { PhysicsWorld, makeBeam, makeParticle, makeRope } from './physics.js';
import {
  LEFT_QUAY_END,
  QUAY_TOP,
  RIGHT_QUAY_START,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  bodyCenter,
  buildStaticWorld,
  destroyBody,
  makeBarge,
  makeBallBody,
  makeCannon,
  makeContainer,
  makeCrate,
  makeCrane,
  makeTower,
  makeWreckingBall,
  spawnBeam,
} from './world.js';
import { makeChallenges, updateChallenges } from './challenges.js';
import { canAfford, makeBudget, spendSteel, toolById, TOOLS } from './tools.js';
import { attachInput } from './input.js';
import { renderGame } from './render.js';
import { makeRandom, rangeRandom } from './random.js';
import { setupShot, tickShot } from './shots.js';

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') ?? 7);

window.__gameErrors = [];
window.addEventListener('error', (event) => {
  window.__gameErrors.push(String(event.message));
  const el = document.getElementById('game-errors');
  if (el) el.textContent = window.__gameErrors.join(' | ');
});
export const game = {
  physics: null,
  bodies: [],
  tower: [],
  towerCrownStart: { x: 0, y: 0 },
  barge: null,
  crane: null,
  wrecking: null,
  cannon: null,
  challenges: null,
  budget: null,
  activeTool: 'beam',
  paused: false,
  gravityMode: 'earth',
  splinters: [],
  toast: null,
  dragPreview: null,
  grabbed: null,
  mouse: null,
  keys: new Set(),
  clouds: [],
  shotName: null,
  shotTime: 0,
  shotReleased: false,
  shotFired: false,
  stats: { beamsBuilt: 0, partsSpawned: 0, beamsBroken: 0 },
  time: 0,
};

function makeClouds(rng) {
  const clouds = [];
  for (let i = 0; i < 6; i++) {
    clouds.push({
      x: rangeRandom(rng, 0, WORLD_WIDTH),
      y: rangeRandom(rng, 50, 260),
      speed: rangeRandom(rng, 2, 7),
    });
  }
  return clouds;
}

function resetYard() {
  game.physics = new PhysicsWorld({ gravity: 900, waterY: 648 });
  buildStaticWorld(game.physics);
  game.bodies = [];
  game.tower = makeTower(game.physics);
  game.bodies.push(...game.tower);
  game.barge = makeBarge(game.physics, 620, 632);
  game.bodies.push(game.barge);
  game.crane = makeCrane(game.physics);
  game.wrecking = makeWreckingBall(game.physics);
  game.bodies.push({
    kind: 'wrecking',
    color: '#3a3f45',
    label: '',
    particles: [game.wrecking.ball],
    constraints: [],
    startX: game.wrecking.ball.x,
    startY: game.wrecking.ball.y,
  });
  game.cannon = makeCannon();
  game.challenges = makeChallenges();
  game.budget = makeBudget(120);
  game.splinters = [];
  game.toast = null;
  game.dragPreview = null;
  game.grabbed = null;
  game.towerCrownStart = bodyCenter(game.tower[game.tower.length - 1]);
  game.stats = { beamsBuilt: 0, partsSpawned: 0, beamsBroken: 0 };
  game.clouds = makeClouds(makeRandom(seed));
  // A few loose parts on the left quay so the yard never starts empty.
  game.bodies.push(makeCrate(game.physics, 150, QUAY_TOP - 24));
  game.bodies.push(makeBallBody(game.physics, 250, QUAY_TOP - 18, 16, { mass: 1 }));
}

game.resetYard = resetYard;

function showToast(text) {
  game.toast = { text, life: 3 };
}

function addSplinters(x, y, color, count = 8) {
  for (let i = 0; i < count; i++) {
    game.splinters.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 160,
      vy: -Math.random() * 120,
      life: 1,
      color,
    });
  }
}

function watchBrokenBeams(before) {
  for (const c of game.physics.constraints) {
    if (c.broken && !before.has(c)) {
      game.stats.beamsBroken += 1;
      const mx = (c.a.x + c.b.x) / 2;
      const my = (c.a.y + c.b.y) / 2;
      addSplinters(mx, my, c.material === 'wood' ? '#a9743f' : '#7d8ea3', 6);
    }
  }
}

function brokenBeamSet() {
  return new Set(game.physics.constraints.filter((c) => c.broken));
}

// ---- building actions (the toolbar calls these) ----

game.addJoint = function addJoint(x, y, pinned = false) {
  return game.physics.addParticle(
    makeParticle(x, y, { radius: 5, mass: 0.6, kind: 'joint', pinned }),
  );
};

game.jointAt = function jointAt(x, y) {
  let best = null;
  let bestDist = 12;
  for (const p of game.physics.particles) {
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
};

game.addBeamBetween = function addBeamBetween(a, b, material) {
  if (!a || !b) return null;
  const beam = game.physics.addConstraint(
    makeBeam(a, b, { material, breakStrain: material === 'wood' ? 0.06 : 0.1 }),
  );
  game.stats.beamsBuilt += 1;
  return beam;
};

function placeBeam(material, x1, y1, x2, y2) {
  const tool = toolById(material === 'wood' ? 'wood' : 'beam');
  if (!spendSteel(game.budget, tool)) {
    showToast('Not enough steel — erase something first');
    return;
  }
  const built = spawnBeam(game.physics, x1, y1, x2, y2, material);
  game.stats.beamsBuilt += 1;
  void built;
}

function placeRope(x1, y1, x2, y2) {
  const tool = toolById('rope');
  if (!spendSteel(game.budget, tool)) {
    showToast('Not enough steel — erase something first');
    return;
  }
  let a = null;
  let b = null;
  let da = 40;
  let db = 40;
  for (const p of game.physics.particles) {
    if (p.dead || p.pinned) continue;
    const d1 = Math.hypot(p.x - x1, p.y - y1);
    const d2 = Math.hypot(p.x - x2, p.y - y2);
    if (d1 < da) {
      da = d1;
      a = p;
    }
    if (d2 < db) {
      db = d2;
      b = p;
    }
  }
  if (a && b && a !== b) game.physics.addConstraint(makeRope(a, b, {}));
}

function spawnAt(tool, x, y) {
  const toolDef = toolById(tool);
  if (!spendSteel(game.budget, toolDef)) {
    showToast('Not enough steel — erase something first');
    return;
  }
  if (tool === 'crate') game.bodies.push(makeCrate(game.physics, x, y));
  else game.bodies.push(makeBallBody(game.physics, x, y, 16, { mass: 1 }));
  game.stats.partsSpawned += 1;
}

game.spawnCrateAt = function spawnCrateAt(x, y) {
  const crate = makeCrate(game.physics, x, y);
  game.bodies.push(crate);
  return crate;
};

game.spawnContainerAt = function spawnContainerAt(x, y, color) {
  const container = makeContainer(game.physics, x, y, color);
  game.bodies.push(container);
  return container;
};

function fireCannon(targetX, targetY) {
  if (game.cannon.cooldown > 0) return;
  game.cannon.cooldown = 0.8;
  const dx = targetX - game.cannon.x;
  const dy = targetY - game.cannon.y;
  const angle = Math.atan2(dy, dx);
  game.cannon.angle = Math.max(-1.5, Math.min(-0.05, angle));
  // Speed is px per substep (two substeps run per step), so 210 here is
  // about 400 px/s on screen: a lob that drops onto the barge target
  // instead of overshooting it.
  const speed = 210;
  const crate = makeCrate(game.physics, game.cannon.x + Math.cos(angle) * 60, game.cannon.y + Math.sin(angle) * 60);
  for (const p of crate.particles) {
    p.px = p.x - Math.cos(angle) * speed * 0.016;
    p.py = p.y - Math.sin(angle) * speed * 0.016;
  }
  game.bodies.push(crate);
  game.stats.partsSpawned += 1;
}

game.fireCannon = fireCannon;

function eraseAt(x, y) {
  // Remove the nearest beam first, then the nearest body.
  let bestBeam = null;
  let bestDist = 26;
  for (const c of game.physics.constraints) {
    if (c.broken || c.type === 'rope') continue;
    const mx = (c.a.x + c.b.x) / 2;
    const my = (c.a.y + c.b.y) / 2;
    const d = Math.hypot(mx - x, my - y);
    if (d < bestDist) {
      bestDist = d;
      bestBeam = c;
    }
  }
  if (bestBeam) {
    bestBeam.broken = true;
    addSplinters((bestBeam.a.x + bestBeam.b.x) / 2, (bestBeam.a.y + bestBeam.b.y) / 2, '#7d8ea3', 4);
    return;
  }
  let bestBody = null;
  bestDist = 46;
  for (const body of game.bodies) {
    if (body.kind === 'barge' || body.kind === 'wrecking') continue;
    const c = bodyCenter(body);
    const d = Math.hypot(c.x - x, c.y - y);
    if (d < bestDist) {
      bestDist = d;
      bestBody = body;
    }
  }
  if (bestBody) {
    destroyBody(game.physics, bestBody);
    game.bodies = game.bodies.filter((b) => b !== bestBody);
    game.tower = game.tower.filter((b) => b !== bestBody);
    game.budget.steel = Math.min(game.budget.startSteel, game.budget.steel + 3);
  }
}

// ---- the crane ----

function nearestGrabbable(x, y) {
  let best = null;
  let bestDist = 40;
  for (const body of game.bodies) {
    if (body.kind !== 'crate' && body.kind !== 'container') continue;
    for (const p of body.particles) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = body;
      }
    }
  }
  return best;
}

game.attachHook = function attachHook(body) {
  if (game.crane.grabLink) return;
  const top = body.particles.reduce((best, p) => (p.y < best.y ? p : best), body.particles[0]);
  game.crane.grabLink = game.physics.addConstraint(makeRope(game.crane.hook, top, {}));
  game.crane.grabbed = body;
};

function releaseHook() {
  if (!game.crane.grabLink) {
    const target = nearestGrabbable(game.crane.hook.x, game.crane.hook.y);
    if (target) game.attachHook(target);
    return;
  }
  game.physics.removeConstraint(game.crane.grabLink);
  game.crane.grabLink = null;
  game.crane.grabbed = null;
}

function updateCrane(dt) {
  const crane = game.crane;
  const speed = 260 * dt;
  if (game.keys.has('a') || game.keys.has('arrowleft')) {
    crane.trolley.x = Math.max(120, crane.trolley.x - speed);
  }
  if (game.keys.has('d') || game.keys.has('arrowright')) {
    crane.trolley.x = Math.min(crane.jibEndX, crane.trolley.x + speed);
  }
  // W/S shortens or lengthens the hook rope.
  const rope = crane.rope;
  if (game.keys.has('w') || game.keys.has('arrowup')) rope.rest = Math.max(40, rope.rest - 220 * dt);
  if (game.keys.has('s') || game.keys.has('arrowdown')) rope.rest = Math.min(420, rope.rest + 220 * dt);
  crane.trolley.px = crane.trolley.x;
  crane.trolley.py = crane.trolley.y;
  if (game.keys.has('e')) releaseHook();
}

// ---- HUD ----

const hud = {
  steel: document.getElementById('hud-steel'),
  score: document.getElementById('hud-score'),
  challenges: document.getElementById('hud-challenges'),
  lift: document.getElementById('hud-lift'),
  toolHint: document.getElementById('hud-tool-hint'),
  paused: document.getElementById('hud-paused'),
};

function syncHud() {
  if (hud.steel) hud.steel.textContent = `Steel ${game.budget.steel}`;
  const score = game.challenges.score + game.stats.beamsBroken * 5;
  if (hud.score) hud.score.textContent = `Score ${score}`;
  if (hud.lift) {
    const lift = game.challenges;
    hud.lift.textContent = lift.liftOk
      ? `LIFT TEST ✓ ${lift.liftKg} t held`
      : `Crane load ${lift.liftKg} t — hold 2 s clear of the quay`;
  }
  if (hud.challenges) {
    hud.challenges.innerHTML = game.challenges.list
      .map((c) => `<div class="challenge ${c.done ? 'done' : ''}">${c.done ? '✓' : '○'} ${c.name}</div>`)
      .join('');
  }
  if (hud.toolHint) {
    const tool = toolById(game.activeTool);
    hud.toolHint.textContent = `${tool.name} — ${tool.hint}`;
  }
  if (hud.paused) hud.paused.style.display = game.paused ? 'block' : 'none';
  for (const button of document.querySelectorAll('#toolbar button')) {
    button.classList.toggle('active', button.dataset.tool === game.activeTool);
  }
}

function selectTool(index) {
  const tool = TOOLS[index];
  if (tool) game.activeTool = tool.id;
  syncHud();
}

// ---- toolbar buttons ----

for (const button of document.querySelectorAll('#toolbar button')) {
  button.addEventListener('click', () => {
    const tool = button.dataset.tool;
    if (tool === 'pause') {
      game.paused = !game.paused;
    } else if (tool === 'gravity') {
      game.gravityMode = game.gravityMode === 'earth' ? 'moon' : 'earth';
      game.physics.gravity = game.gravityMode === 'earth' ? 900 : 320;
    } else if (tool === 'reset') {
      resetYard();
    } else if (tool === 'testcrate') {
      game.bodies.push(makeCrate(game.physics, 120, QUAY_TOP - 120));
    } else {
      game.activeTool = tool;
    }
    syncHud();
  });
}

// ---- the loop ----

const actions = {
  placeBeam,
  placeRope,
  spawnAt,
  fireCannon,
  eraseAt,
  releaseHook,
  togglePause: () => {
    game.paused = !game.paused;
    syncHud();
  },
  toggleGravity: () => {
    game.gravityMode = game.gravityMode === 'earth' ? 'moon' : 'earth';
    game.physics.gravity = game.gravityMode === 'earth' ? 900 : 320;
    syncHud();
  },
  resetYard: () => {
    resetYard();
    syncHud();
  },
  selectTool,
};

attachInput(canvas, game, actions);

let last = performance.now();
let doneBefore = 0;

function simulateStep() {
  game.time += 1 / 60;
  // The engine rebuilds the solid body edges from this list each step, so
  // it must always point at the current bodies array.
  game.physics.dynamicBodies = game.bodies;
  const before = brokenBeamSet();
  game.physics.step(1 / 60);
  watchBrokenBeams(before);
  updateCrane(1 / 60);
  if (game.cannon.cooldown > 0) game.cannon.cooldown -= 1 / 60;
  if (game.shotName) tickShot(game, game.shotName, 1 / 60);
  updateChallenges(game.challenges, game);
  const doneAfter = game.challenges.list.filter((c) => c.done).length;
  if (doneAfter > doneBefore) {
    const fresh = game.challenges.list.filter((c) => c.done)[doneAfter - 1];
    showToast(`CHALLENGE COMPLETE — ${fresh.name}  +100`);
  }
  doneBefore = doneAfter;
  for (const s of game.splinters) {
    s.x += s.vx * (1 / 60);
    s.y += s.vy * (1 / 60);
    s.vy += 300 * (1 / 60);
    s.life -= (1 / 60) * 1.4;
  }
  game.splinters = game.splinters.filter((s) => s.life > 0);
  if (game.toast) {
    game.toast.life -= 1 / 60;
    if (game.toast.life <= 0) game.toast = null;
  }
}

function frame(now) {
  const dt = Math.min((now - last) / 1000, 1 / 30);
  last = now;
  if (!game.paused) simulateStep();
  renderGame(ctx, game, game.time);
  syncHud();
  requestAnimationFrame(frame);
}

resetYard();
if (shotName === 'build' || shotName === 'collapse' || shotName === 'launch') {
  setupShot(game, shotName);
  doneBefore = 0;
}
// Pre-roll: run N fixed steps synchronously at load (?steps=360 is 6 s of
// game time), so scripted screenshot scenes are already in motion on the
// very first painted frame, whatever the browser's frame budget is.
const preRollSteps = Math.max(0, Math.min(1200, Number(params.get('steps') ?? 0) || 0));
for (let i = 0; i < preRollSteps; i++) simulateStep();
syncHud();
requestAnimationFrame(frame);
