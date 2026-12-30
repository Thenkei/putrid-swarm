// The tins on a wire, seen in a browser: the stake by the wagon on day 1, the idea and « The tins » lived on the yard on day 2,
// the page at the first crossing of night 2 and the count that stands once the orchard has no picture, the wire
// strung too low, the wire beside the Chief's detector, then the sheet at the dawn of day 3 and the tins back.
//   node --import tsx tools/rattle-check.mjs [screenshot-directory] [only,…]
// Starts its own dev server on PS_PORT (5208 by default) and stops it when done.
// Steps: yard, panel, night, low, both, dawn (all by default).
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
import { launch } from './browser.mjs';
import { marksClear, pickUp, putBack } from './dawn-things.mjs';
import { BARRICADE } from '../src/core/data/devices.ts';
import { DAY_HOURS, LOCATIONS } from '../src/core/data/locations.ts';
import { newGame } from '../src/core/game.ts';
import { noteFailingCamera } from '../src/core/orchard.ts';
import { pokeTins, RATTLE_HOURS, rigRattle, withRattleNight } from '../src/core/rattle.ts';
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

const fresh = newGame(54);
const day = (n, more = {}) => ({ ...fresh, orchard: n > 2 ? 'spared' : 'quiet', day: n, phase: 'day', where: 'home', hoursLeft: DAY_HOURS, ...more });
const withIdea = state => pokeTins(noteFailingCamera(state)).state;
const CASE = LOCATIONS.hardware.spots.findIndex(spot => spot.key === 'detector');
/** The Chief's detector on the desk since day 2. */
const held = state => ({ ...state, locations: { ...state.locations, hardware: { ...state.locations.hardware, searched: [CASE] } }, flags: { ...state.flags, 'detector:day': 2 } });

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
const shot = async (page, name) => { if (output) await page.screenshot({ path: join(output, 'rattle-' + name + '.png') }); };
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')));
const side = phone => (phone ? 'mobile' : 'bureau');
const button = (page, name) => page.getByRole('button', { name, exact: true });
const subtitle = (page, words) => page.waitForFunction(text => { const line = document.querySelector('#subtitle'); return line?.textContent === text && line.classList.contains('on'); }, words);
/** A hand on the tins, from the keyboard: their place in the picture is a control of its own. */
const poke = async page => { await page.locator('.tins-poke').focus(); await page.keyboard.press('Enter'); };
/** A node lies whole inside the screen. */
async function onScreen(page, selector) {
  const view = page.viewportSize();
  const [l, t, r, b] = await page.locator(selector).first().evaluate(n => { const q = n.getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom]; });
  assert.ok(l >= -1 && t >= -1 && r <= view.width + 1 && b <= view.height + 1 && b > t, selector + ' on screen: ' + [l, t, r, b]);
}
const boxOf = (page, selector) => page.locator(selector).first().evaluate(n => { const q = n.getBoundingClientRect(); return { l: q.left, t: q.top, r: q.right, b: q.bottom }; });

const IDEA = 'Mon radar de recul. Ça sonne quand je vois pas derrière. Et la quatre qui voit plus grand-chose… Ça me donne une idée.';
const STAKE = 'Deux boîtes de conserve sur un piquet, au bord du gravier. Ton radar de recul\u00a0: quand elles sonnent, c’est que le pare-chocs y est.';
const PANEL = 'Les boîtes sont dans ta main, le piquet sous le bras.';
const RING = /Les boîtes.*CAM 04 · Verger.*Verger\. Les deux boîtes se cognent\u00a0: quelqu’un vient de passer la haie\. Tant que le fil tient, chaque passage sonne, et tu l’entends du bureau, quelle que soit la caméra\. Il compte ceux qui entrent\. Il ne dit pas où ils vont\..*Ce qui court ne s’arrêtera pas pour un fil\./is;
const NOBODY = /Les boîtes.*CAM 04 · Verger.*Verger\. Les boîtes se cognent\. La quatre montre la haie, l’herbe, le fil par terre\. Personne\..*À la cheville, il a suffi de peu\. Il ne sonnera plus cette nuit\./is;

/** Night 2 from its evening, doors reinforced so nobody gets in while the pages are read. */
const start = layout(newGame(42), 2);
const strong = { level: 1, hp: BARRICADE.maxHp[1] };
const evening = (sector, height, more = state => state) => {
  const yard = { ...start.yard, barricades: { portail: strong, grange: strong, arriere: strong, verger: strong } };
  const home = withIdea({ ...start, yard, day: 2, phase: 'day', where: 'home', hoursLeft: RATTLE_HOURS, orchard: 'quiet', inventory: { ...start.inventory, wire: 2, battery: 2 } });
  const rigged = sector ? rigRattle(home, sector, height) : home;
  assert.ok(rigged, 'the wire can be strung');
  return more({ ...rigged, hoursLeft: 0 });
};
async function toDesk(state, phone) {
  const page = await open(state, phone);
  await button(page, 'Attendre la nuit').click();
  await button(page, 'Prendre le poste').click();
  await page.waitForFunction(() => window.__app.scene.sim);
  return page;
}
const speed = (page, n) => page.evaluate(v => { window.__app.scene.speed = v; }, n);
const sim = page => page.evaluate(() => { const s = window.__app.scene.sim; return { time: s.time, wave: s.waveIndex, lost: s.cameraLost, rings: s.rattleRings, seen: s.rattleSeen, fate: s.rattleFate }; });
const nextPage = async page => {
  await speed(page, 8);
  await page.waitForSelector('.beat-page', { timeout: 90000 });
  await speed(page, 1);
  await page.waitForTimeout(700);
  return page.locator('.night-beat').innerText();
};
const turn = async page => { await page.keyboard.press('Enter'); await page.locator('.night-beat').waitFor({ state: 'detached' }); };
const untilLost = async page => {
  await speed(page, 8);
  await page.waitForFunction(() => window.__app.scene.sim.cameraLost === 'verger', null, { timeout: 90000 });
  await speed(page, 1);
};

try {
  for (const phone of [false, true]) {
    if (wants('yard')) {
      // Day 1: two tins on a stake by the wagon. They ring under the hand and give nothing; no fold, no wire.
      const page = await open(day(1), phone);
      await page.locator('.tins-poke').waitFor({ state: 'attached' });
      assert.equal(await page.locator('.rattle-plan').count(), 0);
      const box = await boxOf(page, '.tins-poke');
      // At phone width the whole desk is drawn at a third of its size, the tins with it.
      const least = phone ? 3 : 12;
      assert.ok(box.r - box.l > least && box.b - box.t > least, 'the tins have a place in the picture: ' + JSON.stringify(box));
      if (!phone) {
        await page.mouse.move((box.l + box.r) / 2, (box.t + box.b) / 2);
        await page.waitForFunction(words => document.querySelector('.info-card')?.textContent.includes(words), STAKE);
        assert.match(await page.locator('.info-card').innerText(), /^Les boîtes/i);
      }
      await shot(page, 'jour-1-piquet-' + side(phone));
      await poke(page);
      await page.waitForTimeout(300);
      assert.equal((await saved(page)).flags['rattle:idea'], undefined);
      assert.equal(await page.locator('dialog.wire-scene').count(), 0, 'the tins open nothing before the idea');
      assert.equal(await page.locator('[data-lying="tins"]').count(), 0);
      await page.close();
      console.log('yard', side(phone), 'ok');
    }

    if (wants('panel')) {
      // Day 2, the camera's screen never picked up: a reversing radar and nothing more.
      const page = await open(day(2), phone);
      await poke(page);
      await page.waitForTimeout(300);
      assert.equal(await page.locator('dialog.wire-scene').count(), 0);
      // The screen picked up from the Tonight card, the orchard seen to jump: the announcement leads it, and the notebook keeps it.
      const fold = page.locator('.rattle-plan');
      assert.equal(await fold.locator('summary').innerText(), 'Caméra instable · Verger');
      const sheet = await pickUp(page, fold);
      const lines = await sheet.locator('p').allInnerTexts();
      assert.equal(lines[0], 'Deux fois avant l’aube, l’image de la quatre a décroché. Une seconde de neige, puis le verger, comme si de rien n’était.');
      assert.equal(lines.length, 3, 'what happened, what the screen shows, where such a thing is taken');
      await page.waitForFunction(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['camera:failingSeen'] === 2);
      await shot(page, 'jour-2-ecran-' + side(phone));
      // Escape puts it back: the screen is still on the card, looked at, and the keyboard is on it again.
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('dialog.held-sheet[open]'));
      assert.ok(await fold.evaluate(node => node.isConnected && node.classList.contains('held-read') && node.querySelector('summary') === document.activeElement), 'put back, the screen keeps its place and the focus');
      await pickUp(page, fold);
      await putBack(page);
      await page.waitForFunction(() => document.activeElement?.matches('.rattle-plan > summary'));
      assert.equal((await saved(page)).flags['epic.found.cameraFlicker'], 1, 'the notebook keeps it');
      // A hand on the tins now gives the idea, once, in Hugo's voice: « The tins » opens on the yard itself.
      await poke(page);
      const scene = page.locator('dialog.wire-scene[open]');
      await scene.waitFor();
      assert.equal((await saved(page)).flags['rattle:idea'], 1);
      assert.equal((await scene.locator('.find-said').innerText()).replace(/ /g, ' '), '« ' + IDEA + ' »');
      assert.match(await scene.locator('h2').innerText(), /^Les boîtes/i);
      const note = () => scene.locator('.lived-note').innerText();
      assert.ok((await note()).includes(PANEL));
      const rig = scene.locator('[data-wire-act="rig"]');
      assert.equal(await rig.count(), 0, 'the gesture has a hedge in its name: none before one was stood at');
      // The four hedges are pressed where they stand, all in sight at once, each large enough for a finger.
      const names = { portail: 'Portail', grange: 'Grange', arriere: 'Arrière', verger: 'Verger' };
      const hedge = sector => scene.locator(`.room-point[aria-label="${names[sector]}"]`);
      const view = page.viewportSize();
      for (const sector of Object.keys(names)) {
        const [l, t, r, b] = await hedge(sector).evaluate(n => { const q = n.getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom]; });
        assert.ok((l + r) / 2 > 0 && (l + r) / 2 < view.width && (t + b) / 2 > 0 && (t + b) / 2 < view.height, names[sector] + ' is in sight: ' + [l, t, r, b]);
        assert.ok(r - l >= 43.5 && b - t >= 43.5, names[sector] + ' is 44 px: ' + [l, t, r, b]);
      }
      await shot(page, 'jour-2-idee-' + side(phone));
      // Each hedge is read where it stands, by its camera's number; only the orchard's has something small under it.
      const reads = {};
      const told = [await scene.innerText()];
      for (const sector of Object.keys(names)) {
        await hedge(sector).click();
        reads[sector] = await note();
        assert.equal(await rig.textContent(), `Tendre le fil · ${names[sector]} · 15 min`);
        // Escape steps back from the hedge to the whole yard, and does not leave the scene.
        await page.keyboard.press('Escape');
        await hedge(sector).waitFor();
        assert.equal(await scene.count(), 1);
        assert.equal(await rig.count(), 0);
      }
      assert.match(reads.portail, /^La une\. Le portail\./);
      assert.match(reads.grange, /^La deux\. La grange\./);
      assert.match(reads.arriere, /^La trois\. L’arrière\./);
      assert.match(reads.verger, /^La quatre\. Le verger\. Sous la haie, une coulée/);
      await hedge('verger').click();
      assert.equal(await rig.isDisabled(), true, 'nothing is strung before both questions are answered');
      await scene.locator('[data-wire-height="low"]').click();
      assert.match(await note(), /À la cheville\. Ils traînent les pieds\u00a0: pas un ne passera par-dessus\./);
      await scene.locator('[data-wire-height="knee"]').click();
      assert.match(await note(), /Au genou\. Plus dur à tendre, et un nœud de plus\./);
      assert.equal(await scene.locator('[data-wire-height="knee"]').getAttribute('aria-pressed'), 'true');
      assert.equal(await rig.textContent(), 'Tendre le fil · Verger · 15 min');
      assert.equal(await rig.isDisabled(), false);
      // What is offered at the hedge is whole on the screen, with its price, and nothing of it is under the story.
      for (const control of ['[data-wire-height="low"]', '[data-wire-height="knee"]', '[data-wire-act="rig"]', '.wire-price']) await onScreen(page, 'dialog.wire-scene ' + control);
      assert.ok(await rig.evaluate(node => { const q = node.getBoundingClientRect(); return node.contains(document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2)); }), 'the gesture is not covered');
      told.push(await scene.innerText());
      await shot(page, 'jour-2-haie-' + side(phone));
      const before = await saved(page);
      await rig.click();
      const unrig = scene.locator('[data-wire-act="unrig"]');
      await unrig.waitFor();
      assert.match(await note(), /Deux piquets, un fil, les boîtes au milieu\. Tu tires dessus\u00a0: ça s’entend\. Reste à savoir si ça s’entend du bureau\./);
      assert.match(await scene.locator('.room-clock').innerText(), /^−15 min · 07:15/);
      const after = await saved(page);
      assert.equal(after.hoursLeft, before.hoursLeft - RATTLE_HOURS);
      assert.equal(after.inventory.wire, before.inventory.wire - 1);
      assert.deepEqual([after.flags['rattle:sector'], after.flags['rattle:height']], [4, 2]);
      told.push(await scene.innerText());
      await page.waitForTimeout(700);
      await shot(page, 'jour-2-tendu-' + side(phone));
      // Back in the yard: the tins left their stake for the hedge, where the wire is a thing to press, and the Tonight card forecasts it in one line.
      await scene.locator('.lived-leave').click();
      await page.locator('dialog.wire-scene').waitFor({ state: 'detached' });
      assert.equal(await page.locator('.tins-poke').count(), 0);
      assert.equal(await page.locator('.rattle-rigged').textContent(), 'Le fil aux boîtes · Verger');
      const wire = page.locator('[data-lying="wire"] .yard-mark');
      assert.equal(await wire.innerText(), 'Le fil aux boîtes · Verger');
      assert.ok(await wire.evaluate(node => node === document.activeElement), 'leaving the scene gives the keyboard back to the wire in the yard');
      // The Tonight card no longer scrolls, and the notebook stays under the hand.
      assert.ok(await page.locator('.day-actions').evaluate(node => node.scrollHeight <= node.clientHeight + 1), 'the « Cette nuit » card fits its place');
      assert.ok(await page.locator('.notebook-shelf').evaluate(node => {
        const box = node.getBoundingClientRect();
        return node.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
      }), 'the notebook stays under the hand');
      await shot(page, 'jour-2-cour-fil-' + side(phone));
      // Unhooked before dark, everything comes back, and the questions with it.
      await page.locator('.rattle-rigged').click();
      await unrig.waitFor();
      await unrig.click();
      await hedge('portail').waitFor();
      assert.match(await note(), /Tu reprends tout, le quart d’heure avec\u00a0: il fait encore jour\./);
      const back = await saved(page);
      assert.equal(back.hoursLeft, before.hoursLeft);
      assert.equal(back.inventory.wire, before.inventory.wire);
      told.push(await scene.innerText());
      // Nothing of the scene says « vous », and nothing names what goes under the hedge.
      assert.doesNotMatch(told.join('\n'), /\b(vous|votre|vos)\b|lapin|grelot/i);
      // Escape from the whole yard leaves the scene; the tins are back on their stake, under their name.
      await page.keyboard.press('Escape');
      await page.locator('dialog.wire-scene').waitFor({ state: 'detached' });
      const tins = page.locator('[data-lying="tins"] .yard-mark');
      assert.equal(await tins.innerText(), 'Les boîtes');
      assert.ok(await tins.evaluate(node => node === document.activeElement));
      // The yard's keys are still the yard's: R turns it, and opens nothing.
      await page.keyboard.press('KeyR');
      assert.equal(await page.locator('dialog[open]').count(), 0);
      await tins.click();
      await scene.waitFor();
      assert.equal(await scene.locator('.find-said').isVisible(), false, 'the idea is said once');
      await page.close();
      // Day 3: four screens work again, and nothing offers the wire.
      const day3 = await open({ ...withIdea(day(2)), day: 3, orchard: 'spared' }, phone);
      assert.equal(await day3.locator('.wire-panel').count(), 0);
      assert.equal(await day3.locator('.rattle-plan').count(), 0);
      assert.equal(await day3.locator('[data-lying="tins"]').count(), 0);
      await poke(day3);
      await day3.waitForTimeout(300);
      assert.equal(await day3.locator('dialog.wire-scene').count(), 0);
      await day3.close();
      console.log('panel', side(phone), 'ok');
    }

    if (wants('night')) {
      // Night 2, the wire at the orchard at knee height: the page at the first crossing, in the first wave, on a live camera.
      const page = await toDesk(evening('verger', 'knee'), phone);
      const card = await nextPage(page);
      assert.match(card, RING);
      assert.equal(await page.locator('.beat-count').innerText(), '', 'one page');
      const first = await sim(page);
      assert.deepEqual({ lost: first.lost, rings: first.rings }, { lost: null, rings: 1 });
      assert.ok(first.time > 12 && first.time < 20, 'in the first wave: ' + first.time.toFixed(1));
      await onScreen(page, '.beat-page');
      await shot(page, 'nuit-2-page-' + side(phone));
      await page.waitForTimeout(900);
      assert.equal((await sim(page)).time, first.time, 'the night is held while the page is read');
      await turn(page);
      assert.equal(await page.evaluate(() => window.__app.state.flags['beat:rattle']), 1);
      // Every crossing after it is a caption, and nothing else stops the night until the camera goes.
      await speed(page, 4);
      await page.waitForFunction(() => window.__app.scene.sim.rattleRings >= 3, null, { timeout: 60000 });
      await speed(page, 1);
      await page.waitForFunction(() => /ferraille près de la haie · Verger|Les boîtes, côté Verger|Ça sonne encore, côté Verger/.test(document.querySelector('.rattle-caption')?.textContent ?? ''));
      await shot(page, 'nuit-2-legende-' + side(phone));
      await untilLost(page);
      assert.equal(await page.locator('.night-beat').count(), 0, 'no second page for the wire');
      // The orchard has no picture: the count stands at the foot of the monitor, and climbs.
      await page.waitForFunction(() => document.querySelector('.rattle-caption.counting'), null, { timeout: 20000 });
      const count = () => page.locator('.rattle-caption').innerText();
      assert.match(await count(), /^Verger, sans image · passés à la haie\u00a0: \d+$/);
      await speed(page, 4);
      await page.waitForFunction(() => { const s = window.__app.scene.sim; return s.rattleRings - s.rattleSeen >= 2; }, null, { timeout: 60000 });
      await speed(page, 1);
      await page.waitForFunction(() => /passés à la haie\u00a0: [2-9]/.test(document.querySelector('.rattle-caption.counting')?.textContent ?? ''), null, { timeout: 20000 });
      const now = await sim(page);
      assert.equal(now.seen, 5, 'five on the picture before it went');
      await onScreen(page, '.rattle-caption');
      await shot(page, 'nuit-2-compte-' + side(phone));
      await page.close();

      // Played again from its evening: the page was read, so the first ring is a caption.
      const again = await toDesk({ ...evening('verger', 'knee'), flags: { ...evening('verger', 'knee').flags, 'beat:rattle': 1 } }, phone);
      await untilLost(again);
      assert.equal(await again.locator('.night-beat').count(), 0);
      assert.ok((await sim(again)).rings >= 5);
      await again.close();
      console.log('night 2', side(phone), 'ok');
    }

    if (wants('low')) {
      // The wire at the ankle at the orchard: one ring in the quiet at nightfall, for nobody, and its own page.
      const page = await toDesk(evening('verger', 'low'), phone);
      const card = await nextPage(page);
      assert.match(card, NOBODY);
      const dusk = await sim(page);
      assert.deepEqual({ rings: dusk.rings, fate: dusk.fate, lost: dusk.lost }, { rings: 1, fate: 'low', lost: null });
      assert.ok(dusk.time < 12, 'before the first wave sets out: ' + dusk.time.toFixed(1));
      await shot(page, 'nuit-2-cheville-' + side(phone));
      await turn(page);
      await untilLost(page);
      // It never rings again, and nothing counts in the dark.
      assert.equal((await sim(page)).rings, 1);
      assert.equal(await page.locator('.night-beat').count(), 0);
      await page.waitForTimeout(600);
      assert.equal(await page.locator('.rattle-caption.counting').count(), 0);
      await page.close();
      console.log('low', side(phone), 'ok');
    }

    if (wants('both')) {
      // The wire at the orchard and the Chief's detector: the wire's page in the first wave, the detector's when the
      // camera goes, a wave apart; then the count and the scanner side by side at the foot of the same monitor.
      const page = await toDesk(evening('verger', 'knee', held), phone);
      assert.match(await nextPage(page), RING);
      const rang = await sim(page);
      await turn(page);
      assert.match(await nextPage(page), /Canal mort.*CAM 04 · Verger/is);
      const dark = await sim(page);
      assert.equal(dark.lost, 'verger');
      assert.ok(dark.time - rang.time > 20, 'the two pages are a wave apart: ' + (dark.time - rang.time).toFixed(1));
      await turn(page);
      await page.waitForFunction(() => document.querySelector('.rattle-caption.counting') && !document.querySelector('.dead-channel')?.closest('[hidden]'), null, { timeout: 30000 });
      const a = await boxOf(page, '.rattle-caption'), b = await boxOf(page, '.dead-channel');
      assert.ok(a.r <= b.l || a.b <= b.t || a.t >= b.b || a.l >= b.r, 'the count and the scanner do not cover each other: ' + JSON.stringify([a, b]));
      await shot(page, 'nuit-2-fil-et-detecteur-' + side(phone));
      await page.close();

      // The wire at the back door first rings as the outage wave sets out, six seconds before the camera goes: with
      // the detector's page due, the wire's stays unread. One page at that moment, never two.
      const back = await toDesk(evening('arriere', 'knee', held), phone);
      assert.match(await nextPage(back), /Canal mort.*CAM 04 · Verger/is);
      assert.ok((await sim(back)).rings >= 1, 'the back wire had already rung');
      await turn(back);
      await speed(back, 4);
      await back.waitForFunction(at => window.__app.scene.sim.time > at + 12, (await sim(back)).time, { timeout: 30000 });
      await speed(back, 1);
      assert.equal(await back.locator('.night-beat').count(), 0, 'no page follows the detector’s');
      await back.close();

      // Without the detector the same wire has its page as the wave sets out, and the camera goes under Hugo's line.
      const plain = await toDesk(evening('arriere', 'knee'), phone);
      const card = await nextPage(plain);
      assert.match(card, /Les boîtes.*CAM 03 · Arrière.*Arrière\. Les deux boîtes se cognent/is);
      assert.equal((await sim(plain)).lost, null);
      await shot(plain, 'nuit-2-arriere-' + side(phone));
      await turn(plain);
      await untilLost(plain);
      assert.equal(await plain.locator('.night-beat').count(), 0);
      await plain.close();
      console.log('both', side(phone), 'ok');
    }

    if (wants('dawn')) {
      const report = rattle => ({
        night: 2, survived: true, kills: { shambler: 20 }, breaches: 0, houseDamage: 0, devicesBroken: 0,
        barricadeDamage: { portail: 4, grange: 0, arriere: 0, verger: 0 }, triggers: 3, autoTriggers: 5,
        bossDefeated: null, durationSeconds: 150, cameraLost: 'verger', traps: {}, ...(rattle && { rattle }),
      });
      const morning = rattle => {
        const base = withIdea(day(2));
        const state = rattle ? rigRattle(base, rattle.sector, rattle.height) : base;
        return { ...state, phase: 'morning', hoursLeft: 0, lastNight: report(rattle), flags: withRattleNight(state.flags, rattle ? { rattle } : {}) };
      };
      const sheets = [
        ['count', { sector: 'verger', height: 'knee', rings: 12, seen: 5, fate: 'held' }, 'Le fil pend entre ses deux piquets. Les boîtes ont sonné 12 fois. La quatre n’en a montré que 5.'],
        ['low', { sector: 'verger', height: 'low', rings: 1, seen: 1, fate: 'low' }, 'Le fil est dans l’herbe, à la cheville, là où tu l’avais mis. Il a sonné une fois, à la tombée de la nuit, pour personne.'],
        ['elsewhere', { sector: 'portail', height: 'knee', rings: 6, seen: 6, fate: 'torn' }, 'Le fil était côté Portail. Il a sonné 6 fois, pour des gens que tu regardais. Le verger, tu l’as deviné.'],
        ['unstrung', null, 'Les boîtes sont restées sur leur piquet. Cette nuit, le verger, tu l’as deviné.'],
      ];
      for (const [kind, rattle, words] of sheets) {
        const page = await open(morning(rattle), phone);
        const sheet = page.locator(`[data-hedge="${kind}"]`);
        await sheet.waitFor();
        assert.equal(await page.locator('[data-hedge]').count(), 1);
        assert.equal(await sheet.locator('summary').textContent(), 'À la haie');
        // It lies at the hedge, clear of what else that dawn left.
        assert.equal(await sheet.getAttribute('data-place'), 'hedge');
        await marksClear(page);
        await pickUp(page, sheet);
        assert.equal(await sheet.locator('p').textContent(), words);
        await onScreen(page, `[data-hedge="${kind}"] p`);
        await shot(page, 'aube-3-' + kind + '-' + side(phone));
        if (kind === 'count') {
          // Picked up, the sheet writes its two figures in the notebook, on the orchard's page.
          await page.waitForFunction(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.found.rattleCount'] === 1);
          const kept = await saved(page);
          const book = await open({ ...kept, day: 3, phase: 'day', where: 'home', hoursLeft: DAY_HOURS, orchard: 'spared' }, phone);
          await book.getByRole('button', { name: /Carnet/ }).first().click();
          await book.locator('.field-notebook').waitFor();
          assert.match(await book.locator('.field-notebook').innerText(), /12 fois, les boîtes\. La quatre n’en a montré que 5\. Les oreilles ont fait le reste\./);
          await shot(book, 'carnet-compte-' + side(phone));
          await book.close();
        }
        await page.close();
      }
      // Without the idea, and at the dawn of day 2 with its two sheets, the hedge has no sheet.
      const none = await open({ ...day(2), phase: 'morning', hoursLeft: 0, lastNight: report(null) }, phone);
      assert.equal(await none.locator('[data-hedge]').count(), 0);
      await none.close();
      const second = await open({ ...day(1), phase: 'morning', hoursLeft: 0, lastNight: { ...report(null), night: 1, cameraLost: null } }, phone);
      assert.equal(await second.locator('[data-hedge]').count(), 0);
      assert.doesNotMatch(await second.locator('#ui').innerText(), /Écran quatre|décroché/);
      await second.close();
      // Day 3: the tins are back on their stake, and the yard says whose they are.
      const counted = morning(sheets[0][1]);
      const back = await open({ ...counted, day: 3, phase: 'day', hoursLeft: DAY_HOURS, orchard: 'spared' }, phone);
      await back.locator('.tins-poke').waitFor({ state: 'attached' });
      if (!phone) {
        const box = await boxOf(back, '.tins-poke');
        await back.mouse.move((box.l + box.r) / 2, (box.t + box.b) / 2);
        await back.waitForFunction(() => document.querySelector('.info-card')?.textContent.includes('revenues sur leur piquet'));
      }
      await shot(back, 'jour-3-piquet-' + side(phone));
      await back.close();
      console.log('dawn', side(phone), 'ok');
    }
  }
  assert.deepEqual(errors, [], 'no console error');
  console.log('rattle check ok');
} finally {
  await browser.close();
  await server.close();
}
