// Run actual controls in an isolated profile. node --import tsx tools/shed-play-check.mjs dev [capture dir] [branches]
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'vite';
import { newCampaign, clockLabel } from '../src/core/game.ts';
import { SHED } from '../src/core/shed.ts';
import { markEpic } from '../src/core/epics.ts';
import { launch } from './browser.mjs';

const [path='dev', dir, chosen='freed,water,flour,current,finished,emptied,bitten,replay,supplies,knock,knockKeys'] = process.argv.slice(2);
if (dir) await mkdir(dir,{recursive:true});
const server=path==='dev' ? await createServer({ server: { host:'127.0.0.1', port:4979, hmr:false, open:false } }) : null;
await server?.listen();
const url=server?.resolvedUrls.local[0] ?? path;
const browser=await launch();
const errors=[];
const layouts=[[320,568],[390,844],[480,320],[568,320],[740,360],[844,390],[768,1024],[1280,720]];

function checkLayout(){
  const controls=document.querySelector('.shed-card') ? '.shed-card .btn, .chapter-revisit summary'
    : document.querySelector('.pause') ? '.pause button' : document.querySelector('.chapter-look-dialog[open]') ?
      '.chapter-look-dialog[open] button' : '.orchard-pause, .qte, .chapter-point, .replay-exit';
  const issues=[];
  const buttons=[...document.querySelectorAll(controls)].filter(el=>el.offsetWidth);
  for(const el of buttons){
    const box=el.getBoundingClientRect(), name=el.className || el.textContent;
    if(box.x<-.5||box.y<-.5||box.right>innerWidth+.5||box.bottom>innerHeight+.5)issues.push(name+' outside');
    if(box.width<43.9||box.height<43.9)issues.push(name+' small');
    if(!el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)))issues.push(name+' covered');
    if(el.scrollHeight>el.clientHeight+1||el.scrollWidth>el.clientWidth+1)issues.push(name+' overflow');
    const gauge=document.querySelector('.shed-gauge.on:not([inert])')?.getBoundingClientRect();
    if(gauge && box.left<gauge.right && box.right>gauge.left && box.top<gauge.bottom && box.bottom>gauge.top) issues.push(name+' over gauge');
  }
  return issues;
}

async function play(branch) {
  const knocks=branch==='knock'||branch==='knockKeys';
  const replay=branch==='replay', phone=!['current','bitten','knockKeys'].includes(branch);
  const lang=['water','finished','replay','knockKeys'].includes(branch)?'en':'fr';
  const home=phone?(branch==='water'||branch==='flour'?[568,320]:[390,844]):[1280,720];
  const base={...newCampaign(83),day:SHED.night,phase:'morning',orchard:branch==='water'?'maimed':'spared',shed:'waiting'};
  const morning=knocks?markEpic(markEpic(base,'found.wifeNote'),'band.pane',3):branch==='freed'||replay?markEpic(base,'found.wifeNote'):base;
  const initial=replay?newCampaign(72):morning;
  const page=await browser.newPage({viewport:{width:home[0],height:home[1]},hasTouch:phone,isMobile:phone,reducedMotion:phone?'reduce':'no-preference'});
  page.setDefaultTimeout(18000);
  page.on('pageerror',e=>errors.push(String(e)));
  const cdp=await page.context().newCDPSession(page);
  await page.addInitScript(({initial,morning,lang,replay})=>{
    const data={warned:'1',coach:'1',sound:'off',lang,'save.v1':JSON.stringify(initial)};
    if(replay) Object.assign(data,{'replay.v1.shed':JSON.stringify(morning),endings:JSON.stringify(['shed.freed'])});
    for (const [k,v] of Object.entries(data)) localStorage.setItem('putrid-swarm.'+k,v);
    const draw=CanvasRenderingContext2D.prototype.drawImage;
    window.ropeDraws=0;
    window.lockDraws=0;
    CanvasRenderingContext2D.prototype.drawImage=function(image,...args){
      if(image.src?.endsWith('/shed_fg_rope.webp')) window.ropeDraws++;
      if(image.src?.includes('shed-padlock')) window.lockDraws++;
      return draw.call(this,image,...args);
    };
  },{initial,morning,lang,replay});
  const save=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('putrid-swarm.save.v1')));
  const ropeDraws=()=>page.evaluate(()=>window.ropeDraws);
  const tap=q=>phone?page.locator(q).tap():page.locator(q).click();
  const shot=async label=>{if(dir) await page.screenshot({path:dir+'/'+branch+'-'+label+'.png'})};
  const see=q=>page.locator(q).waitFor();
  const gone=q=>page.locator(q).waitFor({state:'detached'});
  const resize=async ([width,height])=>{
    await page.setViewportSize({width,height});
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    // Resizing from handset to desktop starts the key entrance animation again.
    await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.animationName==='qte-in').map(a=>a.finished.catch(()=>{}))));
  };
  // Aim at the painting itself, independent of the DOM button positions.
  const pick=async (item,action)=>{
    const [u,v]={bowl:[.15,.525],flour:[.255,.345],leads:[.36,.62],hammer:[.64,.62]}[item];
    const box=await page.locator('#game').boundingBox();
    const x=box.x+box.width*u, y=box.y+box.height*v;
    const target=await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.closest('[data-item]')?.dataset.item,[x,y]);
    assert.equal(target,item);
    if(!phone){
      await page.mouse.move(x,y);
      assert.deepEqual(await page.locator('.shed-pickup:has(.place-shape.is-on)').evaluateAll(lit=>lit.map(node=>node.dataset.item)),[item],
        'the thing under the pointer lights up in its own shape, and its neighbour does not');
    }
    await shot(action);
    if(phone)await page.touchscreen.tap(x,y);
    else await page.mouse.click(x,y);
    await see('.qte-'+action);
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
  const hold=async(id,until,linger=0)=>{
    const node=page.locator('.qte-'+id);
    await node.waitFor();
    const box=await node.boundingBox();
    const key={go_left:'ArrowLeft',go_right:'ArrowRight',walk_in:'ArrowUp',approach:'ArrowUp',leave:'ArrowDown'}[id]??'Space';
    if(phone)await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]});
    else await page.keyboard.down(key);
    try {
      if(typeof until==='number')await page.waitForFunction(n=>parseFloat(document.querySelector('.needle').style.left)>=n,until);
      else if(typeof until==='function')await until();
      else if(until)await see(until);
      else await gone('.qte-'+id);
      if(linger)await page.waitForTimeout(linger);
    }finally{
      if(phone)await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      else await page.keyboard.up(key);
    }
  };
  try{
    await page.goto(url);
    if(phone)await tap('.gate button');
    if(replay){
      await tap('.crt-endings'); await tap('li.seen .issue'); await tap('[data-replay=shed]'); await see('.replay-exit');
    }else{
      await tap('[data-menu-item=continue]'); await tap('.report .actions button');
    }
    await see('.qte-walk_in');
    await page.waitForTimeout(420);
    assert.ok(await ropeDraws()>0);
    if(branch==='freed'||replay){
      await measure('door');
      for(let i=1;i<=2;++i){
        await tap('.chapter-point:nth-child('+i+')');
        await see('.chapter-look-dialog[open]');
        await measure(i===1?'post':'bench');
        await tap('.chapter-look-dialog[open] > button');
      }
      if(!replay)assert.ok((await save()).chapterPrints.shed1);
    }
    await hold('walk_in','.qte-approach',branch==='freed'||branch==='current'?2150:0);
    await see('.qte-silence');
    const entered=await ropeDraws();
    if(knocks){
      await see('.qte-knock');
      await measure('knock');
      if(phone)await tap('.qte-knock');
      else await page.keyboard.press('t');
      await page.getByText(/Toc. Toc. Toc|Tap. Tap. Tap/).waitFor();
      await tap('.orchard-pause');await see('.pause');
      await page.waitForTimeout(500);
      await tap('.pause .btn-primary');
      await page.getByText(/Son ongle|His nail/).waitFor();
      await shot('answer');
      await see('.qte-approach');
      assert.equal(await page.locator('.qte-knock').count(),0);
      await hold('silence');
      await see('.qte-ask_first');
      if (!phone) {
        await see('.qte-ask_first.fragile');
        await tap('.qte-ask_first');
        const partial = page.locator('#subtitle.on').filter({hasText:/The first/});
        await partial.waitFor();
        assert.doesNotMatch(await partial.innerText(), /bread|wanted/);
        await see('.qte-silence');
        await hold('silence',65);
        assert.match(await page.locator('.qte-ask_first').innerText(),/1\/3/);
      }
      await measure('ask');
      await hold('silence',79);
      await see('.qte-ask_first:not(.fragile)');
      await tap('.qte-ask_first');
      await gone('.qte-ask_first');
      await see('.qte-leave');
      await hold('leave');
    }else if(branch==='freed'||replay){
      assert.match(await page.locator('.qte-silence').textContent(),/commission|message/);
      await hold('silence');
      await see('.qte-ask_stash.fragile');
      await hold('silence',async()=>{
        await see('.qte-ask_chief:not(.fragile)');
        await measure('ask');
      });
      await tap('.orchard-pause');await see('.pause');
      const needle=()=>page.locator('.needle').evaluate(node=>node.style.left);
      const before=await needle();
      await measure('pause');await page.waitForTimeout(600);
      assert.equal(await needle(),before);
      await tap('.pause .btn-primary');
      await hold('silence',79);
      await tap('.qte-ask_stash');
      await gone('.qte-ask_stash');
      await see('.qte-silence');
      await hold('silence',79);
      await hold('approach','.qte-unlock');
      await hold('unlock');
    }else if(branch==='supplies'){
      await hold('go_left','.qte-take_leads');
      await pick('hammer','put_hammer');
      await pick('leads','put_leads');
      await pick('leads','take_leads');
      await hold('go_right','.qte-approach');
      await hold('go_right','.qte-take_bowl');
      await pick('flour','put_flour');
      await pick('flour','take_flour');
      await pick('bowl','put_bowl');
      await pick('bowl','take_bowl');
      await hold('go_left','.qte-leave');
      await hold('leave');
    }else if(branch==='current'||branch==='emptied'){
      await hold('go_left','.qte-take_leads');
      await pick('leads','put_leads');
      await hold('go_right','.qte-clip',1900);
      await see('.qte-clip');
      await tap('.qte-clip');
      await hold('go_left','.qte-current');
      await hold('current');
      await see('.qte-current');
      if(branch==='emptied')await hold('current',async()=>{
        await see('.shed-window.danger');
        await shot('danger');
        await gone('.qte-current');
      });
      else{
        await hold('current',82);
        await measure('questions',false);
        await page.keyboard.press('Digit2');
        await gone('.qte-ask_tonight');
        await see('.qte-current');
        await hold('go_right','.qte-leave');
        await hold('leave');
      }
    }else if(branch==='bitten'){
      await hold('approach','.qte-dodge');
      await page.waitForFunction(()=>JSON.parse(localStorage.getItem('putrid-swarm.save.v1')).phase==='lost');
      assert.equal((await save()).fate,'bitten');
      assert.equal(await ropeDraws(),entered);
      await page.getByText('Retourner à la remise',{exact:true}).click();
      await see('.qte-walk_in');
      assert.equal((await save()).shed,'waiting');
    }else{
      const hammer=branch==='finished',water=branch==='water';
      const item=hammer?'hammer':water?'bowl':'flour';
      await hold('silence',44);
      await hold(hammer?'go_left':'go_right','.qte-take_'+item);
      await pick(item,'put_'+item);
      await hold(hammer?'go_right':'go_left','.qte-approach');
      await hold('approach',hammer?'.qte-strike':water?'.qte-give_water':'.qte-give_flour');
      if(hammer)await tap('.qte-strike');
      else{
        if(water)await hold('give_water');
        else{
          // Brought back by the flour, he names her before he can be asked anything: no question shows on the way.
          await page.evaluate(()=>{
            window.told=[];
            new MutationObserver(changes=>{
              if(/boulangère|baker/i.test(document.querySelector('#subtitle.on')?.textContent??''))window.told.push('her');
              for(const change of changes)for(const node of change.addedNodes)if(node.nodeType===1&&(node.matches('.qte-ask_stash')||node.querySelector('.qte-ask_stash')))window.told.push('ask');
            }).observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['class']});
          });
          await tap('.qte-give_flour');
        }
        await see('.qte-ask_stash');
        if(!water)assert.equal(await page.evaluate(()=>window.told[0]),'her');
        await measure('near',false);
        await tap('.qte-step_back');
        if(water){
          await hold('go_right','.qte-refill');
          await pick('bowl','put_bowl');
          await pick('bowl','take_bowl');
          await hold('go_left','.qte-leave');
        }
        await hold('leave');
      }
    }
    const outcome=({freed:'freed',replay:'freed',finished:'finished',emptied:'emptied',bitten:'bitten'})[branch]??'chained';
    if(branch!=='bitten'){
      await see('.shed-card.'+outcome);
      assert.equal(await ropeDraws(),entered);
      // The padlock hangs open behind the report of the man it let go, and of no other.
      assert.equal(await page.evaluate(()=>window.lockDraws>0),outcome==='freed');
      const hour=await page.locator('.orchard-hour').textContent();
      assert.equal(await page.locator('.shed-dressing').count(),branch==='water'?1:0);
      const action=await page.locator('.shed-card .btn').textContent();
      assert.match(action,replay?/menu/i:/5/);
      await measure('report',branch==='freed'||replay);
      // The light of what the stage shows.
      const light=()=>page.evaluate(()=>{
        const canvas=document.querySelector('#game'),d=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
        let sum=0;
        for(let i=0;i<d.length;i+=40)sum+=d[i]+d[i+1]+d[i+2];
        return sum;
      });
      const under=await light();
      await tap('.chapter-revisit summary');
      await see('.chapter-revisit[open]');
      await page.waitForTimeout(600);
      assert.ok(await light()>under*1.3,'the picture asked for stays in the dark of the report');
      await shot('revisit');
      await page.keyboard.press('Escape');
      await see('.shed-card .btn');
      await tap('.shed-card .btn');
      await see(replay?'[data-menu-item=continue]':'.yard-frame');
      const end=await save();
      if(replay)assert.deepEqual(end,initial);
      else{
        assert.equal(end.day,5);
        assert.equal(end.shed,outcome);
        assert.ok(hour.includes(clockLabel(end.hoursLeft)));
        if(branch==='freed'){
          assert.ok(end.intel.includes('stash'));
          assert.equal(end.inventory.wood,morning.inventory.wood+SHED.stash.wood);
          assert.equal(end.inventory.battery,morning.inventory.battery+SHED.stash.battery);
        }
        if(branch==='current')assert.ok(end.intel.includes('tonight'));
        if(knocks){
          assert.equal(end.flags['epic.fourthKnock'],1);
          assert.equal(end.flags['epic.firstFragments'],1);
          assert.ok(end.journal.some(item=>item.id==='shed.first.0'&&item.day===5));
          assert.ok(end.journal.some(item=>item.id==='shed.fourth'));
          assert.ok(end.journal.some(item=>item.id==='shed.errand.passed'));
        }
      }
    }
    if(!replay){
      const paths=await page.evaluate(()=>JSON.parse(localStorage.getItem('putrid-swarm.endings')));
      assert.ok(paths.includes('shed.'+outcome));
    }
    console.log(branch,lang,phone?'touch':'keyboard',outcome,'OK');
    if(errors.length)console.log(errors.slice(-3));
  }catch(e){
    await shot('error');
    console.error(branch,await page.locator('.qte,.shed-window.on').allTextContents());
    throw e;
  }finally{await page.close()}
}
try{
  for(const branch of chosen.split(','))await play(branch);
  assert.deepEqual(errors,[]);
}finally{await browser.close();await server?.close()}
