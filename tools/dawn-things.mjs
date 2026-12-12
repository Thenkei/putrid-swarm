// What the checks share about the dawn report: the things the night left are marks on the painting
// (`.morning-mail > details`, scenes/morning.ts), each picked up to be read and put back (scenes/held-thing.ts).
import assert from 'node:assert/strict';

const box = node => node.evaluate(n => { const r = n.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; });
const apart = ([l, t, r, b], [l2, t2, r2, b2]) => r <= l2 + 1 || r2 <= l + 1 || b <= t2 + 1 || b2 <= t + 1;

/** Every thing the night left is marked inside the screen, large enough to press, and no mark covers another or the report. */
export async function marksClear(page) {
  const boxes = await page.locator('.morning-mail > details > summary').evaluateAll(nodes => nodes.map(n => { const r = n.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
  const view = page.viewportSize();
  const card = await box(page.locator('.card.report'));
  assert.ok(card[1] >= 0, 'the report has not been pushed out');
  boxes.forEach((mark, i) => {
    const [l, t, r, b] = mark;
    assert.ok(l >= 0 && t >= 0 && r <= view.width + 1 && b <= view.height + 1, 'mark ' + i + ' is on screen: ' + mark);
    assert.ok(b - t >= 43.5, 'mark ' + i + ' is 44 px high: ' + mark);
    assert.ok(apart(mark, card), 'mark ' + i + ' is clear of the report: ' + mark);
    for (let j = 0; j < i; j++) assert.ok(apart(mark, boxes[j]), 'marks ' + j + ' and ' + i + ' do not cover each other: ' + [boxes[j], mark].join(' / '));
  });
}

/** Picks a thing up (`thing` is its <details>): its sheet is held in front of the scene, inside the screen. Returns the sheet. */
export async function pickUp(page, thing) {
  await thing.locator('summary').click();
  const sheet = thing.locator('dialog.held-sheet');
  await sheet.waitFor();
  const view = page.viewportSize();
  const [l, t, r, b] = await box(sheet);
  assert.ok(l >= 0 && t >= 0 && r <= view.width + 1 && b <= view.height + 1, 'the held sheet is on screen: ' + [l, t, r, b]);
  return sheet;
}

/** Puts back what is held, with its own button. */
export async function putBack(page) {
  await page.locator('dialog.held-sheet[open] .held-back').click();
  await page.waitForFunction(() => !document.querySelector('dialog.held-sheet[open]'));
}
