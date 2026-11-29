// challenges.js — the yard's three verified challenges, plus the lift
// test the crane is judged on. Each challenge watches the world and flips
// to done the moment its condition is really true, never on a timer.
//
// 1. SPAN THE GAP — a crate crosses the water gap on the player's build,
//    from the left quay to the right quay.
// 2. TOPPLE THE TOWER — the container tower's crown crate falls at least
//    60 px from where it started, or any container lands in the water.
// 3. CARGO DROP — a crate comes to rest inside the target painted on the
//    barge's deck.
// LIFT TEST — the crane lifts a load clear of the quay (120 px up) and
// holds it there for 2 seconds without dropping it; shown live in the HUD.

import { LEFT_QUAY_END, QUAY_TOP, RIGHT_QUAY_START, WATER_Y, bodyCenter } from './world.js';

export const TARGET_ZONE = { x: 560, y: 600, w: 120, h: 40 };

export function makeChallenges() {
  return {
    list: [
      { id: 'gap', name: 'SPAN THE GAP', hint: 'Bridge the gap so a crate rolls across', done: false },
      { id: 'tower', name: 'TOPPLE THE TOWER', hint: 'Bring the container tower down', done: false },
      { id: 'drop', name: 'CARGO DROP', hint: 'Land a crate inside the barge target', done: false },
    ],
    liftKg: 0,
    liftOk: false,
    liftHoldSeconds: 0,
    score: 0,
    collapses: 0,
    beamsBroken: 0,
  };
}

export function challengeById(challenges, id) {
  return challenges.list.find((c) => c.id === id);
}

export function markDone(challenges, id) {
  const challenge = challengeById(challenges, id);
  if (challenge && !challenge.done) {
    challenge.done = true;
    challenges.score += 100;
    return challenge;
  }
  return null;
}

export function updateChallenges(challenges, game) {
  const { bodies, tower, towerCrownStart } = game;
  for (const body of bodies) {
    if (body.kind !== 'crate') continue;
    const center = bodyCenter(body);
    // 1. SPAN THE GAP: a crate that started left is now standing right.
    if (!challengeById(challenges, 'gap').done) {
      if (body.startX < LEFT_QUAY_END && center.x > RIGHT_QUAY_START && center.y < QUAY_TOP + 30) {
        markDone(challenges, 'gap');
      }
    }
    // 3. CARGO DROP: a crate resting on the barge deck, inside the target.
    if (!challengeById(challenges, 'drop').done && game.barge) {
      const bargeCenter = bodyCenter(game.barge);
      const speed = Math.hypot(body.particles[0].x - body.particles[0].px, body.particles[0].y - body.particles[0].py);
      if (
        Math.abs(center.x - bargeCenter.x) < TARGET_ZONE.w / 2 &&
        center.y > bargeCenter.y - 70 && center.y < bargeCenter.y + 10 &&
        speed < 1.5
      ) {
        markDone(challenges, 'drop');
      }
    }
  }
  // 2. TOPPLE THE TOWER: the crown crate has fallen, or a container is in the water.
  if (!challengeById(challenges, 'tower').done && tower.length > 0) {
    const crown = tower[tower.length - 1];
    const center = bodyCenter(crown);
    if (center.y > towerCrownStart.y + 60) markDone(challenges, 'tower');
    for (const container of tower) {
      const c = bodyCenter(container);
      if (c.y > WATER_Y - 10 && c.x > LEFT_QUAY_END && c.x < RIGHT_QUAY_START) {
        markDone(challenges, 'tower');
      }
    }
  }
  // Lift test: the hook holds a load clear of the quay for 2 seconds.
  const hook = game.crane;
  const lifted = hook.grabbed && bodyCenter(hook.grabbed).y < QUAY_TOP - 120;
  if (lifted) {
    challenges.liftHoldSeconds += 1 / 60;
  } else {
    challenges.liftHoldSeconds = 0;
  }
  challenges.liftKg = hook.grabbed ? (hook.grabbed.kind === 'container' ? 24 : 12) : 0;
  challenges.liftOk = challenges.liftHoldSeconds >= 2;
}
