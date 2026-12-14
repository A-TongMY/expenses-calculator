// Horizontal swipes, kept apart from the page so the rule for "is this a swipe" can be tested on its own.
const MIN_DISTANCE = 60;
const MAX_DURATION_MS = 800;
const SKIP = "input, select, textarea, button, a, summary";

// +1 for a swipe left (go forward), -1 for a swipe right (go back), 0 when it is not clearly a swipe.
export function swipeDirection({ dx, dy, ms }) {
  if (ms > MAX_DURATION_MS) return 0;
  if (Math.abs(dx) < MIN_DISTANCE || Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
  return dx < 0 ? 1 : -1;
}

export function onSwipe(node, handler, { enabled = () => true } = {}) {
  let start = null;
  node.addEventListener("touchstart", (event) => {
    start = null;
    if (event.touches.length !== 1 || !enabled() || event.target.closest?.(SKIP)) return;
    const touch = event.touches[0];
    start = { x: touch.clientX, y: touch.clientY, at: Date.now() };
  }, { passive: true });
  node.addEventListener("touchend", (event) => {
    if (!start) return;
    const touch = event.changedTouches[0];
    const direction = swipeDirection({
      dx: touch.clientX - start.x,
      dy: touch.clientY - start.y,
      ms: Date.now() - start.at,
    });
    start = null;
    if (direction && enabled()) handler(direction);
  }, { passive: true });
  node.addEventListener("touchcancel", () => { start = null; }, { passive: true });
}
