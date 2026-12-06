// Run with node --import tsx tools/epic-discovery-check.mjs [screenshot-directory].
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
const b = await launch();
const errors = [];
async function open(day, where, phone, flags = {}, hoursLeft = 0) {
  const p = await b.newPage({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 720 }, hasTouch: phone, isMobile: phone, locale: 'fr-FR', reducedMotion: 'reduce' });
  p.setDefaultTimeout(9500);
  p.on('pageerror', e => errors.push(e.message));
  const state = { ...newGame(54), day, where, hoursLeft, orchard: 'spared', flags };
  await p.addInitScript(s => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [k, v] of Object.entries({ warned: '1', coach: '1', sound: 'off', lang: 'fr', 'save.v1': JSON.stringify(s) })) localStorage.setItem('putrid-swarm.' + k, v);
  }, state);
  await p.goto(server.resolvedUrls.local[0]);
  if (phone) await p.locator('.gate button').tap();
  await p.getByRole('button', { name: 'Continuer', exact: true }).click();
  await p.locator('.topbar').waitFor();
  await p.waitForTimeout(700);
  return p;
}
async function shot(p, name) { if (output) await p.screenshot({ path: join(output, name + '.png') }); }
async function dayFind(day, where, kind, phone) {
  const p = await open(day, 'home', phone, {}, 12);
  await p.getByRole('button', { name: 'Prendre le break', exact: true }).click();
  await p.locator('[data-pin="' + where + '"]').click();
  await p.locator('.map-actions .btn-primary').click();
  await p.locator('.btn.skip').click();
  if (where !== 'shed') await p.locator('[data-route=wait]').click();
  await p.locator('.epic-find').waitFor();
  if (await p.getByRole('button', { name: 'OK', exact: true }).isVisible()) await p.getByRole('button', { name: 'OK', exact: true }).click();
  await p.waitForTimeout(550);
  const spot = p.locator('.epic-find');
  await shot(p, 'jour-' + day + '-vue-' + (phone ? 'mobile' : 'bureau'));
  await spot.click();
  const d = p.locator('.find-dialog');
  const first = d.locator('.find-left'), second = d.locator('.find-right');
  await first.click();
  if (kind === 'menu') {
    // One paper gives no idea: nothing leaves the snack until the page on its wall and the drawing have both been read.
    assert.ok(await d.locator('.snack-page').isVisible());
    assert.equal(await d.locator('.find-actions button').count(), 1);
    assert.ok(await d.locator('.find-insert').isVisible());
    assert.match(await d.locator('.find-said').innerText(), /Du napalm/);
    await shot(p, 'jour-2-page-' + (phone ? 'mobile' : 'bureau'));
  }
  await d.getByRole('button', { name: 'Carnet de terrain' }).click();
  const book = p.locator('.field-notebook');
  const findings = book.locator('[data-topic="' + kind + '"] p');
  assert.equal(await findings.count(), 1);
  const myNote = 'Revenir ici avant la nuit.';
  await book.getByRole('button', { name: 'Écrire une ligne' }).click();
  await book.getByRole('textbox', { name: 'Ma note personnelle' }).fill(myNote);
  await book.getByRole('button', { name: 'Refermer' }).press('Enter');
  await book.waitFor({ state: 'detached' });
  await second.focus();
  await p.keyboard.press('Enter');
  const act = d.locator('.find-actions button').first();
  const label = await act.innerText();
  await p.keyboard.press('Escape');
  await d.waitFor({ state: 'detached' });
  assert.ok(await spot.evaluate(e => e === document.activeElement));
  await spot.press('Enter');
  await second.click();
  await act.click();
  await p.waitForFunction(k => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.' + k] === 1, kind);
  assert.equal(await d.locator('.find-actions button').count(), 1);
  await shot(p, 'jour-' + day + '-resultat-' + (phone ? 'mobile' : 'bureau'));
  await p.keyboard.press('Escape');
  await p.reload();
  if (phone) await p.locator('.gate button').tap();
  await p.getByRole('button', { name: 'Continuer', exact: true }).click();
  await spot.click();
  await second.press('Enter');
  assert.equal(await d.locator('.find-actions button').count(), 1);
  await d.getByRole('button', { name: 'Carnet de terrain' }).click();
  assert.equal(await findings.count(), 3);
  assert.equal(await book.locator('.notebook-index [aria-pressed=true]').getAttribute('data-day'), String(day));
  assert.equal(await book.getByRole('textbox').inputValue(), myNote);
  const sequence = await book.locator('[data-topic="' + kind + '"], [data-topic="ink"]').evaluateAll(nodes => nodes.map(n => n.dataset.entry));
  assert.ok(sequence[0] === kind+'.first' && sequence[1].startsWith('ink.') && sequence[2] === kind+'.clue');
  if (kind === 'trail') await shot(p, 'carnet-cabanon-' + (phone ? 'mobile' : 'bureau'));
  await book.getByRole('button', { name: 'Refermer' }).click();
  console.log('Day', day, phone ? 'phone' : 'desktop', label);
  await p.close();
}
async function refuge(day, phone) {
  const stove = day === 2;
  if (stove) {
    // Without the two papers of the snack, the plaque on the house calls for nothing and the kitchen has nothing to take apart.
    // A whole day ahead, so the break can still be taken to the map.
    const plain = await open(day, 'home', phone, {}, 12);
    assert.equal(await plain.locator('.house-room-calls').count(), 0);
    // It holds two things to notice all the same, and its plaque gives a reason to step in.
    assert.match(await plain.locator('.house-room').innerText(), /restes d’hier soir/i);
    await plain.locator('.house-room').click();
    assert.equal(await plain.locator('.refuge-room .room-point').count(), 2);
    await plain.getByRole('button', { name: 'Examiner le bouton' }).press('Enter');
    assert.match(await plain.locator('.refuge-room').innerText(), /elle crache une flamme.*cuistot du snack/s);
    assert.equal(await plain.locator('.refuge-room .btn-primary').count(), 0);
    await plain.getByText('Vue d’ensemble').click();
    await plain.getByRole('button', { name: 'Examiner la table' }).press('Enter');
    assert.match(await plain.locator('.refuge-room').innerText(), /cornet du snack.*suite page 14/s);
    assert.equal(await plain.evaluate(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.found.cone']), 1);
    await plain.getByRole('button', { name: 'Revenir à la cour' }).click();
    // The cone seen, the plaque has said its piece and the grocery's pin says where the rest of the report is.
    await plain.waitForFunction(() => !/restes d’hier soir/i.test(document.querySelector('.house-room')?.textContent ?? ''));
    await plain.getByRole('button', { name: 'Prendre le break', exact: true }).click();
    assert.match(await plain.locator('[data-pin="grocery"]').innerText(), /Le snack, au fond/i);
    await plain.close();
  }
  const p = await open(day, 'home', phone, { [stove ? 'epic.menu' : 'epic.photo']: 1 });
  // A room of the house is entered by its plaque on the house, in one press.
  assert.equal(await p.locator('.house-room-calls').count(), 1);
  await p.locator('.house-room').click();
  const d = p.locator('.refuge-room'), pts = d.locator('.room-point');
  await pts.first().click();
  await d.getByText('Vue d’ensemble').click();
  if (stove) {
    // One gesture at a time, and the painting changes with each: the stove to the door, the bottle on it, the rod and a burner made into a lance.
    const painting = d.locator('.room-painting img');
    const gesture = async (look, act, flag, changes = true) => {
      const before = await painting.getAttribute('src');
      await d.getByRole('button', { name: look, exact: true }).press('Enter');
      await d.getByRole('button', { name: act, exact: true }).click();
      await p.waitForFunction(k => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.' + k] === 1, flag);
      await painting.evaluate(image => image.decode());
      assert.equal(await painting.getAttribute('src') !== before, changes, act);
    };
    await gesture('Regarder la gazinière', 'Tirer la gazinière jusqu’à la porte', 'stovePulled');
    await gesture('Ouvrir le flanc de la gazinière', 'Sangler la bouteille sur le dessus', 'stoveBottle');
    // A burner is no use without the tube it goes on.
    await d.getByRole('button', { name: 'Soulever le couvercle', exact: true }).press('Enter');
    assert.equal(await d.locator('.btn-primary').count(), 0);
    assert.match(await d.locator('[role=status]').innerText(), /Il te faut un tube en fer\./);
    await d.getByText('Vue d’ensemble').click();
    await gesture('Regarder la fenêtre', 'Décrocher la tringle', 'stoveRod', false);
    await gesture('Soulever le couvercle', 'Monter un brûleur au bout de la tringle', 'stoveLance');
    await shot(p, 'cuisine-enigme-' + (phone ? 'mobile' : 'bureau'));
    await d.getByRole('button', { name: 'Examiner le bouton' }).press('Enter');
    await d.getByRole('button', { name: 'Sortir la gazinière sur le perron' }).click();
  } else {
    await pts.last().press('Enter');
    await d.getByRole('button', { name: 'Poser la lampe à la fenêtre' }).click();
  }
  await p.waitForFunction(k => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.' + k] === 1, stove ? 'stove' : 'lamp');
  await d.locator('.room-painting img').evaluate(image => image.decode());
  await shot(p, 'refuge-' + day + '-' + (phone ? 'mobile' : 'bureau'));
  await p.keyboard.press('Escape');
  await p.getByRole('button', { name: stove ? 'Entrer dans la cuisine' : 'Regarder par la fenêtre' }).click();
  assert.equal(await d.locator('.room-point').count(), 2);
  await p.close();
}
try {
  for (const phone of [false, true]) {
    for (const [day, place, kind] of [[2, 'grocery', 'menu'], [3, 'grocery', 'photo'], [4, 'post', 'vhs'], [6, 'shed', 'trail']]) await dayFind(day, place, kind, phone);
    await refuge(2, phone);
    await refuge(3, phone);
  }
  assert.deepEqual(errors, []);
} finally {
  await b.close();
  await server.close();
}
