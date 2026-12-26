// A rummage played by hand (src/scenes/rummage-board.ts), for the tours: containers are shaken where they stand and
// carried to the bag with the mouse. Nothing in it is timed, so the machine may be as slow as it likes.

const middle = async target => {
  const { x, y, width, height } = await target.boundingBox();
  return [x + width / 2, y + height / 2];
};
const shaken = [26, -26, 26, -26, 0];

/** The containers in one state: 'unknown', 'good', 'junk' or 'taken'. */
export const boxes = (page, state) => page.locator(state ? `.rummage-box[data-state=${state}]` : '.rummage-box');
export const quietBoxes = page => page.locator('.rummage-box:not(.loud)');
export const loudBoxes = page => page.locator('.rummage-box.loud');
export const nameOf = box => box.locator('.rummage-name').textContent();

/** Takes it in hand and shakes it. */
export async function shakeBox(page, box) {
  const [x, y] = await middle(box);
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (const dx of shaken) await page.mouse.move(x + dx, y, { steps: 4 });
  await page.mouse.up();
}

/** Carries it to the bag. */
export async function bagBox(page, box) {
  const [x, y] = await middle(box), [bagX, bagY] = await middle(page.locator('.rummage-bag'));
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(bagX, bagY, { steps: 8 });
  await page.mouse.up();
}

/** Tests the quiet ones, then loud ones for as long as one good container is missing and noise is left. */
export async function findBoth(page) {
  for (const box of await quietBoxes(page).all()) await shakeBox(page, box);
  for (const box of await loudBoxes(page).all()) {
    if (await boxes(page, 'good').count() + await boxes(page, 'taken').count() === 2) return;
    await shakeBox(page, box);
  }
}

/** Every good container by now: those that said so, then the one nothing else is left for. */
export async function bagBoth(page) {
  while (await boxes(page, 'good').count()) await bagBox(page, boxes(page, 'good').first());
  if (await boxes(page, 'taken').count() === 1) await bagBox(page, boxes(page, 'unknown'));
}
