// The lamp for the man across the street, seen in a browser: the window's plaque and its sill on the morning of
// day 3, the snack on the grocery's pin, the print at the foot of the till with Hugo's line under it, then the sill
// with the print (the right gesture and the two that only look like it, each paid in daylight), and what the night
// and the notebook keep of it.
//   node --import tsx tools/lamp-check.mjs [screenshot-directory] [only,…]
// Starts its own dev server on PS_PORT (5208 by default) and stops it when done.
// Steps: day, night (both by default). The night step waits for the second wave of night 3, twice: a few minutes.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
import { launch, make, pressThing } from './browser.mjs';
import { newGame } from '../src/core/game.ts';

const output = process.argv[2];
const only = process.argv[3]?.split(',');
const wants = step => !only || only.includes(step);
if (output) await mkdir(output, { recursive: true });
const port = Number(process.env.PS_PORT ?? 5208);
const server = await createServer({ server: { host: '127.0.0.1', port, strictPort: true, watch: null, hmr: false }, logLevel: 'error' });
await server.listen();
const browser = await launch();
const errors = [];

async function open(save, phone, lang = 'fr') {
  const page = await browser.newPage({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 720 }, hasTouch: phone, isMobile: phone, locale: lang === 'fr' ? 'fr-FR' : 'en-GB', reducedMotion: 'reduce' });
  page.setDefaultTimeout(9500);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.addInitScript(([state, language]) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [k, v] of Object.entries({ warned: '1', coach: '1', sound: 'off', lang: language, 'save.v1': JSON.stringify(state) })) localStorage.setItem('putrid-swarm.' + k, v);
  }, [save, lang]);
  await page.goto(server.resolvedUrls.local[0]);
  if (phone) await page.locator('.gate button').tap();
  await page.getByRole('button', { name: lang === 'fr' ? /^(▶ )?Continuer$/ : /^(▶ )?Continue$/ }).click();
  return page;
}
const day3 = (flags = {}, hoursLeft = 12) => ({ ...newGame(54), day: 3, where: 'home', hoursLeft, orchard: 'spared', flags });
const shot = async (page, name) => { if (output) await page.screenshot({ path: join(output, 'lamp-' + name + '.png') }); };
const flagOf = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.' + k] ?? 0, key);
const hours = page => page.evaluate(() => window.__app.state.hoursLeft);
/** No two points of a room overlap: each is a thumb wide on a phone. */
async function apart(room) {
  const boxes = await room.locator('.room-point').evaluateAll(points => points.map(point => point.getBoundingClientRect()).map(r => [r.left, r.top, r.right, r.bottom]));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const [a, b] = [boxes[i], boxes[j]];
    assert.ok(a[2] <= b[0] + 1 || b[2] <= a[0] + 1 || a[3] <= b[1] + 1 || b[3] <= a[1] + 1, 'points ' + i + ' and ' + j + ' overlap: ' + JSON.stringify([a, b]));
  }
  return boxes.length;
}
/** The wicket and the man the night finds at it are out of the frame: the board shows the left 46 % of the painting. */
async function heldOnSill(room) {
  const [board, layer] = await Promise.all(['.room-board', '.room-painting'].map(sel => room.locator(sel).evaluate(node => { const r = node.getBoundingClientRect(); return [r.left, r.width]; })));
  assert.ok(Math.abs(board[0] - layer[0]) < 1, 'the painting starts at the board’s left edge');
  assert.ok(Math.abs(board[1] / layer[1] - .46) < .005, 'the board shows 46 % of the painting, got ' + board[1] / layer[1]);
}

async function daySteps(phone) {
  const size = phone ? 'mobile' : 'bureau';
  // ── The morning: a plaque on the house, a sill with nothing to do on it, and a cold ashtray.
  const morning = await open(day3({ 'epic.stoveWrong.lamp': 1 }), phone);
  const plaque = morning.locator('.house-room[data-room=lamp]');
  await plaque.waitFor();
  assert.match(await plaque.innerText(), /^FENÊTRE\s+Le cendrier est sur le rebord$/i);
  assert.equal(await morning.locator('.house-room-calls').count(), 1);
  await shot(morning, 'matin-cour-' + size);
  await plaque.click();
  const sill = morning.locator('.refuge-room');
  assert.equal(await sill.locator('h2').textContent(), 'Fenêtre');
  assert.match(await sill.locator('[role=status]').innerText(), /^Le rebord de la fenêtre du bureau\u00a0: un cendrier, une lampe\.$/);
  assert.equal(await apart(sill), 2);
  await heldOnSill(sill);
  assert.equal(await sill.locator('.room-clock').isVisible(), false);
  await sill.locator('.room-painting > img').evaluate(image => image.decode());
  await shot(morning, 'matin-rebord-' + size);
  await sill.getByRole('button', { name: 'Examiner la lampe', exact: true }).press('Enter');
  // Whoever took the arm off the kitchen's wall lamp on day 2 is told to leave this one whole.
  assert.match(await sill.locator('[role=status]').innerText(), /Elle éclaire le rebord, pas plus loin\. Celle-là, tu la laisses entière\.$/);
  // Nothing is done at the sill this morning: Hugo says so, and points at what is left to look at.
  assert.equal(await sill.locator('.find-said').innerText(), 'Rien à allumer pour l’instant. Et ce cendrier, à côté\u00a0?');
  assert.equal(await sill.locator('.btn-primary').count(), 0);
  await sill.getByText('Vue d’ensemble').click();
  await sill.getByRole('button', { name: 'Examiner le cendrier', exact: true }).press('Enter');
  assert.match(await sill.locator('[role=status]').innerText(), /cendre froide.*le cuistot passe.*Il doit être à son comptoir\.$/s);
  assert.equal(await sill.locator('.find-said').innerText(), 'Rien à allumer ici pour l’instant. Son comptoir, c’est au fond de l’épicerie.');
  assert.equal(await sill.locator('.btn-primary').count(), 0);
  assert.equal(await flagOf(morning, 'found.coldAshtray'), 1);
  // The sill has said what it had to: stepping back, the room says there is nothing to do here and where its thread leads.
  await sill.getByText('Vue d’ensemble').click();
  assert.match(await sill.locator('[role=status]').innerText(), /^Rien à allumer à cette fenêtre pour l’instant\..*au fond de l’épicerie\.$/s);
  await shot(morning, 'matin-cendrier-' + size);
  await sill.getByRole('button', { name: 'Carnet de terrain' }).click();
  assert.match(await morning.locator('.field-notebook [data-topic="photo"] p').innerText(), /^Cendrier froid sur le rebord\. Le cuistot n’est pas passé\./);
  await morning.locator('.field-notebook').getByRole('button', { name: 'Refermer' }).click();
  await sill.getByRole('button', { name: 'Revenir à la cour' }).click();
  // The ashtray seen, the plaque has said its piece and the grocery's pin says where the cook must be.
  await morning.waitForFunction(() => document.querySelector('.house-room[data-room=lamp] small')?.hidden === true);
  assert.equal(await morning.locator('.house-room-calls').count(), 0);
  await morning.getByRole('button', { name: 'Prendre le break', exact: true }).click();
  assert.match(await morning.locator('[data-pin="grocery"]').textContent(), /Sous la caisse/i);
  await shot(morning, 'carte-' + size);
  // ── The grocery: he is not there, his print is. Hugo says one line the first time he reads it.
  await morning.locator('[data-pin="grocery"]').click();
  await morning.locator('.map-actions .btn-primary').click();
  await morning.locator('.btn.skip').click();
  await morning.locator('[data-route=wait]').click();
  const photo = morning.locator('.epic-find[data-find=photo]');
  await photo.waitFor();
  if (await morning.getByRole('button', { name: 'OK', exact: true }).isVisible()) await morning.getByRole('button', { name: 'OK', exact: true }).click();
  await morning.waitForTimeout(550);
  await pressThing(photo);
  const find = morning.locator('.find-dialog');
  // The till has its own picture, not the room enlarged, and the paper he holds up is no longer lying on it.
  const lying = () => find.locator('.till-paper').evaluateAll(sheets => sheets.map(sheet => Number(getComputedStyle(sheet).opacity)));
  assert.match(await find.locator('.room-painting > img').first().getAttribute('src'), /find-till/);
  assert.deepEqual(await lying(), [1, 1]);
  await find.locator('.room-point').nth(0).click();
  assert.deepEqual(await lying(), [0, 1]);
  assert.equal(await find.locator('.find-said').isVisible(), false);
  await find.getByText('Vue d’ensemble').click();
  await find.locator('.room-point').nth(1).click();
  assert.equal(await find.locator('.find-said').innerText(), '«\u00a0Mon cendrier. Pris de chez lui. Bon à savoir.\u00a0»');
  assert.deepEqual(await lying(), [1, 0]);
  await shot(morning, 'tirage-' + size);
  await find.getByRole('button', { name: 'Emporter le tirage', exact: true }).click();
  // Taken, it leaves the bill alone under the till.
  assert.deepEqual(await lying(), [1, 0]);
  await morning.waitForFunction(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.photo'] === 1);
  await morning.keyboard.press('Escape');
  // The print taken, the pin has nothing more to say.
  await morning.locator('.loc-leave button').click();
  await morning.locator('.travel-skip').click();
  await morning.getByRole('button', { name: 'Prendre le break', exact: true }).click();
  assert.doesNotMatch(await morning.locator('[data-pin="grocery"]').textContent(), /Sous la caisse/i);
  await morning.close();

  // ── Back with the print: four points, the hour in the heading, each gesture with its time on its button.
  const back = await open(day3({ 'epic.photo': 1, 'epic.found.coldAshtray': 1 }, 1), phone);
  const calls = back.locator('.house-room[data-room=lamp]');
  await calls.waitFor();
  assert.match(await calls.innerText(), /Le tirage est sur le bureau/);
  assert.equal(await back.locator('.house-room-calls').count(), 1);
  await calls.click();
  const room = back.locator('.refuge-room'), status = room.locator('[role=status]');
  assert.match(await status.innerText(), /^Le tirage contre la vitre.*Pas la lampe\. De chez lui, il ne voit de ta fenêtre que ce coin-là\.$/s);
  assert.equal(await apart(room), 4);
  await heldOnSill(room);
  assert.match(await room.locator('.room-clock').innerText(), /avant la nuit/);
  assert.equal(await room.locator('.room-painting').getAttribute('data-window-light'), 'false');
  await room.locator('.room-painting > img').evaluate(image => image.decode());
  await shot(back, 'enigme-' + size);
  const lost = async (look, act, flag, said, after) => {
    const left = await hours(back);
    await room.getByRole('button', { name: look, exact: true }).press('Enter');
    await make(room.getByRole('button', { name: act, exact: true }));
    await back.waitForFunction(k => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.' + k] === 1, flag);
    assert.equal(await hours(back), left - .25, act);
    assert.match(await status.innerText(), said);
    assert.match(await room.locator('.room-clock').innerText(), /^−15 min/);
    assert.equal(await flagOf(back, 'lamp'), 0);
    assert.equal(await room.locator('.room-painting').getAttribute('data-window-light'), 'false');
    // Tried once: the point says what it was and offers nothing more.
    await room.getByRole('button', { name: look, exact: true }).press('Enter');
    assert.equal(await room.locator('.btn-primary').count(), 0);
    assert.match(await status.innerText(), after);
    await room.getByText('Vue d’ensemble').click();
  };
  await room.getByRole('button', { name: 'Regarder le milieu du rebord', exact: true }).press('Enter');
  assert.match(await status.innerText(), /^Le milieu du rebord, en plein carreau\. Une lampe posée là se verrait de partout\.$/);
  await shot(back, 'fausse-piste-' + size);
  await room.getByText('Vue d’ensemble').click();
  await lost('Regarder le milieu du rebord', 'Poser la lampe en pleine fenêtre · 15 min', 'lampWrong.window', /Tu n’as pas cloué les autres fenêtres pour allumer celle-là\. Tu la remets derrière le rideau\.$/, /^Le milieu du rebord\. Trop en vue\.$/);
  await lost('Regarder le rideau', 'Faire signe avec le rideau · 15 min', 'lampWrong.curtain', /Un quart d’heure de signes à une cuisine vide\..*Tu le laisses retomber devant la lampe\.$/s, /^Le rideau\. Ça se voit, mais tard\.$/);
  assert.equal(await apart(room), 4);
  await room.getByRole('button', { name: 'Examiner la lampe', exact: true }).press('Enter');
  assert.match(await status.innerText(), /^La lampe du bureau, derrière le rideau\. Sur le tirage, on ne la voit pas\u00a0: on ne verrait que ce qu’elle éclaire\. L’abat-jour pivote\.$/);
  await make(room.getByRole('button', { name: 'Rabattre l’abat-jour sur le cendrier · 15 min', exact: true }));
  await back.waitForFunction(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.lamp'] === 1);
  assert.match(await status.innerText(), /^Tu couches le col de cygne.*Rien d’autre ne s’allume\. La lampe éclaire le cendrier\. De chez lui, il la verra\.$/s);
  assert.equal(await room.locator('.room-painting').getAttribute('data-window-light'), 'true');
  // The lamp set, what only looked like it is no longer offered: the sill has its two points again.
  assert.equal(await apart(room), 2);
  assert.equal(await hours(back), .25);
  await room.locator('.room-painting > img').evaluate(image => image.decode());
  await shot(back, 'reglee-' + size);
  await room.getByRole('button', { name: 'Carnet de terrain' }).click();
  const page = await back.locator('.field-notebook [data-topic="photo"] p').allInnerTexts();
  assert.ok(page.some(text => /^Abat-jour rabattu sur le cendrier\. Sur son tirage, on ne voit pas la lampe\u00a0: seulement ce qu’elle éclaire\.$/.test(text)), JSON.stringify(page));
  await shot(back, 'carnet-' + size);
  await back.locator('.field-notebook').getByRole('button', { name: 'Refermer' }).click();
  await back.keyboard.press('Escape');
  // Back in the yard, its clock has the three quarters of an hour the window took, and the plaque no longer calls.
  await back.waitForFunction(() => /18:45/.test(document.querySelector('.topbar')?.textContent ?? ''));
  assert.match(await back.locator('.house-room[data-room=lamp]').innerText(), /La lampe éclaire le cendrier/);
  assert.equal(await back.locator('.house-room-calls').count(), 0);
  await back.close();

  // ── A day with less than a quarter of an hour left does not offer the gesture: the night will be played at the curtain.
  const late = await open(day3({ 'epic.photo': 1 }, .1), phone);
  await late.locator('.house-room[data-room=lamp]').click();
  await late.getByRole('button', { name: 'Examiner la lampe', exact: true }).press('Enter');
  assert.equal(await late.getByRole('button', { name: 'Rabattre l’abat-jour sur le cendrier · 15 min' }).isDisabled(), true);
  assert.match(await late.locator('.refuge-room [role=status]').innerText(), /plus assez de jour/);
  await late.close();

  // ── The same room in English.
  const english = await open(day3({ 'epic.photo': 1 }, 1), phone, 'en');
  await english.getByRole('button', { name: /^Look out of the window/ }).click();
  assert.equal(await english.locator('.refuge-room h2').textContent(), 'Window');
  await english.getByRole('button', { name: 'Inspect the lamp', exact: true }).press('Enter');
  await make(english.getByRole('button', { name: 'Turn the shade down onto the ashtray · 15 min', exact: true }));
  await english.waitForFunction(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.lamp'] === 1);
  assert.match(await english.locator('.refuge-room [role=status]').innerText(), /The lamp lights the ashtray\. From his place, he will see it\.$/);
  await english.close();
  console.log('Day 3,', phone ? 'phone' : 'desktop', 'verified.');
}

/** Night 3 from the refuge at dusk to the man at the wicket: the garage page, then the two pages that say who he is. */
async function wicket(flags, phone) {
  const page = await open(day3(flags, 0), phone);
  const button = name => page.getByRole('button', { name, exact: true });
  for (const name of ['Attendre la nuit', 'Prendre le poste']) await button(name).click();
  await page.locator('.epic-night').waitFor({ timeout: 90000 });
  await button('Reprendre la veille').click();
  for (let i = 0; i < 2; i++) await button('Suite').click({ timeout: 90000 });
  await button('Lui faire signe').waitFor({ timeout: 45000 });
  return { page, button, note: () => page.locator('.epic-night .lived-note').innerText() };
}

async function nightSteps() {
  // The print brought home and the lamp never set: the work left undone is said at the reflection, then it is the curtain.
  const unset = await wicket({ 'epic.photo': 1 }, false);
  await unset.button('Regarder le reflet').press('Enter');
  await unset.page.getByText('Le tirage est resté sur le bureau, la lampe éteinte à côté. Il reste le rideau\u00a0: son ombre va jusqu’au sentier, et il lui faut un instant pour lever les yeux.', { exact: true }).waitFor();
  assert.equal(await flagOf(unset.page, 'found.curtain'), 1);
  await shot(unset.page, 'nuit-sans-reglage');
  await unset.page.close();
  // The lamp set by day, then the shutter pulled on it.
  const shut = await wicket({ 'epic.photo': 1, 'epic.lamp': 1 }, true);
  await shut.button('Regarder le reflet').press('Enter');
  await shut.page.getByText(/Tu la tiens basse, derrière le rideau\u00a0: un éclat pour lui, rien pour la rue\.$/).waitFor();
  await shut.page.getByText('Vue d’ensemble').click();
  await shut.button('Fermer le volet').click();
  await shut.button('Fermer pour la nuit').click();
  await shut.page.getByText('Tu tires le volet sur la lampe allumée. Par la fente, la veste blanche reste un moment au portillon.', { exact: true }).waitFor();
  await shot(shut.page, 'nuit-volet-lampe');
  await shut.page.close();
  console.log('Night 3 verified: the unset lamp at the reflection, the shutter pulled on the lit lamp.');
}

try {
  if (wants('day')) for (const phone of [false]) await daySteps(phone);
  if (wants('night')) await nightSteps();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
