// node tools/album-check.mjs <Vite dev URL> [capture directory]
import { launch } from './browser.mjs';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

const [url,dir] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const browser = await launch();
const errors = [];
try {
  for (const [lang,phone] of [['fr',true],['en',false]]) {
    const [width,height] = phone ? [390,844] : [1280,720];
    const page = await browser.newPage({viewport:{width,height},hasTouch:phone,isMobile:phone,
      reducedMotion:phone?'reduce':'no-preference'});
    page.setDefaultTimeout(10500);
    page.on('pageerror', e=>errors.push(e.message));
    await page.addInitScript(lang=>{
      for (const [k,v] of Object.entries({warned:'1',sound:'off',coach:'1',lang})) localStorage.setItem('putrid-swarm.'+k,v);
    },lang);
    await page.goto(url,{timeout:60000});
    if (phone) await page.locator('.gate button').tap();
    await page.waitForFunction(()=>window.__app&&!window.__app.pendingScene&&!document.querySelector('.loading'),null,{timeout:90000});
    const tap = node => phone ? node.tap() : node.click();
    await page.evaluate(async () => {
      const {newCampaign} = await import('/src/core/game.ts');
      const {recordAfter} = await import('/src/core/finale.ts');
      const {BandCredits} = await import('/src/scenes/band-credits.ts');
      const {EndScene} = await import('/src/scenes/end.ts');
      const app = window.__app;
      window.albumFixture = (all, recap, full = true) => {
        app.state = {...newCampaign(17),day:7,phase:'held',hoursLeft:0};
        if (all) Object.assign(app.state.flags, {
          'met:mechanic:1':1,'road:mail':1,'epic.band.bike':1,'met:mower:2':1,
          'met:chief:6':1,'met:mayor:7':1,'epic.band.mix':4,'epic.band.lights':4,'epic.neighbor':3
        });
        const result = {mode:'soft',mown:740,score:105,hits:32,best:21,perfect:12,full};
        const song = {result,record:recordAfter({mown:539,best:11,score:82},result)};
        const end = () => new EndScene(app,{song,firstTime:true});
        if (recap) return app.swap(end());
        const scene = new BandCredits(app,app.state,() => app.go(end));
        app.swap(scene);
        window.step = scene.update.bind(scene);
        scene.update = () => {};
      };
    });
    const album = page.locator('.band-roll[open]');
    const step = dt => page.evaluate(dt => window.step(dt),dt);
    const position = () => album.locator('.band-position').textContent();
    const nav = album.locator('nav button');
    const strip = album.locator('.band-strip button');
    const revisit = page.locator('.band-revisit');
    const shot = name => dir && page.screenshot({path:dir+'/'+lang+'-'+name+'.png'});
    await page.evaluate(() => window.albumFixture(true,false));
    assert.equal(await position(),'1 / 9');
    assert.ok(await nav.first().isDisabled());
    await page.keyboard.press('Space');
    await step(4);
    assert.equal(await position(),'1 / 9');
    await page.keyboard.press('Space');
    await step(3.21);
    assert.equal(await position(),'2 / 9');
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await step(11);
    assert.equal(await position(),'2 / 9');
    await tap(nav.nth(1));
    await step(3.21);
    assert.equal(await position(),'3 / 9');
    await tap(nav.first());
    await step(3.21);
    assert.equal(await position(),'2 / 9');
    await tap(nav.last());
    assert.equal(await position(),'3 / 9');
    await tap(strip.nth(4));
    await step(8);
    assert.equal(await position(),'5 / 9');
    await page.keyboard.press('ArrowRight');
    assert.equal(await position(),'6 / 9');
    const photo = await album.locator('.band-page').boundingBox();
    await page.mouse.move(photo.x+photo.width*.75,photo.y+photo.height*.5);
    await page.mouse.down();
    await page.mouse.move(photo.x+photo.width*.25,photo.y+photo.height*.5);
    await page.mouse.up();
    assert.equal(await position(),'7 / 9');
    const issues = [];
    const sizes = phone ? [[320,568],[390,844],[480,320],[568,320],[844,390],[768,1024],[390,844]] :
      [[1280,720],[1024,600],[640,480],[800,600],[1280,720]];
    for (const [w,h] of sizes) {
      await page.setViewportSize({width:w,height:h});
      for (const i of [4,8]) {
        await tap(strip.nth(i));
        await album.evaluate(async node => {
          await document.fonts.ready;
          await Promise.all(node.getAnimations({subtree:true}).map(a => a.finished.catch(()=>{})));
        });
        await shot(w+'-'+i);
        const failures = await album.evaluate(node => {
          const all = [...node.querySelectorAll('button,.band-print,blockquote,.band-position,h2')];
          const bounds = all.map(el => el.getBoundingClientRect());
          const errors = [];
          for (const [i,r] of bounds.entries()) {
            const label = all[i].getAttribute('aria-label') || all[i].innerText;
            if (r.left < -1 || r.right > innerWidth+1 || r.top < -1 || r.bottom > innerHeight+1 ||
              (all[i].matches('button') && (r.height<43.9 || r.width<43.9))) errors.push([label,r.toJSON()]);
            for (let j=i+1;j<bounds.length;j++) {
              const b=bounds[j];
              if (r.right>b.left+1 && b.right>r.left+1 && r.top<b.bottom-1 && b.top<r.bottom-1)
                errors.push(['overlap',label,all[j].innerText]);
            }
          }
          return errors;
        });
        if (failures.length) issues.push({w,h,i,failures});
      }
    }
    await step(18);
    assert.ok(await nav.last().isDisabled());
    assert.equal(await position(),'9 / 9');
    await page.keyboard.press('ArrowRight');
    assert.ok(await album.isVisible());
    await page.keyboard.press('Home');
    assert.equal(await position(),'1 / 9');
    await page.keyboard.press('End');
    if (phone) await tap(album.locator('header button'));
    else await page.keyboard.press('Escape');
    await page.locator('.credits-skip').click();
    await revisit.waitFor();
    await page.waitForTimeout(1400);
    const before = () => page.evaluate(() => [JSON.stringify(localStorage),JSON.stringify(window.__app.state),
      document.querySelector('.jam-result').innerText]);
    const snapshot = await before();
    for (const [width,height] of (phone ? [[320,568],[480,320],[844,390],[390,844]] : [[1280,720]])) {
      await page.setViewportSize({width,height});
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await shot(width+'-end');
      if (phone) {
        const bad = await page.locator('.end-actions button,.end-seen').evaluateAll(nodes =>
          nodes.map(n => n.getBoundingClientRect()).filter(b => b.height<43.9 || b.left<-1 || b.right>innerWidth+1 || b.bottom>innerHeight+1));
        if (bad.length) issues.push({width,height,bad});
      }
      await tap(revisit);
      assert.equal(await position(),'1 / 9');
      assert.equal(await nav.count(),2);
      await tap(strip.last());
      if (phone) await page.keyboard.press('Escape');
      else await tap(album.locator('header button'));
      await album.waitFor({state:'detached'});
      if (!phone) assert.ok(await revisit.evaluate(button=>document.activeElement===button));
      assert.deepEqual(await before(),snapshot);
    }
    await page.evaluate(() => window.albumFixture(true,true,false));
    assert.equal(await revisit.count(),0);
    await page.evaluate(() => window.albumFixture(false,false));
    assert.equal(await strip.count(),2);
    if (phone) {
      await page.locator('.band-page').tap();
      await step(8);
      assert.equal(await position(),'1 / 2');
      await tap(nav.nth(1));
    }
    await step(3.21);
    assert.equal(await position(),'2 / 2');
    await step(5.4);
    assert.ok(await album.isVisible());
    await step(.11);
    await page.locator('.credits-skip').waitFor();
    await page.close();
    if(issues.length) errors.push({lang,issues});
    console.log(lang, 'album, credits, recap',JSON.stringify(issues));
  }
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
