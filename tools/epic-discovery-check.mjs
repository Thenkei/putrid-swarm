// Run with node --import tsx tools/epic-discovery-check.mjs [screenshot-directory].
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
import { launch, make } from './browser.mjs';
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
  if (day === 2 || day === 4) await p.getByRole('button', { name: 'Continuer sans s’arrêter' }).click();
  if (where !== 'shed') await p.locator('.crossing-route[data-route=wait]').click();
  const painted = p.locator('.epic-find[data-find="' + kind + '"]');
  await painted.waitFor();
  const spot = phone ? p.locator('.place-list-item[data-line="' + await painted.getAttribute('data-line') + '"]') : painted;
  if (await p.getByRole('button', { name: 'OK', exact: true }).isVisible()) await p.getByRole('button', { name: 'OK', exact: true }).click();
  await p.waitForTimeout(550);
  await shot(p, 'jour-' + day + '-vue-' + (phone ? 'mobile' : 'bureau'));
  await spot.click();
  const d = p.locator('.find-dialog');
  // The two things of the find are on its painting, which is the whole screen; what can be done is on the thing read.
  const first = d.locator('.room-point').nth(0), second = d.locator('.room-point').nth(1);
  const way = d.getByRole('button', { name: 'Reprendre la fouille', exact: true });
  assert.ok(await way.isVisible());
  assert.deepEqual(await d.evaluate(e => [e.tagName, e.matches(':modal'), e.clientWidth === innerWidth, e.clientHeight === innerHeight]), ['DIALOG', true, true, true]);
  await first.click();
  if (kind === 'menu') {
    // One paper gives no idea: nothing leaves the snack until the page on its wall and the drawing have both been read.
    assert.equal(await d.locator('.snack-page.is-gone').count(), 0);
    assert.equal(await d.locator('.find-actions button').count(), 0);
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
  // One thing at a time: he steps back to the whole picture before he goes to the other.
  await d.getByText('Vue d’ensemble').click();
  await second.focus();
  await p.keyboard.press('Enter');
  const act = d.locator('.find-actions button').first();
  const label = await act.innerText();
  // What is offered is on the thing itself, or right under the story on a picture too small to carry it.
  assert.ok(await act.evaluate(e => !!e.closest('.room-board, .lived-story')));
  // Escape steps back from the thing, then leaves the find.
  await p.keyboard.press('Escape');
  await act.waitFor({ state: 'detached' });
  assert.equal(await d.count(), 1);
  await p.keyboard.press('Escape');
  await d.waitFor({ state: 'detached' });
  assert.ok(await spot.evaluate(e => e === document.activeElement));
  await spot.press('Enter');
  await second.click();
  await act.click();
  await p.waitForFunction(k => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.' + k] === 1, kind);
  // Taken, it is not offered again: the search is the one thing left to go back to.
  assert.equal(await d.locator('.find-actions button').count(), 0);
  assert.ok(await way.evaluate(e => e === document.activeElement));
  await shot(p, 'jour-' + day + '-resultat-' + (phone ? 'mobile' : 'bureau'));
  await p.keyboard.press('Escape');
  await p.reload();
  if (phone) await p.locator('.gate button').tap();
  await p.getByRole('button', { name: 'Continuer', exact: true }).click();
  await spot.click();
  await second.press('Enter');
  assert.equal(await d.locator('.find-actions button').count(), 0);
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
    // Nothing here is a gesture yet: Hugo says so himself, and points at what is left to look at.
    assert.equal(await plain.locator('.refuge-room .find-said').innerText(), 'Rien à bricoler ici pour l’instant. Et sous ce torchon, sur la table\u00a0?');
    await plain.getByText('Vue d’ensemble').click();
    await plain.getByRole('button', { name: 'Examiner la table' }).press('Enter');
    assert.match(await plain.locator('.refuge-room').innerText(), /cornet du snack.*suite page 14/s);
    // The cone read, his thought and the room itself send him to the snack.
    assert.equal(await plain.locator('.refuge-room .find-said').innerText(), 'Rien à bricoler ici pour l’instant. La suite de la page est restée au snack, au fond de l’épicerie.');
    await plain.getByText('Vue d’ensemble').click();
    assert.match(await plain.locator('.refuge-room [role=status]').innerText(), /^Rien à bricoler dans cette cuisine pour l’instant\..*au fond de l’épicerie\.$/);
    assert.equal(await plain.evaluate(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.found.cone']), 1);
    await plain.getByRole('button', { name: 'Revenir à la cour' }).click();
    // The cone seen, the plaque has said its piece and the grocery's pin says where the rest of the report is.
    await plain.waitForFunction(() => !/restes d’hier soir/i.test(document.querySelector('.house-room')?.textContent ?? ''));
    await plain.getByRole('button', { name: 'Prendre le break', exact: true }).click();
    assert.match(await plain.locator('[data-pin="grocery"]').innerText(), /Le snack, au fond/i);
    await plain.close();
  }
  if (stove) {
    // The work is paid in daylight: a day with a quarter of an hour left does not offer a gesture of half an hour.
    const late = await open(day, 'home', phone, { 'epic.menu': 1 }, .25);
    await late.locator('.house-room').click();
    await late.getByRole('button', { name: 'Regarder la gazinière', exact: true }).press('Enter');
    assert.equal(await late.getByRole('button', { name: 'Tirer la gazinière jusqu’à la porte · 30 min' }).isDisabled(), true);
    assert.match(await late.locator('.refuge-room [role=status]').innerText(), /plus assez de jour/);
    await late.close();
  }
  // The window's one gesture is paid in daylight too: a quarter of an hour of an hour left.
  const p = await open(day, 'home', phone, { [stove ? 'epic.menu' : 'epic.photo']: 1 }, stove ? 8 : 1);
  // A room of the house is entered by its plaque on the house, in one press.
  assert.equal(await p.locator('.house-room-calls').count(), 1);
  await p.locator('.house-room-calls[data-room="' + (stove ? 'stove' : 'lamp') + '"]').click();
  const d = p.locator('.refuge-room'), pts = d.locator('.room-point');
  await pts.first().click();
  await d.getByText('Vue d’ensemble').click();
  if (stove) {
    // One gesture at a time, and the painting changes with each: the stove to the door, the bottle on it, the rod and a burner made into a lance.
    // Each takes its daylight, written on its button; what only looks right takes its time too and changes nothing.
    const painting = d.locator('.room-painting > img');
    const hours = () => p.evaluate(() => window.__app.state.hoursLeft);
    const flagOf = key => p.evaluate(k => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.' + k] ?? 0, key);
    const gesture = async (look, act, flag, cost, changes = true) => {
      const before = await painting.getAttribute('src'), left = await hours();
      await d.getByRole('button', { name: look, exact: true }).press('Enter');
      await make(d.getByRole('button', { name: act, exact: true }));
      await p.waitForFunction(k => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.' + k] === 1, flag);
      await painting.evaluate(image => image.decode());
      assert.equal(await painting.getAttribute('src') !== before, changes, act);
      assert.equal(await hours(), left - cost, act);
      assert.match(await d.locator('.room-clock').innerText(), /^−/);
    };
    // No two points of a room overlap: each is a thumb wide on a phone.
    const apart = async () => {
      const boxes = await d.locator('.room-point').evaluateAll(points => points.map(point => point.getBoundingClientRect()).map(r => [r.left, r.top, r.right, r.bottom]));
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i], boxes[j]];
        assert.ok(a[2] <= b[0] + 1 || b[2] <= a[0] + 1 || a[3] <= b[1] + 1 || b[3] <= a[1] + 1, 'points ' + i + ' and ' + j + ' overlap: ' + JSON.stringify([a, b]));
      }
      return boxes.length;
    };
    assert.match(await d.locator('.room-clock').innerText(), /avant la nuit/);
    await gesture('Regarder la gazinière', 'Tirer la gazinière jusqu’à la porte · 30 min', 'stovePulled', .5);
    // A tank: the town gas tap behind where it stood is painted over with the wall, and gives nothing.
    assert.equal(await apart(), 3);
    await gesture('Regarder le robinet du mur', 'Rebrancher la gazinière sur le gaz de ville · 30 min', 'stoveWrong.mains', .5, false);
    assert.match(await d.locator('[role=status]').innerText(), /Pas un souffle/);
    assert.equal(await flagOf('stoveBottle'), 0);
    await d.getByRole('button', { name: 'Regarder le robinet du mur', exact: true }).press('Enter');
    assert.equal(await d.locator('.btn-primary').count(), 0);
    await d.getByText('Vue d’ensemble').click();
    await gesture('Ouvrir le flanc de la gazinière', 'Sangler la bouteille sur le dessus · 30 min', 'stoveBottle', .5);
    // A tube: four things as long as an arm, one of them of iron. A burner is no use without it.
    assert.equal(await apart(), 5);
    if (!phone) await shot(p, 'cuisine-fausses-pistes-bureau'); else await shot(p, 'cuisine-fausses-pistes-mobile');
    await d.getByRole('button', { name: 'Soulever le couvercle', exact: true }).press('Enter');
    assert.equal(await d.locator('.btn-primary').count(), 0);
    assert.match(await d.locator('[role=status]').innerText(), /Il te faut un tube en fer\./);
    await d.getByText('Vue d’ensemble').click();
    await gesture('Regarder l’évier', 'Dévisser le col de cygne · 45 min', 'stoveWrong.tap', .75, false);
    // The rod is no longer over the window it was taken from.
    await gesture('Regarder la fenêtre', 'Décrocher la tringle · 15 min', 'stoveRod', .25);
    // The rod found, the other tubes are no longer offered.
    assert.equal(await apart(), 2);
    await gesture('Soulever le couvercle', 'Monter un brûleur au bout de la tringle · 30 min', 'stoveLance', .5);
    // A setting: the enamel says 6, the cook's drawing says otherwise. A wrong one is a match and a quarter of an hour.
    await d.getByRole('button', { name: 'Examiner le bouton' }).press('Enter');
    assert.equal(await d.locator('.btn-primary').count(), 3);
    assert.equal(await d.getByRole('button', { name: /Sortir la gazinière/ }).count(), 0);
    await d.getByText('Vue d’ensemble').click();
    await gesture('Examiner le bouton', 'Ouvrir à fond, sur 6 · 15 min', 'stoveWrong.full', .25, false);
    assert.match(await d.locator('[role=status]').innerText(), /une couronne bleue/);
    await d.getByRole('button', { name: 'Examiner le bouton' }).press('Enter');
    assert.equal(await d.locator('.btn-primary').count(), 2);
    await d.getByText('Vue d’ensemble').click();
    await gesture('Examiner le bouton', 'Ouvrir entre 0 et 1 · 15 min', 'stoveSet', .25, false);
    await shot(p, 'cuisine-enigme-' + (phone ? 'mobile' : 'bureau'));
    await d.getByRole('button', { name: 'Examiner le bouton' }).press('Enter');
    await make(d.getByRole('button', { name: 'Sortir la gazinière sur le perron' }));
    // The work is counted once it is over, with what was lost: 2 h, and the tap, the town gas and the wrong notch.
    assert.match(await d.locator('[role=status]').innerText(), /2 h de travail, et 1 h 30 de plus/);
    assert.equal(await hours(), 8 - 2 - 1.5);
  } else {
    // Print in hand, the sill has four points: the ashtray, the lamp, and what only looks like a signal (tools/lamp-check.mjs walks them).
    assert.equal(await pts.count(), 4);
    await d.getByRole('button', { name: 'Examiner la lampe', exact: true }).press('Enter');
    await make(d.getByRole('button', { name: 'Rabattre l’abat-jour sur le cendrier · 15 min', exact: true }));
  }
  await p.waitForFunction(k => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.' + k] === 1, stove ? 'stove' : 'lamp');
  await d.locator('.room-painting > img').evaluate(image => image.decode());
  await shot(p, 'refuge-' + day + '-' + (phone ? 'mobile' : 'bureau'));
  await p.keyboard.press('Escape');
  // Back in the yard, its clock has the hours the kitchen took.
  if (stove) await p.waitForFunction(() => /14:30/.test(document.querySelector('.topbar')?.textContent ?? ''));
  await p.getByRole('button', { name: stove ? 'Entrer dans la cuisine' : 'Regarder par la fenêtre' }).click();
  assert.equal(await d.locator('.room-point').count(), 2);
  // The work done, the room has nothing left to give: in front of what is left to look at, Hugo says so and when the rest comes.
  await d.getByRole('button', { name: stove ? 'Regarder le mur' : 'Examiner la lampe', exact: true }).press('Enter');
  assert.equal(await d.locator('.find-said').innerText(), stove ? 'Plus rien à démonter ici. Une seule bouteille. Je la garde pour quand ça se bousculera au portail.' : 'Plus rien à régler ici. Le reste se joue cette nuit.');
  await p.close();
}
try {
  for (const phone of [true, false]) {
    for (const [day, place, kind] of [[2, 'grocery', 'menu'], [3, 'grocery', 'photo'], [4, 'post', 'vhs'], [6, 'shed', 'trail']]) await dayFind(day, place, kind, phone);
    await refuge(2, phone);
    await refuge(3, phone);
  }
  assert.deepEqual(errors, []);
} finally {
  await b.close();
  await server.close();
}
