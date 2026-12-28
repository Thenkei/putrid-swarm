#!/usr/bin/env node
// Opens both padlocks in the real game with a real mouse, wheel, finger and keyboard, then fails them: what each way of
// rolling a ring or pushing a pin does, what wandering costs, and what looking away leaves behind.
// Run against the Vite dev server: node --import tsx tools/padlock-check.mjs [baseUrl] [screenshotDir]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { SEARCH_HOURS } from '../src/core/data/locations.ts';
import { PIN_FUMBLE, PinLock } from '../src/core/pin-lock.ts';
import { RING_CODES, RING_DIGITS, RING_FUMBLE, RING_RISE, RingLock } from '../src/core/ring-lock.ts';
import { launch } from './browser.mjs';
import { jamRings, setPins } from './lock-hands.mjs';
import { fingerOn, middle, minutes, searchTour, spotOf } from './search-tour.mjs';

const [url = process.env.PS_URL ?? 'http://localhost:5173/', shots] = process.argv.slice(2);
if (shots) await mkdir(shots, { recursive: true });

const ringsOf = ({ tuning, rng }, key) => new RingLock(rng(), tuning.rings, RING_CODES[key]);
const pinsOf = ({ tuning, rng }) => new PinLock(rng(), tuning.pins);
const digitsOn = page => () => page.locator('.ring-roll').evaluateAll(rings => rings.map(ring => Number(ring.ariaValueNow)));
const pullOn = page => page.locator('.ring-stage ~ .salvage-piece');

/** Use only the middle wheel's play and the two seams, without looking up the rider's code. */
async function rider({ page, read, open, resume, collected, shot }, finger) {
  const session = await open('garage', 'crossbow', { day: 6 });
  const badge = page.locator('.ring-badge'), ring = n => page.locator('.ring-roll').nth(n);
  const roll = async (n, by) => {
    if (!finger) return ring(n).press(by > 0 ? 'ArrowUp' : 'ArrowDown');
    const at = await middle(ring(n));
    await page.touchscreen.tap(at.x, at.y + by * at.height / 4);
  };
  if (finger) {
    const at = await middle(badge);
    await finger.down(at);
    await finger.move({ x: at.x + 65, y: at.y + 3 });
    await finger.up();
  } else await badge.press('Space');
  await page.locator('.ring-reading').waitFor();
  assert.equal((await read()).paidSearch, undefined, 'wiping the bird is free');
  const deep = `${RING_RISE} / ${RING_RISE}`;
  for (let i = 0; i < RING_DIGITS; i++) {
    if ((await ring(1).getAttribute('aria-valuetext')).includes(deep)) break;
    await roll(1, 1);
  }
  await shot('wings');
  for (const n of [0, 2]) {
    for (let i = 0; i < RING_DIGITS; i++) {
      const shoulder = await ring(n).getAttribute('aria-valuetext');
      if (/joined|alignée/.test(shoulder)) break;
      await roll(n, /high|haute/.test(shoulder) ? -1 : 1);
    }
    if (n === 0) {
      const paid = (await read()).paidSearch;
      await resume();
      if (finger) await badge.tap(); else await badge.click();
      assert.deepEqual((await read()).paidSearch, paid);
    }
  }
  assert.equal(await page.locator('.ring-joined').count(), 2);
  if (shots) await page.locator('.ring-flight').evaluate(bird => Promise.all(bird.getAnimations({ subtree: true }).map(a => a.finished)));
  await shot('swallow');
  if (finger) await pullOn(page).tap(); else await pullOn(page).press('Enter');
  assert.equal(await collected(session, 'garage', 'crossbow'), minutes(SEARCH_HOURS));
  assert.deepEqual((await read()).locations.garage.searched, [spotOf('garage', 'crossbow')]);
  console.log('rings: rider’s swallow matched through a reload by', finger ? 'finger' : 'keyboard');
}

async function desktop(tour) {
  const { page, read, open, collected, shot, status } = tour;
  await rider(tour);
  const ring = n => page.locator('.ring-roll').nth(n), digits = digitsOn(page), pull = pullOn(page);

  // The Mayor's code, each ring rolled in a different way. A wheel passing over a ring pays for nothing by itself.
  const dresser = await open('townhall', 'sideboard');
  assert.equal(await page.locator('.ring-badge').count(), 0);
  const test = page.locator('.ring-test');
  await test.press('Space');
  assert.equal(await test.getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.ring-gives').count(), 0);
  assert.equal((await read()).paidSearch, undefined, 'testing an untouched shackle is free');
  const code = RING_CODES.sideboard, [first, second, third] = await digits();
  await ring(0).press('r');
  assert.equal(await page.locator('.ring-rubbed').count(), 1);
  assert.deepEqual(await digits(), [first, second, third]);
  assert.equal((await read()).paidSearch, undefined, 'rubbing the brass is free');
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
  assert.equal(await page.locator('.ring-rubbed').count(), 0, 'each reading belongs to just the examined patch');
  at = await middle(ring(1));
  await page.mouse.move(at.x, at.y);
  for (let click = 0; click < Math.abs(clicks[1]); click++) await page.mouse.wheel(0, 60 * Math.sign(clicks[1]));
  await page.waitForFunction(wanted => document.querySelectorAll('.ring-roll')[1].ariaValueNow === String(wanted), code[1]);
  at = await middle(ring(2));
  for (let click = 0; click < Math.abs(clicks[2]); click++) await page.mouse.click(at.x, at.y + Math.sign(clicks[2]) * at.height / 4);
  assert.deepEqual(await digits(), code);
  assert.equal(await test.getAttribute('aria-pressed'), 'false', 'rolling clears the last reading');
  await test.click();
  assert.equal(await page.locator('.ring-gives').count(), RING_RISE * code.length);
  await shot('play');
  await shot('mayor');
  await pull.click();
  assert.equal(await collected(dresser, 'townhall', 'sideboard'), minutes(SEARCH_HOURS), 'a straight way there costs the search and nothing else');
  console.log('rings: dragged, wheeled and clicked to the Mayor’s code');

  // Wandering: as many clicks as are part of the search, then a minute each. Everything by keyboard.
  const drawers = await open('shed', 'drawers');
  const drawerLock = ringsOf(drawers, 'drawers'), { free } = drawerLock;
  await page.locator('.ring-roll:focus').waitFor();
  await page.locator('.salvage-hint').click();
  assert.ok((await page.locator('.salvage-instruction').innerText()).includes('sum ends in ' + drawerLock.tally));
  await ring(0).press('Shift+ArrowDown');
  drawerLock.roll(0, -1);
  assert.equal(await test.getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('.ring-near').count(), drawerLock.digits.reduce((n, _, i) =>
    n + Number(drawerLock.yields(i, -1)) + Number(drawerLock.yields(i, 1)), 0));
  await shot('tension');
  for (let click = 1; click < free; click++) await page.keyboard.press(click % 2 ? 'ArrowUp' : 'ArrowDown');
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
  const model = ringsOf(drawers, 'drawers');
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

  // Pressing a different numbered button blurs the previous one after the new push has begun.
  await open('garage', 'locker');
  const buttons = page.locator('.pin-row button');
  await buttons.first().focus();
  await page.keyboard.press('ArrowRight');
  // The cutaway follows the hook on the next animation frame.
  await page.locator('.pin-column.pin-feeling').waitFor();
  assert.equal(await page.locator('.pin-column.pin-feeling').count(), 1);
  assert.ok(await buttons.nth(1).evaluate(node => node === document.activeElement));
  assert.equal((await read()).paidSearch, undefined, 'feeling the springs is free');
  await page.keyboard.press('ArrowLeft');
  const next = await middle(buttons.nth(1));
  await page.mouse.move(next.x, next.y);
  await page.mouse.down();
  assert.equal(await buttons.nth(1).getAttribute('aria-pressed'), 'true');
  await page.mouse.up();
  assert.equal(await buttons.nth(1).getAttribute('aria-pressed'), 'false');
  assert.equal((await read()).paidSearch.move.pushes, 1);

  // Escape releases a level pin. On the final pin it must collect once, even when animations are skipped.
  for (const reducedMotion of ['reduce', 'no-preference']) {
    await page.emulateMedia({ reducedMotion });
    const last = await open('garage', 'locker');
    await setPins(page, last.tuning.pins.pins - 1);
    await page.locator('.pin-row button[aria-label*="binding"]').focus();
    await page.keyboard.down('Space');
    await page.waitForFunction(() => document.querySelector('.pin-column.pin-level:not(.pin-held)'));
    await page.keyboard.press('Escape');
    await page.keyboard.up('Space');
    assert.equal(await collected(last, 'garage', 'locker'), minutes(SEARCH_HOURS));
    assert.deepEqual((await read()).locations.garage.searched, [spotOf('garage', 'locker')]);
  }
  console.log('pins: numbered button focus and Escape at the last pin OK');

  // Follow the wire by hand and stop at the edge for as long as needed.
  const manual = await open('garage', 'locker');
  const modelPins = pinsOf(manual);
  const guided = modelPins.pinched;
  const sweepMark = page.locator('.pin-rub');
  assert.equal(await sweepMark.isVisible(), false);
  await page.locator('.salvage-hint').click();
  await sweepMark.waitFor();
  const tape = await middle(page.locator('.pin-wrap-back'));
  const marker = await middle(page.locator('.pin-column .pin-edge').nth(guided));
  await page.mouse.move(tape.x, tape.y);
  await page.mouse.down();
  await page.mouse.move(marker.x, tape.y);
  await page.locator('.pin-caught').waitFor();
  assert.equal(await sweepMark.isVisible(), false, 'the sweep does not cover the moving hook');
  await page.mouse.up();
  await sweepMark.waitFor();
  assert.equal((await read()).paidSearch, undefined);
  await page.mouse.move(marker.x, marker.y + 20);
  await page.mouse.down();
  const travel = (modelPins.cuts[guided] - manual.tuning.pins.tell + 0.04) * 112 + 6;
  await page.mouse.move(marker.x, marker.y + 20 - travel, { steps: 4 });
  await page.waitForTimeout(500);
  assert.equal(await page.locator('.pin-pressed.pin-level').count(), 1);
  await shot('guided');
  await page.mouse.up();
  assert.equal((await read()).paidSearch.move.held, 1);
  assert.equal((await read()).paidSearch.move.pushes, 1);
  const binding = page.locator('.pin-row button[aria-label*="binding"]');
  await binding.focus();
  await page.keyboard.down('Space');
  await page.keyboard.press('ArrowDown');
  await page.locator('.pin-braced').waitFor();
  const braced = await page.locator('.pin-wrap').getAttribute('transform');
  await page.waitForTimeout(300);
  assert.equal(await page.locator('.pin-wrap').getAttribute('transform'), braced, 'easing down stops the timed lift');
  for (let i = 0; i < 16 && !await page.locator('.pin-pressed.pin-level').count(); i++) await page.keyboard.press('ArrowUp');
  assert.equal(await page.locator('.pin-aligned').count(), 1);
  await page.keyboard.up('Space');
  assert.equal((await read()).paidSearch.move.held, 2);
  assert.equal((await read()).paidSearch.move.pushes, 2, 'fine steps are part of the same push');
  console.log('pins: hand-guided lift and keyboard steps');

  // The pins, pushed right where they are seen.
  const locker = await open('garage', 'locker');
  const pins = pinsOf(locker);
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
  assert.ok(pushes === 1 && height > locker.tuning.pins.tell && height < pins.cuts[pinched]);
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

async function phone(tour) {
  const { page, read, open, resume, collected, shot } = tour;
  const finger = await fingerOn(page);
  await rider(tour, finger);
  const session = await page.context().newCDPSession(page);
  const touch = (type, ...touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints });
  const ring = n => page.locator('.ring-roll').nth(n), digits = digitsOn(page), pull = pullOn(page);

  const batteries = await open('grocery', 'batteries');
  // The shackle must still be pressable above the wheels with the phone held sideways.
  const upright = page.viewportSize();
  for (const [width, height] of [[940, 320], [1080, 360], [568, 320]]) {
    await page.setViewportSize({ width, height });
    const shackle = page.locator('.ring-test');
    // Wait for the game's own resize frame, then measure both boxes in the same frame.
    await page.waitForFunction(() => {
      const bounds = document.querySelector('.ring-test').getBoundingClientRect();
      const stage = document.querySelector('.ring-stage').getBoundingClientRect();
      return bounds.height >= 43.99 && bounds.top >= stage.top && bounds.bottom <= stage.bottom;
    });
    await shackle.tap();
    assert.equal(await shackle.getAttribute('aria-pressed'), 'true');
    await shackle.tap();
    assert.equal(await shackle.getAttribute('aria-pressed'), 'false');
    await shot('shackle-' + width);
  }
  await page.setViewportSize(upright);
  const model = ringsOf(batteries, 'batteries');
  const start = await digits();
  let at = await middle(ring(0));
  await finger.down(at);
  await finger.move({ x: at.x + 26, y: at.y + 2 });
  await finger.move({ x: at.x + 32, y: at.y - 20 });
  await finger.up();
  await page.locator('.ring-rubbed').waitFor();
  assert.deepEqual(await digits(), start, 'a sideways wipe cannot spill into a turn');
  assert.equal((await read()).paidSearch, undefined);
  for (const mark of ['single', 'paired']) {
    const expected = [-1, 1].filter(by => model.wear(0, by) === mark).length;
    assert.equal(await page.locator('.ring-rubbed .ring-' + mark).count(), expected);
  }
  await shot('rub');
  // Hold the shackle with one finger. The other turns the wheel exactly once per tap.
  const handle = await middle(page.locator('.ring-test'));
  const thumb = { x: handle.x, y: handle.y, id: 1 };
  await touch('touchStart', thumb);
  for (const by of [1, -1]) {
    const tip = { x: at.x, y: at.y + by * at.height / 4, id: 2 };
    await touch('touchStart', thumb, tip);
    await touch('touchEnd', tip);
    assert.equal((await digits())[0], (start[0] + (by === 1 ? 1 : 0)) % RING_DIGITS);
    assert.equal(await page.locator('.ring-test').getAttribute('aria-pressed'), 'true');
  }
  await touch('touchEnd', thumb);
  await page.touchscreen.tap(at.x, at.y + at.height / 4);
  assert.equal((await digits())[0], (start[0] + 1) % RING_DIGITS, 'a tap below the mark brings the next digit up');
  await page.touchscreen.tap(at.x, at.y - at.height / 4);
  assert.deepEqual(await digits(), start, 'and one above it takes it back');
  const scrolled = () => page.evaluate(() => [...document.querySelectorAll('.scavenge, .scavenge *')].reduce((sum, node) => sum + node.scrollTop, 0));
  const still = await scrolled();
  await finger.down(at);
  for (let step = 1; step <= 12; step++) await finger.move({ x: at.x, y: at.y - step / 12 * at.height / 2 });
  await finger.up();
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
  const grip = await middle(page.locator('.ring-test'));
  await finger.down(grip);
  await finger.move({ x: grip.x, y: grip.y - 16 });
  await finger.up();
  assert.equal(await page.locator('.ring-gives').count(), start.length * RING_RISE, 'a gentle tug only feels the wheels');
  await shot('play');
  await finger.down(grip);
  await finger.move({ x: grip.x, y: grip.y - 48 });
  await finger.up();
  await collected(batteries, 'grocery', 'batteries');
  console.log('phone: rings tapped and dragged by finger');

  // Slide the tape beneath the pins. A loose pin moves without counting as
  // a push. Only lifting from the catch commits the half-hour.
  const shelf = await open('hardware', 'shelves', { day: 6 });
  const [stiff, loose] = pinsOf(shelf).order;
  const tape = await middle(page.locator('.pin-wrap-back'));
  const under = async pin => ({ x: (await middle(page.locator('.pin-column .pin-edge').nth(pin))).x, y: tape.y });
  await finger.down(tape);
  await finger.move(await under(loose));
  await page.locator('.pin-column.pin-feeling:not(.pin-caught)').waitFor();
  assert.ok(await page.locator('.pin-row .pin-feeling').nth(0).isVisible());
  const hook = await under(stiff);
  await finger.move(hook);
  await page.locator('.pin-caught').waitFor();
  assert.equal((await read()).paidSearch, undefined);
  await shot('sweep');
  hook.y -= 28;
  await finger.move(hook);
  await page.locator('.pin-braced').waitFor();
  for (let i = 0; i < 36 && !await page.locator('.pin-aligned').count(); i++) {
    hook.y -= 5;
    await finger.move(hook);
    await page.evaluate(() => new Promise(requestAnimationFrame));
  }
  await finger.up();
  const pushed = (await read()).paidSearch;
  assert.equal(pushed.move.pushes, 1);
  assert.equal(pushed.move.held, 1);
  await resume();
  await page.locator('.pin-held').waitFor();
  assert.deepEqual((await read()).paidSearch, pushed);
  console.log('phone: swept under loose pins, pushed directly from the catch and resumed');

  const cage = await open('post', 'cage');
  const { order } = pinsOf(cage);
  for (const pin of order) {
    const box = await page.locator('.pin-column .pin-edge').nth(pin).boundingBox();
    const first = { x: box.x + box.width / 2, y: box.y + 14, id: 1 };
    await touch('touchStart', first);
    if (pin === order[0]) {
      // Another finger brushing the drawing cannot over-lift the wire or let it go.
      const { x, y } = await middle(page.locator('.pin-scene'));
      const second = { x: x + 120, y, id: 2 };
      await touch('touchStart', first, second);
      second.y -= 110;
      await touch('touchMove', first, second);
      await touch('touchEnd', second);
      assert.equal(await page.locator('.pin-row button').nth(pin).getAttribute('aria-pressed'), 'true');
    } else if (pin === order[1]) {
      first.y += 15;
      await touch('touchMove', first);
      await page.locator('.pin-braced').waitFor();
      for (let i = 0; i < 36 && !await page.locator('.pin-aligned').count(); i++) {
        first.y -= 5;
        await touch('touchMove', first);
        await page.evaluate(() => new Promise(requestAnimationFrame));
      }
      await shot('pin-brace');
    }
    await page.waitForFunction(n => document.querySelectorAll('.pin-column')[n].classList.contains('pin-level'), pin);
    await touch('touchEnd');
    if (pin === order[0]) await shot('pins');
  }
  await session.detach();
  await collected(cage, 'post', 'cage');
  assert.deepEqual((await read()).locations.post.searched, [spotOf('post', 'cage')]);
  console.log('phone: pins pushed by finger, in the picture');
}

const browser = await launch();
try {
  await Promise.all([searchTour(browser, { url, shots }, 'en', false, desktop), searchTour(browser, { url, shots }, 'fr', true, phone)]);
} finally { await browser.close(); }
console.log('Both padlocks opened and failed by mouse, wheel, finger and keyboard.');
