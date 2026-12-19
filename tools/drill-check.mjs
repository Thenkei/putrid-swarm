// node --import tsx tools/drill-check.mjs [dev | URL | extracted game] [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { newCampaign } from '../src/core/game.ts';
import { launch } from './browser.mjs';

const [path = 'dev', dir] = process.argv.slice(2);
if (dir) await mkdir(dir, { recursive: true });
const host = '127.0.0.1';
const server = path === 'dev' ? await createServer({ server: { host, port: 4965, hmr:false, open:false } })
  : path.startsWith('http') ? null : await preview({ build: { outDir: resolve(path) }, preview: { host, port: 0 } });
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];
const layouts = [[1280,720],[1366,768],[1920,1080]];
const saveKey = 'putrid-swarm.save.v1';
function issues() {
  const bad = [];
  for (const n of document.querySelectorAll('.yard-drill button,.drill-tip,.drill-meter,.drill-glass canvas')) {
    if (!n.getClientRects().length) continue;
    const b = n.getBoundingClientRect();
    const hit = document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);
    if (b.left<-.8 || b.top<-.8 || b.right>innerWidth+.8 || b.bottom>innerHeight+.8
        || n.scrollWidth > n.clientWidth+1 || n.scrollHeight>n.clientHeight+1
        || (n.matches('button') && ((!n.contains(hit) && !n.disabled) || b.width<43.8 || b.height<43.8))
        || (n.matches('canvas') && (b.width<210 || b.height < 116)))
      bad.push([n.innerText.slice(0,32),b.toJSON(),hit?.className,n.scrollHeight-n.clientHeight]);
  }
  return bad;
}

async function tour(lang) {
  const first = layouts[0];
  const page = await browser.newPage({ locale:lang, reducedMotion:'no-preference',
    viewport:{width:first[0],height:first[1]} });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', e=>{if(e.type()==='error') errors.push(e.text())});
  page.setDefaultTimeout(30000);
  const click = selector => page.locator(selector).click();
  const press = key => page.keyboard.press(key);
  const phase = phase => page.locator('.yard-drill[data-phase='+phase+']').waitFor();
  const save = () => page.evaluate(k=>localStorage.getItem(k),saveKey);
  const resize = async ([width,height]) => {
    await page.setViewportSize({width,height});
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  };
  const shot = async name=> { if(dir) await page.screenshot({path:dir+'/'+lang+name+'.png'}) };
  const check = async label => {
    for (const size of layouts) {
      await resize(size);
      const bad = await page.evaluate(issues);
      if (bad.length || size[0]===1280) await shot(size[0]+'-'+label);
      if (bad.length) errors.push([lang,size,label,bad]);
    }
    await resize(first);
  };
  try {
    await page.addInitScript(({key,run})=>{
      localStorage.setItem('putrid-swarm.warned','1');
      localStorage.setItem(key,JSON.stringify(run));
    },{key:saveKey,run:newCampaign(51)});
    await page.goto(url);
    await click('[data-menu-item=continue]');
    await page.locator('.yard-desk').waitFor();
    await page.waitForTimeout(500);
    const before = await save();
    await shot('yard');
    await click('.drill-launch');
    await phase('ready');
    await check('ready');
    await click('.drill-play');
    await phase('running');
    await click('.drill-play');
    await phase('paused');
    await click('.drill-play');
    await phase('aim');
    assert.match(await page.locator('.drill-meter b').innerText(),/1 \/ 3/);
    await check('aim');
    await press('KeyQ');
    await phase('clear');
    assert.match(await page.locator('.drill-meter b').innerText(),/3 \/ 3/);
    await shot('clear');
    await click('[data-side=grange]');
    await click('.drill-play');
    await phase('reached');
    await check('reached');
    await click('.drill-trace');
    await page.locator('.view-tools [data-trail=grange]').waitFor();
    await shot('trail');
    assert.equal(await save(),before);
    assert.equal(await page.evaluate(()=>localStorage.getItem('putrid-swarm.coach')),null);
    // The barn trail crosses cell (16,11). Build a log there, try the same file, then undo.
    await click('.dev-card[title="4"]');
    await page.mouse.click(687,459);
    const built = await save();
    assert.ok(JSON.parse(built).yard.devices.some(d=>d.x===16&&d.y===11&&d.type==='log'));
    assert.equal(JSON.parse(built).hoursLeft,11.25);
    await press('Escape');
    await shot('built');
    await click('.drill-launch');
    await page.locator('.yard-drill[data-sector=grange]').waitFor();
    await click('.drill-play');
    await phase('aim');
    await shot('second');
    // Hit the painted log itself.
    await page.mouse.click(410,290);
    await phase('clear');
    assert.match(await page.locator('.drill-traps button small').innerText(),/^2 /);
    assert.match(await page.locator('.drill-auto small').innerText(),/^1 /);
    await click('.drill-guide');
    assert.equal(await page.locator('.drill-guide').getAttribute('aria-pressed'),'false');
    await press('Backspace');
    assert.equal(await save(),built);
    await shot('secured');
    await click('.drill-close');
    assert.equal(await save(),built);
    await click('[data-work="undo"]');
    const restored = await save();
    for(const key of ['hoursLeft','inventory']) assert.deepEqual(JSON.parse(restored)[key],JSON.parse(before)[key]);
    assert.deepEqual(JSON.parse(restored).yard.devices,JSON.parse(before).yard.devices);
    await click('.drill-launch');
    await page.locator('.yard-drill[data-sector=grange]').waitFor();
    await click('[data-side=verger]');
    await shot('orchard');
    await click('[data-side=arriere]');
    await shot('back');
    await click('.drill-play');
    await press('Escape');
    await page.locator('.yard-drill').waitFor({state:'detached'});
    assert.equal(await save(),restored);
    console.log(lang,layouts.length,'layouts, gate clear, barn reached, build, retest, undo, save and coach unchanged');
  } finally { await page.close(); }
}

try {
  await tour('en');
  assert.deepEqual(errors,[]);
} finally { await browser.close(); await server?.close(); }
