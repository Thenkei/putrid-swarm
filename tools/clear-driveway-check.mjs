// node --import tsx tools/clear-driveway-check.mjs [dev | URL | extracted game] [screenshots] [cases]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { newCampaign } from '../src/core/game.ts';
import { build } from '../src/core/yard.ts';
import { wagonPlan } from '../src/core/driveway.ts';
import { launch } from './browser.mjs';

const [path = 'dev', dir, cases = 'touch,mouse,late,short'] = process.argv.slice(2);
if (dir) await mkdir(dir, { recursive: true });
const host = '127.0.0.1';
const server = path === 'dev' ? await createServer({ server: { host, port: 4969, hmr:false, open:false } })
  : path.startsWith('http') ? null : await preview({ build: { outDir: resolve(path) }, preview: { host, port: 0 } });
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];
const layouts = [[320,568],[360,640],[390,844],[480,320],[568,320],[740,360],[844,390],[640,480],
  [600,720],[768,1024],[820,600],[960,540],[1280,720],[1920,1080]];
const saveKey = 'putrid-swarm.save.v1';
function issues() {
  const bad = [];
  for (const n of document.querySelectorAll('.clear-driveway button,.clear-bill,.clear-coverage,.clear-trip,.clear-glass canvas')) {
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

async function tour(lang,touch,scenario = '') {
  const first = touch ? [390,844] : [1280,720];
  const sizes = touch ? layouts.slice(0,-2) : [layouts[3],...layouts.slice(-3)];
  const page = await browser.newPage({ locale:lang, hasTouch:touch, isMobile:touch, reducedMotion:touch?'reduce':'no-preference',
    viewport:{width:first[0],height:first[1]} });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', e=>{if(e.type()==='error') errors.push(e.text())});
  page.setDefaultTimeout(30000);
  const tap = selector => touch ? page.locator(selector).tap() : page.locator(selector).click();
  const press = key => page.keyboard.press(key);
  const save = () => page.evaluate(k=>localStorage.getItem(k),saveKey);
  const resize = async ([width,height]) => {
    await page.setViewportSize({width,height});
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  };
  const shot = async name=> { if(dir) await page.screenshot({path:dir+'/'+lang+scenario+name+'.png'}) };
  const check = async label => {
    for (const size of sizes) {
      await resize(size);
      const bad = await page.evaluate(issues);
      if (bad.length || [390,480,1280,844].includes(size[0])) await shot(size[0]+'-'+label);
      if (bad.length) errors.push([lang,size,label,bad]);
    }
    await resize(first);
  };
  try {
    let run = newCampaign(51);
    const pieces = scenario ? [['log',17,11]] : [['log',15,11],['spikes',17,15],['horn',18,12]];
    for(const [type,x,y] of pieces) {
      const result = build(run,type,x,y);
      if(!result.ok) throw Error(JSON.stringify(result.error));
      run = result.value;
    }
    if (scenario) run = { ...run, day:2, hoursLeft:2.5,
      inventory:scenario==='short'?{...run.inventory,wood:0}:run.inventory };
    await page.addInitScript(({key,run,lang})=>{
      localStorage.setItem('putrid-swarm.warned','1');
      localStorage.setItem('putrid-swarm.lang',lang);
      localStorage.setItem(key,JSON.stringify(run));
    },{key:saveKey,run,lang});
    await page.goto(url);
    if(touch) await tap('.gate button');
    await tap('[data-menu-item=continue]');
    if(touch) await tap('.yard-jumps button:last-child');
    await tap('.take-car');
    await tap('[data-pin=garage]');
    await tap('[data-adjust="-1"]');
    const budget = await page.locator('.map-plan h4').innerText();
    await shot('map');
    await tap('.check-driveway');
    await page.locator('.driveway-work').waitFor();
    await page.waitForTimeout(500);
    const before = await save();
    const revise = async changed => {
      await page.keyboard.press('Backspace');
      assert.deepEqual(JSON.parse(await save()),JSON.parse(before));
      assert.ok(await page.locator('.driveway-count').isVisible());
      await page.keyboard.press('Control+y');
      assert.deepEqual(JSON.parse(await save()),changed);
      assert.equal(await page.locator('.driveway-count').count(),0);
    };
    await shot('yard');
    if (touch && !scenario) {
      // The crossed log in the actual day view opens the same tool on that object.
      await page.touchscreen.tap(124,173);
      await page.locator('.clear-driveway[data-type=log]').waitFor();
      await tap('.clear-cancel');
      assert.equal(await save(),before);
    }
    await tap('.driveway-work');
    if (scenario) {
      await page.locator('.clear-driveway[data-type=log]').waitFor();
      await check('before');
      assert.match(budget,/2\s*\/\s*3/);
      if (scenario==='late') {
        await tap('[data-spot=A]');
        assert.match(await page.locator('.clear-bill').innerText(),/−45 min/);
        assert.match(await page.locator('.clear-trip').innerText(),/2 → 1 fouille/);
      } else {
        assert.match(await page.locator('.clear-bill').innerText(),/short on supplies/i);
        assert.equal(await page.locator('[data-spot]').count(),1);
        await tap('[data-spot=remove]');
      }
      await check('after');
      assert.equal(await save(),before);
      await tap('.clear-accept');
      const changed = JSON.parse(await save());
      assert.equal(changed.hoursLeft,scenario==='late'?1.75:2.5);
      assert.equal(wagonPlan(changed).impacts.length,0);
      assert.equal(changed.yard.devices.length,run.yard.devices.length-Number(scenario==='short'));
      await revise(changed);
      await tap('.driveway-work');
      await page.locator('.pin.sel[data-pin=garage]').waitFor();
      await page.waitForTimeout(500);
      await shot('back');
      const result = await page.locator('.map-plan h4').innerText();
      if(scenario==='late') assert.match(result,/1\s*\/\s*1/);
      else assert.equal(result,budget);
      console.log(scenario,'old log, price, budget and route OK');
      return;
    }
    await page.locator('.clear-driveway[data-type=spikes]').waitFor();
    await check('before');
    const slider = page.locator('.clear-slider');
    const scrub = async value => slider.evaluate((node,v)=>{
      node.value = v;
      node.dispatchEvent(new Event('input',{bubbles:true}));
    }, value);
    assert.equal(await page.locator('.clear-marks i').count(),2);
    await tap('.clear-play');
    await page.waitForFunction(()=>document.querySelector('.clear-slider').valueAsNumber>100);
    await tap('.clear-play');
    assert.equal(await page.locator('.clear-play').getAttribute('aria-pressed'),'false');
    await scrub(220);
    assert.match(await page.locator('.clear-bill').innerText(),/rondin|log/i);
    await shot('crash');
    await scrub(680);
    assert.match(await page.locator('.clear-bill').innerText(),/klaxon|horn/i);
    await shot('shift');
    await slider.focus();
    await press('Home');
    assert.equal(await slider.inputValue(),'0');
    assert.equal(await save(),before);
    await tap('[data-step="1"]');
    await tap('[data-spot=remove]');
    await shot('remove');
    await tap('[data-step="1"]');
    await tap('[data-spot=A]');
    await shot('horn');
    await tap('.clear-compare');
    assert.equal(await page.locator('.clear-accept').isDisabled(),true);
    if(touch) await tap('.clear-cancel'); else await press('Escape');
    assert.equal(await save(),before);
    await tap('.driveway-work');
    // Tap the A marker in the yard itself at 390×844, or use its shortcut.
    if(touch) await page.touchscreen.tap(176,364); else await press('a');
    await page.locator('.clear-driveway[data-view=after]').waitFor();
    await check('after');
    assert.equal(await page.locator('.clear-marks i').count(),0);
    await scrub(420);
    await shot('turn');
    await tap('.clear-play');
    await page.waitForFunction(()=>document.querySelector('.clear-slider').valueAsNumber===1000);
    await shot('finish');
    assert.equal(await save(),before);
    assert.match(await page.locator('.clear-summary').innerText(),/passage libre|driveway clear/i);
    await tap('.clear-accept');
    await page.locator('.clear-driveway').waitFor({state:'detached'});
    const changed = JSON.parse(await save());
    assert.equal(changed.hoursLeft,run.hoursLeft);
    assert.deepEqual(changed.inventory,run.inventory);
    assert.equal(wagonPlan(changed).impacts.length,0);
    assert.equal(wagonPlan(changed).route,'forward');
    await revise(changed);
    await page.waitForTimeout(550);
    await shot('free');
    await tap('.driveway-work');
    await page.locator('.pin.sel[data-pin=garage]').waitFor();
    await page.waitForTimeout(500);
    await shot('back');
    assert.equal(await page.locator('.map-plan h4').innerText(),budget);
    await tap('.map-actions .btn-primary');
    await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).where==='garage',saveKey);
    const away=JSON.parse(await save());
    assert.deepEqual(away.yard.devices,changed.yard.devices);
    assert.ok(away.outing.yardMinutes>0);
    console.log(lang,sizes.length,'layouts, compare, cancel, clear, trip budget and safe departure OK');
  } finally { await page.close(); }
}

try {
  if(cases.includes('touch')) await tour('fr',true);
  if(cases.includes('mouse')) await tour('en',false);
  if(cases.includes('late')) await tour('fr',true,'late');
  if(cases.includes('short')) await tour('en',true,'short');
  assert.deepEqual(errors,[]);
} finally { await browser.close(); await server?.close(); }
