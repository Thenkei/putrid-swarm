// node tools/newscast-check.mjs <dev-server-url> [screenshot directory]
// The newscast of the intro in a real browser, in about forty seconds: the picture against her recording as it is heard,
// frame by frame; the way in from the corner of the menu, and the ways out; what is left of it without sound, without
// its pieces, or with reduced motion.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { launch } from './browser.mjs';

const [url, dir] = process.argv.slice(2);
if (!url) throw new Error('usage: node tools/newscast-check.mjs <dev-server-url> [screenshot directory]');
if (dir) await mkdir(dir, { recursive: true });
const browser = await launch();
const errors = [];

/** The title screen, and in `window` what the checks read: the app, the sound, and `watch`, called after every frame. */
async function menu(name, { lang = 'fr', sound = 'on', calm = false, bare = false } = {}) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: calm ? 'reduce' : 'no-preference' });
  page.setDefaultTimeout(20000);
  page.on('pageerror', error => errors.push(`${name}: ${error.message}`));
  page.on('console', line => { if (line.text().includes('[app] frame failed')) errors.push(`${name}: ${line.text()}`); });
  await page.addInitScript(([lang, sound]) => {
    for (const [key, value] of Object.entries({ lang, sound, warned: '1' })) localStorage.setItem('putrid-swarm.' + key, value);
  }, [lang, sound]);
  // The campaign's pictures have no part in this, and take ten times as long as all the rest.
  await page.route('**/assets/manifest.json', async route => {
    const all = await (await route.fetch()).json();
    await route.fulfill({ json: Object.fromEntries(Object.entries(all).filter(([key]) => /^(news_|plate_news|plate_title_desk|plate_smoke|intro_|logo|desk_|fx_smoke)/.test(key))) });
  });
  if (bare) await page.route(/news_\w+\.webp/, route => route.abort());
  await page.goto(url);
  await page.waitForFunction(() => window.__app);
  await page.locator('[data-menu-item=start]').waitFor();
  await page.evaluate(async () => {
    const [{ audio }, news, { S }] = await Promise.all([import('/src/engine/audio.ts'), import('/src/render/newscast.ts'), import('/src/engine/i18n.ts')]);
    Object.assign(window, { audio, news, words: news.sentencesOf(S().intro.broadcast), watch: null });
    const look = () => { window.watch?.(); requestAnimationFrame(look); };
    look();
  });
  if (!calm && !bare) await page.locator('.crt-feed.on').waitFor();
  return page;
}
const shot = (page, name) => dir && page.screenshot({ path: join(dir, name + '.png') });
const phase = (page, name) => page.waitForFunction(name => window.__app.scene.phase === name, name, { timeout: 40000 });

/** From the press on Start to the card, nothing touched but the help, which stops the picture and not her voice. */
async function heard() {
  const page = await menu('heard');
  await page.evaluate(() => {
    const read = audio.voiceTime.bind(audio);
    let voice = null;
    // What the scene itself was told, at the instant it chose its picture.
    audio.voiceTime = id => (voice = read(id));
    const seen = window.seen = { dark: 0, forward: false, off: [], captions: [], last: 0, over: null, static: 0 };
    window.watch = () => {
      const { scene, fade } = window.__app;
      if (document.querySelector('.title-desk.on-air')) seen.forward = true;
      if (seen.forward && fade > 0 && !(scene.phase === 'later')) seen.dark++;
      if (scene.phase === 'smoke') seen.over ??= seen.last;
      if (scene.phase !== 'news') return;
      const t = scene.phaseTime - news.TITLE_SECONDS;
      seen.last = t;
      seen.static = Math.max(seen.static, audio.hums.get('radio_static') ? 1 : 0);
      if (voice !== null && voice > 0 && voice < news.VOICE_SECONDS) seen.off.push([t, t - voice]);
      const caption = document.querySelector('.intro .caption:not(.waiting)')?.textContent;
      if (caption && seen.captions.at(-1) !== caption) seen.captions.push(caption);
    };
  });
  await page.locator('[data-menu-item=start]').click();
  await phase(page, 'news');
  await page.waitForFunction(() => window.seen.last > 5);
  await shot(page, 'report');
  await page.keyboard.down('F1');
  await page.locator('dialog[open]').waitFor();
  await page.waitForTimeout(1200);
  const held = await page.evaluate(() => window.seen.last);
  await page.keyboard.up('F1');
  await page.waitForFunction(held => window.seen.last > held, held);
  await page.waitForFunction(() => window.seen.last > 11.2);
  await shot(page, 'lobby');
  await phase(page, 'smoke');
  await page.waitForTimeout(600);
  const smoke = await page.evaluate(() => ({ ...window.seen, words, hers: audio.voiceId, speaking: audio.speaking, gain: audio.voice.amp.gain.value, hum: audio.hums.has('radio_static') }));
  await page.waitForTimeout(2200);
  const fainter = await page.evaluate(() => audio.voice.amp.gain.value);
  await phase(page, 'later');
  await page.waitForTimeout(250);
  const left = await page.evaluate(() => audio.speaking);
  await page.close();

  assert.ok(smoke.forward && smoke.dark === 0, 'the news comes forward in full view, without a fade');
  assert.ok(smoke.off.length > 200, `only ${smoke.off.length} pictures while she speaks`);
  // The clock has a moment to settle on the sound as she begins. After the help it must be right at once.
  const off = smoke.off.filter(([t]) => t > .4);
  const worst = off.reduce((a, b) => (Math.abs(b[1]) > Math.abs(a[1]) ? b : a));
  assert.ok(Math.abs(worst[1]) < .045, `the picture is ${(worst[1] * 1000).toFixed(0)} ms off her voice at ${worst[0].toFixed(2)} s`);
  assert.ok(off.some(([t], i) => i > 0 && t - off[i - 1][0] > 1), 'the help held the picture, and not her voice');
  assert.deepEqual(smoke.captions, smoke.words, 'each sentence is captioned once, in order');
  assert.ok(Math.abs(smoke.over - 22.559) < .2, `the bulletin gives way at ${smoke.over.toFixed(2)} s`);
  assert.ok(smoke.static && !smoke.hum, 'static as the signal goes, and none under the smoke');
  assert.ok(smoke.speaking && smoke.hers === 'vo_broadcast', 'the set behind Hugo is still on');
  assert.ok(fainter < smoke.gain * .75, 'her voice sinks under the smoke');
  assert.equal(left, false, 'nothing is left of her on the card');
  const average = off.reduce((sum, [, d]) => sum + Math.abs(d), 0) / off.length;
  console.log(`heard: ${off.length} pictures, ${(average * 1000).toFixed(1)} ms off her voice on average, ${(Math.abs(worst[1]) * 1000).toFixed(0)} ms at worst`);
}

/** Skipped at once, read, seen again. */
async function handled() {
  const page = await menu('handled', { lang: 'en' });
  await page.locator('[data-menu-item=start]').focus();
  await page.keyboard.press('Enter');
  // The menu is closed while the news comes forward: a second press must not skip what has not begun.
  await page.keyboard.press('Enter');
  await phase(page, 'news');
  await page.waitForFunction(() => audio.voiceTime('vo_broadcast') > .8);
  await page.locator('.intro-read').click();
  const read = await page.evaluate(() => ({ at: window.__app.scene.phaseTime, speaking: audio.speaking }));
  await page.waitForTimeout(500);
  assert.deepEqual([read.speaking, await page.evaluate(() => window.__app.scene.phaseTime)], [false, read.at], 'reading stops the bulletin');
  await shot(page, 'read');
  await page.locator('.intro-read').click();
  assert.ok(await page.evaluate(() => window.__app.scene.phaseTime < 1 && document.querySelector('.intro .caption').textContent === words[0]), 'seen again from its title');
  await page.waitForFunction(() => audio.voiceTime('vo_broadcast') > .1);
  // The focus is still on the button, where Space belongs to it.
  await page.keyboard.press('Escape');
  await phase(page, 'smoke');
  const voice = await page.evaluate(() => audio.voiceTime('vo_broadcast'));
  assert.ok(voice !== null && voice < 2, 'her sentence goes on behind Hugo');
  await page.keyboard.press('Space');
  await phase(page, 'later');
  await page.waitForTimeout(250);
  assert.equal(await page.evaluate(() => audio.speaking), false, 'skipping the smoke takes her voice away');
  await page.close();
  console.log('handled: closed menu, reading, replay, both skips');
}

/** With the sound off it keeps its own time, to the end. */
async function silent() {
  const page = await menu('silent', { sound: 'off' });
  await page.locator('[data-menu-item=start]').click();
  await phase(page, 'news');
  const { captions, words, at } = await page.evaluate(() => {
    const { scene } = window.__app, captions = [];
    let at = 0;
    for (; scene.phase === 'news' && at < 60; at += 1 / 30) {
      scene.update(1 / 30);
      const caption = document.querySelector('.intro .caption:not(.waiting)')?.textContent;
      if (caption && captions.at(-1) !== caption) captions.push(caption);
    }
    return { captions, words, at };
  });
  await page.close();
  assert.deepEqual(captions, words);
  assert.ok(at > 23 && at < 25.2, `the silent bulletin lasts ${at.toFixed(1)} s`);
  console.log('silent: every caption, in its own time');
}

/** What is on the tube, or in the corner, as numbers to compare. */
const picture = (page, which) => page.evaluate(which => {
  const canvas = document.querySelector(which);
  const small = document.createElement('canvas');
  small.width = 64; small.height = 46;
  const ctx = small.getContext('2d');
  ctx.drawImage(canvas, 0, 0, 64, 46);
  return [...ctx.getImageData(0, 0, 64, 46).data];
}, which);
const change = (a, b) => a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length;

/** She speaks as before, and nothing else moves: not the desk, not the corner, not the light in the lobby. */
async function calm() {
  const page = await menu('calm', { calm: true });
  await page.locator('.crt-feed.on').waitFor();
  const corner = await picture(page, '.crt-feed');
  await page.waitForTimeout(1300);
  assert.equal(change(corner, await picture(page, '.crt-feed')), 0, 'the corner of the menu is still');
  await page.evaluate(() => {
    window.places = new Set();
    window.forward = false;
    window.watch = () => {
      if (document.querySelector('.on-air')) window.forward = true;
      const set = document.querySelector('.intro-set');
      if (set) window.places.add(set.style.transform);
    };
  });
  await page.locator('[data-menu-item=start]').click();
  await phase(page, 'news');
  await page.waitForFunction(() => window.__app.scene.phaseTime > news.TITLE_SECONDS + 1.3);
  const one = await picture(page, '.news');
  await page.waitForFunction(() => window.__app.scene.phaseTime > news.TITLE_SECONDS + 1.7);
  assert.ok(change(one, await picture(page, '.news')) > 0, 'she speaks');
  assert.deepEqual(await page.evaluate(() => [window.forward, window.places.size]), [false, 1], 'the desk does not move');
  await shot(page, 'calm');
  await page.close();
  console.log('calm: a still desk, a still corner, and the newsreader');
}

/** Her pieces never came: the painting of the newscast, its headlines, her voice and its captions. */
async function bare() {
  const page = await menu('bare', { bare: true });
  assert.equal(await page.locator('.crt-feed.on').count(), 0, 'the painting stays in the corner');
  await page.locator('[data-menu-item=start]').click();
  await phase(page, 'news');
  await page.waitForFunction(() => document.querySelector('.intro .caption').textContent === words[2]);
  await page.waitForTimeout(900);
  const pixels = await picture(page, '.news');
  assert.ok(new Set(pixels).size > 60, 'the tube is not blank');
  await shot(page, 'bare');
  await page.close();
  console.log('bare: the old painting, with its headline');
}

try {
  await Promise.all([heard(), handled(), silent(), calm(), bare()]);
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
