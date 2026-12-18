/**
 * Decides when a touch is a deliberate sideways swipe, without taking gestures
 * that belong to something else: the system's edge-back, sliders, text fields,
 * or anything that scrolls horizontally on its own.
 */

export const SWIPE_DISTANCE = 70;
/** Safari and Android use the screen edges for back and forward. */
export const EDGE_GUARD = 24;

export function swipeStep(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) < SWIPE_DISTANCE || Math.abs(dx) < Math.abs(dy) * 2) return 0;
  // Dragging the page left reveals the next tab.
  return dx < 0 ? 1 : -1;
}

export function ownsHorizontalGesture(target: EventTarget | null, boundary: Element): boolean {
  let element = target instanceof Element ? target : null;
  while (element && element !== boundary) {
    if (element.matches('input, textarea, select, [role="slider"], [data-no-swipe], .recharts-wrapper')) return true;
    if (element.scrollWidth > element.clientWidth + 1) {
      const overflow = window.getComputedStyle(element).overflowX;
      if (overflow === "auto" || overflow === "scroll") return true;
    }
    element = element.parentElement;
  }
  return false;
}
