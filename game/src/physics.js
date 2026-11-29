// physics.js — the dockyard's own 2D physics: Verlet particles joined by
// breakable beams and ropes, colliding with quay segments, each other and
// the water. No library: every line here is the game's own engine.
//
// A particle is a point with a previous position (that is its velocity).
// A constraint holds two particles at a rest distance: a beam resists both
// stretch and squash and snaps past its strain limit, a rope only stops
// stretch. Bodies (crates, containers, the barge) are just particles plus
// constraints, so anything the player builds and anything that breaks uses
// the same few rules.

export function makeParticle(x, y, options = {}) {
  return {
    id: options.id ?? 0,
    x,
    y,
    px: x,
    py: y,
    pinned: options.pinned ?? false,
    radius: options.radius ?? 4,
    mass: options.mass ?? 1,
    kind: options.kind ?? 'point',
    body: options.body ?? null,
    dead: false,
  };
}

export function makeBeam(a, b, options = {}) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return {
    a,
    b,
    rest: Math.hypot(dx, dy),
    type: options.type ?? 'beam',
    // Strain past this snaps the beam: steel 0.10, wood 0.06, rope never snaps.
    breakStrain: options.breakStrain ?? 0.08,
    material: options.material ?? 'steel',
    cost: options.cost ?? 0,
    broken: false,
    strain: 0,
    peakStrain: 0,
    // A weld locks two stacked bodies into one tower: invisible, never
    // drawn, never a solid segment.
    weld: options.weld ?? false,
  };
}

export function makeRope(a, b, options = {}) {
  return makeBeam(a, b, { ...options, type: 'rope', breakStrain: Infinity, material: 'rope' });
}

export class PhysicsWorld {
  constructor(options = {}) {
    this.particles = [];
    this.constraints = [];
    // Static line segments the particles rest on: {x1, y1, x2, y2}.
    this.segments = [];
    // Solid edges rebuilt each step from bodies and beams, so a crate can
    // rest on a container's deck or a bridge beam instead of falling
    // through the hollow frame between corner particles.
    this.dynamicSegments = [];
    this.dynamicBodies = [];
    this.gravity = options.gravity ?? 900;
    this.waterY = options.waterY ?? 660;
    this.damping = 0.999;
    this.substeps = 2;
    this.iterations = 12;
    this.nextParticleId = 1;
  }

  addParticle(particle) {
    particle.id = this.nextParticleId++;
    this.particles.push(particle);
    return particle;
  }

  addConstraint(constraint) {
    this.constraints.push(constraint);
    return constraint;
  }

  addSegment(x1, y1, x2, y2, nx = 0, ny = -1) {
    // (nx, ny) is the segment's "up" side: the side a particle resting on
    // it is expected to be on (up for a quay top, into the gap for a wall).
    const segment = { x1, y1, x2, y2, nx, ny };
    this.segments.push(segment);
    return segment;
  }

  removeConstraint(constraint) {
    const index = this.constraints.indexOf(constraint);
    if (index !== -1) this.constraints.splice(index, 1);
  }

  prune() {
    this.particles = this.particles.filter((p) => !p.dead);
    this.constraints = this.constraints.filter(
      (c) => !c.broken && !c.a.dead && !c.b.dead,
    );
  }

  // Rebuild the solid edges from the bodies and beams in the world. Body
  // edges use the body's corner order (top-left, top-right, bottom-right,
  // bottom-left), so (dy, -dx) always points outward. Beam segments are
  // solid from both sides; their own endpoint particles are skipped.
  // Each edge is extended 6 px past its corners: a box stacked exactly
  // corner-on-corner then rests on the edge's interior, where the normal
  // push is stable, instead of balancing on the endpoint point.
  rebuildDynamicSegments() {
    const EXT = 6;
    this.dynamicSegments.length = 0;
    const pushEdge = (ax, ay, bx, by, body, a, b) => {
      const dx = bx - ax;
      const dy = by - ay;
      const len = Math.hypot(dx, dy) || 1;
      const ex = (dx / len) * EXT;
      const ey = (dy / len) * EXT;
      this.dynamicSegments.push({
        x1: ax - ex, y1: ay - ey, x2: bx + ex, y2: by + ey,
        nx: dy / len, ny: -dx / len, body, a, b,
      });
    };
    for (const body of this.dynamicBodies) {
      const pts = body.particles;
      if (!pts || pts.length < 3) continue;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        pushEdge(a.x, a.y, b.x, b.y, body, a, b);
      }
    }
    for (const c of this.constraints) {
      if (c.type !== 'beam' || c.broken || c.weld) continue;
      pushEdge(c.a.x, c.a.y, c.b.x, c.b.y, null, c.a, c.b);
    }
  }

  step(dt) {
    const sub = dt / this.substeps;
    for (let s = 0; s < this.substeps; s++) {
      this.integrate(sub);
      for (let i = 0; i < this.iterations; i++) this.solveConstraints();
      // Rebuild here, after the solver moved the bodies: a segment built
      // from stale corner positions would push along a wrong normal and
      // torque any stack it touches.
      this.rebuildDynamicSegments();
      this.collideSegments();
      this.collideParticles();
    }
    this.prune();
  }

  integrate(dt) {
    const g = this.gravity * dt * dt;
    // A Verlet safety cap: no particle may move more than this per substep,
    // so a deep overlap can never fling a body out of the world.
    const maxStep = 14;
    for (const p of this.particles) {
      if (p.pinned || p.dead) continue;
      let vx = (p.x - p.px) * this.damping;
      let vy = (p.y - p.py) * this.damping;
      if (vx > maxStep) vx = maxStep;
      else if (vx < -maxStep) vx = -maxStep;
      if (vy > maxStep) vy = maxStep;
      else if (vy < -maxStep) vy = -maxStep;
      p.px = p.x;
      p.py = p.y;
      let ax = 0;
      let ay = g;
      if (p.y > this.waterY) {
        // Under water: buoyancy lifts, drag slows. The drag scales the
        // velocity itself (never the stored previous position, which would
        // amplify it instead): a submerged particle creeps, it never flies.
        const depth = Math.min(p.y - this.waterY, 60);
        const lift = p.kind === 'barge' ? Math.min(depth / 4, 2) : (depth / 60) * 0.5;
        ay -= g * lift;
        vx *= 0.82;
        vy *= 0.82;
      }
      p.x += vx + ax;
      p.y += vy + ay;
    }
  }

  solveConstraints() {
    for (const c of this.constraints) {
      if (c.broken || c.a.dead || c.b.dead) continue;
      const dx = c.b.x - c.a.x;
      const dy = c.b.y - c.a.y;
      const dist = Math.hypot(dx, dy) || 0.0001;
      const strain = (dist - c.rest) / c.rest;
      c.strain = strain;
      if (Math.abs(strain) > c.peakStrain) c.peakStrain = Math.abs(strain);
      if (c.type === 'beam' && Math.abs(strain) > c.breakStrain) {
        c.broken = true;
        continue;
      }
      if (c.type === 'rope' && dist <= c.rest) continue;
      const diff = (dist - c.rest) / dist;
      const wa = c.a.pinned ? 0 : 1 / c.a.mass;
      const wb = c.b.pinned ? 0 : 1 / c.b.mass;
      const sum = wa + wb;
      if (sum === 0) continue;
      const ka = wa / sum;
      const kb = wb / sum;
      c.a.x += dx * diff * ka;
      c.a.y += dy * diff * ka;
      c.b.x -= dx * diff * kb;
      c.b.y -= dy * diff * kb;
    }
  }

  collideParticleWithSegment(p, s) {
    const dx = s.x2 - s.x1;
    const dy = s.y2 - s.y1;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : ((p.x - s.x1) * dx + (p.y - s.y1) * dy) / len2;
    const min = p.radius;
    if (t < 0 || t > 1) {
      // Past an end: push radially out of the endpoint's circle.
      const cx = s.x1 + dx * Math.max(0, Math.min(1, t));
      const cy = s.y1 + dy * Math.max(0, Math.min(1, t));
      const ex = p.x - cx;
      const ey = p.y - cy;
      const ed = Math.hypot(ex, ey);
      if (ed < min && ed > 0.0001) {
        p.x += (ex / ed) * (min - ed);
        p.y += (ey / ed) * (min - ed);
      }
      return;
    }
    // Signed distance along the segment's normal. A particle is pushed
    // back to the side it came from, however far it crossed the line
    // this step, so a fast particle can never tunnel through.
    const dist = (p.x - s.x1) * s.nx + (p.y - s.y1) * s.ny;
    const prevDist = (p.px - s.x1) * s.nx + (p.py - s.y1) * s.ny;
    // Far from the surface on either side: no contact at all.
    if (prevDist > 0 && dist > min + 0.5) return;
    if (prevDist < 0 && dist < -min - 0.5) return;
    if (prevDist === 0 && Math.abs(dist) > min + 0.5) return;
    // A particle that started exactly on the line belongs on the
    // segment's normal side: never let the first nudge pick the wrong one.
    const side = prevDist !== 0 ? Math.sign(prevDist) : 1;
    // Positional push only while actually penetrating the surface; a
    // particle resting exactly at rest distance gets no push.
    const pen = side * min - dist;
    if ((side > 0 && pen > 0) || (side < 0 && pen < 0)) {
      p.x += s.nx * pen;
      p.y += s.ny * pen;
    }
    // Rest + friction: the particle leaves the surface with no velocity
    // into it. This runs on contact, even at exact rest distance, so a
    // resting body's sliding velocity is damped away instead of letting
    // the whole stack creep sideways. The positional push above must NOT
    // become velocity — a push of a few pixels per substep would otherwise
    // launch the body off the surface at hundreds of px/s and topple it.
    const vx = p.x - p.px;
    const vy = p.y - p.py;
    const tx = -s.ny;
    const ty = s.nx;
    const vt = vx * tx + vy * ty;
    const damp = 0.92;
    p.px = p.x - (vt * tx * damp);
    p.py = p.y - (vt * ty * damp);
  }

  collideSegments() {
    for (const p of this.particles) {
      if (p.pinned || p.dead) continue;
      for (const s of this.segments) this.collideParticleWithSegment(p, s);
      for (const s of this.dynamicSegments) {
        // A body never collides with its own edges, and a beam never
        // pushes its own endpoint particles off the beam line.
        if (s.body && p.body === s.body) continue;
        if (s.a === p || s.b === p) continue;
        this.collideParticleWithSegment(p, s);
      }
      // World bounds: side walls and the harbour floor.
      if (p.x < p.radius) p.x = p.radius;
      if (p.x > 1280 - p.radius) p.x = 1280 - p.radius;
      if (p.y > 712 - p.radius) {
        p.y = 712 - p.radius;
        p.py = p.y + (p.y - p.py) * 0.4;
      }
    }
  }

  collideParticles() {
    const list = this.particles;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.dead) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (b.dead || (a.pinned && b.pinned)) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        // Stacked box corners (one almost exactly above the other) are a
        // stacking contact, handled by the solid edge segments: letting
        // the particle push fight the edge rest distance pumps the stack
        // sideways through its diagonal welds. Skip those pairs.
        if (a.body && b.body && a.body !== b.body
          && Math.abs(dx) <= 3 && Math.abs(dy) <= 12) continue;
        const min = a.radius + b.radius;
        const d2 = dx * dx + dy * dy;
        if (d2 >= min * min) continue;
        let dist = Math.sqrt(d2);
        let ux = dx;
        let uy = dy;
        if (dist < 0.5) {
          // Nearly coincident: separate gently along x instead of flinging.
          dist = 0.5;
          ux = 0.5;
          uy = 0;
        }
        const push = (min - dist) / dist;
        const wa = a.pinned ? 0 : 1 / a.mass;
        const wb = b.pinned ? 0 : 1 / b.mass;
        const sum = wa + wb;
        if (sum === 0) continue;
        const ka = wa / sum;
        const kb = wb / sum;
        a.x -= ux * push * ka;
        a.y -= uy * push * ka;
        b.x += ux * push * kb;
        b.y += uy * push * kb;
        // The positional push must not become velocity either: move each
        // particle's previous position by the same amount, so the push
        // only separates them and never launches them.
        a.px -= ux * push * ka;
        a.py -= uy * push * ka;
        b.px += ux * push * kb;
        b.py += uy * push * kb;
        // Contact friction: pull the two particles' sliding velocities
        // toward each other, so stacked boxes grip instead of sliding off.
        const nx = ux / dist;
        const ny = uy / dist;
        const tx = -ny;
        const ty = nx;
        const rvx = (b.x - b.px) - (a.x - a.px);
        const rvy = (b.y - b.py) - (a.y - a.py);
        const vt = rvx * tx + rvy * ty;
        const f = 0.4;
        a.px -= tx * vt * f * ka;
        a.py -= ty * vt * f * ka;
        b.px += tx * vt * f * kb;
        b.py += ty * vt * f * kb;
      }
    }
  }
}

export function closestPointOnSegment(px, py, s) {
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - s.x1) * dx + (py - s.y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return { x: s.x1 + dx * t, y: s.y1 + dy * t };
}
