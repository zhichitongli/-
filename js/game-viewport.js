// All game UI coordinates stay in the unrotated, logical game rectangle.
export function clientToGame(point, rect, width, height, rotated = false) {
  return rotated ? {
    x: (point.clientY - rect.top) * width / rect.height,
    y: (rect.right - point.clientX) * height / rect.width
  } : {
    x: (point.clientX - rect.left) * width / rect.width,
    y: (point.clientY - rect.top) * height / rect.height
  };
}

export function rectToGame(rect, viewport, width, height, rotated = false) {
  const point = clientToGame({ clientX: rotated ? rect.right : rect.left, clientY: rect.top }, viewport, width, height, rotated);
  const w = rotated ? rect.height * width / viewport.height : rect.width * width / viewport.width;
  const h = rotated ? rect.width * height / viewport.width : rect.height * height / viewport.height;
  return { left: point.x, top: point.y, width: w, height: h, right: point.x + w, bottom: point.y + h };
}

export function gameViewport() {
  const root = document.getElementById('gameScreen');
  return { root, rect: root.getBoundingClientRect(), width: root.clientWidth, height: root.clientHeight, rotated: root.dataset.rotated === 'true' };
}

export function gamePoint(event) {
  const v = gameViewport();
  return clientToGame(event, v.rect, v.width, v.height, v.rotated);
}

export function gameRect(element) {
  const v = gameViewport();
  return rectToGame(element.getBoundingClientRect(), v.rect, v.width, v.height, v.rotated);
}
