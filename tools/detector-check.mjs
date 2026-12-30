// The Chief's detector, seen in a browser: the orchard screen and the lead at the refuge on day 2, the repair case
// at the hardware shop (in time and too late), the page of night 2 over the camera's last picture, then what the
// week keeps of it: the notebook, the Chief's register and his report at the dawn of day 7.
//   node --import tsx tools/detector-check.mjs [screenshot-directory] [only,…]
// Starts its own dev server on PS_PORT (5208 by default) and stops it when done.
// Steps: refuge, shop, night, after (all by default).
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
import { launch, pressThing } from './browser.mjs';
import { pickUp, putBack } from './dawn-things.mjs';
import { BARRICADE } from '../src/core/data/devices.ts';
import { DAY_HOURS, LOCATIONS } from '../src/core/data/locations.ts';
import { breakSeal, rackParcels } from '../src/core/crossbow-search.ts';
import { PUZZLE_CURVE, puzzleLevel } from '../src/core/difficulty.ts';
import { newGame, searchAttemptKey, travelTo } from '../src/core/game.ts';
import { circuitTiles, spotRng, turnTile } from '../src/core/scavenge.ts';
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

const CASE = LOCATIONS.hardware.spots.findIndex(spot => spot.key === 'detector');
const report = (night, more = {}) => ({
  night, survived: true, kills: { shambler: 12 }, breaches: 0, houseDamage: 0, devicesBroken: 0,
  barricadeDamage: { portail: 4, grange: 0, arriere: 0, verger: 0 }, triggers: 3, autoTriggers: 5,
  bossDefeated: null, durationSeconds: 90, cameraLost: null, traps: {}, ...more,
});
const fresh = newGame(54);
const day = (n, more = {}) => ({ ...fresh, orchard: n > 2 ? 'spared' : 'quiet', shed: n > 4 ? 'freed' : 'quiet', day: n, phase: 'day', where: 'home', hoursLeft: DAY_HOURS, ...more });
/** The detector on Hugo's desk since `since`. */
const held = (state, since, flags = {}) => ({ ...state, locations: { ...state.locations, hardware: { ...state.locations.hardware, searched: [CASE] } },
  flags: { ...state.flags, 'detector:day': since, ...flags } });
const unwrap = result => { assert.ok(result.ok, JSON.stringify(result.error)); return result.value; };
/** At a place of the village on that day, with nobody on the way. */
const visit = (state, where) => { const there = unwrap(travelTo(state, where)).state; return { ...there, encounter: null, outing: { ...there.outing, major: true } }; };

/** The clicks that close a circuit: how many turns each piece needs, found by walking the board from its inlet. */
function circuitTurns(board) {
  const { side, inlet, outlet } = board;
  const step = (cell, port) => {
    const row = Math.floor(cell / side), col = cell % side;
    if (port === 1) return row > 0 ? cell - side : null;
    if (port === 4) return row < side - 1 ? cell + side : null;
    if (port === 2) return col < side - 1 ? cell + 1 : null;
    return col > 0 ? cell - 1 : null;
  };
  const opposite = port => ((port << 2) | (port >> 2)) & 15;
  const walk = (cell, entry, turns) => {
    if (turns.has(cell)) return null;
    let tile = board.tiles[cell];
    for (let n = 0; n < 4; n++, tile = turnTile(tile)) {
      if (!(tile & entry)) continue;
      const exit = tile ^ entry;
      const next = new Map(turns).set(cell, n);
      if (exit === 2 && cell === outlet * side + side - 1) return next;
      const onward = step(cell, exit);
      const found = onward === null ? null : walk(onward, opposite(exit), next);
      if (found) return found;
    }
    return null;
  };
  return walk(inlet * side, 8, new Map());
}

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
const shot = async (page, name) => { if (output) await page.screenshot({ path: join(output, 'detector-' + name + '.png') }); };
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')));
const side = phone => (phone ? 'mobile' : 'bureau');
const button = (page, name) => page.getByRole('button', { name, exact: true });
const chiefNotes = async page => {
  await page.getByRole('button', { name: /Carnet/ }).first().click();
  return (await page.locator('.field-notebook [data-topic="chief"]').allInnerTexts()).join(' | ');
};
/** A node lies whole inside the screen. */
async function onScreen(page, selector) {
  const view = page.viewportSize();
  const [l, t, r, b] = await page.locator(selector).first().evaluate(n => { const q = n.getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom]; });
  assert.ok(l >= -1 && t >= -1 && r <= view.width + 1 && b <= view.height + 1 && b > t, selector + ' on screen: ' + [l, t, r, b]);
}

const SCREEN = 'Sur l’écran 4, l’image du verger saute, se fige, revient.';
const SHOP = 'Un câble, une caméra qui saute\u00a0: au village, ça se dépose à la quincaillerie, au comptoir.';
const HELD = 'Sur le bureau, le détecteur du Chef. Si la quatre coupe, il lui reste ses dix secondes.';
const FLICKER = 'Deux fois avant l’aube, l’image de la quatre a décroché.';
const LIT = 'Le petit écran ambré se rallume. Un point, un bip. À dix secondes, il s’éteint. Le motif du dépôt n’a pas changé.';
const LATE = 'Trop tard pour la quatre\u00a0: elle remarche, et plus rien ne coupe. Dix secondes qui ne serviront à personne.';
const PROMISE = 'C’est au Chef. Je le lui rapporte dès que ça se calme.';

try {
  for (const phone of [false, true]) {
    if (wants('refuge')) {
      // Day 2, no detector: the camera's screen on the Tonight card, picked up, says what happened before dawn, what
      // Hugo sees, where such a thing is taken. The tins are not offered there: they are by the wagon (tools/rattle-check.mjs).
      const page = await open(day(2), phone);
      const fold = page.locator('.rattle-plan');
      assert.match(await fold.locator('summary').innerText(), /Caméra instable · Verger/);
      assert.equal((await saved(page)).flags['camera:failingSeen'], undefined);
      const words = await (await pickUp(page, fold)).innerText();
      assert.ok(words.indexOf(FLICKER) > 0 && words.indexOf(SCREEN) > words.indexOf(FLICKER) && words.indexOf(SHOP) > words.indexOf(SCREEN), words);
      assert.ok(!/boîtes|grelots/.test(words) && await page.locator('.wire-panel, [data-lying="tins"]').count() === 0, 'no wire before the idea: ' + words);
      assert.ok(!words.includes('détecteur'), 'the lead names the place, never the object');
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['camera:failingSeen'] === 2);
      await shot(page, 'jour-2-volet-' + side(phone));
      await putBack(page);
      // The pin of the hardware shop remembers it for the day.
      await button(page, 'Prendre le break').click();
      const pin = page.locator('[data-pin="hardware"]');
      await pin.waitFor();
      assert.match(await pin.innerText(), /Les dépôts, au comptoir/i);
      assert.doesNotMatch(await page.locator('[data-pin="grocery"]').innerText(), /dépôts/i);
      await page.waitForTimeout(900);
      await shot(page, 'jour-2-carte-' + side(phone));
      await page.close();

      // The screen never picked up: no lead on the map.
      const unseen = await open(day(2), phone);
      await button(unseen, 'Prendre le break').click();
      await unseen.locator('[data-pin="hardware"]').waitFor();
      assert.doesNotMatch(await unseen.locator('[data-pin="hardware"]').innerText(), /dépôts/i);
      await unseen.close();

      // Taken on day 1 without knowing why: the same place says what it is for, and the map has no lead to give.
      const early = await open(held(day(2), 1), phone);
      const use = await (await pickUp(early, early.locator('.rattle-plan'))).innerText();
      assert.ok(use.includes(SCREEN) && use.includes(HELD) && !use.includes(SHOP), use);
      await shot(early, 'jour-2-volet-detecteur-' + side(phone));
      await putBack(early);
      // Put back, the screen has the keyboard again before the hand goes to the tins.
      await early.waitForFunction(() => document.activeElement?.matches('.rattle-plan > summary'));
      // With the idea of the tins and the wire strung at the orchard hedge, the screen still says the same two things.
      await early.locator('.tins-poke').focus();
      await early.keyboard.press('Enter');
      const tins = early.locator('dialog.wire-scene[open]');
      await tins.locator('.room-point[aria-label="Verger"]').click();
      await tins.locator('[data-wire-height="knee"]').click();
      await tins.locator('[data-wire-act="rig"]').click();
      await tins.locator('[data-wire-act="unrig"]').waitFor();
      await tins.locator('.lived-leave').click();
      await early.locator('dialog.wire-scene').waitFor({ state: 'detached' });
      await early.locator('.rattle-rigged').waitFor();
      const rigged = await (await pickUp(early, early.locator('.rattle-plan'))).innerText();
      assert.ok(rigged.includes(SCREEN) && rigged.includes(HELD), rigged);
      await shot(early, 'jour-2-volet-fil-' + side(phone));
      await putBack(early);
      await button(early, 'Prendre le break').click();
      await early.locator('[data-pin="hardware"]').waitFor();
      assert.doesNotMatch(await early.locator('[data-pin="hardware"]').innerText(), /dépôts/i);
      await early.close();

      // Day 1 and day 3 have no such screen: the trail starts on day 2 only, and nothing offers the detector afterwards.
      for (const n of [1, 3]) {
        const other = await open(held(day(n), 1), phone);
        assert.equal(await other.locator('.rattle-plan').count(), 0);
        assert.ok(!(await other.locator('.tonight').innerText()).includes('détecteur'));
        await other.close();
      }
      console.log('refuge', side(phone), 'ok');
    }

    if (wants('shop')) {
      for (const n of [2, 4]) {
        // At the counter: the sheet shows the tag, the circuit is mended, the amber screen counts to ten and goes off.
        const start = visit(day(n, { flags: n === 2 ? { 'camera:failingSeen': 2 } : {} }), 'hardware');
        const page = await open(start, phone);
        await pressThing(page.locator(`[data-spot="${CASE}"]`));
        const sheet = page.locator('.salvage-sheet');
        assert.match(await sheet.innerText(), /“Poste de police\. Détecteur de mouvement\. Motif\u00a0: s’éteint au bout de dix secondes\. Prêt jeudi\.” Dans la mallette, un circuit fendu\. Deux contacts entourés au crayon\./s);
        assert.doesNotMatch(await sheet.innerText(), /Le chef a déposé/);
        if (n === 2) await shot(page, 'quincaillerie-fiche-' + side(phone));
        const board = circuitTiles(spotRng(start.seed, 'hardware', 'detector', searchAttemptKey(start)), PUZZLE_CURVE[puzzleLevel(start)].circuit);
        const turns = circuitTurns(board);
        assert.ok(turns, 'the board can be closed');
        for (const [cell, count] of turns) for (let i = 0; i < count; i++) await page.locator('.wire-grid button').nth(cell).click();
        await button(page, 'Lampe allumée · Tester').click();
        const reveal = page.locator('.salvage-reveal');
        await reveal.waitFor();
        const lines = await reveal.locator('p').allInnerTexts();
        assert.deepEqual(lines, n === 2 ? [LIT] : [LIT, LATE]);
        assert.equal(await page.locator('.wire-grid').count(), 0);
        assert.equal(await page.locator('.salvage-instruction').isVisible(), false);
        // Nothing is taken until its own button is pressed.
        assert.deepEqual((await saved(page)).locations.hardware.searched, []);
        await onScreen(page, '.salvage-reveal button');
        await shot(page, 'quincaillerie-ecran-jour-' + n + '-' + side(phone));
        await button(page, 'Emporter le détecteur').click();
        await page.locator('.salvage-case').waitFor({ state: 'detached' });
        const after = await saved(page);
        assert.deepEqual(after.locations.hardware.searched, [CASE]);
        assert.equal(after.flags['detector:day'], n);
        assert.equal(after.hoursLeft, start.hoursLeft - 0.5);
        // Hugo opens the account himself; no system line says what the thing is for.
        await page.waitForFunction(words => { const line = document.querySelector('#subtitle'); return line?.textContent === words && line.classList.contains('on'); }, PROMISE);
        await page.waitForTimeout(400);
        const everything = await page.locator('#ui').innerText();
        assert.doesNotMatch(everything, /Détecteur récupéré|Servez-vous|tombe en panne/);
        await shot(page, 'quincaillerie-pris-jour-' + n + '-' + side(phone));
        // The notebook, under the Chief's name: the tag, and from day 3 that it came too late.
        const notes = await chiefNotes(page);
        assert.match(notes, /pris dans sa mallette à la quincaillerie\. Sur l’étiquette\u00a0: “S’éteint au bout de dix secondes\. Prêt jeudi\.” Je l’ai rallumé\. Dix secondes, pas mieux\./);
        assert.equal(/récupéré trop tard\u00a0: la quatre remarche, plus rien ne coupe\. Dix secondes qui ne serviront à personne\. Il est sur le bureau quand même\./.test(notes), n === 4, notes);
        if (n === 4) await shot(page, 'carnet-trop-tard-' + side(phone));
        await page.close();
      }
      console.log('shop', side(phone), 'ok');
    }

    if (wants('night')) {
      // Night 2, doors reinforced so nobody gets in before the camera goes: with the detector, and without.
      const start = layout(newGame(42), 2);
      const strong = { level: 1, hp: BARRICADE.maxHp[1] };
      const yard = { ...start.yard, barricades: { portail: strong, grange: strong, arriere: strong, verger: strong } };
      const evening = { ...start, yard, day: 2, phase: 'day', where: 'home', hoursLeft: 0, orchard: 'quiet', inventory: { ...start.inventory, battery: 2 } };
      const toDesk = async state => {
        const page = await open(state, phone);
        await button(page, 'Attendre la nuit').click();
        await button(page, 'Prendre le poste').click();
        await page.waitForFunction(() => window.__app.scene.sim);
        return page;
      };
      const banners = page => page.evaluate(() => [...document.querySelectorAll('.banner')].map(n => n.textContent).join(' | '));

      const page = await toDesk(held(evening, 2));
      await page.evaluate(() => { window.__app.scene.speed = 8; });
      await page.waitForSelector('.beat-page', { timeout: 90000 });
      await page.evaluate(() => { window.__app.scene.speed = 1; });
      await page.waitForTimeout(700);
      const card = await page.locator('.night-beat').innerText();
      assert.match(card, /Canal mort.*CAM 04 · Verger.*«\s*La quatre\. Plus d’image\. C’est pas le moment\.\s*».*La quatre ne donne plus que de la neige\. Tu poses le détecteur du Chef contre l’écran mort\. Il ne montre rien\u00a0: il dit si ça bouge près de la porte du verger, et à combien de cases\..*Dix secondes, une batterie, une seule fois dans la nuit\. À toi de choisir quand\. “Scanner”, ou G\./si);
      assert.equal(await page.locator('.beat-count').innerText(), '', 'one page');
      // The scan control is in the frame and lit; the banner did not come; the night is in its second wave.
      const scan = page.locator('.dead-channel button');
      assert.equal(await scan.textContent(), 'Scanner · 1 batterie · G');
      assert.equal(await scan.evaluate(n => n.classList.contains('beat-pointed') && !n.closest('[hidden]')), true);
      assert.doesNotMatch(await banners(page), /plus de signal/);
      const held2 = await page.evaluate(() => {
        const scene = window.__app.scene, feed = scene.beat.options.feed;
        const pixels = feed.still.getContext('2d').getImageData(0, 0, feed.still.width, feed.still.height).data;
        let sum = 0, sq = 0;
        for (let i = 0; i < pixels.length; i += 4 * 97) { const v = pixels[i] + pixels[i + 1] + pixels[i + 2]; sum += v; sq += v * v; }
        const n = Math.ceil(pixels.length / (4 * 97));
        return { wave: scene.sim.wave, lost: scene.sim.cameraLost, time: scene.sim.time, w: feed.still.width, caption: feed.caption, spread: Math.sqrt(sq / n - (sum / n) ** 2), label: document.querySelector('.cam-label').textContent };
      });
      assert.equal(held2.lost, 'verger');
      assert.deepEqual(held2.caption, ['Canal mort', 'CAM 04 · Verger']);
      assert.match(held2.label, /CAM 04 · Verger/);
      assert.ok(held2.w >= 884 && held2.spread > 8, 'the frozen picture is the camera’s last one, at monitor size: ' + JSON.stringify(held2));
      await shot(page, 'nuit-2-page-' + side(phone));
      // The night is held whole while the page is read.
      await page.waitForTimeout(1200);
      assert.equal(await page.evaluate(() => window.__app.scene.sim.time), held2.time);
      // G does nothing while the page is up; the page turned, the desk is on the dark camera with the control in its frame.
      await page.keyboard.press('KeyG');
      assert.equal(await page.evaluate(() => window.__app.scene.scanEnds), 0);
      await page.keyboard.press('Enter');
      await page.locator('.night-beat').waitFor({ state: 'detached' });
      assert.equal(await page.evaluate(() => window.__app.scene.cam), 'verger');
      assert.equal(await page.locator('.dead-channel').isVisible(), true);
      assert.equal((await saved(page)).flags['beat:detector'] ?? await page.evaluate(() => window.__app.state.flags['beat:detector']), 1);
      assert.doesNotMatch(await banners(page), /plus de signal/);
      await shot(page, 'nuit-2-apres-page-' + side(phone));
      // The scan: ten seconds, a reading, then the charge is spent for the night.
      await page.keyboard.press('KeyG');
      await page.waitForTimeout(500);
      assert.match(await page.locator('.dead-channel').innerText(), /Mouvement · à \d+ cases? de la porte|Aucun contact/i);
      await shot(page, 'nuit-2-scan-' + side(phone));
      await page.evaluate(() => { window.__app.scene.speed = 4; });
      await page.waitForFunction(() => { const s = window.__app.scene; return s.sim.time > s.scanEnds; }, null, { timeout: 30000 });
      await page.evaluate(() => { window.__app.scene.speed = 1; });
      await page.waitForTimeout(300);
      assert.equal(await page.locator('.dead-channel button').textContent(), 'Charge épuisée');
      await page.close();

      // Without the detector nothing changes: the banner, no page.
      const plain = await toDesk(evening);
      await plain.evaluate(() => { window.__app.scene.speed = 8; });
      await plain.waitForFunction(() => window.__app.scene.sim.cameraLost === 'verger', null, { timeout: 90000 });
      await plain.evaluate(() => { window.__app.scene.speed = 1; });
      await plain.waitForTimeout(500);
      assert.equal(await plain.locator('.night-beat').count(), 0);
      assert.match(await banners(plain), /CAM 04 · Verger — plus de signal/);
      await plain.close();

      // A night played again from its evening: the page was seen, so the banner comes back in its place.
      const again = await toDesk(held(evening, 2, { 'beat:detector': 1 }));
      await again.evaluate(() => { window.__app.scene.speed = 8; });
      await again.waitForFunction(() => window.__app.scene.sim.cameraLost === 'verger', null, { timeout: 90000 });
      await again.evaluate(() => { window.__app.scene.speed = 1; });
      await again.waitForTimeout(500);
      assert.equal(await again.locator('.night-beat').count(), 0);
      assert.match(await banners(again), /CAM 04 · Verger — plus de signal/);
      await again.close();
      console.log('night 2', side(phone), 'ok');
    }

    if (wants('after')) {
      // Day 3: the notebook says what the night made of it.
      for (const scanned of [true, false]) {
        const page = await open(held(day(3), 2, scanned ? { 'detector:scanned': 1 } : {}), phone);
        const notes = await chiefNotes(page);
        assert.equal(/Nuit 2\. La quatre a coupé\. Le détecteur du Chef a donné ses dix secondes côté verger, et mangé une batterie\. Il est resté sur le bureau\. Il n’est toujours pas à moi\./.test(notes), scanned, notes);
        assert.equal(/Nuit 2\. La quatre a coupé, et le détecteur du Chef est resté éteint sur le bureau\. Il n’est toujours pas à moi\./.test(notes), !scanned, notes);
        assert.doesNotMatch(notes, /trop tard/);
        if (scanned) await shot(page, 'carnet-jour-3-' + side(phone));
        await page.close();
      }
      // Day 5, the baker has said how far the Chief counted: two sentences side by side.
      const echo = await open(held(day(5, { intel: ['chief'] }), 2), phone);
      assert.match(await chiefNotes(echo), /Le boulanger dit que le Chef comptait jusqu’à onze avant de siffler\. Son détecteur s’éteint à dix\./);
      await shot(echo, 'carnet-onze-' + side(phone));
      await echo.close();
      // After his arrival on night 6, the promise of the day it was taken.
      const gate = await open(held(day(7), 2, { 'beat:arrival:chief': 1 }), phone);
      assert.match(await chiefNotes(gate), /Son détecteur est toujours sur mon bureau\. J’avais dit que je le rapporterais\./);
      await gate.close();

      // The Chief's register, free to read at the station: the same line whether the detector was taken or not.
      for (const taken of [false, true]) {
        const at = visit(taken ? held(day(3), 2) : day(3), 'police');
        const page = await open(at, phone);
        await pressThing(page.locator('[data-seal="register"]'));
        const register = page.locator('.seal-register');
        await register.waitFor();
        const lines = await register.locator('li').allInnerTexts();
        assert.equal(lines.findIndex(words => words === 'Détecteur de mouvement du poste. Déposé à la quincaillerie. Prêt jeudi. Jeudi\u00a0: pas prêt. Repasser.'),
          lines.findIndex(words => /Borne d’incendie/.test(words)) + 1, lines.join(' | '));
        const fits = await register.evaluate(n => { const last = n.querySelector('li:last-child').getBoundingClientRect(), box = n.getBoundingClientRect(); return last.bottom <= box.bottom + 1 && last.right <= box.right + 1; });
        assert.ok(fits, 'the register holds its lines on the paper');
        if (taken) await shot(page, 'poste-main-courante-' + side(phone));
        await page.close();
      }

      // The fullest page of the register: his late line about the missing seal comes after it, and the paper holds both.
      const fullest = await open(visit(held(day(5), 2, { 'crossbow:missed': 4 }), 'police'), phone);
      await pressThing(fullest.locator('[data-seal="register"]'));
      const page5 = fullest.locator('.seal-register');
      await page5.waitFor();
      // Six lines since the gun's story wrote the tow truck's half box of shells into it (tools/shells-check.mjs reads that one).
      const six = await page5.locator('li').allInnerTexts();
      assert.equal(six.length, 6, six.join(' | '));
      assert.match(six[1], /Une demi-boîte de cartouches cal\. 12 sur le siège\. Saisie\. Au casier\./);
      assert.match(six[4], /^Détecteur de mouvement du poste\./);
      assert.match(six[5], /manquant\. Carreaux\u00a0: toujours néant\. Se rendre chemin du lavoir\./);
      // The paper's foot curls and is stained: the last line must end above it (seen on the screenshot: it does, with a line to spare).
      const foot = await page5.evaluate(n => { const last = n.querySelector('li:last-child').getBoundingClientRect(), box = n.getBoundingClientRect(); return (box.bottom - last.bottom) / box.height; });
      await shot(fullest, 'poste-main-courante-six-lignes-' + side(phone));
      assert.ok(foot > 0.07, 'the register holds six lines on the paper: ' + foot.toFixed(3));
      await onScreen(fullest, '.seal-read .seal-paper');
      await fullest.close();

      // Dawn of day 7. The detector alone: a report without a seal, and no line for bolts.
      const dawn7 = state => ({ ...state, day: 6, phase: 'morning', hoursLeft: 0, lastNight: report(6) });
      const sheetOf = async page => {
        await page.locator('.chief-report summary').click();
        const sheet = page.locator('.chief-report-sheet');
        // At dawn the report is picked up and held: its paper is there once the hand has it.
        await sheet.waitFor();
        const room = await sheet.evaluate(n => { const last = n.querySelector('.chief-report-close').getBoundingClientRect(), box = n.getBoundingClientRect(); return (box.bottom - last.bottom) / box.height; });
        assert.ok(room >= 0.03, 'the report holds its lines on the paper, with a margin under the last: ' + room.toFixed(3));
        await onScreen(page, '.chief-report-sheet');
        return (await sheet.locator('li, .chief-report-close').allInnerTexts());
      };
      const alone = await open(dawn7(held(day(6), 2)), phone);
      assert.deepEqual(await sheetOf(alone), [
        'Retrait d’un dépôt sans bon, quincaillerie.',
        'Un détecteur de mouvement du poste, retrouvé chez le contrevenant. Réparation non conforme\u00a0: dix secondes.',
        'Fait chemin du lavoir, à l’aube.',
      ]);
      await shot(alone, 'aube-7-pv-detecteur-seul-' + side(phone));
      await alone.close();
      // With the crossbow and every other seal broken: its line sits just before the bolts, and the paper still holds it all.
      const parcels = rackParcels(fresh.seed);
      let full = visit(held(day(4), 2), 'police');
      for (const index of [...parcels.keys()].filter(i => parcels[i].content !== 'crossbow').slice(0, 1)) full = breakSeal(full, index).state;
      full = breakSeal(visit({ ...full, where: 'home', outing: null, day: 5, hoursLeft: DAY_HOURS }, 'police'), parcels.findIndex(p => p.content === 'crossbow')).state;
      const broken = parcels.reduce((bits, _, i) => bits | (1 << i), 0);
      const worst = { ...full, where: 'home', outing: null, flags: { ...full.flags, 'crossbow:broken': broken } };
      const both = await open(dawn7(worst), phone);
      const rows = await sheetOf(both);
      assert.equal(rows.length, 8, rows.join(' | '));
      assert.match(rows[0], /^Bris de scellé n° \d+\.$/);
      assert.equal(rows[5], 'Un détecteur de mouvement du poste, retrouvé chez le contrevenant. Réparation non conforme\u00a0: dix secondes.');
      assert.match(rows[6], /^Carreaux/);
      await shot(both, 'aube-7-pv-complet-' + side(phone));
      await both.close();
      // Never taken: nothing changes, no report.
      const none = await open(dawn7(day(6)), phone);
      assert.equal(await none.locator('.chief-report').count(), 0);
      await none.close();
      // Through day 7 the report lies in the yard, where he left it, and is picked up there.
      const yard = await open({ ...dawn7(held(day(6), 2)), day: 7, phase: 'day', hoursLeft: DAY_HOURS }, phone);
      assert.match((await sheetOf(yard)).join(' '), /Retrait d’un dépôt sans bon, quincaillerie\./);
      await shot(yard, 'jour-7-pv-cour-' + side(phone));
      await yard.close();
      console.log('after', side(phone), 'ok');
    }
  }
  assert.deepEqual(errors, []);
  console.log('detector check ok');
} finally {
  await browser.close();
  await server.close();
}
