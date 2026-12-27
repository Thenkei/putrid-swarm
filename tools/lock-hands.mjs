// Opens both kinds of padlock the way they are meant to be opened (src/core/ring-lock.ts, src/core/pin-lock.ts), and
// fails them the way an impatient player does. Shared by the tours that search a locked spot.

const DEEP = 4, RINGS = 3;
const rise = page => page.locator('.ring-gauge').getAttribute('aria-valuenow').then(Number);
const pull = page => page.locator('.ring-stage ~ .salvage-piece');

/** Rolls one ring that gives nothing yet, always the same way, until the shackle has come up by at least `marks`. */
export async function rollRing(page, ring, marks = DEEP) {
  const before = await rise(page);
  for (let click = 0; click < 10 && await rise(page) - before < marks; click++) await page.locator('.ring-roll').nth(ring).press('ArrowUp');
  if (await rise(page) - before < marks) throw new Error(`ring ${ring + 1} never let the shackle rise by ${marks}`);
}

/** Every ring in its deep notch, then one pull. */
export async function openRings(page) {
  for (let ring = 0; ring < RINGS; ring++) await rollRing(page, ring);
  await pull(page).click();
}

/** The same for rings already rolled about: a ring is home where the shackle stands four marks above its lowest. */
export async function finishRings(page) {
  for (let ring = 0; ring < RINGS; ring++) {
    const rises = [];
    for (let click = 0; click < 10; click++) {
      rises.push(await rise(page));
      await page.locator('.ring-roll').nth(ring).press('ArrowUp');
    }
    for (let click = rises.indexOf(Math.min(...rises) + DEEP); click > 0; click--) await page.locator('.ring-roll').nth(ring).press('ArrowUp');
  }
  await pull(page).click();
}

/** Stops each ring at the first thing it gives, then pulls. */
export async function jamRings(page) {
  for (let ring = 0; ring < RINGS; ring++) await rollRing(page, ring, 1);
  // A click away from a deep notch gives too: three rings can only all be home by the full rise.
  if (await rise(page) === DEEP * RINGS) throw new Error('every ring stopped home: nothing jams');
  await pull(page).click();
}

/**
 * Pushes the pinched pins, letting go of each at the edge, until `pins` more hold. Played inside the page: a key
 * pressed from here can come too late when several tours share the machine.
 */
export const setPins = (page, pins = Infinity) => page.evaluate(async wanted => {
  const buttons = [...document.querySelectorAll('.pin-row button')], columns = [...document.querySelectorAll('.pin-column')];
  const key = (type, button) => button.dispatchEvent(new KeyboardEvent(type, { key: ' ', bubbles: true, cancelable: true }));
  const frame = () => new Promise(requestAnimationFrame);
  for (let set = 0; set < wanted; set++) {
    const pin = buttons.findIndex(button => /coincée|binding/.test(button.getAttribute('aria-label')));
    if (pin < 0) return;
    buttons[pin].focus();
    key('keydown', buttons[pin]);
    for (let waited = performance.now(); !columns[pin].classList.contains('pin-level');) {
      if (performance.now() - waited > 5000) throw new Error(`pin ${pin + 1} never came level`);
      await frame();
    }
    key('keyup', buttons[pin]);
    await frame();
  }
}, Number.isFinite(pins) ? pins : 99);

/** Keeps pushing past the edge, until the wire snaps. */
export async function snapWire(page) {
  await page.locator('.pin-row button[aria-label*="coincée"], .pin-row button[aria-label*="binding"]').focus();
  await page.keyboard.down('Space');
  await page.locator('.search-review').waitFor({ timeout: 8000 });
  await page.keyboard.up('Space');
}
