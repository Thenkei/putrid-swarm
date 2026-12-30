// The herd on the road, seen in a browser: its hooves beside the dawn reports of days 2 and 4, the line on the map
// at the hours it cuts the road, the crossing at each end of the day (what is written, what Hugo says, which way the
// herd runs), the hoof line of the « Cette nuit » card, and the oak leaf recognised on night 3.
//   node --import tsx tools/herd-check.mjs [screenshot-directory] [only,…]
// Starts its own dev server on PS_PORT (5208 by default) and stops it when done.
// Steps: dawn2, map, road, tonight, dawn4, night (all by default; the night takes a minute or two).
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
import { launch } from './browser.mjs';
import { marksClear, pickUp, putBack } from './dawn-things.mjs';
import { newGame } from '../src/core/game.ts';
import { layout } from '../tests/operator.ts';

const output = process.argv[2];
const only = process.argv[3]?.split(',');
const wants = step => !only || only.includes(step);
if (output) await mkdir(output, { recursive: true });
const port = Number(process.env.PS_PORT ?? 5208);
const server = await createServer({ server: { host: '127.0.0.1', port, strictPort: true, watch: null, hmr: false }, logLevel: 'error' });
await server.listen();
const browser = await launch();
const errors = [];

const report = night => ({
  night, survived: true, kills: { shambler: 12 }, breaches: 0, houseDamage: 0, devicesBroken: 0,
  barricadeDamage: { portail: 4, grange: 0, arriere: 0, verger: 0 }, triggers: 3, autoTriggers: 5,
  bossDefeated: null, durationSeconds: 90, cameraLost: null, traps: {},
});
const base = { ...newGame(54), orchard: 'spared' };
const dawn = (night, flags = {}) => ({ ...base, day: night, phase: 'morning', hoursLeft: 0, lastNight: report(night), flags });
const day = (n, hoursLeft, flags = {}) => ({ ...base, day: n, phase: 'day', where: 'home', hoursLeft, flags });
const WATCHED = { 'road:crossing': 1, 'herd:watched': 1 };

async function open(state, phone, motion = false) {
  const page = await browser.newPage({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 720 }, hasTouch: phone, isMobile: phone, locale: 'fr-FR', reducedMotion: motion ? 'no-preference' : 'reduce' });
  page.setDefaultTimeout(12000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(s => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [k, v] of Object.entries({ warned: '1', coach: '1', sound: 'off', lang: 'fr', 'save.v1': JSON.stringify(s) })) localStorage.setItem('putrid-swarm.' + k, v);
  }, state);
  // The first page has the whole game made for it by a server that has just started.
  await page.goto(server.resolvedUrls.local[0], { timeout: 90000 });
  if (phone) await page.locator('.gate button').tap();
  await page.getByRole('button', { name: /^(▶ )?Continuer$/ }).click();
  await page.waitForTimeout(900);
  return page;
}
const shot = async (page, name) => { if (output) await page.screenshot({ path: join(output, 'herd-' + name + '.png') }); };
const saved = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags[k] ?? 0, key);
const side = phone => (phone ? 'mobile' : 'bureau');
const subtitle = page => page.locator('#subtitle.on');
/** From the yard to the card of a trip on the village map. */
async function plan(page, place) {
  if (!(await page.locator('[data-pin]').count())) await page.getByRole('button', { name: /Prendre le break/ }).click();
  await page.locator(`[data-pin="${place}"]`).click();
  return page.locator('.map-card');
}
/** Passes the ride over, and whoever stops the car before the herd does. */
async function ride(page) {
  for (let i = 0; i < 80 && !await page.locator('.crossing-card').count(); i++) {
    for (const name of [/Passer le trajet/i, 'Continuer sans s’arrêter']) await page.getByRole('button', { name }).first().click({ timeout: 250 }).catch(() => {});
    await page.waitForTimeout(100);
  }
}
/** Leaves for `place` and waits for the herd. */
async function drive(page, place) {
  await plan(page, place);
  await page.getByRole('button', { name: 'Y aller', exact: true }).click();
  await ride(page);
  await page.locator('.crossing-card').waitFor({ state: 'attached' });
}
const HOOVES = 'Traces fraîches sur la route\u00a0: des sabots.';

try {
  for (const phone of [false]) {
    if (wants('dawn2')) {
      // Dawn of day 2: the bread bag and the hooves, the only two things found that morning.
      const page = await open(dawn(1), phone);
      const sheets = page.locator('.morning-mail > details');
      assert.deepEqual(await sheets.locator('summary').allInnerTexts(), ['À la porte de la remise', 'Sur le chemin']);
      await marksClear(page);
      // The hooves lie on the lane.
      assert.equal(await sheets.nth(1).getAttribute('data-place'), 'lane');
      assert.equal(await saved(page, 'epic.found.hoofTracks'), 0);
      assert.match(await (await pickUp(page, sheets.nth(1))).innerText(), /Des sabots dans la boue du chemin, par dizaines\..*ont séché depuis hier soir\..*encore pleins d’eau\. Pas un ne tourne vers le portail\./s);
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.found.hoofTracks'] === 1);
      await shot(page, 'aube-2-sabots-' + side(phone));
      await putBack(page);
      await pickUp(page, sheets.nth(0));
      await putBack(page);
      await marksClear(page);
      await shot(page, 'aube-2-deux-lus-' + side(phone));
      // The report's own button is still reachable once both have been picked up, and the notebook keeps what was read.
      await page.getByRole('button', { name: 'Commencer le jour 2', exact: true }).click();
      await page.locator('.topbar').waitFor();
      await page.getByRole('button', { name: /Carnet/ }).first().click();
      const home = await page.locator('.field-notebook [data-topic="home"]').allInnerTexts();
      assert.ok(home.some(text => /Secs vers la route, pleins d’eau vers le bois\. Aucun vers mon portail\./.test(text)), JSON.stringify(home));
      await shot(page, 'carnet-jour-2-' + side(phone));
      await page.close();
      console.log('dawn of day 2', side(phone), 'ok');
    }

    if (wants('map')) {
      // 7:00 on day 2: the line is on the trips the herd cuts, never on the garage or the shed.
      const early = await open(day(2, 12), phone);
      assert.match(await (await plan(early, 'grocery')).innerText(), new RegExp(HOOVES));
      await shot(early, 'carte-7h-epicerie-' + side(phone));
      assert.match(await (await plan(early, 'hardware')).innerText(), new RegExp(HOOVES));
      for (const place of ['garage', 'shed']) assert.doesNotMatch(await (await plan(early, place)).innerText(), /sabots/);
      await shot(early, 'carte-7h-garage-' + side(phone));
      await early.close();
      // 9:15: the road is clear and the card says nothing. 16:00: it is back. The herd passed: gone for good.
      for (const [hoursLeft, flags, shown] of [[9.75, {}, false], [3, {}, true], [3, { 'road:crossing': 1 }, false], [12, WATCHED, false]]) {
        const page = await open(day(2, hoursLeft, flags), phone);
        const text = await (await plan(page, 'grocery')).innerText();
        assert.equal(text.includes(HOOVES), shown, hoursLeft + ' h left, ' + JSON.stringify(flags) + ': ' + text);
        if (hoursLeft === 3 && shown) await shot(page, 'carte-16h-epicerie-' + side(phone));
        await page.close();
      }
      // Day 1 has no herd at all.
      const first = await open(day(1, 12), phone);
      assert.doesNotMatch(await (await plan(first, 'hardware')).innerText(), /sabots/);
      await first.close();
      console.log('map', side(phone), 'ok');
    }

    if (wants('road')) {
      // The morning: they are going home, these are the last. Hugo says his line, once.
      const page = await open(day(2, 12), phone);
      await drive(page, 'grocery');
      const card = page.locator('.crossing-card');
      await card.locator('h1').waitFor();
      assert.match(await card.locator('p').innerText(), /^Le jour se lève et ils rentrent au bois\. Un cerf a traversé, une feuille de chêne piquée sur un andouiller\. Derrière la haie, les derniers attendent leur tour\.$/);
      assert.match(await card.locator('[data-route="wait"]').innerText(), /Les regarder passer, puis continuer vers (le |la |l’)\S.* · \+30 min/);
      assert.doesNotMatch(await card.locator('[data-route="wait"]').innerText(), /d’attente/);
      // At 7:00 Gérard is at his bench: the farm track carries no good news.
      assert.equal(await card.locator('.crossing-workshop').count(), 0);
      await subtitle(page).waitFor();
      assert.equal(await subtitle(page).innerText(), 'Des cerfs sur la route. Jusque-là, rien d’anormal.');
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['herd:roadLine'] === 1);
      // His line sits above the card, clear of the sentence and of the three ways out.
      const [said, read] = await Promise.all([subtitle(page).boundingBox(), card.boundingBox()]);
      assert.ok(said.y + said.height <= read.y + 1, 'the subtitle is above the card: ' + JSON.stringify([said, read]));
      await page.waitForTimeout(900);
      await shot(page, 'route-matin-' + side(phone));
      // Turning back teaches nothing and leaves the herd on the road: the map still says so, and Hugo does not repeat himself.
      await page.getByRole('button', { name: 'Faire demi-tour vers le refuge', exact: true }).click();
      await page.locator('[data-pin="grocery"]').waitFor();
      assert.equal(await saved(page, 'road:crossing'), 0);
      assert.match(await (await plan(page, 'grocery')).innerText(), new RegExp(HOOVES));
      await page.waitForTimeout(5500);
      await drive(page, 'grocery');
      await card.locator('h1').waitFor();
      await page.waitForTimeout(700);
      assert.equal(await subtitle(page).count(), 0);
      // Waiting is watching: the trip is written at the press, and the story leaves the picture to the herd. Without
      // motion it stands there, then the road is clear, and only then does the place come.
      await card.locator('[data-route="wait"]').click();
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['herd:watched'] === 1);
      assert.equal(await saved(page, 'road:crossing'), 1);
      await page.locator('.crossing-watch').waitFor({ state: 'attached' });
      assert.equal(await page.locator('.crossing-card, .crossing-back, .crossing-chevrons').count(), 0);
      await shot(page, 'attente-immobile-' + side(phone));
      await page.locator('.place-hud').waitFor({ state: 'attached' });
      await page.close();

      // The farm track passes the herd without him.
      const track = await open(day(2, 12), phone);
      await drive(track, 'grocery');
      await track.locator('.crossing-card [data-route="garage"]').click();
      await track.waitForFunction(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['road:crossing'] === 1);
      assert.equal(await saved(track, 'herd:watched'), 0);
      await track.close();

      // The evening: they are coming out, these are the first, and Gérard is on the road.
      const late = await open(day(2, 3), phone);
      await drive(late, 'grocery');
      const dusk = late.locator('.crossing-card');
      await dusk.locator('h1').waitFor();
      assert.match(await dusk.locator('p').innerText(), /^Le jour baisse et ils sortent du bois\. Le premier cerf a traversé, une feuille de chêne piquée sur un andouiller\. Derrière la haie, tous les autres\.$/);
      assert.equal(await dusk.locator('.crossing-workshop').innerText(), 'Gérard est sur la route. L’atelier est ouvert.');
      // The card and its three ways out fit the screen.
      const box = await dusk.boundingBox(), view = late.viewportSize();
      assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= view.width + 1 && box.y + box.height <= view.height + 1, 'the card is on screen: ' + JSON.stringify(box));
      const [line, sentence] = await Promise.all([subtitle(late).boundingBox(), dusk.boundingBox()]);
      assert.ok(line.y + line.height <= sentence.y + 1, 'the subtitle is above the card: ' + JSON.stringify([line, sentence]));
      await late.waitForTimeout(900);
      await shot(late, 'route-soir-' + side(phone));
      await late.close();

      // After the night the jumpers first come, the line would be false: the road is silent, as it used to be.
      const after = await open(day(4, 12), phone);
      await drive(after, 'grocery');
      await after.locator('.crossing-card h1').waitFor();
      await after.waitForTimeout(700);
      assert.equal(await subtitle(after).count(), 0);
      await after.close();

      if (!phone) {
        // In motion: the herd runs right, to the woods, in the morning; left, out of them, in the evening.
        for (const [name, hoursLeft] of [['matin', 12], ['soir', 3]]) {
          const moving = await open(day(2, hoursLeft), false, true);
          await plan(moving, 'grocery');
          await moving.getByRole('button', { name: 'Y aller', exact: true }).click();
          await ride(moving);
          await moving.waitForFunction(() => document.querySelector('.crossing-card') !== null);
          await moving.waitForTimeout(2350);
          await shot(moving, 'route-galop-' + name);
          await moving.waitForTimeout(700);
          await shot(moving, 'route-galop-' + name + '-2');
          // Whoever waits sees the others go by. Every deer is drawn from the one sheet: where, how tall and when.
          await moving.locator('.crossing-route[data-route="wait"]').waitFor();
          await moving.evaluate(() => {
            const { ctx } = window.__app, draw = ctx.drawImage;
            window.__herd = [];
            ctx.drawImage = function (image, ...at) {
              if (at.length === 8 && at[2] === 304 && at[3] === 236) window.__herd.push([performance.now(), Math.round(at[7]), this.getTransform().e]);
              return draw.call(this, image, ...at);
            };
          });
          const pressed = await moving.evaluate(() => { document.querySelector('.crossing-route[data-route="wait"]').click(); return performance.now(); });
          if (name === 'soir') {
            // Cut short: the place comes at a press, and they run on until the picture is dark.
            await moving.waitForTimeout(1200);
            await shot(moving, 'attente-' + name);
            await moving.keyboard.press('Space');
          } else {
            await moving.waitForTimeout(2300);
            await shot(moving, 'attente-' + name);
          }
          await moving.locator('.place-hud').waitFor({ state: 'attached' });
          const [herd, came] = await moving.evaluate(() => [window.__herd, performance.now()]);
          const seen = herd.filter(([at]) => at > pressed), seconds = (came - pressed) / 1000;
          if (name === 'matin') {
            assert.ok(new Set(seen.map(([, tall]) => tall)).size >= 5, 'five more go by: ' + new Set(seen.map(([, tall]) => tall)).size);
            assert.ok(seconds > 3.5 && seconds < 9, 'the wait lasts their passing: ' + seconds.toFixed(1) + ' s');
          } else assert.ok(seconds < 4, 'and no longer than one likes: ' + seconds.toFixed(1) + ' s');
          // The picture goes dark on animals that run: none is drawn twice running in the same place for longer than a cel.
          const last = new Map();
          let held = 0;
          for (const [at, tall, x] of seen) {
            const was = last.get(tall);
            if (was?.x === x) held = Math.max(held, at - was.since);
            else last.set(tall, { x, since: at });
          }
          assert.ok(held < 160, 'a deer froze for ' + held.toFixed(0) + ' ms');
          await moving.close();
        }
      }
      console.log('road', side(phone), 'ok');
    }

    if (wants('tonight')) {
      // The evening of day 2, having watched: he can read their tracks, and there are none.
      const two = await open(day(2, 6, WATCHED), phone);
      const card = two.locator('.panel.tonight');
      assert.match(await card.innerText(), /Traces fraîches · .+\s*Parmi elles, pas un sabot\./);
      await shot(two, 'cette-nuit-jour-2-' + side(phone));
      await two.close();
      // Day 3: the same line names the doors. It is the announcement of night 3.
      const three = await open(day(3, 6, WATCHED), phone);
      assert.match(await three.locator('.panel.tonight').innerText(), /Traces fraîches · .+\s*Parmi elles, des sabots\u00a0: côté Verger, Arrière\./);
      await shot(three, 'cette-nuit-jour-3-' + side(phone));
      await three.close();
      // Day 5, the baker's round door by door on the same card: the hoof line gives one piece of it, and the card still fits.
      const five = await open({ ...day(5, 6, WATCHED), shed: 'freed', intel: ['tonight'] }, phone);
      const busy = five.locator('.panel.tonight');
      assert.match(await busy.innerText(), /Parmi elles, des sabots\u00a0: côté Verger\./);
      assert.ok(await busy.evaluate(el => el.scrollHeight <= el.clientHeight + 1), 'no clipped warnings');
      const report = busy.locator('.evening-report summary');
      await report.press('Enter');
      await busy.locator('.held-sheet[open]').waitFor();
      assert.equal(await busy.locator('.brief-row:visible').count(), 4);
      await shot(five, 'tournee-jour-5-' + side(phone));
      await five.keyboard.press('Escape');
      await busy.locator('.held-sheet').waitFor({ state: 'hidden' });
      await five.waitForFunction(() => document.activeElement?.matches('.evening-report summary'));
      const [doors, panel, car] = await Promise.all(['.door-chips', '.panel.tonight', '.day-actions .btn-primary'].map(sel => five.locator(sel).first().boundingBox()));
      assert.ok(panel.y >= doors.y + doors.height - 1, 'the card sits under the doors: ' + JSON.stringify([doors, panel]));
      assert.ok(car.y >= panel.y + panel.height - 1, 'and above the buttons: ' + JSON.stringify([panel, car]));
      await shot(five, 'cette-nuit-jour-5-' + side(phone));
      await five.close();
      // Passed by the farm track, or never met: no hoof line at all.
      for (const flags of [{ 'road:crossing': 1 }, {}]) {
        const page = await open(day(3, 6, flags), phone);
        assert.doesNotMatch(await page.locator('.panel.tonight').innerText(), /sabot/);
        await page.close();
      }
      console.log('tonight', side(phone), 'ok');
    }

    if (wants('dawn4')) {
      // Dawn of day 4: the hooves have turned in, for every player. Beside her note, the three bags and the window across the street.
      const page = await open(dawn(3, { 'epic.gardenNight': 3, 'epic.neighbor': 1 }), phone);
      const sheets = page.locator('.morning-mail > details');
      // The dawn plays first: its report and the things of the night come at the end of it.
      await sheets.nth(3).waitFor();
      assert.deepEqual(await sheets.locator('summary').allInnerTexts(), ['Dans la boîte aux lettres', 'À la porte de la remise', 'Sur le chemin', 'La fenêtre d’en face']);
      await marksClear(page);
      await shot(page, 'aube-4-ferme-' + side(phone));
      assert.match(await (await pickUp(page, sheets.nth(2))).innerText(), /Cette nuit, les sabots ont quitté le chemin\. Au pied de la clôture, pas une empreinte\u00a0: ils ne se sont pas arrêtés pour la passer\. De l’autre côté, des trous profonds comme le poing\. Sur le clou du piquet, une feuille de chêne\./);
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.found.hoofTurned'] === 1);
      await shot(page, 'aube-4-sabots-' + side(phone));
      await putBack(page);
      // All four picked up, in no order: none hides another, and the day can still be started.
      for (const index of [3, 0, 1]) { await pickUp(page, sheets.nth(index)); await putBack(page); }
      await marksClear(page);
      await shot(page, 'aube-4-quatre-lus-' + side(phone));
      await page.getByRole('button', { name: 'Commencer le jour 4', exact: true }).click();
      await page.locator('.topbar').waitFor();
      await page.close();
      console.log('dawn of day 4', side(phone), 'ok');
    }
  }

  if (wants('night')) {
    // Night 3, the herd passed on the road: in the breath after the wave the jumpers first come in, Hugo knows the oak leaf.
    // A yard well ahead of its day, so that nobody is at a door when the wave is spent: the line waits for a breath at the desk.
    const page = await open({ ...layout(base, 6), day: 3, phase: 'day', where: 'home', hoursLeft: 0, flags: { 'road:crossing': 1 } }, false);
    await page.getByRole('button', { name: 'Attendre la nuit', exact: true }).click();
    await page.getByRole('button', { name: 'Prendre le poste', exact: true }).click();
    const line = page.locator('#subtitle.on', { hasText: 'La feuille de chêne. Ceux de la route. Rien d’anormal, j’avais dit.' });
    let fast = false;
    const recognised = () => page.evaluate(() => window.__app.state?.flags['herd:recognised'] === 1);
    for (let i = 0; i < 2400 && !(await recognised()); i++) {
      // The night stops for the garage photograph and for the neighbour across the street: put each away and go on.
      let stopped = false;
      for (const name of ['Reprendre la veille', 'Suite', 'Fermer le volet', 'Fermer pour la nuit']) {
        const button = page.getByRole('button', { name, exact: true });
        if (await button.count()) { stopped = true; await button.first().click({ timeout: 1000 }).catch(() => {}); }
      }
      const turn = page.locator('.night-beat button').first();
      if (await turn.count()) { stopped = true; await turn.click({ timeout: 1000 }).catch(() => {}); }
      // Development only: the simulation runs eight times faster between two stops.
      if (!stopped && !fast && !(await page.locator('.epic-night').count())) { await page.keyboard.press('F4'); fast = true; }
      if (await page.evaluate(() => window.__app.state?.phase !== 'night' && window.__app.state?.phase !== 'day')) break;
      await page.waitForTimeout(100);
    }
    await shot(page, 'nuit-3-feuille-de-chene');
    assert.equal(await recognised(), true, 'Hugo knew the herd, phase ' + await page.evaluate(() => window.__app.state?.phase));
    // Said with its subtitle, which is still up.
    assert.equal(await line.count(), 1, 'the line is on screen');
    console.log('night 3 ok');
    await page.close();
  }
  assert.deepEqual(errors, []);
  console.log('All good.');
} finally {
  await browser.close();
  await server.close();
}
