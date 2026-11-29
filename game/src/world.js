// world.js — the dockyard itself: quays, water, the gantry crane, the
// container tower, the barge with its target, the cannon, and the factories
// that build crates, containers, balls and beams out of particles.
//
// Layout (1280 x 720 world): left quay 0–480, water gap 480–780, right
// quay 780–1280. The barge floats in the gap; the tower stands on the
// right quay; the crane's jib reaches out over the gap from the left.

import { makeBeam, makeParticle, makeRope } from './physics.js';

export const WORLD_WIDTH = 1280;
export const WORLD_HEIGHT = 720;
export const LEFT_QUAY_END = 480;
export const RIGHT_QUAY_START = 780;
export const QUAY_TOP = 600;
export const WATER_Y = 648;

export function buildStaticWorld(physics) {
  // Quay tops and walls; each segment's normal points to the side a
  // particle resting on it is expected to be on.
  physics.addSegment(0, QUAY_TOP, LEFT_QUAY_END, QUAY_TOP, 0, -1);
  physics.addSegment(RIGHT_QUAY_START, QUAY_TOP, WORLD_WIDTH, QUAY_TOP, 0, -1);
  physics.addSegment(LEFT_QUAY_END, QUAY_TOP, LEFT_QUAY_END, WORLD_HEIGHT, 1, 0);
  physics.addSegment(RIGHT_QUAY_START, QUAY_TOP, RIGHT_QUAY_START, WORLD_HEIGHT, -1, 0);
  physics.addSegment(0, WORLD_HEIGHT - 8, WORLD_WIDTH, WORLD_HEIGHT - 8, 0, -1);
}

export function makeBoxBody(physics, cx, cy, w, h, options = {}) {
  const hw = w / 2;
  const hh = h / 2;
  const mass = options.mass ?? 1;
  const body = {
    kind: options.kind ?? 'crate',
    color: options.color ?? '#b4552d',
    label: options.label ?? '',
    particles: [],
    constraints: [],
    startX: cx,
    startY: cy,
  };
  const corners = [
    [cx - hw, cy - hh],
    [cx + hw, cy - hh],
    [cx + hw, cy + hh],
    [cx - hw, cy + hh],
  ];
  for (const [x, y] of corners) {
    body.particles.push(
      physics.addParticle(
        // Small corner radius: stacked boxes touch instead of overlapping.
        makeParticle(x, y, { radius: 4, mass, kind: body.kind, body }),
      ),
    );
  }
  const [a, b, c, d] = body.particles;
  const edges = [
    [a, b],
    [b, c],
    [c, d],
    [d, a],
    [a, c],
    [b, d],
  ];
  for (const [p, q] of edges) {
    body.constraints.push(physics.addConstraint(makeBeam(p, q, { breakStrain: 0.35 })));
  }
  return body;
}

export function makeBallBody(physics, x, y, radius, options = {}) {
  const body = {
    kind: options.kind ?? 'ball',
    color: options.color ?? '#e8b13c',
    label: options.label ?? '',
    particles: [],
    constraints: [],
    startX: x,
    startY: y,
  };
  body.particles.push(
    physics.addParticle(
      makeParticle(x, y, { radius, mass: options.mass ?? 1, kind: body.kind, body }),
    ),
  );
  return body;
}

export function makeCrate(physics, x, y) {
  return makeBoxBody(physics, x, y, 46, 46, { mass: 1.2, kind: 'crate', color: '#c98a3d', label: 'CRATE' });
}

export function makeContainer(physics, x, y, color) {
  return makeBoxBody(physics, x, y, 96, 46, { mass: 2.4, kind: 'container', color, label: 'CARGO' });
}

export function makeBarge(physics, x, y) {
  // A flat barge: wide, light for its size, so the water holds it up.
  const body = makeBoxBody(physics, x, y, 190, 26, { mass: 0.55, kind: 'barge', color: '#3d6b8e' });
  body.label = 'BARGE';
  return body;
}

// Weld two stacked bodies into one rigid tower with diagonal trusses:
// the diagonals' long rest length makes them forgiving (a pixel of shift
// is ~1% strain), while the stack's own weight is carried by the edge
// contact below, not by the welds. A wrecking-ball hit strains them past
// their limit and the tower comes apart. Welds are invisible and are never
// drawn or used as solid segments.
export function weldBodies(physics, lower, upper) {
  const [la, lb] = lower.particles; // lower top-left, top-right
  const [, , uc, ud] = upper.particles; // upper bottom-right, bottom-left
  for (const [a, b] of [[la, uc], [lb, ud]]) {
    physics.addConstraint(makeBeam(a, b, {
      type: 'beam', material: 'steel', breakStrain: 0.15, weld: true,
    }));
  }
}

export function makeTower(physics) {
  // Three containers stacked on the right quay, the yard's tower to topple.
  const colors = ['#b8442c', '#2c6fb8', '#3f8f4f'];
  const tower = [];
  const baseX = 1000;
  // 50 px spacing: boxes 46 tall, so each upper box starts exactly
  // resting (its bottom corners one radius above the box below's top edge)
  // and the welds lock the stack into a single rigid tower.
  for (let i = 0; i < 3; i++) {
    const y = QUAY_TOP - 23 - i * 50;
    tower.push(makeContainer(physics, baseX, y, colors[i]));
  }
  // A small crate crowns the tower: the first thing to fall.
  tower.push(makeCrate(physics, baseX, QUAY_TOP - 23 - 3 * 50));
  for (let i = 1; i < tower.length; i++) weldBodies(physics, tower[i - 1], tower[i]);
  return tower;
}

export function makeCrane(physics) {
  // Gantry crane on the left quay. The trolley slides along the jib; the
  // hook hangs from it on a rope and grabs the nearest crate.
  const jibY = 190;
  const trolley = physics.addParticle(
    makeParticle(300, jibY, { pinned: true, radius: 6, mass: 1, kind: 'trolley' }),
  );
  const hook = physics.addParticle(
    makeParticle(300, jibY + 120, { radius: 9, mass: 0.8, kind: 'hook' }),
  );
  const rope = physics.addConstraint(makeRope(trolley, hook, {}));
  return {
    baseX: 180,
    jibY,
    jibEndX: 760,
    trolley,
    hook,
    rope,
    grabLink: null,
    grabbed: null,
    loadKg: 0,
  };
}

export function makeWreckingBall(physics) {
  // A heavy ball on a long rope from a fixed gantry point over the right
  // quay. The rope is 350 px, so the ball hangs at the tower's mid height
  // (y 500) and a swing from the left smashes into the tower's side.
  const anchor = physics.addParticle(
    makeParticle(900, 150, { pinned: true, radius: 5, mass: 1, kind: 'anchor' }),
  );
  const ball = physics.addParticle(
    makeParticle(900, 500, { radius: 26, mass: 6, kind: 'wrecking' }),
  );
  const rope = physics.addConstraint(makeRope(anchor, ball, {}));
  return { anchor, ball, rope };
}

export function makeCannon() {
  return { x: 400, y: QUAY_TOP - 18, angle: -0.6, cooldown: 0 };
}

export function spawnBeam(physics, x1, y1, x2, y2, material = 'steel') {
  const a = physics.addParticle(makeParticle(x1, y1, { radius: 5, mass: 0.6, kind: 'joint' }));
  const b = physics.addParticle(makeParticle(x2, y2, { radius: 5, mass: 0.6, kind: 'joint' }));
  const beam = physics.addConstraint(
    makeBeam(a, b, {
      material,
      breakStrain: material === 'wood' ? 0.06 : 0.1,
      cost: material === 'wood' ? 2 : 4,
    }),
  );
  return { particles: [a, b], beam };
}

export function bodyCenter(body) {
  let x = 0;
  let y = 0;
  for (const p of body.particles) {
    x += p.x;
    y += p.y;
  }
  const n = Math.max(body.particles.length, 1);
  return { x: x / n, y: y / n };
}

export function bodyAngle(body) {
  if (body.particles.length < 2) return 0;
  const [a, b] = body.particles;
  return Math.atan2(b.y - a.y, b.x - a.x);
}

export function destroyBody(physics, body) {
  for (const p of body.particles) p.dead = true;
  for (const c of body.constraints) c.broken = true;
  physics.prune();
}
