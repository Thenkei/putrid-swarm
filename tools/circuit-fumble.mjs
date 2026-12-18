#!/usr/bin/env node
// Turn a circuit's pieces past what the board allows for: each one after that takes a minute of daylight,
// said on the board, saved as it is lost and kept when the player backs out.
// Run against the Vite dev server: node tools/circuit-fumble.mjs [baseUrl] [screenshotDir]
import assert from 'node:assert/strict';
import { tsImport } from 'tsx/esm/api';
import { launch } from './browser.mjs';

const { newGame, travelTo, prepareSearch, searchAttemptKey } = await tsImport('../src/core/game.ts', import.meta.url);
const { LOCATIONS, SEARCH_HOURS } = await tsImport('../src/core/data/locations.ts', import.meta.url);
const { circuitFreeTurns, circuitTiles, spotRng } = await tsImport('../src/core/scavenge.ts', import.meta.url);
const { PUZZLE_CURVE, puzzleLevel } = await tsImport('../src/core/difficulty.ts', import.meta.url);

const visit = travelTo(newGame(7), 'hardware');
assert.ok(visit.ok);
const save = { ...visit.value.state, encounter: null, outing: { ...visit.value.state.outing, major: true } };
const index = LOCATIONS.hardware.spots.findIndex(spot => spot.key === 'meshrolls');
assert.ok(prepareSearch(save, index).ok);
const board = circuitTiles(spotRng(save.seed, 'hardware', 'meshrolls', searchAttemptKey(save)), PUZZLE_CURVE[puzzleLevel(save)].circuit);
const free = circuitFreeTurns(board);
const url = process.argv[2] ?? process.env.PS_URL ?? 'http://localhost:5173/';
const shots = process.argv[3];
const minutes = hours => Math.round(hours * 60);

const browser = await launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(save => {
    localStorage.setItem('putrid-swarm.lang', 'fr');
    localStorage.setItem('putrid-swarm.warned', '1');
    if (!localStorage.getItem('putrid-swarm.save.v1')) localStorage.setItem('putrid-swarm.save.v1', JSON.stringify(save));
  }, save);
  const read = () => page.evaluate(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')));
  await page.goto(url);
  await page.getByRole('button', { name: 'Continuer', exact: true }).click();
  await page.locator(`[data-spot="${index}"]`).click();
  const status = page.locator('.salvage-status');
  const forecast = () => page.locator('.search-return').innerText();
  const cost = page.locator('.search-cost');
  assert.match(await cost.innerText(), /30 min.*premier geste/);
  assert.match(await page.locator('.salvage-instruction').innerText(), new RegExp(`Au-delà de ${free} pièces tournées, chacune coûte 1 min de jour\\.`));
  assert.equal(await status.innerText(), `Pièces tournées : 0 sur ${free}`);
  const before = await forecast();

  // An off-route piece turned again and again never closes the line: only the count moves.
  const piece = page.locator('.wire-grid button').nth(0);
  for (let turn = 1; turn <= free; turn++) await piece.click();
  assert.equal(await status.innerText(), `Pièces tournées : ${free} sur ${free}`);
  const paid = await read();
  assert.equal(minutes(save.hoursLeft - paid.hoursLeft), minutes(SEARCH_HOURS), 'the turns the board allows for cost the search and nothing more');
  assert.equal(await forecast(), before);
  assert.match(await cost.innerText(), /30 min déjà décomptées/);
  if (shots) await page.screenshot({ path: `${shots}/circuit-1-allowed.png` });

  for (let extra = 1; extra <= 4; extra++) await piece.click();
  assert.equal(await status.innerText(), `Pièces tournées : ${free + 4} · à tâtons : −4 min`);
  assert.equal(await status.evaluate(node => node.classList.contains('fumbling')), true);
  const fumbled = await read();
  assert.equal(minutes(paid.hoursLeft - fumbled.hoursLeft), 4, 'each piece past the allowance is a minute, saved as it is lost');
  assert.notEqual(await forecast(), before, 'the return clock moves with the minutes lost');
  if (shots) await page.screenshot({ path: `${shots}/circuit-2-fumbling.png` });

  // Backing out keeps what was lost.
  await page.keyboard.press('Escape');
  await page.locator('.salvage-case').waitFor({ state: 'detached' });
  assert.equal(minutes(paid.hoursLeft - (await read()).hoursLeft), 4);
  assert.equal(await page.evaluate(() => window.__app.state.hoursLeft), fumbled.hoursLeft);
  assert.deepEqual(errors, []);
  console.log(`circuit: ${free} turns allowed (par ${board.par}), then 1 min each; 4 min lost, kept after backing out`);
} finally {
  await browser.close();
}
