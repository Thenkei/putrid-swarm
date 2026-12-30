// The registered letter of night 5, seen in a browser: the back of the delivery slip and the wrong turn of
// signing it (days 4 and 5), the line recalled when la Factrice comes in, the trap keys during her six seconds,
// and the letter's three mornings (to open, still shut, refused).
//   node --import tsx tools/registered-letter-check.mjs [screenshot-directory] [only,…]
// Starts its own dev server on PS_PORT (5208 by default) and stops it when done.
// Steps: slip, night, dawn (all by default).
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
import { launch } from './browser.mjs';
import { marksClear, pickUp, putBack } from './dawn-things.mjs';
import { BARRICADE, DEVICES } from '../src/core/data/devices.ts';
import { newGame } from '../src/core/game.ts';
import { sectorOf } from '../src/core/map.ts';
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

const report = (night, more = {}) => ({
  night, survived: true, kills: { shambler: 12 }, breaches: 0, houseDamage: 0, devicesBroken: 0,
  barricadeDamage: { portail: 4, grange: 0, arriere: 0, verger: 0 }, triggers: 3, autoTriggers: 5,
  bossDefeated: null, durationSeconds: 90, cameraLost: null, traps: {}, ...more,
});
const base = { ...newGame(54), orchard: 'spared', shed: 'freed' };
const dawn = (night, flags = {}, more = {}) => ({ ...base, day: night, phase: 'morning', hoursLeft: 0, lastNight: report(night, more), flags });
const day = (n, hoursLeft, flags = {}) => ({ ...base, day: n, phase: 'day', where: 'home', hoursLeft, flags });

async function open(state, phone) {
  const page = await browser.newPage({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 720 }, hasTouch: phone, isMobile: phone, locale: 'fr-FR', reducedMotion: 'reduce' });
  page.setDefaultTimeout(12000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(s => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [k, v] of Object.entries({ warned: '1', coach: '1', sound: 'off', lang: 'fr', 'save.v1': JSON.stringify(s) })) localStorage.setItem('putrid-swarm.' + k, v);
  }, state);
  await page.goto(server.resolvedUrls.local[0]);
  if (phone) await page.locator('.gate button').tap();
  await page.getByRole('button', { name: 'Continuer', exact: true }).click();
  await page.waitForTimeout(900);
  return page;
}
const shot = async (page, name) => { if (output) await page.screenshot({ path: join(output, 'mail-' + name + '.png') }); };
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')));
const side = phone => (phone ? 'mobile' : 'bureau');
const button = (page, name) => page.getByRole('button', { name, exact: true });
const TURN = 'Retourner l’avis';
const SIGN = 'Signer l’avis et le remettre dans la boîte · 15 min';
// The small print is on the paper; that it is the back, in small print, is told at the foot of the screen.
const BACK = /il ne se signe pas\..*frappe deux fois et attend\..*coche la case prévue et dépose le pli\..*vaut refus\u00a0; un pli refusé n’est pas représenté\..*Au dos, en petits caractères/s;
const THOUGHT = '“Vaut refus.” Faudra le dire au rondin.';

/** The open slip lies whole inside the screen, every button of it within reach. */
async function slipOnScreen(page) {
  const view = page.viewportSize();
  const boxes = await page.locator('.delivery-slip, .delivery-slip button').evaluateAll(nodes => nodes.map(n => { const r = n.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
  for (const [l, t, r, b] of boxes) assert.ok(l >= -1 && t >= -1 && r <= view.width + 1 && b <= view.height + 1 && b > t, 'on screen: ' + [l, t, r, b]);
}
async function openBox(page) {
  await page.locator('.mailbox-read').focus();
  await page.keyboard.press('Enter');
  // The paper comes to the hand on the box's own toggle, a moment after the key: wait for it instead of reading at once.
  await page.waitForFunction(() => document.querySelector('.delivery-slip')?.hidden === false, null, { timeout: 5000 });
}

try {
  for (const phone of [false, true]) {
    if (wants('slip')) {
      // Day 5: the slip is still in the box, dried. Its front says « tu », like what is under it.
      const page = await open(day(5, 12), phone);
      assert.equal(await page.locator('.mailbox-read').evaluate(n => n.hidden), false);
      await openBox(page);
      const slip = page.locator('.delivery-slip');
      // On the paper: its heading and what she wrote. At the foot of the screen: that it has dried, and what the rain left.
      assert.match(await slip.innerText(), /Avis de passage.*Tournée B, arrêt 13 et dernier.*L’avis a séché dans la boîte\. Son “demain” est devenu ce soir\..*Le tien est encore lisible\./si);
      assert.doesNotMatch(await slip.innerText(), /vôtre|vous/i);
      assert.equal(await button(page, SIGN).isEnabled(), true);
      await shot(page, 'jour-5-recto-' + side(phone));
      await slipOnScreen(page);

      // Turned over: the small print, Hugo's thought the first time, a note in the notebook, no daylight spent.
      await button(page, TURN).click();
      assert.match(await slip.innerText(), BACK);
      assert.ok((await slip.innerText()).includes(THOUGHT));
      assert.equal(await button(page, SIGN).count(), 0);
      let save = await saved(page);
      assert.equal(save.flags['epic.found.slipBack'], 1);
      assert.equal(save.hoursLeft, 12);
      await shot(page, 'jour-5-verso-' + side(phone));
      await slipOnScreen(page);
      // A second reading has the print and not the thought.
      await button(page, TURN).click();
      assert.match(await slip.innerText(), /Le tien est encore lisible/);
      await button(page, TURN).click();
      assert.match(await slip.innerText(), BACK);
      assert.ok(!(await slip.innerText()).includes(THOUGHT));
      await button(page, TURN).click();

      // The lines at the foot are the same two gestures, for the pointer: the keys and a screen reader have the paper's own.
      const acts = slip.locator('.paper-acts button');
      assert.deepEqual(await acts.allInnerTexts(), [TURN, SIGN]);
      assert.deepEqual(await acts.evaluateAll(lines => lines.map(line => [line.tabIndex, !!line.closest('[aria-hidden=true]')])), [[-1, true], [-1, true]]);
      await acts.nth(0).click();
      assert.match(await slip.innerText(), BACK);
      assert.deepEqual(await acts.allInnerTexts(), [TURN]);
      await acts.nth(0).click();

      // The wrong turn: a quarter of an hour, the slip turns itself over and says why.
      await acts.nth(1).click();
      save = await saved(page);
      assert.equal(save.hoursLeft, 11.75);
      assert.equal(save.flags['epic.slipSigned'], 1);
      assert.match(await slip.innerText(), /Tu signes, tu dates, tu remets l’avis dans la boîte\. Du travail propre\. C’était écrit au dos\u00a0: il ne se signe pas\..*avec son stylo à elle\./s);
      assert.match(await slip.innerText(), BACK);
      assert.match(await page.locator('.topbar').innerText(), /11 h 45/i);
      await shot(page, 'jour-5-signe-' + side(phone));
      await slipOnScreen(page);
      // Back on its front the slip keeps the signature, and the button is gone for good.
      await button(page, TURN).click();
      assert.match(await slip.innerText(), /Ta signature est sur l’avis\. Elle ne sert à rien\. Elle est très lisible\./);
      assert.equal(await button(page, SIGN).count(), 0);
      await shot(page, 'jour-5-signature-' + side(phone));
      await button(page, 'Ranger l’avis').click();
      assert.equal(await slip.evaluate(n => n.hidden), true);
      assert.equal(await page.locator('.mailbox-read').evaluate(n => n.hidden), false);
      await openBox(page);
      // Put back and taken out again at once, as fast as a key allows: the slip stays in the hand. (Its closing
      // is told a moment late, and that late word used to put away the slip taken out in between.)
      for (let again = 0; again < 3; again++) {
        await button(page, 'Ranger l’avis').click();
        await openBox(page);
        await page.waitForTimeout(120);
        assert.equal(await slip.evaluate(n => n.hidden), false, 'the slip taken out again stays held');
      }
      assert.match(await slip.innerText(), /Ta signature est sur l’avis/);
      assert.equal(await button(page, SIGN).count(), 0);
      await page.close();

      // Signed without ever reading the back: the wrong turn delivers the clue, thought included.
      const blind = await open(day(4, 7, { 'epic.found.wifeNote': 1 }), phone);
      await openBox(blind);
      assert.doesNotMatch(await blind.locator('.delivery-slip').innerText(), /a séché/);
      await button(blind, SIGN).click();
      const text = await blind.locator('.delivery-slip').innerText();
      assert.match(text, /Tu signes, tu dates/);
      assert.match(text, BACK);
      assert.ok(text.includes(THOUGHT));
      assert.equal((await saved(blind)).flags['epic.found.slipBack'], 1);
      await shot(blind, 'jour-4-signe-sans-lire-' + side(phone));
      await slipOnScreen(blind);
      await blind.close();

      // Day 4 at noon, her note unread: both papers come out. Her note is held up first; put back, the slip is open under it and turns.
      const both = await open(day(4, 7), phone);
      await openBox(both);
      assert.equal(await both.locator('.wife-note').evaluate(n => n.open), true);
      await both.locator('.wife-note dialog.held-sheet').waitFor();
      assert.match(await both.locator('.wife-note dialog.held-sheet').innerText(), /dernier arrêt de sa tournée/);
      await putBack(both);
      await both.waitForFunction(() => !document.querySelector('.wife-note'));
      await button(both, TURN).click();
      assert.match(await both.locator('.delivery-slip').innerText(), BACK);
      await shot(both, 'jour-4-deux-papiers-verso-' + side(phone));
      await both.close();

      // The notebook keeps the back under her name, and nothing of it for whoever never turned the slip.
      for (const turned of [true, false]) {
        const book = await open(day(5, 9, turned ? { 'epic.found.slipBack': 1 } : {}), phone);
        await book.getByRole('button', { name: /Carnet/ }).first().click();
        const hers = await book.locator('.field-notebook [data-topic="mail"]').allInnerTexts();
        assert.equal(hers.some(words => /Un rondin, c’est un geste\. Un klaxon, non\./.test(words)), turned, JSON.stringify(hers));
        if (turned) await shot(book, 'carnet-dos-' + side(phone));
        await book.close();
      }

      // Less than a quarter of an hour left: the button says its cost and cannot be pressed.
      const late = await open(day(5, 0.1), phone);
      await openBox(late);
      assert.equal(await button(late, SIGN).isDisabled(), true);
      await late.close();
      // The day after her night the box is empty.
      const after = await open(day(6, 12), phone);
      assert.equal(await after.locator('.mailbox-read').count(), 0);
      await after.close();
      console.log('slip', side(phone), 'ok');
    }

    if (wants('night')) {
      // Night 5 with the gate cleared and, at it: the automatic stakes she stands on, a log beside the door,
      // stakes three cells down the lane, a horn and a barrier. Doors reinforced so nobody gets in before she comes.
      const start = layout(newGame(42), 5);
      let next = start.yard.nextDeviceId;
      const gate = [['spikes', 10, 14], ['log', 9, 15], ['spikes', 10, 17], ['horn', 11, 17], ['barrier', 10, 16]]
        .map(([type, x, y]) => ({ id: next++, type, facing: 0, x, y, hp: DEVICES[type].maxHp, broken: false }));
      const strong = { level: 1, hp: BARRICADE.maxHp[1] };
      const yard = { ...start.yard, nextDeviceId: next, barricades: { portail: strong, grange: strong, arriere: strong, verger: strong },
        devices: [...start.yard.devices.filter(d => sectorOf(d.x, d.y) !== 'portail'), ...gate] };
      const evening = { ...start, yard, day: 5, phase: 'day', where: 'home', hoursLeft: 0, orchard: 'spared', shed: 'freed',
        flags: { ...start.flags, 'epic.found.slipBack': 1, 'met:mail:4': 1 } };
      for (const gesture of ['log', 'horn']) {
        const page = await open(evening, phone);
        await button(page, 'Attendre la nuit').click();
        await button(page, 'Prendre le poste').click();
        await page.waitForFunction(() => window.__app.scene.sim);
        // Fast until she comes in: the night stops on her by itself.
        await page.evaluate(() => { window.__app.scene.speed = 8; });
        await page.waitForSelector('.beat-page', { timeout: 60000 });
        await page.evaluate(() => { window.__app.scene.speed = 1; });
        const beat = page.locator('.beat-page');
        for (let turned = 0; turned < 4 && !(await beat.innerText()).includes('Un recommandé à votre nom'); turned++) await page.keyboard.press('Enter');
        // Page 2: her account, what she said at the counter on day 4, and the small print read by day.
        const account = await beat.innerText();
        assert.match(account, /Un recommandé à votre nom\. En main propre, contre signature\..*Pas au guichet\. Au portail\..*Au dos de l’avis\u00a0: “Le préposé frappe deux fois et attend\. Tout geste contre le préposé vaut refus\.”/s);
        if (gesture === 'log') await shot(page, 'nuit-5-arrivee-' + side(phone));
        for (let turned = 0; turned < 6 && await beat.isVisible(); turned++) { await page.keyboard.press('Enter'); await page.waitForTimeout(250); }
        // The night goes on; it is held still while she waits, on the gate camera, once the stakes that went off
        // under her on the way in have re-armed (until then their key counts the seconds, like any trap's).
        await page.evaluate(() => {
          const scene = window.__app.scene, sim = scene.sim, step = sim.step.bind(sim);
          sim.step = (...args) => {
            step(...args);
            const her = sim.enemies.find(e => e.type === 'mail' && e.boss?.phase === 'signature');
            if (window.heldForHer || !her) return;
            if (scene.speed > 1) scene.speed = 1;
            if (sim.manualDevicesIn('portail').every(d => d.type !== 'spikes' || d.state === 'armed') || her.boss.timer < 1.5) { window.heldForHer = true; scene.speed = 0; }
          };
          scene.speed = 8;
        });
        await page.waitForFunction(() => window.heldForHer, null, { timeout: 90000 });
        await page.evaluate(() => window.__app.scene.switchCam('portail'));
        await page.waitForTimeout(400);
        const keys = () => page.evaluate(() => {
          const scene = window.__app.scene;
          return scene.sim.manualDevicesIn('portail').map(d => {
            const key = scene.trapButtons.get(d.id);
            return { type: d.type, x: d.x, y: d.y, status: key.status.textContent, cls: key.root.className, cue: scene.deviceVisuals('portail').find(v => v.id === d.id).cue, now: scene.sim.opportunity(d.id).now };
          });
        });
        const during = await keys();
        const at = (type, y) => during.find(k => k.type === type && k.y === y);
        // The log beside the door and the stakes under her feet say what they would do; neither is lit as a cue.
        for (const key of [at('log', 15), at('spikes', 14)]) {
          assert.equal(key.status, 'Touche la Factrice', JSON.stringify(key));
          assert.ok(!/\bnow\b/.test(key.cls) && key.cue === false, JSON.stringify(key));
        }
        // The desk's own cue was calling for the log: villagers stand under it with her.
        assert.equal(at('log', 15).now, true);
        // The stakes down the lane wait for an order; the horn and the barrier read as on any night.
        assert.equal(at('spikes', 17).status, 'Attend un ordre');
        for (const key of [at('horn', 17), at('barrier', 16)]) assert.ok(!/Factrice|ordre/.test(key.status), JSON.stringify(key));
        // Every cue, including the thumbnail and alert, must leave the carrier alone.
        const calling = during.filter(k => /\bnow\b/.test(k.cls) || k.cue);
        assert.ok(calling.every(k => k.type === 'horn' || k.type === 'barrier'), JSON.stringify(calling));
        const advice = await page.evaluate(() => {
          const scene = window.__app.scene;
          const signal = scene.alertTarget?.signal;
          return { tag: scene.miniEls.get('portail').cue.textContent, unsafe: !!signal && scene.sim.reachesCarrier(signal.device.id) };
        });
        assert.equal(advice.unsafe, false);
        assert.equal(!!advice.tag, calling.length > 0);
        if (advice.tag) assert.ok(calling.some(k => k.status === advice.tag));
        if (gesture === 'log') await shot(page, 'nuit-5-attente-' + side(phone));

        const logs = () => page.evaluate(() => [...document.querySelectorAll('.banner, .night-banner, [class*=banner]')].map(n => n.textContent).join(' | '));
        if (gesture === 'log') {
          // Nothing is forbidden: pressed, the log goes, and the letter is refused.
          await page.evaluate(() => { const scene = window.__app.scene; scene.speed = 1; scene.fire(scene.sim.manualDevicesIn('portail').find(d => d.type === 'log').id); });
          await page.waitForFunction(() => window.__app.scene.sim.report().letterRefused === true, null, { timeout: 15000 });
          await page.waitForTimeout(1200);
          assert.match(await logs(), /Le pli tombe dans la boue/);
          assert.match(await page.locator('.cam-frame .trap-outcome').innerText(), /Pli refusé/i);
          const after = await keys();
          assert.ok(after.every(k => k.status !== 'Touche la Factrice'), JSON.stringify(after));
          await shot(page, 'nuit-5-refus-' + side(phone));
        } else {
          // One blast and an order to the stakes down the lane: nothing touches her, and the letter comes.
          await page.evaluate(() => {
            const scene = window.__app.scene, gate = scene.sim.manualDevicesIn('portail');
            scene.speed = 1;
            scene.fire(gate.find(d => d.type === 'horn').id);
            scene.fire(gate.find(d => d.type === 'spikes' && d.y === 17).id);
          });
          await page.waitForTimeout(600);
          await shot(page, 'nuit-5-klaxon-' + side(phone));
          await page.waitForFunction(() => window.__app.scene.sim.report().letterDelivered === true, null, { timeout: 20000 });
          await page.waitForTimeout(600);
          assert.match(await logs(), /Elle glisse le pli sous la porte, coche sa case et repart/);
          assert.equal(await page.evaluate(() => window.__app.scene.sim.report().letterRefused), undefined);
          await shot(page, 'nuit-5-remis-' + side(phone));
        }
        await page.close();
        console.log('night 5,', gesture, side(phone), 'ok');
      }
    }

    if (wants('dawn')) {
      const sheets = page => page.locator('.morning-mail > details');
      const titles = page => sheets(page).locator('summary').allInnerTexts();
      // Refused: what is left at the foot of the door, and a note under her name once it is read.
      const refused = await open(dawn(5, {}, { letterRefused: true }), phone);
      assert.deepEqual(await titles(refused), ['Au pied de la porte']);
      // What is left of it lies at the foot of the door.
      assert.equal(await sheets(refused).getAttribute('data-place'), 'door');
      await marksClear(refused);
      await shot(refused, 'aube-refus-ferme-' + side(phone));
      assert.match(await (await pickUp(refused, sheets(refused))).innerText(), /Ce qui reste d’une enveloppe.*accusé de réception a tenu\. Dessus, une croix bien nette dans une case\u00a0: “Refusé\.”/s);
      await refused.waitForFunction(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.found.refusedLetter'] === 1);
      await shot(refused, 'aube-refus-' + side(phone));
      await putBack(refused);
      await refused.getByRole('button', { name: 'Commencer le jour 6', exact: true }).click();
      await refused.locator('.topbar').waitFor();
      await refused.getByRole('button', { name: /Carnet/ }).first().click();
      const hers = await refused.locator('.field-notebook [data-topic="mail"]').allInnerTexts();
      assert.ok(hers.some(words => /C’est moi qui ai refusé, il paraît\./.test(words)), JSON.stringify(hers));
      await refused.close();

      // Delivered: to open that morning, as before.
      const first = await open(dawn(5, {}, { letterDelivered: true }), phone);
      assert.deepEqual(await titles(first), ['Ouvrir le recommandé']);
      await first.close();

      // Left shut: it is still there the morning after, under its other title, and opened late it counts the same.
      const shut = await open(dawn(6, { 'epic.letterUnderDoor': 1 }), phone);
      assert.ok((await titles(shut)).includes('Le recommandé, toujours fermé'), (await titles(shut)).join(' | '));
      await shot(shut, 'aube-toujours-ferme-' + side(phone));
      await marksClear(shut);
      assert.match(await (await pickUp(shut, shut.locator('.registered-complaint'))).innerText(), /dimanche à 7 h 12.*troisième et dernière réclamation/s);
      await shut.waitForFunction(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.readComplaint'] === 1);
      await shot(shut, 'aube-ouvert-tard-' + side(phone));
      await shut.close();
      // Opened on the first morning: nothing of it on the next.
      const read = await open(dawn(6, { 'epic.letterUnderDoor': 1, 'epic.readComplaint': 1 }), phone);
      assert.ok(!(await titles(read)).some(title => /recommandé/i.test(title)));
      await read.close();
      console.log('dawn', side(phone), 'ok');
    }
  }
  assert.deepEqual(errors, []);
  console.log('registered letter check ok');
} finally {
  await browser.close();
  await server.close();
}
