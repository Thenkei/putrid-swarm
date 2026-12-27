// Sample native motion changes once, outside the render loop. The canvas,
// CSS and puzzle boards must all see the same setting within a frame.
const system = typeof window !== 'undefined' && window.matchMedia
  ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
let manual = false;
let reduced = system?.matches === true;

export function reduceMotion(enabled: boolean): void {
  manual = enabled;
  reduced = manual || system?.matches === true;
  if (typeof document !== 'undefined') document.documentElement.toggleAttribute('data-reduced-motion', reduced);
}

export function calmMotion(): boolean {
  return reduced;
}

system?.addEventListener?.('change', () => reduceMotion(manual));
