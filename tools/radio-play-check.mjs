// Run actual controls in an isolated profile. node --import tsx tools/radio-play-check.mjs dev [capture dir] [branches]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { newCampaign, clockLabel } from '../src/core/game.ts';
import { RADIO, QUIET_RADIO, SCRIPTS, aftermathOf, stockAfter } from '../src/core/radio.ts';
import { launch } from './browser.mjs';

const [path='dev', dir, chosen='off,guest,ham,planks,refuse,silence,replay'] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const server=path==='dev' ? await createServer({ server: { host:'127.0.0.1', port:4988, hmr:false, open:false } }) : null;
await server?.listen();
const url=server?.resolvedUrls.local[0] ?? path;
const browser=await launch();
const errors=[];
const layouts=[[320,568],[390,844],[480,320],[568,320],[740,360],[844,390],[768,1024],[1280,720]];

function checkLayout(){
  const controls=document.querySelector('.radio-card') ? '.radio-card .btn, .chapter-revisit summary'
    : document.querySelector('.pause') ? '.pause button' : document.querySelector('.chapter-look-dialog[open]') ?
      '.chapter-look-dialog[open] button' : '.orchard-pause, .qte, .chapter-point, .replay-exit, .radio-knob, .radio-trace';
  const issues=[];
  const home=document.querySelector('.radio-return .orchard-hour')?.getBoundingClientRect();
  if(home&&(home.width===0||home.top<0||home.bottom>innerHeight))issues.push('missing return time');
  const buttons=[...document.querySelectorAll(controls)].filter(el=>el.offsetWidth);
  for(const el of buttons){
    const box=el.getBoundingClientRect(), name=el.className || el.textContent;
    if(box.x<-.5||box.y<-.5||box.right>innerWidth+.5||box.bottom>innerHeight+.5)issues.push(name+' outside');
    if(box.width<43.9||box.height<43.9)issues.push(name+' small');
    if(!el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)))issues.push(name+' covered');
    if(el.scrollHeight>el.clientHeight+1||el.scrollWidth>el.clientWidth+1)issues.push(name+' overflow');
    const status=document.querySelector('.radio-status:not([hidden])')?.getBoundingClientRect();
    if(status && box.left<status.right && box.right>status.left && box.top<status.bottom && box.bottom>status.top)issues.push(name+' over dial info');
  }
  return issues;
}

async function play(branch) {
  const replay=branch==='replay', phone=!['off','ham','planks'].includes(branch);
  const lang=['planks','refuse','replay'].includes(branch)?'en':'fr';
  const home=phone?(branch==='refuse'?[480,320]:branch==='guest'?[320,568]:[390,844]):[1280,720];
  const [caller,choice]=({
    off:['camper_owes',0],guest:['camper_owes',2],ham:['ham',1],planks:['dealer_grudge',3],
    refuse:['camper_grudge',2],silence:['ham',0],replay:['dealer_owes',2],
  })[branch];
  const chosen=SCRIPTS[caller].options[choice-1];
  const outcome=chosen?.kind??(branch==='off'?'off':'silence');
  const call={caller,secret:caller!=='ham',at:.66,phase:.8,news:.27,baker:.4};
  const base=newCampaign(83);
  const morning={...base,day:RADIO.night,phase:'morning',orchard:branch==='guest'?'maimed':'spared',shed:'chained',
    inventory:{...base.inventory,battery:0,wood:1},radio:{...QUIET_RADIO,stage:'waiting',call}};
  const initial=replay?newCampaign(72):morning;
  const page=await browser.newPage({viewport:{width:home[0],height:home[1]},hasTouch:phone,isMobile:phone,reducedMotion:phone?'reduce':'no-preference'});
  page.setDefaultTimeout(25000);
  page.on('pageerror',e=>errors.push(String(e)));
  const cdp=await page.context().newCDPSession(page);
  await page.addInitScript(({initial,morning,lang,replay})=>{
    const data={warned:'1',coach:'1',sound:'off',lang,'save.v1':JSON.stringify(initial)};
    if(replay) Object.assign(data,{'replay.v1.radio':JSON.stringify(morning),endings:JSON.stringify(['radio.trusted'])});
    for (const [k,v] of Object.entries(data)) localStorage.setItem('putrid-swarm.'+k,v);
  },{initial,morning,lang,replay});
  const save=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('putrid-swarm.save.v1')));
  const tap=q=>phone?page.locator(q).tap():page.locator(q).click();
  const shot=async label=>{if(dir) await page.screenshot({path:dir+'/'+branch+'-'+label+'.png'})};
  const see=q=>page.locator(q).waitFor();
  const gone=q=>page.locator(q).waitFor({state:'detached'});
  const resize=async ([width,height])=>{
    await page.setViewportSize({width,height});
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  };
  const measure=async (label,all=true)=>{
    for(const size of all?layouts:[home]){
      if(all)await resize(size);
      const issues=await page.evaluate(checkLayout);
      if(issues.length)errors.push([branch,label,size,issues]);
      if(issues.length||!all||[390,480].includes(size[0]))await shot(label+size[0]);
    }
    if(all)await resize(home);
  };
  const touch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints});
  const centre=async q=>{
    const box=await page.locator(q).boundingBox();
    return {x:box.x+box.width/2,y:box.y+box.height/2};
  };
  const hold=async(id,next)=>{
    const q='.qte-'+id;
    const key=id==='lean'?'ArrowUp':'ArrowDown';
    if(phone)await touch('Start',await centre(q));
    else await page.keyboard.down(key);
    try { await see(next); }
    finally { if(phone)await touch('End'); else await page.keyboard.up(key); }
  };
  // Follow the painted peak, including during speech. Never write scene or simulation state.
  const follow=async(test,timeout=85000)=>{
    const limit=Date.now()+timeout;
    while(Date.now()<limit){
      const o=await page.evaluate(()=>{
        const root=document.querySelector('.radio');
        const rect=root.querySelector('.radio-trace').getBoundingClientRect();
        return {...root.dataset,x:rect.x,y:rect.y+rect.height/2,w:rect.width};
      });
      const offset=Number(o.peak);
      if(test(o))return;
      if(o.w && Math.abs(offset)>.004){
        if(phone){
          const x=o.x+o.w*Math.max(.06,Math.min(.94,.5+offset/.16));
          await page.touchscreen.tap(x,o.y);
        }else{
          const key=offset>0?'ArrowRight':'ArrowLeft';
          await page.keyboard.down(key);
          await page.waitForTimeout(Math.min(210,Math.max(20,Math.abs(offset)/RADIO.turnRate*770)));
          await page.keyboard.up(key);
        }
      }
      await page.waitForTimeout(80);
    }
    throw Error('Timed out following carrier');
  };
  const ready=o=>+o.voice>.76&&Math.abs(+o.peak)<.011;
  try{
    await page.goto(url);
    if(phone)await tap('.gate button');
    if(replay){
      await tap('.crt-endings'); await tap('li.seen .issue'); await tap('[data-replay=radio]'); await see('.replay-exit');
    }else{
      await tap('[data-menu-item=continue]'); await tap('.report .actions button');
    }
    await see('.qte-lean');
    if(branch==='guest'||replay){
      await measure('desk');
      for(let i=1;i<=2;++i){
        await tap('.chapter-point:nth-child('+i+')');
        await see('.chapter-look-dialog[open]');
        await measure('detail'+i);
        await tap('.chapter-look-dialog[open] > button');
      }
      if(!replay)assert.ok((await save()).chapterPrints.radio1);
    }
    await hold('lean','.qte-off');
    await measure('search',branch==='guest'||replay);
    if(branch==='off'){
      const knob=await centre('.radio-knob');
      const frequency=async()=>parseFloat(await page.locator('.radio-status b').innerText());
      const before=await frequency();
      await page.mouse.move(knob.x,knob.y);
      await page.mouse.down();
      await page.mouse.move(knob.x+140,knob.y,{steps:8});
      await page.mouse.up();
      await page.waitForTimeout(150);
      const tuned=await frequency();
      assert.ok(tuned>before);
      await page.mouse.move(knob.x-180,knob.y);
      await page.waitForTimeout(150);
      assert.equal(await frequency(),tuned);
      await hold('off','.radio-card');
    }else{
      if(phone){
        const knob=await centre('.radio-knob');
        const before=await page.locator('.radio-status b').innerText();
        await touch('Start',knob);
        await touch('Move',{x:knob.x,y:knob.y-75});
        await touch('End');
        await page.waitForTimeout(380);
        assert.notEqual(await page.locator('.radio-status b').innerText(),before);
        await tap('.orchard-pause');await see('.pause');
        await page.keyboard.press('Escape');await gone('.pause');
      }
      for(let i=0;i<5;i++){
        await follow(o=>o.beat==='hail'&&ready(o));
        if(phone)await tap('.qte-hello');else await page.keyboard.press('Space');
        await gone('.qte-hello');
        await follow(o=>o.beat==='talk'||(o.beat==='hail'&&o.w>0));
        if(await page.locator('.radio[data-beat=talk]').count())break;
      }
      await follow(o=>o.beat==='answer'&&ready(o));
      await measure('answer',branch==='guest'||replay);
      assert.equal(await page.locator('.radio-answers button').count(),3);
      if(branch==='refuse')assert.match(await page.locator('.qte-answer_1').textContent(),/No battery/);
      if(branch==='planks')assert.match(await page.locator('.qte-answer_2').textContent(),/Short on wood/);
      if(choice)for(let attempt=0;attempt<4;attempt++){
        await follow(o=>o.beat==='answer'&&ready(o));
        if(phone)await tap('.qte-answer_'+choice);else await page.keyboard.press('Digit'+choice);
        await gone('.qte-answer_'+choice);
        await follow(o=>(o.beat==='answer'&&o.w>0)||o.beat==='response');
        if(await page.locator('.radio[data-beat=response]').count())break;
      }
      await follow(o=>o.beat==='outro'||o.beat==='card',65000);
    }
    await see('.radio-card.'+outcome);
    const hour=await page.locator('.orchard-hour').textContent();
    assert.equal(await page.locator('.radio-face').count(),branch==='off'?0:1);
    assert.match(await page.locator('.radio-morning').innerText(),branch==='guest'?/Pansement/i:/remise|shed/i);
    assert.match(await page.locator('.radio-card .btn').textContent(),replay?/menu/i:/7/);
    await measure('report',branch==='guest'||replay);
    if(branch!=='off'){
      const summary=page.locator('.radio-heard summary');
      await summary.focus();await page.keyboard.press('Enter');
      await see('.radio-heard[open] li:first-child');
      await page.locator('.radio-heard li:last-child').scrollIntoViewIfNeeded();
      await shot('log');
      await page.keyboard.press('Enter');
      await page.locator('.radio-heard[open]').waitFor({state:'hidden'});
    }
    // The light of what the stage shows.
    const light=()=>page.evaluate(()=>{
      const canvas=document.querySelector('#game'),d=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      let sum=0;
      for(let i=0;i<d.length;i+=40)sum+=d[i]+d[i+1]+d[i+2];
      return sum;
    });
    const under=await light();
    await tap('.chapter-revisit summary');await see('.chapter-revisit[open]');
    await page.waitForTimeout(600);
    assert.ok(await light()>under*1.3,'the picture asked for stays in the dark of the report');
    await shot('revisit');await page.keyboard.press('Escape');
    await tap('.radio-card .btn');
    await see(replay?'[data-menu-item=continue]':'.yard-frame');
    const end=await save();
    if(replay)assert.deepEqual(end,initial);
    else{
      assert.equal(end.day,7);
      assert.equal(end.radio.ending,outcome);
      assert.equal(end.radio.answer,chosen?.id??null);
      assert.ok(hour.includes(clockLabel(end.hoursLeft)));
      const after=aftermathOf(call,chosen?.id??null,morning.inventory);
      assert.deepEqual(end.inventory,stockAfter(morning.inventory,after).stock);
      if(branch==='ham')assert.ok(end.radio.sighted.length);
      const paths=await page.evaluate(()=>JSON.parse(localStorage.getItem('putrid-swarm.endings')));
      assert.ok(paths.includes('radio.'+outcome));
    }
    console.log(branch,lang,phone?'touch':'keyboard',outcome,hour,'OK');
    if(errors.length)console.log(JSON.stringify(errors.slice(-4)));
  }catch(e){
    await shot('error');
    console.error(branch,await page.locator('.qte,.radio-status,.radio-card').allTextContents());
    throw e;
  }finally{await page.close()}
}
try{
  for(const branch of chosen.split(','))await play(branch);
  assert.deepEqual(errors,[]);
}finally{await browser.close();await server?.close()}
