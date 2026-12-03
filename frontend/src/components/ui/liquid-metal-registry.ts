export const MAX_WEBGL_BUTTONS = 2;

const activeSlots = new Set<string>();
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => listener());
}

export function acquireWebGLSlot(id: string): boolean {
  if (activeSlots.has(id)) return true;
  if (activeSlots.size >= MAX_WEBGL_BUTTONS) return false;
  activeSlots.add(id);
  notify();
  return true;
}

export function releaseWebGLSlot(id: string): void {
  if (!activeSlots.delete(id)) return;
  notify();
}

export function getActiveWebGLSlotCount(): number {
  return activeSlots.size;
}

export function subscribeWebGLSlots(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function resetWebGLSlots(): void {
  activeSlots.clear();
  notify();
}
