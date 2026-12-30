// node tools/pc-controls-check.mjs [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { launch } from './browser.mjs';
const dir = process.argv[2];
if (dir) await mkdir(dir, {recursive:true});
const server = await createServer({server:{host:'127.0.0.1', port:5274, hmr:false, watch:null, open:false}});
const browser = await launch();
const errors = [];
try {
  await server.listen();
  for (const [lang, width, height] of [['fr',1280,720], ['en',1920,1080]]) {
    const page = await browser.newPage({ viewport:{width,height}, reducedMotion:'reduce' });
    page.setDefaultTimeout(7500);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.text().includes('[app] frame failed')) errors.push(m.text()); });
    await page.addInitScript(lang => {
      for (const [k,v] of Object.entries({ coach:'1', warned:'1', sound:'off', lang })) localStorage.setItem('putrid-swarm.'+k,v);
    }, lang);
    const shot = async name => { if (dir) await page.screenshot({path:dir+'/'+lang+'-'+name+'.png'}); };
    const goto = async () => {
      await page.goto(server.resolvedUrls.local[0], {waitUntil:'domcontentloaded',timeout:90000});
      await page.waitForFunction(() => window.__app && !window.__app.pendingScene && !document.querySelector('.loading'), null, {timeout:90000});
      await page.evaluate(() => document.fonts.ready.then(()=>{}));
    };
    const locator = q => page.locator(q);
    const key = k => page.keyboard.press(k);
    const click = q => locator(q).click();
    const prefs = async () => {
      await click('[data-menu-item=options]');
      await click('[data-menu-item=preferences]');
      await locator('.pc-settings[open]').waitFor();
    };
    const tab = n => click('.pc-settings [data-page="'+n+'"]:is(button)');
    const bind = async (id, letter) => {
      await click('[data-action='+id+']');
      await key(letter);
      assert.equal(await locator('[data-action='+id+'] kbd').innerText(), letter.toUpperCase());
    };
    const help = async (name, pattern) => {
      const prior = await page.evaluateHandle(() => document.activeElement);
      await page.keyboard.down('F1');
      await locator('.key-guide[open]').waitFor();
      const guide = await locator('.key-guide').innerText();
      assert.match(guide, pattern, name+' '+guide);
      const time = () => page.evaluate(() => [window.__app.time,window.__app.scene.sim?.time,JSON.stringify(window.__app.state)]);
      const before = await time();
      await key('Digit1');
      await key('k');
      await key('b');
      await page.waitForTimeout(100);
      assert.deepEqual(await time(), before, name+' help freezes gameplay');
      assert.ok(await locator('.key-guide').evaluate(n => n.scrollWidth <= n.clientWidth+1 && n.scrollHeight <= n.clientHeight+1), name+' fit');
      await shot(name);
      await page.keyboard.up('F1');
      assert.equal(await locator('.key-guide').count(),0);
      assert.ok(await prior.evaluate(node => document.activeElement===node || !node.isConnected),name+' focus');
      await prior.dispose();
    };
    try {
      await goto();
      await help('menu', /touches|keys/i);
      await prefs();
      await shot('display');
      // Nothing of the browser shows through a window of the game: no words lit in blue, no menu, no ghost of a picture.
      const traces = await locator('.pc-settings').evaluate(sheet => {
        const refused = event => !sheet.dispatchEvent(event);
        return {
          words: getComputedStyle(sheet.querySelector('button')).userSelect,
          menu: refused(new MouseEvent('contextmenu', { bubbles:true, cancelable:true })),
          ghost: refused(new DragEvent('dragstart', { bubbles:true, cancelable:true })),
        };
      });
      assert.deepEqual(traces, { words:'none', menu:true, ghost:true }, 'the browser shows through a window');
      await click('[data-pref=size]');
      await tab(1);
      await click('[data-action=notebook]');
      await key('m');
      assert.match(await locator('.pc-status').innerText(), /utilisée|already/i);
      await key('Escape');
      assert.equal(await locator('[data-action=notebook] kbd').innerText(),'N');
      await bind('notebook','b');
      await bind('map','v');
      await bind('flip','j');
      await bind('rotate','k');
      await bind('build2','x');
      await bind('boot','l');
      await bind('supplies','d');
      await shot('day-keys');
      await tab(2);
      await bind('cam2','v');
      await bind('trap1','b');
      await bind('alert','h');
      await click('[data-action=trap2]');
      await key('p');
      assert.match(await locator('.pc-status').innerText(), /réservée|reserved/i);
      await key('Escape');
      await help('settings',/← →/);
      await shot('night-keys');
      for (const [w,h] of [[320,568],[480,320],[960,540],[width,height]]) {
        await page.setViewportSize({width:w,height:h});
        await page.waitForTimeout(50);
        for (const n of [0,1,2]) {
          await tab(n);
          assert.deepEqual(await locator('.pc-settings').evaluate(p=>[p,...p.querySelectorAll('button')].filter(n=>n.scrollWidth>n.clientWidth+1).map(n=>n.innerText)), [], 'settings fit '+w);
        }
      }
      await key('Escape');
      assert.equal(await locator('[data-menu-item=preferences]:focus').count(),1);
      await goto();
      const yard = () => page.evaluate(async () => {
        const {newCampaign}=await import('/src/core/game.ts');
        const {DayScene}=await import('/src/scenes/day.ts');
        const a=window.__app;
        a.state=newCampaign(11);
        a.state.yard.barricades.portail.hp=100;
        a.swap(new DayScene(a));
      });
      await yard();
      await locator('.yard-desk').waitFor();
      await help('yard',/1 X 3 4 5 6 7/);
      await key('n');
      assert.equal(await locator('.field-notebook').count(),0);
      await key('b');
      await locator('.field-notebook[open]').waitFor();
      await help('notebook', /Ctrl \+ F/);
      await click('.notebook-write');
      await page.keyboard.type('bvxjk');
      assert.equal(await locator('.notebook-ink').first().inputValue(),'bvxjk');
      await key('Escape');
      await key('x');
      await locator('.dev-card.sel[aria-keyshortcuts=X]').waitFor();
      assert.equal(await locator('.yard-turn kbd').innerText(),'K');
      const orientation=()=>page.evaluate(()=>window.__app.scene.facing);
      const start=await orientation();
      await key('f');
      assert.equal(await orientation(),start);
      await key('k');
      assert.notEqual(await orientation(),start);
      await key('Escape');
      const side=await page.evaluate(()=>window.__app.scene.rot);
      await key('j');
      assert.notEqual(await page.evaluate(()=>window.__app.scene.rot),side);
      await key('v');
      await locator('.travel-map').waitFor();
      await help('map',/1 – 7/);
      await key('Digit3');
      await help('plan',/\+ \/ −/);
      await key('Enter');
      await locator('.on-road .fm-deck').waitFor();
      await help('travel',/Radio/);
      await key('Escape');
      await locator('.place-desktop .topbar').waitFor();
      await help('room',/Coffre|Boot/);
      const tracked=()=>locator('.supply-toggle[aria-keyshortcuts=D]').getAttribute('aria-pressed');
      const initial=await tracked();
      await key('t');
      assert.equal(await tracked(), initial);
      await key('d');
      assert.notEqual(await tracked(), initial);
      await key('l');
      await locator('.stash[open]').waitFor();
      await key('Escape');
      await key('Digit1');
      await locator('.salvage-hint').waitFor();
      await help('search',/indice|hint/i);
      await key('Escape');
      await yard();
      await click('.yard-home');
      await click('.drill-launch');
      await locator('.yard-drill[open]').waitFor();
      await help('practice',/1 V 3 4/);
      await key('v');
      await locator('.drill-sectors [data-controls=grange][aria-pressed=true]').waitFor();
      await key('Escape');
      await locator('.yard-drill').waitFor({state:'detached'});
      await page.evaluate(async () => {
        const {newCampaign,startNight}=await import('/src/core/game.ts');
        const {NightScene}=await import('/src/scenes/night.ts');
        const a=window.__app;
        a.state=startNight(newCampaign(1)).value;
        a.swap(new NightScene(a));
      });
      await locator('.night-desk .trap').first().waitFor();
      await help('night',/1 V 3 4/);
      assert.equal(await locator('.trap .key b').first().innerText(),'B');
      assert.match(await locator('.trap-hint > span').first().textContent(), /1 V 3 4/);
      assert.equal(await locator('.alert-shortcut').textContent(),'H');
      const triggers=()=>page.evaluate(()=>window.__app.scene.sim.report().triggers);
      await key('KeyQ');
      assert.equal(await triggers(),0);
      await key('b');
      await page.waitForFunction(()=>window.__app.scene.sim.report().triggers===1);
      await key('Digit2');
      assert.equal(await page.evaluate(()=>window.__app.scene.cam),'portail');
      await key('v');
      await page.waitForFunction(()=>window.__app.scene.cam==='grange');
      // Advance the actual wave to a remote threat, then follow it via the rebound alert key.
      const threat=await page.evaluate(()=>{
        const scene=window.__app.scene;
        for(let i=0;i<1800 && scene.alertButton.disabled;i++) scene.update(1/30);
        return scene.alertTarget?.sector;
      });
      assert.ok(threat && threat!=='grange');
      await help('alert', /Suivre l’alerte|Follow alert/i);
      await key('h');
      await page.waitForFunction(sector=>window.__app.scene.cam===sector,threat);
      await key('Escape');
      await locator('.pause').waitFor();
      await help('pause',/Pause/i);
      assert.equal(await locator('.pause').count(),1);
      await key('Escape');
      await page.keyboard.down('F1');
      await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
      assert.equal(await locator('.key-guide').count(),0);
      await page.keyboard.up('F1');
      await goto();
      await prefs();
      await tab(2);
      // Enter auto-repeat fires native button clicks even if the app ignores
      // repeated shortcuts. The second activation must require a fresh press.
      const savedKeys = () => page.evaluate(() => localStorage.getItem('putrid-swarm.bindings.v1'));
      const beforeReset = await savedKeys();
      await locator('.pc-reset').focus();
      await page.keyboard.down('Enter');
      await page.keyboard.down('Enter');
      await page.keyboard.up('Enter');
      assert.equal(await savedKeys(), beforeReset, 'holding Enter must not confirm reset');
      assert.match(await locator('.pc-reset').innerText(), /Confirm/i);
      await key('Escape');
      assert.equal(await savedKeys(), beforeReset);
      await key('Enter');
      await key('Enter');
      const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('putrid-swarm.bindings.v1')));
      assert.equal(saved.cam2,undefined);
      assert.equal(saved.notebook.key,'B');
      assert.deepEqual(errors,[]);
      console.log(lang,width,'display, rebind, conflicts, persistence, F1/blur/focus, editing, day, map, room, practice, night, reset passed');
    } catch (e) {
      await shot('error');
      console.error(errors);
      throw e;
    } finally { await page.close(); }
  }
} finally { await browser.close(); await server.close(); }
