import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STORAGE_KEY, validateProfile, readProfile, writeProfile,
  isWalkable, clampToBounds, movePlayer, findPath,
} from '../js/model.js';

const world = {
  width: 640, height: 360,
  bounds: { left: 60, right: 580, top: 151, bottom: 334 },
  obstacles: [
    { x: 132, y: 174, width: 46, height: 30 },
    { x: 482, y: 155, width: 66, height: 42 },
    { x: 80, y: 278, width: 48, height: 38 },
  ],
};

function memoryStorage(initial = null) {
  let value = initial;
  return {
    getItem(key) { assert.equal(key, STORAGE_KEY); return value; },
    setItem(key, next) { assert.equal(key, STORAGE_KEY); value = next; },
  };
}

function assertSafePath(start, path, scene = world) {
  let previous = start;
  for (const point of path) {
    const steps = Math.max(1, Math.ceil(Math.hypot(point.x - previous.x, point.y - previous.y) * 2));
    for (let index = 0; index <= steps; index += 1) {
      const t = index / steps;
      assert.ok(isWalkable(previous.x + (point.x - previous.x) * t,
        previous.y + (point.y - previous.y) * t, scene), 'the complete segment must remain walkable');
    }
    previous = point;
  }
}

test('a profile requires an explicit supported gender', () => {
  for (const gender of [undefined, null, '', 'other', true]) assert.equal(validateProfile('林星', gender).valid, false);
  assert.equal(validateProfile('林星', 'male').valid, true);
  assert.equal(validateProfile('林星', 'female').valid, true);
});

test('Chinese, Latin letters, numbers and Unicode emoji are preserved and trimmed', () => {
  assert.deepEqual(validateProfile('  林星9🌟  ', 'female'), {
    valid: true, name: '林星9🌟', gender: 'female', error: '',
  });
  assert.equal(validateProfile('🌟'.repeat(12), 'male').valid, true);
  assert.equal(validateProfile('Alice9', 'male').valid, true);
  assert.equal(validateProfile(' <b>我</b> ', 'female').name, '<b>我</b>');
});

test('empty, oversized, internal-whitespace and control-containing names are rejected', () => {
  for (const name of ['', '   ', '字'.repeat(13), '🌟'.repeat(13), '甲 乙', '甲\t乙', '甲\n乙', '甲\0乙', '\n甲']) {
    const result = validateProfile(name, 'male');
    assert.equal(result.valid, false, JSON.stringify(name));
    assert.ok(result.error.length > 0);
  }
  assert.equal(validateProfile(123, 'male').valid, false);
});

test('valid profiles round-trip and legacy profiles without a version are supported', () => {
  const storage = memoryStorage();
  assert.equal(writeProfile(storage, { name: '  星火  ', gender: 'female' }), true);
  assert.deepEqual(readProfile(storage), { name: '星火', gender: 'female' });
  assert.deepEqual(readProfile(memoryStorage('{"name":"林星","gender":"male"}')), { name: '林星', gender: 'male' });
  assert.equal(writeProfile(storage, { name: '', gender: 'female' }), false);
  assert.deepEqual(readProfile(storage), { name: '星火', gender: 'female' });
});

test('missing, corrupted and invalid persisted profiles fail safely', () => {
  for (const value of [null, '{bad json', 'null', '[]', '42', '{"name":"星","gender":"unknown"}']) {
    assert.equal(readProfile(memoryStorage(value)), null);
  }
  const denied = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('quota'); } };
  assert.equal(readProfile(denied), null);
  assert.equal(writeProfile(denied, { name: '星', gender: 'male' }), false);
  assert.equal(readProfile(undefined), null);
  assert.equal(writeProfile(undefined, { name: '星', gender: 'male' }), false);
});

test('circle-footprint bounds and obstacle edges are respected', () => {
  assert.equal(isWalkable(66, 157, world), true);
  assert.equal(isWalkable(65, 157, world), false);
  assert.equal(isWalkable(574, 328, world), true);
  assert.equal(isWalkable(575, 328, world), false);
  assert.equal(isWalkable(130, 190, world), false);
  assert.equal(isWalkable(126, 190, world), true);
  assert.equal(isWalkable(NaN, 200, world), false);
  assert.deepEqual(clampToBounds(-100, 900, world), { x: 66, y: 328 });
});

test('large movement cannot tunnel through obstacles and does not mutate inputs', () => {
  const player = Object.freeze({ x: 100, y: 189, radius: 6 });
  const before = JSON.stringify(world);
  const moved = movePlayer(player, 1000, 0, world);
  assert.ok(moved.x >= 125.999 && moved.x <= 126.001);
  assert.equal(moved.y, 189);
  assert.equal(moved.moved, true);
  assert.ok(isWalkable(moved.x, moved.y, world));
  assert.deepEqual(player, { x: 100, y: 189, radius: 6 });
  assert.equal(JSON.stringify(world), before);
});

test('blocked horizontal motion still allows vertical sliding', () => {
  const moved = movePlayer({ x: 120, y: 190 }, 100, 50, world);
  assert.ok(moved.x <= 126.001);
  assert.equal(moved.y, 240);
  assert.equal(moved.moved, true);
  assert.ok(isWalkable(moved.x, moved.y, world));
});

test('movement remains inside the bounds and stationary motion reports false', () => {
  const moved = movePlayer({ x: 300, y: 250 }, 5000, 5000, world);
  assert.deepEqual(moved, { x: 574, y: 328, moved: true });
  assert.deepEqual(movePlayer({ x: 300, y: 250 }, 0, 0, world), { x: 300, y: 250, moved: false });
});

test('pathfinding routes around an obstacle to the exact requested destination', () => {
  const start = { x: 100, y: 189 };
  const target = { x: 210, y: 189 };
  const path = findPath(start, target, world);
  assert.ok(path.length > 2);
  assert.deepEqual(path.at(-1), target);
  assert.ok(path.some((point) => point.y <= 168 || point.y >= 210));
  assertSafePath(start, path);
});

test('sub-cell targets retain exact coordinates instead of rounding to the grid', () => {
  const start = { x: 300, y: 240 };
  const target = { x: 303.25, y: 242.5 };
  const path = findPath(start, target, world);
  assert.deepEqual(path, [target]);
  assertSafePath(start, path);
});

test('clicking inside an obstacle selects a reachable nearby stopping point', () => {
  const start = { x: 220, y: 240 };
  const blockedTarget = { x: 154, y: 189 };
  const path = findPath(start, blockedTarget, world);
  assert.ok(path.length > 0);
  const end = path.at(-1);
  assert.ok(isWalkable(end.x, end.y, world));
  assert.ok(Math.hypot(end.x - blockedTarget.x, end.y - blockedTarget.y) < 30);
  assertSafePath(start, path);
});

test('out-of-bounds clicks are safely clamped', () => {
  const start = { x: 300, y: 250 };
  const path = findPath(start, { x: 900, y: 900 }, world);
  assert.deepEqual(path.at(-1), { x: 574, y: 328 });
  assertSafePath(start, path);
});

test('a separating wall returns no path and never clips through a corner', () => {
  const divided = { ...world, obstacles: [{ x: 315, y: 151, width: 10, height: 183 }] };
  assert.deepEqual(findPath({ x: 200, y: 240 }, { x: 400, y: 240 }, divided), []);
  const narrowCorner = {
    width: 80, height: 80, bounds: { left: 0, right: 80, top: 0, bottom: 80 },
    obstacles: [{ x: 0, y: 30, width: 35, height: 10 }, { x: 40, y: 40, width: 40, height: 10 }],
  };
  assert.deepEqual(findPath({ x: 20, y: 20 }, { x: 60, y: 60 }, narrowCorner), []);
});

test('invalid starts, invalid worlds and an already-reached target fail safely', () => {
  assert.deepEqual(findPath({ x: 154, y: 189 }, { x: 300, y: 250 }, world), []);
  assert.deepEqual(findPath({ x: 300, y: 250 }, { x: NaN, y: 250 }, world), []);
  assert.deepEqual(findPath({ x: 300, y: 250 }, { x: 300, y: 250 }, world), []);
  assert.deepEqual(findPath({ x: 0, y: 0 }, { x: 1, y: 1 }, { width: 5, height: 5 }), []);
});
