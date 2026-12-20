// node tools/village-rhythm-check.mjs [screenshots directory]
// Desktop integration. Only the starting fixtures set the time. Reading and
// dismissing a hint must leave the clock and the inventory exactly as they were.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { launch } from './browser.mjs';

const dir = process.argv[2];
if (dir) await mkdir(dir, { recursive: true });
const encounters = JSON.parse(execFileSync(process.execPath, ['--import', 'tsx', 'tools/encounter-saves.ts'], { encoding: 'utf8' }));
const server = await createServer({ server: { host: '127.0.0.1', port: 4932, hmr: false, open: false } });
await server.listen();
const browser = await launch();
const errors = [];

async function run(lang, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(7500);
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.text().includes('[app] frame failed')) errors.push(m.text()); });
  const click = q => page.locator(q).click();
  const wait = q => page.locator(q).waitFor();
  const shot = async label => {
    if (!dir) return;
    await page.waitForTimeout(140);
    await page.screenshot({path:dir + '/' + lang + '-' + label + '.png'});
  };
  await page.addInitScript(lang => {
    for (const [k,v] of Object.entries({warned:'1',sound:'off',coach:'1',lang})) localStorage.setItem('putrid-swarm.' + k, v);
  }, lang);
  const resources = () => page.evaluate(() => {
    const { inventory, hoursLeft } = window.__app.state;
    return { inventory, hoursLeft };
  });
  const yard = async (day, hoursLeft, id) => {
    await page.evaluate(async ({ day, hoursLeft, id }) => {
      const { newGame } = await import('/src/core/game.ts');
      const { DayScene } = await import('/src/scenes/day.ts');
      const a = window.__app;
      a.state = { ...newGame(11), day, hoursLeft, flags: id ? { 'week.version':1, ['week.date.'+id]:day } : {} };
      a.swap(new DayScene(a));
    }, { day, hoursLeft, id });
    await wait('.yard-desk');
  };
  const cue = key => '.yard-moment[data-lying=' + key + '] .yard-mark';
  try {
    await page.goto(server.resolvedUrls.local[0], {timeout:60000});
    await page.waitForFunction(() => window.__app && !window.__app.pendingScene && !document.querySelector('.loading'), null, {timeout:90000});
    for (const [day, hours, id] of [[1,12,'visitor'],[4,7,'toll'],[4,7,'fuse'],[5,9,'tracks'],[6,9,'rail'],[6,5,'flood']]) {
      await yard(day,hours,id);
      const before = await resources();
      assert.equal(await page.locator('.yard-moment').count(),1);
      await shot(id);
      await click(cue(id));
      await click('.week-picture');
      await click('.week-close');
      await wait(cue(id)+':focus');
      assert.deepEqual(await resources(),before);
    }
    await yard(3,7);
    await click(cue('lamp'));
    await wait('dialog[open]:has(.room-clock)');
    await page.keyboard.press('Escape');
    await yard(4,7);
    await click(cue('slip'));
    await wait('.delivery-slip[open]');
    assert.equal((await resources()).hoursLeft,7);
    // Both papers were still in the box. Put the baker's note away first.
    await click('.held-sheet[open] .held-back');
    await click('.slip-turn');
    await page.keyboard.press('Escape');
    await page.locator(cue('slip')).waitFor({state:'detached'});
    assert.equal((await resources()).hoursLeft,7);
    await yard(7,9);
    await wait(cue('convoy'));
    await click('.day-actions > button:last-child');
    await click('.convoy-warning');
    await wait('.escape-start');
    await yard(7,9-1/60);
    assert.equal(await page.locator('.escape-start,[data-lying=convoy]').count(),0);
    console.log(lang, 'week, mailbox, window and convoy OK');

    for (const hours of [9,5]) {
      await yard(1,hours);
      await click('.take-car');
      await wait('.map-rest');
      await page.mouse.move(2,2);
      assert.equal(await page.locator('.map-pins .tag:visible').count(),0);
      await click('.map-labels');
      assert.equal(await page.locator('.map-pins .tag:visible').count(),8);
      await click('.map-labels');
      await page.locator('[data-pin=garage]').hover({position:{x:40,y:60}});
      assert.equal(await page.locator('.map-pins .tag:visible').count(),1);
      await click('[data-pin=garage]');
      await wait('.panel.map-card');
      const words = await page.locator('.map-card').innerText();
      assert.match(words,hours===9 ? /14 h|2 pm/i : /route|road/i);
      await shot('garage-'+hours);
      assert.equal((await resources()).hoursLeft,hours);
    }
    await page.evaluate(async () => {
      const { newGame, arriveHome, travelTo, leaveLocation } = await import('/src/core/game.ts');
      const { DayScene } = await import('/src/scenes/day.ts');
      const a = window.__app;
      const game = newGame(11);
      const {yard} = game;
      const start = {...game,inventory:{...game.inventory,wood:0},yard:{...yard,barricades:{
        ...yard.barricades,portail:{...yard.barricades.portail,hp:22}}}};
      const room = travelTo(start,'hardware').value.state;
      const road = leaveLocation({...room,encounter:null,outing:{...room.outing,trunk:{...room.outing.trunk,wood:3}}}).value.state;
      const beforeUnload = {...road,encounter:null};
      a.state = arriveHome(beforeUnload).value.state;
      a.swap(new DayScene(a,{beforeUnload}));
    });
    const after = await resources();
    await shot('delivery');
    await click(cue('delivery'));
    await wait('.repairs[open] .repair-site[aria-pressed=true]');
    await click('.repair-cancel');
    assert.deepEqual(await resources(),after);
    assert.equal(after.inventory.wood,3);
    await page.evaluate(() => {
      const a = window.__app;
      const {yard} = a.state;
      a.state = {...a.state,yard:{...yard,barricades:{...yard.barricades,portail:{...yard.barricades.portail,hp:0}}}};
      a.scene.refresh();
    });
    await click('.day-actions > button:last-child');
    await wait('.dusk-hedges .breach[aria-pressed=true]');
    await shot('breach');
    await page.keyboard.press('Escape');
    assert.deepEqual(await resources(),after);
    console.log(lang, 'garage visits and delivery to repair site OK');

    for (const id of ['dispute','camper','committee','van']) {
      await page.evaluate(async save => {
        const { deserialize } = await import('/src/core/save.ts');
        const { LocationScene } = await import('/src/scenes/location.ts');
        const { AmbushScene } = await import('/src/scenes/encounter.ts');
        const a = window.__app;
        a.state = deserialize(save);
        a.state.flags['epic.familySeen']=1;
        a.swap(a.state.where==='road' ? new AmbushScene(a) : new LocationScene(a,a.state.where,null));
      }, encounters[id]);
      await wait('.meeting .choices');
      const before = await resources();
      const clock = page.locator('.meeting-time b');
      const original = await clock.textContent();
      const forecast = page.locator('.choice-return').first();
      if (await forecast.count()) {
        await forecast.hover();
        assert.equal(await clock.textContent(),await forecast.textContent());
        await page.mouse.move(1,1);
        assert.equal(await clock.textContent(),original);
      }
      await shot(id);
      assert.deepEqual(await resources(),before);
      assert.equal(await page.locator('.choice,.meeting-return').evaluateAll(nodes => nodes.some(n=>n.scrollWidth>n.clientWidth+1)),false);
    }
    console.log(lang,'encounter previews OK');
    assert.deepEqual(errors,[]);
  } catch (e) {
    await shot('error');
    throw e;
  } finally { await page.close(); }
}

try {
  await run('fr',1280,720);
  await run('en',1920,1080);
} finally {
  await browser.close();
  await server.close();
}
