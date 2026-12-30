// The shells' trail, seen in a browser: the hulls at dawn and in the refuge, the leads and the cartridge on the map,
// the sales book and the two boxes at the hardware shop, the Chief's register and report, Gérard's slip, and the end
// screen of a house lost with the gun empty.
//   node --import tsx tools/shells-check.mjs [screenshot-directory] [only,…]
// Starts its own dev server on PS_PORT (5208 by default) and stops it when done.
// Steps: dawn, map, shop, papers, end (all by default).
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
import { launch, pressThing } from './browser.mjs';
import { bringBoth } from './reach-hand.mjs';
import { marksClear, pickUp, putBack } from './dawn-things.mjs';
import { breakSeal, rackParcels } from '../src/core/crossbow-search.ts';
import { DAY_HOURS, LOCATIONS } from '../src/core/data/locations.ts';
import { arriveHome, leaveLocation, newGame, prepareSearch, travelTo } from '../src/core/game.ts';
import { shellBoxIndex } from '../src/core/shell-trail.ts';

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
  night, survived: true, kills: { shambler: 12 }, breaches: 1, houseDamage: 0, devicesBroken: 0,
  barricadeDamage: { portail: 4, grange: 0, arriere: 0, verger: 0 }, triggers: 3, autoTriggers: 5,
  bossDefeated: null, durationSeconds: 90, cameraLost: null, traps: {}, ...more,
});
const fresh = newGame(54);
const day = (n, flags = {}, more = {}) => ({ ...fresh, orchard: n > 2 ? 'spared' : 'quiet', shed: n > 4 ? 'freed' : 'quiet', day: n, phase: 'day', where: 'home', hoursLeft: DAY_HOURS, flags, ...more });
/** The morning after `night`, on which the gun fired `fired` times. */
const dawn = (night, fired, flags = {}) => ({ ...day(night, flags), orchard: night > 2 ? 'spared' : 'quiet', phase: 'morning', hoursLeft: 0,
  lastNight: report(night, fired ? { shellsFired: fired, indoorKills: fired } : {}) });
const unwrap = result => { assert.ok(result.ok, JSON.stringify(result.error)); return result.value; };
/** At a place of the village on that day, with nobody on the way. */
const visit = (state, where) => { const there = unwrap(travelTo(state, where)).state; return { ...there, encounter: null, outing: { ...there.outing, major: true } }; };
const COUNTER = shellBoxIndex('hardware');

async function open(state, phone, session = {}) {
  const page = await browser.newPage({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 720 }, hasTouch: phone, isMobile: phone, locale: 'fr-FR', reducedMotion: 'reduce' });
  page.setDefaultTimeout(12000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(([s, kept]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [k, v] of Object.entries(kept)) sessionStorage.setItem('putrid-swarm.' + k, JSON.stringify(v));
    for (const [k, v] of Object.entries({ warned: '1', coach: '1', sound: 'off', lang: 'fr', 'save.v1': JSON.stringify(s) })) localStorage.setItem('putrid-swarm.' + k, v);
  }, [state, session]);
  await page.goto(server.resolvedUrls.local[0]);
  if (phone) await page.locator('.gate button').tap();
  await page.getByRole('button', { name: 'Continuer', exact: true }).click();
  // The scene first, however long a busy machine takes to bring it, then its entrance.
  await page.waitForFunction(() => window.__app && !window.__app.pendingScene && !document.querySelector('.loading, [data-menu-item]'), null, { timeout: 30000 });
  await page.waitForTimeout(900);
  return page;
}
const shot = async (page, name) => { if (output) await page.screenshot({ path: join(output, 'shells-' + name + '.png') }); };
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')));
const side = phone => (phone ? 'mobile' : 'bureau');
const button = (page, name) => page.getByRole('button', { name, exact: true });
const subtitle = (page, words) => page.waitForFunction(text => { const line = document.querySelector('#subtitle'); return line?.textContent === text && line.classList.contains('on'); }, words);
const shellNotes = async page => {
  await page.getByRole('button', { name: /Carnet/ }).first().click();
  const page0 = page.locator('.field-notebook');
  await page0.waitFor();
  const words = (await page0.locator('[data-topic="shells"]').allInnerTexts()).join(' | ');
  return words;
};
/** A node lies whole inside the screen. */
async function onScreen(page, selector) {
  const view = page.viewportSize();
  const [l, t, r, b] = await page.locator(selector).first().evaluate(n => { const q = n.getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom]; });
  assert.ok(l >= -1 && t >= -1 && r <= view.width + 1 && b <= view.height + 1 && b > t, selector + ' on screen: ' + [l, t, r, b]);
}
/** The last line of a written paper ends on the paper. */
const holdsItsLines = paper => paper.evaluate(n => { const last = n.querySelector('li:last-child').getBoundingClientRect(), box = n.getBoundingClientRect(); return last.bottom <= box.bottom + 1 && last.right <= box.right + 1; });
const HULLS = 'Douilles dans le couloir';
const THREE = '3 douilles rouges par terre, jusqu’au pied de l’escalier. Sur chaque culot de laiton, un chiffre frappé\u00a0: 12. Sur le bureau, la boîte bâille, le rabat arraché. Il y reste un coin d’étiquette, à la main\u00a0: «\u00a0Quinc.\u00a0», et un prix.';
const SOME = 'Des douilles rouges par terre, jusqu’au pied de l’escalier. Sur chaque culot de laiton, un chiffre frappé\u00a0: 12. Sur le bureau, la boîte bâille, le rabat arraché. Il y reste un coin d’étiquette, à la main\u00a0: «\u00a0Quinc.\u00a0», et un prix.';
const POCKETED = 'Elle est dans ta poche. Elle sent encore la poudre.';
const TWELVE = 'Du douze. Par ici, on en vend à côté des clous.';
const HULL_NOTE = 'Des douilles plein le couloir. Du 12\u00a0: c’est frappé sur le laiton. La boîte venait de la quincaillerie, il reste le prix dessus. J’en garde une dans la poche.';
const BOOK = ['Le Chef. Détecteur de mouvement, à réparer. Acompte\u00a0: néant.', 'Gérard. 1 boîte cal. 12. “Sur ma note.”', 'Hugo, ch. du lavoir. 1 boîte cal. 12, plus 3 à l’unité. Payé.'];
const HUGO_LINE = 'Hugo. 1 boîte cal. 12, celle de sous la caisse. Entamée. À voir.';
const GAUGE = 'Le tiroir ne restera pas ouvert pour les deux. À gauche, des rouges, comme les tiennes\u00a0: sur le carton, “Calibre 16”. À droite, des vertes\u00a0: “Calibre 12”.';
const IN_POCKET = 'Dans ta poche, la douille du couloir\u00a0: 12.';
const WRONG = 'Du 16. Même couleur, mauvais calibre. Tu tapes à nouveau sur le comptoir. Le tiroir se rouvre.';
const RIGHT = 'Il reste 3 cartouches de 12 dans la boîte verte. Si tu la prends, tu l’inscriras sous la ligne de Gérard.';
const SEIZED = 'Ouverture de la chasse. Dépanneuse, place de l’église, portière ouverte. Une demi-boîte de cartouches cal. 12 sur le siège. Saisie. Au casier.';

try {
  await Promise.all([false, true].map(async phone => {
    if (wants('dawn')) {
      // The dawn of day 3, the gun having fired three times in the night: one more thing found, at the house, not yet picked up.
      const page = await open(dawn(2, 3, { 'shells:fired': 2 }), phone);
      const sheet = page.locator('.morning-mail [data-hull]');
      assert.equal(await sheet.locator('summary').innerText(), HULLS);
      assert.equal((await saved(page)).flags['shells:hull'], undefined);
      assert.equal(await sheet.getAttribute('data-place'), 'house');
      await marksClear(page);
      await pickUp(page, sheet);
      assert.equal(await sheet.locator('p').first().innerText(), THREE);
      // Picking it up writes nothing: the notebook's line says he keeps one.
      assert.equal((await saved(page)).flags['shells:hull'], undefined);
      await onScreen(page, '.morning-mail [data-hull] button');
      await shot(page, 'aube-3-douilles-' + side(phone));
      await button(page, 'Empocher une douille').click();
      assert.equal(await sheet.locator('.hull-pocketed').innerText(), POCKETED);
      assert.equal(await sheet.locator('.held-body button').count(), 0);
      assert.equal((await saved(page)).flags['shells:hull'], 3);
      await subtitle(page, TWELVE);
      await shot(page, 'aube-3-empochee-' + side(phone));
      await putBack(page);
      await marksClear(page);
      await page.close();

      // The fullest dawn there is, that of day 4 (her note, the three bags, the hooves, the window across the street):
      // the hulls are one more mark on the picture, and none covers another.
      const full = await open(dawn(3, 5, { 'shells:fired': 3, 'epic.neighbor': 1 }), phone);
      const titles = await full.locator('.morning-mail > details > summary').allInnerTexts();
      assert.ok(titles.includes(HULLS) && titles.length >= 4, titles.join(' | '));
      await marksClear(full);
      // Held, the sheet carries its own button, on the sheet and on the screen, desktop and upright phone alike.
      const held5 = await pickUp(full, full.locator('.morning-mail [data-hull]'));
      const pocket = held5.locator('.held-body button');
      // A busy machine may still be raising the sheet.
      await full.waitForFunction(n => {
        const b = n.getBoundingClientRect(), box = n.closest('dialog').getBoundingClientRect();
        return b.top >= box.top - 1 && b.bottom <= box.bottom + 1 && b.height >= 43.5;
      }, await pocket.elementHandle()).catch(() => assert.fail('the button lies on the held sheet, 44 px high'));
      await onScreen(full, '.morning-mail [data-hull] .held-body button');
      await shot(full, 'aube-4-feuillets-' + side(phone));
      await full.close();

      // Fired on night 1: the dawn of day 2 keeps its two new sheets, and the hulls wait for the next morning.
      const early = await open(dawn(1, 2, { 'shells:fired': 1 }), phone);
      assert.equal(await early.locator('[data-hull]').count(), 0);
      assert.equal(await early.locator('.morning-mail > details').count(), 2);
      await early.close();
      const held = await open(day(2, { 'shells:fired': 1 }, { lastNight: report(1, { shellsFired: 2 }) }), phone);
      assert.equal(await held.locator('[data-hull]').count(), 0);
      await held.close();
      const next = await open(dawn(2, 0, { 'shells:fired': 1 }), phone);
      await pickUp(next, next.locator('.morning-mail [data-hull]'));
      assert.equal(await next.locator('.morning-mail [data-hull] p').first().innerText(), SOME);
      await next.close();
      // A night that fired nothing leaves nothing.
      const quiet = await open(dawn(2, 0), phone);
      assert.equal(await quiet.locator('[data-hull]').count(), 0);
      await quiet.close();
      console.log('dawn', side(phone), 'ok');
    }

    if (wants('map')) {
      // Nothing read: the map shows no cartridge and no lead, on any place that holds shells.
      const blank = await open(day(3), phone);
      await button(blank, 'Prendre le break').click();
      for (const place of ['hardware', 'garage', 'police']) {
        const pin = blank.locator(`[data-pin="${place}"]`);
        await pin.waitFor();
        assert.equal(await pin.locator('[data-lead="shells"]').count(), 0, place);
        await pin.click();
        await blank.locator('.map-card h3').waitFor();
        assert.equal(await blank.locator('.map-card .res.shells').count(), 0, place + ' shows no cartridge before its trail is read');
      }
      await shot(blank, 'carte-sans-piste-' + side(phone));
      await blank.close();

      // Day 3 at the refuge, the sheet left shut at dawn: the hulls wait behind the front door, picked up from the yard, and one is pocketed there.
      const page = await open(day(3, { 'shells:fired': 2 }, { lastNight: report(2, { shellsFired: 3 }) }), phone);
      const item = page.locator('.yard-things [data-hull]');
      assert.equal(await item.locator('summary').innerText(), 'Douilles dans le couloir');
      assert.equal(await item.evaluate(node => node.classList.contains('held-read')), false);
      await pickUp(page, item);
      assert.equal(await item.locator('p').first().innerText(), THREE);
      await shot(page, 'refuge-douilles-' + side(phone));
      await button(page, 'Empocher une douille').click();
      assert.equal(await item.locator('.hull-pocketed').innerText(), POCKETED);
      // His line is said, and written on the sheet that is in front of the subtitle band.
      await subtitle(page, TWELVE);
      assert.equal((await item.locator('.hull-said').innerText()).replace(/\u00a0/g, ' '), '« ' + TWELVE + ' »');
      assert.equal((await saved(page)).flags['shells:hull'], 3);
      // Put back, the yard is still there under it, and the sheet is marked as read.
      await putBack(page);
      assert.equal(await item.evaluate(node => node.isConnected && node.classList.contains('held-read')), true);
      assert.ok((await shellNotes(page)).includes(HULL_NOTE));
      await shot(page, 'carnet-douille-' + side(phone));
      await button(page, 'Refermer').click();
      // The hardware shop's pin asks its question, and its card now shows the cartridge. The two other places say nothing yet.
      await button(page, 'Prendre le break').click();
      const pin = page.locator('[data-pin="hardware"]');
      await pin.waitFor();
      assert.equal(await pin.locator('[data-lead="shells"]').textContent(), 'Du 12\u00a0?');
      assert.equal(await page.locator('[data-pin="garage"] [data-lead="shells"]').count(), 0);
      assert.equal(await page.locator('[data-pin="police"] [data-lead="shells"]').count(), 0);
      await pin.click();
      await page.locator('.map-card .res.shells').waitFor();
      await page.waitForTimeout(700);
      const slip = page.locator('.map-shell-lead');
      await onScreen(page, '.map-shell-lead .stash-time');
      assert.ok(await slip.evaluate(n => n.getBoundingClientRect().bottom <= n.closest('.map-details').getBoundingClientRect().bottom + 1));
      await shot(page, 'carte-du-12-' + side(phone));
      await page.close();

      // The whole trail read: each pin has its line, the police's from day 3.
      const all = await open(day(3, { 'shells:hull': 3, 'shells:bookRead': 1, 'shells:seizureRead': 3 }), phone);
      await button(all, 'Prendre le break').click();
      await all.locator('[data-pin="police"]').waitFor();
      assert.deepEqual(await Promise.all(['hardware', 'garage', 'police'].map(place => all.locator(`[data-pin="${place}"] [data-lead="shells"]`).textContent())),
        ['Du 12\u00a0?', 'La boîte de Gérard', 'L’autre moitié']);
      await all.waitForTimeout(700);
      await shot(all, 'carte-trois-pistes-' + side(phone));
      await all.close();

      // Day 2, two leads on the hardware shop's pin: the counter for a failing camera, and the question of the gauge.
      const two = await open(day(2, { 'camera:failingSeen': 2, 'shells:bookRead': 1 }), phone);
      await button(two, 'Prendre le break').click();
      const both = two.locator('[data-pin="hardware"] .map-cache');
      await both.first().waitFor();
      assert.deepEqual(await both.allTextContents(), ['Les dépôts, au comptoir', 'Du 12\u00a0?']);
      const boxes = await both.evaluateAll(nodes => nodes.map(n => { const r = n.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, getComputedStyle(n).visibility, n.scrollWidth <= n.clientWidth + 1]; }));
      const view = two.viewportSize();
      for (const [l, t, r, b, visibility, whole] of boxes) assert.ok(l >= 0 && r <= view.width && b > t && visibility === 'visible' && whole, 'each lead is whole on screen: ' + [l, t, r, b, visibility, whole]);
      assert.ok(boxes[1][1] >= boxes[0][3] - 1, 'the second lead sits under the first');
      await two.waitForTimeout(700);
      await shot(two, 'carte-deux-pistes-' + side(phone));
      await two.close();
      console.log('map', side(phone), 'ok');
    }

    if (wants('shop')) {
      // Day 1 at the hardware shop: the sales book lies on the counter, free to read.
      const start = visit(day(1), 'hardware');
      const page = await open(start, phone);
      const spot = page.locator('[data-seal="book"]');
      assert.match(await spot.innerText(), /Cahier de caisse\s*Lecture libre/i);
      // On the lot itself, once there, the cartridge shows as before.
      assert.equal(await page.locator(`[data-spot="${COUNTER}"] .res.shells`).count(), 1);
      await shot(page, 'quincaillerie-comptoir-' + side(phone));
      await pressThing(spot);
      const paper = page.locator('.cash-book');
      await paper.waitFor();
      assert.equal(await paper.locator('h3').innerText(), 'Cahier de caisse');
      assert.deepEqual(await paper.locator('li').allInnerTexts(), BOOK);
      assert.ok(await holdsItsLines(paper), 'the book holds its lines on the paper');
      assert.equal(await page.locator('.cash-book-said').innerText(), '«\u00a0Gérard, à crédit. Lui.\u00a0»');
      await onScreen(page, '.seal-read .seal-paper');
      const read = await saved(page);
      assert.equal(read.flags['shells:bookRead'], 1);
      assert.equal(read.hoursLeft, start.hoursLeft);
      await page.waitForTimeout(500);
      await shot(page, 'quincaillerie-cahier-' + side(phone));
      await button(page, 'Reprendre la fouille').click();
      await paper.waitFor({ state: 'detached' });
      // Read again: the page, without his remark.
      await pressThing(spot);
      await paper.waitFor();
      assert.equal(await page.locator('.cash-book-said').count(), 0);
      await button(page, 'Reprendre la fouille').click();
      await paper.waitFor({ state: 'detached' });

      // The till says what lies in it. The instruction is an optional hint.
      await pressThing(page.locator(`[data-spot="${COUNTER}"]`));
      const sheet = page.locator('.salvage-sheet');
      assert.match(await sheet.innerText(), /Une pile de secours et une boîte de cartouches/);
      assert.doesNotMatch(await sheet.innerText(), /Comptez les coups/);
      await sheet.locator('.salvage-hint').click();
      assert.match(await sheet.innerText(), /Comptez les coups/);
      await sheet.locator('.salvage-hint').click();
      await bringBoth(page);
      const reveal = page.locator('.salvage-reveal');
      await reveal.waitFor();
      assert.equal(await sheet.locator('h3').innerText(), 'Deux boîtes au fond du tiroir');
      assert.equal(await reveal.locator('.salvage-choice').getAttribute('aria-label'), GAUGE);
      assert.equal(await sheet.locator('.till-entry').innerText(), BOOK[2]);
      assert.deepEqual(await reveal.locator('.carton-number').allTextContents(), ['16','12']);
      assert.deepEqual(await reveal.locator('button').allInnerTexts(), ['CAL.\n16\nPrendre les rouges', 'CAL.\n12\nPrendre les vertes']);
      // Neither answer is under the key that was holding the hand in.
      assert.equal(await page.evaluate(() => document.activeElement?.tagName), 'H3');
      assert.deepEqual((await saved(page)).locations.hardware.searched, []);
      for (const name of ['Prendre les rouges', 'Prendre les vertes']) assert.ok(await button(page, name).isVisible());
      await onScreen(page, '.salvage-choice');
      await shot(page, 'quincaillerie-deux-boites-' + side(phone));
      // The red ones: a quarter of an hour, the reason why, and the green ones still to take.
      await button(page, 'Prendre les rouges').click();
      assert.equal(await sheet.locator('.salvage-clue').innerText(), WRONG);
      assert.match(await sheet.locator('.salvage-status').innerText(), /−15 min/);
      assert.deepEqual(await reveal.locator('button').allInnerTexts(), ['CAL.\n12\nPrendre les vertes']);
      const strayed = await saved(page);
      assert.equal(strayed.flags['shells:strayed'], 1);
      assert.equal(strayed.hoursLeft, start.hoursLeft - 0.5 - 0.25);
      assert.deepEqual(strayed.locations.hardware.searched, []);
      await shot(page, 'quincaillerie-rouges-' + side(phone));
      await button(page, 'Prendre les vertes').click();
      assert.equal(await sheet.locator('.salvage-clue').innerText(), RIGHT);
      assert.equal(await reveal.locator('.till-rounds i').count(), 3);
      await onScreen(page, '.salvage-reveal button');
      await shot(page, 'quincaillerie-vertes-' + side(phone));
      await button(page, 'Emporter la boîte').click();
      await page.locator('.salvage-case').waitFor({ state: 'detached' });
      const after = await saved(page);
      assert.deepEqual(after.locations.hardware.searched, [COUNTER]);
      assert.equal(after.outing.shells, 3);
      assert.equal(after.flags['shells:boxVisit'], 1);
      assert.equal(after.flags['shells:strayed'], 1);
      assert.equal(after.hoursLeft, start.hoursLeft - 0.5 - 0.25);
      // The book is as he found it for the rest of this visit: his line is written on the way out.
      await pressThing(spot);
      await paper.waitFor();
      assert.deepEqual(await paper.locator('li').allInnerTexts(), BOOK);
      await button(page, 'Reprendre la fouille').click();
      await paper.waitFor({ state: 'detached' });
      const notes = await shellNotes(page);
      for (const words of ['La caisse du quincaillier est bloquée, il notait tout à la main. Gérard lui doit une boîte de 12. Moi, j’avais payé\u00a0: une boîte, et trois à l’unité.',
        'Du 16 dans le tiroir du quincaillier, rouges comme les miennes. J’ai failli.', 'J’ai marqué la boîte sur son cahier. Si jamais il rouvre.']) assert.ok(notes.includes(words), notes);
      await shot(page, 'carnet-cartouches-' + side(phone));
      await page.close();

      // A later visit: his own line, in another hand, under Gérard's and his first.
      const home = unwrap(arriveHome(unwrap(leaveLocation(unwrap(prepareSearch(start, COUNTER)).graded('clean').state)).state)).state;
      const back = await open(visit({ ...home, day: 2, hoursLeft: DAY_HOURS }, 'hardware'), phone);
      await pressThing(back.locator('[data-seal="book"]'));
      const again = back.locator('.cash-book');
      await again.waitFor();
      assert.deepEqual(await again.locator('li').allInnerTexts(), [...BOOK, HUGO_LINE]);
      assert.equal(await again.locator('li.seal-register-late').innerText(), HUGO_LINE);
      assert.ok(await holdsItsLines(again), 'the book holds four lines on the paper');
      await back.waitForTimeout(500);
      await shot(back, 'quincaillerie-cahier-quatre-lignes-' + side(phone));
      await back.close();

      // With a hull in his pocket the card says so, and the green box taken straight costs the search and nothing more.
      const pocket = visit(day(3, { 'shells:hull': 3 }), 'hardware');
      const straight = await open(pocket, phone);
      await pressThing(straight.locator(`[data-spot="${COUNTER}"]`));
      await bringBoth(straight);
      const card = straight.locator('.salvage-reveal');
      await card.waitFor();
      assert.equal(await card.locator('.salvage-choice').getAttribute('aria-label'), GAUGE);
      assert.equal(await straight.locator('.till-hull').innerText(), IN_POCKET);
      await shot(straight, 'quincaillerie-deux-boites-douille-' + side(phone));
      await button(straight, 'Prendre les vertes').click();
      assert.equal(await straight.locator('.salvage-clue').innerText(), RIGHT);
      await button(straight, 'Emporter la boîte').click();
      await straight.locator('.salvage-case').waitFor({ state: 'detached' });
      const taken = await saved(straight);
      assert.equal(taken.hoursLeft, pocket.hoursLeft - 0.5);
      assert.equal(taken.flags['shells:strayed'], undefined);
      assert.equal(taken.outing.shells, 3);
      await straight.close();
      console.log('shop', side(phone), 'ok');
    }

    if (wants('papers')) {
      // The Chief's register on day 3: the seizure sits between the bicycle and the crossbow.
      const station = await open(visit(day(3), 'police'), phone);
      await pressThing(station.locator('[data-seal="register"]'));
      const register = station.locator('.seal-register');
      await register.waitFor();
      const lines = await register.locator('li').allInnerTexts();
      assert.equal(lines.length, 5, lines.join(' | '));
      assert.match(lines[0], /^Bicyclette/);
      assert.equal(lines[1], SEIZED);
      assert.match(lines[2], /^Pleine lune\. Chemin des bois\./);
      assert.ok(await holdsItsLines(register), 'the register holds its lines on the paper');
      await onScreen(station, '.seal-read .seal-paper');
      assert.equal((await saved(station)).flags['shells:seizureRead'], 3);
      await station.waitForTimeout(500);
      await shot(station, 'poste-main-courante-' + side(phone));
      await button(station, 'Reprendre la fouille').click();
      assert.ok((await shellNotes(station)).includes('Main courante\u00a0: une demi-boîte de 12 saisie dans la dépanneuse, portière ouverte. L’autre moitié de la boîte de Gérard est au casier du poste.'));
      await station.close();

      // The fullest page: the missing seal, then the shells missing from the locker, both written on a later day.
      const emptied = { 'crossbow:missed': 4, 'shells:lockerDay': 4, 'shells:lockerCount': 4 };
      const fullest = await open(visit(day(5, emptied), 'police'), phone);
      await pressThing(fullest.locator('[data-seal="register"]'));
      const page7 = fullest.locator('.seal-register');
      await page7.waitFor();
      const seven = await page7.locator('li').allInnerTexts();
      assert.equal(seven.length, 7, seven.join(' | '));
      assert.match(seven[5], /manquant\. Carreaux\u00a0: toujours néant\./);
      assert.equal(seven[6], 'Casier\u00a0: 4 cartouches cal. 12 en moins. Propriétaire à aviser.');
      const foot = await page7.evaluate(n => { const last = n.querySelector('li:last-child').getBoundingClientRect(), box = n.getBoundingClientRect(); return (box.bottom - last.bottom) / box.height; });
      await fullest.waitForTimeout(500);
      await shot(fullest, 'poste-main-courante-sept-lignes-' + side(phone));
      assert.ok(foot > 0.05, 'the register holds seven lines on the paper: ' + foot.toFixed(3));
      await fullest.close();
      // The day it was emptied, nothing is written yet.
      const sameDay = await open(visit(day(4, { 'shells:lockerDay': 4, 'shells:lockerCount': 4 }), 'police'), phone);
      await pressThing(sameDay.locator('[data-seal="register"]'));
      await sameDay.locator('.seal-register').waitFor();
      assert.equal(await sameDay.locator('.seal-register li').count(), 5);
      await sameDay.close();

      // Dawn of day 7: the report he writes for the crossbow counts the shells too, just before the bolts.
      const parcels = rackParcels(fresh.seed);
      const crossbow = breakSeal(visit(day(5, { 'shells:lockerDay': 4, 'shells:lockerCount': 4 }), 'police'), parcels.findIndex(p => p.content === 'crossbow')).state;
      const dawn7 = { ...crossbow, where: 'home', outing: null, day: 6, phase: 'morning', hoursLeft: 0, lastNight: report(6) };
      const pv = await open(dawn7, phone);
      await pickUp(pv, pv.locator('.chief-report'));
      const rows = await pv.locator('.chief-report-sheet li').allInnerTexts();
      assert.equal(rows.at(-2), 'Cartouches cal. 12\u00a0: 4, non représentées.');
      assert.match(rows.at(-1), /^Carreaux/);
      const room = await pv.locator('.chief-report-sheet').evaluate(n => { const last = n.querySelector('.chief-report-close').getBoundingClientRect(), box = n.getBoundingClientRect(); return (box.bottom - last.bottom) / box.height; });
      assert.ok(room >= 0.03, 'the report holds its lines on the paper: ' + room.toFixed(3));
      await onScreen(pv, '.chief-report-sheet');
      await shot(pv, 'aube-7-pv-cartouches-' + side(phone));
      await pv.close();
      // Shells alone open no report.
      const none = await open({ ...day(6, { 'shells:lockerDay': 4, 'shells:lockerCount': 4 }), phase: 'morning', hoursLeft: 0, lastNight: report(6) }, phone);
      assert.equal(await none.locator('.chief-report').count(), 0);
      await none.close();

      // Dawn of day 5: Gérard's slip names the shells he counted, and the notebook sets it beside the sales book.
      const billed = { bills: 1, 'bills:springs': 1, 'bills:supplies': 1, 'bills:shells': 3, 'shells:bookRead': 1 };
      const slip = await open({ ...day(4, billed), phase: 'morning', hoursLeft: 0, lastNight: report(4, { mechanicStoppedAt: 'portail' }) }, phone);
      await pickUp(slip, slip.locator('.mechanic-invoice'));
      const table = await slip.locator('.mechanic-invoice tbody tr').allInnerTexts();
      assert.deepEqual(table.map(row => row.replace(/\s+/g, ' ')), ['Ressort 1', 'Fournitures prises à l’atelier 1', 'Cartouches cal. 12 3']);
      await onScreen(slip, '.mechanic-invoice-sheet');
      await shot(slip, 'aube-5-feuillet-' + side(phone));
      await slip.close();
      const noted = await open({ ...day(5, billed), lastNight: report(4, { mechanicStoppedAt: 'portail' }) }, phone);
      assert.ok((await shellNotes(noted)).includes('Gérard m’a compté ses cartouches. Celles qu’il doit encore au quincaillier.'));
      await noted.close();
      console.log('papers', side(phone), 'ok');
    }

    if (wants('end')) {
      // Night 5 lost with the gun empty, a hull in his pocket and the till never searched: the sentence, and the morning offered again.
      const morning = day(5, { 'shells:fired': 3, 'shells:hull': 4 }, { shells: 3 });
      const fallen = { ...morning, shells: 0, hoursLeft: 0, lastNight: report(5, { survived: false, dry: true, shellsFired: 3 }) };
      const toEnd = async (state, session) => {
        const page = await open({ ...state, phase: 'day' }, phone, session);
        await page.evaluate(async lost => {
          const app = window.__app;
          app.state = lost;
          const flow = await import('/src/scenes/flow.ts');
          flow.goEnd(app);
        }, { ...state, phase: 'lost' });
        await page.locator('.end-story').waitFor();
        return page;
      };
      const page = await toEnd(fallen, { daybreak: morning, evening: { ...morning, hoursLeft: 0 } });
      // It comes straight after the sentence of the empty gun; whatever else the week left unsaid follows it.
      assert.ok((await page.locator('.end-story').innerText()).startsWith(
        'Nuit 5. Ils sont entrés, et le fusil a fait clic. Les écrans sont restés allumés un moment. Sous la caisse de la quincaillerie, il restait une boîte.'));
      const actions = await page.locator('.end-actions button').allTextContents();
      assert.ok(actions.includes('Rejouer cette nuit') && actions.includes('Reprendre au matin'), actions.join(' | '));
      await onScreen(page, '.end-actions');
      await shot(page, 'fin-fusil-vide-' + side(phone));
      await button(page, 'Reprendre au matin').click();
      await page.waitForFunction(() => { const s = JSON.parse(localStorage.getItem('putrid-swarm.save.v1')); return s.phase === 'day' && s.day === 5 && s.shells === 3 && s.hoursLeft === 12; });
      await page.close();
      // Lost with shells left: night 5 offers its evening only, and no box is named.
      const beaten = await toEnd({ ...fallen, shells: 2, lastNight: report(5, { survived: false }) }, { daybreak: morning, evening: { ...morning, hoursLeft: 0 } });
      assert.doesNotMatch(await beaten.locator('.end-story').innerText(), /quincaillerie|Gérard|casier/);
      const offered = await beaten.locator('.end-actions button').allTextContents();
      assert.ok(offered.includes('Rejouer cette nuit') && !offered.includes('Reprendre au matin'), offered.join(' | '));
      await beaten.close();
      console.log('end', side(phone), 'ok');
    }
  }));
  assert.deepEqual(errors, []);
  console.log('shells check ok');
} finally {
  await browser.close();
  await server.close();
}
