// Landscape is a page layout, so it also works without browser orientation APIs.
export function displayLayout(width, height, landscape = false) {
  const rotated = landscape && height > width;
  return { width: rotated ? height : width, height: rotated ? width : height, rotated };
}

export async function toggleFullscreen(doc) {
  if (doc.fullscreenElement || doc.webkitFullscreenElement) {
    const exit = doc.exitFullscreen || doc.webkitExitFullscreen;
    if (!exit) return false;
    await exit.call(doc);
  } else {
    // Browsers reset the transform of the actual fullscreen element.
    const target = doc.documentElement;
    const enter = target.requestFullscreen || target.webkitRequestFullscreen;
    if (!enter) return false;
    await enter.call(target);
  }
  return true;
}
