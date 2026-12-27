// Play from the visible slip, flight guide and hatching. No campaign or puzzle state.
import assert from 'node:assert/strict';

export async function slipPath(page, correct = true) {
  const keys = (await page.locator('.post-map button').allTextContents()).map(Number);
  const barriers = await page.locator('.post-map button').evaluateAll(nodes =>
    nodes.map(node => Number(node.querySelector('.post-barrier')?.dataset.across)));
  const slip = (await page.locator('.post-stops b').allTextContents()).map(text => text === '○' ? null : Number(text));
  assert.equal(keys.length, 9);
  assert.equal(slip.filter(Boolean).length, 3);
  const path = [];
  function walk() {
    const n = path.length;
    if (n === slip.length) return true;
    const prev = path.at(-1);
    for (let i=0; i<9; i++) {
      if (path.includes(i)) continue;
      if (n && Math.abs(prev % 3 - i % 3) + Math.abs(Math.floor(prev/3) - Math.floor(i/3)) !== 1) continue;
      if (n && barriers[Math.min(prev, i)] === Math.abs(i - prev)) continue;
      if (n === 0 && !correct ? keys[i] === slip[n] : correct && slip[n] && keys[i] !== slip[n]) continue;
      path.push(i);
      if (walk()) return true;
      path.pop();
    }
    return false;
  }
  assert.ok(walk(), 'the printed stops can be connected');
  return path;
}

export async function aimRecord(page, target, touch = false) {
  const aisle = page.locator('.record-aisle');
  await aisle.scrollIntoViewIfNeeded();
  const box = await aisle.boundingBox();
  const position = (x,y) => [box.x + box.width*x/480, box.y + box.height*y/200];
  const aim = async (x,y) => {
    if (touch) await page.touchscreen.tap(...position(x,y));
    else await page.mouse.click(...position(x,y));
    return await aisle.getAttribute('data-aim');
  };
  if (target === 'window') return assert.equal(await aim(420,8), target);
  if (target === 'flour') return assert.equal(await aim(306,178), target);
  // Start high and increase horizontal speed until the flight guide meets the wire.
  for (let x=96; x<=408; x+=target === 'rim' ? 4 : 12) {
    if (await aim(x,42) !== 'baskets') continue;
    if (target === 'baskets' || await aisle.getAttribute('data-landing') === target) return;
  }
  assert.fail('could not hit ' + target);
}

export async function leadCow(page) {
  const guide = page.locator('.vachette-guide');
  await guide.focus();
  for (let n=0; n<4; n++) {
    await guide.press('PageUp');
    if (await page.locator('.vachette-arena[data-in-band=true]').count()) return;
  }
  assert.fail('could not align the cow with the gate');
}
