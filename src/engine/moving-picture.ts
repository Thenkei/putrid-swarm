import { calmMotion } from './motion';

/** Seconds a picture waits to be put in its page before it gives up. */
const WAITS = 5;
/** The longest step a picture takes: back from another tab, it goes on from where it was. */
const LONGEST = .1;

/**
 * A picture that moves in a page of its own, where no scene counts the frames for it. `draw` gets the second it is at
 * and how long since it was drawn last. It is drawn once at once, then at every frame for as long as `node` is in the
 * page; it stands still while that page does (`inert`: a card lies over it), and it is never drawn again for somebody
 * who asked for less motion. Returns what stops it.
 */
export function animate(node: Element, draw: (seconds: number, dt: number) => void): () => void {
  let request = 0, seconds = 0, last = 0, waited = 0, shown = false;
  const frame = (now: number): void => {
    const dt = last ? Math.min(LONGEST, (now - last) / 1000) : 0;
    last = now;
    if (node.isConnected) shown = true;
    else if (shown || (waited += dt) > WAITS) return;
    if (calmMotion()) return draw(0, 0);
    if (shown && !node.closest('[inert]')) {
      seconds += dt;
      draw(seconds, dt);
    }
    request = requestAnimationFrame(frame);
  };
  draw(0, 0);
  if (!calmMotion()) request = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(request);
}
