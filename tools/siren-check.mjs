// The town hall siren, « L’essai du mercredi », seen in a browser: the Wednesday test at noon on day 4 (a sound and a
// line, with the delivery slip arriving at the same hour and nothing over it), the lead on the town hall's pin, the
// find card under the lectern, the box open on the desk at home with its four points and its two wrong turns, the
// line of the Tonight card; the two pages the night stops on and the banner after them; the sheet at dawn, the
// siren in the grass, the Mayor's question the day after.
//   node --import tsx tools/siren-check.mjs [screenshot-directory] [only,…]
// Starts its own dev server on PS_PORT (5208 by default) and stops it when done.
// Steps: noon, find, box, night, dawn (all by default); mayor (night 7, about two minutes) only when named.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'vite';
import { launch, make, pressThing } from './browser.mjs';
import { marksClear, pickUp } from './dawn-things.mjs';
import { LOCATIONS } from '../src/core/data/locations.ts';
import { PUZZLE_CURVE, puzzleLevel } from '../src/core/difficulty.ts';
import { newGame, searchAttemptKey, travelTo } from '../src/core/game.ts';
import { NightSim } from '../src/core/night.ts';
import { circuitTiles, spotRng, turnTile } from '../src/core/scavenge.ts';
import { layout } from '../tests/operator.ts';

const output = process.argv[2];
const only = process.argv[3]?.split(',');
const wants = step => (only ? only.includes(step) : step !== 'mayor');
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
  await page.getByRole('button', { name: lang === 'fr' ? /^(▶ )?Continuer$/ : /^(▶ )?Continue$/ }).click();
  return page;
}
const game = newGame(54);
const SPOT = LOCATIONS.townhall.spots.findIndex(spot => spot.key === 'siren');
const onDay = (day, flags = {}, hoursLeft = 12, more = {}) => ({ ...game, day, where: 'home', hoursLeft, orchard: 'spared', flags, ...more });
/** The box at home, as it came. */
const boxed = (day, flags = {}, hoursLeft = 6, more = {}) => {
  const home = onDay(day, flags, hoursLeft, more);
  return { ...home, locations: { ...home.locations, townhall: { ...home.locations.townhall, searched: [SPOT] } } };
};
const shot = async (page, name) => { if (output) await page.screenshot({ path: join(output, 'siren-' + name + '.png') }); };
const saved = page => page.evaluate(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')));
const flagOf = async (page, key) => (await saved(page)).flags[key] ?? 0;
/** A night keeps its state in memory until dawn. */
const liveFlag = (page, key) => page.evaluate(k => window.__app.state.flags[k] ?? 0, key);
const hours = page => page.evaluate(() => window.__app.state.hoursLeft);
const rect = locator => locator.evaluate(node => { const r = node.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; });
const clear = (a, b) => a[2] <= b[0] + 1 || b[2] <= a[0] + 1 || a[3] <= b[1] + 1 || b[3] <= a[1] + 1;
const NOON_LINE = 'Midi. Mercredi. L’essai. Y a plus personne pour l’entendre, mais il est à l’heure.';
const NOTICE = 'ESSAI. Premier mercredi du mois, midi. Automatique, sur la pile de l’horloge. Un cycle\u00a0: une minute quarante et une. Ne pas se déranger. APPEL. Sélecteur sur APPEL, bouton rouge. Trois cycles. Rassemblement immédiat au pied de la sirène. Une batterie par appel.';
const HAND = 'En marge, de la main de la Maire\u00a0: “Le sélecteur reste sur ESSAI. On n’y touche pas.”';

/** No two points of a room overlap: each is a thumb wide on a phone. */
async function apart(room) {
  const boxes = await room.locator('.room-point').evaluateAll(points => points.map(point => point.getBoundingClientRect()).map(r => [r.left, r.top, r.right, r.bottom]));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) assert.ok(clear(boxes[i], boxes[j]), 'points ' + i + ' and ' + j + ' overlap: ' + JSON.stringify([boxes[i], boxes[j]]));
  return boxes.length;
}

// ───────────────────────────── Noon on day 4 ─────────────────────────────

async function noonSteps(phone) {
  const size = phone ? 'mobile' : 'bureau';
  // The morning: nothing has sounded, the town hall's pin has nothing to say.
  const morning = await open(onDay(4), phone);
  await morning.getByRole('button', { name: 'Prendre le break', exact: true }).click();
  assert.doesNotMatch(await morning.locator('[data-pin="townhall"]').textContent(), /sirène/i);
  assert.equal(await flagOf(morning, 'siren:noon'), 0);
  await morning.close();

  // Noon at home, in motion: one cycle, then his line as a subtitle; the delivery slip turned up at the same hour.
  const noon = await open(onDay(4, {}, 7), phone);
  await noon.waitForFunction(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['siren:noon'] === 1);
  assert.equal(await flagOf(noon, 'epic.found.sirenNoon'), 1);
  const slip = noon.locator('.mailbox-read');
  await slip.waitFor();
  const subtitle = noon.locator('#subtitle.on');
  await subtitle.waitFor();
  assert.equal(await subtitle.innerText(), NOON_LINE);
  // Nothing opened over the day: no card, no page, no toast. The slip is where it was, and nothing covers it.
  assert.equal(await noon.locator('dialog[open], .modal').count(), 0);
  assert.equal(await noon.locator('.toast').count(), 0);
  assert.ok(clear(await rect(slip), await rect(subtitle)), 'his line is not written over the mailbox: ' + JSON.stringify([await rect(slip), await rect(subtitle)]));
  // The plaque of the television corner is still there; the mailbox answers as it did (it is pressed on the picture, or from the keyboard).
  assert.equal(await noon.locator('.house-room[data-room="tape"]').count(), 1);
  assert.equal(await slip.evaluate(node => node.hidden), false);
  await shot(noon, 'jour4-midi-' + size);
  await slip.focus();
  await noon.keyboard.press('Enter');
  const paper = noon.locator('.delivery-slip');
  await noon.waitForFunction(() => document.querySelector('.delivery-slip')?.hidden === false);
  await noon.waitForTimeout(300);
  await shot(noon, 'jour4-midi-avis-' + size);
  // Held in the hand, the slip is over the whole yard, which is dimmed under it: his line is heard, and read again
  // once the slip is put back. What is checked is that the paper itself is whole on the screen.
  const held = await rect(paper.locator('.hand-paper'));
  const view = noon.viewportSize();
  assert.ok(held[0] >= 0 && held[1] >= 0 && held[2] <= view.width && held[3] <= view.height, 'the slip is held whole on the screen: ' + JSON.stringify(held));
  // The baker's wife's note came out of the box with the slip, held up to the screen: it is put back first.
  const note = noon.locator('.held-sheet[open]');
  if (await note.count()) await note.getByRole('button', { name: 'Reposer' }).click();
  // The slip is held in the hand over the yard: it goes back in the box before anything of the yard is pressed.
  await noon.getByRole('button', { name: 'Ranger l’avis', exact: true }).click();
  // The notebook has taken the test down on the page of the house.
  await noon.getByRole('button', { name: 'Carnet de terrain' }).first().click();
  const notes = await noon.locator('.field-notebook').innerText();
  assert.match(notes, /Mercredi, midi\. La sirène de la mairie a fait son essai, comme tous les premiers mercredis du mois\. Un cycle\. Je n’ai même pas levé la tête\./);
  await noon.locator('.field-notebook').getByRole('button', { name: 'Refermer' }).click();
  // The pin of the town hall remembers it; the post office's own lead of that day reads beside it.
  await noon.getByRole('button', { name: 'Prendre le break', exact: true }).click();
  const pin = noon.locator('[data-pin="townhall"]');
  assert.equal(await pin.locator('[data-lead="siren"]').textContent(), 'La sirène de midi');
  await shot(noon, 'jour4-carte-' + size);
  await noon.close();

  // With the television corner's card read too, the day has two leads, one pin each: both read.
  const reading = await open(onDay(4, { 'epic.found.tapeCard': 1 }, 7), phone);
  await reading.locator('#subtitle.on').waitFor();
  await reading.getByRole('button', { name: 'Prendre le break', exact: true }).click();
  assert.match(await reading.locator('[data-pin="post"]').textContent(), /Le chariot des colis/i);
  assert.match(await reading.locator('[data-pin="townhall"]').textContent(), /La sirène de midi/i);
  const leads = await Promise.all(['[data-pin="post"] [data-lead="tape"]', '[data-pin="townhall"] [data-lead="siren"]'].map(sel => rect(reading.locator(sel))));
  assert.ok(clear(leads[0], leads[1]), 'the two leads do not overlap: ' + JSON.stringify(leads));
  await reading.close();

  // Heard once: a reload of the same afternoon says nothing again; another day says nothing at all.
  const again = await open(onDay(4, { 'siren:noon': 1 }, 6), phone);
  await again.waitForTimeout(2300);
  assert.equal(await again.locator('#subtitle.on').count(), 0);
  await again.close();
  const other = await open(onDay(5, {}, 6), phone);
  await other.waitForTimeout(2300);
  assert.equal(await flagOf(other, 'siren:noon'), 0);
  await other.close();
  console.log('Noon on day 4,', phone ? 'phone' : 'desktop', 'verified.');
}

// ───────────────────────────── The find at the town hall ─────────────────────────────

/** How many times each piece of a board is turned to close the line (core/scavenge.ts). */
function circuitTurns(board) {
  const { side, inlet, outlet, tiles } = board;
  const goal = outlet * side + side - 1;
  const opposite = port => ((port << 2) | (port >> 2)) & 15;
  const step = (cell, port) => {
    const row = Math.floor(cell / side);
    const col = cell % side;
    if (port === 1) return row > 0 ? cell - side : null;
    if (port === 4) return row < side - 1 ? cell + side : null;
    if (port === 2) return col < side - 1 ? cell + 1 : null;
    return col > 0 ? cell - 1 : null;
  };
  const walk = (cell, entry, seen) => {
    let tile = tiles[cell];
    for (let turns = 0; turns < 4; turns++, tile = turnTile(tile)) {
      if (!(tile & entry)) continue;
      const exit = tile ^ entry;
      if (exit === 2 && cell === goal) return new Map([[cell, turns]]);
      const next = step(cell, exit);
      if (next === null || seen.has(next)) continue;
      const rest = walk(next, opposite(exit), new Set([...seen, next]));
      if (rest) return rest.set(cell, turns);
    }
    return null;
  };
  return walk(inlet * side, 8, new Set([inlet * side]));
}

async function findSteps(phone) {
  const size = phone ? 'mobile' : 'bureau';
  const visit = travelTo(onDay(4, { 'siren:noon': 1 }, 7), 'townhall');
  assert.ok(visit.ok);
  const there = { ...visit.value.state, encounter: null };
  const page = await open(there, phone);
  // The Mayor is met first, with her note of the day as it was.
  const meeting = page.getByRole('button', { name: 'OK', exact: true });
  if (await meeting.isVisible().catch(() => false)) await meeting.click();
  await pressThing(page.locator(`[data-spot="${SPOT}"]`));
  await page.locator('.wire-grid').waitFor();
  const state = await saved(page);
  const board = circuitTiles(spotRng(state.seed, 'townhall', 'siren', searchAttemptKey(state)), PUZZLE_CURVE[puzzleLevel(state)].circuit);
  for (const [cell, turns] of circuitTurns(board)) for (let n = 0; n < turns; n++) await page.locator('.wire-grid button').nth(cell).click();
  await page.getByRole('button', { name: 'Lampe allumée · Tester', exact: true }).click();
  // No toast telling what to do with it: a card, with the notice and what Hugo makes of it.
  const card = page.locator('dialog.siren-find[open]');
  await card.waitFor();
  assert.equal(await card.locator('.siren-find-kicker').innerText(), 'L’ESSAI DU MERCREDI');
  assert.equal(await card.locator('h2').textContent(), 'La sirène de la commune');
  assert.equal((await card.locator('.siren-notice p').allInnerTexts()).join(' '), NOTICE);
  assert.equal(await card.locator('.siren-notice p').count(), 2);
  assert.equal(await card.locator('.siren-find-hand').innerText(), HAND);
  assert.equal(await card.locator('.siren-find-said').innerText(), '«\u00a0Un cycle, personne ne se dérange. Trois, tout le monde rapplique au pied du machin. Tout le monde… Ça me donne une idée.\u00a0»');
  assert.doesNotMatch(await card.innerText(), /vous|Poste|batterie contre/i);
  await card.locator('img').evaluate(image => image.decode());
  // Everything of the card can be reached on the screen: the button is in view, or one scroll away inside the card.
  const view = page.viewportSize();
  const frame = await rect(card);
  assert.ok(frame[0] >= 0 && frame[2] <= view.width + 1 && frame[1] >= 0 && frame[3] <= view.height + 1, 'the card fits the screen: ' + JSON.stringify(frame));
  const type = await card.locator('.siren-notice').evaluate(node => parseFloat(getComputedStyle(node).fontSize));
  assert.ok(type >= 14, 'the notice is typed at a readable size: ' + type);
  await shot(page, 'mairie-boitier-' + size);
  await card.locator('.seal-actions').scrollIntoViewIfNeeded();
  await shot(page, 'mairie-boitier-bas-' + size);
  assert.equal(await flagOf(page, 'epic.found.sirenNotice'), 1);
  await card.getByRole('button', { name: 'Emporter le boîtier', exact: true }).click();
  await page.locator('dialog.siren-find').waitFor({ state: 'detached' });
  assert.equal(await page.locator('.toast').filter({ hasText: /sirène/i }).count(), 0);
  // The notebook has the notice under the Mayor's name, with the lid as its print.
  await page.getByRole('button', { name: 'Carnet de terrain' }).first().click();
  const book = page.locator('.field-notebook');
  assert.match(await book.innerText(), /Sous le couvercle\u00a0: un cycle, c’est l’essai, on ne se dérange pas\. Trois cycles, c’est l’appel\u00a0: rassemblement au pied de la sirène\. La Maire a écrit qu’on ne touche pas au sélecteur\./);
  await page.waitForTimeout(300);
  await shot(page, 'mairie-carnet-' + size);
  await page.close();
  console.log('The find at the town hall,', phone ? 'phone' : 'desktop', 'verified.');
}

// ───────────────────────────── The box on the desk ─────────────────────────────

async function boxSteps(phone) {
  const size = phone ? 'mobile' : 'bureau';
  const home = await open(boxed(4, { 'siren:noon': 1 }, 6), phone);
  const thing = home.locator('.house-thing[data-room="siren"]');
  await thing.waitFor();
  assert.match(await thing.innerText(), /^Boîtier de sirène\s+Le boîtier est sur le bureau$/);
  // Day 4 keeps what it had: the plaque of the television corner, the mailbox and its slip. The box covers neither.
  assert.equal(await home.locator('.house-room[data-room="tape"]').count(), 1);
  assert.match(await home.locator('.house-room[data-room="tape"]').innerText(), /^LE COIN TÉLÉ/i);
  for (const other of ['.house-room[data-room="tape"]', '.mailbox-read']) assert.ok(clear(await rect(thing), await rect(home.locator(other))), 'the box does not cover ' + other);
  assert.equal(await home.locator('.siren-forecast').count(), 0, 'the Tonight card says nothing of a box that is not set');
  await shot(home, 'jour4-cour-' + size);
  const before = await hours(home);
  const battery = (await saved(home)).inventory.battery;
  await thing.click();
  const room = home.locator('.refuge-room');
  assert.equal(await room.locator('h2').textContent(), 'Boîtier de sirène');
  assert.equal(await room.locator('[role=status]').innerText(), 'Le boîtier est ouvert sur le bureau, le calendrier sous le couvercle. Dedans\u00a0: un sélecteur, un bouton rouge au bout de dix mètres de fil, un logement vide.');
  assert.equal(await apart(room), 4);
  assert.equal(await room.locator('.room-clock').isVisible(), true);
  await room.locator('.room-painting img').evaluate(image => image.decode());
  await home.waitForTimeout(300);
  await shot(home, 'boitier-ouvert-' + size);
  const status = () => room.locator('[role=status]').innerText();
  const look = async name => {
    if (await room.getByText('Vue d’ensemble').isVisible()) await room.getByText('Vue d’ensemble').click();
    await room.getByRole('button', { name, exact: true }).press('Enter');
  };
  const acts = () => room.locator('.btn-primary').allTextContents();
  // The painting follows the work: the box is where the words say, set as they say.
  const painted = async name => assert.match(await room.locator('.room-painting > img').last().getAttribute('src'), new RegExp('/' + name + '[.-][^/]*webp'), 'the painting is ' + name);
  // Whatever is offered at the foot of the picture ends on the screen.
  const whole = async () => {
    for (const box of await Promise.all((await room.locator('.lived-story .btn-primary').all()).map(rect))) assert.ok(box[3] <= home.viewportSize().height, 'a gesture ends below the screen: ' + JSON.stringify(box));
  };
  await painted('siren-box');
  // The lid, read again: the criterion for everything else.
  await look('Relire le couvercle');
  assert.equal(await status(), NOTICE + ' ' + HAND);
  assert.deepEqual(await acts(), []);
  await shot(home, 'boitier-couvercle-' + size);
  // The bay refuses a battery for as long as the box is neither set nor hung.
  await look('Regarder le logement');
  assert.equal(await status(), 'Deux cosses, un logement vide. “Une batterie par appel.” Pas avant qu’elle soit réglée, et à sa place.');
  assert.deepEqual(await acts(), []);
  // The selector: the test, to see; then the call.
  await look('Regarder le sélecteur');
  assert.equal(await status(), 'Deux positions\u00a0: ESSAI, APPEL. Il est sur ESSAI depuis si longtemps que la peinture a séché par-dessus.');
  assert.deepEqual(await acts(), ['Faire un essai, pour voir · 15 min', 'Forcer le sélecteur sur APPEL · 15 min']);
  await shot(home, 'boitier-selecteur-' + size);
  await make(room.getByRole('button', { name: 'Faire un essai, pour voir · 15 min', exact: true }));
  assert.equal(await status(), 'Un cycle. Une minute quarante et une, le pavillon contre le genou. Tu vas à la fenêtre\u00a0: sur le chemin, rien. C’est écrit sous le couvercle. Ne pas se déranger. Ils l’ont entendu tous les premiers mercredis de leur vie.');
  assert.equal(before - await hours(home), 0.25);
  assert.equal((await saved(home)).inventory.battery, battery, 'the test runs on the clock’s cell');
  await shot(home, 'boitier-essai-' + size);
  await look('Regarder le sélecteur');
  assert.equal(await status(), 'Deux positions\u00a0: ESSAI, APPEL. Il est sur ESSAI depuis si longtemps que la peinture a séché par-dessus. L’essai marche très bien. C’est tout le problème.');
  assert.deepEqual(await acts(), ['Forcer le sélecteur sur APPEL · 15 min']);
  await make(room.getByRole('button', { name: 'Forcer le sélecteur sur APPEL · 15 min', exact: true }));
  assert.equal(await status(), 'Un coup de pince. La peinture craque, le sélecteur passe sur APPEL. Tu n’appuies pas sur le bouton rouge. Pas ici.');
  await painted('siren-box-call');
  // The bracket: two posts with what each would come to tonight, and his own gutter.
  await look('Chercher où l’accrocher');
  assert.equal(await status(), 'Une patte de fixation, deux trous. Il lui faut de la hauteur\u00a0: le poteau du portail, le poteau du verger. Ou ta façade, sous la gouttière\u00a0: c’est là qu’une mairie la visserait.');
  assert.deepEqual(await acts(), ['L’accrocher au poteau du portail · 30 min', 'L’accrocher au poteau du verger · 30 min', 'La visser sous la gouttière · 30 min']);
  assert.deepEqual(await room.locator('.room-act small').allInnerTexts(), [
    '6 passent côté Grange, vague 1. Appelés d’ici, ils feraient le tour côté Portail.',
    '6 passent côté Grange, vague 1. Appelés d’ici, ils feraient le tour côté Verger.',
  ]);
  if (!phone) await whole();
  await shot(home, 'boitier-patte-' + size);
  await make(room.getByRole('button', { name: 'La visser sous la gouttière · 30 min', exact: true }));
  assert.equal(await status(), 'L’échelle, deux chevilles, le fil par la fenêtre. Sous la gouttière, elle a l’air d’être à sa place. Tu relis le couvercle. “Rassemblement immédiat au pied de la sirène.” Le pied de la sirène, ici, c’est ton paillasson. Tu redescends tout.');
  await painted('siren-box-call');
  await shot(home, 'boitier-gouttiere-' + size);
  await look('Chercher où l’accrocher');
  assert.match(await status(), / Deux trous dans le crépi, sous la gouttière\. Ils resteront\.$/);
  await make(room.getByRole('button', { name: 'L’accrocher au poteau du portail · 30 min', exact: true }));
  assert.equal(await status(), 'Elle pend au poteau du portail, le pavillon vers le chemin. Le fil du bouton rouge passe par la fenêtre et finit au coin du bureau.');
  await painted('siren-gate-call');
  assert.equal(await apart(room), 4);
  // Hung on the wrong side, it is carried to the other post for the same half hour.
  await look('Chercher où l’accrocher');
  assert.deepEqual(await acts(), ['La décrocher et la porter au poteau du verger · 30 min']);
  await make(room.getByRole('button', { name: 'La décrocher et la porter au poteau du verger · 30 min', exact: true }));
  assert.equal(await status(), 'Elle pend au poteau du verger, le pavillon vers le sentier. Le fil du bouton rouge passe par la fenêtre et finit au coin du bureau.');
  await painted('siren-orchard-call');
  assert.equal(before - await hours(home), 0.25 + 0.25 + 0.5 + 0.5 + 0.5);
  // The battery: no daylight, one battery, and the count of what was lost.
  await look('Regarder le logement');
  assert.equal(await status(), 'Deux cosses, un logement vide. “Une batterie par appel.”');
  assert.deepEqual(await acts(), ['Brancher une batterie · 1 batterie']);
  await shot(home, 'boitier-logement-' + size);
  await make(room.getByRole('button', { name: 'Brancher une batterie · 1 batterie', exact: true }));
  assert.equal(await status(), 'La batterie est dans son logement. Le bouton rouge est au coin du bureau. Ce soir, ce ne sera pas l’essai. 45 min de travail, et 45 min de plus à faire ce que le couvercle disait de ne pas faire.');
  await painted('siren-orchard-armed');
  assert.equal((await saved(home)).inventory.battery, battery - 1);
  assert.equal(await flagOf(home, 'siren:night'), 4);
  assert.deepEqual(await acts(), []);
  await shot(home, 'boitier-branche-' + size);
  await room.getByRole('button', { name: 'Revenir à la cour' }).click();
  // Back in the yard: the list says it is ready, the Tonight card names the side, the plan shows the detour.
  await home.waitForFunction(() => /Appel prêt · Verger/.test(document.querySelector('.house-thing[data-room="siren"]')?.textContent ?? ''));
  const tonight = home.locator('.siren-forecast');
  assert.match(await tonight.innerText(), /^Sirène · appel côté Verger\s*Voir la porte$/i);
  // On a computer this line waits in the house's panel.
  if (!await tonight.isVisible()) await home.locator('.yard-home').click();
  await shot(home, 'jour4-ce-soir-' + size);
  // Opened again, nothing is left to set: the four points read, and no clock runs.
  await home.locator('.house-thing[data-room="siren"]').click();
  assert.match(await status(), /^La batterie est dans son logement\./);
  assert.equal(await room.locator('.room-clock').isVisible(), false);
  await look('Chercher où l’accrocher');
  assert.deepEqual(await acts(), []);
  await home.close();

  // No battery in the stock: the bay says what is missing, and waits. Too late in the day: the gestures wait too.
  const empty = await open(boxed(5, { 'siren:call': 1, 'siren:approach': 1, 'siren:hung': 4 }, 6, { inventory: { ...game.inventory, battery: 0 } }), phone);
  await empty.locator('.house-thing[data-room="siren"]').click();
  assert.equal(await empty.locator('.refuge-room [role=status]').innerText(), 'Elle pend au poteau du portail, le pavillon vers le chemin. Le fil du bouton rouge passe par la fenêtre et finit au coin du bureau.');
  await empty.getByRole('button', { name: 'Regarder le logement', exact: true }).press('Enter');
  assert.equal(await empty.getByRole('button', { name: 'Il faut 1 batterie', exact: true }).isDisabled(), true);
  await empty.close();
  const late = await open(boxed(5, {}, 0.1), phone);
  assert.match(await late.locator('.house-thing[data-room="siren"]').innerText(), /Le boîtier est sur le bureau/);
  await late.locator('.house-thing[data-room="siren"]').click();
  await late.getByRole('button', { name: 'Regarder le sélecteur', exact: true }).press('Enter');
  assert.equal(await late.getByRole('button', { name: 'Forcer le sélecteur sur APPEL · 15 min', exact: true }).isDisabled(), true);
  assert.match(await late.locator('.refuge-room [role=status]').innerText(), /plus assez de jour/);
  await late.close();

  // In English the box reads the same.
  const english = await open(boxed(4, {}, 6), phone, { lang: 'en' });
  assert.match(await english.locator('.house-thing[data-room="siren"]').innerText(), /The box is on the desk/);
  await english.locator('.house-thing[data-room="siren"]').click();
  await english.getByRole('button', { name: 'Look for somewhere to hang it', exact: true }).press('Enter');
  assert.deepEqual(await english.locator('.refuge-room .room-act small').allInnerTexts(), [
    '6 pass on the Barn side, wave 1. Called from here, they would come round by the Gate side.',
    '6 pass on the Barn side, wave 1. Called from here, they would come round by the Orchard side.',
  ]);
  await shot(english, 'boitier-anglais-' + size);
  await english.close();
  console.log('The box on the desk,', phone ? 'phone' : 'desktop', 'verified.');
}

// ───────────────────────────── The night of the call ─────────────────────────────

const ARMED = (day, side) => ({ 'siren:noon': 1, 'siren:call': 1, 'siren:approach': side, 'siren:hung': day, 'siren:night': day });

async function toNight(page) {
  for (const name of ['Attendre la nuit', 'Prendre le poste']) await page.getByRole('button', { name, exact: true }).click();
}

async function nightSteps(phone) {
  const size = phone ? 'mobile' : 'bureau';
  // Night 5, the call from the orchard post: the first wave's walkers were coming by the back.
  const page = await open(boxed(5, ARMED(5, 2), 0, { inventory: { ...game.inventory, battery: 2 } }), phone);
  await toNight(page);
  const beat = page.locator('.night-beat');
  await beat.waitFor({ timeout: 90000 });
  assert.equal(await beat.locator('h2').textContent(), 'L’essai du mercredi');
  assert.match(await beat.innerText(), /Ils passent au large, le long de la haie\. Tu appuies sur le bouton rouge\./);
  assert.equal(await page.locator('.banner.on').filter({ hasText: /Sirène/ }).count(), 0, 'the banner waits for the page');
  await page.waitForTimeout(500);
  await shot(page, 'nuit5-page1-' + size);
  await beat.getByRole('button').last().click();
  await beat.getByText(/^Premier cycle\u00a0: pas un ne bronche\./).waitFor();
  const second = await beat.innerText();
  assert.match(second, /Premier cycle\u00a0: pas un ne bronche\. C’est l’essai, ils connaissent\. Deuxième cycle\. Troisième\. Les têtes se lèvent une à une, et ils font le tour\u00a0: rassemblement au pied de la sirène\./);
  assert.match(second, /Seuls ceux qui marchent ont tourné\u00a0: les bêtes n’ont jamais su ce qu’était un mercredi\. Une batterie, un appel\. Il n’y en aura pas d’autre\./);
  assert.doesNotMatch(second, /Maire/);
  assert.match(second, /Trois cycles\. C’est pas l’essai, les gars\./, 'what Hugo says is written on the page');
  await page.waitForTimeout(500);
  await shot(page, 'nuit5-page2-' + size);
  await beat.getByRole('button').last().click();
  await beat.waitFor({ state: 'detached' });
  await page.getByText('Sirène · ils font le tour par le verger').waitFor();
  assert.equal(await liveFlag(page, 'beat:siren'), 1);
  assert.equal(await liveFlag(page, 'siren:mayor'), 0);
  await page.waitForTimeout(700);
  await shot(page, 'nuit5-bandeau-' + size);
  await page.close();

  // The same night played again: one card.
  const again = await open(boxed(5, { ...ARMED(5, 1), 'beat:siren': 1 }, 0), phone);
  await toNight(again);
  await again.locator('.night-beat').waitFor({ timeout: 90000 });
  assert.match(await again.locator('.night-beat').innerText(), /Trois cycles\. Ils font le tour, vers le pied de la sirène\./);
  await shot(again, 'nuit5-rejouee-' + size);
  await again.locator('.night-beat').getByRole('button').last().click();
  await again.getByText('Sirène · ils font le tour par le portail').waitFor();
  await again.close();
  console.log('The night of the call,', phone ? 'phone' : 'desktop', 'verified.');
}

/** Night 7, behind a full yard: the Mayor is in it when the third wave starts, and the page has one line about her. */
async function mayorSteps() {
  const strong = layout(boxed(7, ARMED(7, 1), 0), 5);
  const page = await open({ ...strong, flags: { ...strong.flags, ...ARMED(7, 1) } }, false);
  await toNight(page);
  const beat = page.locator('.night-beat');
  const deadline = Date.now() + 8 * 60 * 1000;
  // Whatever else the night stops for is read through; the siren's page is the one with its title.
  for (;;) {
    await beat.waitFor({ timeout: Math.max(1000, deadline - Date.now()) });
    if (await beat.locator('h2').textContent() === 'L’essai du mercredi') break;
    while (await beat.count() && await beat.locator('h2').textContent() !== 'L’essai du mercredi') {
      await beat.getByRole('button').last().click();
      await page.waitForTimeout(250);
    }
  }
  // The night lays this page by itself: a press that comes at once is taken for the one before it (engine/unasked.ts).
  await page.waitForTimeout(1200);
  await beat.getByRole('button').last().click();
  await beat.getByText(/^Premier cycle/).waitFor();
  const words = await beat.innerText();
  assert.equal(await liveFlag(page, 'siren:mayor'), 1);
  assert.match(words, /Au premier cycle, la Maire a baissé son mégaphone\. Elle a toujours laissé passer la sirène\. Elle reprendra après\./);
  await page.waitForTimeout(500);
  await shot(page, 'nuit7-maire-bureau');
  await page.close();
  console.log('Night 7: the Mayor’s line verified.');
}

// ───────────────────────────── What the call leaves ─────────────────────────────

const dawnOf = (day, flags) => ({
  ...boxed(day, flags, 0), phase: 'morning',
  lastNight: { ...new NightSim(day, game.yard, game.seed).report(), highlight: { kind: 'breach', sector: 'verger' } },
});

async function dawnSteps(phone) {
  const size = phone ? 'mobile' : 'bureau';
  const dawn = await open(dawnOf(4, ARMED(4, 2)), phone);
  const fold = dawn.locator('.morning-letter[data-siren="trampled"]');
  assert.equal(await fold.locator('summary').innerText(), 'Au pied du poteau');
  // It lies at the foot of the post, clear of what else that dawn left.
  assert.equal(await fold.getAttribute('data-place'), 'post');
  await marksClear(dawn);
  await pickUp(dawn, fold);
  assert.equal(await fold.locator('p').innerText(), 'Au pied du poteau, l’herbe est tassée en rond. Le boîtier est par terre, le pavillon à plat\u00a0: quelqu’un s’est appuyé dessus. Ils sont venus au rassemblement, et ils ont attendu qu’on leur dise pourquoi.');
  await dawn.waitForFunction(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).flags['epic.found.sirenTrampled'] === 1);
  // Day 4's own sheets are still there beside it.
  assert.ok(await dawn.locator('.morning-letter').count() >= 2, 'the siren’s mark shares the picture with the others: ' + await dawn.locator('.morning-letter summary').allInnerTexts());
  await dawn.waitForTimeout(400);
  await shot(dawn, 'aube5-pied-du-poteau-' + size);
  await dawn.close();
  // Hung and never connected: said once, the first morning.
  const idle = await open(dawnOf(4, { 'siren:call': 1, 'siren:approach': 2, 'siren:hung': 4 }), phone);
  const pole = idle.locator('.morning-letter[data-siren="idle"]');
  assert.equal(await pole.locator('summary').innerText(), 'Au poteau');
  assert.equal(await pole.getAttribute('data-place'), 'pole');
  await marksClear(idle);
  await pickUp(idle, pole);
  assert.equal(await pole.locator('p').innerText(), 'Le boîtier a passé la nuit au poteau, sans batterie. Il n’a appelé personne. Il reste à le brancher.');
  await shot(idle, 'aube5-au-poteau-' + size);
  await idle.close();
  const quiet = await open(dawnOf(5, { 'siren:call': 1, 'siren:approach': 2, 'siren:hung': 4 }), phone);
  await quiet.waitForTimeout(900);
  assert.equal(await quiet.locator('.morning-letter[data-siren]').count(), 0);
  await quiet.close();

  // The day after: it lies in the grass, nothing is left to open, and the Mayor has a question.
  const after = await open(boxed(5, ARMED(4, 2), 12), phone);
  const grass = after.locator('[data-lying="sirenGrass"]');
  assert.equal(await grass.locator('summary').innerText(), 'Sirène dans l’herbe · Verger');
  await grass.locator('summary').click();
  const held = grass.locator('dialog.held-sheet');
  await held.waitFor();
  assert.match(await held.innerText(), /Le pavillon est à plat, la poignée tordue\. Elle a appelé une fois\./);
  await held.locator('.held-back').click();
  assert.equal(await after.locator('.house-thing[data-room="siren"]').count(), 0);
  assert.equal(await after.locator('.siren-forecast').count(), 0);
  await shot(after, 'jour5-cour-' + size);
  await after.close();
  // She is met on arrival: the drive is made from the yard.
  const drive = async save => {
    const page = await open(save, phone);
    await page.getByRole('button', { name: 'Prendre le break', exact: true }).click();
    await page.locator('[data-pin="townhall"]').click();
    await page.locator('.map-actions .btn-primary').click();
    await page.locator('.btn.skip').click();
    // The herd is on the road that morning: it is watched across.
    await page.locator('[data-route=wait]').click();
    await page.locator('.card.dialogue').waitFor({ timeout: 30000 });
    return page;
  };
  const hall = await drive(boxed(5, ARMED(4, 2), 12));
  const note = hall.locator('.card.dialogue .note');
  assert.equal(await note.innerText(), 'Vous repartez avec deux panneaux électoraux. Le pupitre est resté ouvert. “J’ai compté trois cycles, cette nuit, du côté du lavoir. Un rassemblement non déclaré en mairie. Vous avez eu du monde, au moins\u00a0?”');
  assert.equal(await flagOf(hall, 'siren:heard'), 1);
  assert.equal(await flagOf(hall, 'epic.found.sirenMayor'), 1);
  await shot(hall, 'jour5-maire-' + size);
  await hall.close();
  // Two days after, she has nothing to add.
  const silent = await drive(boxed(6, ARMED(4, 2), 12));
  assert.doesNotMatch(await silent.locator('.card.dialogue').innerText(), /trois cycles/);
  await silent.close();
  console.log('What the call leaves,', phone ? 'phone' : 'desktop', 'verified.');
}

try {
  if (wants('noon')) for (const phone of [false]) await noonSteps(phone);
  if (wants('find')) for (const phone of [false]) await findSteps(phone);
  if (wants('box')) for (const phone of [false]) await boxSteps(phone);
  if (wants('night')) for (const phone of [false]) await nightSteps(phone);
  if (wants('mayor')) await mayorSteps();
  if (wants('dawn')) for (const phone of [false]) await dawnSteps(phone);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
