// Night 2 at the kitchen door, with and without the stove pushed out on the porch by day: the crowd, the porch, the empty bottle, the key.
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
const PULLED = { 'epic.menu': 1, 'epic.stovePulled': 1 };
const BOTTLE = { ...PULLED, 'epic.stoveBottle': 1 };
const LANCE = { ...BOTTLE, 'epic.stoveRod': 1, 'epic.stoveLance': 1 };
const READY = { ...LANCE, 'epic.stoveSet': 1, 'epic.stove': 1, 'epic.stoveByDoor': 1 };
// A day that ran out leaves the work in front of the door: the picture of the night and what it says of it, by how far it got.
const UNFINISHED = [
  ['pulled', PULLED, /night-stove-door/, /sans réservoir ni lance/],
  ['bottle', BOTTLE, /night-rig-bottle/, /Sans lance, c’est un meuble/],
  ['lance', LANCE, /night-rig-lance/, /le bouton pas réglé/],
  ['set', { ...LANCE, 'epic.stoveSet': 1 }, /night-rig-lance/, /du mauvais côté de la porte/],
];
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
  // The page opens on the crowd of the last wave, once four of them are pressed against the front door: run the night up to there.
  await page.evaluate(() => {
    const { sim } = window.__app.scene;
    // Nobody is at the desk while the night is wound forward: the first waves are put down as they come, so the house is whole for the crowd.
    while (sim.time < 600 && sim.outcome === 'ongoing' && !(sim.waveIndex >= sim.waveCount - 1 && sim.threat('portail').atDoor >= 4)) {
      if (sim.waveIndex < sim.waveCount - 1) for (const sector of ['portail', 'grange', 'arriere', 'verger']) sim.epicStrike(sector, 'pack');
      sim.step(1 / 60);
    }
  });
  assert.equal(await page.evaluate(() => window.__app.scene.sim.outcome), 'ongoing', 'the night reaches its last wave');
  const panel = page.locator('.epic-night');
  await panel.waitFor();
  return { page, panel };
}

try {
  for (const phone of [false, true]) {
    const tag = phone ? 'mobile' : 'bureau';
    // Nothing prepared: the page is named for what is happening, and there is no way out with a lance.
    const plain = await night({}, phone);
    assert.equal(await plain.panel.locator('h2').textContent(), 'On pousse à la porte');
    assert.equal(await plain.panel.getByRole('button', { name: /lance/ }).count(), 0);
    await plain.panel.getByRole('button', { name: 'Regarder la gazinière' }).press('Enter');
    assert.match(await plain.panel.locator('.lived-note').innerText(), /La vieille reste à sa place/);
    if (output) await plain.page.screenshot({ path: join(output, 'nuit-2-sans-' + tag + '.png') });
    await plain.page.close();

    for (const [name, flags, picture, says] of UNFINISHED) {
      const left = await night(flags, phone);
      assert.equal(await left.panel.getByRole('button', { name: /lance/ }).count(), 0, name);
      await left.panel.locator('.room-painting img').evaluate(image => image.decode());
      assert.match(await left.panel.locator('.room-painting img').getAttribute('src'), picture, name);
      await left.panel.getByRole('button', { name: 'Regarder la gazinière' }).press('Enter');
      assert.match(await left.panel.locator('.lived-note').innerText(), says, name);
      await left.panel.getByText('Vue d’ensemble').click();
      if (output) await left.page.screenshot({ path: join(output, 'nuit-2-en-plan-' + name + '-' + tag + '.png') });
      await left.page.close();
    }
    // Prepared by day: the kitchen has lost its stove, and the page keeps its title until he is out on the porch.
    const { page, panel } = await night(READY, phone);
    assert.equal(await panel.locator('h2').textContent(), 'On pousse à la porte');
    await panel.locator('.room-painting img').evaluate(image => image.decode());
    assert.match(await panel.locator('.room-painting img').getAttribute('src'), /night-empty/);
    if (output) await page.screenshot({ path: join(output, 'nuit-2-porte-' + tag + '.png') });
    await panel.getByRole('button', { name: 'Regarder la place de la gazinière' }).press('Enter');
    assert.match(await panel.locator('.lived-note').innerText(), /Un rectangle clair au mur.*huit flambées, pas neuf/);
    await panel.getByText('Vue d’ensemble').click();
    // A paused word first: what he holds, and that the door shuts by itself.
    await panel.getByRole('button', { name: 'Sortir sur le perron avec la lance 🔥' }).click();
    assert.equal(await panel.locator('h2').textContent(), 'Sur le perron');
    assert.equal(await flag(page, 'stoveCarried'), 0);
    await panel.getByRole('button', { name: 'Ouvrir le gaz 🔥' }).click();
    assert.equal(await panel.locator('h2').textContent(), 'Ce soir, on mange froid');
    await page.waitForFunction(() => /Bouteille : 8\/8/.test(document.querySelector('.epic-night .lived-note')?.textContent ?? ''));
    assert.equal(await flag(page, 'stoveCarried'), 1);
    // The stove spits by itself as the gas opens: the doorstep is cleared, the bottle is not counted down, the flame has been used.
    assert.equal(await flag(page, 'stoveFired'), 1);
    assert.equal(await flag(page, 'found.stoveOut'), 1);
    assert.equal(await page.evaluate(() => window.__app.scene.sim.threat('portail').atDoor), 0);
    assert.match(await panel.locator('.stove-behind').innerText(), /elle crache toute seule/);
    const yard = panel.locator('canvas.porch-yard');
    // No burst leaves the lance while the spit is still in the air: press until one does.
    for (let presses = 0; presses < 20 && !/Bouteille : 7\/8/.test(await panel.locator('.lived-note').innerText()); presses++) {
      await yard.press('Space');
      await page.waitForTimeout(200);
    }
    assert.match(await panel.locator('.lived-note').innerText(), /Bouteille : 7\/8/);
    if (output) await page.screenshot({ path: join(output, 'nuit-2-perron-' + tag + '.png') });
    // The bottle runs dry: the night holds for a word, then the key has to be caught with the night running again.
    // A burst cannot be thrown while the one before is still in the air: press until the page of the empty bottle comes.
    // The crowd would be on him long before a hand that does not aim has emptied the bottle: the lane is kept clear for this path.
    const empty = panel.getByRole('button', { name: 'La clé, vite' });
    for (let presses = 0; presses < 60 && !await empty.count(); presses++) {
      await page.evaluate(() => { window.__app.scene.sim.epicStrike('portail', 'pack'); });
      await yard.press('Space').catch(() => {});
      await page.waitForTimeout(200);
    }
    await panel.getByRole('button', { name: 'La clé, vite' }).waitFor();
    assert.equal(await panel.locator('h2').textContent(), 'La bouteille est vide');
    await panel.getByRole('button', { name: 'La clé, vite' }).click();
    assert.equal(await panel.locator('h2').textContent(), 'La porte a claqué');
    if (output) await page.screenshot({ path: join(output, 'nuit-2-cle-' + tag + '.png') });
    // The key is in his hand, which shakes round the keyhole: the brass lights up while it is in front of it.
    await panel.getByRole('button', { name: 'Enfoncer la clé (Espace)' }).waitFor();
    await page.waitForFunction(() => document.querySelector('.stove-keyhole')?.dataset.aligned === 'true', null, { timeout: 8000 });
    // Space drives the key in wherever the focus is.
    await panel.locator('h2').click();
    for (let tries = 0; tries < 80 && await panel.count(); tries++) { await page.keyboard.press('Space'); await page.waitForTimeout(130); }
    assert.equal(await panel.count(), 0);
    await page.close();
    // One of them on the doorstep and nothing stops: he drops the lance, runs, and the key has to be caught before the red bar empties.
    for (const quick of [true, false]) {
      const { page, panel } = await night(READY, phone);
      await panel.getByRole('button', { name: 'Sortir sur le perron avec la lance 🔥' }).click();
      await panel.getByRole('button', { name: 'Ouvrir le gaz 🔥' }).click();
      await page.waitForFunction(() => /Bouteille : 8\/8/.test(document.querySelector('.epic-night .lived-note')?.textContent ?? ''));
      await page.waitForTimeout(1400);
      await page.evaluate(async () => {
        const { ENTRIES } = await import('/src/core/map.ts');
        const { sim } = window.__app.scene;
        const walker = sim.enemies.find(e => e.alive && !e.def.boss);
        walker.x = ENTRIES.portail.x + .5; walker.y = ENTRIES.portail.y + 1.2; walker.target = 'portail';
      });
      await panel.locator('.stove-behind').filter({ hasText: 'Trop près !' }).waitFor();
      if (output && quick) await page.screenshot({ path: join(output, 'nuit-2-fuite-' + tag + '.png') });
      // No page in between: the key scene is there within the second, with no window to climb through.
      await panel.locator('.stove-grip').waitFor({ timeout: 1500 });
      assert.equal(await panel.locator('h2').textContent(), 'La porte a claqué');
      assert.equal(await panel.getByRole('button', { name: /Passer par la fenêtre/ }).count(), 0);
      assert.match(await panel.locator('.stove-behind').innerText(), /Il est sur toi\./);
      if (output && quick) await page.screenshot({ path: join(output, 'nuit-2-cle-pressee-' + tag + '.png') });
      if (quick) {
        for (let tries = 0; tries < 60 && await panel.count(); tries++) { await page.keyboard.press('Space'); await page.waitForTimeout(110); }
        assert.equal(await panel.count(), 0);
        assert.equal(await page.evaluate(() => window.__app.scene.sim.outcome), 'ongoing');
      } else {
        // Left alone, the bar runs out and the night is lost on the porch.
        await page.waitForFunction(() => window.__app.state?.phase === 'lost', null, { timeout: 30000 });
        assert.equal(await page.evaluate(() => window.__app.state.lastNight?.caughtOnPorch), true);
      }
      await page.close();
    }
    console.log('Night 2', tag, 'passed');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
