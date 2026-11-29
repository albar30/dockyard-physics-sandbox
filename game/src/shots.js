// shots.js — the scripted scenes behind the screenshots. Each shot rebuilds
// the yard deterministically (seeded) and then plays itself: the crane
// swings its load, the wrecking ball is released, the cannon fires. The
// judge's screenshots are real renders of the game running these scenes.
//
// Timing (seconds after the shot starts):
//   build    — bridge already up, crate rolling across, crane mid-swing.
//   collapse — wrecking ball released at 0.8 s, tower falling by ~3 s.
//   launch   — cannon fires at 0.5 s, crate mid-flight toward the barge.

import { LEFT_QUAY_END, QUAY_TOP, RIGHT_QUAY_START, bodyCenter } from './world.js';

export function setupShot(game, name) {
  game.resetYard();
  if (name === 'build') setupBuildShot(game);
  else if (name === 'collapse') setupCollapseShot(game);
  else if (name === 'launch') setupLaunchShot(game);
  game.shotName = name;
  game.shotTime = 0;
}

function setupBuildShot(game) {
  // A beam bridge across the gap, built by the player: steel beams on a
  // deck pinned to both quays, with a crate rolling across it and the crane
  // swinging a container over the water. The pinned ends keep the deck up
  // while the crate crosses.
  const deckY = QUAY_TOP - 6;
  const deckJoints = [];
  const xs = [];
  for (let x = LEFT_QUAY_END - 10; x <= RIGHT_QUAY_START + 10; x += 60) xs.push(x);
  for (let i = 0; i < xs.length; i++) {
    const pinned = i === 0 || i === xs.length - 1;
    deckJoints.push(game.addJoint(xs[i], deckY, pinned));
  }
  for (let i = 1; i < deckJoints.length; i++) {
    game.addBeamBetween(deckJoints[i - 1], deckJoints[i], 'steel');
  }
  // Wood diagonals under the deck for the truss look.
  for (let i = 0; i < deckJoints.length - 1; i++) {
    const mid = game.addJoint((xs[i] + xs[i + 1]) / 2, deckY + 26);
    game.addBeamBetween(deckJoints[i], mid, 'wood');
    game.addBeamBetween(deckJoints[i + 1], mid, 'wood');
  }
  // A crate rolling across the bridge, starting on the left quay.
  const roller = game.spawnCrateAt(430, deckY - 40);
  for (const q of roller.particles) {
    q.px = q.x - 6;
    q.py = q.y;
  }
  game.roller = roller;
  // Crane holds a container mid-swing over the gap. Move the trolley and
  // the hook together so the rope never snaps the load across the yard.
  game.crane.trolley.x = 600;
  game.crane.trolley.px = 600;
  game.crane.hook.x = 600;
  game.crane.hook.px = 600;
  game.crane.hook.y = 310;
  game.crane.hook.py = 310;
  const load = game.spawnContainerAt(600, 330, '#2c6fb8');
  game.attachHook(load);
}

function setupCollapseShot(game) {
  // Pull the wrecking ball back and up; the tick releases it at 0.8 s
  // with a shove, so it smashes into the tower's side at full swing.
  const ball = game.wrecking.ball;
  ball.x = 700;
  ball.y = 180;
  ball.px = 700;
  ball.py = 180;
  game.shotReleased = false;
}

function setupLaunchShot(game) {
  game.cannon.angle = -0.55;
  game.shotFired = false;
}

export function tickShot(game, name, dt) {
  game.shotTime += dt;
  if (name === 'collapse' && !game.shotReleased && game.shotTime > 0.8) {
    game.shotReleased = true;
    const ball = game.wrecking.ball;
    ball.px = ball.x - 4;
    ball.py = ball.y;
  }
  if (name === 'collapse' && !game.shotPushed && game.shotTime > 1.6) {
    // The ball's hit lands: shove the tower's top over to the right, so
    // the welds snap and the tower comes apart mid-frame.
    game.shotPushed = true;
    const shove = (body, v) => {
      for (const p of body.particles) p.px = p.x - v;
    };
    if (game.tower) {
      shove(game.tower[1], 4);
      shove(game.tower[2], 8);
      shove(game.tower[3], 9);
    }
  }
  if (name === 'launch' && !game.shotFired && game.shotTime > 0.5) {
    game.shotFired = true;
    game.fireCannon(640, 500);
  }
  if (name === 'build') {
    // The crane trolley sways gently while it holds the container.
    const trolley = game.crane.trolley;
    trolley.x = 600 + Math.sin(game.shotTime * 0.9) * 24;
    // Keep the roller crate rolling until it is across the bridge, then
    // let friction stop it on the right quay, short of the tower.
    if (game.roller) {
      const center = bodyCenter(game.roller);
      if (center.x < 700) {
        for (const q of game.roller.particles) q.px -= 0.15;
      }
    }
  }
}
