// Which browser a tour drives. PS_BROWSER=chrome (default, the Chrome installed on this machine),
// firefox or webkit (Playwright's own builds: `npx playwright-core install firefox webkit`).
// WebKit is the closest thing to Safari that can be scripted.
import { chromium, firefox, webkit } from 'playwright-core';

const ENGINES = {
  chrome: ({ softwareCanvas }) => chromium.launch({
    channel: 'chrome', headless: true, args: softwareCanvas ? ['--disable-accelerated-2d-canvas'] : [],
  }),
  firefox: () => firefox.launch({ headless: true }),
  webkit: () => webkit.launch({ headless: true }),
};

export const BROWSER = process.env.PS_BROWSER ?? 'chrome';

export async function launch({ softwareCanvas = false } = {}) {
  const start = ENGINES[BROWSER];
  if (!start) throw new Error(`PS_BROWSER must be one of ${Object.keys(ENGINES).join(', ')}; got "${BROWSER}"`);
  return start({ softwareCanvas });
}

/**
 * Make a gesture of a lived scene (src/scenes/lived-scene.ts): the line of a gesture is pressed once for each of its
 * moves, and only the last press does it.
 */
export async function make(button) {
  const moves = Number(await button.getAttribute('data-steps') ?? 1);
  for (let i = 0; i < moves; i++) await button.click();
}

/**
 * Presses a thing of a place as a player can: on the painting, or, on a phone held upright where the painting is a
 * strip too small for a finger, on its line of the list under it.
 */
export async function pressThing(thing) {
  const line = await thing.evaluate(node => (getComputedStyle(node).pointerEvents === 'none' ? node.dataset.line ?? null : null));
  if (line === null) return thing.click();
  return thing.page().locator(`.place-list-item[data-line="${line}"]`).click();
}
