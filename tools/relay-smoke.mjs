// node --import tsx tools/relay-smoke.mjs
// The last-watch witnesses give their figures while the player turns the dials: nothing moves a dial but the player.
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { newGame } from '../src/core/game.ts';
import { launch } from './browser.mjs';

const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const browser = await launch();
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, locale: 'en-GB' });
  const errors = [];
  p.on('pageerror', error => errors.push(error.message));
  const state = { ...newGame(11), day: 7, hoursLeft: 0, orchard: 'spared', flags: { 'epic.neighbor': 1, 'epic.cub': 1, 'epic.band.pane': 3 } };
  for (const gate of Object.values(state.yard.barricades)) gate.hp = 100000;
  state.yard.houseHp = 100000;
  await p.addInitScript(save => {
    for (const [key, value] of Object.entries({ warned:'1', coach:'1', lang:'en', sound:'off', 'save.v1':JSON.stringify(save) }))
      localStorage.setItem('putrid-swarm.' + key, value);
  }, state);
  await p.goto(server.resolvedUrls.local[0]);
  const button = name => p.getByRole('button', { name, exact: true });
  await p.locator('[data-menu-item=continue]').click();
  await button('Wait for night').click();
  await button('Take the desk').click();
  await p.locator('.night-alert').waitFor({ state: 'attached' });
  await p.keyboard.press('F4'); // Built-in development speed-up for the waves leading to the relay.
  const frequency = p.getByRole('slider', { name:'Frequency' });
  const phase = p.getByRole('slider', { name:'Phase' });
  // La Maire's arrival stops the night on its own pages (src/scenes/beat.ts): turn them as a player would.
  for (const until = Date.now() + 170000; !(await frequency.isVisible()); ) {
    if (Date.now() > until) throw new Error('the relay never opened');
    const page = p.locator('.night-beat footer .btn');
    if (await page.isVisible()) await page.click();
    await p.waitForTimeout(250);
  }
  assert.equal(await frequency.inputValue(), '1');
  assert.equal(await phase.inputValue(), '0');
  await frequency.press('ArrowRight');
  const clue = p.locator('.relay-clue');
  await clue.filter({ hasText: 'Frequency 4' }).waitFor();
  assert.equal(await frequency.inputValue(), '2', 'the third flash moved the dial out of the player’s hand');
  await clue.filter({ hasText: 'Phase 2' }).waitFor();
  assert.equal(await phase.inputValue(), '0', 'the child’s steps moved a dial nobody touched');
  await p.locator('.relay-rack label span').filter({ hasText: 'Frequency · 4' }).waitFor();
  await p.locator('.relay-rack label span').filter({ hasText: 'Phase · 2' }).waitFor();
  assert.equal(await p.locator('.last-watch-state').getAttribute('data-locked'), 'false');
  await frequency.press('ArrowRight');
  await frequency.press('ArrowRight');
  await phase.press('ArrowRight');
  await phase.press('ArrowRight');
  // The switch painted on the set, thrown up to OK.
  const lever = p.getByRole('switch', { name: /Relay switch/ });
  const meter = p.locator('.relay-carrier-meter');
  const strength = () => meter.evaluate(el => Number(el.style.getPropertyValue('--strength')));
  assert.ok(await strength() > 0 && await strength() < 1, 'aligned dials leave headroom for acquisition');
  await lever.click();
  assert.equal(await lever.getAttribute('aria-checked'), 'true');
  await p.locator('.last-watch-state').filter({ hasText: 'Acquiring carrier' }).waitFor();
  assert.equal(await meter.getAttribute('data-caught'), null);
  await p.locator('.last-watch-state').filter({ hasText: 'Relay connected' }).waitFor();
  assert.equal(await meter.getAttribute('data-caught'), 'true');
  assert.equal(await strength(), 1);
  await button('Field notebook').click();
  const leaf = p.locator('.notebook-leaf');
  await leaf.getByText(/Frequency 4/).waitFor();
  await leaf.getByText(/Phase 2/).waitFor();
  await leaf.getByText(/crests line up/).waitFor();
  await button('Close notebook').click();
  const review = p.getByRole('button', { name: /View camera/ });
  await review.waitFor();
  assert.match(await p.locator('.relay-clue').innerText(), /click of your mic makes four/);
  await p.clock.install();
  const now = await p.evaluate(() => Date.now());
  await p.clock.pauseAt(now + 100);
  const clickAtRest = async loc => {
    const box = await loc.boundingBox();
    assert.ok(box);
    await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  };
  const preview = p.locator('.epic-field .garden-feed');
  const pixels = () => preview.evaluate(canvas => canvas.toDataURL());
  const step = dt => p.evaluate(age => window.__app.scene.epic.update(age), dt);
  await clickAtRest(review);
  const tuned = await pixels();
  await step(.09);
  assert.notEqual(await pixels(), tuned);
  await step(.2);
  const settled = await pixels();
  await step(.25);
  assert.equal(await pixels(), settled);
  await clickAtRest(button('Inspect the relay'));
  await p.getByRole('switch', { name: /Relay switch/ }).waitFor();
  assert.equal(await p.getByRole('switch', { name: /Relay switch/ }).getAttribute('aria-checked'), 'true');
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await clickAtRest(review);
  const steady = await pixels();
  await step(.09);
  assert.equal(await pixels(), steady);
  await clickAtRest(button('Back to the desk'));
  await p.locator('.epic-night').waitFor({ state:'detached' });
  assert.deepEqual(errors, []);
  console.log('Passed: both witnesses give their figure, the dials stay where the player put them, and the desk reconnects.');
} finally {
  await browser.close();
  await server.close();
}
