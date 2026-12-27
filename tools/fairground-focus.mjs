#!/usr/bin/env node
// Chrome can keep drawing an unfocused game window. Verify both course modes against that case.
import assert from 'node:assert/strict';
import { tsImport } from 'tsx/esm/api';
import { launch } from './browser.mjs';
import { leadCow } from './route-hands.mjs';

const { newGame, prepareSearch, travelTo } = await tsImport('../src/core/game.ts', import.meta.url);
const { scavengeFr: copy } = await tsImport('../src/i18n/scavenge-fr.ts', import.meta.url);
const browser = await launch();

// Read the actual stride, painted latch and brake reserve together. The
// controls change during a pause, but none of those three may move.
function course() {
  const arena = document.querySelector('.vachette-arena');
  return {
    stride: arena.getAttribute('style'),
    band: arena.querySelector('.vachette-gate[data-state=active]').getAttribute('style'),
    breath: getComputedStyle(document.querySelector('.vachette-controls button')).getPropertyValue('--breath'),
  };
}

try {
  for (const [mode,day] of [['timed',3],['untimed',3],['late',3],['early',4],['spent',4],['timed',4],['timed',6],['untimed',6]]) {
    const visit = travelTo({...newGame(11),day}, 'grocery');
    assert.ok(visit.ok);
    const state = visit.value.state;
    const save = {...state,encounter:null,outing:{...state.outing,major:true}};
    if (day > 3) save.flags = {...state.flags,'epic.familySeen':day};
    const preview = prepareSearch(save,6);
    assert.ok(preview.ok);
    const context = await browser.newContext({ viewport:{width:1280,height:720} });
    const page = await context.newPage();
    const away = await context.newPage();
    await page.addInitScript(save => {
      localStorage.setItem('putrid-swarm.lang','fr');
      localStorage.setItem('putrid-swarm.warned','1');
      localStorage.setItem('putrid-swarm.save.v1',JSON.stringify(save));
    },save);
    await page.bringToFront();
    await page.goto(process.argv[2] ?? 'http://localhost:5173/', { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.locator('[data-menu-item=continue]').click({ timeout: 90000 });
    // On the first visit the family leaves the grocery before Hugo can enter the fair.
    if (day === 3) await page.getByRole('dialog',{name:'Devant l’épicerie'}).getByRole('button',{name:'OK'}).click();
    await away.goto('about:blank');
    // Disable the automation focus override so switching windows generates a real blur.
    for (const tab of [page,away]) {
      const client = await context.newCDPSession(tab);
      await client.send('Emulation.setFocusEmulationEnabled',{enabled:false});
    }
    await page.bringToFront();
    await page.locator('[data-spot="6"]').click();
    const buttons = page.locator('.vachette-controls button');
    const read = () => page.evaluate(() => JSON.parse(localStorage.getItem('putrid-swarm.save.v1')));
    const before = await read();
    await page.keyboard.press('h');
    assert.ok((await page.locator('.salvage-note').innerText()).includes(copy.fairground.brake));
    await page.keyboard.press('h');
    assert.deepEqual(await read(), before, 'brake instructions are free before the clock starts');
    const checkHelp = async active => {
      await page.keyboard.down('F1');
      const guide = await page.locator('.key-guide[open]').innerText();
      assert.equal(guide.includes('Maintenir pour freiner'), active, 'F1 offers the brake only during a timed run');
      if (active) {
        const frozen = await page.evaluate(course);
        await page.waitForTimeout(300);
        assert.deepEqual(await page.evaluate(course), frozen);
      }
      await page.keyboard.up('F1');
      assert.equal(await page.locator('.vachette-resume').count(), 0, 'leaving help resumes the course automatically');
    };
    if (day === 3 && mode === 'timed') await checkHelp(false);
    await buttons.nth(mode === 'untimed' ? 1 : 0).click();
    if (day === 3 && (mode === 'timed' || mode === 'untimed')) await checkHelp(mode === 'timed');
    assert.equal((await read()).hoursLeft,preview.value.paid.hoursLeft);
    if (mode === 'late' || mode === 'spent' || mode === 'early') {
      if (mode === 'spent') await page.keyboard.down('Space');
      if (mode === 'early') {
        await page.waitForFunction(() => parseFloat(document.querySelector('.vachette-arena').style.getPropertyValue('--vachette-position')) > 10);
        await page.keyboard.press('Space');
      }
      await page.locator('.salvage-retry').waitFor();
      if (mode === 'spent') await page.keyboard.up('Space');
      const tip = mode === 'early' ? copy.fairground.waitForLight : mode === 'spent' ? copy.fairground.saveBrake : copy.nextTry.vachette;
      assert.equal(await page.locator('.review-advice').innerText(), tip);
      const missed = await read();
      assert.deepEqual(missed.outing.trunk,save.outing.trunk);
      await page.locator('.review-inspect').click();
      const arena = page.locator('.attempt-frozen .vachette-arena');
      const position = await arena.getAttribute('style');
      await page.waitForTimeout(300);
      assert.equal(await arena.getAttribute('style'),position);
      await page.keyboard.press('Escape');
      await page.locator('.salvage-retry').waitFor();
      assert.deepEqual(await read(),missed);
    } else {
      const moving = mode === 'timed' && day > 3;
      for (let gate=0;gate<3;gate++) {
        if (mode === 'untimed') await leadCow(page);
        const stripe = page.locator('.vachette-gate[data-state=active]');
        const slides = moving && gate > 0;
        assert.equal(await stripe.getAttribute('data-slide'), !slides ? 'still' : gate === 1 ? 'away' : 'toward');
        if (moving && gate === 0) {
          // Earn the bonus to carry through a pause at a moving latch.
          await page.waitForFunction(() => {
            if (!document.querySelector('.vachette-arena[data-centred=true]')) return false;
            document.querySelector('.vachette-brake').click();
            return true;
          });
          assert.equal(await buttons.getAttribute('data-steady'), 'true');
          continue;
        }
        if (slides) {
          const before = await stripe.evaluate(node => parseFloat(node.style.left));
          await page.waitForFunction(({before, gate}) => {
            const x = parseFloat(document.querySelector('.vachette-gate[data-state=active]').style.left);
            return gate === 1 ? x > before : x < before;
          }, {before, gate});
        }
        if (gate === (moving ? 1 : 0)) {
          if (moving) {
            if (day === 6) await page.keyboard.down('Space');
            else {
              await buttons.hover();
              await page.mouse.down();
            }
            await page.locator('.vachette-arena.braking').waitFor();
            await page.keyboard.press('h');
            await page.keyboard.press('Shift');
            if (day === 6) await page.keyboard.down('Space'); // key repeat
            assert.equal(await page.locator('.vachette-arena.braking').count(), 1);
            assert.ok(parseFloat((await page.evaluate(course)).breath) < 100);
          } else await page.locator('.vachette-arena[data-in-band=true]').waitFor();
          const paid = await read();
          await away.bringToFront();
          await page.waitForFunction(() => !document.hasFocus(),undefined,{polling:50});
          const frozen = await page.evaluate(course);
          await page.waitForTimeout(250);
          assert.deepEqual(await page.evaluate(course), frozen);
          await page.bringToFront();
          if (moving) {
            if (day === 6) await page.keyboard.up('Space');
            else await page.mouse.up();
          }
          // Returning to Chrome and releasing the interrupted press cannot
          // resume the timer, even after the whole catch window has passed.
          await page.waitForTimeout(900);
          assert.deepEqual(await page.evaluate(course), frozen);
          assert.deepEqual(await read(), paid);
          assert.equal(await page.locator('.vachette-resume').count(), mode === 'timed' ? 1 : 0);
          if (mode === 'timed') {
            if (day === 6) {
              assert.equal(await page.locator('.vachette-resume:focus').count(), 1);
              await page.keyboard.press('Enter');
            } else await buttons.click();
            assert.equal(await buttons.getAttribute('data-steady'), String(moving));
            assert.equal((await page.evaluate(course)).breath, frozen.breath);
            assert.deepEqual(await read(), paid);
          }
        }
        if (slides && gate === 2) {
          // Slow her down as she approaches the oncoming band.
          await page.waitForFunction(() => parseFloat(document.querySelector('.vachette-arena').style.getPropertyValue('--vachette-position')) >= 69);
          await page.keyboard.down('Space');
          await page.locator('.vachette-arena.braking').waitFor();
          await page.keyboard.press('h');
          assert.equal(await page.locator('.vachette-arena.braking').count(), 1);
        }
        await page.waitForFunction(() => document.querySelector('.vachette-arena')?.dataset.inBand === 'true');
        if (slides && gate === 2) await page.keyboard.up('Space');
        else await buttons.click();
      }
      await buttons.click();
      const homebound = await read();
      assert.deepEqual(homebound.outing.trunk,preview.value.success.state.outing.trunk);
      assert.equal(homebound.hoursLeft,preview.value.paid.hoursLeft);
      assert.ok(homebound.locations.grocery.searched.includes(6));
    }
    console.log('Day '+day+', '+mode+' fairground verified');
    await context.close();
  }
} finally { await browser.close(); }
