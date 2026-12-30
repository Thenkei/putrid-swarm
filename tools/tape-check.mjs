// The rented film « NUIT IV », seen in a browser: the television corner and its three points on day 4 (beside the
// mailbox, which keeps its papers), the parcel trolley on the post office's pin, the sleeve with Hugo's line under
// it and its back; the film's page at dusk, the page held on the red gate and its three keys, each way the tape
// leaves the recorder; the recorder's sheet at dawn and « Magnétoscope pris » where the morning tape would be; then
// the stuck tape freed with the pencil on day 5.
//   node --import tsx tools/tape-check.mjs [screenshot-directory] [only,…]
// Starts its own dev server on PS_PORT (5208 by default) and stops it when done.
// Steps: day, night, dawn, free (all by default). The night step plays the film to its end three times: two minutes.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
import { launch, make, pressThing } from './browser.mjs';
import { marksClear, pickUp } from './dawn-things.mjs';
import { newGame } from '../src/core/game.ts';
import { NightSim } from '../src/core/night.ts';

const output = process.argv[2];
const only = process.argv[3]?.split(',');
const wants = step => !only || only.includes(step);
if (output) await mkdir(output, { recursive: true });
const port = Number(process.env.PS_PORT ?? 5208);
const server = await createServer({ server: { host: '127.0.0.1', port, strictPort: true, watch: null, hmr: false }, logLevel: 'error' });
await server.listen();
const browser = await launch();
const errors = [];

async function open(save, phone, { lang = 'fr', still = true } = {}) {
  const page = await browser.newPage({ viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 720 }, hasTouch: phone, isMobile: phone, locale: lang === 'fr' ? 'fr-FR' : 'en-GB', reducedMotion: still ? 'reduce' : 'no-preference' });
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
  await page.getByRole('button', { name: lang === 'fr' ? 'Continuer' : 'Continue', exact: true }).click();
  return page;
}
const game = newGame(54);
const onDay = (day, flags = {}, hoursLeft = 12) => ({ ...game, day, where: 'home', hoursLeft, orchard: 'spared', flags });
const shot = async (page, name) => { if (output) await page.screenshot({ path: join(output, 'tape-' + name + '.png') }); };
const flagOf = (page, key) => page.evaluate(k => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.' + k] ?? 0, key);
const hours = page => page.evaluate(() => window.__app.state.hoursLeft);
/** A fold's line is written as it opens, a moment after the click. */
const written = (page, key) => page.waitForFunction(k => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.' + k] === 1, key);
/** No two points of a room overlap: each is a thumb wide on a phone. */
async function apart(room) {
  const boxes = await room.locator('.room-point').evaluateAll(points => points.map(point => point.getBoundingClientRect()).map(r => [r.left, r.top, r.right, r.bottom]));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const [a, b] = [boxes[i], boxes[j]];
    assert.ok(a[2] <= b[0] + 1 || b[2] <= a[0] + 1 || a[3] <= b[1] + 1 || b[3] <= a[1] + 1, 'points ' + i + ' and ' + j + ' overlap: ' + JSON.stringify([a, b]));
  }
  return boxes.length;
}

async function daySteps(phone) {
  const size = phone ? 'mobile' : 'bureau';
  // ── Day 4 at home: a third plaque on the house that does not call, and the mailbox still has the baker's wife's note.
  const home = await open(onDay(4), phone);
  const plaque = home.locator('.house-room[data-room=tape]');
  await plaque.waitFor();
  assert.equal(await plaque.count(), 1);
  assert.match(await plaque.innerText(), /^LE COIN TÉLÉ\s+Un carton scotché au bureau$/i);
  assert.equal(await home.locator('.house-room-calls[data-room=tape]').count(), 0);
  assert.equal(await home.locator('.mailbox-read').count(), 1, 'the mailbox keeps its note on day 4');
  const [plate, box] = await Promise.all(['.house-room[data-room=tape]', '.mailbox-read'].map(sel => home.locator(sel).evaluate(node => { const r = node.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })));
  assert.ok(plate[2] <= box[0] || box[2] <= plate[0] || plate[3] <= box[1] || box[3] <= plate[1], 'the plaque does not cover the mailbox: ' + JSON.stringify([plate, box]));
  await shot(home, 'jour4-cour-' + size);
  await plaque.click();
  const corner = home.locator('.refuge-room');
  assert.equal(await corner.locator('h2').textContent(), 'Le coin télé');
  assert.match(await corner.locator('[role=status]').innerText(), /^Le coin télé\u00a0: le bureau, le magnétoscope, et la porte d’entrée juste à côté\.$/);
  assert.equal(await apart(corner), 3);
  assert.equal(await corner.locator('.room-clock').isVisible(), false);
  assert.equal(await corner.locator('.room-overlay').count(), 0);
  await corner.locator('.room-painting > img').evaluate(image => image.decode());
  await shot(home, 'jour4-coin-tele-' + size);
  await corner.getByRole('button', { name: 'Lire le carton', exact: true }).press('Enter');
  assert.equal(await corner.locator('[role=status]').innerText(), 'Scotché au bureau, au pied de la tasse, un carton du vidéoclub\u00a0: «\u00a0RAPPEL. NUIT IV, louée pour une nuit, n’est pas rentrée. Sans nouvelles de vous, la jaquette repart chez l’éditeur, par la poste.\u00a0» Le scotch a eu le temps de jaunir.');
  assert.equal(await flagOf(home, 'found.tapeCard'), 1);
  assert.equal(await corner.locator('.btn-primary').count(), 0, 'nothing in the corner costs or is done on day 4');
  // Nothing is done here by day: in front of each thing Hugo says so, and where the thread goes.
  assert.equal(await corner.locator('.find-said').innerText(), 'La jaquette est à la poste. Ici, rien à lancer avant ce soir.');
  await shot(home, 'jour4-carton-' + size);
  await corner.getByText('Vue d’ensemble').click();
  await corner.getByRole('button', { name: 'Regarder le magnétoscope', exact: true }).press('Enter');
  assert.equal(await corner.locator('[role=status]').innerText(), 'Dans le magnétoscope, la cassette des caméras\u00a0: «\u00a0Anniversaire de Mamie · NE PAS EFFACER\u00a0». Tu enregistres dessus toutes les nuits. Celle du vidéoclub attend son tour, sans jaquette. Celle-là, tu n’y as jamais touché.');
  assert.equal(await corner.locator('.find-said').innerText(), 'La jaquette est à la poste. Ici, rien à lancer avant ce soir.');
  await shot(home, 'jour4-magnetoscope-' + size);
  await corner.getByText('Vue d’ensemble').click();
  await corner.getByRole('button', { name: 'Regarder le verrou', exact: true }).press('Enter');
  assert.equal(await corner.locator('[role=status]').innerText(), 'Le verrou de la porte d’entrée, à un bras de la télé. «\u00a0N’ouvrir à personne. Même à un voisin.\u00a0» Jusqu’ici, personne n’a demandé.');
  await corner.getByRole('button', { name: 'Carnet de terrain' }).click();
  const notes = await home.locator('.field-notebook [data-topic="vhs"] p').allInnerTexts();
  assert.equal(notes.length, 2);
  assert.match(notes[0], /^Scotché à mon bureau, un rappel du vidéoclub/);
  assert.match(notes[1], /^Un seul magnétoscope pour deux cassettes\./);
  await home.locator('.field-notebook').getByRole('button', { name: 'Refermer' }).click();
  await corner.getByRole('button', { name: 'Revenir à la cour' }).click();
  // The card read, the plaque has said its piece and the post office's pin says where the sleeve went.
  await home.waitForFunction(() => document.querySelector('.house-room[data-room=tape] small')?.hidden === true);
  assert.equal(await hours(home), 12, 'the corner costs no daylight');
  await home.getByRole('button', { name: 'Prendre le break', exact: true }).click();
  assert.match(await home.locator('[data-pin="post"]').innerText(), /Le chariot des colis/i);
  await shot(home, 'jour4-carte-' + size);
  // ── The post office: the sleeve, Hugo's line the first time he reads it, and its back as he pockets it.
  await home.locator('[data-pin="post"]').click();
  await home.locator('.map-actions .btn-primary').click();
  await home.locator('.btn.skip').click();
  await home.locator('.road-choices button:first-child').click();
  await home.locator('[data-destination=post]').click();
  await home.locator('[data-route=wait]').click();
  await home.locator('.epic-find').waitFor();
  if (await home.getByRole('button', { name: 'OK', exact: true }).isVisible()) await home.getByRole('button', { name: 'OK', exact: true }).click();
  await home.waitForTimeout(550);
  await pressThing(home.locator('.epic-find[data-find=vhs]'));
  const find = home.locator('.find-dialog');
  // The trolley has its own picture, not the room enlarged, and the paper he holds up is no longer lying on the parcel.
  const lying = () => find.locator('.trolley-paper').evaluateAll(sheets => sheets.map(sheet => Number(getComputedStyle(sheet).opacity)));
  assert.match(await find.locator('.room-painting > img').first().getAttribute('src'), /find-trolley/);
  assert.deepEqual(await lying(), [1, 1]);
  await find.locator('.room-point').nth(0).click();
  assert.deepEqual(await lying(), [0, 1]);
  assert.equal(await find.locator('.find-said').isVisible(), false);
  await find.getByText('Vue d’ensemble').click();
  await find.locator('.room-point').nth(1).click();
  assert.equal(await find.locator('.find-said').innerText(), '«\u00a0Non rendue, non rendue… Elle est pas perdue. Elle est chez moi.\u00a0»');
  assert.deepEqual(await lying(), [1, 0]);
  await shot(home, 'jour4-jaquette-' + size);
  await find.getByRole('button', { name: 'Glisser la jaquette dans sa poche', exact: true }).click();
  // Pocketed, it leaves the slip alone under its string.
  assert.deepEqual(await lying(), [1, 0]);
  await home.waitForFunction(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.vhs'] === 1);
  assert.match(await find.locator('.lived-note').innerText(), /^La ficelle serre encore le bordereau\. Tu gardes la jaquette et la dédicace du facteur\. Au dos, quatre vignettes\u00a0: les halles, le cinéma, le dessous des rails, le garage\. La cinquième est arrachée\. Noté dans le carnet\.$/);
  // The sleeve in his pocket, he says what the film is for, and when: it stays written under the place.
  assert.equal(await find.locator('.find-said').innerText(), '«\u00a0Ce soir, avant qu’ils rappliquent, je me la passe enfin.\u00a0»');
  await shot(home, 'jour4-jaquette-dos-' + size);
  await home.keyboard.press('Escape');
  await home.locator('.loc-leave button').click();
  await home.locator('.travel-skip').click();
  // The sleeve taken, the pin has nothing more to say.
  const pinned = home;
  await pinned.getByRole('button', { name: 'Prendre le break', exact: true }).click();
  assert.doesNotMatch(await pinned.locator('[data-pin="post"]').innerText(), /Le chariot des colis/i);
  await pinned.close();
  // ── Without a look at the card the pin says nothing; in English the corner reads the same.
  const unread = await open(onDay(4), phone);
  await unread.getByRole('button', { name: 'Prendre le break', exact: true }).click();
  assert.doesNotMatch(await unread.locator('[data-pin="post"]').innerText(), /Le chariot des colis/i);
  await unread.close();
  const english = await open(onDay(4), phone, { lang: 'en' });
  await english.getByRole('button', { name: /^Go to the TV corner/ }).click();
  assert.equal(await english.locator('.refuge-room h2').textContent(), 'The TV corner');
  await english.getByRole('button', { name: 'Look at the VCR', exact: true }).press('Enter');
  assert.match(await english.locator('.refuge-room [role=status]').innerText(), /“Gran’s birthday · DO NOT ERASE”\. You record over it every night\./);
  await english.close();
  // Day 3 keeps its window and other rooms. No TV before day 4 or after it unless the film jams.
  const day3 = await open(onDay(3), phone);
  await day3.locator('.house-room[data-room=lamp]').waitFor();
  assert.equal(await day3.locator('.house-room[data-room=tape]').count(), 0);
  await day3.close();
  const day5 = await open(onDay(5, { 'epic.vhsPlayed': 1, 'epic.tapeOutcome': 1 }), phone);
  await day5.getByRole('button', { name: 'Prendre le break', exact: true }).waitFor();
  assert.equal(await day5.locator('.house-room[data-room=tape]').count(), 0);
  await day5.close();
  console.log('Day 4,', phone ? 'phone' : 'desktop', 'verified.');
}

/** Night 4 from the refuge at dusk to the film's page. */
async function dusk(flags, phone, still) {
  const page = await open(onDay(4, flags, 0), phone, { still });
  const button = name => page.getByRole('button', { name, exact: true });
  for (const name of ['Attendre la nuit', 'Prendre le poste']) await button(name).click();
  await page.locator('.epic-night').waitFor({ timeout: 90000 });
  return { page, button, title: () => page.locator('.epic-night h2').textContent(), note: () => page.locator('.epic-night .lived-note').innerText() };
}
/** The film to its last picture: the page that holds on the red gate. */
async function toGate({ page, button, title }) {
  await button('Lecture ▶').click();
  await page.getByRole('heading', { name: 'Le portail rouge', exact: true }).waitFor({ timeout: 60000 });
  assert.equal(await title(), 'Le portail rouge');
  // Nobody ejects by firing: the three keys answer after a moment, and none of them has the focus.
  assert.deepEqual(await page.locator('.vhs-transport button').allTextContents(), ['⏏ Éjecter', '▶▶ Avancer', '◀◀ Rembobiner']);
  await page.waitForFunction(() => [...document.querySelectorAll('.epic-actions button')].every(key => !key.disabled));
  assert.equal(await page.evaluate(() => document.activeElement?.tagName), 'CANVAS');
}

async function nightSteps() {
  const MOPED = { 'epic.moped': 1, 'epic.mopedDay': 3 };
  // ── Without the sleeve, with the moped in the yard, in motion: wind on once, then rewind as the label asks.
  const good = await dusk(MOPED, false, false);
  assert.equal(await good.title(), 'NUIT IV · Édition vidéo');
  assert.equal(await good.note(), 'Tu sors Mamie du magnétoscope. Les caméras n’enregistreront rien avant la fin du film. À la place, la cassette du vidéoclub, sans jaquette. Sur l’étiquette\u00a0: «\u00a0Rembobiner au portail rouge.\u00a0»');
  await shot(good.page, 'nuit4-ouverture-bureau');
  await toGate(good);
  assert.match(await good.note(), /^\d+ pts · Record \d+ · Le portail rouge se fige\. L’image saute\u00a0: la bande accroche\./);
  await good.page.getByText('Ça cogne encore, quelque part.').waitFor();
  await shot(good.page, 'nuit4-portail-bureau');
  await good.button('Avancer').click();
  assert.match(await good.note(), /Tu avances\. Le portail tremble, se couche, puis de la neige\. À force d’être rembobinée là, la bande n’a plus rien derrière\. L’étiquette le disait à sa façon\./);
  assert.deepEqual(await good.page.locator('.vhs-transport button').allTextContents(), ['⏏ Éjecter', '◀◀ Rembobiner'], 'winding on is tried once');
  await good.page.waitForTimeout(1200);
  await shot(good.page, 'nuit4-neige-bureau');
  assert.equal(await flagOf(good.page, 'found.rewind'), 0);
  await good.button('Lire l’étiquette').click();
  assert.equal(await flagOf(good.page, 'found.rewind'), 1);
  assert.match(await good.page.locator('.vhs-label').innerText(), /Rembobiner au portail rouge/);
  await shot(good.page, 'nuit4-etiquette-bureau');
  assert.equal(await flagOf(good.page, 'tapeOutcome'), 0);
  await good.button('Rembobiner').click();
  await good.page.getByText(/Le film repasse à l’envers\u00a0: le garage, les rails, le cinéma, les halles\.$/).waitFor();
  await good.page.waitForTimeout(900);
  await shot(good.page, 'nuit4-rembobinage-bureau');
  await good.page.getByText(/Clac\. La cassette ressort, rembobinée\. Sur la tranche, une étiquette\u00a0: «\u00a0RETOUR\u00a0»\. Tu remets Mamie\./).waitFor();
  assert.equal(await good.title(), 'NUIT IV · Édition vidéo');
  assert.equal(await flagOf(good.page, 'tapeOutcome'), 1);
  // He speaks, then the door: three blows, and three more.
  await good.page.getByText(/Ça recommence\. Trois coups du plat de la main, comme sur un établi\.$/).waitFor({ timeout: 20000 });
  assert.match(await good.note(), /Tu remets Mamie\. Ça recommence\./, 'what the tape did stays written under what the door does');
  assert.equal(await flagOf(good.page, 'found.knock'), 1);
  await shot(good.page, 'nuit4-rembobinee-bureau');
  await good.button('Reprendre la veille').click();
  // The page dissolves over the watch, which is already going on again.
  await good.page.locator('.epic-night').waitFor({ state: 'detached' });
  await good.page.close();

  // ── With the sleeve, on a phone, nobody at the door: the hand goes to eject, and the film stays in the machine.
  const stuck = await dusk({ 'epic.vhs': 1 }, true, true);
  assert.equal(await stuck.note(), 'Tu sors Mamie du magnétoscope. Les caméras n’enregistreront rien avant la fin du film. La jaquette est posée à côté. Cette sacoche jaune… «\u00a0Il a vraiment tourné ça pendant sa tournée\u00a0?\u00a0»');
  await shot(stuck.page, 'nuit4-ouverture-mobile');
  await toGate(stuck);
  await stuck.page.waitForTimeout(2200);
  assert.doesNotMatch(await stuck.note(), /cogne/, 'nobody is at the door without the moped');
  await shot(stuck.page, 'nuit4-portail-mobile');
  await stuck.button('Éjecter').click();
  assert.equal(await stuck.title(), 'REMBOBINEZ S’IL VOUS PLAÎT');
  await stuck.page.getByText(/Tu écrases la touche\. La cassette sort à moitié et s’arrête\u00a0: un ruban brillant la retient au fond de l’appareil\. Tu n’insistes pas\. Mamie reste sur le bureau\. Cette nuit, les caméras n’enregistrent rien\.$/).waitFor();
  assert.equal(await flagOf(stuck.page, 'tapeOutcome'), 2);
  assert.equal(await flagOf(stuck.page, 'found.stuntDouble'), 1);
  await stuck.page.waitForTimeout(1600);
  await shot(stuck.page, 'nuit4-coincee-mobile');
  assert.doesNotMatch(await stuck.note(), /cogne/);
  await stuck.button('Reprendre la veille').click();
  await stuck.page.close();

  // ── The same on a desktop, moving: the cassette stops half-way, held by its ribbon.
  const ribbon = await dusk({}, false, false);
  await toGate(ribbon);
  await ribbon.button('Éjecter').click();
  await ribbon.page.getByText(/Cette nuit, les caméras n’enregistrent rien\.$/).waitFor();
  await ribbon.page.waitForTimeout(1600);
  await shot(ribbon.page, 'nuit4-coincee-bureau');
  await ribbon.page.close();

  // ── Ejected before the gate, then never played: nothing snags, and the spine is read both times.
  const early = await dusk({ ...MOPED, 'epic.vhs': 1 }, false, true);
  await early.button('Lecture ▶').click();
  await early.page.waitForTimeout(1500);
  await early.button('Éjecter').click();
  await early.page.getByText(/Clac\. La cassette ressort\. Sur la tranche\u00a0: «\u00a0RETOUR\u00a0»\. Tu remets Mamie\./).waitFor();
  assert.equal(await early.title(), 'NUIT IV · Édition vidéo');
  assert.equal(await flagOf(early.page, 'tapeOutcome'), 3);
  assert.equal(await flagOf(early.page, 'found.stuntDouble'), 0, 'no cyclist has appeared yet');
  await early.page.getByText(/Ça recommence\. Trois coups du plat de la main/).waitFor();
  await early.page.close();
  const unplayed = await dusk({}, true, true);
  await unplayed.button('Éjecter').click();
  await unplayed.page.getByText('Clac. La cassette ressort. Sur la tranche\u00a0: « RETOUR ». Tu remets Mamie.', { exact: true }).waitFor();
  assert.equal(await flagOf(unplayed.page, 'tapeOutcome'), 4);
  assert.equal(await flagOf(unplayed.page, 'found.tapeUnplayed'), 1);
  await unplayed.page.waitForTimeout(1500);
  await shot(unplayed.page, 'nuit4-jamais-lancee-mobile');
  await unplayed.button('Reprendre la veille').click();
  assert.equal(await unplayed.page.locator('.epic-night').count(), 0);
  await unplayed.page.close();
  console.log('Night 4 verified: the gate held, wound on, rewound, ejected into a jam, ejected early and unplayed.');
}

/** The dawn after night 4, with something for the morning to show in the yard. */
const dawnOf = (flags, tape) => ({
  ...game, day: 4, phase: 'morning', where: 'home', orchard: 'spared', flags: { 'epic.vhsPlayed': 1, 'epic.vhsScore': 1275, ...flags },
  lastNight: { ...new NightSim(4, game.yard, game.seed).report(), highlight: { kind: 'breach', sector: 'verger' } },
  ...(tape && { morningTape: tape }),
});

async function dawnSteps(phone) {
  const size = phone ? 'mobile' : 'bureau';
  const sheet = async (flags, summary, words) => {
    const page = await open(dawnOf(flags), phone);
    const fold = page.locator('.morning-letter').filter({ has: page.locator('summary', { hasText: summary }) });
    // The recorder is in the house; nothing that dawn left covers it.
    assert.equal(await fold.getAttribute('data-place'), 'house');
    await marksClear(page);
    const held = await pickUp(page, fold);
    assert.equal(await held.locator('p').innerText(), words + ' Dernière lecture 1275 pts.');
    // The picture of the desk is held with it, inside the sheet.
    const [picture, sheet] = await Promise.all([held.locator('canvas'), held].map(node => node.evaluate(n => { const r = n.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; })));
    assert.ok(picture[0] >= sheet[0] && picture[2] <= sheet[2] + 1 && picture[3] > picture[1], 'the desk is on the held sheet: ' + [picture, sheet]);
    return { page, fold };
  };
  // Stuck: the cassette half out in the picture, no tape to rewind, and two words where the tape would be.
  const stuck = await sheet({ 'epic.tapeOutcome': 2 }, 'Le magnétoscope', 'La cassette dépasse encore du lecteur, un ruban brillant jusqu’au fond. Mamie a passé la nuit sur le bureau\u00a0: pas de bande à rembobiner ce matin.');
  assert.equal(await stuck.page.locator('.tape-taken').innerText(), 'VHS\nMagnétoscope pris');
  assert.equal(await stuck.page.locator('button.tape-launch').count(), 0);
  await written(stuck.page, 'found.tapeJam');
  await stuck.page.waitForTimeout(400);
  await shot(stuck.page, 'aube5-coincee-' + size);
  // The baker's wife's sheets of that dawn are still there beside it.
  assert.ok(await stuck.page.locator('.morning-letter').count() >= 2, 'the recorder’s mark shares the picture with the others');
  await stuck.page.close();
  const sleeved = await sheet({ 'epic.tapeOutcome': 1, 'epic.vhs': 1 }, 'Le magnétoscope', 'Rembobinée, rangée dans sa jaquette. Sur l’étiquette de retour, la case est toujours cochée.');
  assert.equal(await sleeved.page.locator('.tape-taken').count(), 0);
  await written(sleeved.page, 'found.tapeRewound');
  await shot(sleeved.page, 'aube5-rembobinee-' + size);
  await sleeved.page.close();
  await (await sheet({ 'epic.tapeOutcome': 1 }, 'Le magnétoscope', 'Rembobinée, posée sur le magnétoscope, «\u00a0RETOUR\u00a0» vers le mur.')).page.close();
  const early = await sheet({ 'epic.tapeOutcome': 3 }, 'Le magnétoscope', 'Éjectée avant le portail. Ni rembobinée, ni abîmée.');
  await written(early.page, 'found.tapeEarly');
  await early.page.close();
  // A save from before the outcome was kept reads as it did; a tape never played has no sheet.
  await (await sheet({}, 'Cassette éjectée', 'La bande dépasse encore du lecteur.')).page.close();
  const none = await open(dawnOf({ 'epic.vhsPlayed': 0, 'epic.tapeOutcome': 4 }), phone);
  await none.locator('.morning-letter').first().waitFor();
  assert.equal(await none.locator('.morning-letter summary').filter({ hasText: /magnétoscope|Cassette/i }).count(), 0);
  await none.close();
  console.log('Dawn of day 5,', phone ? 'phone' : 'desktop', 'verified.');
}

async function freeSteps(phone) {
  const size = phone ? 'mobile' : 'bureau';
  const JAM = { 'epic.vhsPlayed': 1, 'epic.tapeOutcome': 2 };
  const page = await open(onDay(5, JAM), phone);
  const plaque = page.locator('.house-room[data-room=tape]');
  await plaque.waitFor();
  assert.match(await plaque.innerText(), /^LE COIN TÉLÉ\s+Cassette coincée · 15 min$/i);
  assert.equal(await page.locator('.house-room-calls[data-room=tape]').count(), 1);
  await shot(page, 'jour5-cour-' + size);
  await plaque.click();
  const corner = page.locator('.refuge-room');
  assert.equal(await corner.locator('[role=status]').innerText(), 'La bande est prise dans le lecteur.');
  assert.equal(await corner.locator('.room-clock').isVisible(), true);
  assert.equal(await corner.locator('.room-overlay').count(), 1);
  assert.equal(await apart(corner), 1);
  await corner.locator('.room-painting > img').evaluate(image => image.decode());
  await page.waitForTimeout(300);
  await shot(page, 'jour5-coincee-' + size);
  await corner.getByRole('button', { name: 'Regarder le magnétoscope', exact: true }).press('Enter');
  assert.equal(await corner.locator('[role=status]').innerText(), 'La cassette dépasse du lecteur, retenue par son ruban. Le crayon du carnet entre juste dans le moyeu de la bobine.');
  await shot(page, 'jour5-ruban-' + size);
  const before = await hours(page);
  await make(corner.getByRole('button', { name: 'Dégager la bande au crayon · 15 min', exact: true }));
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.tapeFreed'] === 5);
  assert.equal(before - await hours(page), 0.25);
  assert.equal(await corner.locator('[role=status]').innerText(), 'Le crayon dans le moyeu, un quart de tour à la fois. Le ruban rentre. Il garde un pli, à l’endroit du portail rouge. Un de plus\u00a0: tu comprends l’étiquette. Mamie retourne dans le magnétoscope.');
  assert.match(await corner.locator('.room-clock').innerText(), /^−15 min · /);
  assert.equal(await corner.locator('.room-overlay').count(), 0);
  assert.equal(await corner.locator('.btn-primary').count(), 0);
  await shot(page, 'jour5-degagee-' + size);
  // The tape back in, the corner has nothing left to give: in front of the VCR, Hugo says so.
  await corner.getByRole('button', { name: 'Regarder le magnétoscope', exact: true }).press('Enter');
  assert.equal(await corner.locator('.find-said').innerText(), 'La bande est rentrée. Plus rien à faire dans ce coin.');
  await corner.getByRole('button', { name: 'Revenir à la cour' }).click();
  await page.waitForFunction(() => document.querySelector('.house-room[data-room=tape] small')?.hidden === true);
  assert.equal(await page.locator('.house-room-calls[data-room=tape]').count(), 0);
  await page.close();
  // Too late in the day: the gesture is shown with its price, and cannot be made.
  const late = await open(onDay(6, JAM, 0.2), phone);
  await late.locator('.house-room[data-room=tape]').click();
  await late.getByRole('button', { name: 'Regarder le magnétoscope', exact: true }).press('Enter');
  assert.equal(await late.getByRole('button', { name: 'Dégager la bande au crayon · 15 min', exact: true }).isDisabled(), true);
  assert.match(await late.locator('.refuge-room [role=status]').innerText(), /plus assez de jour/);
  await late.close();
  console.log('The stuck tape, day 5,', phone ? 'phone' : 'desktop', 'verified.');
}

try {
  if (wants('day')) for (const phone of [false, true]) await daySteps(phone);
  if (wants('night')) await nightSteps();
  if (wants('dawn')) for (const phone of [false, true]) await dawnSteps(phone);
  if (wants('free')) for (const phone of [false, true]) await freeSteps(phone);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
