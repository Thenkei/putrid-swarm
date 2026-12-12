// PS_URL=http://localhost:5173/ node tools/refuge-check.mjs [output-directory]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { launch } from './browser.mjs';

const dir = process.argv[2];
if (dir) await mkdir(dir, { recursive: true });
const browser = await launch();
async function tour(phone) {
  const lang = phone ? 'en' : 'fr';
  const page = await browser.newPage({ locale: lang, hasTouch: phone, isMobile: phone,
    viewport: phone ? { width: 844, height: 390 } : { width: 1280, height: 720 },
    reducedMotion: phone ? 'reduce' : 'no-preference' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const ready = () => page.waitForFunction(() => window.__app && !window.__app.pendingScene && window.__app.fade === 0);
  const shot = async name => {
    if (dir) await page.screenshot({ path: join(dir, lang + '-' + name + '.png') });
  };
  await page.addInitScript(lang => {
    localStorage.setItem('putrid-swarm.warned', '1');
    localStorage.setItem('putrid-swarm.lang', lang);
    localStorage.setItem('putrid-swarm.sound', lang === 'fr' ? 'on' : 'off');
  }, lang);
  await page.goto(process.env.PS_URL ?? 'http://localhost:5173/');
  if (phone) await page.locator('.gate button').click();
  await ready();
  if (!phone) await page.keyboard.press('Shift');
  const open = async (scene, day) => {
    await page.evaluate(async ({ scene, day, phone }) => {
      const flow = await import('/src/scenes/flow.ts');
      const { newGame, startNight } = await import('/src/core/game.ts');
      const { serialize, deserialize } = await import('/src/core/save.ts');
      const app = window.__app;
      const initial = newGame(42);
      const state = { ...initial, day, totals: { ...initial.totals, searches: 2 * (day - 1) },
        orchard: day < 3 ? 'quiet' : phone ? 'maimed' : 'spared', shed: day < 5 ? 'quiet' : 'chained',
        flags: day === 1 ? {} : day === 2 ? { 'scuffs:portail': 1 } : {
          'scuffs:portail': 2, 'breached:portail': 2, 'scuffs:grange': 2,
          'scuffs:arriere': 2, 'scuffs:verger': 3, 'breached:verger': 2, 'roof:damage': day >= 5 ? 34 : 12,
        } };
      app.state = deserialize(serialize(scene === 'goDay' ? state : startNight(state).value));
      if (!app.state) throw Error('failed to restore day ' + day);
      flow[scene](app);
    }, { scene, day, phone });
    await ready();
  };
  if (dir) {
    for (const day of (phone ? [7] : [1, 2, 3, 7])) {
      await open('goDay', day);
      await page.evaluate(() => { window.__app.scene.zoom = 1.31; });
      await page.waitForTimeout(300);
      await shot('yard-' + day);
      if (day === 7) {
        await page.keyboard.press('r');
        await page.waitForTimeout(700);
        await shot('rear');
      }
    }
    for (const day of (phone ? [7] : [1, 4, 7])) {
      await open('goNightfall', day);
      await shot('desk-' + day);
    }
  }
  for (const [day, at, count] of [[3, 3.8, 1], [5, 7.9, 1], [7, 5.7, 2]]) {
    await open('goNight', day);
    await page.waitForFunction(t => window.__app.scene.sim.time >= t, at);
    const channels = () => page.evaluate(() => {
      const s = window.__app.scene;
      return [...s.minis.keys()].filter(id => s.monitor.on(id));
    });
    const first = await channels();
    assert.equal(first.length, count);
    await shot('cam-' + day);
    if (day === 5 && !phone) {
      await page.keyboard.press('Escape');
      const time = () => page.evaluate(() => window.__app.scene.sim.time);
      const paused = await time();
      await page.waitForTimeout(220);
      assert.equal(await time(), paused);
      await page.keyboard.press('Escape');
      await page.keyboard.press('2');
      await page.waitForFunction(() => window.__app.scene.cam === 'grange');
      assert.deepEqual(await channels(), first);
      await shot('switched');
    }
    await page.waitForFunction(() => !window.__app.scene.monitor.active);
    assert.deepEqual(await channels(), []);
    if (day < 7 && !phone) {
      assert.ok(await page.evaluate(async day => {
        const { audio } = await import('/src/engine/audio.ts');
        return audio.lastPlayed.has(day === 3 ? 'camper_breath' : 'camper_inside_knock');
      }, day), 'recorded cue played');
    }
    if (day === 7) {
      await page.waitForFunction(() => window.__app.scene.silentWave);
      assert.deepEqual(await channels(), []);
      const sound = () => page.evaluate(async () => {
        const { audio } = await import('/src/engine/audio.ts');
        return [audio.musicKind, audio.ambienceKind];
      });
      assert.deepEqual(await sound(), ['none', 'none']);
      await page.keyboard.press('F4');
      await page.waitForFunction(() => window.__app.scene.sim.waveIndex === 2);
      assert.deepEqual(await sound(), ['night', 'night']);
    }
    console.log(lang, 'night', day, 'OK');
  }
  assert.deepEqual(errors, []);
  await page.close();
}
try {
  await tour(false);
  await tour(true);
} finally { await browser.close(); }
