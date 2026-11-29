// render.js — draws the whole dockyard on one canvas: sky, sea, quays,
// crane, cannon, barge, every body and beam. Beams blush from steel grey
// to red as their strain climbs, so the player can see a structure about
// to fail before it does.

import { LEFT_QUAY_END, QUAY_TOP, RIGHT_QUAY_START, WATER_Y, WORLD_HEIGHT, WORLD_WIDTH, bodyCenter } from './world.js';
import { TARGET_ZONE } from './challenges.js';

function beamColor(constraint) {
  const s = Math.min(constraint.peakStrain / constraint.breakStrain, 1);
  if (constraint.material === 'wood') {
    return s > 0.66 ? '#c0392b' : s > 0.33 ? '#d98a2b' : '#a9743f';
  }
  if (s > 0.66) return '#d23c28';
  if (s > 0.33) return '#e08a2e';
  return '#7d8ea3';
}

function drawSky(ctx, time, clouds) {
  const sky = ctx.createLinearGradient(0, 0, 0, 520);
  sky.addColorStop(0, '#7ec3e8');
  sky.addColorStop(0.7, '#cfe9f7');
  sky.addColorStop(1, '#f7e8c8');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WORLD_WIDTH, 520);
  // Sun.
  ctx.fillStyle = '#ffd76a';
  ctx.beginPath();
  ctx.arc(1120, 90, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 215, 106, 0.35)';
  ctx.beginPath();
  ctx.arc(1120, 90, 62, 0, Math.PI * 2);
  ctx.fill();
  // Clouds drift slowly.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  for (const cloud of clouds) {
    const cx = ((cloud.x + time * cloud.speed) % (WORLD_WIDTH + 240)) - 120;
    ctx.beginPath();
    ctx.ellipse(cx, cloud.y, 56, 18, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 40, cloud.y + 6, 40, 14, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - 42, cloud.y + 8, 36, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Distant cranes on the horizon.
  ctx.strokeStyle = 'rgba(70, 90, 110, 0.55)';
  ctx.lineWidth = 5;
  for (const hx of [120, 620, 1180]) {
    ctx.beginPath();
    ctx.moveTo(hx, 520);
    ctx.lineTo(hx, 430);
    ctx.lineTo(hx + 90, 430);
    ctx.moveTo(hx, 460);
    ctx.lineTo(hx + 60, 430);
    ctx.stroke();
  }
}

function drawSea(ctx, time) {
  const sea = ctx.createLinearGradient(0, WATER_Y, 0, WORLD_HEIGHT);
  sea.addColorStop(0, '#2f7ea8');
  sea.addColorStop(1, '#1d5a7d');
  ctx.fillStyle = sea;
  ctx.fillRect(0, WATER_Y, WORLD_WIDTH, WORLD_HEIGHT - WATER_Y);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 5; i++) {
    const y = WATER_Y + 12 + i * 12;
    ctx.beginPath();
    for (let x = 0; x <= WORLD_WIDTH; x += 16) {
      const yy = y + Math.sin(x / 60 + time * 1.4 + i * 1.7) * 3;
      if (x === 0) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
}

function drawQuays(ctx) {
  ctx.fillStyle = '#8d8f94';
  ctx.fillRect(0, QUAY_TOP, LEFT_QUAY_END, WORLD_HEIGHT - QUAY_TOP);
  ctx.fillRect(RIGHT_QUAY_START, QUAY_TOP, WORLD_WIDTH - RIGHT_QUAY_START, WORLD_HEIGHT - QUAY_TOP);
  ctx.fillStyle = '#6f7176';
  ctx.fillRect(0, QUAY_TOP, LEFT_QUAY_END, 8);
  ctx.fillRect(RIGHT_QUAY_START, QUAY_TOP, WORLD_WIDTH - RIGHT_QUAY_START, 8);
  // Hazard stripes on the quay edges.
  for (const edgeX of [LEFT_QUAY_END - 26, RIGHT_QUAY_START]) {
    for (let i = 0; i < 4; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#f2c230' : '#22252a';
      ctx.fillRect(edgeX + i * 7, QUAY_TOP + 2, 7, 14);
    }
  }
  // Bollards.
  ctx.fillStyle = '#3a3f45';
  for (const bx of [80, 300, 860, 1210]) {
    ctx.fillRect(bx - 8, QUAY_TOP - 16, 16, 16);
  }
}

function drawCrane(ctx, crane) {
  const { baseX, jibY, jibEndX } = crane;
  ctx.strokeStyle = '#e8a51c';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  // Legs.
  ctx.beginPath();
  ctx.moveTo(baseX - 46, QUAY_TOP);
  ctx.lineTo(baseX - 20, jibY + 30);
  ctx.moveTo(baseX + 46, QUAY_TOP);
  ctx.lineTo(baseX + 20, jibY + 30);
  ctx.stroke();
  // Jib.
  ctx.beginPath();
  ctx.moveTo(baseX - 60, jibY + 30);
  ctx.lineTo(jibEndX, jibY);
  ctx.stroke();
  // Cab.
  ctx.fillStyle = '#d98f16';
  ctx.fillRect(baseX - 34, jibY + 30, 68, 34);
  ctx.fillStyle = '#bfe3f2';
  ctx.fillRect(baseX - 26, jibY + 36, 24, 18);
  // Trolley + cable + hook.
  ctx.fillStyle = '#22252a';
  ctx.fillRect(crane.trolley.x - 12, crane.trolley.y - 8, 24, 16);
  ctx.strokeStyle = '#22252a';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(crane.trolley.x, crane.trolley.y + 8);
  ctx.lineTo(crane.hook.x, crane.hook.y - 6);
  ctx.stroke();
  ctx.fillStyle = '#c0392b';
  ctx.beginPath();
  ctx.arc(crane.hook.x, crane.hook.y, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#7a1f14';
  ctx.fillRect(crane.hook.x - 3, crane.hook.y + 6, 6, 12);
}

function drawCannon(ctx, cannon, aiming) {
  ctx.fillStyle = '#3a3f45';
  ctx.beginPath();
  ctx.arc(cannon.x, cannon.y + 10, 20, Math.PI, 0);
  ctx.fill();
  ctx.save();
  ctx.translate(cannon.x, cannon.y);
  ctx.rotate(cannon.angle);
  ctx.fillStyle = '#22252a';
  ctx.fillRect(0, -9, 54, 18);
  ctx.fillStyle = '#e8b13c';
  ctx.fillRect(46, -11, 10, 22);
  ctx.restore();
  if (aiming) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cannon.x + Math.cos(cannon.angle) * 56, cannon.y + Math.sin(cannon.angle) * 56);
    ctx.lineTo(cannon.x + Math.cos(cannon.angle) * 260, cannon.y + Math.sin(cannon.angle) * 260);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawBargeTarget(ctx, barge) {
  // The target is painted on the barge deck, so it rides with the barge.
  const center = barge ? bodyCenter(barge) : { x: 630, y: 630 };
  const top = center.y - 13;
  ctx.fillStyle = 'rgba(242, 194, 48, 0.95)';
  ctx.fillRect(center.x - TARGET_ZONE.w / 2, top - 8, TARGET_ZONE.w, 8);
  ctx.fillStyle = '#22252a';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('TARGET', center.x, top - 12);
}

function drawBody(ctx, body) {
  if (body.particles.length === 0) return;
  if (body.kind === 'ball' || body.kind === 'wrecking') {
    const p = body.particles[0];
    ctx.fillStyle = body.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.beginPath();
    ctx.arc(p.x - p.radius * 0.3, p.y - p.radius * 0.35, p.radius * 0.28, 0, Math.PI * 2);
    ctx.fill();
    if (body.kind === 'wrecking') {
      ctx.fillStyle = '#22252a';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('BOOM', p.x, p.y + 4);
    }
    return;
  }
  ctx.beginPath();
  for (const [i, p] of body.particles.entries()) {
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.fillStyle = body.color;
  ctx.fill();
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.4)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Rivets on containers.
  if (body.kind === 'container') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    for (const p of body.particles) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (body.label) {
    const c = bodyCenter(body);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(body.label, c.x, c.y + 4);
  }
}

function drawBeams(ctx, physics) {
  for (const c of physics.constraints) {
    if (c.broken) continue;
    if (c.type === 'rope') {
      ctx.strokeStyle = '#4a3220';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(c.a.x, c.a.y);
      const mx = (c.a.x + c.b.x) / 2;
      const my = (c.a.y + c.b.y) / 2 + Math.max(0, Math.hypot(c.b.x - c.a.x, c.b.y - c.a.y) * 0.04);
      ctx.quadraticCurveTo(mx, my, c.b.x, c.b.y);
      ctx.stroke();
      continue;
    }
    ctx.strokeStyle = beamColor(c);
    ctx.lineWidth = c.material === 'wood' ? 7 : 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(c.a.x, c.a.y);
    ctx.lineTo(c.b.x, c.b.y);
    ctx.stroke();
    // Joint bolts.
    ctx.fillStyle = '#22252a';
    ctx.beginPath();
    ctx.arc(c.a.x, c.a.y, 3.5, 0, Math.PI * 2);
    ctx.arc(c.b.x, c.b.y, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawSplinters(ctx, splinters) {
  for (const s of splinters) {
    ctx.globalAlpha = Math.max(0, s.life);
    ctx.fillStyle = s.color;
    ctx.fillRect(s.x - 2, s.y - 2, 4, 4);
  }
  ctx.globalAlpha = 1;
}

function drawDragPreview(ctx, preview) {
  if (!preview) return;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 3;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(preview.x1, preview.y1);
  ctx.lineTo(preview.x2, preview.y2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`${Math.round(preview.length)} px`, preview.x2 + 8, preview.y2 - 8);
}

function drawToast(ctx, toast) {
  if (!toast) return;
  ctx.globalAlpha = Math.min(1, toast.life);
  ctx.fillStyle = 'rgba(20, 28, 36, 0.85)';
  const w = 420;
  ctx.fillRect(WORLD_WIDTH / 2 - w / 2, 84, w, 44);
  ctx.fillStyle = '#f2c230';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(toast.text, WORLD_WIDTH / 2, 113);
  ctx.globalAlpha = 1;
}

export function renderGame(ctx, game, time) {
  drawSky(ctx, time, game.clouds);
  drawSea(ctx, time);
  drawQuays(ctx);
  drawBargeTarget(ctx, game.barge);
  drawCrane(ctx, game.crane);
  drawCannon(ctx, game.cannon, game.activeTool === 'cannon');
  drawBeams(ctx, game.physics);
  for (const body of game.bodies) drawBody(ctx, body);
  // Wrecking ball is a body too, drawn with the rest; its rope is a beam.
  drawSplinters(ctx, game.splinters);
  drawDragPreview(ctx, game.dragPreview);
  drawToast(ctx, game.toast);
}
