// node tools/day-signs-check.mjs [screenshots directory]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { launch } from './browser.mjs';

const dir = process.argv[2];
if (dir) await mkdir(dir, {recursive:true});
const server = await createServer({ server: { host: '127.0.0.1', port: 4949, strictPort:true, hmr:false, open:false } });
await server.listen();
const browser = await launch();

async function tour(lang, width, height) {
  const page = await browser.newPage({viewport:{width,height}, reducedMotion:lang==='fr'?'no-preference':'reduce'});
  page.setDefaultTimeout(9500);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.text().includes('[app] frame failed')) errors.push(m.text()); });
  const click = q => page.locator(q).click();
  const wait = q => page.locator(q).waitFor();
  const shot = async name => {
    if (!dir) return;
    await page.mouse.move(1,1);
    await page.waitForTimeout(330);
    await page.screenshot({path:dir+'/'+lang+'-'+name+'.png'});
  };
  const yard = (day,hoursLeft,flags={}) => page.evaluate(async ({day,hoursLeft,flags}) => {
    const {newGame}=await import('/src/core/game.ts');
    const {DayScene}=await import('/src/scenes/day.ts');
    const a=window.__app, start=newGame(11);
    const yard={...start.yard,barricades:{...start.yard.barricades,portail:{...start.yard.barricades.portail,hp:22}}};
    a.state={...start,day,hoursLeft,flags,yard};
    a.swap(new DayScene(a));
  },{day,hoursLeft,flags});
  const snapshot = () => page.evaluate(() => {
    const { hoursLeft, inventory, yard, rng }=window.__app.state;
    return {hoursLeft,inventory,yard,rng};
  });
  const cue = key => '[data-lying='+key+'] .yard-mark';
  // Whether the painting of the sign answers a press beside its middle, wherever its name stands.
  const onPainting = () => page.evaluate(() => {
    const {canvas,scene}=window.__app, box=canvas.getBoundingClientRect(), k=box.width/1280, {seen,things}=scene;
    const p=things.find(thing => thing.key==='sign').at(seen);
    return !!document.elementFromPoint(box.left+(p.x+28*seen.zoom)*k,box.top+p.y*k)?.closest('[data-lying=sign]');
  });
  const skipTo = hoursLeft => page.evaluate(hoursLeft => {
    const a=window.__app;
    a.state={...a.state,hoursLeft};
    a.scene.refresh();
  },hoursLeft);
  try {
    await page.addInitScript(lang => {
      for (const [k,v] of Object.entries({warned:'1',sound:'off',coach:'1',lang})) localStorage.setItem('putrid-swarm.'+k,v);
    },lang);
    await page.goto(server.resolvedUrls.local[0],{timeout:60000});
    await page.waitForFunction(()=>window.__app && !window.__app.pendingScene && !document.querySelector('.loading'),null,{timeout:90000});

    await yard(1,12,{'week.version':1,'week.date.visitor':1});
    assert.equal(await page.locator('.yard-moment').count(),0);
    await skipTo(3);
    await wait('.yard-moment'+cue('visitor'));
    await skipTo(2);
    assert.equal(await page.locator('.yard-moment').count(),1);
    await shot('visitor');

    // Gérard stands against the wagon before his name is called. He is pressed on his figure, and the wagon beside it.
    await yard(2,11,{'week.version':1,'week.date.tow':2,'monday.carrier':1});
    const gerard = () => page.evaluate(() => window.__app.scene.mechanic?.pose() ?? null);
    const waiting = await gerard();
    assert.equal(waiting.presence,1);
    await wait('[data-lying=tow][data-painted]:not(.yard-moment) .yard-mark');
    const feet = await page.locator(cue('tow')).boundingBox(), scale = height/720;
    const beside = (x,y) => [feet.x+feet.width/2+x*scale, feet.y+feet.height/2+y*scale];
    await page.mouse.move(...beside(-34,-22));
    await page.waitForFunction(() => window.__app.scene.hoverCar && window.__app.scene.thingGlow.mechanic===0);
    await page.mouse.move(...beside(0,-34));
    await page.waitForFunction(() => !window.__app.scene.hoverCar && window.__app.scene.thingGlow.mechanic===1);
    if (dir) await page.screenshot({path:dir+'/'+lang+'-gerard.png'});
    await page.mouse.click(...beside(0,-34));
    await click('.week-picture');
    await click('[data-answer=help]');
    assert.deepEqual(await gerard(),waiting);
    await click('.week-close');
    // Heard, he walks off along the track. With the movements reduced he fades where he stands.
    if (lang==='fr') {
      await page.waitForFunction(x => window.__app.scene.mechanic?.pose().x > x+1, waiting.x);
      assert.equal((await gerard()).turned,-1);
    }
    await page.waitForFunction(() => !window.__app.scene.mechanic,null,{timeout:30000});
    assert.equal(await page.locator('[data-lying=tow]').count(),0);

    await yard(3,10,{'epic.burnNight':2});
    const free=await snapshot();
    assert.equal(await page.locator('.migration-talk, [data-lying=camper]').count(),0);
    await click('.yard-home');
    await wait(cue('camper'));
    assert.equal(await page.locator('.migration-talk').count(),0);
    await shot('gate');
    await click(cue('camper'));
    for (let i=0;i<4;i++) await click('.migration-choices button');
    await page.locator(cue('camper')).waitFor({state:'detached'});
    assert.deepEqual(await snapshot(),free);
    await skipTo(5);
    await shot('birds');
    // The feathers are painted on the grass, and light up in their own shape. The flock has gone from there.
    await wait('[data-lying=sign][data-painted] .yard-mark');
    await page.waitForFunction(() => window.__app.scene.signSeen?.presence===1);
    assert.equal(await page.evaluate(() => window.__app.scene.signSeen.id),'birds');
    assert.ok(await onPainting());
    await wait(cue('sign'));
    await click(cue('sign'));
    assert.ok(await page.evaluate(async () => {
      const { cameraView } = await import('/src/render/projection.ts');
      const scene = window.__app.scene, v = scene.view;
      const back = cameraView('arriere', v, v.zoom);
      return !scene.showRoutes && v.rot === back.rot && v.cx === back.cx && v.cy === back.cy;
    }));
    await shot('trail');

    await yard(6,2.1,{'yard.signAway':6});
    await skipTo(2);
    await wait('.yard-moment'+cue('sign'));
    assert.ok(await onPainting());
    await shot('moon');
    const atMoon=await snapshot();
    await page.keyboard.press('r');
    await page.locator(cue('sign')).focus();
    await page.keyboard.press('Enter');
    assert.deepEqual(await snapshot(),atMoon);
    await page.reload({timeout:60000});
    await click('[data-menu-item=continue]');
    await wait('.yard-desktop .topbar');
    assert.equal(await page.locator(cue('sign')).count(),0);
    assert.ok(await page.evaluate(()=>window.__app.state.flags['yard.sign.moon']));
    console.log(lang,'visitor, camper, sounds, tracks, no time spent reading, reload OK');

    await yard(7,9);
    await click('.yard-home');
    const before=await snapshot();
    await click('[data-door=portail] .icon-btn');
    await wait('.convoy-choice[open]');
    await shot('deadline');
    await page.keyboard.press('Escape');
    await page.locator('.convoy-choice:not(.window-trace)').waitFor({state:'detached'});
    assert.deepEqual(await snapshot(),before);
    await click('[data-door=portail] .icon-btn');
    await click('.convoy-choice .btn:last-child');
    await page.locator('.escape-start').waitFor({state:'detached'});
    const after=await snapshot();
    assert.ok(after.hoursLeft<9 && after.yard.barricades.portail.hp>22);
    await page.keyboard.press('Backspace');
    await wait('.escape-start');
    assert.deepEqual(await snapshot(),before);
    await page.keyboard.press('Control+y');
    await wait('.convoy-choice[open]');
    await page.keyboard.press('Escape');
    await page.locator('.convoy-choice:not(.window-trace)').waitFor({state:'detached'});
    assert.deepEqual(await snapshot(),before);
    await page.keyboard.press('Control+y');
    await click('.convoy-choice .btn:last-child');
    assert.deepEqual(await snapshot(),after);
    assert.deepEqual(errors,[]);
    console.log(lang,'last departure, cancel, repair, undo, redo OK');
  } catch(e) { await shot('error'); console.log(errors); throw e; }
  finally { await page.close(); }
}

try {
  await tour('fr',1366,768);
  await tour('en',1920,1080);
} finally { await browser.close(); await server.close(); }
