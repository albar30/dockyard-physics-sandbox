// tools.js — the build toolbar: what each tool costs, what it spawns, and
// the steel budget the player builds from. Beams are the yard's core verb:
// drag from one point to another and a beam appears between them, snapping
// to nearby joints so structures join up instead of floating apart.

export const TOOLS = [
  { id: 'beam', name: 'Steel Beam', key: '1', cost: 4, hint: 'Drag to build a beam' },
  { id: 'wood', name: 'Wood Plank', key: '2', cost: 2, hint: 'Drag to build a cheap plank' },
  { id: 'crate', name: 'Crate', key: '3', cost: 6, hint: 'Click to drop a crate' },
  { id: 'ball', name: 'Ball', key: '4', cost: 3, hint: 'Click to drop a ball' },
  { id: 'rope', name: 'Rope', key: '5', cost: 2, hint: 'Drag between two parts to tie them' },
  { id: 'hook', name: 'Crane Hook', key: '6', cost: 0, hint: 'A/D move trolley, W/S hook, Space release' },
  { id: 'wreck', name: 'Wrecking Ball', key: '7', cost: 0, hint: 'Drag the ball, let go to swing it' },
  { id: 'cannon', name: 'Cannon', key: '8', cost: 0, hint: 'Click to fire a crate at the target' },
  { id: 'erase', name: 'Eraser', key: '9', cost: 0, hint: 'Click a part to remove it' },
  { id: 'grab', name: 'Grab', key: '0', cost: 0, hint: 'Drag any part around' },
];

export function toolById(id) {
  return TOOLS.find((t) => t.id === id) ?? TOOLS[0];
}

export function makeBudget(startSteel = 120) {
  return { steel: startSteel, startSteel };
}

export function canAfford(budget, tool) {
  return budget.steel >= tool.cost;
}

export function spendSteel(budget, tool) {
  if (!canAfford(budget, tool)) return false;
  budget.steel -= tool.cost;
  return true;
}

// Snap a build point to the nearest existing joint within range, so beams
// connect to crates, containers and other beams instead of floating free.
export function snapPoint(physics, x, y, range = 26) {
  let best = null;
  let bestDist = range;
  for (const p of physics.particles) {
    if (p.dead || p.kind === 'trolley' || p.kind === 'anchor') continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  if (best) return { x: best.x, y: best.y, particle: best };
  return { x, y, particle: null };
}

export function nearestParticle(physics, x, y, range = 34) {
  let best = null;
  let bestDist = range;
  for (const p of physics.particles) {
    if (p.dead || p.pinned) continue;
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}
