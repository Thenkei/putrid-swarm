// Night 2 at the kitchen door, with and without the stove pulled across by day.
// Run with node --import tsx tools/stove-night-check.mjs [screenshot-directory].
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
import { launch } from './browser.mjs';
import { newGame } from '../src/core/game.ts';

const output = process.argv[2];
if (output) await mkdir(output, { recursive: true });
const server = await createServer({ server: { host: '127.0.0.1', port: 0, watch: null, hmr: false }, logLevel: 'error' });
await server.listen();
const browser = await launch();
const errors = [];
const READY = { 'epic.menu': 1, 'epic.stoveHose': 1, 'epic.stoveRail': 1, 'epic.stove': 1, 'epic.stoveByDoor': 1 };
const flag = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.' + k] ?? 0, key);

async function night(flags, phone) {
  const page = await browser.newPage({ viewport: phone ? { width: 844, height: 390 } : { width: 1280, height: 720 }, hasTouch: phone, isMobile: phone, locale: 'fr-FR', reducedMotion: 'reduce' });
  page.setDefaultTimeout(20000);
  page.on('pageerror', e => errors.push(e.message));
  const state = { ...newGame(54), day: 2, where: 'home', hoursLeft: 0, orchard: 'spared', flags };
  await page.addInitScript(s => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [k, v] of Object.entries({ warned: '1', coach: '1', sound: 'off', lang: 'fr', 'save.v1': JSON.stringify(s) })) localStorage.setItem('putrid-swarm.' + k, v);
  }, state);
  await page.goto(server.resolvedUrls.local[0]);
  if (phone) await page.locator('.gate button').tap();
  await page.getByRole('button', { name: 'Continuer', exact: true }).click();
  await page.locator('.topbar').waitFor();
  // A reloaded night resumes at the end of its day: take the post from there, as the desk button does.
  await page.evaluate(async () => {
    const { goNight } = await import('/src/scenes/flow.ts');
    window.__app.state = { ...window.__app.state, phase: 'night' };
    goNight(window.__app);
  });
  await page.waitForFunction(() => window.__app.scene?.sim?.night === 2);
  // The page opens when the first bodies are at the gate: run the night up to there.
  await page.evaluate(() => { const { sim } = window.__app.scene; while (sim.time < 40 && sim.waveIndex < 1) sim.step(1 / 60); });
  const panel = page.locator('.epic-night');
  await panel.waitFor();
  return { page, panel };
}

try {
  for (const phone of [false, true]) {
    const tag = phone ? 'mobile' : 'bureau';
    // Nothing prepared: the page is named for what is happening, and there is no way out with a lance.
    const plain = await night({}, phone);
    assert.equal(await plain.panel.locator('h2').innerText(), 'On pousse à la porte');
    assert.equal(await plain.panel.getByRole('button', { name: /lance/ }).count(), 0);
    await plain.panel.getByRole('button', { name: 'Regarder la gazinière' }).press('Enter');
    assert.match(await plain.panel.locator('p').first().innerText(), /La vieille reste à sa place/);
    if (output) await plain.page.screenshot({ path: join(output, 'nuit-2-sans-' + tag + '.png') });
    await plain.page.close();

    // Prepared by day: same title until he is out, the stove under the pane, then the bottle counts down.
    const { page, panel } = await night(READY, phone);
    assert.equal(await panel.locator('h2').innerText(), 'On pousse à la porte');
    await panel.locator('.room-painting img').evaluate(image => image.decode());
    assert.match(await panel.locator('.room-painting img').getAttribute('src'), /night-stove-door/);
    if (output) await page.screenshot({ path: join(output, 'nuit-2-porte-' + tag + '.png') });
    await panel.getByRole('button', { name: 'Regarder la gazinière' }).press('Enter');
    assert.match(await panel.locator('p').first().innerText(), /la lance posée sur le couvercle.*huit flambées, pas neuf/);
    await panel.getByText('Vue d’ensemble').click();
    await panel.getByRole('button', { name: 'Sortir sur le perron avec la lance 🔥' }).click();
    assert.equal(await panel.locator('h2').innerText(), 'Ce soir, on mange froid');
    await page.waitForFunction(() => /Bouteille : 8\/8/.test(document.querySelector('.epic-night p')?.textContent ?? ''));
    assert.equal(await flag(page, 'stoveCarried'), 1);
    assert.equal(await flag(page, 'stoveFired'), 0);
    await panel.locator('canvas').first().press('Space');
    await page.waitForFunction(() => /Bouteille : 7\/8/.test(document.querySelector('.epic-night p')?.textContent ?? ''));
    assert.equal(await flag(page, 'stoveFired'), 1);
    assert.equal(await flag(page, 'found.stoveOut'), 1);
    if (output) await page.screenshot({ path: join(output, 'nuit-2-perron-' + tag + '.png') });
    await page.close();
    console.log('Night 2', tag, 'passed');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
