// node --import tsx tools/clear-driveway-check.mjs [dev | URL | extracted game] [screenshots] [cases]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { newCampaign } from '../src/core/game.ts';
import { build } from '../src/core/yard.ts';
import { wagonPlan } from '../src/core/driveway.ts';
import { launch } from './browser.mjs';

const [path = 'dev', dir, cases = 'mouse,multi,late,short'] = process.argv.slice(2);
if (dir) await mkdir(dir, { recursive: true });
const host = '127.0.0.1';
const server = path === 'dev' ? await createServer({ server: { host, port: 4969, hmr:false, open:false } })
  : path.startsWith('http') ? null : await preview({ build: { outDir: resolve(path) }, preview: { host, port: 0 } });
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];
const layouts = [[1024,768],[1280,720],[1366,768],[1920,1080]];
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

async function tour(lang,scenario = '') {
  const first = [1280,720];
  const sizes = layouts;
  const page = await browser.newPage({ locale:lang, reducedMotion:lang==='fr'?'reduce':'no-preference',
    viewport:{width:first[0],height:first[1]} });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', e=>{if(e.type()==='error') errors.push(e.text())});
  page.setDefaultTimeout(30000);
  const click = selector => page.locator(selector).click();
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
      if (bad.length || size[0]===1280) await shot(size[0]+'-'+label);
      if (bad.length) errors.push([lang,size,label,bad]);
    }
    await resize(first);
  };
  try {
    let run = newCampaign(51);
    const multi = scenario === 'multi';
    const oldLog = scenario === 'late' || scenario === 'short';
    if (oldLog) run.yard.devices = run.yard.devices.filter(d=>d.x!==14 || d.y!==11);
    if (multi) run.inventory.scrap = 20;
    const pieces = oldLog ? [['log',17,11]] : [['log',15,11],['horn',18,12],['spikes',17,15]];
    if (multi) pieces.push(['spikes',14,14]);
    for(const [type,x,y] of pieces) {
      if (multi && type==='spikes') run.day = 2;
      const result = build(run,type,x,y);
      if(!result.ok) throw Error(JSON.stringify(result.error));
      run = result.value;
    }
    if (scenario) run = { ...run, day:2, hoursLeft:2.5,
      inventory:scenario!=='late'?{...run.inventory,wood:0}:run.inventory };
    await page.addInitScript(({key,run,lang})=>{
      localStorage.setItem('putrid-swarm.warned','1');
      localStorage.setItem('putrid-swarm.sound','off');
      localStorage.setItem('putrid-swarm.lang',lang);
      localStorage.setItem(key,JSON.stringify(run));
    },{key:saveKey,run,lang});
    await page.goto(url);
    await click('[data-menu-item=continue]');
    const lost = lang==='fr' ? /Sans piège au retour · Grange/i : /No traps on return · Barn/i;
    const counter = page.locator('[data-door=grange] .cover');
    if (oldLog) {
      await press('t');
      await page.locator('.take-car').hover();
      await page.locator('.info-card.yard-plan').waitFor();
      assert.match(await page.locator('.info-card').innerText(),lost);
      assert.equal(await counter.getAttribute('data-next'),'0');
      await shot('hover');
      await page.mouse.move(640,350);
      assert.equal(await counter.getAttribute('data-next'),null);
    }
    await click('.take-car');
    await click('[data-pin=garage]');
    await click('[data-adjust="-1"]');
    const budget = await page.locator('.map-plan h4').innerText();
    if (oldLog) assert.match(await page.locator('.check-driveway').innerText(),lost);
    await shot('map');
    await click('.check-driveway');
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
    if (oldLog) assert.equal(await counter.getAttribute('data-next'),'0');
    await click('.driveway-work');
    if (oldLog) {
      assert.match(await page.locator('.clear-coverage').innerText(),/1 → 0/);
      await page.locator('.clear-driveway[data-type=log]').waitFor();
      await check('before');
      assert.match(budget,/2\s*\/\s*3/);
      if (scenario==='late') {
        await click('[data-spot=A]');
        assert.match(await page.locator('.clear-bill').innerText(),/−45 min/);
        assert.match(await page.locator('.clear-trip').innerText(),/2 → 1 fouille/);
      } else {
        assert.match(await page.locator('.clear-bill').innerText(),/short on supplies/i);
        assert.equal(await page.locator('[data-spot]').count(),1);
        await click('[data-spot=remove]');
      }
      await check('after');
      assert.equal(await save(),before);
      await click('.clear-accept');
      const changed = JSON.parse(await save());
      assert.equal(changed.hoursLeft,scenario==='late'?1.75:2.5);
      assert.equal(wagonPlan(changed).impacts.length,0);
      assert.equal(changed.yard.devices.length,run.yard.devices.length-Number(scenario==='short'));
      await revise(changed);
      await click('.driveway-work');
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
    await click('.clear-play');
    await page.waitForFunction(()=>document.querySelector('.clear-slider').valueAsNumber>100);
    await click('.clear-play');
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
    await click('[data-step="1"]');
    await click('[data-spot=remove]');
    await shot('remove');
    await click('[data-step="1"]');
    if (multi) {
      // The old log would need wood, but both sets of stakes can move for free.
      assert.equal(await page.locator('[data-spot=A]').count(),0);
      await press('ArrowRight');
    }
    await click('[data-spot=A]');
    await shot('horn');
    await click('.clear-compare');
    assert.equal(await page.locator('.clear-accept').isDisabled(),true);
    await press('Escape');
    assert.equal(await save(),before);
    await click('.driveway-work');
    if (multi) {
      assert.match(await page.locator('.clear-slots p').innerText(),/2 obstacles/);
      await press('a');
      assert.match(await page.locator('.clear-slots p').innerText(),/1 obstacle/);
      assert.equal(await page.locator('.clear-marks i').count(),2);
      assert.equal(await save(),before);
      await shot('partial');
      await click('.clear-accept');
      const partial = JSON.parse(await save());
      assert.equal(wagonPlan(partial).frontBlockers.length,1);
      assert.equal(wagonPlan(partial).impacts.length,2);
      assert.deepEqual(partial.inventory,run.inventory);
      assert.equal(partial.hoursLeft,run.hoursLeft);
      await click('.driveway-work');
      await page.locator('.clear-driveway[data-type=spikes]').waitFor();
      assert.match(await page.locator('.clear-slots p').innerText(),/1 obstacle/);
    }
    const last = await save();
    await press('a');
    await page.locator('.clear-driveway[data-view=after]').waitFor();
    await check('after');
    assert.equal(await page.locator('.clear-marks i').count(),0);
    await scrub(420);
    await shot('turn');
    await click('.clear-play');
    await page.waitForFunction(()=>document.querySelector('.clear-slider').valueAsNumber===1000);
    await shot('finish');
    assert.equal(await save(),last);
    assert.match(await page.locator('.clear-summary').innerText(),/passage libre|driveway clear/i);
    await click('.clear-accept');
    await page.locator('.clear-driveway').waitFor({state:'detached'});
    const changed = JSON.parse(await save());
    assert.equal(changed.hoursLeft,run.hoursLeft);
    assert.deepEqual(changed.inventory,run.inventory);
    assert.equal(wagonPlan(changed).impacts.length,0);
    assert.equal(wagonPlan(changed).route,'forward');
    if (multi) {
      await press('Control+z');
      assert.deepEqual(JSON.parse(await save()),JSON.parse(last));
      await press('Control+z');
      assert.deepEqual(JSON.parse(await save()),JSON.parse(before));
      await press('Control+y');
      await press('Control+y');
      assert.deepEqual(JSON.parse(await save()),changed);
    } else await revise(changed);
    await page.waitForTimeout(550);
    await shot('free');
    await click('.driveway-work');
    await page.locator('.pin.sel[data-pin=garage]').waitFor();
    await page.waitForTimeout(500);
    await shot('back');
    assert.equal(await page.locator('.map-plan h4').innerText(),budget);
    await click('.map-actions .btn-primary');
    if (multi) {
      await click('.travel-skip');
      await click('.road-choices button:last-child');
    }
    await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).where==='garage',saveKey);
    const away=JSON.parse(await save());
    assert.deepEqual(away.yard.devices,changed.yard.devices);
    assert.ok(away.outing.yardMinutes>0);
    console.log(lang,sizes.length,'layouts, compare, cancel, clear, trip budget and safe departure OK');
  } finally { await page.close(); }
}

try {
  if(cases.includes('mouse')) await tour('en');
  if(cases.includes('multi')) await tour('fr','multi');
  if(cases.includes('late')) await tour('fr','late');
  if(cases.includes('short')) await tour('en','short');
  assert.deepEqual(errors,[]);
} finally { await browser.close(); await server?.close(); }
