import { clampToBounds, isWalkable } from './model.js';

const offsets = {
  up: { x: 28, y: 16 }, down: { x: 28, y: -12 },
  left: { x: 28, y: 4 }, right: { x: -28, y: 4 }
};

export function createCompanion(player, world) {
  const offset = offsets[player.direction] || offsets.down;
  const choices = [offset, { x: -offset.x, y: offset.y }, { x: 28, y: 18 }, { x: -28, y: 18 }, { x: 28, y: -18 }, { x: -28, y: -18 }, { x: 0, y: 0 }];
  for (const choice of choices) {
    const target = clampToBounds(player.x + choice.x, player.y + choice.y, world, 4);
    if (isWalkable(target.x, target.y, world, 4)) return target;
  }
  return clampToBounds(player.x, player.y, world, 4);
}

export function updateCompanion(companion, player, dt, world) {
  const target = createCompanion(player, world);
  if (!Number.isFinite(companion?.x) || !Number.isFinite(companion?.y)) return target;
  const seconds = Math.max(0, Math.min(Number.isFinite(dt) ? dt : 0, 0.1));
  const blend = 1 - Math.exp(-8 * seconds);
  return clampToBounds(
    companion.x + (target.x - companion.x) * blend,
    companion.y + (target.y - companion.y) * blend,
    world, 4
  );
}
