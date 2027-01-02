// Run real inputs from the second morning. node --import tsx tools/orchard-play-check.mjs dev [captures] [branches] [--demo]
// Pass a production preview URL or an unpacked game directory in place of dev.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer, preview } from 'vite';
import { launch } from './browser.mjs';
import { newCampaign, settleOrchard, clockLabel } from '../src/core/game.ts';
import { ORCHARD } from '../src/core/orchard.ts';
import cels from '../src/render/orchard-cels.json' with { type: 'json' };
import fight from '../src/render/orchard-fight.json' with { type: 'json' };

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
// Its jaws on the guard cel, and the square of its bent body that they are painted on: where that one starts in its sheet and on the cel.
const jaws=[251,296], square=(()=>{
  const [sx,sy,,,left,top]=fight.pieces.trunk,[x,y]=[[jaws[0],left],[jaws[1],top]].map(([at,from])=>Math.floor((at-from)/fight.cell)*fight.cell);
  return {sx:sx+x,sy:sy+y,x:jaws[0]-left-x,y:jaws[1]-top-y};
})();
async function play(branch) {
  const replay=branch==='replay', safe=branch==='spared'||replay;
  const lang=branch==='bled'||branch==='throat'||replay?'en':'fr';
  const home=lang==='fr'?[1366,768]:[1920,1080];
  const [width,height]=home;
  const page=await browser.newPage({viewport:{width,height},reducedMotion:lang==='fr'?'reduce':'no-preference'});
  page.setDefaultTimeout(18000);
  page.on('pageerror',e=>errors.push(String(e)));
  const initial=replay?newCampaign(122):morning;
  await page.addInitScript(({initial,morning,lang,replay,bound,square})=>{
    // The branch at the door should never reappear over the pole, tree or fence.
    const draw=CanvasRenderingContext2D.prototype.drawImage;
    window.branchDraws=0;
    // Drawn from the page's own images, which have a name: a decoded bitmap has none.
    window.createImageBitmap=undefined;
    // Where the rabbit that runs off stands, the jaws of the one that leaps then hangs on his arm, and the top of what he
    // takes, in stage pixels, each time they are drawn.
    window.seen={run:[],jaws:[],orchard_items_saw:[],orchard_items_rope:[]};
    const stage=(ctx,x,y)=>{
      const p=ctx.getTransform().transformPoint({x,y});
      return {x:p.x*1280/ctx.canvas.width,y:p.y*720/ctx.canvas.height};
    };
    CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
      // The bough over the lens is taken apart before it moves: what is cut out of it goes by its name.
      const name=image.src?.split('/').pop().replace('.webp','')??image.dataset?.art;
      if(name==='orchard_fg_branch') window.branchDraws++;
      if(name==='orchard_cels_bound'){
        const [,,,,x,y,w,h]=args;
        window.seen.run.push({...stage(this,x+w*bound.footX/bound.cellW,y+h*bound.footY/bound.cellH),alpha:this.globalAlpha,badge:!!document.querySelector('.qte-splice')});
      }else if(name==='orchard_cels_leap'||name==='orchard_cels_guard'&&args[0]>0){
        const [,,,,x,y,w,h]=args,hung=name==='orchard_cels_guard';
        window.seen.jaws.push({...stage(this,x+w*(hung?251/527:.564),y+h*(hung?296/640:.474)),hung,at:performance.now()});
      }else if(name==='orchard_fight'&&args[0]===square.sx&&args[1]===square.sy){
        window.seen.jaws.push({...stage(this,square.x,square.y),hung:true,at:performance.now()});
      }else if(window.seen[name]){
        const [x,y,w,h]=args;
        window.seen[name].push(Math.min(...[[x,y],[x+w,y],[x,y+h],[x+w,y+h]].map(p=>stage(this,...p).y)));
      }
      return draw.call(this,image,...args);
    };
    // Every line he says and every size of the legend, for as long as they are on screen.
    window.foot={lines:{},sizes:{},bad:[]};
    const watch=()=>{
      requestAnimationFrame(watch);
      const film=document.querySelector('.orchard-scene'),said=document.querySelector('#subtitle.on');
      if(!film)return;
      const keys=[...film.querySelectorAll('.qte-tell')];
      if(keys.length)window.foot.sizes[getComputedStyle(keys[0]).fontSize]=keys.length;
      const line=said?.getBoundingClientRect(),shot=document.querySelector('#stage').getBoundingClientRect();
      if(!line?.width)return;
      const text=said.textContent,picture=shot.bottom-shot.height*54/720;
      window.foot.lines[text]=true;
      if(line.top<picture-1||line.bottom>shot.bottom+1||line.left<shot.left||line.right>shot.right)window.foot.bad.push(text+' is out of the foot at '+[innerWidth,innerHeight]+': '+[line.left,line.top,line.right,line.bottom].map(Math.round)+' in '+[shot.left,picture,shot.right,shot.bottom].map(Math.round));
      for(const key of keys)for(const el of key.children)if(el.getBoundingClientRect().top<line.bottom-2)window.foot.bad.push(text+' is on the keys, '+keys.length+' of them on '+new Set(keys.map(one=>Math.round(one.getBoundingClientRect().top))).size+' rows');
    };
    requestAnimationFrame(watch);
    const data={warned:'1',coach:'1',sound:'off',lang,'save.v1':JSON.stringify(initial)};
    if(replay) Object.assign(data,{'replay.v1.orchard':JSON.stringify(morning),endings:JSON.stringify(['orchard.spared'])});
    for(const [k,v] of Object.entries(data)) localStorage.setItem('putrid-swarm.'+k,v);
  },{initial,morning,lang,replay,bound:cels.bound,square});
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
        // Four things to do at once hold on one row, inside the picture's foot.
        const foot=box(document.querySelector('#stage')).bottom;
        for(const key of document.querySelectorAll('.qte-tell'))if(key.offsetWidth&&box(key).bottom>foot+1)bad.push(key.textContent+' falls out of the foot');
        const look=document.querySelector('.chapter-look-dialog[open] canvas');
        if(look&&Math.abs(look.clientWidth/look.clientHeight-look.width/look.height)>.01)bad.push('empty bands beside the detail');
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
  // What he closes his fist on leaves with it, down to the foot of the picture: it is not gone from its place in one frame.
  const takeAway=async what=>{
    await click('.qte-take_'+what);
    await page.waitForTimeout(700);
    const tops=(await page.evaluate(()=>window.seen))['orchard_items_'+what];
    assert.ok(Math.max(...tops)>520,'the '+what+' vanished in his fist, last seen at '+Math.round(Math.max(...tops)));
  };
  // An extended hold on the walk-in button must not start a second approach.
  await hold('walk_in','.qte-approach',safe?2150:0);
  const atPole=await branchDraws();
  if(safe){
    await see('.qte-clap');
    await check('clap');
    await click('.qte-clap');
    await hold('splice');
    if(replay){
      // Off through the grass and into the mist: whole until the tree line, and never under the next key to press.
      const run=(await page.evaluate(()=>window.seen)).run;
      assert.ok(run.length>8,'the rabbit was not seen to run off');
      for(const step of run){
        assert.ok(step.alpha>.99||step.y<190,'the rabbit dissolves on the lawn at '+JSON.stringify(step));
        assert.ok(!step.badge||step.y<296,'the key to press is on the rabbit at '+JSON.stringify(step));
      }
      assert.ok(Math.min(...run.map(step=>step.y))<150,'the rabbit never reached the trees');
    }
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
      if(branch==='bled'){
        // Guarded as early as can be, from its first leap: its teeth are at the sleeve when it is next seen hanging there.
        const {jaws}=await page.evaluate(()=>window.seen),hung=jaws.findIndex(j=>j.hung),[leapt,held]=jaws.slice(hung-1);
        const jump=Math.round(Math.hypot(held.x-leapt.x,held.y-leapt.y)),gap=Math.round(held.at-leapt.at);
        if(gap>60)console.log('the bite was not measured: '+gap+' ms between two pictures');
        else assert.ok(jump<130,'the rabbit jumps '+jump+' px onto his arm in '+gap+' ms');
      }
      if(branch==='maimed'||branch==='bled'){
        await hold('go_left','.qte-take_saw');
        await takeAway('saw');
        await see('.orchard-meter.unsafe');
        await click('.qte-kneel');
        await see('.qte-stand');
        await shot('warning');
        if(branch==='maimed'){
          await click('.qte-stand');
          await hold('go_right','.qte-go_left',400);
          await hold('go_right','.qte-take_rope');
          await takeAway('rope');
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
    // The light of what the stage shows.
    const light=()=>page.evaluate(()=>{
      const canvas=document.querySelector('#game'),d=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      let sum=0;
      for(let i=0;i<d.length;i+=40)sum+=d[i]+d[i+1]+d[i+2];
      return sum;
    });
    // A busy machine lays the shade late, and lifts it late: what counts is what it comes to, not where it is at a given instant.
    const comesTo=async wanted=>{
      for(const late=Date.now()+8000;;await page.waitForTimeout(200)){
        const now=await light();
        if(wanted(now)||Date.now()>late)return now;
      }
    };
    let last=0;
    const under=await comesTo(now=>{const laid=Math.abs(now/last-1)<.01;last=now;return laid;});
    await click('.chapter-revisit summary');
    await see('.chapter-revisit[open]');
    assert.equal(await page.locator('.orchard-card .btn:visible').count(),0);
    const lifted=now=>now>under*1.3, back=now=>Math.abs(now/under-1)<.08;
    assert.ok(lifted(await comesTo(lifted)),'the picture asked for stays in the dark of the report');
    await shot('revisit');
    await click('.chapter-revisit summary');
    assert.ok(back(await comesTo(back)),'the report comes back without its shade');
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
  const foot=await page.evaluate(()=>window.foot);
  assert.deepEqual([...new Set(foot.bad)],[],'his lines hide neither the picture nor the keys');
  assert.ok(Object.keys(foot.lines).length>1,'no line was seen');
  assert.equal(Object.keys(foot.sizes).length,1,'the legend changes size: '+JSON.stringify(foot.sizes));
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
