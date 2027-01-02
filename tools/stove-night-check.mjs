// Night 5 at the kitchen door, with and without the stove pushed out on the porch by day: the crowd, the porch, the empty bottle, the key.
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
  ['rod', { ...BOTTLE, 'epic.stoveRod': 1 }, /night-rig-rod/, /Sans lance, c’est un meuble/],
  ['lance', LANCE, /night-rig-lance/, /le bouton pas réglé/],
  ['set', { ...LANCE, 'epic.stoveSet': 1 }, /night-rig-lance/, /du mauvais côté de la porte/],
];
const flag = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.' + k] ?? 0, key);

async function night(flags, phone, moving = false) {
  const page = await browser.newPage({ viewport: phone ? { width: 844, height: 390 } : { width: 1280, height: 720 }, hasTouch: phone, isMobile: phone, locale: 'fr-FR', reducedMotion: moving ? 'no-preference' : 'reduce' });
  page.setDefaultTimeout(20000);
  page.on('pageerror', e => errors.push(e.message));
  const state = { ...newGame(54), day: 5, where: 'home', hoursLeft: 0, orchard: 'spared', flags };
  await page.addInitScript(s => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [k, v] of Object.entries({ warned: '1', coach: '1', sound: 'off', lang: 'fr', 'save.v1': JSON.stringify(s) })) localStorage.setItem('putrid-swarm.' + k, v);
  }, state);
  await page.goto(server.resolvedUrls.local[0]);
  if (phone) await page.locator('.gate button').tap();
  await page.getByRole('button', { name: /^(▶ )?Continuer$/ }).click();
  await page.locator('.topbar').waitFor();
  // A reloaded night resumes at the end of its day: take the post from there, as the desk button does.
  await page.evaluate(async () => {
    const { goNight } = await import('/src/scenes/flow.ts');
    window.__app.state = { ...window.__app.state, phase: 'night' };
    goNight(window.__app);
  });
  await page.waitForFunction(() => window.__app.scene?.sim?.night === 5);
  // The page opens on the crowd of the last wave, once four of them are pressed against the front door: run the night up to there.
  await page.evaluate(() => {
    const { sim } = window.__app.scene;
    // Nobody is at the desk while the night is wound forward: the first waves are put down as they come, so the house is whole for the crowd.
    while (sim.time < 600 && sim.outcome === 'ongoing' && !(sim.waveIndex >= sim.waveCount && sim.threat('portail').atDoor >= 4)) {
      if (sim.waveIndex < sim.waveCount) for (const sector of ['portail', 'grange', 'arriere', 'verger']) sim.epicStrike(sector, 'pack');
      sim.step(1 / 60);
    }
  });
  assert.equal(await page.evaluate(() => window.__app.scene.sim.outcome), 'ongoing', 'the night reaches its last wave');
  const panel = page.locator('.epic-night');
  await panel.waitFor();
  return { page, panel };
}

/** What is drawn of the pane over the painting of the kitchen, and whether the room shakes beside it. */
const atDoor = page => page.evaluate(() => {
  const [room, door] = document.querySelectorAll('.room-painting .kitchen-door-watch');
  return { pane: door.getContext('2d').getImageData(50, 60, 120, 130).data.join(), shakes: !room.hidden };
});

try {
  for (const phone of [false, true]) {
    const tag = phone ? 'mobile' : 'bureau';
    // Nothing prepared: the page is named for what is happening, and there is no way out with a lance.
    const plain = await night({}, phone);
    assert.equal(await plain.panel.locator('h2').textContent(), 'On pousse à la porte');
    assert.equal(await plain.panel.getByRole('button', { name: /lance/ }).count(), 0);
    await plain.panel.getByRole('button', { name: 'Regarder la gazinière' }).press('Enter');
    assert.match(await plain.panel.locator('.lived-note').innerText(), /La vieille reste à sa place/);
    if (output) await plain.page.screenshot({ path: join(output, 'nuit-5-sans-' + tag + '.png') });
    // Somebody who asked for less motion keeps the painted door.
    for (let looks = 0; looks < 4; looks++) {
      const { pane, shakes } = await atDoor(plain.page);
      assert.deepEqual([/[1-9]/.test(pane), shakes], [false, false], 'the door stays as it was painted');
      await plain.page.waitForTimeout(300);
    }
    if (!phone) {
      // The two bolts instead. The words of the gesture change under the hand; its arrow stays, and they do not move.
      await plain.panel.getByText('Vue d’ensemble').click();
      await plain.panel.getByRole('button', { name: 'Tirer les verrous' }).click();
      const bolt = plain.panel.locator('.lived-choices button', { hasText: 'le verrou' });
      await bolt.waitFor();
      const line = () => bolt.evaluate(node => {
        const words = document.createRange();
        words.selectNodeContents(node.lastChild);
        return [node.textContent, node.querySelectorAll('.lived-keys').length, Math.round(words.getBoundingClientRect().left)];
      });
      const [, , left] = await line();
      for (const words of ['Pousser le verrou', 'Relâcher le verrou', 'Pousser le verrou']) {
        assert.deepEqual(await line(), [words, 1, left], 'the arrow of the bolts stays');
        await bolt.click();
      }
      // Pushed between two blows, let go under them, both go home.
      const holds = plain.panel.getByText('Les deux verrous tiennent.');
      for (let tries = 0; tries < 400 && !await holds.count(); tries++) {
        await plain.page.evaluate(() => {
          const button = [...document.querySelectorAll('.epic-night .lived-choices button')].find(node => /le verrou/.test(node.textContent));
          const struck = document.querySelector('.kitchen-door-detail')?.dataset.pressure === 'true';
          if (button && (button.getAttribute('aria-pressed') === 'true') === struck) button.click();
        });
        await plain.page.waitForTimeout(60);
      }
      assert.equal(await holds.count(), 1, 'the two bolts hold');
      if (output) await plain.page.screenshot({ path: join(output, 'nuit-5-verrous.png') });
    }
    await plain.page.close();

    // For the others they never stand still behind the glass, and the room shakes when they strike.
    const alive = await night({}, phone, true);
    await alive.page.waitForFunction(() => document.querySelector('.room-painting .kitchen-door-watch')?.hidden === false, null, { timeout: 15000 });
    const struck = await atDoor(alive.page);
    await alive.page.waitForTimeout(400);
    assert.match(struck.pane, /[1-9]/);
    assert.notEqual((await atDoor(alive.page)).pane, struck.pane, 'they move behind the glass');
    if (output) await alive.page.screenshot({ path: join(output, 'nuit-5-vitre-' + tag + '.png') });
    await alive.page.close();

    for (const [name, flags, picture, says] of UNFINISHED) {
      const left = await night(flags, phone);
      assert.equal(await left.panel.getByRole('button', { name: /lance/ }).count(), 0, name);
      await left.panel.locator('.room-painting img').evaluate(image => image.decode());
      assert.match(await left.panel.locator('.room-painting img').getAttribute('src'), picture, name);
      // Under the hand the door and the stove light up round what stands before them: the bottle, its hose, the rod.
      const lights = (thing, x, y) => left.panel.locator('.room-shape').nth(thing).evaluate((path, at) => path.isPointInFill(new DOMPoint(...at)), [x * 1280 / 540, y]);
      assert.deepEqual([await lights(0, 76, 20), await lights(1, 80, 56)], [true, true], name + ': the door and the stove light up');
      const before = name === 'pulled' ? [] : [['the bottle', 83, 35], ['its foot', 81.5, 46.3], ['its hose', 87.6, 35]];
      if (name !== 'pulled' && name !== 'bottle') before.push(['the rod', 78, 47.6]);
      for (const [what, ...at] of before) for (const thing of [0, 1]) assert.equal(await lights(thing, ...at), false, name + ': the light runs over ' + what);
      await left.panel.getByRole('button', { name: 'Regarder la gazinière' }).press('Enter');
      assert.match(await left.panel.locator('.lived-note').innerText(), says, name);
      await left.panel.getByText('Vue d’ensemble').click();
      if (output) await left.page.screenshot({ path: join(output, 'nuit-5-en-plan-' + name + '-' + tag + '.png') });
      await left.page.close();
    }
    // Prepared by day: the kitchen has lost its stove, and the page keeps its title until he is out on the porch.
    const { page, panel } = await night(READY, phone);
    assert.equal(await panel.locator('h2').textContent(), 'On pousse à la porte');
    await panel.locator('.room-painting img').evaluate(image => image.decode());
    assert.match(await panel.locator('.room-painting img').getAttribute('src'), /night-empty/);
    if (output) await page.screenshot({ path: join(output, 'nuit-5-porte-' + tag + '.png') });
    await panel.getByRole('button', { name: 'Regarder la place de la gazinière' }).press('Enter');
    assert.match(await panel.locator('.lived-note').innerText(), /Un rectangle clair au mur.*huit flambées, pas neuf/);
    await panel.getByText('Vue d’ensemble').click();
    // A paused word first: what he holds, and that the door shuts by itself.
    await panel.getByRole('button', { name: 'Sortir sur le perron avec la lance' }).click();
    assert.equal(await panel.locator('h2').textContent(), 'Sur le perron');
    assert.equal(await flag(page, 'stoveCarried'), 0);
    await panel.getByRole('button', { name: 'Ouvrir le gaz' }).click();
    assert.equal(await panel.locator('h2').textContent(), 'Ce soir, on mange froid');
    // Her word stays a second: it is read as the bottle appears.
    const spat = await page.waitForFunction(() => /Bouteille\s: 8\/8/.test(document.querySelector('.epic-night .lived-note')?.textContent ?? '')
      && document.querySelector('.epic-night .stove-behind')?.textContent);
    assert.equal(await flag(page, 'stoveCarried'), 5);
    // The stove spits by itself as the gas opens: the doorstep is cleared, the bottle is not counted down, the flame has been used.
    assert.equal(await flag(page, 'stoveFired'), 1);
    assert.equal(await flag(page, 'found.stoveOut'), 1);
    assert.equal(await page.evaluate(() => window.__app.scene.sim.threat('portail').atDoor), 0);
    assert.match(await spat.jsonValue(), /elle crache toute seule/);
    const yard = panel.locator('canvas.porch-yard');
    // Out of the door the picture keeps the width it had in the kitchen.
    if (!phone) assert.deepEqual(await yard.evaluate(n => { const { left, right } = n.getBoundingClientRect(); return [Math.round(left), Math.round(innerWidth - right)]; }), [0, 0], 'black beside the porch');
    // No burst leaves the lance while the spit is still in the air: press until one does.
    for (let presses = 0; presses < 20 && !/Bouteille\s: 7\/8/.test(await panel.locator('.lived-note').innerText()); presses++) {
      await yard.press('Space');
      await page.waitForTimeout(200);
    }
    assert.match(await panel.locator('.lived-note').innerText(), /Bouteille\s: 7\/8/);
    if (output) await page.screenshot({ path: join(output, 'nuit-5-perron-' + tag + '.png') });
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
    if (output) await page.screenshot({ path: join(output, 'nuit-5-cle-' + tag + '.png') });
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
      const moving = quick && !phone;
      const { page, panel } = await night(READY, phone, moving);
      await panel.getByRole('button', { name: 'Sortir sur le perron avec la lance' }).click();
      await panel.getByRole('button', { name: 'Ouvrir le gaz' }).click();
      await page.waitForFunction(() => /Bouteille\s: 8\/8/.test(document.querySelector('.epic-night .lived-note')?.textContent ?? ''));
      await page.waitForTimeout(1400);
      await page.evaluate(async () => {
        const { ENTRIES } = await import('/src/core/map.ts');
        const { sim } = window.__app.scene;
        const walker = sim.enemies.find(e => e.alive && !e.def.boss);
        walker.x = ENTRIES.portail.x + .5; walker.y = ENTRIES.portail.y + 1.2; walker.target = 'portail';
      });
      await panel.locator('.stove-behind').filter({ hasText: 'Trop près\u00a0!' }).waitFor();
      if (output && quick) await page.screenshot({ path: join(output, 'nuit-5-fuite-' + tag + '.png') });
      // No page in between: the key scene is there within the second, with no window to climb through.
      await panel.locator('.stove-grip').waitFor({ timeout: 1500 });
      assert.equal(await panel.locator('h2').textContent(), 'La porte a claqué');
      assert.equal(await panel.getByRole('button', { name: /Passer par la fenêtre/ }).count(), 0);
      assert.match(await panel.locator('.stove-behind').innerText(), /Il est sur toi\./);
      if (output && quick) await page.screenshot({ path: join(output, 'nuit-5-cle-pressee-' + tag + '.png') });
      if (moving) {
        // What he says with the lock turned is at its place over the desk from the first picture, the door still leaving behind it.
        const tops = await page.evaluate(() => new Promise(done => {
          const seen = [];
          let left = 60;
          const look = () => {
            if (document.querySelector('.stove-keyhole')?.dataset.aligned === 'true') document.querySelector('.stove-catch')?.click();
            const line = document.querySelector('#stage > #subtitle.on');
            if (line) { seen.push(Math.round(line.getBoundingClientRect().top)); left -= 1; }
            if (left) requestAnimationFrame(look);
            else done(seen);
          };
          look();
        }));
        assert.ok(tops.every(top => top === tops.at(-1)), `the line jumps: ${tops.join(' ')}`);
        assert.equal(await panel.count(), 0);
      } else if (quick) {
        for (let tries = 0; tries < 60 && await panel.count(); tries++) { await page.keyboard.press('Space'); await page.waitForTimeout(110); }
        assert.equal(await panel.count(), 0);
        assert.equal(await page.evaluate(() => window.__app.scene.sim.outcome), 'ongoing');
      } else {
        // Left alone, the bar runs out and the night is lost on the porch.
        await page.waitForFunction(() => window.__app.state?.phase === 'lost', null, { timeout: 30000 });
        assert.equal(await page.evaluate(() => window.__app.state.lastNight?.caughtOnPorch), true);
        // He was not in the house: no scene at his desk between the night and the words that say where he fell.
        await page.waitForFunction(() => !['NightScene', undefined].includes(window.__app.scene?.constructor?.name), null, { timeout: 15000 });
        assert.equal(await page.evaluate(() => window.__app.scene.constructor.name), 'EndScene');
        await page.getByText(/Ils t’ont eu sur le perron/).waitFor({ timeout: 5000 });
      }
      await page.close();
    }
    console.log('Night 5', tag, 'passed');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
