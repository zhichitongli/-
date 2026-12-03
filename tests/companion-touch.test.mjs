import test from 'node:test';
import assert from 'node:assert/strict';
import { WORLD, COURSE_WORLD, drawCompanion } from '../js/art.js';
import { isWalkable, findPath } from '../js/model.js';
import { createCompanion, updateCompanion } from '../js/companion.js';
import { joystickVector } from '../js/touch.js';

test('joystick rests in its dead zone and clamps a diagonal drag to the rim', () => {
  assert.deepEqual(joystickVector(0, 0, 32), { x: 0, y: 0, offsetX: 0, offsetY: 0 });
  const tiny = joystickVector(2, 0, 32);
  assert.equal(tiny.x, 0);
  const diagonal = joystickVector(100, -100, 32);
  assert.ok(Math.abs(Math.hypot(diagonal.x, diagonal.y) - 1) < 1e-10);
  assert.ok(Math.abs(Math.hypot(diagonal.offsetX, diagonal.offsetY) - 32) < 1e-10);
  assert.ok(diagonal.x > 0 && diagonal.y < 0);
});

test('relocated guide is reachable and its old floor location is walkable', () => {
  assert.ok(WORLD.ai.x > 480);
  assert.ok(isWalkable(154, 190, WORLD));
  assert.ok(isWalkable(WORLD.ai.approach.x, WORLD.ai.approach.y, WORLD));
  const path = findPath(WORLD.spawn, WORLD.ai.approach, WORLD);
  assert.ok(path.length > 0);
  assert.ok(Math.hypot(path.at(-1).x - WORLD.ai.x, path.at(-1).y - WORLD.ai.y) <= WORLD.ai.radius);
});

test('companion follows moving player smoothly and settles nearby without changing player', () => {
  const player = { x: 250, y: 280, direction: 'right' };
  let companion = createCompanion(player, WORLD);
  const originalX = companion.x;
  for (let i = 0; i < 90; i++) {
    player.x += 1;
    companion = updateCompanion(companion, player, 1 / 60, WORLD);
  }
  assert.ok(companion.x > originalX + 60);
  assert.ok(Math.hypot(companion.x - player.x, companion.y - player.y) < 40);
  const before = JSON.stringify(player);
  for (let i = 0; i < 120; i++) companion = updateCompanion(companion, player, 1 / 60, WORLD);
  const target = createCompanion(player, WORLD);
  assert.ok(Math.hypot(companion.x - target.x, companion.y - target.y) < 0.01);
  assert.equal(JSON.stringify(player), before);
});

test('companion remains in bounds and chooses clear space beside the workbench', () => {
  for (const player of [{ x: 574, y: 328, direction: 'up' }, { x: 516, y: 204, direction: 'down' }]) {
    const companion = createCompanion(player, WORLD);
    assert.ok(isWalkable(companion.x, companion.y, WORLD, 4));
  }
});

test('course supports a separately positioned companion and player movement area', () => {
  const player = { x: 320, y: 276, direction: 'down' };
  const companion = createCompanion(player, COURSE_WORLD);
  assert.ok(isWalkable(player.x, player.y, COURSE_WORLD));
  assert.ok(isWalkable(companion.x, companion.y, COURSE_WORLD, 4));
  assert.equal(typeof drawCompanion, 'function');
  assert.ok(findPath(player, { x: 440, y: 240 }, COURSE_WORLD).length > 0);
});
