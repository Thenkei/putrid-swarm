// node --import tsx tools/shutter-check.mjs [dev | URL | demo game dir] [screenshots]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { launch } from './browser.mjs';
import { pickUp } from './dawn-things.mjs';
import { newGame } from '../src/core/game.ts';
import { NightSim } from '../src/core/night.ts';
import { hearTip } from '../src/core/roadside.ts';

const [path, dir] = process.argv.slice(2);
if (dir) await mkdir(dir, {recursive:true});
const dev = !path || path === 'dev';
const demo = !dev && !path.startsWith('http');
const host = '127.0.0.1';
const server = dev ? await createServer({server:{host,port:4959,hmr:false,open:false}})
  : demo ? await preview({build:{outDir:resolve(path)},preview:{host,port:0}}) : null;
if (dev) await server.listen();
const url = server ? server.resolvedUrls.local[0] : path;
const browser = await launch();
const errors = [];
const key = 'putrid-swarm.save.v1';
const start = {...newGame(33), day:4, hoursLeft:12};

async function run(lang, touch) {
  const size = touch ? [390,844] : [1280,720];
  const screens = !dev ? [size] : touch
    ? [[320,568],[360,640],[768,1024],[480,320],[568,320],[844,390],size]
    : [[640,360],[1920,1080],size];
  const page = await browser.newPage({viewport:{width:size[0],height:size[1]},hasTouch:touch,isMobile:touch,
    reducedMotion:touch?'reduce':'no-preference'});
  page.setDefaultTimeout(14000);
  page.on('pageerror', e => errors.push(e.message));
  const read = () => page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  const act = q => touch ? page.locator(q).tap() : page.locator(q).click();
  const shot = async label => { if(dir) await page.screenshot({path:dir+'/'+lang+page.viewportSize().width+'-'+label+'.png'}) };
  const layouts = async label => {
    for(const [width,height] of screens) {
      await page.setViewportSize({width,height});
      await page.waitForTimeout(touch?140:400);
      const issues = await page.evaluate(()=>{
        const issues=[];
        if(document.querySelector('#subtitle.on')) issues.push('a line from another scene');
        for(const n of document.querySelectorAll('.shutter-desk,.shutter-desk button,.shutter-slip,.shutter-inspect')) {
          const b=n.getBoundingClientRect();
          if(b.x < -1 || b.y < -1 || b.right > innerWidth+1 || b.bottom > innerHeight+1
             || n.scrollWidth > n.clientWidth+1 || n.scrollHeight > n.clientHeight+1)
            issues.push([n.className,n.scrollWidth-n.clientWidth,n.scrollHeight-n.clientHeight,Math.round(b.bottom)]);
          if(n.matches('button:enabled') && (b.height<43 || !n.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))))
            issues.push(n.className+' blocked');
        }
        const img=document.querySelector('.shutter-window img');
        if(img) {
          const b=img.getBoundingClientRect(), frame=img.parentNode.getBoundingClientRect();
          const home=document.querySelector('.shutter').dataset.side==='in';
          const row=home?0:.5;
          if(b.y+b.height*row>frame.top+1 || b.y+b.height*(row+.5)<frame.bottom-1 || b.left>frame.left+1 || b.right<frame.right-1)
            issues.push('edge visible');
          for(const [x,y] of home?[[.42,.8],[.555,.8]]:[[.37,.84],[.48,.84]]) {
            const px=b.left+b.width*x, py=b.top+b.height*(row+y/2);
            if(px<frame.left || px>frame.right || py>frame.bottom || py<frame.top || !img.parentNode.contains(document.elementFromPoint(px,py)))
              issues.push('clue clipped at '+x);
          }
          const life=document.querySelector('.shutter-life')?.getBoundingClientRect();
          if(life && Math.max(Math.abs(life.x-b.x),Math.abs(life.y-b.y),Math.abs(life.width-b.width))>.5) issues.push('what moves is beside the painting');
        }
        return issues;
      });
      if(issues.length) errors.push({label,lang,width,issues});
      await shot(label);
    }
  };
  const resume = async s => {
    if(s) await page.evaluate(({key,s})=>localStorage.setItem(key,JSON.stringify(s)),{key,s});
    await page.reload();
    if(touch) await act('.gate button');
    await act('[data-menu-item=continue]');
  };
  const shutter = async side => {
    await page.locator('.shutter[data-side='+side+']').waitFor();
    await page.locator('.shutter-window img').evaluate(img=>img.decode());
    assert.equal(await page.locator('.shutter-life canvas').count(),touch?0:1,'it lives, except for somebody who asked for less motion');
    await page.waitForTimeout(400);
  };
  const drive = async (id,plan=false)=>{
    await act('.take-car');
    await act('[data-pin='+id+']');
    if(plan) for(let i=0;i<(id==='shed'?4:5);i++) await act('[data-adjust="-1"]');
    await act('.map-actions .btn-primary');
    await act('.travel-skip');
  };
  try {
    await page.addInitScript(lang=>{
      for(const [k,v] of Object.entries({warned:'1',sound:'off',coach:'1',lang}))localStorage.setItem('putrid-swarm.'+k,v);
    },lang);
    await page.goto(url);
    // The mower's tour fits. The carrier's suggestion would miss that deadline.
    await resume({...start,day:2,hoursLeft:8});
    await drive('shed',true);
    await act('.road-choices button:first-child');
    await page.locator('[data-destination=shed]').waitFor();
    await page.waitForTimeout(430);
    assert.match(await page.locator('[data-destination=shed]').innerText(),/11:15.*1.*12:15/s);
    assert.match(await page.locator('.road-late[data-destination=grocery]').innerText(),/11:45.*12:30.*12:15/s);
    await shot('mail');
    await act('[data-destination=grocery]');
    // A couple and their little boy are coming out of it that day.
    await act('.greeting .btn-primary');
    await page.locator('.loc-leave button').waitFor();
    const switched = await read();
    assert.equal(switched.where,'grocery');
    assert.equal(switched.hoursLeft,7.25);
    assert.equal(switched.outing.yardMinutes,405);
    assert.equal(switched.flags['road:mail'],1);
    console.log(lang,'OK mail detour, late warning, retained target');
    if (demo) return;

    await resume(start);
    await drive('hardware',true);
    await act('.road-choices button:first-child');
    await page.locator('[data-destination=garage]').waitFor();
    assert.match(await page.locator('[data-destination=garage]').innerText(),/07:30.*2.*09:00/s);
    assert.match(await page.locator('[data-destination=hardware]').innerText(),/07:45.*1.*09:00/s);
    await page.waitForTimeout(430);
    await shot('fork');
    await act('[data-destination=hardware]');
    await act('.crossing-route[data-route=garage]');
    await shutter('in');
    const before = await read();
    assert.equal(before.where,'garage');
    assert.equal(before.hoursLeft,11.5);
    assert.equal(before.flags['road:crossing'],1);
    assert.equal(before.outing.yardMinutes,600);
    assert.equal(before.outing.shutter.visit,1);
    await layouts('truck');
    await act('.shutter-window');
    await page.waitForTimeout(400);
    await layouts('boots');
    assert.deepEqual(await read(),before);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.shutter-window').getAttribute('aria-pressed'),'false');
    await resume();
    await shutter('in');
    assert.deepEqual(await read(),before);
    await act('.shutter-horn');
    await page.locator('.shutter-slip').waitFor();
    await page.waitForTimeout(400);
    const gift=await read();
    assert.deepEqual(gift.outing.shutter,before.outing.shutter);
    assert.equal(gift.outing.trunk.battery,before.outing.trunk.battery+1);
    assert.deepEqual(gift.inventory,before.inventory);
    assert.equal(gift.hoursLeft,before.hoursLeft);
    assert.equal(gift.locations.garage.visits,1);
    assert.equal(gift.rng,before.rng);
    await layouts('slip');
    await resume();
    await page.locator('.shutter-slip').waitFor();
    assert.equal(await page.locator('.shutter-horn').count(),0);
    assert.deepEqual(await read(),gift);
    await act('.shutter-enter');
    await page.locator('.mechanic-visit[open]').waitFor();
    assert.equal((await read()).outing.shutter,undefined);
    await page.keyboard.press('Escape');
    await page.locator('.loc-leave button').waitFor();
    await resume();
    await page.locator('.loc-leave button').waitFor();
    assert.equal(await page.locator('.shutter').count(),0);
    assert.equal((await read()).outing.trunk.battery,gift.outing.trunk.battery);
    const report=new NightSim(4,start.yard,start.seed).report();
    await resume({...start,phase:'morning',hoursLeft:0,shed:'waiting',flags:gift.flags,
      lastNight:{...report,survived:true,mechanicStoppedAt:'portail'}});
    await pickUp(page,page.locator('.mechanic-invoice'));
    const rows=await page.locator('.mechanic-invoice tbody tr').allInnerTexts();
    assert.equal(rows.filter(row=>/Batterie du Campeur\s+1|Camper’s battery\s+1/.test(row)).length,1);
    await page.waitForTimeout(380);
    await shot('bill');

    // With no herd, following the camper straight to the garage reaches the same door.
    await resume({...start,hoursLeft:5.5});
    await drive('hardware');
    await act('.road-choices button:nth-child(2)');
    await act('[data-destination=garage]');
    await shutter('out');
    assert.equal((await read()).hoursLeft,5);
    await layouts('empty');
    await act('.shutter-window');
    await page.waitForTimeout(400);
    await layouts('fingers');
    await act('.shutter-walk');
    await page.locator('.loc-leave button').waitFor();
    const walked=await read();
    assert.equal(walked.outing.shutter,undefined);
    assert.equal(walked.phase,'day');
    assert.equal(walked.flags['road:battery'],undefined);
    await resume();
    await page.locator('.loc-leave button').waitFor();

    // On a later visit there is no second camper. The horn remains the player's call.
    await resume(hearTip({...start,hoursLeft:5.5},'camper'));
    await drive('garage');
    await shutter('out');
    await act('.shutter-horn');
    await page.locator('.end-actions').waitFor();
    assert.equal((await read()).fate,'horn');
    assert.equal((await read()).outing,null);
    await shot('horn');

    // His moped is gone and he has said so: the second click of a double click must not say his next answer over the first.
    await resume(hearTip({...start,flags:{'epic.moped':1,'epic.mopedDay':2,'mechanic:mopedMissed':3}},'camper'));
    await drive('garage');
    await shutter('in');
    await act('.shutter-walk');
    await page.locator('.mechanic-visit[open]').waitFor();
    const ask = page.locator('.mechanic-visit .lived-choices button',{hasText:/la mob|the moped/});
    const answers = async () => (await read()).flags['mechanic:mopedAnswers'];
    await ask.dispatchEvent('click',{detail:1});
    await ask.dispatchEvent('click',{detail:2});
    assert.equal(await answers(),1);
    await ask.dispatchEvent('click',{detail:1});
    assert.equal(await answers(),2);
    console.log(lang,'OK',screens.length,'formats, target, herd to garage, save, zoom, gift, invoice, walk, late horn, one answer at a time');
  } catch(e) { await shot('error');console.log(JSON.stringify(errors));throw e; }
  finally {await page.close()}
}
try {
  await run('fr',true);
  await run('en',false);
  assert.deepEqual(errors,[]);
} finally { await browser.close(); if(server) await server.close(); }
