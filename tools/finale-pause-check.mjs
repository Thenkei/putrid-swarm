// node tools/finale-pause-check.mjs <preview URL> [capture directory]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tsImport } from 'tsx/esm/api';
import { launch } from './browser.mjs';

const [url, out] = process.argv.slice(2);
if (!url) throw new Error('Pass the URL of the game preview.');
if (out) await mkdir(out, { recursive: true });
const { newGame } = await tsImport('../src/core/game.ts', import.meta.url);
const { FINALE, chartOf } = await tsImport('../src/core/finale.ts', import.meta.url);
const viewport = { width: 1280, height: 720 };
const browser = await launch();

async function leaveWindow(page) {
  await page.evaluate(() => {
    const frame = document.createElement('iframe');
    document.body.append(frame);
    frame.contentWindow.focus();
    frame.remove();
  });
}

async function run(sound, touch = false) {
  const page = await browser.newPage({ viewport: touch ? { width: 390, height: 844 } : viewport,
    hasTouch: touch, isMobile: touch, locale: sound ? 'fr-FR' : 'en-GB' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const state = { ...newGame(17), day: 7, phase: 'held', hoursLeft: 0 };
  await page.addInitScript(({ state, sound, w, h, duration }) => {
    localStorage.setItem('putrid-swarm.save.v1', JSON.stringify(state));
    localStorage.setItem('putrid-swarm.warned', '1');
    localStorage.setItem('putrid-swarm.sound', sound ? 'on' : 'off');
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function() {
      if (/\/band-solo(?:-[\w-]+)?\.mp3(?:\?.*)?$/.test(this.src)) window.song = this;
      return play.call(this);
    };
    // Read the same playhead the player sees at the bottom of the stage.
    const paint = CanvasRenderingContext2D.prototype.fillRect;
    CanvasRenderingContext2D.prototype.fillRect = function(x, y, width, height) {
      if (this.canvas.id === 'game' && x === 0 && y === h - 5 && height === 5 && this.fillStyle === '#f2a531') {
        window.beatTime = duration * width / w;
      }
      return paint.call(this, x, y, width, height);
    };
  }, { state, sound, w: viewport.width, h: viewport.height, duration: FINALE.seconds });

  try {
    await page.goto(url);
    if (touch) await page.locator('.gate button').tap();
    await page.locator('[data-menu-item="continue"]').click();
    const encore = page.getByRole('button', { name: sound ? 'Rejouer le morceau' : 'Play the song again' });
    const dialog = page.getByRole('dialog');
    await encore.click();
    await page.locator('.jam-modes').waitFor();
    await page.locator('#subtitle.on').waitFor();
    const cue = await page.locator('#subtitle').textContent();
    await leaveWindow(page);
    await dialog.waitFor();
    assert.ok(await page.locator('.finale').evaluate(node => node.inert));
    await dialog.getByRole('button').first().click();
    assert.equal(await page.locator('#subtitle.on').textContent(), cue);
    if (touch) await page.keyboard.press('Enter');
    else {
      await page.locator('.jam-mode:not(.on)').press('Enter');
      assert.equal(await page.locator('.jam-mode:focus').getAttribute('aria-pressed'), 'true');
      await page.keyboard.press('ArrowLeft');
      assert.equal(await page.locator('.jam-mode:focus').getAttribute('aria-pressed'), 'true');
      await page.keyboard.press('Space');
    }
    const practice = page.locator('.jam-practice');
    await practice.waitFor();
    await page.keyboard.press('Space');
    assert.ok(await practice.isVisible(), 'A strum without the chord waits for the player');
    await page.keyboard.press('Escape');
    await dialog.getByRole('button').last().click();
    await encore.waitFor();
    const records = () => Object.keys(localStorage).filter(k => k.includes('jam.record')).length;
    assert.equal(await page.evaluate(records), 0, 'Leaving the soundcheck keeps no song record');
    await encore.click();
    if (!touch) await page.locator('.jam-start').click();
    await practice.waitFor();
    await page.keyboard.down('KeyQ');
    await page.locator('.jam-practice .space.hit').waitFor({ state: 'attached' });
    await page.keyboard.press('Space');
    await page.keyboard.up('KeyQ');
    await page.waitForFunction(() => window.beatTime > 0.8);
    if (sound) await page.waitForFunction(() => window.song?.currentTime > 0.3);

    const read = () => page.evaluate(() => ({
      beat: window.beatTime,
      song: window.song?.currentTime ?? null,
      halted: window.song?.paused ?? true,
      tally: document.querySelector('.jam-count b')?.textContent,
      score: document.querySelector('.jam-score b')?.textContent,
    }));
    // Hold the guide through the first scoring window. Neither the audio
    // nor the muted fallback clock may skip ahead when the guide closes.
    const chords = await page.locator('.jam-keys button').allTextContents();
    assert.equal(chords.length, 3);
    await page.keyboard.down('F1');
    const guide = page.locator('.key-guide[open]');
    await guide.waitFor();
    assert.ok((await guide.locator('dd kbd').allTextContents()).includes(chords.join(' ')), 'Show only playable chords');
    const reading = await read();
    assert.ok(reading.halted);
    await page.waitForTimeout(3000);
    assert.deepEqual(await read(), reading);
    await page.keyboard.up('F1');
    await page.waitForFunction(t => window.beatTime > t + .15, reading.beat);
    const returned = await read();
    assert.ok(returned.beat < reading.beat + .8, 'F1 must not cost any notes');
    if (sound) assert.ok(!returned.halted && returned.song > reading.song, 'F1 releases the playhead');

    await page.keyboard.down('KeyQ');
    await page.locator('.jam-keys .held').waitFor();
    await page.keyboard.press('Space');
    const guitar = () => page.locator('.jam-score b').textContent();
    assert.equal(await guitar(), '0', 'A stroke during the count-in cannot set a guitar record');
    const first = chartOf('soft')[0];
    assert.equal(first.chord, 0);
    await page.waitForFunction(time => window.beatTime >= time - .05, first.time, {polling:'raf'});
    await page.keyboard.press('Space');
    assert.ok(Number(await guitar()) >= 2, 'The first real chord earned guitar points');
    if (touch) {
      const pause = page.locator('.jam-pause');
      const box = await pause.boundingBox();
      assert.ok(box.width >= 44 && box.height >= 44);
      await pause.tap();
    } else {
      await page.keyboard.down('F1');
      await guide.waitFor();
      await leaveWindow(page);
      await guide.waitFor({ state: 'detached' });
      await page.keyboard.up('F1');
    }
    await page.keyboard.up('KeyQ');
    await dialog.waitFor();
    assert.equal(await page.locator('.pause-reason').count(), sound ? 1 : 0);
    assert.equal(await page.locator('.jam-keys .held').count(), 0);
    await page.keyboard.press('KeyW');
    await page.keyboard.press('Tab');
    const notebookButton = dialog.locator('.notebook-open');
    assert.ok(await notebookButton.evaluate(node => document.activeElement === node));
    await page.keyboard.press('Enter');
    await page.locator('.field-notebook[open]').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.field-notebook').waitFor({ state: 'detached' });
    await page.locator('.pause .notebook-open:focus').waitFor();
    await page.keyboard.press('Tab');
    const leave = dialog.getByRole('button').last();
    assert.ok(await leave.evaluate(node => document.activeElement === node));
    const frozen = await read();
    assert.ok(frozen.halted);
    await page.keyboard.down('F1');
    await guide.waitFor();
    await page.keyboard.up('F1');
    assert.ok(await leave.evaluate(node => document.activeElement === node), 'F1 preserves the existing pause');
    await page.waitForTimeout(1500);
    assert.deepEqual(await read(), frozen);
    if (out) await page.screenshot({ path: join(out, touch ? 'pause-touch.png' : 'pause.png') });
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await page.waitForFunction(t => window.beatTime > t + 0.45, frozen.beat);
    const resumed = await read();
    assert.ok(resumed.beat < frozen.beat + 1, 'The first beats after resume must not include the pause');
    if (sound) {
      assert.ok(resumed.song > frozen.song && !resumed.halted);
      assert.ok(Math.abs(resumed.beat - resumed.song) < 0.2, 'Song and notes should still agree');
    }

    // Both actions can happen before the next animation frame. A rebuilt HUD must already show the score.
    const [beforeSwitch, lastTally] = await page.evaluate(() => {
      const score = () => Number(document.querySelector('.jam-count b')?.textContent);
      const before = score();
      for (const key of ['Tab', 'Escape']) window.dispatchEvent(new KeyboardEvent('keydown', { code: key, key, cancelable: true }));
      return [before, score()];
    });
    assert.equal(await page.locator('.jam-keys > :not(.space)').count(), 6);
    assert.ok(lastTally > 0);
    assert.equal(lastTally, beforeSwitch);
    if (touch) {
      const box = await leave.boundingBox();
      assert.ok(box.width >= 44 && box.height >= 44);
      await leave.tap();
    } else await leave.click();
    await encore.waitFor();
    assert.equal(await page.evaluate(records), 1, 'Leaving the scored song keeps its record');
    const record = await page.evaluate(() => JSON.parse(localStorage.getItem('putrid-swarm.jam.record.soft') ?? 'null'));
    assert.equal(record?.mown, lastTally);
    assert.equal(record?.score, Number(frozen.score));
    assert.equal(await page.locator('.jam-total b').textContent(), frozen.score);
    assert.deepEqual(errors, []);
    console.log((sound ? 'FR with music' : 'EN muted') + ': shed cue, F1, held chord, pause, resume, mode switch and exit verified');
  } finally { await page.close(); }
}

try { await run(true); await run(false, true); } finally { await browser.close(); }
