// node tools/day-rhythm-check.mjs [screenshots directory]
// Exercise the real controls on a deterministic Monday. Skip idle hours between scenarios.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { launch } from './browser.mjs';

const dir = process.argv[2];
if (dir) await mkdir(dir, { recursive: true });
const server = await createServer({ server: { host: '127.0.0.1', port: 4931, hmr: false, open: false } });
await server.listen();
const browser = await launch();
const errors = [];

async function run(lang, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: lang === 'en' ? 'reduce' : 'no-preference' });
  page.setDefaultTimeout(9000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.text().includes('[app] frame failed')) errors.push(m.text()); });
  const click = q => page.locator(q).click();
  const wait = q => page.locator(q).waitFor();
  const press = k => page.keyboard.press(k);
  const state = () => page.evaluate(() => window.__app.state);
  const shot = async label => {
    if (!dir) return;
    await page.mouse.move(2, 2);
    await page.waitForTimeout(330);
    await page.screenshot({ path: dir + '/' + lang + '-' + label + '.png' });
  };
  const morning = async (id, hours = 12) => {
    await page.evaluate(async ({ id, hours }) => {
      const { newGame } = await import('/src/core/game.ts');
      const { DayScene } = await import('/src/scenes/day.ts');
      const a = window.__app;
      const base = newGame(11);
      a.state = { ...base, day: 2, hoursLeft: hours,
        flags: id ? { 'week.version': 1, ['week.date.' + id]: 2 } : {} };
      a.swap(new DayScene(a));
    }, { id, hours });
    await wait('.yard-desktop .topbar');
  };
  const skipTo = async hours => page.evaluate(hoursLeft => {
    const a = window.__app;
    a.state = { ...a.state, hoursLeft };
    a.scene.refresh();
  }, hours);
  const cue = async key => {
    await wait('.yard-moment[data-lying=' + key + '] button');
    assert.equal(await page.locator('.yard-moment').count(), 1);
  };
  await page.addInitScript(lang => {
    for (const [k,v] of Object.entries({ warned:'1', sound:'off', coach:'1', lang })) localStorage.setItem('putrid-swarm.' + k, v);
  }, lang);
  await page.goto(server.resolvedUrls.local[0], { timeout: 60000 });
  await page.waitForFunction(() => window.__app && !window.__app.pendingScene && !document.querySelector('.loading'), null, { timeout: 90000 });
  await morning('parcel');
  await cue('carrier');
  const first = await state();
  const view = () => page.evaluate(() => window.__app.scene.view);
  const initial = await view();
  await shot('morning');
  assert.equal(await page.locator('.door-chips .row:visible,.day-prep:visible').count(), 0);
  assert.equal(await page.locator('.dev-card:visible').count(), 7);
  await click('.yard-home');
  assert.equal(await page.locator('.door-chips [data-door]:visible').count(), 4);
  assert.deepEqual(await view(), initial);
  await click('.yard-home');
  await press('Digit2');
  await wait('.dev-card.sel');
  await shot('building');
  await press('Escape');
  await press('Escape');
  await press('r');
  await cue('carrier');
  await click('.yard-moment button');
  // La Factrice stays by the mailbox to say it, turns round and walks back to the road. Her words stay among the reports.
  await wait('.yard-words button');
  const visitor = () => page.evaluate(() => window.__app.scene.visitor?.pose() ?? null);
  const heard = await visitor();
  assert.equal(heard.presence, 1);
  assert.equal(await page.locator('#yard-management:not([hidden])').count(), 0);
  await shot('heard');
  assert.deepEqual(await visitor(), heard);
  await click('.yard-words button');
  if (lang === 'fr') {
    await page.waitForFunction(x => window.__app.scene.visitor?.pose().x < x - 1, heard.x);
    assert.equal((await visitor()).turned, -1);
  }
  await page.waitForFunction(() => !window.__app.scene.visitor);
  assert.equal((await state()).hoursLeft, 12);
  await click('.yard-home');
  await wait('.crowd-warning');
  await press('Escape');
  await press('r');
  await click('[data-lying=parcel] .yard-mark');
  await click('.week-picture');
  await click('.week-close');
  await wait('[data-lying=parcel] .yard-mark:focus');
  assert.deepEqual((await state()).inventory, first.inventory);
  await skipTo(7);
  await cue('parcel');
  await shot('noon');
  await click('.yard-moment button');
  await click('.week-picture');
  await click('[data-answer=help]');
  await click('.week-close');
  await cue('orchardFeed');
  assert.equal((await state()).hoursLeft, 6.5);
  assert.equal((await state()).flags['week.answer.parcel'], 1);
  await page.reload({ timeout: 60000 });
  await click('[data-menu-item=continue]');
  await cue('orchardFeed');
  assert.equal(await page.locator('[data-lying=parcel]').count(), 0);
  assert.equal((await state()).hoursLeft, 6.5);
  await skipTo(3);
  await shot('afternoon');
  await click('.yard-moment button');
  await click('.held-sheet[open] .held-back');
  await cue('tins');
  await skipTo(1 / 6);
  assert.equal(await page.locator('.yard-moment').count(), 0);
  await skipTo(.5);
  await cue('tins');
  await shot('evening');
  await click('.day-actions > button:last-child');
  assert.match(await page.locator('[data-task=tins]').innerText(), /18:45/);
  await press('Escape');
  await click('.yard-moment button');
  const hedge = lang === 'fr' ? 'Verger' : 'Orchard';
  await click('.wire-scene .room-point[aria-label="' + hedge + '"]');
  await click('[data-wire-height=knee]');
  await click('[data-wire-act=rig]');
  await wait('[data-wire-act=unrig]');
  await click('.wire-scene .lived-leave');
  await click('.yard-home');
  await wait('.rattle-rigged');
  await press('Escape');
  assert.equal((await state()).hoursLeft, .25);
  assert.equal((await state()).inventory.wire, first.inventory.wire - 1);
  assert.equal(await page.locator('.yard-moment').count(), 0);
  await click('.day-actions > button:last-child');
  await wait('.dusk-check[open]');
  assert.equal(await page.locator('[data-task=tins],[data-task=incident]').count(), 0);
  await click('.dusk-check footer .btn-primary');
  await click('.nightfall button');
  await wait('.night-top');
  const result = await page.evaluate(async () => {
    const { operateDesk } = await import('/tests/operator.ts');
    const { concludeNight } = await import('/src/core/game.ts');
    const { MorningScene } = await import('/src/scenes/morning.ts');
    const a = window.__app;
    const sim = a.scene.sim;
    for (let i=0; i<12000 && sim.outcome === 'ongoing'; i++) {
      operateDesk(sim);
      sim.step(1/60);
      sim.drainEvents();
    }
    const next = concludeNight(a.state, sim);
    if (next.phase === 'morning') {
      a.state = next;
      a.swap(new MorningScene(a));
    }
    return { phase: next.phase, wire: next.lastNight.rattle, dark: next.lastNight.cameraLost };
  });
  assert.equal(result.phase, 'morning');
  assert.equal(result.dark, 'verger');
  assert.equal(result.wire.sector, 'verger');
  await wait('.report.compact .dawn-wire');
  assert.ok((await page.locator('.dawn-wire').innerText()).includes(String(result.wire.rings)));
  await shot('dawn');
  await click('.report-toggle');
  assert.equal(await page.locator('.morning-door-link:visible').count(), 4);
  await click('.report-toggle');
  await wait('.report.compact .dawn-wire');
  console.log(lang, width, 'Monday to orchard', result);
  const dawn = await state();
  for (const [chapter,night] of [['orchard',2],['shed',4],['radio',6]]) {
    if (night !== 2) await page.evaluate(async ({dawn,night}) => {
      const { MorningScene } = await import('/src/scenes/morning.ts');
      const { openChapters } = await import('/src/core/chapters.ts');
      const a = window.__app;
      const report = { ...dawn.lastNight, night, cameraLost:null };
      a.state = openChapters({ ...dawn, day:night, lastNight:report, orchard:'spared',
        shed:night === 6 ? 'freed' : dawn.shed }, report);
      a.swap(new MorningScene(a));
    }, {dawn,night});
    const clue = '.dawn-call[data-chapter='+chapter+']';
    await wait(clue);
    await shot('call-'+chapter);
    await click(clue);
    await wait((night === 2 ? '.orchard-run' : '.orchard-run.'+chapter) + ' .orchard-pause');
    await page.waitForFunction(()=>!window.__app.pendingScene && window.__app.fade===0);
    assert.equal((await state()).phase, 'morning');
  }
  console.log(lang, 'all three chapter entrances opened from the dawn picture');
  await morning('tow', 7);
  await cue('tow');
  await click('.yard-moment button');
  await click('.week-picture');
  await click('[data-answer=keep]');
  await click('.week-close');
  await cue('orchardFeed');
  assert.equal((await state()).inventory.scrap, first.inventory.scrap + 2);
  assert.equal((await state()).hoursLeft, 7);
  await morning(null, 7);
  await cue('orchardFeed');
  const car = await page.evaluate(async () => {
    const { project } = await import('/src/render/projection.ts');
    const a = window.__app;
    const p = project(a.scene.view, 16, 14.5);
    const box = a.canvas.getBoundingClientRect();
    return { x: box.left + p.x * box.width / 1280, y: box.top + (p.y - 20) * box.height / 720 };
  });
  await page.mouse.move(car.x, car.y);
  await page.keyboard.down('Shift');
  await page.mouse.click(car.x, car.y);
  await page.keyboard.up('Shift');
  assert.equal(await page.evaluate(() => window.__app.scene.sceneryAction?.kind), 'car');
  await page.mouse.click(car.x, car.y);
  await wait('[data-pin=hardware]');
  assert.equal((await state()).hoursLeft, 7);
  assert.deepEqual(errors, []);
  console.log(lang, 'tow, legacy save, Shift+click and map passed');
  await page.close();
}

try {
  await run('fr', 1366, 768);
  await run('en', 1920, 1080);
} finally {
  await browser.close();
  await server.close();
}
