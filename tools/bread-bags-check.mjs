// The baker's round before the shed, seen in a browser: the dawn sheets of days 2 and 4, her note and the Mail
// Carrier's slip sharing the mailbox on day 4, the latch on night 4, and her message in the shed on day 5.
//   node --import tsx tools/bread-bags-check.mjs [screenshot-directory] [only,…]
// Starts its own dev server on PS_PORT (5208 by default) and stops it when done.
// Steps: dawn2, dawn4, mailbox, night, shed, return (all by default).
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
const dawn = (night, flags = {}, more = {}) => ({ ...base, day: night, phase: 'morning', hoursLeft: 0, lastNight: report(night), flags, ...more });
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
  await page.locator('[data-menu-item=continue]').click();
  await page.waitForTimeout(900);
  return page;
}
const shot = async (page, name) => { if (output) await page.screenshot({ path: join(output, 'baker-' + name + '.png') }); };
const flag = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.' + k] ?? 0, key);
const side = phone => (phone ? 'mobile' : 'bureau');
try {
  for (const phone of [false, true]) {
    if (wants('dawn2')) {
      // Dawn of day 2: his bag at the shed, beside the first report of the run. The herd's hooves are the only other thing found that morning.
      const page = await open(dawn(1), phone);
      const sheets = page.locator('.morning-mail > details');
      assert.deepEqual(await sheets.locator('summary').allInnerTexts(), ['À la porte de la remise', 'Sur le chemin']);
      await marksClear(page);
      await shot(page, 'aube-2-ferme-' + side(phone));
      assert.equal(await flag(page, 'found.breadBag'), 0);
      assert.match(await (await pickUp(page, sheets.nth(0))).innerText(), /Un sac à pain en papier pend au loquet.*ta tradition.*Il est vide\./s);
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.found.breadBag'] === 1);
      await shot(page, 'aube-2-sac-' + side(phone));
      await putBack(page);
      // Put back, it shows it has been picked up; the other still calls (tools/herd-check.mjs reads that one).
      assert.deepEqual(await sheets.evaluateAll(nodes => nodes.map(n => n.classList.contains('held-read'))), [true, false]);
      await marksClear(page);
      await shot(page, 'aube-2-sac-repose-' + side(phone));
      await page.close();
      console.log('dawn of day 2', side(phone), 'ok');
    }

    if (wants('dawn4')) {
      // Dawn of day 4: her note and the three bags, beside the window across the street.
      const page = await open(dawn(3, { 'epic.gardenNight': 3, 'epic.neighbor': 1, 'epic.found.breadBag': 1 }), phone);
      const sheets = page.locator('.morning-mail > details');
      assert.deepEqual(await sheets.locator('summary').allInnerTexts(), ['Dans la boîte aux lettres', 'À la porte de la remise', 'Sur le chemin', 'La fenêtre d’en face']);
      await marksClear(page);
      // Each lies where it was found: the note at the gate, the bags and the window on the side of the house.
      assert.deepEqual(await sheets.evaluateAll(nodes => nodes.map(n => n.dataset.place)), ['mailbox', 'shed', 'lane', 'house']);
      await shot(page, 'aube-4-ferme-' + side(phone));
      assert.match(await (await pickUp(page, sheets.nth(0))).innerText(), /dernier arrêt de sa tournée.*fermé le fournil.*garde le levain.*je l’attends\..*La boulangère\..*sans timbre.*écriture ronde/s);
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.found.wifeNote'] === 1);
      await shot(page, 'aube-4-mot-' + side(phone));
      await putBack(page);
      assert.equal(await flag(page, 'found.breadBags'), 0);
      assert.match(await (await pickUp(page, sheets.nth(1))).innerText(), /Trois sacs au loquet, un par nuit.*Tu les décroches tous les trois\. Le loquet reste levé\./s);
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.found.breadBags'] === 1);
      await shot(page, 'aube-4-sacs-' + side(phone));
      await putBack(page);
      // The report's own button is still reachable once everything has been picked up and put back.
      for (const index of [3, 2]) { await pickUp(page, sheets.nth(index)); await putBack(page); }
      await marksClear(page);
      await shot(page, 'aube-4-tous-lus-' + side(phone));
      await page.getByRole('button', { name: 'Commencer le jour 4', exact: true }).click();
      await page.locator('.topbar').waitFor();
      // Read at dawn, the note is in his pocket: nothing waits in the yard.
      assert.equal(await page.locator('.wife-note').count(), 0);
      assert.equal(await page.locator('.mailbox-read').count(), 0);
      // The notebook has the three lines on the page of the house.
      await page.getByRole('button', { name: /Carnet/ }).first().click();
      const home = await page.locator('.field-notebook [data-topic="home"]').allInnerTexts();
      for (const words of [/Le sac, si\./, /je fais la commission\./, /Le loquet est resté levé\./]) assert.ok(home.some(text => words.test(text)), String(words));
      await shot(page, 'carnet-jour-4-' + side(phone));
      await page.close();
      // The fullest dawn of the week: the gun has fired and no hull was ever pocketed, so day 4 has five things. None covers
      // another, each is picked up in turn, and the report and its button stay where they were.
      const full = await open(dawn(3, { 'epic.gardenNight': 3, 'epic.neighbor': 1, 'epic.found.breadBag': 1, 'shells:fired': 2 }, { lastNight: { ...report(3), shellsFired: 2, indoorKills: 2 } }), phone);
      const five = full.locator('.morning-mail > details');
      assert.deepEqual(await five.locator('summary').allInnerTexts(), ['Dans la boîte aux lettres', 'À la porte de la remise', 'Sur le chemin', 'Douilles dans le couloir', 'La fenêtre d’en face']);
      await marksClear(full);
      await shot(full, 'aube-4-cinq-choses-' + side(phone));
      for (let index = 4; index >= 0; index--) { await pickUp(full, five.nth(index)); await putBack(full); }
      assert.equal(await full.locator('.morning-mail > details.held-read').count(), 5);
      await marksClear(full);
      assert.ok(await full.getByRole('button', { name: 'Commencer le jour 4', exact: true }).isVisible());
      await full.close();
      console.log('dawn of day 4', side(phone), 'ok');
    }

    if (wants('mailbox')) {
      // Day 4, the note unread at dawn. Morning: it is the only paper in the box.
      const morning = await open(day(4, 12), phone);
      const note = morning.locator('.wife-note');
      assert.equal(await note.count(), 1);
      assert.equal(await note.evaluate(n => n.open), false);
      assert.equal(await morning.locator('.delivery-slip').count(), 0);
      assert.equal(await morning.locator('.mailbox-read').evaluate(n => n.hidden), false);
      await shot(morning, 'jour-4-matin-' + side(phone));
      await morning.locator('.mailbox-read').focus();
      await morning.keyboard.press('Enter');
      assert.equal(await note.evaluate(n => n.open), true);
      await note.locator('dialog.held-sheet').waitFor();
      assert.match(await note.locator('dialog.held-sheet').innerText(), /Dans la boîte aux lettres.*La boulangère\..*sans timbre/s);
      await morning.waitForFunction(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.found.wifeNote'] === 1);
      assert.equal(await morning.locator('.mailbox-read').evaluate(n => n.hidden), true);
      // It is held in front of the yard, whole on the screen.
      const [l, t, r, b] = await note.locator('dialog.held-sheet').evaluate(n => { const q = n.getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom]; });
      const view = morning.viewportSize();
      assert.ok(l >= 0 && t >= 0 && r <= view.width + 1 && b <= view.height + 1, 'her note is held on screen: ' + [l, t, r, b]);
      await shot(morning, 'jour-4-mot-' + side(phone));
      // Put back, it is read: nothing of hers is left in the box, and the box has nothing else this morning.
      await putBack(morning);
      await morning.waitForFunction(() => !document.querySelector('.wife-note'));
      assert.equal(await morning.locator('.mailbox-read').count(), 0);
      await morning.close();

      // Noon, still unread: the slip has come and the note is still there. One gesture takes both out.
      const noon = await open(day(4, 7), phone);
      assert.equal(await noon.locator('.wife-note').count(), 1);
      assert.equal(await noon.locator('.delivery-slip').count(), 1);
      assert.equal(await noon.locator('.delivery-slip').evaluate(n => n.hidden), true);
      await shot(noon, 'jour-4-midi-' + side(phone));
      await noon.locator('.mailbox-read').focus();
      await noon.keyboard.press('Enter');
      assert.equal(await noon.locator('.wife-note').evaluate(n => n.open), true);
      assert.equal(await noon.locator('.delivery-slip').evaluate(n => n.hidden), false);
      assert.match(await noon.locator('.delivery-slip').innerText(), /Avis de passage.*Tournée B, arrêt 13 et dernier/si);
      await noon.locator('.wife-note dialog.held-sheet').waitFor();
      assert.match(await noon.locator('.wife-note dialog.held-sheet').innerText(), /dernier arrêt de sa tournée/);
      await noon.waitForFunction(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.found.wifeNote'] === 1);
      await shot(noon, 'jour-4-deux-papiers-' + side(phone));
      // Her note is the one held up; put back, it is out of the box, and the slip lies open where it was unfolded.
      await putBack(noon);
      await noon.waitForFunction(() => !document.querySelector('.wife-note'));
      assert.equal(await noon.locator('.delivery-slip').evaluate(n => n.hidden), false);
      // Putting the slip away sends it back in the box, alone.
      await noon.getByRole('button', { name: 'Ranger l’avis', exact: true }).click();
      assert.equal(await noon.locator('.mailbox-read').evaluate(n => n.hidden), false);
      await noon.close();

      // Noon, the note read at dawn: the slip alone, as before.
      const read = await open(day(4, 7, { 'epic.found.wifeNote': 1 }), phone);
      assert.equal(await read.locator('.wife-note').count(), 0);
      await read.locator('.mailbox-read').focus();
      await read.keyboard.press('Enter');
      assert.equal(await read.locator('.delivery-slip').evaluate(n => n.hidden), false);
      await read.close();

      // The day after, nothing of hers is left in the yard: the box holds the slip alone (tools/registered-letter-check.mjs).
      const after = await open(day(5, 12), phone);
      assert.equal(await after.locator('.wife-note').count(), 0);
      assert.equal(await after.locator('.delivery-slip').count(), 1);
      await after.close();
      console.log('mailbox on day 4', side(phone), 'ok');
    }
  }

  if (wants('shed')) {
    for (const briefed of [true, false]) {
      const page = await open(dawn(4, briefed ? { 'epic.found.wifeNote': 1 } : {}, { shed: 'waiting' }), false);
      await page.getByText('Aller à la remise', { exact: true }).click();
      await page.waitForSelector('.qte-walk_in');
      await page.keyboard.down('ArrowUp');
      await page.waitForSelector('.qte-approach');
      await page.keyboard.up('ArrowUp');
      await page.waitForSelector('.qte-silence');
      const label = await page.locator('.qte-silence .what').innerText();
      assert.match(label, briefed ? /^Lui faire la commission/i : /^S’asseoir, se taire/i);
      await page.waitForTimeout(600);
      await shot(page, 'remise-' + (briefed ? 'commission' : 'sans-le-mot'));
      await page.keyboard.down('Space');
      if (briefed) {
        // Words alone bring him back: the prompts go away for the flash, then the questions open.
        await page.waitForFunction(() => document.querySelector('.qte') === null, null, { timeout: 15000 });
        await page.keyboard.up('Space');
        await page.waitForTimeout(700);
        await shot(page, 'remise-il-repond');
        await page.waitForSelector('.qte.ask', { timeout: 15000 });
        assert.match(await page.locator('.qte-silence .what').innerText(), /^Parler de la boulangère/i);
        await shot(page, 'remise-apres');
      } else {
        // Without the note, silence stops short of him: the same prompt is still there ten seconds on.
        await page.waitForTimeout(10000);
        await page.keyboard.up('Space');
        assert.equal(await page.locator('.qte.ask').count(), 0);
        assert.match(await page.locator('.qte-silence .what').innerText(), /^S’asseoir, se taire/i);
      }
      await page.close();
      console.log('shed', briefed ? 'with her message' : 'without the note', 'ok');
    }
  }

  if (wants('shed')) {
    // That evening the notebook says what became of her message, under the line of the outcome; nothing without the note.
    const told = { freed: /J’ai fait la commission\./, chained: /Je n’ai pas répondu\./, finished: /Pas aujourd’hui\./, emptied: /Pas aujourd’hui\./ };
    for (const [outcome, words] of Object.entries(told)) {
      for (const carried of [true, false]) {
        const page = await open({ ...day(5, 9, carried ? { 'epic.found.wifeNote': 1 } : {}), shed: outcome }, false);
        await page.getByRole('button', { name: /Carnet/ }).first().click();
        const post = await page.locator('.field-notebook [data-topic="shed"]').allInnerTexts();
        assert.equal(post.some(text => words.test(text)), carried, outcome + (carried ? ' with' : ' without') + ' the note: ' + JSON.stringify(post));
        if (carried) assert.ok(post.findIndex(text => words.test(text)) > 0, 'under the line of the outcome');
        if (carried && outcome === 'chained') await shot(page, 'carnet-jour-5-commission');
        await page.close();
      }
    }
    console.log('notebook on day 5 ok');
  }

  if (wants('return')) {
    // Load each morning independently. Seeing the second clue should not require opening Friday's scene.
    for (const [shed, friday, saturday] of [
      ['freed', /Trois encoches/, /une autre clé/],
      ['chained', /les trois coups/, /tirer sur sa chaîne/],
    ]) {
      for (const n of [6, 7]) {
        const page = await open({ ...day(n, 9, { 'epic.fourthKnock': 1, 'epic.firstFragments': 2 }), shed }, n === 7);
        const mark = page.locator('.yard-mark').filter({ hasText: /Un fagot au portail|Apporter l’eau à la remise/ });
        await mark.waitFor({ state: 'attached' });
        await page.evaluate(async () => {
          const { audio } = await import('/src/engine/audio.ts');
          const play = audio.play.bind(audio);
          window.visitSounds = [];
          audio.play = (name, ...args) => {
            if (['shop_keys', 'stick_tap', 'chain', 'baker_bowl_slide'].includes(name)) window.visitSounds.push(name);
            play(name, ...args);
          };
        });
        await mark.evaluate(button => button.click());
        const visit = page.locator('.baker-scene[open]');
        await visit.waitFor();
        assert.match(await visit.locator('.lived-note').innerText(), n === 6 ? friday : saturday);
        const sounds = shed === 'freed' ? Array(n === 6 ? 1 : 2).fill('shop_keys')
          : ['baker_bowl_slide', ...(n === 6 ? Array(4).fill('stick_tap') : ['shop_keys', 'chain'])];
        await page.waitForFunction(count => window.visitSounds.length >= count, sounds.length);
        await page.waitForTimeout(800);
        assert.deepEqual(await page.evaluate(() => window.visitSounds), sounds);
        await shot(page, 'retour-' + shed + '-' + n);
        await visit.locator('.lived-leave').click();
        await visit.waitFor({ state: 'detached' });
        await page.close();
      }
    }
    console.log('Friday and Saturday after the fourth knock ok');
  }

  if (wants('night')) {
    // Night 4, the three bags unhooked that morning: the door, the latch, and the notebook line.
    const page = await open({ ...layout(base, 4), day: 4, phase: 'day', where: 'home', hoursLeft: 0, flags: { 'epic.found.breadBags': 1 } }, false);
    await page.getByRole('button', { name: 'Attendre la nuit', exact: true }).click();
    await page.getByRole('button', { name: 'Prendre le poste', exact: true }).click();
    // Night 4 opens on the tape left on the recorder: put it aside, this check is not about it. Unplayed, it comes out
    // with a line of its own (tools/tape-check.mjs), and the watch is taken up from that page.
    await page.getByRole('button', { name: 'Éjecter', exact: true }).click();
    await page.getByRole('button', { name: 'Reprendre la veille', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.epic-night') === null);
    await page.keyboard.press('F4');
    const banner = page.getByText(/La porte de la remise claque\. Le loquet retombe\./i);
    for (let i = 0; i < 400 && !(await banner.count()); i++) {
      // The night stops for whoever comes in: turn the page and go on.
      const turn = page.locator('.night-beat button').first();
      if (await turn.count()) await turn.click().catch(() => {});
      await page.waitForTimeout(150);
    }
    assert.equal(await banner.count(), 1);
    assert.match(await banner.innerText(), /^Grange · /i);
    await shot(page, 'nuit-4-loquet');
    assert.equal(await flag(page, 'found.latchUp'), 1);
    await page.close();
    console.log('night 4 ok');
  }
  assert.deepEqual(errors, []);
  console.log('All good.');
} finally {
  await browser.close();
  await server.close();
}
