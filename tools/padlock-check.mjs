#!/usr/bin/env node
// Opens both padlocks in the real game with a real mouse, wheel, finger and keyboard, then fails them: what each way of
// rolling a ring or pushing a pin does, what wandering costs, and what looking away leaves behind.
// Run against the Vite dev server: node --import tsx tools/padlock-check.mjs [baseUrl] [screenshotDir]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { LOCATIONS, SEARCH_HOURS } from '../src/core/data/locations.ts';
import { PUZZLE_CURVE, puzzleLevel } from '../src/core/difficulty.ts';
import { newCampaign, prepareSearch, searchAttemptKey, travelTo } from '../src/core/game.ts';
import { PIN_FUMBLE, PinLock } from '../src/core/pin-lock.ts';
import { RING_CODES, RING_DIGITS, RING_FUMBLE, RING_RISE, RingLock } from '../src/core/ring-lock.ts';
import { spotRng } from '../src/core/scavenge.ts';
import { launch, pressThing } from './browser.mjs';
import { jamRings } from './lock-hands.mjs';

const [url = process.env.PS_URL ?? 'http://localhost:5173/', shots] = process.argv.slice(2);
if (shots) await mkdir(shots, { recursive: true });
const KEY = 'putrid-swarm.save.v1';
const minutes = hours => Math.round(hours * 60);
const spotOf = (id, key) => LOCATIONS[id].spots.findIndex(spot => spot.key === key);
const errors = [];

async function play(browser, lang, touch, tour) {
  const [width, height] = touch ? [390, 844] : [1280, 720];
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: touch ? 'reduce' : 'no-preference' });
  page.setDefaultTimeout(15000);
  page.on('pageerror', error => errors.push(`${lang}: ${error.message}`));
  await page.addInitScript(values => {
    for (const [name, value] of Object.entries(values)) localStorage.setItem(`putrid-swarm.${name}`, value);
  }, { lang, coach: '1', sound: 'off', warned: '1' });
  const read = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
  const open = async (id, key, hoursLeft = 6) => {
    const visit = travelTo({ ...newCampaign(11), day: LOCATIONS[id].unlockDay, hoursLeft }, id, 60);
    assert.ok(visit.ok);
    const { state } = visit.value;
    // The family in the grocery has its own scene on a first visit: it has been seen.
    const game = { ...state, encounter: null, flags: { ...state.flags, 'epic.familySeen': state.day }, outing: { ...state.outing, major: true } };
    await page.evaluate(({ key, game }) => localStorage.setItem(key, JSON.stringify(game)), { key: KEY, game });
    await page.reload();
    if (touch) await page.locator('.gate button').tap();
    await page.locator('[data-menu-item=continue]')[touch ? 'tap' : 'click']();
    await pressThing(page.locator(`[data-spot="${spotOf(id, key)}"]`));
    await page.locator('.salvage-case').waitFor();
    const { rings, pins } = PUZZLE_CURVE[puzzleLevel(game)], rng = () => spotRng(game.seed, id, key, searchAttemptKey(game));
    return { game, rings: () => new RingLock(rng(), rings, RING_CODES[key]), pins: () => new PinLock(rng(), pins) };
  };
  const collected = async ({ game }, id, key) => {
    await page.locator('.scavenge').waitFor({ state: 'detached' });
    const home = await read(), won = prepareSearch(game, spotOf(id, key)).value.graded('clean').state;
    assert.equal(home.paidSearch, undefined);
    assert.deepEqual(home.outing.trunk, won.outing.trunk, `${key} pays what a clean search pays`);
    return minutes(game.hoursLeft - home.hoursLeft);
  };
  try {
    await page.goto(url);
    await tour({
      page, read, open, collected,
      shot: async name => { if (shots) await page.screenshot({ path: `${shots}/${lang}-${name}.png` }); },
      status: () => page.locator('.salvage-status').innerText(),
      digits: () => page.locator('.ring-roll').evaluateAll(rings => rings.map(ring => Number(ring.ariaValueNow))),
      pull: page.locator('.ring-stage ~ .salvage-piece'),
      middle: async locator => {
        const box = await locator.boundingBox();
        return { x: box.x + box.width / 2, y: box.y + box.height / 2, height: box.height };
      },
    });
  } catch (error) {
    if (shots) await page.screenshot({ path: `${shots}/${lang}-error.png` });
    throw error;
  } finally { await page.close(); }
}

async function desktop({ page, read, open, collected, shot, status, digits, pull, middle }) {
  const ring = n => page.locator('.ring-roll').nth(n);

  // The Mayor's code, each ring rolled in a different way. A wheel passing over a ring pays for nothing by itself.
  const dresser = await open('townhall', 'sideboard');
  const code = RING_CODES.sideboard, [first, second, third] = await digits();
  let at = await middle(ring(0));
  await page.mouse.move(at.x, at.y);
  await page.mouse.wheel(0, 240);
  await page.waitForTimeout(80);
  assert.deepEqual(await digits(), [first, second, third], 'a wheel does not begin a search');
  assert.equal((await read()).paidSearch, undefined);
  assert.ok(await pull.isDisabled(), 'nothing to pull on while the shackle holds fast');

  const way = (from, to) => (to - from + RING_DIGITS + RING_DIGITS / 2) % RING_DIGITS - RING_DIGITS / 2;
  const clicks = [way(first, code[0]), way(second, code[1]), way(third, code[2])];
  await page.mouse.down();
  await page.mouse.move(at.x, at.y - clicks[0] * at.height / 4, { steps: 12 });
  await page.mouse.up();
  assert.equal((await digits())[0], code[0], 'dragged up, the next digits follow the mouse');
  at = await middle(ring(1));
  await page.mouse.move(at.x, at.y);
  for (let click = 0; click < Math.abs(clicks[1]); click++) await page.mouse.wheel(0, 60 * Math.sign(clicks[1]));
  await page.waitForFunction(wanted => document.querySelectorAll('.ring-roll')[1].ariaValueNow === String(wanted), code[1]);
  at = await middle(ring(2));
  for (let click = 0; click < Math.abs(clicks[2]); click++) await page.mouse.click(at.x, at.y + Math.sign(clicks[2]) * at.height / 4);
  assert.deepEqual(await digits(), code);
  await shot('mayor');
  await pull.click();
  assert.equal(await collected(dresser, 'townhall', 'sideboard'), minutes(SEARCH_HOURS), 'a straight way there costs the search and nothing else');
  console.log('rings: dragged, wheeled and clicked to the Mayor’s code');

  // Wandering: as many clicks as are part of the search, then a minute each. Everything by keyboard.
  const drawers = await open('shed', 'drawers');
  const { free } = drawers.rings();
  await page.locator('.ring-roll:focus').waitFor();
  for (let click = 0; click < free; click++) await page.keyboard.press(click % 2 ? 'ArrowUp' : 'ArrowDown');
  assert.equal(minutes(drawers.game.hoursLeft - (await read()).hoursLeft), minutes(SEARCH_HOURS));
  assert.match(await status(), new RegExp(`${free} of ${free}`));
  for (let click = 0; click < 4; click++) await page.keyboard.press(click % 2 ? 'ArrowUp' : 'ArrowDown');
  assert.equal(minutes(drawers.game.hoursLeft - (await read()).hoursLeft), minutes(SEARCH_HOURS) + 4 * RING_FUMBLE.minutesPerClick);
  await page.keyboard.press('ArrowRight');
  assert.ok(await ring(1).evaluate(node => node === document.activeElement), 'left and right go from ring to ring');
  await page.keyboard.press('Escape');
  await page.locator('.scavenge').waitFor({ state: 'detached' });
  assert.deepEqual((await read()).locations.shed.searched, []);
  console.log(`rings: ${free} clicks are part of the search, 4 more were 4 minutes`);

  // Pulled too soon, it says which rings hold it.
  await open('shed', 'drawers');
  const model = drawers.rings();
  await jamRings(page);
  await page.locator('.search-review').waitFor();
  const named = await page.locator('.search-review').innerText();
  await page.locator('.review-inspect').click();
  await page.locator('.attempt-frozen').waitFor();
  model.digits.splice(0, 3, ...await digits());
  assert.ok(model.jammed.length > 0);
  assert.equal(await page.locator('.ring-jammed').count(), model.jammed.length);
  for (const n of model.jammed) assert.match(named, new RegExp(`\\b${n + 1}\\b`));
  await shot('jammed');
  console.log(`rings: jammed on ${model.jammed.map(n => n + 1).join(', ')}`);

  // The pins, pushed right where they are seen.
  const locker = await open('garage', 'locker');
  const pins = locker.pins();
  const column = async pin => {
    const box = await page.locator('.pin-column .pin-edge').nth(pin).boundingBox();
    return { x: box.x + box.width / 2, y: box.y + 20 };
  };
  const hold = async pin => {
    const { x, y } = await column(pin);
    await page.mouse.move(x, y);
    await page.mouse.down();
  };
  for (const pin of pins.order) {
    await hold(pin);
    await page.waitForFunction(at => document.querySelectorAll('.pin-column')[at].classList.contains('pin-level'), pin);
    await page.mouse.up();
  }
  assert.equal(await collected(locker, 'garage', 'locker'), minutes(SEARCH_HOURS));
  console.log('pins: pushed home in the picture');

  // Looking away lets go: the pinched pin stays where it was, and a loose one costs a push like any other.
  await open('garage', 'locker');
  const [pinched, loose] = pins.order;
  await hold(pinched);
  await page.locator('.pin-row .held').waitFor();
  await page.waitForTimeout(150);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  assert.equal(await page.locator('.pin-row .held').count(), 0, 'nothing is pushed while the player looks away');
  const { height, pushes } = (await read()).paidSearch.move;
  assert.ok(pushes === 1 && height > PUZZLE_CURVE[0].pins.tell && height < pins.cuts[pinched]);
  await page.mouse.up();
  await page.waitForTimeout(150);
  assert.equal((await read()).paidSearch.move.height, height);
  for (let push = 1; push < pins.free; push++) {
    await hold(loose);
    await page.mouse.up();
  }
  const before = (await read()).hoursLeft;
  await hold(loose);
  await page.mouse.up();
  assert.equal(minutes(before - (await read()).hoursLeft), PIN_FUMBLE.minutesPerPush);
  await hold(pinched);
  await page.keyboard.press('Escape');
  await page.locator('.scavenge').waitFor({ state: 'detached' });
  await page.mouse.up();
  const left = await read();
  assert.equal(left.paidSearch, undefined);
  assert.deepEqual(left.locations.garage.searched, []);
  console.log(`pins: let go on blur, ${pins.free} pushes free and ${PIN_FUMBLE.minutesPerPush} minutes for the next`);

  // Held on too long. The key is still down when the results come, and pushes nothing more.
  await open('hardware', 'shelves');
  await page.locator('.pin-row button[aria-label*="binding"]').focus();
  await page.keyboard.down('Space');
  await page.locator('.search-review').waitFor();
  const snapped = await read();
  await page.keyboard.up('Space');
  await page.waitForTimeout(120);
  assert.deepEqual(await read(), snapped);
  await page.locator('.review-inspect').click();
  assert.equal(await page.locator('.salvage-board button:enabled').count(), 0);
  await shot('snapped');
  console.log('pins: the wire snaps past the edge');
}

async function phone({ page, read, open, collected, shot, digits, pull, middle }) {
  const finger = await page.context().newCDPSession(page);
  const touch = (type, ...points) => finger.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(({ x, y }) => ({ x, y })) });
  const ring = n => page.locator('.ring-roll').nth(n);

  const batteries = await open('grocery', 'batteries');
  const model = batteries.rings();
  const start = await digits();
  let at = await middle(ring(0));
  await page.touchscreen.tap(at.x, at.y + at.height / 4);
  assert.equal((await digits())[0], (start[0] + 1) % RING_DIGITS, 'a tap below the mark brings the next digit up');
  await page.touchscreen.tap(at.x, at.y - at.height / 4);
  assert.deepEqual(await digits(), start, 'and one above it takes it back');
  const scrolled = () => page.evaluate(() => [...document.querySelectorAll('.scavenge, .scavenge *')].reduce((sum, node) => sum + node.scrollTop, 0));
  const still = await scrolled();
  await touch('touchStart', at);
  for (let step = 1; step <= 12; step++) await touch('touchMove', { x: at.x, y: at.y - step / 12 * at.height / 2 });
  await touch('touchEnd');
  assert.equal((await digits())[0], (start[0] + 2) % RING_DIGITS, 'dragged by two digits');
  assert.equal(await scrolled(), still, 'the sheet does not scroll under a ring');
  await shot('rings');
  // From here on, the rings are worked out: what is left to see is the pull.
  for (let n = 0; n < 3; n++) for (let guard = 0; guard < RING_DIGITS; guard++) {
    model.digits.splice(0, 3, ...await digits());
    if (model.riseOf(n) === RING_RISE) break;
    at = await middle(ring(n));
    await page.touchscreen.tap(at.x, at.y + at.height / 4);
  }
  await pull.tap();
  await collected(batteries, 'grocery', 'batteries');
  console.log('phone: rings tapped and dragged by finger');

  const cage = await open('post', 'cage');
  const { order } = cage.pins();
  for (const pin of order) {
    const box = await page.locator('.pin-column .pin-edge').nth(pin).boundingBox();
    await touch('touchStart', { x: box.x + box.width / 2, y: box.y + 14 });
    await page.waitForFunction(n => document.querySelectorAll('.pin-column')[n].classList.contains('pin-level'), pin);
    await touch('touchEnd');
    if (pin === order[0]) await shot('pins');
  }
  await collected(cage, 'post', 'cage');
  assert.deepEqual((await read()).locations.post.searched, [spotOf('post', 'cage')]);
  console.log('phone: pins pushed by finger, in the picture');
}

const browser = await launch();
try {
  await Promise.all([play(browser, 'en', false, desktop), play(browser, 'fr', true, phone)]);
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
console.log('Both padlocks opened and failed by mouse, wheel, finger and keyboard.');
