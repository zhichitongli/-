// Orientation locking is optional. Manual device rotation always remains usable.
export async function requestLandscape({ target, doc, orientation, isLandscape }) {
  if (!doc.fullscreenElement && !doc.webkitFullscreenElement) {
    const enter = target.requestFullscreen || target.webkitRequestFullscreen;
    if (enter) {
      try { await enter.call(target); } catch { /* Keep the manual-rotation path available. */ }
    }
  }
  if (orientation?.lock) {
    try { await orientation.lock('landscape'); return true; } catch { /* Some mobile browsers only allow manual rotation. */ }
  }
  return isLandscape();
}
