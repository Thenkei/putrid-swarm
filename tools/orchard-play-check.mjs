// Run real inputs from the second morning. node --import tsx tools/orchard-play-check.mjs dev [captures] [branches] [--demo]
// Pass a production preview URL or an unpacked game directory in place of dev.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { launch } from './browser.mjs';
import { newCampaign, settleOrchard, clockLabel } from '../src/core/game.ts';
import { ORCHARD } from '../src/core/orchard.ts';

const [path, dir, branches='spared,maimed,throat,turned,bled,replay'] = process.argv.slice(2);
const demo = process.argv.includes('--demo');
if (dir) await mkdir(dir,{recursive:true});
const host = '127.0.0.1';
const server = !path || path === 'dev' ? await createServer({server:{host,port:4978,hmr:false,open:false}})
  : path.startsWith('http') ? null : await preview({build:{outDir:resolve(path)},preview:{host,port:0}});
if (server?.listen) await server.listen();
const url = server?.resolvedUrls.local[0] ?? path;
const browser = await launch();
const errors = [];
const morning = {...newCampaign(83),day:2,phase:'morning',orchard:'cut'};
const layouts = [[1280,720],[1366,768],[1920,1080]];
async function play(branch) {
  const replay=branch==='replay', safe=branch==='spared'||replay;
  const lang=branch==='bled'||branch==='throat'||replay?'en':'fr';
  const home=lang==='fr'?[1366,768]:[1920,1080];
  const [width,height]=home;
  const page=await browser.newPage({viewport:{width,height},reducedMotion:lang==='fr'?'reduce':'no-preference'});
  page.setDefaultTimeout(18000);
  page.on('pageerror',e=>errors.push(String(e)));
  const initial=replay?newCampaign(122):morning;
  await page.addInitScript(({initial,morning,lang,replay})=>{
    // The branch at the door should never reappear over the pole, tree or fence.
    const draw=CanvasRenderingContext2D.prototype.drawImage;
    window.branchDraws=0;
    CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
      if(image.src?.endsWith('/orchard_fg_branch.webp')) window.branchDraws++;
      return draw.call(this,image,...args);
    };
    const data={warned:'1',coach:'1',sound:'off',lang,'save.v1':JSON.stringify(initial)};
    if(replay) Object.assign(data,{'replay.v1.orchard':JSON.stringify(morning),endings:JSON.stringify(['orchard.spared'])});
    for(const [k,v] of Object.entries(data)) localStorage.setItem('putrid-swarm.'+k,v);
  },{initial,morning,lang,replay});
  const save=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('putrid-swarm.save.v1')));
  const click=q=>page.locator(q).click();
  const shot=async label=>{if(dir) await page.screenshot({path:dir+'/'+branch+'-'+label+'.png'})};
  const see=q=>page.locator(q).waitFor();
  const resize=async ([width,height])=>{
    await page.setViewportSize({width,height});
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  };
  const hold=async (id,to,linger=0)=>{
    const el=page.locator('.qte-'+id);
    await el.waitFor();
    const code=id==='go_left'?'ArrowLeft':id==='go_right'?'ArrowRight':id==='splice'||id==='tie'?'Space':'ArrowUp';
    // A held arrow keeps walking. A held button stops at the named destination.
    if(linger) {
      await el.hover();
      await page.mouse.down();
    } else await page.keyboard.down(code);
    try {
      if(to) await see(to);
      else await el.waitFor({state:'detached'});
      if(linger) await page.waitForTimeout(linger);
    } finally {
      if(linger) await page.mouse.up();
      else await page.keyboard.up(code);
    }
  };
  const check=async label=>{
    for(const size of layouts) {
      await resize(size);
      const issues=await page.evaluate(()=>{
        const box=el=>el.getBoundingClientRect();
        const bad=[];
        const controls=document.querySelector('.orchard-card')?'.orchard-card .btn,.chapter-revisit summary':
          document.querySelector('.pause')?'.pause button':document.querySelector('.chapter-look-dialog[open]')?
          '.chapter-look-dialog[open] button':'.orchard-pause,.qte,.chapter-point,.replay-exit';
        const buttons=[...document.querySelectorAll(controls)].filter(el=>el.offsetWidth);
        for(const el of buttons) {
          const b=box(el),name=el.className || el.textContent;
          if(b.x<-.5||b.right>innerWidth+.5||b.y<-.5||b.bottom>innerHeight+.5)bad.push(name+' outside screen');
          if(b.width<24||b.height<24) bad.push(name+' small '+b.width+'x'+b.height);
          if(!el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)))bad.push(name+' covered');
          if(el.classList.contains('chapter-point')) {
            // The + sits beside the clue, intentionally outside the button.
            const pin=getComputedStyle(el,'::before');
            const x=b.left+(parseFloat(pin.left)+parseFloat(pin.width)/2)*b.width/el.offsetWidth;
            if(!el.contains(document.elementFromPoint(x,b.top+b.height/2)))bad.push(name+' marker unreachable');
          } else if(el.scrollWidth>el.clientWidth+1 || el.scrollHeight>el.clientHeight+1)bad.push(name+' overflows');
        }
        const meter=document.querySelector('.orchard-meter.on');
        if(meter)for(const el of buttons) {
          const a=box(meter),b=box(el);
          if(a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top)bad.push(el.className+' on timer');
        }
        return bad;
      });
      if(issues.length){errors.push([branch,label,size,issues]);await shot('issue-'+label+size[0]);}
      if(size[0]===480||size[0]===390||(label==='report' && size[0]===320))await shot(label+size[0]);
    }
    await resize(home);
  };
  await page.goto(url);
  if(replay){
    await click('.crt-endings');
    await click('li.seen .issue');
    await click('[data-replay=orchard]');
    await see('.replay-exit');
  }else{
    await click('[data-menu-item=continue]');
    await click('.report .actions button');
  }
  await see('.qte-walk_in');
  await page.waitForTimeout(380);
  await shot('opening');
  const branchDraws=()=>page.evaluate(()=>window.branchDraws);
  assert.ok(await branchDraws()>0,'missing branch in the opening shot');
  if(safe){
    await check('opening');
    for(let i=0;i<2;++i){
      await click('.chapter-point:nth-child('+(i+1)+')');
      await see('.chapter-look-dialog[open]');
      await check(i?'camera':'ears');
      await click('.chapter-look-dialog[open] > button');
    }
    if(!replay)assert.equal(Object.keys((await save()).chapterPrints).length,2);
  }
  // An extended hold on the walk-in button must not start a second approach.
  await hold('walk_in','.qte-approach',safe?2150:0);
  const atPole=await branchDraws();
  if(safe){
    await see('.qte-clap');
    await check('clap');
    await click('.qte-clap');
    await hold('splice');
  }else{
    await hold('approach');
    await see('.qte-guard');
    if(branch!=='throat'){
      await page.keyboard.press('Space');
      await see('.qte-tug');
      for(let i=0;i<ORCHARD.tugs;i++){
        await page.keyboard.press('Space');
        await page.waitForTimeout(85);
      }
      await see('.qte-go_right');
      if(branch==='maimed'||branch==='bled'){
        await hold('go_left','.qte-take_saw');
        await click('.qte-take_saw');
        await see('.orchard-meter.unsafe');
        await click('.qte-kneel');
        await see('.qte-stand');
        await shot('warning');
        if(branch==='maimed'){
          await click('.qte-stand');
          await hold('go_right','.qte-go_left',400);
          await hold('go_right','.qte-take_rope');
          await click('.qte-take_rope');
          await see('.qte-tie');
          await check('rope');
          await click('.orchard-pause');
          await see('.pause');
          const seconds=()=>page.locator('.orchard-meter time').textContent();
          const before=await seconds();
          await check('pause');
          await page.waitForTimeout(1100);
          assert.equal(await seconds(),before);
          await click('.pause .btn-primary');
          assert.equal(await page.locator('.orchard-pause:focus').count(),0,'Space must still tie the rope after resuming');
          await hold('tie','.orchard-meter.tied');
          assert.ok(parseInt(await seconds())>parseInt(before));
          await shot('tied');
          await click('.qte-kneel');
        }
        for(let i=1;i<=ORCHARD.sawStrokes;i++){
          await click('.qte-saw');
          if(i===2)assert.equal(await page.locator('.qte-stand').count(),0);
          if(i===6){await see('[data-count="6/14"]');await shot('strokes');}
        }
      }
    }
  }
  const outcome=safe?'spared':branch;
  const expected=settleOrchard(morning,outcome).value;
  if(safe||branch==='maimed'){
    await see('.orchard-card');
    assert.equal(await branchDraws(),atPole,'the branch followed the camera');
    await shot('report');
    assert.ok((await page.locator('.orchard-hour').innerText()).includes(clockLabel(expected.hoursLeft)));
    const primary = await page.locator('.orchard-card .btn').textContent();
    assert.match(primary,replay ? /menu/i : demo ? /journal|paper/i : /3/);
    await check('report');
    await click('.chapter-revisit summary');
    await see('.chapter-revisit[open]');
    assert.equal(await page.locator('.orchard-card .btn:visible').count(),0);
    await shot('revisit');
    await click('.chapter-revisit summary');
    await click('.orchard-card .btn');
    await see(replay?'[data-menu-item=continue]':demo?'.demo-end':'.yard-frame');
  }else{
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).phase==='lost',null,{timeout:110000});
    const retry=page.getByRole('button',{name:lang==='fr'?'Retourner au verger':/orchard/i});
    await retry.waitFor();
    await page.waitForTimeout(1700);
    await shot('lost');
    assert.equal((await save()).fate,branch);
    assert.equal(await branchDraws(),atPole,'the branch followed the camera');
    await retry.click();
    await see('.qte-walk_in');
    assert.equal((await save()).orchard,'cut');
  }
  const end=await save();
  if(replay)assert.deepEqual(end,initial);
  else if(expected.phase==='day') {
    for(const k of ['day','phase','orchard','hoursLeft'])assert.equal(end[k],expected[k]);
  }
  if(!replay){
    const paths=await page.evaluate(()=>JSON.parse(localStorage.getItem('putrid-swarm.endings')));
    assert.ok(paths.includes('orchard.'+outcome));
  }
  await page.close();
  console.log(branch,lang,'keyboard and mouse','OK');
}
try{
  for(const branch of branches.split(','))await play(branch);
  assert.deepEqual(errors,[]);
}finally{await browser.close();await server?.close()}
