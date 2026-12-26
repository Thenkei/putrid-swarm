#!/usr/bin/env node
// Plays the rummage in the real game with a real mouse, finger and keyboard: what testing a container costs, what
// carrying one about does not, what goes in the bag and stays there, and what a wrong one leaves to be seen.
// Run against the Vite dev server: node --import tsx tools/rummage-check.mjs [baseUrl] [screenshotDir]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { SEARCH_HOURS } from '../src/core/data/locations.ts';
import { prepareSearch } from '../src/core/game.ts';
import { Rummage } from '../src/core/rummage.ts';
import { launch } from './browser.mjs';
import { bagBox, shakeBox } from './rummage-hands.mjs';
import { fingerOn, middle, minutes, searchTour, spotOf } from './search-tour.mjs';

const [url = process.env.PS_URL ?? 'http://localhost:5173/', shots] = process.argv.slice(2);
if (shots) await mkdir(shots, { recursive: true });

/** The pile as it was dealt: where the good ones stand, and the others, the quiet ones first. */
function dealt({ tuning, rng }) {
  const pile = new Rummage(rng(), tuning.rummage);
  const at = [0, 1, 2, 3, 4, 5].sort((a, b) => pile.cost(pile.order[a]) - pile.cost(pile.order[b]));
  const good = n => pile.reveal(pile.order[n]).good;
  return { pile, cost: n => pile.cost(pile.order[n]), good: at.filter(good), junk: at.filter(n => !good(n)) };
}
const boxOn = page => n => page.locator('.rummage-box').nth(n);
const stateOf = box => box.getAttribute('data-state');
const kept = page => page.locator('.rummage-kept span').count();

async function desktop({ page, read, resume, open, collected, shot, status }) {
  const box = boxOn(page), bag = page.locator('.rummage-bag');
  const carry = async (from, ...way) => {
    const start = await middle(from);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    for (const { x, y } of way) await page.mouse.move(x, y, { steps: 8 });
    return start;
  };

  // Looking at what is there is free: taken in hand, lifted, carried to the bag and put back after all.
  const shelves = await open('garage', 'shelves');
  const { good, junk, cost } = dealt(shelves);
  await box(junk[0]).click();
  assert.equal(await box(junk[0]).getAttribute('aria-pressed'), 'true');
  const start = await middle(box(good[0])), over = await middle(bag);
  await carry(box(good[0]), { x: start.x + 20, y: start.y - 40 }, over);
  await page.locator('.rummage-bag.over').waitFor();
  await page.mouse.move(start.x, start.y, { steps: 8 });
  await page.mouse.up();
  assert.equal(await stateOf(box(good[0])), 'unknown', 'carried there and back is not shaken');
  assert.equal((await read()).paidSearch, undefined, 'and pays for nothing');

  // Shaken, it tells, once and for all: doing it again makes no more noise.
  await shakeBox(page, box(good[0]));
  assert.equal(await stateOf(box(good[0])), 'good');
  await shakeBox(page, box(junk[0]));
  assert.equal(await stateOf(box(junk[0])), 'junk');
  await box(junk[0]).click();
  const { move } = (await read()).paidSearch;
  assert.equal(move.probed.length, 2);
  assert.match(await page.locator('.rummage-noise').innerText(), new RegExp(`\\b${cost(good[0]) + cost(junk[0])}/${shelves.tuning.rummage.noise}\\b`));
  await shot('rummage-told');

  // What is known to be junk does not go in the bag; what is good does, and is still there after a reload.
  await bagBox(page, box(junk[0]));
  assert.equal(await stateOf(box(junk[0])), 'junk');
  await bagBox(page, box(good[0]));
  assert.equal(await stateOf(box(good[0])), 'taken');
  assert.equal(await kept(page), 1);
  await resume();
  await page.locator('.rummage-box[data-state=taken]').waitFor({ state: 'attached' });
  assert.equal(await kept(page), 1);
  assert.equal(await stateOf(box(junk[0])), 'junk');
  assert.match(await status(), /1 \/ 2/);

  // Looking away puts down what is held, and neither tests nor takes it.
  await carry(box(good[1]), over);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  assert.equal(await page.locator('.rummage-box.held').count(), 0);
  await page.mouse.up();
  assert.equal(await stateOf(box(good[1])), 'unknown');
  await page.locator('.rummage-actions button').last().click();
  assert.equal(await collected(shelves, 'garage', 'shelves'), minutes(SEARCH_HOURS), 'the noise is the only price of a test');
  console.log('rummage: carried for nothing, shaken by mouse, one in the bag through a reload');

  // The wrong one in the bag: back in its place, marked, and what was in it told.
  const parcels = await open('post', 'parcels');
  const wrong = dealt(parcels).junk[0];
  const name = await box(wrong).locator('.rummage-name').textContent();
  await bagBox(page, box(wrong));
  await page.locator('.search-review').waitFor();
  assert.ok((await page.locator('.search-review').innerText()).includes(name));
  await page.locator('.review-inspect').click();
  await page.locator('.attempt-frozen').waitFor();
  assert.equal(await page.locator('.missed-choice').count(), 1);
  assert.equal(await box(wrong).evaluate(node => node.classList.contains('missed-choice')), true);
  assert.equal(await page.locator('.salvage-board button:enabled').count(), 0);
  await shot('rummage-wrong');
  console.log('rummage: a wrong one shows what it was');

  // By keyboard alone. Enter takes it in hand, tests it, then keeps it: the focus goes where it is wanted next.
  const locker = await open('police', 'locker');
  const deal = dealt(locker);
  await page.locator('.rummage-box:focus').waitFor();
  const focused = () => page.evaluate(() => [...document.querySelectorAll('.rummage-box')].indexOf(document.activeElement));
  const go = async to => {
    for (let press = 0; await focused() !== to; press++) {
      assert.ok(press < 12, 'the arrows reach every container');
      await page.keyboard.press(await focused() < to ? 'ArrowRight' : 'ArrowLeft');
    }
  };
  for (const n of [deal.junk[0], ...deal.good]) {
    await go(n);
    await page.keyboard.press('Enter');
    assert.equal(await box(n).getAttribute('aria-pressed'), 'true');
    await page.keyboard.press('Enter');
    if (!deal.good.includes(n)) {
      assert.equal(await stateOf(box(n)), 'junk');
      assert.ok(await focused() >= 0 && await focused() !== n, 'on to the next container');
      continue;
    }
    assert.ok(await page.locator('.rummage-actions button').last().evaluate(node => node === document.activeElement), 'on to the bag');
    await page.keyboard.press('Enter');
  }
  assert.equal(await collected(locker, 'police', 'locker'), minutes(SEARCH_HOURS));
  console.log('rummage: played by keyboard');

  // The bench in the Mower's own shed: he hears the first box, and one box is enough to run with.
  const bench = await open('shed', 'bench');
  const [first] = dealt(bench).good;
  const told = page.locator('.salvage-instruction');
  const before = await told.innerText();
  await box(first).click();
  assert.equal(await told.innerText(), before, 'he hears nothing of a box taken in hand');
  await page.locator('.rummage-actions button').first().click();
  assert.notEqual(await told.innerText(), before);
  const leave = page.getByRole('button', { name: 'Leave with this box and give up the rest' });
  assert.equal(await leave.isVisible(), false);
  await page.keyboard.press('Enter');
  await leave.click();
  await page.locator('.scavenge').waitFor({ state: 'detached' });
  assert.deepEqual((await read()).outing.trunk, prepareSearch(bench.game, spotOf('shed', 'bench')).value.graded('clean', 'oneBox').state.outing.trunk);
  console.log('rummage: the Mower hears, and one box is taken');

  // The ticket left under a recovered box must survive a resume. Cash out
  // before making any more noise, including at the Chief's ammunition locker.
  for (const [id, key] of [['garage', 'shelves'], ['post', 'parcels'], ['townhall', 'leaflets'], ['police', 'locker']]) {
    const visit = await open(id, key);
    const first = dealt(visit).good[0];
    await box(first).click();
    const firstTag = await box(first).locator('.rummage-stamp').textContent();
    const related = page.locator('.rummage-box .rummage-stamp.related');
    if (key === 'shelves' || key === 'leaflets') {
      assert.equal(await related.count(), key === 'shelves' ? 1 : 2);
      const mate = await box(dealt(visit).good[1]).locator('.rummage-stamp.related').textContent();
      if (key === 'shelves') assert.equal(firstTag, mate);
      else assert.ok(firstTag[0] !== mate[0] && firstTag[1] !== mate[1]);
      assert.equal((await read()).paidSearch, undefined);
      await shot('match-' + key);
    }
    await page.locator('.rummage-actions button').last().click();
    await leave.waitFor();
    await resume();
    await leave.waitFor();
    assert.equal(await page.locator('.rummage-bag .rummage-stamp').textContent(), firstTag);
    const index = spotOf(id, key);
    const expected = prepareSearch(visit.game, index).value.graded('clean', 'oneBox');
    const promised = { ...expected.loot, shells: expected.shells ?? 0 };
    const ticket = await leave.locator('.res').evaluateAll(nodes =>
      Object.fromEntries(nodes.map(n => [n.dataset.resource, Number(n.dataset.amount)])));
    assert.deepEqual(ticket, Object.fromEntries(Object.entries(promised).filter(([,n]) => n > 0)));
    await page.waitForTimeout(330);
    await shot('one-' + id);
    await leave.click();
    await page.locator('.scavenge').waitFor({ state: 'detached' });
    const after = await read(), one = expected.state;
    assert.deepEqual(after.outing.trunk, one.outing.trunk);
    assert.equal(after.outing.shells, one.outing.shells);
    assert.equal(after.hoursLeft, one.hoursLeft);
    assert.deepEqual(after.locations[id].searched, [index]);
    assert.equal(after.paidSearch, undefined);
  }
  console.log('one-box tickets restored at all four other locations');
}

async function phone({ page, read, open, collected, shot }) {
  const finger = await fingerOn(page), box = boxOn(page);
  const scrolled = () => page.evaluate(() => [...document.querySelectorAll('.scavenge, .scavenge *')].reduce((sum, node) => sum + node.scrollTop, 0));
  const drag = async (from, ...way) => {
    await finger.down(from);
    let at = from;
    for (const to of way) {
      for (let step = 1; step <= 5; step++) await finger.move({ x: at.x + (to.x - at.x) * step / 5, y: at.y + (to.y - at.y) * step / 5 });
      at = to;
    }
  };

  const bench = await open('shed', 'bench');
  const { good, junk } = dealt(bench);
  await box(junk[0]).tap();
  assert.equal(await stateOf(box(junk[0])), 'unknown');
  await box(junk[0]).tap();
  assert.equal(await stateOf(box(junk[0])), 'junk', 'tapped once to take it in hand, twice to shake it');
  const still = await scrolled();
  const at = await middle(box(good[0]));
  await drag(at, ...[24, -24, 24, -24].map(x => ({ x: at.x + x, y: at.y })));
  assert.equal(await stateOf(box(good[0])), 'good', 'it tells while it is being shaken');
  await shot('rummage');
  await drag(at, await middle(page.locator('.rummage-bag')));
  await finger.up();
  assert.equal(await stateOf(box(good[0])), 'taken');
  const ticket = page.locator('.rummage-leave');
  assert.equal(await ticket.isVisible(), true);
  assert.ok(await ticket.evaluate(node => node.scrollWidth <= node.clientWidth));
  await shot('one-bench');
  assert.equal(await scrolled(), still, 'the sheet does not scroll under a container');

  // The last one ends the search under the finger, which must not open what lies behind.
  await drag(await middle(box(good[1])), await middle(page.locator('.rummage-bag')));
  await finger.up();
  assert.equal(await collected(bench, 'shed', 'bench'), minutes(SEARCH_HOURS));
  await page.waitForTimeout(400);
  assert.equal(await page.locator('.scavenge').count(), 0);
  assert.deepEqual((await read()).locations.shed.searched, [spotOf('shed', 'bench')]);
  console.log('phone: shaken and bagged by finger');
}

const browser = await launch();
try {
  await Promise.all([searchTour(browser, { url, shots }, 'en', false, desktop), searchTour(browser, { url, shots }, 'fr', true, phone)]);
} finally { await browser.close(); }
console.log('Rummages played by mouse, finger and keyboard.');
