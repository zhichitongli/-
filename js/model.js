export const STORAGE_KEY = 'ember-lobby-profile-v1';

const EPSILON = 1e-7;
const finitePoint = (point) => Number.isFinite(point?.x) && Number.isFinite(point?.y);
const distanceSquared = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

export function validateProfile(name, gender) {
  const trimmed = typeof name === 'string' ? name.trim() : '';
  const result = (valid, error = '') => ({ valid, name: trimmed, gender, error });
  if (!trimmed) return result(false, '请输入名字。');
  // Count Unicode code points, so an ordinary emoji is not counted as two UTF-16 units.
  if (Array.from(trimmed).length > 12) return result(false, '名字最多为12个字符。');
  if (/\p{Cc}/u.test(name) || /\p{White_Space}/u.test(trimmed)) {
    return result(false, '名字不能包含空白或控制字符。');
  }
  if (gender !== 'male' && gender !== 'female') return result(false, '请选择角色性别。');
  return result(true);
}

export function readProfile(storage) {
  try {
    const value = JSON.parse(storage.getItem(STORAGE_KEY));
    const checked = validateProfile(value?.name, value?.gender);
    return checked.valid ? { name: checked.name, gender: checked.gender } : null;
  } catch {
    return null;
  }
}

export function writeProfile(storage, profile) {
  try {
    const checked = validateProfile(profile?.name, profile?.gender);
    if (!checked.valid) return false;
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, name: checked.name, gender: checked.gender }));
    return true;
  } catch {
    return false;
  }
}

function walkBounds(world, radius) {
  if (!Number.isFinite(radius) || radius < 0) return null;
  const bounds = world?.bounds ?? {};
  const left = (bounds.left ?? 0) + radius;
  const right = (bounds.right ?? world?.width) - radius;
  const top = (bounds.top ?? 0) + radius;
  const bottom = (bounds.bottom ?? world?.height) - radius;
  if (![left, right, top, bottom].every(Number.isFinite) || left > right || top > bottom) return null;
  return { left, right, top, bottom };
}

function rectangles(world) {
  return (Array.isArray(world?.obstacles) ? world.obstacles : []).filter((rect) =>
    [rect?.x, rect?.y, rect?.width, rect?.height].every(Number.isFinite) && rect.width > 0 && rect.height > 0);
}

function pointRectDistanceSquared(point, rect) {
  const dx = Math.max(rect.x - point.x, 0, point.x - rect.x - rect.width);
  const dy = Math.max(rect.y - point.y, 0, point.y - rect.y - rect.height);
  return dx * dx + dy * dy;
}

export function isWalkable(x, y, world, radius = 6) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  const bounds = walkBounds(world, radius);
  if (!bounds || x < bounds.left - EPSILON || x > bounds.right + EPSILON ||
      y < bounds.top - EPSILON || y > bounds.bottom + EPSILON) return false;
  return rectangles(world).every((rect) => {
    const distance = pointRectDistanceSquared({ x, y }, rect);
    return radius === 0 ? distance > 0 : distance + EPSILON >= radius * radius;
  });
}

export function clampToBounds(x, y, world, radius = 6) {
  const bounds = walkBounds(world, radius);
  if (!bounds) return { x: Number.isFinite(x) ? x : 0, y: Number.isFinite(y) ? y : 0 };
  return {
    x: Math.min(bounds.right, Math.max(bounds.left, Number.isFinite(x) ? x : bounds.left)),
    y: Math.min(bounds.bottom, Math.max(bounds.top, Number.isFinite(y) ? y : bounds.top)),
  };
}

function pointSegmentDistanceSquared(point, start, end) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared ? Math.max(0, Math.min(1,
    ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared)) : 0;
  return distanceSquared(point, { x: start.x + t * dx, y: start.y + t * dy });
}

function segmentIntersectsRect(start, end, rect) {
  let enter = 0;
  let exit = 1;
  for (const [origin, delta, low, high] of [
    [start.x, end.x - start.x, rect.x, rect.x + rect.width],
    [start.y, end.y - start.y, rect.y, rect.y + rect.height],
  ]) {
    if (Math.abs(delta) < EPSILON) {
      if (origin < low || origin > high) return false;
    } else {
      const first = (low - origin) / delta;
      const second = (high - origin) / delta;
      enter = Math.max(enter, Math.min(first, second));
      exit = Math.min(exit, Math.max(first, second));
      if (enter > exit) return false;
    }
  }
  return true;
}

// Exact segment-to-rectangle distance also checks the space between frames/nodes.
// Checking only the destination permits tunnelling through thin obstacles.
function segmentRectDistanceSquared(start, end, rect) {
  if (segmentIntersectsRect(start, end, rect)) return 0;
  const corners = [
    { x: rect.x, y: rect.y }, { x: rect.x + rect.width, y: rect.y },
    { x: rect.x, y: rect.y + rect.height },
    { x: rect.x + rect.width, y: rect.y + rect.height },
  ];
  return Math.min(pointRectDistanceSquared(start, rect), pointRectDistanceSquared(end, rect),
    ...corners.map((corner) => pointSegmentDistanceSquared(corner, start, end)));
}

function clearSegment(start, end, world, radius) {
  if (!isWalkable(start.x, start.y, world, radius) || !isWalkable(end.x, end.y, world, radius)) return false;
  return rectangles(world).every((rect) => {
    const distance = segmentRectDistanceSquared(start, end, rect);
    return radius === 0 ? distance > 0 : distance + EPSILON >= radius * radius;
  });
}

function approach(start, target, world, radius) {
  if (clearSegment(start, target, world, radius)) return { ...target };
  let low = 0;
  let high = 1;
  for (let iteration = 0; iteration < 30; iteration += 1) {
    const t = (low + high) / 2;
    const point = { x: start.x + (target.x - start.x) * t, y: start.y + (target.y - start.y) * t };
    if (clearSegment(start, point, world, radius)) low = t;
    else high = t;
  }
  return { x: start.x + (target.x - start.x) * low, y: start.y + (target.y - start.y) * low };
}

export function movePlayer(player, dx, dy, world) {
  const start = { x: player?.x, y: player?.y };
  const radius = player?.radius ?? 6;
  if (!finitePoint(start) || !isWalkable(start.x, start.y, world, radius)) return { ...start, moved: false };
  const requested = clampToBounds(start.x + (Number.isFinite(dx) ? dx : 0),
    start.y + (Number.isFinite(dy) ? dy : 0), world, radius);
  const horizontal = approach(start, { x: requested.x, y: start.y }, world, radius);
  const end = approach(horizontal, { x: horizontal.x, y: requested.y }, world, radius);
  return { ...end, moved: distanceSquared(start, end) > EPSILON * EPSILON };
}

export function findPath(from, to, world, options = { cellSize: 8, radius: 6 }) {
  const radius = options?.radius ?? 6;
  const requestedCellSize = options?.cellSize ?? 8;
  const cellSize = Number.isFinite(requestedCellSize) && requestedCellSize > 0 ? Math.max(1, requestedCellSize) : 8;
  const bounds = walkBounds(world, radius);
  if (!bounds || !finitePoint(from) || !finitePoint(to) || !isWalkable(from.x, from.y, world, radius)) return [];
  const target = clampToBounds(to.x, to.y, world, radius);
  if (distanceSquared(from, target) < EPSILON * EPSILON) return [];
  const exactTarget = isWalkable(target.x, target.y, world, radius);
  if (exactTarget && clearSegment(from, target, world, radius)) return [{ ...target }];

  const columns = Math.ceil((bounds.right - bounds.left) / cellSize) + 1;
  const rows = Math.ceil((bounds.bottom - bounds.top) / cellSize) + 1;
  const points = Array.from({ length: columns * rows }, (_, index) => ({
    x: Math.min(bounds.right, bounds.left + (index % columns) * cellSize),
    y: Math.min(bounds.bottom, bounds.top + Math.floor(index / columns) * cellSize),
  }));
  const walkable = points.map((point) => isWalkable(point.x, point.y, world, radius));

  // Virtual start/end connections retain sub-cell precision while validating
  // every connector against the actual circular-footprint geometry.
  function anchorsFor(point) {
    const candidates = points.map((position, index) => ({ index, distance: distanceSquared(position, point) }))
      .filter(({ index }) => walkable[index]).sort((a, b) => a.distance - b.distance);
    const anchors = [];
    for (const candidate of candidates) {
      if (clearSegment(point, points[candidate.index], world, radius)) anchors.push(candidate.index);
      if (anchors.length === 4) break;
    }
    return anchors;
  }

  const starts = anchorsFor(from);
  const goals = exactTarget ? new Set(anchorsFor(target)) : null;
  if (!starts.length || (goals && !goals.size)) return [];
  const parents = new Int32Array(points.length).fill(-2);
  const queue = [];
  for (const index of starts) { parents[index] = -1; queue.push(index); }
  let best = starts[0];
  let found = -1;
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const index = queue[cursor];
    if (distanceSquared(points[index], target) < distanceSquared(points[best], target)) best = index;
    if (goals?.has(index)) { found = index; break; }
    const column = index % columns;
    const row = Math.floor(index / columns);
    const neighbors = [];
    if (column > 0) neighbors.push(index - 1);
    if (column + 1 < columns) neighbors.push(index + 1);
    if (row > 0) neighbors.push(index - columns);
    if (row + 1 < rows) neighbors.push(index + columns);
    for (const next of neighbors) {
      if (parents[next] !== -2 || !walkable[next] || !clearSegment(points[index], points[next], world, radius)) continue;
      parents[next] = index;
      queue.push(next);
    }
  }
  if (exactTarget && found < 0) return [];
  const endIndex = exactTarget ? found : best;
  const path = [];
  for (let index = endIndex; index !== -1; index = parents[index]) path.push({ ...points[index] });
  path.reverse();
  while (path.length && distanceSquared(from, path[0]) < EPSILON * EPSILON) path.shift();
  const endpoint = exactTarget ? target : approach(points[endIndex], target, world, radius);
  if (!path.length || distanceSquared(path[path.length - 1], endpoint) > EPSILON * EPSILON) path.push(endpoint);
  return path.filter((point) => distanceSquared(from, point) > EPSILON * EPSILON);
}
