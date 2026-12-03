export function joystickVector(dx, dy, radius) {
  if (![dx, dy, radius].every(Number.isFinite) || radius <= 0) return { x: 0, y: 0, offsetX: 0, offsetY: 0 };
  const distance = Math.hypot(dx, dy);
  const limited = Math.min(distance, radius);
  const strength = Math.max(0, (limited / radius - 0.16) / 0.84);
  return {
    x: distance ? dx / distance * strength : 0,
    y: distance ? dy / distance * strength : 0,
    offsetX: distance ? dx / distance * limited : 0,
    offsetY: distance ? dy / distance * limited : 0
  };
}
