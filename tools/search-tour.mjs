// One search of the real game at a time, for the tours that play a board by hand: a visit under way at the place, the
// spot opened from its painting, and what a won search must bring home.
import assert from 'node:assert/strict';
import { LOCATIONS } from '../src/core/data/locations.ts';
import { PUZZLE_CURVE, puzzleLevel } from '../src/core/difficulty.ts';
import { newCampaign, prepareSearch, searchAttemptKey, travelTo } from '../src/core/game.ts';
import { spotRng } from '../src/core/scavenge.ts';
import { pressThing } from './browser.mjs';

export const SAVE = 'putrid-swarm.save.v1';
export const minutes = hours => Math.round(hours * 60);
export const spotOf = (id, key) => LOCATIONS[id].spots.findIndex(spot => spot.key === key);

/** Middle of something on the page. */
export async function middle(target) {
  const { x, y, width, height } = await target.boundingBox();
  return { x: x + width / 2, y: y + height / 2, width, height };
}

/** Plays `tour` in its own page, so that several can go on at once: a desktop with a mouse, or a phone held upright,
 * with a finger and no animations. */
export async function searchTour(browser, { url, shots }, lang, touch, tour) {
  const [width, height] = touch ? [390, 844] : [1280, 720];
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch, reducedMotion: touch ? 'reduce' : 'no-preference' });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(values => {
    for (const [name, value] of Object.entries(values)) localStorage.setItem(`putrid-swarm.${name}`, value);
  }, { lang, coach: '1', sound: 'off', warned: '1' });
  const read = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), SAVE);
  const resume = async () => {
    await page.reload();
    if (touch) await page.locator('.gate button').tap();
    await page.locator('[data-menu-item=continue]')[touch ? 'tap' : 'click']();
  };
  const load = async game => {
    await page.evaluate(({ key, game }) => localStorage.setItem(key, JSON.stringify(game)), { key: SAVE, game });
    await resume();
  };
  const open = async (id, key, { day = LOCATIONS[id].unlockDay, hoursLeft = 6 } = {}) => {
    const visit = travelTo({ ...newCampaign(11), day, hoursLeft }, id, 60);
    assert.ok(visit.ok);
    const { state } = visit.value;
    // The family in the grocery has its own scene on a first visit: it has been seen.
    const game = { ...state, encounter: null, flags: { ...state.flags, 'epic.familySeen': state.day }, outing: { ...state.outing, major: true } };
    await load(game);
    await pressThing(page.locator(`[data-spot="${spotOf(id, key)}"]`));
    await page.locator('.salvage-case').waitFor();
    return { game, tuning: PUZZLE_CURVE[puzzleLevel(game)], rng: () => spotRng(game.seed, id, key, searchAttemptKey(game)) };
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
      page, read, load, resume, open, collected,
      shot: async name => { if (shots) await page.screenshot({ path: `${shots}/${lang}-${name}.png` }); },
      status: () => page.locator('.salvage-status').innerText(),
    });
    assert.deepEqual(errors, []);
  } catch (error) {
    if (shots) await page.screenshot({ path: `${shots}/${lang}-error.png` });
    throw error;
  } finally { await page.close(); }
}

/** A finger that stays on the glass, which Playwright's own `tap` cannot do. */
export async function fingerOn(page) {
  const session = await page.context().newCDPSession(page);
  const touch = (type, ...points) => session.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(({ x, y }) => ({ x, y })) });
  return { down: at => touch('touchStart', at), move: at => touch('touchMove', at), up: () => touch('touchEnd') };
}
