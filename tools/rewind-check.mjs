// node --import tsx tools/rewind-check.mjs [dev | URL | extracted game] [screenshots] [cases]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { newCampaign } from '../src/core/game.ts';
import { launch } from './browser.mjs';

const [path = 'dev', dir, cases = 'touch,mouse,chapter,score,desk'] = process.argv.slice(2);
if (dir) await mkdir(dir, { recursive: true });
const host = '127.0.0.1';
const dev = path === 'dev';
const server = dev ? await createServer({ server: { host, port: 4985, hmr: false, open: false } })
  : path.startsWith('http') ? null : await preview({ build: { outDir: resolve(path) }, preview: { host, port: 0 } });
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];
const layouts = [[320,568],[390,844],[480,320],[568,320],[740,360],[844,390],[640,480],[768,1024],[960,540],[1280,720]];
const saveKey = 'putrid-swarm.save.v1';
const base = newCampaign(88);
const note = { id: 'ink.42', day: 3, night: false, words: 'Réparer la porte.' };
function week(score) {
  const checkpoints = [];
  for (const day of score ? [6,7] : [2,3]) {
    const home = { ...base, day, orchard: day > 2 ? 'spared' : base.orchard };
    for (const [moment, hoursLeft] of [['morning',12],['outing',9],['night',0]]) {
      const inventory = { ...home.inventory, wood: day + hoursLeft };
      const state = { ...home, inventory, hoursLeft, phase: moment === 'night' ? 'night' : 'day' };
      if (moment === 'outing') {
        state.yard = { ...state.yard, houseHp: 73, devices: state.yard.devices.slice(1) };
        checkpoints.push({ moment, state, destination: day === 2 ? 'hardware' : 'garage' });
      } else checkpoints.push({ moment, state });
    }
    if (day === 2) checkpoints.push({ moment: 'chapter', state: { ...home, phase: 'morning', orchard: 'cut' } });
  }
  return { ...checkpoints.at(-1).state, phase: score ? 'held' : 'night', journal: [note], checkpoints };
}

function layoutIssues() {
  const issues = [];
  const dialog = document.querySelector('dialog.rewind');
  for (const node of dialog.querySelectorAll('button, .rewind-list, .rewind-warning, .rewind-print, figcaption, .rewind-photo, footer')) {
    if (!node.getClientRects().length) continue;
    const rect = node.getBoundingClientRect();
    const row = node.closest('.rewind-list') && node.tagName === 'BUTTON';
    if (rect.left < -1 || rect.right > innerWidth+1 || node.scrollWidth > node.clientWidth+1
        || (!row && (rect.top < -1 || rect.bottom > innerHeight+1))
        || (node.tagName === 'BUTTON' && (rect.height < 43.9 || node.scrollHeight > node.clientHeight+1))
        || (node.matches('.rewind-photo') && rect.height < 65)
        || (node.matches('.rewind-print') && node.scrollHeight > node.clientHeight+1))
      issues.push([node.className, node.innerText, rect.toJSON(), node.scrollWidth, node.scrollHeight]);
  }
  return issues;
}

async function play(which) {
  const mobile = which === 'touch' || which === 'desk';
  const lang = which === 'mouse' ? 'en' : 'fr';
  const page = await browser.newPage({ viewport: mobile ? { width:390, height:844 } : { width:1280, height:720 },
    hasTouch:mobile, isMobile:mobile, reducedMotion:'reduce' });
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(15000);
  const tap = q => mobile ? page.locator(q).tap() : page.locator(q).click();
  const shot = async label => { if(dir) await page.screenshot({path:dir+'/'+which+'-'+label+'.png'}); };
  const read = () => page.evaluate(key=>JSON.parse(localStorage.getItem(key)), saveKey);
  const press = key => page.keyboard.press(key);
  const print = page.locator('.rewind-print');
  const cover = () => print.locator('canvas').evaluate(canvas => canvas.toDataURL('image/jpeg',.45).length);
  const check = async label => {
    for(const [width,height] of layouts) {
      await page.setViewportSize({width,height});
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      const issues = await page.evaluate(layoutIssues);
      if(issues.length || [320,390,480,1280].includes(width)) await shot(label+'-'+width);
      assert.deepEqual(issues,[],which+' '+label+' '+width+' '+JSON.stringify(issues));
    }
    if(mobile) await page.setViewportSize({width:390,height:844});
  };
  const initial = week(which === 'score');
  const opener = '[data-menu-item=rewind]';
  const list = '.rewind-list';
  const button = list+' button';
  const back = '.rewind-sheet footer button:first-child';
  const confirm = '.rewind-sheet .btn-primary';
  await page.addInitScript(({initial,lang})=>{
    const data={warned:1,coach:1,sound:'off',lang,'save.v1':JSON.stringify(initial)};
    for(const [k,v] of Object.entries(data)) localStorage.setItem('putrid-swarm.'+k,v);
  },{initial,lang});
  try {
    await page.goto(url);
    if(mobile) await tap('.gate button');
    await page.locator(opener).waitFor();
    if(which === 'desk') {
      await page.waitForFunction(()=>window.__app?.scene?.onExhale !== undefined);
      await page.evaluate(()=>{for(let i=0;i<5;i++)window.__app.scene.onExhale();});
      await page.locator('.end-actions button').waitFor();
      for(const [width,height] of [[390,844],[480,320]]) {
        await page.setViewportSize({width,height});
        await shot(String(width));
        const b = await page.locator('.end-actions button').boundingBox();
        assert.ok(b.height>43.9 && b.y+b.height<=height+1 && b.x+b.width<=width+1);
      }
      await tap('.end-actions button');
      await page.locator(opener).waitFor();
      return;
    }
    if(which === 'score') {
      await tap('[data-menu-item=continue]');
      await page.locator('.end').waitFor();
      await page.evaluate(async()=>{
        const {EndScene}=await import('/src/scenes/end.ts');
        const {recordAfter}=await import('/src/core/finale.ts');
        const app=window.__app, result={mode:'soft',mown:740,score:105,hits:32,best:21,perfect:12,full:true};
        app.swap(new EndScene(app,{song:{result,record:recordAfter(null,result)}}));
      });
      const score = () => page.locator('.jam-result,.band-revisit').allTextContents();
      const before = await score(), saved = await read();
      assert.match(before[0],/105/);
      assert.equal(before[1],'Photos du groupe');
      const open = page.getByText('Remonter le temps',{exact:true});
      const details = await page.locator('.end-details').elementHandle();
      await open.click();
      await page.locator(button).last().click();
      await press('Escape');
      await page.locator(list).waitFor();
      await press('Escape');
      await page.locator('dialog.rewind').waitFor({state:'detached'});
      assert.ok(await details.evaluate(el=>el.isConnected));
      assert.ok(await open.evaluate(el=>document.activeElement===el));
      assert.deepEqual(await score(),before);
      assert.deepEqual(await read(),saved);
      await shot('back');
      return;
    }
    const before = await read();
    await tap(opener);
    await print.waitFor();
    await page.evaluate(()=>document.fonts.ready);
    assert.equal(await page.locator(button).count(),7);
    assert.equal(await page.locator(confirm).isVisible(),false);
    const dusk = await cover();
    assert.equal(await print.getAttribute('data-moment'),'night');
    if(which === 'chapter') {
      await tap(button+'[data-moment=chapter]');
      assert.equal(await print.getAttribute('data-moment'),'chapter');
      assert.notEqual(await cover(),dusk);
      await shot('choice');
      await tap(confirm);
      await page.locator('.report .actions button').waitFor();
      assert.equal((await read()).orchard,'cut');
      await tap('.report .actions button');
      await page.locator('.qte-walk_in').waitFor();
      return;
    }
    if(mobile) await check('list');
    else {
      await page.locator(button).last().hover();
      assert.equal(await print.getAttribute('data-moment'),'morning');
      assert.ok(await page.locator(button).last().evaluate(n=>n===document.activeElement));
      assert.notEqual(await cover(),dusk);
      await press('End');
      await press('ArrowUp');
      assert.equal(await print.getAttribute('data-moment'),'outing');
      await press('Home');
      assert.equal(await print.getAttribute('data-moment'),'night');
    }
    const departure = button+'[data-moment=outing][data-day="2"]';
    await tap(departure);
    await page.locator(confirm).waitFor();
    const target = initial.checkpoints[1].state;
    assert.equal(await print.locator('[data-resource=wood]').getAttribute('data-amount'),String(target.inventory.wood));
    assert.match(await print.locator('.rewind-state').innerText(),/73\/100/);
    assert.match(await print.locator('strong').innerText(),/ · /);
    assert.match(await page.locator('.rewind-erased').innerText(),/^5 /);
    if(mobile) await check('confirm');
    else await shot('confirm');
    if(mobile) await tap(back);
    else await press('Escape');
    await page.locator(list).waitFor();
    assert.ok(await page.locator(departure).evaluate(n=>n===document.activeElement));
    await tap(back);
    await page.locator(opener).waitFor();
    assert.deepEqual(await read(),before);
    await tap(opener);
    await tap(departure);
    await tap(confirm);
    await page.locator('.yard-desk .topbar').waitFor();
    const restored = await read();
    assert.equal(restored.day,2);
    assert.equal(restored.hoursLeft,9);
    assert.equal(restored.where,'home');
    assert.deepEqual(restored.inventory,target.inventory);
    assert.equal(restored.yard.houseHp,73);
    assert.deepEqual(restored.yard.devices,target.yard.devices);
    assert.ok(restored.journal.some(j=>j.words===note.words));
    assert.deepEqual(restored.checkpoints.map(p=>p.moment),['morning','outing']);
    await tap('.topbar .icon-btn');
    await tap(opener);
    await print.waitFor();
    assert.equal(await page.locator(button).count(),2);
    assert.equal(await print.getAttribute('data-moment'),'outing');
    await shot('left');
  } finally { await page.close(); }
}

try {
  for (const which of cases.split(',')) {
    if(!dev && ['score','desk'].includes(which)) continue;
    await play(which);
    assert.deepEqual(errors,[]);
    console.log(which+' rewind OK');
  }
} finally { await browser.close(); await server?.close(); }
